import type { Block, BlockType, Model, Position } from './types';
import { MODEL_FORMAT_VERSION } from './types';
import { queueNameFor } from './queues';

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
  record: 'Registar',
  dispose: 'Saída',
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
      return { ...base, type, condition: '', queueName: queueName(), queueDiscipline: 'FIFO' };
    case 'record':
      return { ...base, type, statistic: name, kind: 'interval', since: 'createTime' };
    case 'dispose':
      return { ...base, type };
  }
}
