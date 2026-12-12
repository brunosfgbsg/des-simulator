import type { Block, Connection, Model } from '../model/types';
import { uniqueId } from '../model/factory';

export interface Clip {
  blocks: Block[];
  connections: Connection[];
}

/** Copia os blocos indicados e as ligações entre eles. */
export function copyBlocks(m: Model, ids: Set<string>): Clip | null {
  const blocks = m.blocks.filter((b) => ids.has(b.id));
  if (!blocks.length) return null;
  return structuredClone({ blocks, connections: m.connections.filter((c) => ids.has(c.from) && ids.has(c.to)) });
}

function copyName(name: string, taken: Set<string>): string {
  const base = name.replace(/ \(cópia(?: \d+)?\)$/, '');
  let candidate = `${base} (cópia)`;
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = `${base} (cópia ${i})`;
  return candidate;
}

/** Cola uma cópia com ids e nomes novos, deslocada. Devolve o modelo e os ids novos. */
export function pasteClip(m: Model, clip: Clip, offset = 40): { model: Model; ids: string[] } {
  const ids = new Map<string, string>();
  const takenIds = m.blocks.map((b) => b.id);
  const takenNames = new Set(m.blocks.map((b) => b.name.toLowerCase()));
  const blocks = clip.blocks.map((b) => {
    const id = uniqueId(`${b.type}_`, takenIds);
    takenIds.push(id);
    ids.set(b.id, id);
    const name = copyName(b.name, takenNames);
    takenNames.add(name.toLowerCase());
    return { ...structuredClone(b), id, name, position: { x: b.position.x + offset, y: b.position.y + offset } } as Block;
  });
  const connIds = m.connections.map((c) => c.id);
  const connections = clip.connections.map((c) => {
    const id = uniqueId('c', connIds);
    connIds.push(id);
    return { ...c, id, from: ids.get(c.from)!, to: ids.get(c.to)! };
  });
  return {
    model: { ...m, blocks: [...m.blocks, ...blocks], connections: [...m.connections, ...connections] },
    ids: [...ids.values()],
  };
}
