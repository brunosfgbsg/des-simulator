/**
 * Motor do modo Planeamento de Acontecimentos.
 *
 * O modelo é um conjunto de rotinas: a rotina Início (executada no instante 0)
 * e uma rotina por tipo de acontecimento. O ciclo principal é o clássico:
 *   1. retirar da lista de acontecimentos futuros o mais próximo
 *   2. avançar o relógio (TNOW) para o seu instante
 *   3. executar a rotina desse acontecimento, bloco a bloco
 * Os blocos da rotina planeiam novos acontecimentos, inserem e removem
 * entidades dos ficheiros (filas de espera e ficheiros de recursos), decidem e
 * calculam variáveis e atributos. Nada acontece "sozinho": se a rotina não
 * planear nada nem puser a entidade num ficheiro, a entidade deixa de existir.
 *
 * As estatísticas e o formato do resultado são os mesmos do Fluxo do Processo,
 * por isso o relatório, os intervalos de confiança, os gráficos e as
 * Experiências funcionam da mesma forma.
 */
import type { Block, Distribution, EntityRef, EventFile, Model, QueueDiscipline } from '../model/types';
import { type EvalContext, type Expr, evalExpr, parseExpr } from '../model/expr';
import { eventKey } from '../model/events';
import { flattenModel } from '../model/submodels';
import { describeDistribution } from '../editor/blockCatalog';
import { Rng, sample, sampleExpo, sampleNormal, sampleTriangular, sampleUniform } from './rng';
import { Tally, TimeWeighted } from './stats';
import { EventList, SimulationError, type EventSnapshot, type ReplicationResult, type RunOptions, type TallyResult, type TimeResult, type TraceEntry, type TraceKind } from './simulator';
import { tr as L } from '../i18n';

interface Entity {
  id: number;
  type: string;
  typeIndex: number;
  createTime: number;
  attrs: Map<string, number>;
}

interface Stored {
  entity: Entity;
  enterTime: number;
}

class FileState {
  items: Stored[] = [];
  length = new TimeWeighted(0, 0);
  wait = new Tally();
  entered = 0;
  constructor(public def: EventFile) {}
  insert(e: Entity, t: number) {
    const w = { entity: e, enterTime: t };
    const d: QueueDiscipline = this.def.discipline;
    this.entered++;
    if (d === 'FIFO') this.items.push(w);
    else if (d === 'LIFO') this.items.unshift(w);
    else {
      const attr = this.def.priorityAttribute ?? '';
      const key = (x: Stored) => x.entity.attrs.get(attr) ?? 0;
      const k = key(w);
      const better = d === 'lowestAttribute' ? (a: number, b: number) => a < b : (a: number, b: number) => a > b;
      let i = this.items.length;
      while (i > 0 && better(k, key(this.items[i - 1]))) i--;
      this.items.splice(i, 0, w);
    }
    this.length.set(t, this.items.length);
  }
  removeAt(i: number, t: number): Entity {
    const [w] = this.items.splice(i, 1);
    this.length.set(t, this.items.length);
    this.wait.add(t - w.enterTime);
    return w.entity;
  }
}

type Ev =
  /** `newType`: a entidade nova só nasce quando o acontecimento ocorre (ex.: chegada). */
  | { kind: 'event'; blockId: string; entity: Entity | null; newType?: string }
  | { kind: 'warmup' }
  | { kind: 'sample' }
  | { kind: 'end' };

/** Limite de blocos executados numa só rotina (proteção contra ciclos infinitos). */
const MAX_STEPS_PER_ROUTINE = 100_000;

export function runEventsReplication(original: Model, replication: number, opts: RunOptions = {}): ReplicationResult {
  const model = flattenModel(original);
  const { runLength, warmUp, seed } = model.settings;
  const maxEvents = opts.maxEvents ?? 50_000_000;
  const T = opts.trace;
  const fmt = (v: number) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(3)).toString());

  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const next = new Map(model.connections.map((c) => [`${c.from}:${c.fromPort}`, c.to]));
  const startBlock = model.blocks.find((b) => b.type === 'evStart');
  /** Identificador NAF de cada acontecimento → id do bloco. */
  const eventIdByKey = new Map(model.blocks.filter((b) => b.type === 'evEvent').map((b) => [eventKey(b.name), b.id]));

  const exprCache = new Map<string, Expr>();
  const compiled = (src: string): Expr => {
    let e = exprCache.get(src);
    if (!e) exprCache.set(src, (e = parseExpr(src)));
    return e;
  };

  // --- Números aleatórios: um fluxo por distribuição (ou o indicado)
  const rngs = new Map<number, Rng>();
  const rng = (stream: number) => {
    let r = rngs.get(stream);
    if (!r) rngs.set(stream, (r = new Rng(seed, replication, stream)));
    return r;
  };
  let autoStream = 1000;
  const streamOf = new Map<object, number>();
  const streamFor = (key: object, explicit?: number) => {
    if (explicit !== undefined) return explicit;
    let s = streamOf.get(key);
    if (s === undefined) streamOf.set(key, (s = autoStream++));
    return s;
  };
  for (const b of model.blocks) {
    if (b.type === 'evSchedule') streamFor(b.delay, b.delay.stream);
    if (b.type === 'decide') streamFor(b, b.stream);
  }
  const exprRng = rng(999);

  // --- Estado
  let tnow = 0;
  const fel = new EventList<Ev>();
  /** Acontecimentos planeados de cada tipo (para NAF). */
  const pending = new Map<string, number>();
  const vars = new Map(model.variables.map((v) => [v.name, v.initial]));
  const attrDefaults = model.attributes.map((a) => [a.name, a.initial] as const);
  const files = new Map((model.files ?? []).map((f) => [f.name, new FileState(f)]));
  const capacityOf = (f: FileState) => (f.def.capacity ? (vars.get(f.def.capacity) ?? 0) : Infinity);
  const entityTypes: string[] = [];
  let entitySeq = 0;

  // --- Estatísticas
  const entityStats = new Map<string, { created: number; out: number; tis: Tally; wip: TimeWeighted }>();
  const typeStats = (type: string) => {
    let s = entityStats.get(type);
    if (!s) entityStats.set(type, (s = { created: 0, out: 0, tis: new Tally(), wip: new TimeWeighted(tnow, 0) }));
    return s;
  };
  const wipTotal = new TimeWeighted(0, 0);
  const records = new Map<string, { kind: string; tally: Tally; count: number }>();
  for (const b of model.blocks) {
    if (b.type === 'record' && !records.has(b.statistic)) records.set(b.statistic, { kind: b.kind, tally: new Tally(), count: 0 });
  }
  const lastPass = new Map<string, number>();
  const timeStats = (model.timeStatistics ?? []).map((t) => ({ name: t.name, expr: compiled(t.expression), stat: new TimeWeighted(0, 0) }));
  /** Inserções em cada ficheiro de recursos (número de ocupações). */
  let statsStart = 0;

  // --- Expressões: os atributos são os da entidade atual da rotina
  const ctxFor = (entity: Entity | null): EvalContext => ({
    value(name) {
      if (name === 'TNOW') return tnow;
      if (entity) {
        if (name === 'createTime') return entity.createTime;
        if (name === 'entityType') return entity.typeIndex;
        const a = entity.attrs.get(name);
        if (a !== undefined) return a;
      }
      return vars.get(name) ?? 0;
    },
    nq: (f) => files.get(f)?.items.length ?? 0,
    nr: () => 0,
    mr: () => 0,
    naf: (k) => pending.get(eventIdByKey.get(k) ?? '') ?? 0,
    stat(fn, name) {
      const f = files.get(name);
      if (!f) return 0;
      switch (fn) {
        case 'TMF': return f.wait.n ? f.wait.mean : 0;
        case 'TXF': return f.wait.n ? f.wait.max : 0;
        case 'NMF': return f.length.mean(tnow);
        case 'NXF': return f.length.max;
        case 'NTF': return f.entered;
        default: return 0;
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
  const draw = (d: Distribution, entity: Entity | null) => sample(d, rng(streamFor(d, d.stream)), (src) => evaluate(src, entity));

  const tr = (entity: Entity | null, kind: TraceKind, blockId: string, text: string, extra: Partial<TraceEntry> = {}) =>
    T!({ t: tnow, entity: entity?.id ?? 0, entityType: entity?.type ?? '', kind, blockId, text, ...extra });

  const schedule = (time: number, blockId: string, entity: Entity | null, newType?: string) => {
    fel.push(time, { kind: 'event', blockId, entity, ...(newType !== undefined ? { newType } : {}) });
    pending.set(blockId, (pending.get(blockId) ?? 0) + 1);
  };

  const newEntity = (type: string): Entity => {
    let typeIndex = entityTypes.indexOf(type);
    if (typeIndex < 0) typeIndex = entityTypes.push(type) - 1;
    const s = typeStats(type);
    s.created++;
    s.wip.add(tnow, 1);
    wipTotal.add(tnow, 1);
    return { id: ++entitySeq, type, typeIndex, createTime: tnow, attrs: new Map(attrDefaults) };
  };

  const dispose = (e: Entity) => {
    const s = typeStats(e.type);
    s.out++;
    s.tis.add(tnow - e.createTime);
    s.wip.add(tnow, -1);
    wipTotal.add(tnow, -1);
  };

  /** Executa a rotina que começa no bloco `routineId`, com a entidade do acontecimento. */
  const runRoutine = (routineId: string, current: Entity | null) => {
    let removed: Entity | null = null;
    const routineName = blocks.get(routineId)?.name ?? '?';
    const pick = (ref: EntityRef, b: Block): Entity => {
      const e = ref === 'removed' ? removed : current;
      if (!e) {
        throw new SimulationError(
          ref === 'removed'
            ? L(`bloco "${b.name}" (rotina ${routineName}): ainda não foi retirada nenhuma entidade de um ficheiro nesta rotina`, `block "${b.name}" (routine ${routineName}): no entity has been removed from a file in this routine yet`)
            : L(`bloco "${b.name}" (rotina ${routineName}): esta rotina não tem entidade atual`, `block "${b.name}" (routine ${routineName}): this routine has no current entity`),
        );
      }
      return e;
    };
    let blockId: string | undefined = routineId;
    let steps = 0;
    while (blockId) {
      if (++steps > MAX_STEPS_PER_ROUTINE) throw new SimulationError(L(`a rotina ${routineName} parece estar num ciclo infinito (t = ${fmt(tnow)})`, `routine ${routineName} seems to be in an infinite loop (t = ${fmt(tnow)})`));
      const b = blocks.get(blockId)!;
      let port = 'out';
      switch (b.type) {
        case 'evStart':
        case 'evEvent':
          break;
        case 'evSchedule': {
          const target = blocks.get(b.eventId);
          const d = draw(b.delay, current);
          if (!(d >= 0)) throw new SimulationError(L(`bloco "${b.name}": o atraso deu ${fmt(d)} (tem de ser ≥ 0)`, `block "${b.name}": the delay was ${fmt(d)} (must be ≥ 0)`));
          if (b.entity === 'new') {
            schedule(tnow + d, b.eventId, null, b.entityType?.trim() || 'Entidade');
            if (T) tr(current, 'delay', b.id, L(`planeia ${target?.name ?? '?'} para t = ${fmt(tnow + d)}, com uma entidade nova`, `schedules ${target?.name ?? '?'} for t = ${fmt(tnow + d)}, with a new entity`), { until: tnow + d, details: [L(`atraso: ${describeDistribution(b.delay)} = ${fmt(d)}`, `delay: ${describeDistribution(b.delay)} = ${fmt(d)}`)] });
          } else {
            const e = pick(b.entity, b);
            schedule(tnow + d, b.eventId, e);
            if (T) tr(e, 'delay', b.id, L(`planeia ${target?.name ?? '?'} para t = ${fmt(tnow + d)}`, `schedules ${target?.name ?? '?'} for t = ${fmt(tnow + d)}`), { until: tnow + d, details: [L(`atraso: ${describeDistribution(b.delay)} = ${fmt(d)}`, `delay: ${describeDistribution(b.delay)} = ${fmt(d)}`), L(`entidade ${b.entity === 'current' ? 'atual' : 'retirada'} n.º ${e.id}`, `${b.entity === 'current' ? 'current' : 'removed'} entity #${e.id}`)] });
          }
          break;
        }
        case 'evInsert': {
          const f = files.get(b.file)!;
          const e = pick(b.entity, b);
          const cap = capacityOf(f);
          if (f.items.length >= cap) {
            throw new SimulationError(L(`bloco "${b.name}" (rotina ${routineName}): o ficheiro de recursos ${f.def.name} está cheio (${f.items.length} de ${cap}) em t = ${fmt(tnow)}. Verifique a capacidade com um Decidir antes de inserir.`, `block "${b.name}" (routine ${routineName}): the resource file ${f.def.name} is full (${f.items.length} of ${cap}) at t = ${fmt(tnow)}. Check the capacity with a Decide block before inserting.`));
          }
          f.insert(e, tnow);
          if (T) tr(e, 'queue', b.id, L(`entra em ${f.def.name} (${f.items.length} no ficheiro)`, `enters ${f.def.name} (${f.items.length} in the file)`));
          break;
        }
        case 'evRemove': {
          const f = files.get(b.file)!;
          if (b.which === 'current') {
            const e = pick('current', b);
            const i = f.items.findIndex((w) => w.entity === e);
            if (i < 0) throw new SimulationError(L(`bloco "${b.name}" (rotina ${routineName}): a entidade n.º ${e.id} não está no ficheiro ${f.def.name}`, `block "${b.name}" (routine ${routineName}): entity #${e.id} is not in file ${f.def.name}`));
            f.removeAt(i, tnow);
            if (T) tr(e, 'leaveQueue', b.id, L(`sai de ${f.def.name}`, `leaves ${f.def.name}`));
          } else if (f.items.length === 0) {
            throw new SimulationError(L(`bloco "${b.name}" (rotina ${routineName}): o ficheiro ${f.def.name} está vazio em t = ${fmt(tnow)}. Verifique se há entidades com um Decidir antes de retirar.`, `block "${b.name}" (routine ${routineName}): file ${f.def.name} is empty at t = ${fmt(tnow)}. Check for entities with a Decide block before removing.`));
          } else {
            removed = f.removeAt(0, tnow);
            if (T) tr(removed, 'leaveQueue', b.id, L(`retirada de ${f.def.name} (n.º ${removed.id})`, `removed from ${f.def.name} (#${removed.id})`));
          }
          break;
        }
        case 'evEnd':
          if (T) tr(current, 'end', b.id, L(`fim do acontecimento; o motor passa ao seguinte da lista`, `end of event; the engine moves on to the next in the list`));
          return;
        case 'evDispose': {
          const e = pick(b.entity, b);
          dispose(e);
          if (T) tr(e, 'dispose', b.id, L(`sai do sistema; tempo no sistema ${fmt(tnow - e.createTime)}`, `leaves the system; time in system ${fmt(tnow - e.createTime)}`));
          break;
        }
        case 'assign': {
          const e = b.entity === 'removed' ? removed : current;
          for (const a of b.assignments) {
            const v = evaluate(a.expression, current);
            if (a.target === 'attribute') {
              if (!e) throw new SimulationError(L(`bloco "${b.name}" (rotina ${routineName}): não há entidade para guardar o atributo ${a.name}`, `block "${b.name}" (routine ${routineName}): there is no entity to store attribute ${a.name}`));
              e.attrs.set(a.name, v);
            } else vars.set(a.name, v);
            if (T) tr(e, 'assign', b.id, L(`${a.target === 'attribute' ? 'atributo' : 'variável'} ${a.name} = ${fmt(v)}`, `${a.target === 'attribute' ? 'attribute' : 'variable'} ${a.name} = ${fmt(v)}`));
          }
          break;
        }
        case 'decide': {
          port = b.elsePort;
          if (b.mode === 'chance') {
            const u = rng(streamFor(b, b.stream)).next();
            let acc = 0;
            for (const br of b.branches) {
              acc += br.probability ?? 0;
              if (u < acc) { port = br.port; break; }
            }
          } else {
            // condition, queue e active: todos avaliam a condição de cada ramo,
            // com os atributos da entidade escolhida (atual ou retirada).
            const e = b.entity === 'removed' ? removed : current;
            for (const br of b.branches) {
              if (evaluate(br.condition ?? '0', e)) { port = br.port; break; }
            }
          }
          if (T) tr(current, 'decide', b.id, L(`segue por ${b.branches.find((br) => br.port === port)?.label ?? (b.mode === 'queue' || b.mode === 'active' ? 'Não' : 'Senão')}`, `goes via ${b.branches.find((br) => br.port === port)?.label ?? (b.mode === 'queue' || b.mode === 'active' ? 'No' : 'Else')}`), { result: port !== b.elsePort });
          break;
        }
        case 'record': {
          const e = b.entity === 'removed' ? removed : current;
          const r = records.get(b.statistic)!;
          r.count++;
          if (b.kind === 'interval') {
            const since = b.since === 'createTime' ? (e?.createTime ?? 0) : (e?.attrs.get(b.since ?? '') ?? vars.get(b.since ?? '') ?? 0);
            r.tally.add(tnow - since);
          } else if (b.kind === 'timeBetween') {
            const last = lastPass.get(b.id);
            if (last !== undefined) r.tally.add(tnow - last);
            lastPass.set(b.id, tnow);
          } else if (b.kind === 'expression') r.tally.add(evaluate(b.expression ?? '0', e));
          if (T) tr(e, 'record', b.id, L(`regista ${b.statistic}`, `records ${b.statistic}`));
          break;
        }
        default:
          throw new SimulationError(L(`o bloco "${b.name}" não pode ser usado no Planeamento de Acontecimentos`, `block "${b.name}" cannot be used in Event Scheduling`));
      }
      const to = next.get(`${b.id}:${port}`);
      if (!to) throw new SimulationError(L(`bloco "${b.name}" (rotina ${routineName}): a saída não está ligada. Termine a rotina com um bloco Terminar acontecimento.`, `block "${b.name}" (routine ${routineName}): the exit is not connected. End the routine with an End event block.`));
      if (T) tr(current, 'move', b.id, L(`segue para ${blocks.get(to)?.name ?? '?'}`, `moves to ${blocks.get(to)?.name ?? '?'}`), { to, port });
      blockId = to;
    }
  };

  const snapshot = (routineId: string, entity: Entity | null) => {
    if (!opts.eventSnapshot) return;
    const list: (EventSnapshot['fel'][number] & { seq: number })[] = [];
    fel.forEachOrdered((time, seq, ev) => {
      if (ev.kind === 'event') list.push({ t: time, seq, eventId: ev.blockId, entity: ev.entity?.id ?? 0, ...(ev.newType !== undefined ? { newType: ev.newType } : {}) });
    });
    list.sort((a, b) => a.t - b.t || a.seq - b.seq);
    opts.eventSnapshot({
      t: tnow,
      routineId,
      entity: entity?.id ?? 0,
      fel: list.map(({ seq: _s, ...x }) => x),
      files: Object.fromEntries([...files.values()].map((f) => [f.def.name, f.items.map((w) => w.entity.id)])),
      variables: Object.fromEntries(vars),
    });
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
    for (const f of files.values()) {
      f.length.reset(tnow);
      f.wait.reset();
      f.entered = 0;
    }
    for (const r of records.values()) {
      r.tally.reset();
      r.count = 0;
    }
    lastPass.clear();
    for (const t of timeStats) t.stat.reset(tnow);
  };

  // --- Inicialização
  if (warmUp > 0) fel.push(warmUp, { kind: 'warmup' });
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
  for (let k = 1; k <= bins; k++) fel.push(k === bins ? runLength : k * binWidth, { kind: 'sample' });
  fel.push(runLength, { kind: 'end' }, true);
  if (startBlock) {
    runRoutine(startBlock.id, null);
    snapshot(startBlock.id, null);
  }
  updateTimeStats();

  // --- Ciclo principal: próximo acontecimento, avançar o relógio, executar a rotina
  let count = 0;
  let nextProgress = runLength / 50;
  for (;;) {
    const item = fel.pop();
    if (!item || item.time > runLength) break;
    tnow = item.time;
    const ev = item.ev;
    if (ev.kind === 'end') break;
    if (ev.kind === 'sample') {
      for (const f of files.values()) {
        const v = binMean(f, f.length);
        (series!.queues[f.def.name] ??= []).push(v);
        if (f.def.capacity) (series!.resources[f.def.name] ??= []).push(v);
      }
      series!.system.push(binMean(wipTotal, wipTotal));
      continue;
    }
    if (ev.kind === 'warmup') {
      resetStats();
      continue;
    }
    if (++count > maxEvents) throw new SimulationError(L(`limite de ${maxEvents.toLocaleString('pt-PT')} acontecimentos atingido (t = ${tnow.toFixed(2)})`, `limit of ${maxEvents.toLocaleString('en-GB')} events reached (t = ${tnow.toFixed(2)})`));
    if (opts.onProgress && tnow >= nextProgress) {
      opts.onProgress(tnow / runLength);
      nextProgress += runLength / 50;
    }
    pending.set(ev.blockId, (pending.get(ev.blockId) ?? 1) - 1);
    const entity = ev.newType !== undefined ? newEntity(ev.newType) : ev.entity;
    if (T) tr(entity, 'create', ev.blockId, L(`acontecimento ${blocks.get(ev.blockId)?.name ?? '?'}${ev.newType !== undefined && entity ? ` (entidade nova n.º ${entity.id})` : ''}`, `event ${blocks.get(ev.blockId)?.name ?? '?'}${ev.newType !== undefined && entity ? ` (new entity #${entity.id})` : ''}`));
    runRoutine(ev.blockId, entity);
    snapshot(ev.blockId, entity);
    updateTimeStats();
  }
  tnow = runLength;

  // --- Resultados (mesmo formato do Fluxo do Processo)
  const tally = (t: Tally): TallyResult => ({ mean: t.mean, sd: t.sd, min: t.n ? t.min : NaN, max: t.n ? t.max : NaN, n: t.n });
  const tw = (t: TimeWeighted): TimeResult => ({ mean: t.mean(tnow), min: t.min, max: t.max, final: t.value });
  const active = [...files.values()].filter((f) => f.def.capacity);
  return {
    replication,
    observedTime: tnow - statsStart,
    events: count,
    entities: Object.fromEntries([...entityStats].map(([k, s]) => [k, { created: s.created, out: s.out, timeInSystem: tally(s.tis), wip: tw(s.wip) }])),
    queues: Object.fromEntries([...files.values()].map((f) => [f.def.name, { length: tw(f.length), waitingTime: tally(f.wait), entered: f.entered }])),
    resources: Object.fromEntries(
      active.map((f) => {
        const busy = tw(f.length);
        const capacity = capacityOf(f);
        return [f.def.name, { name: f.def.name, capacity, busy, utilization: capacity > 0 ? busy.mean / capacity : NaN, seized: f.entered }];
      }),
    ),
    records: Object.fromEntries([...records].map(([k, r]) => [k, { ...tally(r.tally), kind: r.kind, count: r.count }])),
    timeStatistics: Object.fromEntries(timeStats.map((t) => [t.name, tw(t.stat)])),
    variables: Object.fromEntries(vars),
    ...(opts.finalExpressions ? { custom: Object.fromEntries(opts.finalExpressions.map((f) => [f.name, evaluate(f.expression, null)])) } : {}),
    ...(series ? { series } : {}),
  };
}
