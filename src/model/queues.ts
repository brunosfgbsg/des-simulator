import type { Block, Model } from './types';
import { processSeizes } from './types';
import { tr } from '../i18n';

/**
 * As filas são criadas automaticamente: cada bloco que ocupa um recurso tem a
 * sua fila, cujo nome deriva do nome do bloco ("Cozer piza" → Fila_Cozer_piza).
 * O nome não se edita; muda quando o bloco muda de nome.
 */
export function queueNameFor(blockName: string, prefix = tr('Fila_', 'Queue_')): string {
  const s = blockName
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  return `${prefix}${s || tr('sem_nome', 'unnamed')}`;
}

/**
 * Nome da fila que o bloco deve ter. Os modelos feitos em português têm
 * filas Fila_..., os feitos em inglês Queue_...: o prefixo que o bloco já tem
 * mantém-se, para mudar de idioma não mudar os nomes das filas do modelo.
 */
function wantedQueueName(current: string | undefined, blockName: string): string {
  for (const prefix of ['Fila_', 'Queue_']) if (current?.startsWith(prefix)) return queueNameFor(blockName, prefix);
  return queueNameFor(blockName);
}

/** Indica se o bloco tem fila de espera (ocupa um recurso). */
export function blockHasQueue(b: Block): boolean {
  return b.type === 'seize' || b.type === 'hold' || b.type === 'match' || b.type === 'batch' || (b.type === 'process' && processSeizes(b));
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Substitui NEF(antigo) por NEF(novo) numa expressão (aceita também o nome antigo NQ). */
export function renameQueueInExpr(expr: string, from: string, to: string): string {
  return expr.replace(new RegExp(`(\\b(?:NEF|NQ|TMF|TXF|NMF|NXF|NTF|AWQ|MWQ|ANQ|MNQ|TNQ)\\s*\\(\\s*)${escapeRe(from)}(\\s*\\))`, 'g'), `$1${to}$2`);
}

export function mapExprs(m: Model, fn: (e: string) => string): Model {
  const dist = <T extends { type: string }>(d: T): T => (d.type === 'expression' ? { ...d, expr: fn((d as unknown as { expr: string }).expr) } : d);
  return {
    ...m,
    timeStatistics: m.timeStatistics?.map((t) => ({ ...t, expression: fn(t.expression) })),
    ...(m.experiment?.indicators
      ? { experiment: { ...m.experiment, indicators: m.experiment.indicators.map((i) => (i.expression === undefined ? i : { ...i, expression: fn(i.expression) })) } }
      : {}),
    blocks: m.blocks.map((b): Block => {
      switch (b.type) {
        case 'create': return { ...b, interarrival: dist(b.interarrival) };
        case 'process':
        case 'delay': return { ...b, duration: dist(b.duration) };
        case 'assign': return { ...b, assignments: b.assignments.map((a) => ({ ...a, expression: fn(a.expression) })) };
        case 'decide': return { ...b, branches: b.branches.map((br) => (br.condition === undefined ? br : { ...br, condition: fn(br.condition) })) };
        case 'hold': return { ...b, condition: fn(b.condition), ...(b.maxWait === undefined ? {} : { maxWait: fn(b.maxWait) }), ...(b.releaseCount === undefined ? {} : { releaseCount: fn(b.releaseCount) }), ...(b.signal === undefined ? {} : { signal: fn(b.signal) }) };
        case 'batch': {
          const opt = (k: 'earlyCondition' | 'earlySignal' | 'maxWait') => (b[k] === undefined ? {} : { [k]: fn(b[k]!) });
          return { ...b, size: fn(b.size), ...opt('earlyCondition'), ...opt('earlySignal'), ...opt('maxWait') };
        }
        case 'separate': return b.copies === undefined ? b : { ...b, copies: fn(b.copies) };
        case 'signal': return { ...b, signal: fn(b.signal), ...(b.limit === undefined ? {} : { limit: fn(b.limit) }) };
        case 'record': return b.expression === undefined ? b : { ...b, expression: fn(b.expression) };
        case 'evSchedule': return { ...b, delay: dist(b.delay) };
        default: return b;
      }
    }),
  };
}

/**
 * Garante que cada fila tem o nome derivado do seu bloco e atualiza as
 * expressões que usavam o nome antigo (NEF(...)). Devolve o mesmo objeto se
 * nada mudou.
 */
export function syncQueueNames(m: Model): Model {
  const renames: [string, string][] = [];
  let changed = false;
  const blocks = m.blocks.map((b): Block => {
    if (b.type !== 'seize' && b.type !== 'process' && b.type !== 'hold' && b.type !== 'match' && b.type !== 'batch') return b;
    const want = blockHasQueue(b) ? wantedQueueName(b.queueName, b.name) : '';
    if (b.queueName === want) return b;
    changed = true;
    if (b.queueName && want) {
      if (b.type === 'match') for (let i = 1; i <= 5; i++) renames.push([`${b.queueName}_${i}`, `${want}_${i}`]);
      else renames.push([b.queueName, want]);
    }
    return { ...b, queueName: want };
  });
  if (!changed) return m;
  let next: Model = { ...m, blocks };
  if (renames.length) {
    // Passo intermédio evita colisões quando duas filas trocam de nome.
    const tmp = renames.map((_, i) => `__fila_tmp_${i}__`);
    next = mapExprs(next, (e) => renames.reduce((acc, [from], i) => renameQueueInExpr(acc, from, tmp[i]), e));
    next = mapExprs(next, (e) => renames.reduce((acc, [, to], i) => renameQueueInExpr(acc, tmp[i], to), e));
  }
  return next;
}
