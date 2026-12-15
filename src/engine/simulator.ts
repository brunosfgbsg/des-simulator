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
import type { Block, CreateBlock, Distribution, BatchBlock, HoldBlock, MatchBlock, Model, SeparateBlock, ProcessBlock, QueueDiscipline, SeizeBlock } from '../model/types';
import { matchPorts, modelMode, processSeizes } from '../model/types';
import { runEventsReplication } from './eventsSimulator';
import { type EvalContext, type Expr, evalExpr, explainTerms, exprForDisplay, parseExpr, substituteExpr } from '../model/expr';
import { describeDistribution } from '../editor/blockCatalog';
import { blockQueueName, blockQueueNames } from '../model/validate';
import { Rng, sample, sampleExpo, sampleNormal, sampleTriangular, sampleUniform } from './rng';
import { Tally, TimeWeighted } from './stats';
import { flattenModel } from '../model/submodels';
import { tr as L } from '../i18n';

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
  /** Valor das expressões de RunOptions.finalExpressions no fim da replicação. */
  custom?: Record<string, number>;
  /** Médias no tempo por intervalo (inclui o warm-up), se pedidas em RunOptions.seriesBins. */
  series?: { binWidth: number; queues: Record<string, number[]>; resources: Record<string, number[]>; system: number[] };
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
  /** Lote temporário: entidades que este representante leva (bloco Juntar). */
  members?: Entity[];
}

interface Waiting {
  entity: Entity;
  blockId: string;
  enterTime: number;
  seq: number;
  /** Reter em modo sinal: código do sinal por que espera. */
  signal?: number;
}

export type Ev =
  | { kind: 'arrival'; blockId: string }
  | { kind: 'resume'; entity: Entity; blockId: string; phase: number }
  | { kind: 'warmup' }
  | { kind: 'batchTimeout'; blockId: string; entity: Entity }
  | { kind: 'holdTimeout'; blockId: string; entity: Entity }
  | { kind: 'sample' }
  | { kind: 'end' };

interface ScheduledEv<E = Ev> {
  time: number;
  seq: number;
  ev: E;
}

/** Lista de acontecimentos futuros: heap binário ordenado por (tempo, ordem de planeamento). */
export class EventList<E = Ev> {
  private h: ScheduledEv<E>[] = [];
  private seq = 0;
  get size() {
    return this.h.length;
  }
  /** `last`: no mesmo instante, fica depois de todos os outros (usado no fim da simulação). */
  push(time: number, ev: E, last = false) {
    const item = { time, seq: last ? Number.MAX_SAFE_INTEGER : this.seq++, ev };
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
  /** Percorre todos os acontecimentos planeados (sem ordem), com a ordem de planeamento. */
  forEachOrdered(fn: (time: number, seq: number, ev: E) => void) {
    for (const x of this.h) fn(x.time, x.seq, x.ev);
  }
  pop(): ScheduledEv<E> | undefined {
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
const less = <E,>(a: ScheduledEv<E>, b: ScheduledEv<E>) => a.time < b.time || (a.time === b.time && a.seq < b.seq);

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
  /** Retira a entidade na posição i (usado pelo Sinal, que liberta do meio da fila). */
  removeAt(i: number, t: number): Waiting {
    const [w] = this.items.splice(i, 1);
    this.length.set(t, this.items.length);
    this.wait.add(t - w.enterTime);
    return w;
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

/** Passo do percurso de uma entidade (modo "Verificar fluxo"). */
export type TraceKind =
  | 'create'
  | 'move'
  | 'assign'
  | 'decide'
  | 'seize'
  | 'queue'
  | 'leaveQueue'
  | 'delay'
  | 'delayEnd'
  | 'release'
  | 'record'
  | 'signal'
  | 'batch'
  | 'unbatch'
  | 'dispose'
  | 'end';

export interface TraceEntry {
  t: number;
  entity: number;
  entityType: string;
  kind: TraceKind;
  blockId: string;
  /** Passagem por uma ligação: bloco de destino e porta de saída. */
  to?: string;
  port?: string;
  /** Fim do atraso planeado (kind = 'delay'). */
  until?: number;
  /** Recurso cuja ocupação mudou neste passo e unidades ocupadas depois dele. */
  resId?: string;
  busy?: number;
  /** Resultado de uma verificação (kind = 'decide'). */
  result?: boolean;
  text: string;
  details?: string[];
}

/** Lançada pelo callback de trace para parar a simulação mais cedo. */
export class StopTrace extends Error {}

export interface RunOptions {
  /** Limite de acontecimentos por replicação (proteção contra modelos explosivos). */
  maxEvents?: number;
  /** Chamado periodicamente com a fração do tempo simulado (0..1). */
  onProgress?: (fraction: number) => void;
  /** Recebe cada passo do percurso das entidades (modo "Verificar fluxo"). */
  trace?: (e: TraceEntry) => void;
  /** Deixa de criar entidades depois deste número (modo "Verificar fluxo"). */
  maxEntities?: number;
  /** Número de intervalos iguais em [0, duração] para as séries no tempo (gráficos). */
  seriesBins?: number;
  /** Expressões calculadas no fim da replicação (indicadores das experiências). */
  finalExpressions?: { name: string; expression: string }[];
  /** Planeamento de Acontecimentos: estado do sistema depois de cada rotina (Verificar fluxo). */
  eventSnapshot?: (s: EventSnapshot) => void;
}

/** Estado do sistema depois de executar a rotina de um acontecimento. */
export interface EventSnapshot {
  t: number;
  /** Bloco Início ou Acontecimento executado. */
  routineId: string;
  /** Entidade do acontecimento (0 = nenhuma). */
  entity: number;
  /** Lista de acontecimentos futuros, por ordem. */
  fel: { t: number; eventId: string; entity: number; newType?: string }[];
  /** Entidades em cada ficheiro, pela ordem do ficheiro. */
  files: Record<string, number[]>;
  variables: Record<string, number>;
}

// ---------------------------------------------------------------------------
// Simulação de uma replicação
// ---------------------------------------------------------------------------

export function runReplication(original: Model, replication: number, opts: RunOptions = {}): ReplicationResult {
  if (modelMode(original) === 'events') return runEventsReplication(original, replication, opts);
  const model = flattenModel(original);
  const { runLength, warmUp, seed } = model.settings;
  const maxEvents = opts.maxEvents ?? 50_000_000;
  const T = opts.trace;
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(3)).toString());

  // --- Compilação do fluxograma
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const next = new Map(model.connections.map((c) => [`${c.from}:${c.fromPort}`, c.to]));
  /** Porta de entrada de cada ligação (só o Sincronizar tem várias). */
  const entryPort = new Map(model.connections.map((c) => [`${c.from}:${c.fromPort}`, c.toPort]));
  const nextOf = (blockId: string, port = 'out'): string => {
    const to = next.get(`${blockId}:${port}`);
    if (!to) throw new SimulationError(L(`a saída "${port}" do bloco "${blocks.get(blockId)?.name}" não está ligada`, `exit "${port}" of block "${blocks.get(blockId)?.name}" is not connected`));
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
    if (b.type === 'match') {
      // Sincronizar: uma fila por entrada, guardadas como "<id>#<i>".
      blockQueueNames(b).forEach((qn, i) => {
        const q = new Queue(qn, '', 'FIFO', undefined);
        queues.set(`${b.id}#${i + 1}`, q);
        queuesByName.set(qn, q);
      });
      continue;
    }
    const qn = blockQueueName(b);
    if (qn === undefined) continue;
    const sb = b as SeizeBlock | ProcessBlock | HoldBlock | BatchBlock;
    const q = new Queue(qn, 'resourceId' in sb ? (sb.resourceId ?? '') : '', sb.queueDiscipline, sb.priorityAttribute);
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
    stat(fn, name) {
      if (fn === 'NMO' || fn === 'NXO' || fn === 'TUR') {
        const r = resources.get(name);
        if (!r) return 0;
        if (fn === 'NXO') return r.busyStat.max;
        const m = r.busyStat.mean(tnow);
        return fn === 'NMO' ? m : m / r.capacity;
      }
      const q = queuesByName.get(name);
      if (!q) return 0;
      switch (fn) {
        case 'TMF': return q.wait.n ? q.wait.mean : 0;
        case 'TXF': return q.wait.n ? q.wait.max : 0;
        case 'NMF': return q.length.mean(tnow);
        case 'NXF': return q.length.max;
        case 'NTF': return q.entered;
      }
    },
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

  const tr = (entity: Entity, kind: TraceKind, blockId: string, text: string, extra: Partial<TraceEntry> = {}) =>
    T!({ t: tnow, entity: entity.id, entityType: entity.type, kind, blockId, text, ...extra });
  const occupancy = (res: ResourceState) => L(`${res.name}: ${res.busy} de ${res.capacity} ocupados`, `${res.name}: ${res.busy} of ${res.capacity} busy`);

  // --- Recursos
  const seize = (res: ResourceState, qty: number) => {
    res.busy += qty;
    res.seized++;
    res.busyStat.set(tnow, res.busy);
  };
  const release = (res: ResourceState, qty: number, by?: Entity, atBlock?: string) => {
    if (res.busy < qty) throw new SimulationError(L(`o recurso "${res.name}" foi libertado sem estar ocupado (t = ${tnow})`, `resource "${res.name}" was released without being busy (t = ${tnow})`));
    res.busy -= qty;
    res.busyStat.set(tnow, res.busy);
    if (T && by) tr(by, 'release', atBlock!, L(`liberta ${qty} × ${res.name}`, `releases ${qty} × ${res.name}`), { details: [occupancy(res)], resId: res.id, busy: res.busy });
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
      const qty = quantityOf(blocks.get(w.blockId)!);
      seize(res, qty);
      if (T) {
        tr(w.entity, 'leaveQueue', w.blockId, L(`sai da fila ${best.name} após esperar ${fmt(tnow - w.enterTime)}`, `leaves queue ${best.name} after waiting ${fmt(tnow - w.enterTime)}`), {
          details: [L(`ocupa ${qty} × ${res.name}`, `seizes ${qty} × ${res.name}`), occupancy(res)],
          resId: res.id,
          busy: res.busy,
        });
      }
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
      if (T) tr(entity, 'seize', b.id, L(`ocupa ${b.quantity} × ${res.name} sem esperar`, `seizes ${b.quantity} × ${res.name} without waiting`), { details: [occupancy(res)], resId: res.id, busy: res.busy });
      return true;
    }
    const why =
      q.items.length > 0
        ? L(`já há ${q.items.length} entidade(s) à espera na fila`, `there are already ${q.items.length} entity(ies) waiting in the queue`)
        : L(`precisa de ${b.quantity} e só há ${res.capacity - res.busy} livre(s) (${occupancy(res)})`, `needs ${b.quantity} and only ${res.capacity - res.busy} free (${occupancy(res)})`);
    q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
    if (T) tr(entity, 'queue', b.id, L(`entra na fila ${q.name} (posição ${q.items.findIndex((w) => w.entity === entity) + 1})`, `joins queue ${q.name} (position ${q.items.findIndex((w) => w.entity === entity) + 1})`), { details: [L(`motivo: ${why}`, `reason: ${why}`)] });
    return false;
  };

  // --- Reter
  const holdBlocks = model.blocks.filter((b): b is HoldBlock => b.type === 'hold');
  const batchBlocks = model.blocks.filter((b): b is BatchBlock => b.type === 'batch' && !!b.early);
  const earlyBatches = batchBlocks.filter((b) => !!b.earlyCondition?.trim());
  const signalBatches = batchBlocks.filter((b) => !!b.earlySignal?.trim());
  const explainCondition = (src: string, entity: Entity, ok: boolean) => {
    const ctx = ctxFor(entity);
    const e = compiled(src);
    const terms = explainTerms(e, ctx);
    return `${exprForDisplay(src)} → ${substituteExpr(e, ctx)} → ${ok ? L('VERDADEIRO', 'TRUE') : L('FALSO', 'FALSE')}` + (terms.length ? ` (${terms.join('; ')})` : '');
  };
  /** À chegada: passa logo se a fila estiver vazia e a condição for verdadeira. */
  const tryHold = (entity: Entity, b: HoldBlock): boolean => {
    const q = queues.get(b.id)!;
    if (b.mode === 'time') {
      const d = Math.max(0, evaluate(b.maxWait?.trim() || '0', entity));
      q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
      events.push(tnow + d, { kind: 'holdTimeout', blockId: b.id, entity });
      if (T) tr(entity, 'queue', b.id, L(`fica retida na fila ${q.name} no máximo ${fmt(d)} (até t = ${fmt(tnow + d)})`, `held in queue ${q.name} for at most ${fmt(d)} (until t = ${fmt(tnow + d)})`), { details: [L(`tempo máximo de espera: ${b.maxWait} = ${fmt(d)}`, `max wait time: ${b.maxWait} = ${fmt(d)}`)] });
      return false;
    }
    if (b.mode === 'signal') {
      const code = evaluate(b.signal?.trim() || '0', entity);
      q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++, signal: code }, tnow);
      if (T) tr(entity, 'queue', b.id, L(`fica retida na fila ${q.name} à espera do sinal ${fmt(code)} (posição ${q.items.findIndex((w) => w.entity === entity) + 1})`, `held in queue ${q.name} waiting for signal ${fmt(code)} (position ${q.items.findIndex((w) => w.entity === entity) + 1})`), { details: [L(`código do sinal: ${b.signal} = ${fmt(code)}`, `signal code: ${b.signal} = ${fmt(code)}`)] });
      return false;
    }
    if (q.items.length === 0) {
      const ok = !!evaluate(b.condition, entity) && Math.floor(evaluate(b.releaseCount?.trim() || '1', entity)) >= 1;
      if (ok) {
        q.entered++;
        q.wait.add(0);
        if (T) tr(entity, 'seize', b.id, L('condição verdadeira: passa sem esperar', 'condition true: passes without waiting'), { details: [explainCondition(b.condition, entity, true)] });
        return true;
      }
      q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
      if (T) tr(entity, 'queue', b.id, L(`fica retida na fila ${q.name} (posição 1)`, `held in queue ${q.name} (position 1)`), { details: [L(`motivo: ${explainCondition(b.condition, entity, false)}`, `reason: ${explainCondition(b.condition, entity, false)}`)] });
      return false;
    }
    q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
    if (T) tr(entity, 'queue', b.id, L(`fica retida na fila ${q.name} (posição ${q.items.findIndex((w) => w.entity === entity) + 1})`, `held in queue ${q.name} (position ${q.items.findIndex((w) => w.entity === entity) + 1})`), { details: [L(`motivo: já há ${q.items.length - 1} entidade(s) retida(s) à frente`, `reason: there are already ${q.items.length - 1} entity(ies) held ahead`)] });
    return false;
  };
  /**
   * Depois de cada acontecimento, testa as condições dos blocos Reter e deixa
   * passar uma entidade de cada vez enquanto forem verdadeiras.
   */
  const scanHolds = () => {
    if (!holdBlocks.length && !earlyBatches.length) return;
    for (let guard = 0; ; guard++) {
      if (guard > MAX_STEPS_PER_INSTANT) throw new SimulationError(L(`um bloco Reter deixa passar entidades sem fim no mesmo instante (t = ${tnow})`, `a Hold block releases entities endlessly at the same instant (t = ${tnow})`));
      let released = false;
      for (const b of holdBlocks) {
        if (b.mode === 'signal' || b.mode === 'time') continue;
        const q = queues.get(b.id)!;
        const head = q.items[0];
        if (!head || !evaluate(b.condition, head.entity)) continue;
        // Quantas libertar: o valor pedido, limitado ao tamanho da fila.
        const want = Math.floor(evaluate(b.releaseCount?.trim() || '1', head.entity));
        const n = Math.min(q.items.length, want);
        if (!(n >= 1)) continue;
        const inQueue = q.items.length;
        for (let i = 0; i < n; i++) {
          const w = q.shift(tnow);
          if (T) {
            const details = [explainCondition(b.condition, head.entity, true)];
            if (want !== 1) details.push(L(`liberta ${n} de uma vez (pedidas ${want}, estavam ${inQueue} na fila); esta é a ${i + 1}.ª`, `releases ${n} at once (asked ${want}, ${inQueue} were in the queue); this is #${i + 1}`));
            tr(w.entity, 'leaveQueue', b.id, L(`condição verdadeira: sai da fila ${q.name} após esperar ${fmt(tnow - w.enterTime)}`, `condition true: leaves queue ${q.name} after waiting ${fmt(tnow - w.enterTime)}`), { details });
          }
          ready.push({ entity: w.entity, blockId: b.id, phase: 1 });
        }
        drainReady();
        released = true;
        break;
      }
      if (!released)
        for (const b of earlyBatches) {
          const head = queues.get(b.id)!.items[0];
          if (!head || !evaluate(b.earlyCondition!, head.entity)) continue;
          formBatch(b, batchGroup(b, head.entity).slice(0, batchSize(b, head.entity)), L(`condição verdadeira: ${explainCondition(b.earlyCondition!, head.entity, true)}`, `condition true: ${explainCondition(b.earlyCondition!, head.entity, true)}`));
          drainReady();
          released = true;
          break;
        }
      if (!released) return;
    }
  };

  /**
   * Reter por tempo: acabou o tempo máximo de espera da entidade. Se ainda
   * espera, sai, e com ela as primeiras da fila até ao número a libertar.
   */
  const holdTimeout = (b: HoldBlock, entity: Entity) => {
    const q = queues.get(b.id)!;
    const i = q.items.findIndex((w) => w.entity === entity);
    if (i < 0) return;
    const want = Math.max(1, Math.floor(evaluate(b.releaseCount?.trim() || '1', entity)));
    const inQueue = q.items.length;
    const first = q.removeAt(i, tnow);
    const out = [first];
    while (out.length < want && q.items.length) out.push(q.shift(tnow));
    out.forEach((w, k) => {
      if (T) {
        const details = k === 0 ? [L(`tempo máximo de espera atingido (entrou em t = ${fmt(w.enterTime)})`, `max wait time reached (entered at t = ${fmt(w.enterTime)})`)] : [L(`sai com a entidade n.º ${entity.id}, cujo tempo máximo acabou`, `leaves with entity #${entity.id}, whose max time is up`)];
        if (want !== 1) details.push(L(`liberta ${out.length} de uma vez (pedidas ${want}, estavam ${inQueue} na fila)`, `releases ${out.length} at once (asked ${want}, ${inQueue} were in the queue)`));
        tr(w.entity, 'leaveQueue', b.id, L(`sai da fila ${q.name} após esperar ${fmt(tnow - w.enterTime)}`, `leaves queue ${q.name} after waiting ${fmt(tnow - w.enterTime)}`), { details });
      }
      ready.push({ entity: w.entity, blockId: b.id, phase: 1 });
    });
  };

  /** Bloco Sinal: liberta dos Reter em modo sinal as entidades que esperam pelo código. */
  const sendSignal = (entity: Entity, b: Extract<Block, { type: 'signal' }>) => {
    const code = evaluate(b.signal, entity);
    const limit = b.limit?.trim() ? Math.floor(evaluate(b.limit, entity)) : Infinity;
    let total = 0;
    for (const h of holdBlocks) {
      if (h.mode !== 'signal') continue;
      const q = queues.get(h.id)!;
      let n = 0;
      for (let i = 0; i < q.items.length && n < limit; ) {
        if (q.items[i].signal !== code) {
          i++;
          continue;
        }
        const w = q.removeAt(i, tnow);
        n++;
        if (T) tr(w.entity, 'leaveQueue', h.id, L(`recebeu o sinal ${fmt(code)}: sai da fila ${q.name} após esperar ${fmt(tnow - w.enterTime)}`, `received signal ${fmt(code)}: leaves queue ${q.name} after waiting ${fmt(tnow - w.enterTime)}`), { details: [L(`sinal enviado pela entidade n.º ${entity.id} no bloco ${b.name}`, `signal sent by entity #${entity.id} at block ${b.name}`)] });
        ready.push({ entity: w.entity, blockId: h.id, phase: 1 });
      }
      total += n;
    }
    // Juntar à espera deste sinal: forma os lotes em formação (um por valor do atributo), no máximo `limit` por bloco.
    for (const jb of signalBatches) {
      const q = queues.get(jb.id)!;
      let n = 0;
      while (q.items.length && n < limit) {
        const head = q.items.find((w) => evaluate(jb.earlySignal!, w.entity) === code);
        if (!head) break;
        formBatch(jb, batchGroup(jb, head.entity).slice(0, batchSize(jb, head.entity)), L(`recebeu o sinal ${fmt(code)} enviado pela entidade n.º ${entity.id} no bloco ${b.name}`, `received signal ${fmt(code)} sent by entity #${entity.id} at block ${b.name}`));
        n++;
      }
      total += n;
    }
    if (T) tr(entity, 'signal', b.id, L(`envia o sinal ${fmt(code)}`, `sends signal ${fmt(code)}`), { details: [L(`${total} entidade(s) libertada(s)${Number.isFinite(limit) ? ` (máximo ${limit} por bloco Reter)` : ''}`, `${total} entity(ies) released${Number.isFinite(limit) ? ` (max ${limit} per Hold block)` : ''}`)] });
  };

  // --- Sincronizar
  /**
   * A entidade entra na fila da sua entrada. Se com ela passa a haver uma
   * entidade em cada fila (com o mesmo valor do atributo, no modo atributo),
   * sai uma de cada fila, pela ordem das entradas, cada uma pela sua saída.
   */
  const tryMatch = (entity: Entity, b: MatchBlock, inPort: string | undefined) => {
    const ports = matchPorts(b, 'in');
    const idx = Math.max(0, ports.indexOf(inPort ?? ''));
    const qs = ports.map((_, i) => queues.get(`${b.id}#${i + 1}`)!);
    const q = qs[idx];
    q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
    const byAttr = b.matchBy === 'attribute';
    const key = (w: Waiting) => w.entity.attrs.get(b.attribute ?? '') ?? 0;
    const want = byAttr ? key(q.items[q.items.length - 1]) : 0;
    // Posição, em cada fila, da entidade que faz par (a primeira que serve).
    const pos = qs.map((qq) => (byAttr ? qq.items.findIndex((w) => key(w) === want) : qq.items.length ? 0 : -1));
    const missing = pos.findIndex((p) => p < 0);
    if (missing >= 0) {
      if (T)
        tr(entity, 'queue', b.id, L(`espera na fila ${q.name} (entrada ${idx + 1})`, `waits in queue ${q.name} (input ${idx + 1})`), {
          details: [L(`falta uma entidade na entrada ${missing + 1}${byAttr ? ` com ${b.attribute} = ${fmt(want)}` : ''}`, `an entity is missing at input ${missing + 1}${byAttr ? ` with ${b.attribute} = ${fmt(want)}` : ''}`)],
        });
      return;
    }
    const ws = qs.map((qq, i) => qq.removeAt(pos[i], tnow));
    const note = L(`grupo de ${qs.length} entidades${byAttr ? ` com ${b.attribute} = ${fmt(want)}` : ''}`, `group of ${qs.length} entities${byAttr ? ` with ${b.attribute} = ${fmt(want)}` : ''}`);
    if (b.group) {
      // Agrupar: a da entrada 1 segue pela saída 1 e leva as outras.
      const head = ws[0].entity;
      const others = ws.slice(1).map((w) => w.entity);
      const temporary = b.groupTemporary !== false;
      ws.slice(1).forEach((w, k) => {
        if (T)
          tr(w.entity, 'batch', b.id, temporary ? L(`sincronizada: entra no grupo da entidade n.º ${head.id}`, `matched: joins the group of entity #${head.id}`) : L(`sincronizada: junta-se de vez à entidade n.º ${head.id} (grupo permanente)`, `matched: permanently joins entity #${head.id} (permanent group)`), {
            details: [note, L(`esperou ${fmt(tnow - w.enterTime)} na fila ${qs[k + 1].name}`, `waited ${fmt(tnow - w.enterTime)} in queue ${qs[k + 1].name}`)],
          });
        if (!temporary) dispose(w.entity, b.id);
      });
      if (temporary) head.members = [...(head.members ?? []), ...others];
      if (T)
        tr(head, 'leaveQueue', b.id, L(`sincronizada: forma o grupo e sai da fila ${qs[0].name} após esperar ${fmt(tnow - ws[0].enterTime)}`, `matched: forms the group and leaves queue ${qs[0].name} after waiting ${fmt(tnow - ws[0].enterTime)}`), {
          details: [note, temporary ? L('grupo temporário: o Separar devolve as entidades', 'temporary group: Separate gives the entities back') : L('grupo permanente', 'permanent group')],
        });
      ready.push({ entity: head, blockId: b.id, phase: 1, port: 'out1' });
      return;
    }
    ws.forEach((w, i) => {
      if (T)
        tr(w.entity, 'leaveQueue', b.id, L(`sincronizada: sai da fila ${qs[i].name} após esperar ${fmt(tnow - w.enterTime)}`, `matched: leaves queue ${qs[i].name} after waiting ${fmt(tnow - w.enterTime)}`), {
          details: [L(`${note}; sai pela saída ${i + 1}`, `${note}; leaves through exit ${i + 1}`)],
        });
      ready.push({ entity: w.entity, blockId: b.id, phase: 1, port: `out${i + 1}` });
    });
  };

  // --- Juntar e Separar
  /**
   * A entidade entra na fila do Juntar. Se passa a haver `size` entidades
   * (com o mesmo valor do atributo, no modo atributo), formam um lote: a
   * primeira da fila segue como representante e leva as outras.
   */
  const batchKey = (b: BatchBlock) => (e: Entity) => (b.groupBy === 'attribute' ? (e.attrs.get(b.attribute ?? '') ?? 0) : 0);
  /** Entidades da fila do Juntar que podem ir no mesmo lote que `e` (mesmo atributo, se for o caso). */
  const batchGroup = (b: BatchBlock, e: Entity) => {
    const key = batchKey(b);
    const k = key(e);
    return queues.get(b.id)!.items.filter((w) => key(w.entity) === k);
  };
  const batchSize = (b: BatchBlock, e: Entity) => Math.max(1, Math.floor(evaluate(b.size, e)));
  const useMaxWait = (b: BatchBlock) => !!(b.early && b.maxWait?.trim());
  /** Arranca o relógio do tempo máximo de espera para o lote que começa a formar-se com `w`. */
  const startBatchTimer = (b: BatchBlock, w: Waiting) => {
    const d = evaluate(b.maxWait!, w.entity);
    events.push(tnow + Math.max(0, d), { kind: 'batchTimeout', blockId: b.id, entity: w.entity });
  };

  /** Forma o lote com as entidades indicadas (a primeira é a representante). */
  const formBatch = (b: BatchBlock, chosen: Waiting[], why: string) => {
    const q = queues.get(b.id)!;
    const byAttr = b.groupBy === 'attribute';
    const out = chosen.map((w) => q.removeAt(q.items.indexOf(w), tnow));
    const head = out[0].entity;
    const others = out.slice(1).map((w) => w.entity);
    const kv = batchKey(b)(head);
    const note = L(`lote de ${out.length}${byAttr ? ` com ${b.attribute} = ${fmt(kv)}` : ''}: ${out.map((w) => `n.º ${w.entity.id}`).join(', ')}`, `batch of ${out.length}${byAttr ? ` with ${b.attribute} = ${fmt(kv)}` : ''}: ${out.map((w) => `#${w.entity.id}`).join(', ')}`);
    for (const o of others) {
      if (b.temporary) {
        if (T) tr(o, 'batch', b.id, L(`entra no lote da entidade n.º ${head.id}`, `joins the batch of entity #${head.id}`), { details: [note, why] });
      } else {
        if (T) tr(o, 'batch', b.id, L(`junta-se de vez à entidade n.º ${head.id} (lote permanente)`, `permanently joins entity #${head.id} (permanent batch)`), { details: [note, why] });
        dispose(o, b.id);
      }
    }
    if (b.temporary) head.members = [...(head.members ?? []), ...others];
    if (T) tr(head, 'leaveQueue', b.id, L(`forma o lote e segue (após esperar ${fmt(tnow - out[0].enterTime)})`, `forms the batch and moves on (after waiting ${fmt(tnow - out[0].enterTime)})`), { details: [note, why, b.temporary ? L('lote temporário: o Separar devolve as entidades', 'temporary batch: Separate gives the entities back') : L('lote permanente', 'permanent batch')] });
    ready.push({ entity: head, blockId: b.id, phase: 1 });
    // As que ficaram começam um lote novo: o relógio do tempo máximo conta a partir de agora.
    if (useMaxWait(b)) {
      const rest = q.items.filter((w) => batchKey(b)(w.entity) === kv);
      if (rest.length) startBatchTimer(b, rest[0]);
    }
  };

  /**
   * A entidade entra na fila do Juntar. Se passa a haver `size` entidades
   * (com o mesmo valor do atributo, no modo atributo), formam um lote: a
   * primeira da fila segue como representante e leva as outras.
   */
  const tryBatch = (entity: Entity, b: BatchBlock) => {
    const q = queues.get(b.id)!;
    q.push({ entity, blockId: b.id, enterTime: tnow, seq: waitSeq++ }, tnow);
    const size = batchSize(b, entity);
    const group = batchGroup(b, entity);
    if (group.length >= size) {
      formBatch(b, group.slice(0, size), L(`lote completo (${size})`, `batch complete (${size})`));
      return;
    }
    if (group.length === 1 && useMaxWait(b)) startBatchTimer(b, group[0]);
    if (T)
      tr(entity, 'queue', b.id, L(`espera na fila ${q.name} (${group.length} de ${size} para o lote)`, `waits in queue ${q.name} (${group.length} of ${size} for the batch)`), {
        details: b.groupBy === 'attribute' ? [L(`só junta entidades com ${b.attribute} = ${fmt(batchKey(b)(entity))}`, `only batches entities with ${b.attribute} = ${fmt(batchKey(b)(entity))}`)] : undefined,
      });
  };

  /** Tempo máximo de espera: se a entidade ainda espera, o seu lote forma-se com as que houver. */
  const batchTimeout = (b: BatchBlock, entity: Entity) => {
    const group = batchGroup(b, entity);
    if (!group.length || group[0].entity !== entity) return; // o lote já se formou
    formBatch(b, group.slice(0, batchSize(b, entity)), L(`tempo máximo de espera (${b.maxWait}) atingido`, `max wait time (${b.maxWait}) reached`));
  };

  /** Separar: desfaz o lote (as entidades seguem logo depois do representante) ou cria cópias. */
  const separate = (entity: Entity, b: SeparateBlock) => {
    if (b.mode === 'duplicate') {
      const n = Math.max(0, Math.floor(evaluate(b.copies?.trim() || '1', entity)));
      for (let i = 0; i < n; i++) {
        const s = typeStats(entity.type);
        s.created++;
        s.wip.add(tnow, 1);
        wipTotal.add(tnow, 1);
        const c: Entity = { id: ++entitySeq, type: entity.type, typeIndex: entity.typeIndex, createTime: entity.createTime, attrs: new Map(entity.attrs), queuedAt: 0 };
        if (T) tr(c, 'create', b.id, L(`cópia n.º ${i + 1} da entidade n.º ${entity.id}`, `copy #${i + 1} of entity #${entity.id}`), { details: [L('mesmos atributos e instante de criação da original', 'same attributes and creation time as the original')] });
        ready.push({ entity: c, blockId: b.id, phase: 1, port: 'dup' });
      }
      if (T) tr(entity, 'unbatch', b.id, L(`cria ${n} cópia(s) e segue pela saída Original`, `creates ${n} copy(ies) and leaves through the Original exit`));
      return;
    }
    const ms = entity.members ?? [];
    entity.members = undefined;
    if (T) tr(entity, 'unbatch', b.id, ms.length ? L(`desfaz o lote: saem ${ms.length + 1} entidades`, `splits the batch: ${ms.length + 1} entities leave`) : L('não traz lote: segue sozinha', 'carries no batch: moves on alone'));
    for (const m of ms) {
      if (T) tr(m, 'unbatch', b.id, L(`sai do lote da entidade n.º ${entity.id}`, `leaves the batch of entity #${entity.id}`));
      ready.push({ entity: m, blockId: b.id, phase: 1 });
    }
  };

  // --- Movimento das entidades
  const ready: { entity: Entity; blockId: string; phase: number; port?: string }[] = [];

  const wipTotal = new TimeWeighted(0, 0);
  const dispose = (entity: Entity, blockId: string) => {
    // Um lote que sai sem ser separado leva as entidades que transporta.
    for (const m of entity.members ?? []) dispose(m, blockId);
    entity.members = undefined;
    wipTotal.add(tnow, -1);
    if (T) tr(entity, 'dispose', blockId, L(`sai do sistema; tempo no sistema ${fmt(tnow - entity.createTime)}`, `leaves the system; time in system ${fmt(tnow - entity.createTime)}`));
    const s = typeStats(entity.type);
    s.out++;
    s.tis.add(tnow - entity.createTime);
    s.wip.add(tnow, -1);
  };

  /**
   * Executa a entidade a partir de (bloco, fase) até ela parar.
   * Fases: 0 = entrada no bloco; 1 = recurso obtido; 2 = fim do atraso.
   */
  const advance = (entity: Entity, startBlock: string, startPhase: number, startPort?: string) => {
    let inPort: string | undefined;
    const go = (from: string, port = 'out') => {
      const to = nextOf(from, port);
      inPort = entryPort.get(`${from}:${port}`);
      if (T) tr(entity, 'move', from, L(`segue para ${blocks.get(to)!.name}`, `moves to ${blocks.get(to)!.name}`), { to, port });
      return to;
    };
    let blockId = startBlock;
    let phase = startPhase;
    for (let steps = 0; ; steps++) {
      if (steps > MAX_STEPS_PER_INSTANT)
        throw new SimulationError(L(`a entidade ficou presa num ciclo sem tempo a passar (bloco "${blocks.get(blockId)?.name}", t = ${tnow})`, `the entity is stuck in a loop with no time passing (block "${blocks.get(blockId)?.name}", t = ${tnow})`));
      const b = blocks.get(blockId)!;
      switch (b.type) {
        case 'create':
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'assign':
          for (const a of b.assignments) {
            const v = evaluate(a.expression, entity);
            if (a.target === 'attribute') entity.attrs.set(a.name, v);
            else vars.set(a.name, v);
            if (T) tr(entity, 'assign', b.id, L(`${a.target === 'attribute' ? 'atributo' : 'variável'} ${a.name} = ${fmt(v)}`, `${a.target === 'attribute' ? 'attribute' : 'variable'} ${a.name} = ${fmt(v)}`), { details: [L(`expressão: ${a.expression}`, `expression: ${exprForDisplay(a.expression)}`)] });
          }
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'decide': {
          let port = b.elsePort;
          const label = (p: string) => b.branches.find((br) => br.port === p)?.label ?? L('Senão', 'Else');
          if (b.mode === 'chance') {
            const u = rng(streamFor(b, b.stream)).next();
            let acc = 0;
            const details: string[] = [];
            for (const br of b.branches) {
              const lo = acc;
              acc += br.probability ?? 0;
              if (T) details.push(L(`${br.label}: intervalo [${fmt(lo)}; ${fmt(acc)}[`, `${br.label}: interval [${fmt(lo)}; ${fmt(acc)}[`));
              if (u < acc) {
                port = br.port;
                break;
              }
            }
            if (T) {
              if (port === b.elsePort) details.push(L(`Senão: intervalo [${fmt(acc)}; 1[`, `Else: interval [${fmt(acc)}; 1[`));
              tr(entity, 'decide', b.id, L(`sorteio u = ${fmt(u)} → ${label(port)}`, `draw u = ${fmt(u)} → ${label(port)}`), { details, result: true });
            }
          } else {
            const details: string[] = [];
            for (const br of b.branches) {
              const src = br.condition ?? '0';
              const ok = !!evaluate(src, entity);
              if (T) {
                const ctx = ctxFor(entity);
                const terms = explainTerms(compiled(src), ctx);
                details.push(
                  `${br.label}: ${exprForDisplay(src)} → ${substituteExpr(compiled(src), ctx)} → ${ok ? L('VERDADEIRO', 'TRUE') : L('FALSO', 'FALSE')}` + (terms.length ? ` (${terms.join('; ')})` : ''),
                );
              }
              if (ok) {
                port = br.port;
                break;
              }
            }
            if (T) {
              if (port === b.elsePort) details.push(L('nenhuma condição verdadeira → Senão', 'no condition true → Else'));
              tr(entity, 'decide', b.id, L(`verificação → ${label(port)}`, `check → ${label(port)}`), { details, result: port !== b.elsePort });
            }
          }
          blockId = go(b.id, port);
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
          let note = L(`contagem ${r.count}`, `count ${r.count}`);
          if (b.kind === 'interval') {
            const since = b.since === 'createTime' ? entity.createTime : (entity.attrs.get(b.since ?? '') ?? vars.get(b.since ?? '') ?? 0);
            r.tally.add(tnow - since);
            note = L(`intervalo = TNOW − ${b.since ?? 'createTime'} = ${fmt(tnow)} − ${fmt(since)} = ${fmt(tnow - since)}`, `interval = TNOW − ${b.since ?? 'createTime'} = ${fmt(tnow)} − ${fmt(since)} = ${fmt(tnow - since)}`);
          } else if (b.kind === 'timeBetween') {
            const last = lastPass.get(b.id);
            if (last !== undefined) r.tally.add(tnow - last);
            note = last === undefined ? L('primeira passagem (sem intervalo)', 'first passage (no interval)') : L(`tempo desde a passagem anterior = ${fmt(tnow - last)}`, `time since the previous passage = ${fmt(tnow - last)}`);
            lastPass.set(b.id, tnow);
          } else if (b.kind === 'expression') {
            const v = evaluate(b.expression ?? '0', entity);
            r.tally.add(v);
            note = `${b.expression} = ${fmt(v)}`;
          }
          if (T) tr(entity, 'record', b.id, L(`regista ${b.statistic}`, `records ${b.statistic}`), { details: [note] });
          blockId = go(b.id);
          phase = 0;
          continue;
        }
        case 'dispose':
          dispose(entity, b.id);
          return;
        case 'seize':
          if (phase === 0 && !trySeize(entity, b)) return;
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'batch':
          if (phase === 0) {
            tryBatch(entity, b);
            return;
          }
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'separate':
          if (phase === 0) separate(entity, b);
          blockId = go(b.id, startPort && phase === 1 && blockId === startBlock ? startPort : 'out');
          phase = 0;
          continue;
        case 'match':
          if (phase === 0) {
            tryMatch(entity, b, inPort);
            return;
          }
          blockId = go(b.id, startPort);
          phase = 0;
          continue;
        case 'signal':
          sendSignal(entity, b);
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'hold':
          if (phase === 0 && !tryHold(entity, b)) return;
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'release':
          release(resources.get(b.resourceId)!, b.quantity, entity, b.id);
          blockId = go(b.id);
          phase = 0;
          continue;
        case 'delay': {
          if (phase === 0) {
            const d = draw(b.duration, b.duration, entity);
            if (T) tr(entity, 'delay', b.id, L(`espera ${fmt(d)} (até t = ${fmt(tnow + d)})`, `delays ${fmt(d)} (until t = ${fmt(tnow + d)})`), { until: tnow + d, details: [L(`duração: ${describeDistribution(b.duration)}`, `duration: ${describeDistribution(b.duration)}`)] });
            events.push(tnow + d, { kind: 'resume', entity, blockId: b.id, phase: 2 });
            return;
          }
          if (T) tr(entity, 'delayEnd', b.id, L('fim da espera', 'end of delay'));
          blockId = go(b.id);
          phase = 0;
          continue;
        }
        case 'process': {
          if (phase === 0 && processSeizes(b)) {
            if (!trySeize(entity, b)) return;
            phase = 1;
          }
          if (phase === 0 || phase === 1) {
            const d = draw(b.duration, b.duration, entity);
            if (T) tr(entity, 'delay', b.id, L(`processamento de ${fmt(d)} (até t = ${fmt(tnow + d)})`, `processing for ${fmt(d)} (until t = ${fmt(tnow + d)})`), { until: tnow + d, details: [L(`duração: ${describeDistribution(b.duration)}`, `duration: ${describeDistribution(b.duration)}`)] });
            events.push(tnow + d, { kind: 'resume', entity, blockId: b.id, phase: 2 });
            return;
          }
          // phase 2: fim do atraso
          if (T) tr(entity, 'delayEnd', b.id, L('fim do processamento', 'end of processing'));
          if (b.action === 'seizeDelayRelease' || b.action === 'delayRelease') release(resources.get(b.resourceId ?? '')!, b.quantity, entity, b.id);
          blockId = go(b.id);
          phase = 0;
          continue;
        }
      }
    }
  };

  const drainReady = () => {
    while (ready.length) {
      const r = ready.shift()!;
      advance(r.entity, r.blockId, r.phase, r.port);
    }
  };

  const createEntity = (b: CreateBlock): Entity => {
    let typeIndex = entityTypes.indexOf(b.entityType);
    if (typeIndex < 0) typeIndex = entityTypes.push(b.entityType) - 1;
    const s = typeStats(b.entityType);
    s.created++;
    s.wip.add(tnow, 1);
    wipTotal.add(tnow, 1);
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
  // Séries no tempo: amostra a área acumulada no fim de cada intervalo.
  const bins = opts.seriesBins ?? 0;
  const binWidth = bins > 0 ? runLength / bins : 0;
  const series = bins > 0 ? { binWidth, queues: {} as Record<string, number[]>, resources: {} as Record<string, number[]>, system: [] as number[] } : undefined;
  const prevArea = new Map<object, number>();
  const binMean = (key: object, tw: TimeWeighted) => {
    const a = tw.totalArea(tnow);
    const m = (a - (prevArea.get(key) ?? 0)) / binWidth;
    prevArea.set(key, a);
    return m;
  };
  for (let k = 1; k <= bins; k++) events.push(k === bins ? runLength : k * binWidth, { kind: 'sample' });
  // O fim é o último acontecimento do seu instante: os acontecimentos que
  // ocorrem exatamente em t = duração (ex.: um fim de serviço que liberta o
  // recurso) ainda são processados e contam nas estatísticas.
  events.push(runLength, { kind: 'end' }, true);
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
    if (++count > maxEvents) throw new SimulationError(L(`limite de ${maxEvents.toLocaleString('pt-PT')} acontecimentos atingido (t = ${tnow.toFixed(2)})`, `limit of ${maxEvents.toLocaleString('en-GB')} events reached (t = ${tnow.toFixed(2)})`));
    if (opts.onProgress && tnow >= nextProgress) {
      opts.onProgress(tnow / runLength);
      nextProgress += runLength / 50;
    }
    if (ev.kind === 'end') break;
    if (ev.kind === 'sample') {
      count--;
      for (const q of queues.values()) (series!.queues[q.name] ??= []).push(binMean(q, q.length));
      for (const r of resources.values()) (series!.resources[r.id] ??= []).push(binMean(r, r.busyStat));
      series!.system.push(binMean(wipTotal, wipTotal));
      continue;
    }
    if (ev.kind === 'holdTimeout') {
      holdTimeout(blocks.get(ev.blockId) as HoldBlock, ev.entity);
      drainReady();
      scanHolds();
      updateTimeStats();
      continue;
    }
    if (ev.kind === 'batchTimeout') {
      batchTimeout(blocks.get(ev.blockId) as BatchBlock, ev.entity);
      drainReady();
      scanHolds();
      updateTimeStats();
      continue;
    }
    if (ev.kind === 'warmup') {
      resetStats();
      continue;
    }
    if (ev.kind === 'arrival') {
      const b = blocks.get(ev.blockId) as CreateBlock;
      if (opts.maxEntities !== undefined && entitySeq >= opts.maxEntities) continue;
      const n = (arrivalsCount.get(b.id) ?? 0) + 1;
      arrivalsCount.set(b.id, n);
      for (let i = 0; i < (b.batchSize ?? 1); i++) {
        const e = createEntity(b);
        if (T) tr(e, 'create', b.id, L(`criada (${b.entityType} n.º ${e.id})`, `created (${b.entityType} #${e.id})`), { details: [L(`chegada n.º ${n} do bloco ${b.name}`, `arrival #${n} from block ${b.name}`)] });
        ready.push({ entity: e, blockId: b.id, phase: 0 });
      }
      const limitReached = opts.maxEntities !== undefined && entitySeq >= opts.maxEntities;
      if (!limitReached && (b.maxArrivals === undefined || n < b.maxArrivals)) events.push(tnow + draw(b.interarrival, b.interarrival, null), { kind: 'arrival', blockId: b.id });
    } else {
      ready.push({ entity: ev.entity, blockId: ev.blockId, phase: ev.phase });
    }
    drainReady();
    scanHolds();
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
    ...(opts.finalExpressions ? { custom: Object.fromEntries(opts.finalExpressions.map((f) => [f.name, evaluate(f.expression, null)])) } : {}),
    ...(series ? { series } : {}),
  };
}
