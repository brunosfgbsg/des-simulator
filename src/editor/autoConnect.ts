import type { Block, Model } from '../model/types';
import { hasInput, inputPorts, outputPorts } from '../model/types';
import { uniqueId } from '../model/factory';

/** Largura aproximada de um bloco no fluxograma (os quadrados das rotinas são mais pequenos). */
const SQUARES = new Set(['evStart', 'evEvent', 'evEnd']);
const widthOf = (b: Block) => (SQUARES.has(b.type) ? 56 : 190);

/**
 * Liga o bloco `newId` à saída livre mais próxima: de um bloco do mesmo nível
 * (e da mesma rotina, no Planeamento de Acontecimentos) com uma saída sem ligação.
 * Mede-se da saída (lado direito do bloco) à entrada do bloco novo (lado esquerdo).
 * Com `place`, o bloco novo passa para a direita do bloco a que ficou ligado.
 */
export function autoConnect(m: Model, newId: string, visible: (b: Block) => boolean = () => true, place = false): Model {
  const nb = m.blocks.find((b) => b.id === newId);
  if (!nb || !hasInput(nb)) return m;
  const used = new Set(m.connections.map((c) => `${c.from}:${c.fromPort}`));
  let best: { b: Block; port: string; d: number } | null = null;
  const tx = nb.position.x;
  const ty = nb.position.y + 30;
  for (const b of m.blocks) {
    if (b.id === newId || (b.parent ?? null) !== (nb.parent ?? null) || !visible(b)) continue;
    const ports = outputPorts(b).filter((p) => !used.has(`${b.id}:${p}`));
    ports.forEach((port, i) => {
      const sx = b.position.x + widthOf(b);
      const sy = b.position.y + 30 + i * 8;
      const d = Math.hypot(tx - sx, ty - sy);
      if (!best || d < best.d) best = { b, port, d };
    });
  }
  if (!best) return m;
  const { b, port } = best as { b: Block; port: string };
  const toPort = inputPorts(nb)[0];
  // Bloco posto com um toque (sem posição escolhida): fica à direita do bloco a que se liga.
  const sq = (x: Block) => (SQUARES.has(x.type) ? 5 : 0);
  const blocks = place
    ? m.blocks.map((x) => (x.id === newId ? { ...x, position: { x: b.position.x + widthOf(b) + 50, y: b.position.y + sq(b) - sq(x) } } : x))
    : m.blocks;
  return {
    ...m,
    blocks,
    connections: [...m.connections, { id: uniqueId('c', m.connections.map((c) => c.id)), from: b.id, fromPort: port, to: newId, ...(toPort ? { toPort } : {}) }],
  };
}
