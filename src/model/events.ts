/**
 * Auxiliares do modo Planeamento de Acontecimentos: nomes dos acontecimentos,
 * ficheiros e o modelo inicial.
 */
import type { Block, EvEventBlock, EventFile, Model } from './types';
import { MODEL_FORMAT_VERSION } from './types';
import { mapExprs } from './queues';
import { tr } from '../i18n';

/** Identificador de um acontecimento (para NAF), a partir do nome do bloco. */
export function eventKey(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return /^[A-Za-z_]/.test(s) ? s : `A_${s || 'sem_nome'}`;
}

export function eventBlocks(m: Model): EvEventBlock[] {
  return m.blocks.filter((b): b is EvEventBlock => b.type === 'evEvent');
}

export function modelFiles(m: Model): EventFile[] {
  return m.files ?? [];
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Muda o nome de um ficheiro: nos blocos que o usam e nas expressões (NEF, TMF, ...). */
export function renameFile(m: Model, from: string, to: string): Model {
  if (!from || from === to) return m;
  const re = new RegExp(`(\\b(?:NEF|TMF|TXF|NMF|NXF|NTF|TUR|NMO|NXO)\\s*\\(\\s*)${escapeRe(from)}(\\s*\\))`, 'g');
  const renamed = mapExprs(m, (e) => e.replace(re, `$1${to}$2`));
  return {
    ...renamed,
    blocks: renamed.blocks.map((b): Block => ((b.type === 'evInsert' || b.type === 'evRemove' || b.type === 'decide') && b.file === from ? { ...b, file: to } : b)),
  };
}

/** Muda o nome de um acontecimento nas expressões NAF(). */
export function renameEventInExprs(m: Model, from: string, to: string): Model {
  if (!from || from === to) return m;
  const re = new RegExp(`(\\bNAF\\s*\\(\\s*)${escapeRe(from)}(\\s*\\))`, 'g');
  return mapExprs(m, (e) => e.replace(re, `$1${to}$2`));
}

/**
 * Modelo inicial do Planeamento de Acontecimentos: o mesmo sistema do modelo
 * por omissão do Fluxo do Processo (chegadas EXPO(1), um servidor, serviço
 * TRIA(0.5, 1, 1.5)), escrito com rotinas de acontecimentos.
 */
/** Diferença de altura entre um bloco quadrado (início/fim de rotina) e um bloco normal, a dividir por 2. */
export const SQUARE_OFFSET = 5;
/** Idem para o Decidir em losango (104 px de altura). */
export const DIAMOND_OFFSET = 17;

export function defaultEventsModel(): Model {
  const Q = tr('Fila_Servidor', 'Queue_Server');
  const RES = tr('Recurso_Servidor', 'Resource_Server');
  const CAP = tr('CapServidor', 'CapServer');
  const svc = { type: 'triangular', min: 0.5, mode: 1, max: 1.5 } as const;
  // Cada rotina fica no seu separador: todas começam no mesmo sítio.
  // O ramo principal continua numa segunda linha, para caber no ecrã.
  const at = (col: number, row = 0) => ({ x: col * 230, y: row * 300 });
  /** Decidir (losango, mais alto): centrado na linha dos outros. */
  const dm = (col: number, row = 0) => ({ x: col * 230, y: row * 300 - DIAMOND_OFFSET });
  /** Fim do ramo "Não" do Decidir: por baixo do losango. */
  const below = (col: number, row = 0) => ({ x: col * 230 + 105, y: row * 300 + 140 });
  /** Blocos quadrados (início e fim das rotinas): centrados na linha dos outros. */
  const sq = (col: number, row = 0) => ({ x: col * 230, y: row * 300 - SQUARE_OFFSET });
  return {
    formatVersion: MODEL_FORMAT_VERSION,
    mode: 'events',
    name: tr('Novo modelo', 'New model'),
    settings: { runLength: 1440, warmUp: 0, replications: 10, seed: 12345, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [{ name: CAP, initial: 1 }],
    attributes: [],
    files: [
      { name: Q, discipline: 'FIFO' },
      { name: RES, discipline: 'FIFO', capacity: CAP },
    ],
    blocks: [
      { id: 'inicio', type: 'evStart', name: tr('Início', 'Start'), position: sq(0) },
      { id: 'planear_1a', routine: 'inicio', type: 'evSchedule', name: tr('Primeira chegada', 'First arrival'), position: at(1), eventId: 'chegada', delay: { type: 'constant', value: 0 }, entity: 'new', entityType: tr('Entidade', 'Entity') },
      { id: 'fim_inicio', routine: 'inicio', type: 'evEnd', name: tr('Terminar Início', 'End Start'), position: sq(2) },

      { id: 'chegada', type: 'evEvent', name: tr('Chegada', 'Arrival'), position: sq(0) },
      { id: 'planear_cheg', routine: 'chegada', type: 'evSchedule', name: tr('Próxima chegada', 'Next arrival'), position: at(1), eventId: 'chegada', delay: { type: 'exponential', mean: 1 }, entity: 'new', entityType: tr('Entidade', 'Entity') },
      { id: 'ins_fila', routine: 'chegada', type: 'evInsert', name: tr('Entrar na fila', 'Join the queue'), position: at(2), file: Q, entity: 'current' },
      {
        id: 'livre', routine: 'chegada', type: 'decide', name: tr('Servidor livre?', 'Server free?'), position: dm(3), mode: 'active', file: RES,
        branches: [{ port: 'p1', label: tr('Sim', 'Yes'), condition: `NEF(${RES}) < ${CAP}` }], elsePort: 'senao',
      },
      { id: 'fim_espera', routine: 'chegada', type: 'evEnd', name: tr('Terminar (fica à espera)', 'End (waits)'), position: below(3) },
      { id: 'rem_fila_1', routine: 'chegada', type: 'evRemove', name: tr('Sair da fila', 'Leave the queue'), position: at(1, 1), file: Q, which: 'first' },
      { id: 'ocupar_1', routine: 'chegada', type: 'evInsert', name: tr('Ocupar servidor', 'Seize server'), position: at(2, 1), file: RES, entity: 'removed' },
      { id: 'planear_fim_1', routine: 'chegada', type: 'evSchedule', name: tr('Planear fim de serviço', 'Schedule end of service'), position: at(3, 1), eventId: 'fim', delay: { ...svc }, entity: 'removed' },
      { id: 'fim_chegada', routine: 'chegada', type: 'evEnd', name: tr('Terminar chegada', 'End arrival'), position: sq(4, 1) },

      { id: 'fim', type: 'evEvent', name: tr('Fim de serviço', 'End of service'), position: sq(0) },
      { id: 'libertar', routine: 'fim', type: 'evRemove', name: tr('Libertar servidor', 'Release server'), position: at(1), file: RES, which: 'current' },
      { id: 'sair', routine: 'fim', type: 'evDispose', name: tr('Saída', 'Exit'), position: at(2), entity: 'current' },
      {
        id: 'ha_fila', routine: 'fim', type: 'decide', name: tr('Há fila?', 'Queue not empty?'), position: dm(3), mode: 'queue', file: Q,
        branches: [{ port: 'p1', label: tr('Sim', 'Yes'), condition: `NEF(${Q}) > 0` }], elsePort: 'senao',
      },
      { id: 'fim_livre', routine: 'fim', type: 'evEnd', name: tr('Terminar (servidor livre)', 'End (server free)'), position: below(3) },
      { id: 'rem_fila_2', routine: 'fim', type: 'evRemove', name: tr('Próximo da fila', 'Next in queue'), position: at(1, 1), file: Q, which: 'first' },
      { id: 'ocupar_2', routine: 'fim', type: 'evInsert', name: tr('Ocupar de novo', 'Seize again'), position: at(2, 1), file: RES, entity: 'removed' },
      { id: 'planear_fim_2', routine: 'fim', type: 'evSchedule', name: tr('Planear novo fim', 'Schedule new end'), position: at(3, 1), eventId: 'fim', delay: { ...svc }, entity: 'removed' },
      { id: 'fim_servico', routine: 'fim', type: 'evEnd', name: tr('Terminar serviço', 'End service'), position: sq(4, 1) },
    ],
    connections: [
      { id: 'c1', from: 'inicio', fromPort: 'out', to: 'planear_1a' },
      { id: 'c2', from: 'chegada', fromPort: 'out', to: 'planear_cheg' },
      { id: 'c3', from: 'planear_cheg', fromPort: 'out', to: 'ins_fila' },
      { id: 'c4', from: 'ins_fila', fromPort: 'out', to: 'livre' },
      { id: 'c5', from: 'livre', fromPort: 'p1', to: 'rem_fila_1' },
      { id: 'c6', from: 'rem_fila_1', fromPort: 'out', to: 'ocupar_1' },
      { id: 'c7', from: 'ocupar_1', fromPort: 'out', to: 'planear_fim_1' },
      { id: 'c8', from: 'fim', fromPort: 'out', to: 'libertar' },
      { id: 'c9', from: 'libertar', fromPort: 'out', to: 'sair' },
      { id: 'c10', from: 'sair', fromPort: 'out', to: 'ha_fila' },
      { id: 'c11', from: 'rem_fila_2', fromPort: 'out', to: 'ocupar_2' },
      { id: 'c12', from: 'ocupar_2', fromPort: 'out', to: 'planear_fim_2' },
      { id: 'c13', from: 'planear_1a', fromPort: 'out', to: 'fim_inicio' },
      { id: 'c14', from: 'livre', fromPort: 'senao', to: 'fim_espera' },
      { id: 'c15', from: 'planear_fim_1', fromPort: 'out', to: 'fim_chegada' },
      { id: 'c16', from: 'ha_fila', fromPort: 'p1', to: 'rem_fila_2' },
      { id: 'c17', from: 'ha_fila', fromPort: 'senao', to: 'fim_livre' },
      { id: 'c18', from: 'planear_fim_2', fromPort: 'out', to: 'fim_servico' },
    ],
  };
}
