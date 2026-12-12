import type { Model } from './types';
import { syncQueueNames } from './queues';

/** Atualiza modelos gravados com versões anteriores do editor. */
export function migrateModel(m: Model): Model {
  return syncQueueNames({
    ...m,
    blocks: m.blocks.map((b) => {
      const kind = (b as { kind?: string }).kind;
      if (b.type === 'record' && kind === 'timeInSystem') return { ...b, kind: 'interval', since: 'createTime' };
      return b;
    }),
  });
}
