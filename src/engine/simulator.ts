/**
 * Motor de simulação por planeamento de acontecimentos.
 *
 * O fluxograma é "compilado" para um conjunto de acontecimentos:
 *  - chegada (bloco Criar): cria entidades e planeia a chegada seguinte
 *  - fim de atraso (Esperar / Processo): a entidade segue para o passo seguinte
 *  - fim do warm-up: reinicia as estatísticas
 *  - fim da simulação
 * Entre acontecimentos, as entidades avançam pelos blocos instantâneos
 * (Atribuir, Decidir, Registar, Ocupar com recurso livre, Libertar...) até
 * ficarem numa fila, num atraso, ou saírem do sistema.
 */
import type { Block, CreateBlock, Distribution, Model, ProcessBlock, QueueDiscipline, SeizeBlock } from '../model/types';
import { processSeizes } from '../model/types';
import { type EvalContext, type Expr, evalExpr, parseExpr } from '../model/expr';
import { blockQueueName } from '../model/validate';
import { Rng, sample, sampleExpo, sampleNormal, sampleTriangular, sampleUniform } from './rng';
import { Tally, TimeWeighted } from './stats';

// ---------------------------------------------------------------------------
// Resultados de uma replicação
// ---------------------------------------------------------------------------

export interface TallyResult {
  mean: number;
  sd: number;
  min: number;
  max: number;
  n: number;
}
export interface TimeResult {
  mean: number;
  min: number;
  max: number;
  final: number;
}

export interface ReplicationResult {
  replication: number;
  /** Duração efetiva das estatísticas (duração − warm-up). */
  observedTime: number;
  events: number;
  entities: Record<string, { created: number; out: number; timeInSystem: TallyResult; wip: TimeResult }>;
  queues: Record<string, { length: TimeResult; waitingTime: TallyResult; entered: number }>;
  resources: Record<string, { name: string; capacity: number; busy: TimeResult; utilization: number; seized: number }>;
  records: Record<string, TallyResult & { kind: string; count: number }>;
  timeStatistics: Record<string, TimeResult>;
  variables: Record<string, number>;
}

export class SimulationError extends Error {}

// ---------------------------------------------------------------------------
// Estruturas internas
// ---------------------------------------------------------------------------

interface Entity {
  id: number;
  type: string;
  typeIndex: number;
  createTime: number;
  attrs: Map<string, number>;
  /** Instante de entrada na fila atual. */
  queuedAt: number;
}

interface Waiting {
  entity: Entity;
  blockId: string;
  enterTime: number;
  seq: number;
}

type Ev =
  | { kind: 'arrival'; blockId: string }
  | { kind: 'resume'; entity: Entity; blockId: string; phase: number }
  | { kind: 'warmup' }
  | { kind: 'end' };

interface ScheduledEv {
  time: number;
  seq: number;
  ev: Ev;
}

/** Lista de acontecimentos futuros: heap binário ordenado por (tempo, ordem de planeamento). */
class EventList {
  private h: ScheduledEv[] = [];
  private seq = 0;
  get size() {
    return this.h.length;
  }
  push(time: number, ev: Ev) {
    const item = { time, seq: this.seq++, ev };
    const h = this.h;
    h.push(item);
    let i = h.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (less(h[p], h[i])) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  pop(): ScheduledEv | undefined {
    const h = this.h;
    if (!h.length) return undefined;
    const top = h[0];
    const last = h.pop()!;
    if (h.length) {
      h[0] = last;
      let i = 0;
      for (;;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && less(h[l], h[m])) m = l;
        if (r < h.length && less(h[r], h[m])) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }
}
const less = (a: ScheduledEv, b: ScheduledEv) => a.time < b.time || (a.time === b.time && a.seq < b.seq);

class Queue {
  items: Waiting[] = [];
  length: TimeWeighted;
  wait = new Tally();
  entered = 0;
  constructor(
    public name: string,
    public resourceId: string,
    private discipline: QueueDiscipline,
    private priorityAttribute: string | undefined,
  ) {
    this.length = new TimeWeighted(0, 0);
  }
  push(w: Waiting, t: number) {
    this.entered++;
    if (this.discipline === 'FIFO') this.items.push(w);
    else if (this.discipline === 'LIFO') this.items.unshift(w);
    else {
      const key = (x: Waiting) => x.entity.attrs.get(this.priorityAttribute ?? '') ?? 0;
      const k = key(w);
      const better = this.discipline === 'lowestAttribute' ? (a: number, b: number) => a < b : (a: number, b: number) => a > b;
      let i = this.items.length;
      while (i > 0 && better(k, key(this.items[i - 1]))) i--;
      this.items.splice(i, 0, w);
    }
    this.length.set(t, this.items.length);
  }
  shift(t: number): Waiting {
    const w = this.items.shift()!;
    this.length.set(t, this.items.length);
    this.wait.add(t - w.enterTime);
    return w;
  }
}

class ResourceState {
  busy = 0;
  busyStat = new TimeWeighted(0, 0);
  seized = 0;
  /** Filas que esperam por este recurso, por ordem de criação. */
  queues: Queue[] = [];
  constructor(public id: string, public name: string, public capacity: number) {}
}

const MAX_STEPS_PER_INSTANT = 1_000_000;

export interface RunOptions {
  /** Limite de acontecimentos por replicação (proteção contra modelos explosivos). */
  maxEvents?: number;
  /** Chamado periodicamente com a fração do tempo simulado (0..1). */
  onProgress?: (fraction: number) => void;
}

// ---------------------------------------------------------------------------
// Simulação de uma replicação
// ---------------------------------------------------------------------------

export function runReplication(model: Model, replication: number, opts: RunOptions = {}): ReplicationResult {
  const { runLength, warmUp, seed } = model.settings;
  const maxEvents = opts.maxEvents ?? 50_000_000;

  // --- Compilação do fluxograma
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const next = new Map(model.connections.map((c) => [`${c.from}:${c.fromPort}`, c.to]));
  const nextOf = (blockId: string, port = 'out'): string => {
    const to = next.get(`${blockId}:${port}`);
    if (!to) throw new SimulationError(`a saída "${port}" do bloco "${blocks.get(blockId)?.name}" não está ligada`);
    return to;
  };

  // Expressões pré-compiladas
  const exprCache = new Map<string, Expr>();
  const compiled = (src: string): Expr => {
    let e = exprCache.get(src);
    if (!e) {
      e = parseExpr(src);
      exprCache.set(src, e);
    }
    return e;
  };

  // Fluxos aleatórios: um por distribuição (o indicado em "stream" ou um automático).
  const rngs = new Map<number, Rng>();
  const rng = (stream: number) => {
    let r = rngs.get(stream);
    if (!r) {
      r = new Rng(seed, replication, stream);
      rngs.set(stream, r);
    }
    return r;
  };
  let autoStream = 1000;
  const streamOf = new Map<object, number>();
  const streamFor = (key: object, explicit?: number) => {
    if (explicit !== undefined) return explicit;
    let s = streamOf.get(key);
    if (s === undefined) {
      s = autoStream++;
      streamOf.set(key, s);
    }
    return s;
  };
  // Atribui os fluxos automáticos por ordem dos blocos, para serem estáveis.
  for (const b of model.blocks) {
    if (b.type === 'create') streamFor(b.interarrival, b.interarrival.stream);
    if (b.type === 'delay' || b.type === 'process') streamFor(b.duration, b.duration.stream);
    if (b.type === 'decide') streamFor(b, b.stream);
  }
  const exprRng = rng(999);

  // --- Estado
  let tnow = 0;
  const events = new EventList();
  const vars = new Map(model.variables.map((v) => [v.name, v.initial]));
  const attrDefaults = model.attributes.map((a) => [a.name, a.initial] as const);
  const entityTypes: string[] = [];
  const resources = new Map(model.resources.map((r) => [r.id, new ResourceState(r.id, r.name, r.capacity)]));
  const queues = new Map<string, Queue>(); // por id do bloco
  const queuesByName = new Map<string, Queue>();
  for (const b of model.blocks) {
    const qn = blockQueueName(b);
    if (qn === undefined) continue;
    const sb = b as SeizeBlock | ProcessBlock;
    const q = new Queue(qn, sb.resourceId ?? '', sb.queueDiscipline, sb.priorityAttribute);
    queues.set(b.id, q);
    queuesByName.set(qn, q);
    resources.get(q.resourceId)?.queues.push(q);
  }
  const arrivalsCount = new Map<string, number>();
  let entitySeq = 0;
  let waitSeq = 0;

  // Estatísticas
  const entityStats = new Map<string, { created: number; out: number; tis: Tally; wip: TimeWeighted }>();
  const typeStats = (type: string) => {
    let s = entityStats.get(type);
    if (!s) {
      s = { created: 0, out: 0, tis: new Tally(), wip: new TimeWeighted(tnow, 0) };
      entityStats.set(type, s);
    }
    return s;
  };
  const records = new Map<string, { kind: string; tally: Tally; count: number }>();
  for (const b of model.blocks) {
    if (b.type === 'record' && !records.has(b.statistic)) records.set(b.statistic, { kind: b.kind, tally: new Tally(), count: 0 });
  }
  const lastPass = new Map<string, number>();
  const timeStats = (model.timeStatistics ?? []).map((t) => ({ name: t.name, expr: compiled(t.expression), stat: new TimeWeighted(0, 0) }));
  let statsStart = 0;

  // --- Avaliação de expressões
  const ctxFor = (entity: Entity | null): EvalContext => ({
    value(name) {
      if (name === 'TNOW') return tnow;
      if (entity) {
        if (name === 'createTime') return entity.createTime;
        if (name === 'entityType') return entity.typeIndex;
        const a = entity.attrs.get(name);
        if (a !== undefined) return a;
      }
      const v = vars.get(name);
      if (v !== undefined) return v;
      return 0;
    },
    nq: (q) => queuesByName.get(q)?.items.length ?? 0,
    nr: (r) => resources.get(r)?.busy ?? 0,
    mr: (r) => resources.get(r)?.capacity ?? 0,
    random(fn, a) {
      switch (fn) {
        case 'UNIF': return sampleUniform(exprRng, a[0], a[1]);
        case 'EXPO': return sampleExpo(exprRng, a[0]);
        case 'NORM': return sampleNormal(exprRng, a[0], a[1]);
        case 'TRIA': return sampleTriangular(exprRng, a[0], a[1], a[2]);
      }
    },
  });
  const evaluate = (src: string, entity: Entity | null) => evalExpr(compiled(src), ctxFor(entity));
  const draw = (d: Distribution, key: object, entity: Entity | null) =>
    sample(d, rng(streamFor(key, d.stream)), (src) => evaluate(src, entity));

  // --- Recursos
  const seize = (res: ResourceState, qty: number) => {
    res.busy += qty;
    res.seized++;
    res.busyStat.set(tnow, res.busy);
  };
  const release = (res: ResourceState, qty: number) => {
    if (res.busy < qty) throw new SimulationError(`o recurso "${res.name}" foi libertado sem estar ocupado (t = ${tnow})`);
    res.busy -= qty;
    res.busyStat.set(tnow, res.busy);
    // Serve quem espera: a fila cuja primeira entidade espera há mais tempo.
    for (;;) {
      let best: Queue | undefined;
      for (const q of res.queues) {
        const head = q.items[0];
        if (!head) continue;
        const need = quantityOf(blocks.get(head.blockId)!);
        if (res.capacity - res.busy < need) continue;
        if (!best || head.enterTime < best.items[0].enterTime || (head.enterTime === best.items[0].enterTime && head.seq < best.items[0].seq)) best = q;
      }
      if (!best) break;
      const w = best.shift(tnow);
      seize(res, quantityOf(blocks.get(w.blockId)!));
      ready.push({ entity: w.entity, blockId: w.blockId, phase: 1 });
    }
  };
  const quantityOf = (b: Block) => (b.type === 'seize' || b.type === 'process' || b.type === 'release' ? b.quantity : 1);

  /** Tenta ocupar; se não conseguir, põe a entidade na fila do bloco. Devolve true se ocupou. */
  const trySeize = (entity: Entity, b: SeizeBlock | ProcessBlock): boolean => {
    const res = resources.get(b.resourceId ?? '')!;
    const q = queues.get(b.id)!;
    if (q.items.length === 0 && res.capacity - res.busy >= b.quantity) {
      seize(res, b.quantity);
      q.entered++;
      q.wait.add(0);
      return true;
    }
    q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
    return false;
  };

  // --- Movimento das entidades
  const ready: { entity: Entity; blockId: string; phase: number }[] = [];

  const dispose = (entity: Entity) => {
    const s = typeStats(entity.type);
    s.out++;
    s.tis.add(tnow - entity.createTime);
    s.wip.add(tnow, -1);
  };

  /**
   * Executa a entidade a partir de (bloco, fase) até ela parar.
   * Fases: 0 = entrada no bloco; 1 = recurso obtido; 2 = fim do atraso.
   */
  const advance = (entity: Entity, startBlock: string, startPhase: number) => {
    let blockId = startBlock;
    let phase = startPhase;
    for (let steps = 0; ; steps++) {
      if (steps > MAX_STEPS_PER_INSTANT)
        throw new SimulationError(`a entidade ficou presa num ciclo sem tempo a passar (bloco "${blocks.get(blockId)?.name}", t = ${tnow})`);
      const b = blocks.get(blockId)!;
      switch (b.type) {
        case 'create':
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        case 'assign':
          for (const a of b.assignments) {
            const v = evaluate(a.expression, entity);
            if (a.target === 'attribute') entity.attrs.set(a.name, v);
            else vars.set(a.name, v);
          }
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        case 'decide': {
          let port = b.elsePort;
          if (b.mode === 'chance') {
            const u = rng(streamFor(b, b.stream)).next();
            let acc = 0;
            for (const br of b.branches) {
              acc += br.probability ?? 0;
              if (u < acc) {
                port = br.port;
                break;
              }
            }
          } else {
            for (const br of b.branches) {
              if (evaluate(br.condition ?? '0', entity)) {
                port = br.port;
                break;
              }
            }
          }
          blockId = nextOf(b.id, port);
          phase = 0;
          continue;
        }
        case 'record': {
          let r = records.get(b.statistic);
          if (!r) {
            r = { kind: b.kind, tally: new Tally(), count: 0 };
            records.set(b.statistic, r);
          }
          r.count++;
          if (b.kind === 'interval') {
            const since = b.since === 'createTime' ? entity.createTime : (entity.attrs.get(b.since ?? '') ?? vars.get(b.since ?? '') ?? 0);
            r.tally.add(tnow - since);
          } else if (b.kind === 'timeBetween') {
            const last = lastPass.get(b.id);
            if (last !== undefined) r.tally.add(tnow - last);
            lastPass.set(b.id, tnow);
          } else if (b.kind === 'expression') {
            r.tally.add(evaluate(b.expression ?? '0', entity));
          }
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        }
        case 'dispose':
          dispose(entity);
          return;
        case 'seize':
          if (phase === 0 && !trySeize(entity, b)) return;
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        case 'release':
          release(resources.get(b.resourceId)!, b.quantity);
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        case 'delay': {
          if (phase === 0) {
            events.push(tnow + draw(b.duration, b.duration, entity), { kind: 'resume', entity, blockId: b.id, phase: 2 });
            return;
          }
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        }
        case 'process': {
          if (phase === 0 && processSeizes(b)) {
            if (!trySeize(entity, b)) return;
            phase = 1;
          }
          if (phase === 0 || phase === 1) {
            events.push(tnow + draw(b.duration, b.duration, entity), { kind: 'resume', entity, blockId: b.id, phase: 2 });
            return;
          }
          // phase 2: fim do atraso
          if (b.action === 'seizeDelayRelease' || b.action === 'delayRelease') release(resources.get(b.resourceId ?? '')!, b.quantity);
          blockId = nextOf(b.id);
          phase = 0;
          continue;
        }
      }
    }
  };

  const drainReady = () => {
    while (ready.length) {
      const r = ready.shift()!;
      advance(r.entity, r.blockId, r.phase);
    }
  };

  const createEntity = (b: CreateBlock): Entity => {
    let typeIndex = entityTypes.indexOf(b.entityType);
    if (typeIndex < 0) typeIndex = entityTypes.push(b.entityType) - 1;
    const s = typeStats(b.entityType);
    s.created++;
    s.wip.add(tnow, 1);
    return { id: ++entitySeq, type: b.entityType, typeIndex, createTime: tnow, attrs: new Map(attrDefaults), queuedAt: 0 };
  };

  const updateTimeStats = () => {
    for (const t of timeStats) t.stat.set(tnow, evalExpr(t.expr, ctxFor(null)));
  };

  const resetStats = () => {
    statsStart = tnow;
    for (const s of entityStats.values()) {
      s.created = 0;
      s.out = 0;
      s.tis.reset();
      s.wip.reset(tnow);
    }
    for (const q of queues.values()) {
      q.length.reset(tnow);
      q.wait.reset();
      q.entered = 0;
    }
    for (const r of resources.values()) {
      r.busyStat.reset(tnow);
      r.seized = 0;
    }
    for (const r of records.values()) {
      r.tally.reset();
      r.count = 0;
    }
    lastPass.clear();
    for (const t of timeStats) t.stat.reset(tnow);
  };

  // --- Inicialização: primeiras chegadas, warm-up e fim
  for (const b of model.blocks) {
    if (b.type === 'create') events.push(b.firstArrival, { kind: 'arrival', blockId: b.id });
  }
  if (warmUp > 0) events.push(warmUp, { kind: 'warmup' });
  events.push(runLength, { kind: 'end' });
  updateTimeStats();

  // --- Ciclo principal
  let count = 0;
  let nextProgress = runLength / 50;
  for (;;) {
    const item = events.pop();
    if (!item) break;
    if (item.time > runLength) break;
    tnow = item.time;
    const ev = item.ev;
    if (++count > maxEvents) throw new SimulationError(`limite de ${maxEvents.toLocaleString('pt-PT')} acontecimentos atingido (t = ${tnow.toFixed(2)})`);
    if (opts.onProgress && tnow >= nextProgress) {
      opts.onProgress(tnow / runLength);
      nextProgress += runLength / 50;
    }
    if (ev.kind === 'end') break;
    if (ev.kind === 'warmup') {
      resetStats();
      continue;
    }
    if (ev.kind === 'arrival') {
      const b = blocks.get(ev.blockId) as CreateBlock;
      const n = (arrivalsCount.get(b.id) ?? 0) + 1;
      arrivalsCount.set(b.id, n);
      for (let i = 0; i < (b.batchSize ?? 1); i++) ready.push({ entity: createEntity(b), blockId: b.id, phase: 0 });
      if (b.maxArrivals === undefined || n < b.maxArrivals) events.push(tnow + draw(b.interarrival, b.interarrival, null), { kind: 'arrival', blockId: b.id });
    } else {
      ready.push({ entity: ev.entity, blockId: ev.blockId, phase: ev.phase });
    }
    drainReady();
    updateTimeStats();
  }
  tnow = runLength;

  // --- Resultados
  const tally = (t: Tally): TallyResult => ({ mean: t.mean, sd: t.sd, min: t.n ? t.min : NaN, max: t.n ? t.max : NaN, n: t.n });
  const tw = (t: TimeWeighted): TimeResult => ({ mean: t.mean(tnow), min: t.min, max: t.max, final: t.value });
  return {
    replication,
    observedTime: tnow - statsStart,
    events: count,
    entities: Object.fromEntries([...entityStats].map(([k, s]) => [k, { created: s.created, out: s.out, timeInSystem: tally(s.tis), wip: tw(s.wip) }])),
    queues: Object.fromEntries([...queues.values()].map((q) => [q.name, { length: tw(q.length), waitingTime: tally(q.wait), entered: q.entered }])),
    resources: Object.fromEntries(
      [...resources.values()].map((r) => {
        const busy = tw(r.busyStat);
        return [r.id, { name: r.name, capacity: r.capacity, busy, utilization: busy.mean / r.capacity, seized: r.seized }];
      }),
    ),
    records: Object.fromEntries([...records].map(([k, r]) => [k, { ...tally(r.tally), kind: r.kind, count: r.count }])),
    timeStatistics: Object.fromEntries(timeStats.map((t) => [t.name, tw(t.stat)])),
    variables: Object.fromEntries(vars),
  };
}
