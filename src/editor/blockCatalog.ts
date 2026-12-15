import type { Block, BlockType, Distribution, ModelMode } from '../model/types';
import { exprForDisplay } from '../model/expr';
import { tr } from '../i18n';

export interface BlockInfo {
  label: string;
  color: string;
  icon: string;
  description: string;
}

/** Catálogo de blocos tal como aparecem na paleta do editor. */
export const BLOCK_CATALOG: Record<BlockType, BlockInfo> = {
  create: { label: tr('Criar', 'Create'), color: '#2563eb', icon: '▶', description: tr('Chegadas de entidades ao sistema', 'Entities arriving to the system') },
  process: { label: tr('Processo', 'Process'), color: '#ea580c', icon: '⚙', description: tr('Ocupa um recurso, espera um tempo e liberta-o (ações configuráveis)', 'Seizes a resource, delays for a time and releases it (configurable actions)') },
  seize: { label: tr('Ocupar recurso', 'Seize'), color: '#d97706', icon: '⏸', description: tr('Espera na fila até haver recurso livre e ocupa-o', 'Waits in the queue until the resource is free and seizes it') },
  release: { label: tr('Libertar recurso', 'Release'), color: '#059669', icon: '⏏', description: tr('Liberta o recurso e serve o próximo da fila', 'Releases the resource and serves the next in the queue') },
  delay: { label: tr('Esperar', 'Delay'), color: '#7c3aed', icon: '⏱', description: tr('Atraso com duração aleatória', 'Delay with a random duration') },
  assign: { label: tr('Atribuir', 'Assign'), color: '#0891b2', icon: '=', description: tr('Calcula variáveis globais ou atributos', 'Computes global variables or attributes') },
  decide: { label: tr('Decidir', 'Decide'), color: '#db2777', icon: '◇', description: tr('Escolhe o caminho por probabilidade ou condição', 'Chooses the path by probability or condition') },
  hold: { label: tr('Reter', 'Hold'), color: '#0d9488', icon: '✋', description: tr('Retém as entidades numa fila até uma condição ser verdadeira, até receber um sinal ou durante um tempo máximo', 'Holds entities in a queue until a condition is true, until a signal arrives or for a maximum time') },
  batch: { label: tr('Juntar', 'Batch'), color: '#4d7c0f', icon: '📦', description: tr('Junta N entidades num lote que segue como uma só (temporário ou permanente)', 'Groups N entities into a batch that moves as one (temporary or permanent)') },
  separate: { label: tr('Separar', 'Separate'), color: '#0369a1', icon: '✂️', description: tr('Desfaz um lote temporário ou cria cópias da entidade', 'Splits a temporary batch or creates copies of the entity') },
  match: { label: tr('Sincronizar', 'Match'), color: '#b45309', icon: '🔗', description: tr('Espera até haver uma entidade em cada entrada (com o mesmo atributo, se quiser) e deixa-as sair juntas', 'Waits until there is one entity at each input (with the same attribute, if wanted) and lets them leave together') },
  signal: { label: tr('Sinal', 'Signal'), color: '#7e22ce', icon: '📣', description: tr('Envia um sinal que liberta as entidades retidas num Reter à espera desse sinal', 'Sends a signal that releases the entities waiting for it in a Hold block') },
  record: { label: tr('Registar', 'Record'), color: '#4b5563', icon: '✎', description: tr('Regista uma estatística definida pelo utilizador', 'Records a user-defined statistic') },
  dispose: { label: tr('Eliminar', 'Dispose'), color: '#dc2626', icon: '■', description: tr('Saída das entidades do sistema', 'Entities leave the system') },
  evStart: { label: tr('Início', 'Start'), color: '#1e40af', icon: '⏻', description: tr('Rotina executada uma vez, no instante 0: planear as primeiras chegadas e dar valores iniciais', 'Routine run once, at time 0: schedule the first arrivals and set initial values') },
  evEvent: { label: tr('Acontecimento', 'Event'), color: '#c2410c', icon: '⚡', description: tr('Início da rotina de um tipo de acontecimento: o que muda no sistema quando ele ocorre', 'Start of the routine of an event type: what changes in the system when it occurs') },
  evSchedule: { label: tr('Planear acontecimento', 'Schedule event'), color: '#7c3aed', icon: '⏲', description: tr('Planeia um acontecimento para TNOW + atraso, com a entidade atual, a retirada ou uma nova', 'Schedules an event at TNOW + delay, with the current entity, the removed one or a new one') },
  evInsert: { label: tr('Inserir no ficheiro', 'Insert into file'), color: '#d97706', icon: '⤵', description: tr('Insere a entidade num ficheiro (fila de espera ou ficheiro de recursos)', 'Inserts the entity into a file (queue or resource file)') },
  evRemove: { label: tr('Remover do ficheiro', 'Remove from file'), color: '#059669', icon: '⤴', description: tr('Retira a primeira entidade do ficheiro (ou a do acontecimento)', "Removes the first entity from the file (or the event's entity)") },
  evEnd: { label: tr('Terminar acontecimento', 'End event'), color: '#334155', icon: '⏹', description: tr('Termina a rotina: o motor passa ao acontecimento seguinte da lista', 'Ends the routine: the engine moves on to the next event in the list') },
  evDispose: { label: tr('Eliminar entidade', 'Dispose entity'), color: '#dc2626', icon: '■', description: tr('A entidade sai do sistema; a rotina continua', 'The entity leaves the system; the routine continues') },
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

export const ENTITY_LABELS = { current: tr('atual', 'current'), removed: tr('retirada', 'removed'), new: tr('nova', 'new') } as const;

export const PROCESS_ACTION_LABELS = {
  seizeDelayRelease: tr('Ocupar, esperar, libertar', 'Seize, delay, release'),
  seizeDelay: tr('Ocupar e esperar', 'Seize and delay'),
  delayRelease: tr('Esperar e libertar', 'Delay and release'),
  delay: tr('Só esperar', 'Delay only'),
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
    case 'discrete': return tr(`DISC(${d.values.length} valores)`, `DISC(${d.values.length} values)`);
    case 'expression': return exprForDisplay(d.expr);
  }
  return '?';
}

/** Resumo de uma linha mostrado dentro do bloco no fluxograma. */
export function summarizeBlock(b: Block, resourceName: (id: string) => string, blockName: (id: string) => string = (id) => id): string {
  // eslint-disable-next-line default-case
  switch (b.type) {
    case 'create': return tr(`cada ${describeDistribution(b.interarrival)}`, `every ${describeDistribution(b.interarrival)}`);
    case 'process':
      return b.action === 'delay'
        ? describeDistribution(b.duration)
        : `${resourceName(b.resourceId ?? '')} ×${b.quantity} · ${describeDistribution(b.duration)}`;
    case 'seize': return `${resourceName(b.resourceId)} ×${b.quantity}`;
    case 'release': return `${resourceName(b.resourceId)} ×${b.quantity}`;
    case 'delay': return describeDistribution(b.duration);
    case 'assign': return b.assignments.map((a) => `${a.name} = ${exprForDisplay(a.expression)}`).join('; ');
    case 'decide':
      if (b.mode === 'queue') return tr(`${b.file || '?'} tem entidades?`, `${b.file || '?'} has entities?`);
      if (b.mode === 'active') return tr(`${b.file || '?'} tem lugar livre?`, `${b.file || '?'} has free space?`);
      return b.mode === 'chance'
        ? b.branches.map((br) => `${br.label} ${pct(br.probability ?? 0)}`).join(' · ') + tr(` · senão ${pct(elseProbability(b))}`, ` · else ${pct(elseProbability(b))}`)
        : tr(`por condição (${b.branches.length + 1} saídas)`, `by condition (${b.branches.length + 1} exits)`);
    case 'batch': return tr(`lote de ${b.size}`, `batch of ${b.size}`) + (b.groupBy === 'attribute' ? tr(` · mesmo ${b.attribute ?? '?'}`, ` · same ${b.attribute ?? '?'}`) : '') + (b.temporary ? tr(' · temporário', ' · temporary') : tr(' · permanente', ' · permanent')) + (b.early ? tr(' · flexível', ' · flexible') : '');
    case 'separate': return b.mode === 'duplicate' ? tr(`${b.copies ?? '1'} cópia(s)`, `${b.copies ?? '1'} copy(ies)`) : tr('desfaz o lote', 'splits the batch');
    case 'match': return tr(`${b.inputs} entradas`, `${b.inputs} inputs`) + (b.matchBy === 'attribute' ? tr(` · mesmo ${b.attribute ?? '?'}`, ` · same ${b.attribute ?? '?'}`) : '') + (b.group ? (b.groupTemporary === false ? tr(' · grupo permanente', ' · permanent group') : tr(' · grupo temporário', ' · temporary group')) : '');
    case 'signal': return tr(`sinal ${b.signal}`, `signal ${b.signal}`) + (b.limit?.trim() ? tr(` · máx. ${b.limit}`, ` · max ${b.limit}`) : tr(' · todas', ' · all'));
    case 'hold':
      if (b.mode === 'signal') return tr(`espera sinal ${b.signal ?? ''}`, `waits for signal ${b.signal ?? ''}`);
      if (b.mode === 'time') return tr(`espera no máx. ${b.maxWait ?? '?'}`, `waits at most ${b.maxWait ?? '?'}`) + (b.releaseCount && b.releaseCount.trim() !== '1' ? tr(` · liberta ${b.releaseCount}`, ` · releases ${b.releaseCount}`) : '');
      return (b.condition ? tr(`até ${exprForDisplay(b.condition)}`, `until ${exprForDisplay(b.condition)}`) : tr('(sem condição)', '(no condition)')) + (b.releaseCount && b.releaseCount.trim() !== '1' ? tr(` · liberta ${b.releaseCount}`, ` · releases ${b.releaseCount}`) : '');
    case 'record': return b.statistic;
    case 'dispose': return '';
    case 'evStart': return tr('no instante 0', 'at time 0');
    case 'evEvent': return '';
    case 'evSchedule': return tr(`${blockName(b.eventId)} em +${describeDistribution(b.delay)} · entidade ${ENTITY_LABELS[b.entity]}`, `${blockName(b.eventId)} at +${describeDistribution(b.delay)} · ${ENTITY_LABELS[b.entity]} entity`);
    case 'evInsert': return tr(`${b.file || '?'} ← entidade ${ENTITY_LABELS[b.entity]}`, `${b.file || '?'} ← ${ENTITY_LABELS[b.entity]} entity`);
    case 'evRemove': return b.which === 'current' ? tr(`${b.file || '?'} → entidade atual`, `${b.file || '?'} → current entity`) : tr(`${b.file || '?'} → primeira`, `${b.file || '?'} → first`);
    case 'evDispose': return tr(`entidade ${ENTITY_LABELS[b.entity]}`, `${ENTITY_LABELS[b.entity]} entity`);
    case 'evEnd': return tr('próximo acontecimento', 'next event');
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
  if (b.type === 'decide' && (b.mode === 'queue' || b.mode === 'active')) return port === b.elsePort ? tr('Não', 'No') : tr('Sim', 'Yes');
  if (b.type === 'separate' && b.mode === 'duplicate') return port === 'dup' ? tr('Cópias', 'Copies') : 'Original';
  if (b.type !== 'decide') return '';
  const br = b.branches.find((x) => x.port === port);
  if (b.mode === 'chance') return br ? `${br.label} (${pct(br.probability ?? 0)})` : `${tr('Senão', 'Else')} (${pct(elseProbability(b))})`;
  return br ? br.label : tr('Senão', 'Else');
}

/** Etiqueta curta junto à porta de saída do bloco. */
export function portLabel(b: Block, port: string): string {
  if (b.type === 'decide' && (b.mode === 'queue' || b.mode === 'active')) return port === b.elsePort ? tr('Não', 'No') : tr('Sim', 'Yes');
  if (b.type === 'separate' && b.mode === 'duplicate') return port === 'dup' ? tr('Cópias', 'Copies') : 'Original';
  if (b.type !== 'decide') return '';
  const br = b.branches.find((x) => x.port === port);
  if (b.mode === 'chance') return br ? `${br.label} ${pct(br.probability ?? 0)}` : `${tr('Senão', 'Else')} ${pct(elseProbability(b))}`;
  return br ? br.label : tr('Senão', 'Else');
}
