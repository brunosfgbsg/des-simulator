import type { Block, Connection, Model, Submodel } from '../model/types';
import { uniqueId } from '../model/factory';
import { subtreeSubmodels, type Level } from '../model/submodels';
import { tr } from '../i18n';

export interface Clip {
  blocks: Block[];
  connections: Connection[];
  /** Submodelos copiados (com todo o conteúdo). */
  submodels?: Submodel[];
}

/**
 * Copia os blocos e submodelos indicados (com o conteúdo dos submodelos) e as
 * ligações entre eles.
 */
export function copyBlocks(m: Model, ids: Set<string>): Clip | null {
  const subIds = new Set<string>();
  for (const s of m.submodels ?? []) if (ids.has(s.id)) for (const x of subtreeSubmodels(m, s.id)) subIds.add(x);
  const blocks = m.blocks.filter((b) => ids.has(b.id) || (b.parent && subIds.has(b.parent)));
  const submodels = (m.submodels ?? []).filter((s) => subIds.has(s.id));
  if (!blocks.length && !submodels.length) return null;
  const all = new Set([...blocks.map((b) => b.id), ...subIds]);
  return structuredClone({
    blocks,
    submodels,
    connections: m.connections.filter((c) => all.has(c.from) && all.has(c.to)),
  });
}

function copyName(name: string, taken: Set<string>): string {
  const base = name.replace(/ \((?:cópia|copy)(?: \d+)?\)$/, '');
  let candidate = tr(`${base} (cópia)`, `${base} (copy)`);
  for (let i = 2; taken.has(candidate.toLowerCase()); i++) candidate = tr(`${base} (cópia ${i})`, `${base} (copy ${i})`);
  return candidate;
}

/**
 * Cola uma cópia com ids e nomes novos, deslocada, no nível `level`.
 * Devolve o modelo e os ids novos dos elementos de topo (os que ficam visíveis).
 */
export function pasteClip(m: Model, clip: Clip, level: Level = null, offset = 40): { model: Model; ids: string[] } {
  const ids = new Map<string, string>();
  const clipSubs = clip.submodels ?? [];
  const inClip = new Set([...clip.blocks.map((b) => b.id), ...clipSubs.map((s) => s.id)]);
  const takenIds = [...m.blocks.map((b) => b.id), ...(m.submodels ?? []).map((s) => s.id)];
  for (const s of clipSubs) {
    const id = uniqueId('sub_', takenIds);
    takenIds.push(id);
    ids.set(s.id, id);
  }
  const top: string[] = [];
  /** Elementos de topo vão para o nível atual, deslocados; os de dentro mantêm-se. */
  const place = <T extends { parent?: string; position: { x: number; y: number } }>(x: T, newId: string): T => {
    const { parent, ...rest } = x;
    if (parent && inClip.has(parent)) return { ...rest, parent: ids.get(parent)! } as T;
    top.push(newId);
    return { ...rest, ...(level ? { parent: level } : {}), position: { x: x.position.x + offset, y: x.position.y + offset } } as T;
  };
  const takenNames = new Set(m.blocks.map((b) => b.name.toLowerCase()));
  const blocks = clip.blocks.map((b) => {
    const id = uniqueId(`${b.type}_`, takenIds);
    takenIds.push(id);
    ids.set(b.id, id);
    const name = copyName(b.name, takenNames);
    takenNames.add(name.toLowerCase());
    return { ...place(structuredClone(b), id), id, name } as Block;
  });
  const subNames = new Set((m.submodels ?? []).map((s) => s.name.toLowerCase()));
  const submodels = clipSubs.map((s) => {
    const id = ids.get(s.id)!;
    const name = copyName(s.name, subNames);
    subNames.add(name.toLowerCase());
    return { ...place(structuredClone(s), id), id, name };
  });
  const connIds = m.connections.map((c) => c.id);
  const connections = clip.connections.map((c) => {
    const id = uniqueId('c', connIds);
    connIds.push(id);
    return { ...c, id, from: ids.get(c.from)!, to: ids.get(c.to)! };
  });
  return {
    model: {
      ...m,
      blocks: [...m.blocks, ...blocks],
      ...(submodels.length || m.submodels ? { submodels: [...(m.submodels ?? []), ...submodels] } : {}),
      connections: [...m.connections, ...connections],
    },
    ids: top,
  };
}
