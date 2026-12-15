import type { Model } from './types';
import { renameLegacyFunctions } from './expr';
import { mapExprs, syncQueueNames } from './queues';
import { syncResourceIds } from './resources';
import { cleanSubmodels } from './submodels';
import { renameFile } from './events';

/** Atualiza modelos gravados com versões anteriores do editor. */
export function migrateModel(m: Model): Model {
  const withKinds: Model = {
    ...m,
    mode: m.mode === 'events' ? 'events' : 'process',
    blocks: m.blocks.map((b) => {
      const kind = (b as { kind?: string }).kind;
      if (b.type === 'record' && kind === 'timeInSystem') return { ...b, kind: 'interval', since: 'createTime' };
      return b;
    }),
  };
  // Funções de estado guardadas com os nomes em português (NQ → NEF, NFR → NRL, ...).
  return cleanSubmodels(syncResourceIds(syncQueueNames(renameActiveFiles(mapExprs(withKinds, renameLegacyFunctions)))));
}

/**
 * Planeamento de Acontecimentos (v0.7.9): os antigos ficheiros "de ativos"
 * passaram a chamar-se "ficheiros de recursos". Os ficheiros com capacidade chamados
 * Ativo_X passam a Recurso_X (nos blocos e nas expressões).
 */
function renameActiveFiles(m: Model): Model {
  if (m.mode !== 'events' || !m.files?.length) return m;
  let next = m;
  const taken = new Set(m.files.map((f) => f.name));
  for (const f of m.files) {
    if (!f.capacity || !/^Ativos?_/.test(f.name)) continue;
    const to = f.name.replace(/^Ativos?_/, 'Recurso_');
    if (taken.has(to)) continue;
    taken.add(to);
    next = renameFile(next, f.name, to);
    next = { ...next, files: next.files!.map((x) => (x.name === f.name ? { ...x, name: to } : x)) };
  }
  return next;
}
