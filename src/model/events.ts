/**
 * Auxiliares do modo Planeamento de Acontecimentos: nomes dos acontecimentos,
 * ficheiros e o modelo inicial.
 */
import type { Block, EvEventBlock, EventFile, Model } from './types';
import { MODEL_FORMAT_VERSION } from './types';
import { mapExprs } from './queues';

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
    blocks: renamed.blocks.map((b): Block => ((b.type === 'evInsert' || b.type === 'evRemove') && b.file === from ? { ...b, file: to } : b)),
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
export function defaultEventsModel(): Model {
  const svc = { type: 'triangular', min: 0.5, mode: 1, max: 1.5 } as const;
  // Cada rotina fica no seu separador: todas começam no mesmo sítio.
  // Rotinas compridas continuam numa segunda linha, para caberem no ecrã.
  const r0 = (x: number) => (x < 4 ? { x: x * 230, y: 0 } : { x: (x - 3) * 230, y: 170 });
  const r1 = r0;
  const r2 = (x: number) => (x < 3 ? { x: x * 230, y: 0 } : { x: (x - 2) * 230, y: 170 });
  return {
    formatVersion: MODEL_FORMAT_VERSION,
    mode: 'events',
    name: 'Novo modelo',
    settings: { runLength: 1440, warmUp: 0, replications: 10, seed: 12345, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [{ name: 'CapServidor', initial: 1 }],
    attributes: [],
    files: [
      { name: 'Fila_Servidor', discipline: 'FIFO' },
      { name: 'Ativos_Servidor', discipline: 'FIFO', capacity: 'CapServidor' },
    ],
    blocks: [
      { id: 'inicio', type: 'evStart', name: 'Início', position: r0(0) },
      { id: 'planear_1a', routine: 'inicio', type: 'evSchedule', name: 'Primeira chegada', position: r0(1), eventId: 'chegada', delay: { type: 'constant', value: 0 }, entity: 'new', entityType: 'Entidade' },

      { id: 'chegada', type: 'evEvent', name: 'Chegada', position: r1(0) },
      { id: 'planear_cheg', routine: 'chegada', type: 'evSchedule', name: 'Próxima chegada', position: r1(1), eventId: 'chegada', delay: { type: 'exponential', mean: 1 }, entity: 'new', entityType: 'Entidade' },
      { id: 'ins_fila', routine: 'chegada', type: 'evInsert', name: 'Entrar na fila', position: r1(2), file: 'Fila_Servidor', entity: 'current' },
      {
        id: 'livre', routine: 'chegada', type: 'decide', name: 'Servidor livre?', position: r1(3), mode: 'condition',
        branches: [{ port: 'p1', label: 'Sim', condition: 'NEF(Ativos_Servidor) < CapServidor' }], elsePort: 'senao',
      },
      { id: 'rem_fila_1', routine: 'chegada', type: 'evRemove', name: 'Sair da fila', position: r1(4), file: 'Fila_Servidor', which: 'first' },
      { id: 'ocupar_1', routine: 'chegada', type: 'evInsert', name: 'Ocupar servidor', position: r1(5), file: 'Ativos_Servidor', entity: 'removed' },
      { id: 'planear_fim_1', routine: 'chegada', type: 'evSchedule', name: 'Planear fim de serviço', position: r1(6), eventId: 'fim', delay: { ...svc }, entity: 'removed' },

      { id: 'fim', type: 'evEvent', name: 'Fim de serviço', position: r2(0) },
      { id: 'libertar', routine: 'fim', type: 'evRemove', name: 'Libertar servidor', position: r2(1), file: 'Ativos_Servidor', which: 'current' },
      { id: 'sair', routine: 'fim', type: 'evDispose', name: 'Saída', position: r2(2), entity: 'current' },
      { id: 'rem_fila_2', routine: 'fim', type: 'evRemove', name: 'Próximo da fila', position: r2(3), file: 'Fila_Servidor', which: 'first' },
      { id: 'ocupar_2', routine: 'fim', type: 'evInsert', name: 'Ocupar de novo', position: r2(4), file: 'Ativos_Servidor', entity: 'removed' },
      { id: 'planear_fim_2', routine: 'fim', type: 'evSchedule', name: 'Planear novo fim', position: r2(5), eventId: 'fim', delay: { ...svc }, entity: 'removed' },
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
      { id: 'c10', from: 'sair', fromPort: 'out', to: 'rem_fila_2' },
      { id: 'c11', from: 'rem_fila_2', fromPort: 'out', to: 'ocupar_2' },
      { id: 'c12', from: 'ocupar_2', fromPort: 'out', to: 'planear_fim_2' },
    ],
  };
}
