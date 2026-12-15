import type { Experiment, Model } from './types';
import { mapExprs } from './queues';
import { tr } from '../i18n';

/** Funções de expressão cujo argumento é um recurso. */
const RESOURCE_FNS = ['NRO', 'NRL', 'CR', 'NMO', 'NXO', 'TUR', 'NR', 'livres', 'MR', 'NFR', 'ANR', 'MNR', 'RUT'];

/** Identificador derivado do nome do recurso ("Forno a lenha" → Forno_a_lenha). */
export function resourceIdFor(name: string): string {
  const s = name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '');
  if (!s) return tr('Recurso', 'Resource');
  return /^[A-Za-z_]/.test(s) ? s : `R_${s}`;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Substitui o recurso `from` por `to` nas funções de recursos de uma expressão. */
export function renameResourceInExpr(expr: string, from: string, to: string): string {
  return expr.replace(new RegExp(`(\\b(?:${RESOURCE_FNS.join('|')})\\s*\\(\\s*)${escapeRe(from)}(\\s*\\))`, 'g'), `$1${to}$2`);
}

/**
 * Garante que o identificador de cada recurso deriva do seu nome (únicos,
 * com sufixo _2, _3... se houver nomes iguais) e atualiza os blocos e as
 * expressões que usavam o identificador antigo. Devolve o mesmo objeto se
 * nada mudou.
 */
/** Atualiza as chaves "resource:<id>:capacity" da experiência (todas de uma vez). */
function renameResourcesInExperiment(exp: Experiment, map: Map<string, string>): Experiment {
  const fix = (k: string) => {
    const m = /^resource:(.*):capacity$/.exec(k);
    return m && map.has(m[1]) ? `resource:${map.get(m[1])}:capacity` : k;
  };
  return {
    ...exp,
    parameters: exp.parameters.map(fix),
    scenarios: exp.scenarios.map((s) => ({ ...s, values: Object.fromEntries(Object.entries(s.values).map(([k, v]) => [fix(k), v])) })),
  };
}

export function syncResourceIds(m: Model): Model {
  const taken = new Set<string>();
  const renames: [string, string][] = [];
  const resources = m.resources.map((r) => {
    const base = resourceIdFor(r.name);
    let id = base;
    for (let i = 2; taken.has(id); i++) id = `${base}_${i}`;
    taken.add(id);
    if (id !== r.id) renames.push([r.id, id]);
    return id === r.id ? r : { ...r, id };
  });
  if (!renames.length) return m;
  const map = new Map(renames);
  let next: Model = {
    ...m,
    resources,
    blocks: m.blocks.map((b) => ('resourceId' in b && b.resourceId && map.has(b.resourceId) ? { ...b, resourceId: map.get(b.resourceId)! } : b)),
    ...(m.experiment ? { experiment: renameResourcesInExperiment(m.experiment, map) } : {}),
  };
  // Passo intermédio evita colisões quando dois recursos trocam de identificador.
  const tmp = renames.map((_, i) => `__rec_tmp_${i}__`);
  next = mapExprs(next, (e) => renames.reduce((acc, [from], i) => renameResourceInExpr(acc, from, tmp[i]), e));
  next = mapExprs(next, (e) => renames.reduce((acc, [, to], i) => renameResourceInExpr(acc, tmp[i], to), e));
  return next;
}
