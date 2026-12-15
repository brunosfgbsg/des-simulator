import type { Block, BlockType, Model, ModelMode, Position } from './types';
import { MODEL_FORMAT_VERSION } from './types';
import { queueNameFor } from './queues';
import { defaultEventsModel, eventBlocks } from './events';
import { tr } from '../i18n';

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
    resources: [{ id: tr('Recurso_1', 'Resource_1'), name: tr('Recurso 1', 'Resource 1'), capacity: 1 }],
    blocks: [
      { id: 'criar', type: 'create', name: tr('Chegadas', 'Arrivals'), position: { x: 0, y: 0 }, entityType: tr('Entidade', 'Entity'), interarrival: { type: 'exponential', mean: 1 }, firstArrival: 0 },
      {
        id: 'processo', type: 'process', name: tr('Processo 1', 'Process 1'), position: { x: 260, y: 0 }, action: 'seizeDelayRelease', resourceId: tr('Recurso_1', 'Resource_1'), quantity: 1,
        duration: { type: 'triangular', min: 0.5, mode: 1, max: 1.5 }, queueName: queueNameFor(tr('Processo 1', 'Process 1')), queueDiscipline: 'FIFO',
      },
      { id: 'eliminar', type: 'dispose', name: tr('Saída', 'Exit'), position: { x: 520, y: 0 } },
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
    name: tr('Novo modelo', 'New model'),
    settings: { runLength: 1000, warmUp: 0, replications: 10, seed: 12345, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [],
    attributes: [],
    blocks: [],
    connections: [],
  };
}

const NAMES: Record<BlockType, string> = {
  create: tr('Chegada', 'Arrival'),
  process: tr('Processo', 'Process'),
  seize: tr('Ocupar', 'Seize'),
  release: tr('Libertar', 'Release'),
  delay: tr('Esperar', 'Delay'),
  assign: tr('Atribuir', 'Assign'),
  decide: tr('Decidir', 'Decide'),
  hold: tr('Reter', 'Hold'),
  signal: tr('Sinal', 'Signal'),
  match: tr('Sincronizar', 'Match'),
  batch: tr('Juntar', 'Batch'),
  separate: tr('Separar', 'Separate'),
  record: tr('Registar', 'Record'),
  dispose: tr('Saída', 'Exit'),
  evStart: tr('Início', 'Start'),
  evEvent: tr('Acontecimento', 'Event'),
  evSchedule: tr('Planear', 'Schedule'),
  evInsert: tr('Inserir', 'Insert'),
  evRemove: tr('Remover', 'Remove'),
  evDispose: tr('Eliminar', 'Dispose'),
  evEnd: tr('Terminar', 'End'),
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
      return { ...base, type, entityType: tr('Entidade', 'Entity'), interarrival: { type: 'exponential', mean: 10 }, firstArrival: 0 };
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
      return { ...base, type, mode: 'chance', branches: [{ port: 'p1', label: tr('Sim', 'Yes'), probability: 0.5 }], elsePort: 'senao' };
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
      return { ...base, name: model.blocks.some((b) => b.name === NAMES.evStart) ? name : NAMES.evStart, type };
    case 'evEvent':
      return { ...base, type };
    case 'evSchedule':
      return { ...base, type, eventId: eventBlocks(model)[0]?.id ?? '', delay: { type: 'exponential', mean: 1 }, entity: 'current', entityType: tr('Entidade', 'Entity') };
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
