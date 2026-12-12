import type { Block, BlockType, Distribution } from '../model/types';

export interface BlockInfo {
  label: string;
  color: string;
  icon: string;
  description: string;
}

/** Catálogo de blocos tal como aparecem na paleta do editor. */
export const BLOCK_CATALOG: Record<BlockType, BlockInfo> = {
  create: { label: 'Criar', color: '#2563eb', icon: '▶', description: 'Chegadas de entidades ao sistema' },
  process: { label: 'Processo', color: '#ea580c', icon: '⚙', description: 'Ocupa um recurso, espera um tempo e liberta-o (ações configuráveis)' },
  seize: { label: 'Ocupar recurso', color: '#d97706', icon: '⏸', description: 'Espera na fila até haver recurso livre e ocupa-o' },
  release: { label: 'Libertar recurso', color: '#059669', icon: '⏏', description: 'Liberta o recurso e serve o próximo da fila' },
  delay: { label: 'Esperar', color: '#7c3aed', icon: '⏱', description: 'Atraso com duração aleatória' },
  assign: { label: 'Atribuir', color: '#0891b2', icon: '=', description: 'Calcula variáveis globais ou atributos' },
  decide: { label: 'Decidir', color: '#db2777', icon: '◇', description: 'Escolhe o caminho por probabilidade ou condição' },
  record: { label: 'Registar', color: '#4b5563', icon: '✎', description: 'Regista uma estatística definida pelo utilizador' },
  dispose: { label: 'Eliminar', color: '#dc2626', icon: '■', description: 'Saída das entidades do sistema' },
};

/** Ordem dos blocos na paleta. */
export const PALETTE_ORDER: BlockType[] = ['create', 'process', 'decide', 'assign', 'seize', 'release', 'delay', 'record', 'dispose'];

export const PROCESS_ACTION_LABELS = {
  seizeDelayRelease: 'Ocupar, esperar, libertar',
  seizeDelay: 'Ocupar e esperar',
  delayRelease: 'Esperar e libertar',
  delay: 'Só esperar',
} as const;

export function describeDistribution(d: Distribution): string {
  switch (d.type) {
    case 'constant': return `${d.value}`;
    case 'uniform': return `UNIF(${d.min}, ${d.max})`;
    case 'exponential': return `EXPO(${d.mean})`;
    case 'normal': return `NORM(${d.mean}, ${d.sd})`;
    case 'lognormal': return `LOGN(${d.mean}, ${d.sd})`;
    case 'triangular': return `TRIA(${d.min}, ${d.mode}, ${d.max})`;
    case 'erlang': return `ERLA(${d.mean}, ${d.k})`;
    case 'weibull': return `WEIB(${d.shape}, ${d.scale})`;
    case 'discrete': return `DISC(${d.values.length} valores)`;
    case 'expression': return d.expr;
  }
  return '?';
}

/** Resumo de uma linha mostrado dentro do bloco no fluxograma. */
export function summarizeBlock(b: Block, resourceName: (id: string) => string): string {
  // eslint-disable-next-line default-case
  switch (b.type) {
    case 'create': return `cada ${describeDistribution(b.interarrival)}`;
    case 'process':
      return b.action === 'delay'
        ? describeDistribution(b.duration)
        : `${resourceName(b.resourceId ?? '')} ×${b.quantity} · ${describeDistribution(b.duration)}`;
    case 'seize': return `${resourceName(b.resourceId)} ×${b.quantity}`;
    case 'release': return `${resourceName(b.resourceId)} ×${b.quantity}`;
    case 'delay': return describeDistribution(b.duration);
    case 'assign': return b.assignments.map((a) => `${a.name} = ${a.expression}`).join('; ');
    case 'decide': return b.mode === 'chance' ? 'por probabilidade' : 'por condição';
    case 'record': return b.statistic;
    case 'dispose': return '';
  }
  return '';
}
