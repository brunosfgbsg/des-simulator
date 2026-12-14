import { submodelPath } from './submodels';
import type { Block, Distribution, Experiment, Model, ParameterValue, Scenario } from './types';

/**
 * Parâmetros do modelo que os cenários podem fazer variar. Cada parâmetro tem
 * uma chave estável (ex.: "resource:Recurso_1:capacity", "block:b3:duration")
 * usada para guardar os valores de cada cenário no próprio modelo.
 */
export type ParameterKind = 'int' | 'number' | 'prob' | 'distribution' | 'expression';

export interface ParameterDef {
  key: string;
  group: 'Recursos' | 'Chegadas' | 'Processos' | 'Decisões' | 'Lotes' | 'Reter' | 'Variáveis' | 'Atributos' | 'Acontecimentos';
  /** Elemento do modelo (recurso, bloco, variável...). */
  element: string;
  /** O que se altera (capacidade, duração...). */
  label: string;
  kind: ParameterKind;
  get: (m: Model) => ParameterValue;
  set: (m: Model, v: ParameterValue) => Model;
}

const setBlock = (m: Model, id: string, fn: (b: Block) => Block): Model => ({ ...m, blocks: m.blocks.map((b) => (b.id === id ? fn(b) : b)) });

/** Mantém o fluxo aleatório da distribuição original (números aleatórios comuns). */
const keepStream = (orig: Distribution, d: Distribution): Distribution => ({ ...d, stream: orig.stream });

export function listParameters(model: Model): ParameterDef[] {
  const out: ParameterDef[] = [];
  for (const r of model.resources) {
    out.push({
      key: `resource:${r.id}:capacity`,
      group: 'Recursos',
      element: r.name,
      label: 'Capacidade',
      kind: 'int',
      get: (m) => m.resources.find((x) => x.id === r.id)?.capacity ?? r.capacity,
      set: (m, v) => ({ ...m, resources: m.resources.map((x) => (x.id === r.id ? { ...x, capacity: Number(v) } : x)) }),
    });
  }
  const blockOf = (m: Model, id: string) => m.blocks.find((x) => x.id === id);
  // Blocos dentro de submodelos aparecem com o caminho, ex.: "Linha A › Montar".
  const elName = (b: { name: string; parent?: string }) => [...submodelPath(model, b.parent ?? null).map((s) => s.name), b.name].join(' › ');
  for (const b of model.blocks) {
    const id = b.id;
    if (b.type === 'create') {
      out.push({
        key: `block:${id}:interarrival`, group: 'Chegadas', element: elName(b), label: 'Tempo entre chegadas', kind: 'distribution',
        get: (m) => (blockOf(m, id) as typeof b).interarrival,
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), interarrival: keepStream((x as typeof b).interarrival, v as Distribution) })),
      });
      out.push({
        key: `block:${id}:batchSize`, group: 'Chegadas', element: elName(b), label: 'Entidades por chegada', kind: 'int',
        get: (m) => (blockOf(m, id) as typeof b).batchSize ?? 1,
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), batchSize: Number(v) })),
      });
    }
    if (b.type === 'process' || b.type === 'delay') {
      out.push({
        key: `block:${id}:duration`, group: 'Processos', element: elName(b), label: 'Duração', kind: 'distribution',
        get: (m) => (blockOf(m, id) as typeof b).duration,
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), duration: keepStream((x as typeof b).duration, v as Distribution) })),
      });
    }
    if (b.type === 'evSchedule') {
      out.push({
        key: `block:${id}:delay`, group: 'Acontecimentos', element: elName(b), label: 'Atraso', kind: 'distribution',
        get: (m) => (blockOf(m, id) as typeof b).delay,
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), delay: keepStream((x as typeof b).delay, v as Distribution) })),
      });
    }
    if ((b.type === 'process' && (b.action === 'seizeDelayRelease' || b.action === 'seizeDelay')) || b.type === 'seize') {
      out.push({
        key: `block:${id}:quantity`, group: 'Processos', element: elName(b), label: 'Quantidade do recurso', kind: 'int',
        get: (m) => (blockOf(m, id) as typeof b).quantity,
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), quantity: Number(v) })),
      });
    }
    if (b.type === 'decide' && b.mode === 'chance') {
      for (const br of b.branches) {
        out.push({
          key: `block:${id}:prob:${br.port}`, group: 'Decisões', element: elName(b), label: `Probabilidade "${br.label}"`, kind: 'prob',
          get: (m) => (blockOf(m, id) as typeof b).branches.find((x) => x.port === br.port)?.probability ?? 0,
          set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), branches: (x as typeof b).branches.map((y) => (y.port === br.port ? { ...y, probability: Number(v) } : y)) })),
        });
      }
    }
    if (b.type === 'batch') {
      out.push({
        key: `block:${id}:size`, group: 'Lotes', element: elName(b), label: 'Tamanho do lote', kind: 'expression',
        get: (m) => (blockOf(m, id) as typeof b).size,
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), size: String(v) })),
      });
      if (b.early && b.maxWait?.trim()) {
        out.push({
          key: `block:${id}:maxWait`, group: 'Lotes', element: elName(b), label: 'Tempo máximo de espera', kind: 'expression',
          get: (m) => (blockOf(m, id) as typeof b).maxWait ?? '',
          set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), maxWait: String(v) })),
        });
      }
    }
    if (b.type === 'separate' && b.mode === 'duplicate') {
      out.push({
        key: `block:${id}:copies`, group: 'Lotes', element: elName(b), label: 'Número de cópias', kind: 'expression',
        get: (m) => (blockOf(m, id) as typeof b).copies ?? '1',
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), copies: String(v) })),
      });
    }
    if (b.type === 'hold' && b.mode === 'time') {
      out.push({
        key: `block:${id}:holdMaxWait`, group: 'Reter', element: b.name, label: 'Tempo máximo de espera', kind: 'expression',
        get: (m) => (blockOf(m, id) as typeof b).maxWait ?? '',
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), maxWait: String(v) })),
      });
    }
    if (b.type === 'hold' && b.mode !== 'signal') {
      out.push({
        key: `block:${id}:releaseCount`, group: 'Reter', element: elName(b), label: 'Entidades a libertar', kind: 'expression',
        get: (m) => (blockOf(m, id) as typeof b).releaseCount ?? '1',
        set: (m, v) => setBlock(m, id, (x) => ({ ...(x as typeof b), releaseCount: String(v) })),
      });
    }
  }
  for (const v of model.variables) {
    out.push({
      key: `variable:${v.name}`, group: 'Variáveis', element: v.name, label: 'Valor inicial', kind: 'number',
      get: (m) => m.variables.find((x) => x.name === v.name)?.initial ?? v.initial,
      set: (m, val) => ({ ...m, variables: m.variables.map((x) => (x.name === v.name ? { ...x, initial: Number(val) } : x)) }),
    });
  }
  for (const a of model.attributes) {
    out.push({
      key: `attribute:${a.name}`, group: 'Atributos', element: a.name, label: 'Valor inicial', kind: 'number',
      get: (m) => m.attributes.find((x) => x.name === a.name)?.initial ?? a.initial,
      set: (m, val) => ({ ...m, attributes: m.attributes.map((x) => (x.name === a.name ? { ...x, initial: Number(val) } : x)) }),
    });
  }
  return out;
}

export const BASE_ID = 'base';

/** Experiência vazia: só o cenário Base. */
export function emptyExperiment(): Experiment {
  return { parameters: [], scenarios: [{ id: BASE_ID, name: 'Base', values: {} }] };
}

/** Modelo do cenário: o modelo com os valores do cenário nos parâmetros escolhidos. */
export function applyScenario(model: Model, scenario: Scenario): Model {
  const exp = model.experiment;
  let m: Model = { ...model, experiment: undefined };
  if (!exp || scenario.id === BASE_ID) return m;
  const defs = new Map(listParameters(model).map((p) => [p.key, p]));
  for (const key of exp.parameters) {
    const def = defs.get(key);
    const v = scenario.values[key];
    if (def && v !== undefined) m = def.set(m, v);
  }
  return m;
}

/** Valor de um parâmetro num cenário (o do modelo se o cenário não o alterar). */
export function scenarioValue(model: Model, scenario: Scenario, def: ParameterDef): ParameterValue {
  if (scenario.id === BASE_ID) return def.get(model);
  return scenario.values[def.key] ?? def.get(model);
}
