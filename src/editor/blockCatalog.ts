import type { Block, BlockType, Distribution, ModelMode } from '../model/types';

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
  hold: { label: 'Reter', color: '#0d9488', icon: '✋', description: 'Retém as entidades numa fila até uma condição ser verdadeira, até receber um sinal ou durante um tempo máximo' },
  batch: { label: 'Juntar', color: '#4d7c0f', icon: '📦', description: 'Junta N entidades num lote que segue como uma só (temporário ou permanente)' },
  separate: { label: 'Separar', color: '#0369a1', icon: '✂️', description: 'Desfaz um lote temporário ou cria cópias da entidade' },
  match: { label: 'Sincronizar', color: '#b45309', icon: '🔗', description: 'Espera até haver uma entidade em cada entrada (com o mesmo atributo, se quiser) e deixa-as sair juntas' },
  signal: { label: 'Sinal', color: '#7e22ce', icon: '📣', description: 'Envia um sinal que liberta as entidades retidas num Reter à espera desse sinal' },
  record: { label: 'Registar', color: '#4b5563', icon: '✎', description: 'Regista uma estatística definida pelo utilizador' },
  dispose: { label: 'Eliminar', color: '#dc2626', icon: '■', description: 'Saída das entidades do sistema' },
  evStart: { label: 'Início', color: '#1e40af', icon: '⏻', description: 'Rotina executada uma vez, no instante 0: planear as primeiras chegadas e dar valores iniciais' },
  evEvent: { label: 'Acontecimento', color: '#c2410c', icon: '⚡', description: 'Início da rotina de um tipo de acontecimento: o que muda no sistema quando ele ocorre' },
  evSchedule: { label: 'Planear acontecimento', color: '#7c3aed', icon: '⏲', description: 'Planeia um acontecimento para TNOW + atraso, com a entidade atual, a retirada ou uma nova' },
  evInsert: { label: 'Inserir no ficheiro', color: '#d97706', icon: '⤵', description: 'Insere a entidade num ficheiro (fila de espera ou ficheiro de ativos)' },
  evRemove: { label: 'Remover do ficheiro', color: '#059669', icon: '⤴', description: 'Retira a primeira entidade do ficheiro (ou a do acontecimento)' },
  evEnd: { label: 'Terminar acontecimento', color: '#334155', icon: '⏹', description: 'Termina a rotina: o motor passa ao acontecimento seguinte da lista' },
  evDispose: { label: 'Eliminar entidade', color: '#dc2626', icon: '■', description: 'A entidade sai do sistema; a rotina continua' },
};

/** Ordem dos blocos na paleta (Fluxo do Processo). */
export const PALETTE_ORDER: BlockType[] = ['create', 'process', 'decide', 'hold', 'signal', 'match', 'batch', 'separate', 'assign', 'seize', 'release', 'delay', 'record', 'dispose'];

/**
 * Paleta do Planeamento de Acontecimentos. Início e Acontecimento não aparecem:
 * cada rotina tem o seu separador no editor.
 */
export const EVENTS_PALETTE_ORDER: BlockType[] = ['evSchedule', 'evInsert', 'evRemove', 'decide', 'assign', 'record', 'evDispose', 'evEnd'];

export function paletteFor(mode: ModelMode): BlockType[] {
  return mode === 'events' ? EVENTS_PALETTE_ORDER : PALETTE_ORDER;
}

export const ENTITY_LABELS = { current: 'atual', removed: 'retirada', new: 'nova' } as const;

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
export function summarizeBlock(b: Block, resourceName: (id: string) => string, blockName: (id: string) => string = (id) => id): string {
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
    case 'decide':
      if (b.mode === 'queue') return `${b.file || '?'} tem entidades?`;
      if (b.mode === 'active') return `${b.file || '?'} tem lugar livre?`;
      return b.mode === 'chance'
        ? b.branches.map((br) => `${br.label} ${pct(br.probability ?? 0)}`).join(' · ') + ` · senão ${pct(elseProbability(b))}`
        : `por condição (${b.branches.length + 1} saídas)`;
    case 'batch': return `lote de ${b.size}` + (b.groupBy === 'attribute' ? ` · mesmo ${b.attribute ?? '?'}` : '') + (b.temporary ? ' · temporário' : ' · permanente') + (b.early ? ' · flexível' : '');
    case 'separate': return b.mode === 'duplicate' ? `${b.copies ?? '1'} cópia(s)` : 'desfaz o lote';
    case 'match': return `${b.inputs} entradas` + (b.matchBy === 'attribute' ? ` · mesmo ${b.attribute ?? '?'}` : '') + (b.group ? (b.groupTemporary === false ? ' · grupo permanente' : ' · grupo temporário') : '');
    case 'signal': return `sinal ${b.signal}` + (b.limit?.trim() ? ` · máx. ${b.limit}` : ' · todas');
    case 'hold':
      if (b.mode === 'signal') return `espera sinal ${b.signal ?? ''}`;
      if (b.mode === 'time') return `espera no máx. ${b.maxWait ?? '?'}` + (b.releaseCount && b.releaseCount.trim() !== '1' ? ` · liberta ${b.releaseCount}` : '');
      return (b.condition ? `até ${b.condition}` : '(sem condição)') + (b.releaseCount && b.releaseCount.trim() !== '1' ? ` · liberta ${b.releaseCount}` : '');
    case 'record': return b.statistic;
    case 'dispose': return '';
    case 'evStart': return 'no instante 0';
    case 'evEvent': return '';
    case 'evSchedule': return `${blockName(b.eventId)} em +${describeDistribution(b.delay)} · entidade ${ENTITY_LABELS[b.entity]}`;
    case 'evInsert': return `${b.file || '?'} ← entidade ${ENTITY_LABELS[b.entity]}`;
    case 'evRemove': return b.which === 'current' ? `${b.file || '?'} → entidade atual` : `${b.file || '?'} → primeira`;
    case 'evDispose': return `entidade ${ENTITY_LABELS[b.entity]}`;
    case 'evEnd': return 'próximo acontecimento';
  }
  return '';
}

function pct(p: number): string {
  return `${Math.round(p * 1000) / 10}%`;
}

/** Probabilidade da saída "senão" no modo por probabilidade. */
export function elseProbability(b: Extract<Block, { type: 'decide' }>): number {
  return Math.max(0, 1 - b.branches.reduce((s, br) => s + (br.probability ?? 0), 0));
}

/** Etiqueta mostrada sobre a ligação que sai de uma porta (só no Decidir). */
export function edgeLabel(b: Block, port: string): string {
  if (b.type === 'decide' && (b.mode === 'queue' || b.mode === 'active')) return port === b.elsePort ? 'Não' : 'Sim';
  if (b.type === 'separate' && b.mode === 'duplicate') return port === 'dup' ? 'Cópias' : 'Original';
  if (b.type !== 'decide') return '';
  const br = b.branches.find((x) => x.port === port);
  if (b.mode === 'chance') return br ? `${br.label} (${pct(br.probability ?? 0)})` : `Senão (${pct(elseProbability(b))})`;
  return br ? br.label : 'Senão';
}

/** Etiqueta curta junto à porta de saída do bloco. */
export function portLabel(b: Block, port: string): string {
  if (b.type === 'decide' && (b.mode === 'queue' || b.mode === 'active')) return port === b.elsePort ? 'Não' : 'Sim';
  if (b.type === 'separate' && b.mode === 'duplicate') return port === 'dup' ? 'Cópias' : 'Original';
  if (b.type !== 'decide') return '';
  const br = b.branches.find((x) => x.port === port);
  if (b.mode === 'chance') return br ? `${br.label} ${pct(br.probability ?? 0)}` : `Senão ${pct(elseProbability(b))}`;
  return br ? br.label : 'Senão';
}
