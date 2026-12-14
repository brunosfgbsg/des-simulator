import type { Block, BlockType, Model, ModelMode, Position } from './types';
import { MODEL_FORMAT_VERSION } from './types';
import { queueNameFor } from './queues';
import { defaultEventsModel, eventBlocks } from './events';

export function uniqueId(prefix: string, taken: Iterable<string>): string {
  const set = new Set(taken);
  let i = 1;
  while (set.has(`${prefix}${i}`)) i++;
  return `${prefix}${i}`;
}

/** Converte um nome livre num identificador válido para expressões. */
export function toIdentifier(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return /^[A-Za-z_]/.test(s) ? s : `r_${s}`;
}

/**
 * Modelo que aparece por omissão (e ao criar um modelo novo):
 * Criar EXPO(1) → Processo (Recurso 1, capacidade 1, quantidade 1, TRIA(0.5, 1, 1.5)) → Eliminar.
 */
export function defaultModel(mode: ModelMode = 'process'): Model {
  if (mode === 'events') return defaultEventsModel();
  return {
    ...emptyModel(),
    mode: 'process',
    settings: { runLength: 1440, warmUp: 0, replications: 10, seed: 12345, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [{ id: 'Recurso_1', name: 'Recurso 1', capacity: 1 }],
    blocks: [
      { id: 'criar', type: 'create', name: 'Chegadas', position: { x: 0, y: 0 }, entityType: 'Entidade', interarrival: { type: 'exponential', mean: 1 }, firstArrival: 0 },
      {
        id: 'processo', type: 'process', name: 'Processo 1', position: { x: 260, y: 0 }, action: 'seizeDelayRelease', resourceId: 'Recurso_1', quantity: 1,
        duration: { type: 'triangular', min: 0.5, mode: 1, max: 1.5 }, queueName: queueNameFor('Processo 1'), queueDiscipline: 'FIFO',
      },
      { id: 'eliminar', type: 'dispose', name: 'Saída', position: { x: 520, y: 0 } },
    ],
    connections: [
      { id: 'c1', from: 'criar', fromPort: 'out', to: 'processo' },
      { id: 'c2', from: 'processo', fromPort: 'out', to: 'eliminar' },
    ],
  };
}

export function emptyModel(): Model {
  return {
    formatVersion: MODEL_FORMAT_VERSION,
    name: 'Novo modelo',
    settings: { runLength: 1000, warmUp: 0, replications: 10, seed: 12345, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [],
    attributes: [],
    blocks: [],
    connections: [],
  };
}

const NAMES: Record<BlockType, string> = {
  create: 'Chegada',
  process: 'Processo',
  seize: 'Ocupar',
  release: 'Libertar',
  delay: 'Esperar',
  assign: 'Atribuir',
  decide: 'Decidir',
  hold: 'Reter',
  signal: 'Sinal',
  match: 'Sincronizar',
  batch: 'Juntar',
  separate: 'Separar',
  record: 'Registar',
  dispose: 'Saída',
  evStart: 'Início',
  evEvent: 'Acontecimento',
  evSchedule: 'Planear',
  evInsert: 'Inserir',
  evRemove: 'Remover',
  evDispose: 'Eliminar',
  evEnd: 'Terminar',
};

/** Cria um bloco novo com valores por omissão sensatos. */
export function createBlock(type: BlockType, position: Position, model: Model): Block {
  const id = uniqueId(`${type}_`, model.blocks.map((b) => b.id));
  const name = uniqueId(`${NAMES[type]} `, model.blocks.map((b) => b.name));
  const resourceId = model.resources[0]?.id ?? '';
  const queueName = () => queueNameFor(name);
  const base = { id, name, position };
  switch (type) {
    case 'create':
      return { ...base, type, entityType: 'Entidade', interarrival: { type: 'exponential', mean: 10 }, firstArrival: 0 };
    case 'process':
      return {
        ...base, type, action: 'seizeDelayRelease', resourceId, quantity: 1,
        duration: { type: 'triangular', min: 1, mode: 2, max: 4 }, queueName: queueName(), queueDiscipline: 'FIFO',
      };
    case 'seize':
      return { ...base, type, resourceId, quantity: 1, queueName: queueName(), queueDiscipline: 'FIFO' };
    case 'release':
      return { ...base, type, resourceId, quantity: 1 };
    case 'delay':
      return { ...base, type, duration: { type: 'constant', value: 1 } };
    case 'assign':
      return { ...base, type, assignments: [] };
    case 'decide':
      return { ...base, type, mode: 'chance', branches: [{ port: 'p1', label: 'Sim', probability: 0.5 }], elsePort: 'senao' };
    case 'hold':
      return { ...base, type, mode: 'condition', condition: '', releaseCount: '1', signal: '1', queueName: queueName(), queueDiscipline: 'FIFO' };
    case 'signal':
      return { ...base, type, signal: '1', limit: '' };
    case 'batch':
      return { ...base, type, size: '2', groupBy: 'any', temporary: true, queueName: queueName(), queueDiscipline: 'FIFO' };
    case 'separate':
      return { ...base, type, mode: 'split', copies: '1' };
    case 'match':
      return { ...base, type, inputs: 2, matchBy: 'any', queueName: queueName() };
    case 'record':
      return { ...base, type, statistic: name, kind: 'interval', since: 'createTime' };
    case 'dispose':
      return { ...base, type };
    case 'evStart':
      return { ...base, name: model.blocks.some((b) => b.name === 'Início') ? name : 'Início', type };
    case 'evEvent':
      return { ...base, type };
    case 'evSchedule':
      return { ...base, type, eventId: eventBlocks(model)[0]?.id ?? '', delay: { type: 'exponential', mean: 1 }, entity: 'current', entityType: 'Entidade' };
    case 'evInsert':
      return { ...base, type, file: model.files?.[0]?.name ?? '', entity: 'current' };
    case 'evRemove':
      return { ...base, type, file: model.files?.[0]?.name ?? '', which: 'first' };
    case 'evDispose':
      return { ...base, type, entity: 'current' };
    case 'evEnd':
      return { ...base, type };
  }
}
