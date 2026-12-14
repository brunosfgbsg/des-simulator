import type { Model } from './types';
import { renameLegacyFunctions } from './expr';
import { mapExprs, syncQueueNames } from './queues';
import { syncResourceIds } from './resources';
import { cleanSubmodels } from './submodels';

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
  // Funções de estado com nomes em português: NQ → NEF, NR → NRO, livres → NRL, MR → CR.
  return cleanSubmodels(syncResourceIds(syncQueueNames(mapExprs(withKinds, renameLegacyFunctions))));
}
