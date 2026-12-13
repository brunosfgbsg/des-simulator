import type { Block, Model } from '../model/types';
import { hasInput, inputPorts, outputPorts } from '../model/types';
import { uniqueId } from '../model/factory';

/**
 * Um bloco pode ser inserido numa ligação se recebe e envia entidades e ainda
 * não tem ligações nenhumas.
 */
export function canSplice(m: Model, block: Block | undefined): block is Block {
  return !!block && hasInput(block) && outputPorts(block).length > 0 && !m.connections.some((c) => c.from === block.id || c.to === block.id);
}

/** Insere o bloco na ligação A → B, ficando A → bloco → B (na 1.ª saída do bloco). */
export function spliceBlock(m: Model, blockId: string, connectionId: string): Model {
  const block = m.blocks.find((b) => b.id === blockId);
  const conn = m.connections.find((c) => c.id === connectionId);
  if (!conn || !canSplice(m, block) || conn.from === blockId || conn.to === blockId) return m;
  const out = outputPorts(block)[0];
  const id = uniqueId('c', m.connections.map((c) => c.id));
  return {
    ...m,
    blocks: makeRoom(m.blocks, conn.from, blockId, conn.to),
    connections: [
      ...m.connections.map((c) => {
        if (c.id !== conn.id) return c;
        const { toPort: _old, ...rest } = c;
        const inPort = inputPorts(block)[0];
        return { ...rest, to: blockId, ...(inPort ? { toPort: inPort } : {}) };
      }),
      { id, from: blockId, fromPort: out, to: conn.to, ...(conn.toPort ? { toPort: conn.toPort } : {}) },
    ],
  };
}

const COL = 240;

/**
 * Põe o bloco inserido uma coluna à direita de A, na mesma linha, e afasta B
 * (e tudo o que está à direita dele) se não houver espaço. Só para fluxos da
 * esquerda para a direita; nos outros casos deixa os blocos onde estão.
 */
function makeRoom(blocks: Block[], fromId: string, midId: string, toId: string): Block[] {
  const a = blocks.find((b) => b.id === fromId);
  const z = blocks.find((b) => b.id === toId);
  if (!a || !z || z.position.x <= a.position.x) return blocks;
  const mid = { x: a.position.x + COL, y: a.position.y };
  const shift = Math.max(0, a.position.x + 2 * COL - z.position.x);
  const edge = z.position.x - 10;
  return blocks.map((b) => {
    if (b.id === midId) return { ...b, position: mid };
    if (shift && b.position.x >= edge) return { ...b, position: { ...b.position, x: b.position.x + shift } };
    return b;
  });
}

export interface Rect { x: number; y: number; w: number; h: number }

/**
 * Procura a ligação desenhada que passa por baixo do retângulo (coordenadas do
 * fluxograma), lendo o traçado SVG das ligações. Devolve a mais próxima do centro.
 */
export function edgeUnderRect(rect: Rect, candidates: string[], root: ParentNode = document): string | null {
  const cx = rect.x + rect.w / 2;
  const cy = rect.y + rect.h / 2;
  let best: string | null = null;
  let bestD = Infinity;
  for (const id of candidates) {
    const path = root.querySelector<SVGPathElement>(`.react-flow__edge[data-id="${CSS.escape(id)}"] path.react-flow__edge-path`);
    if (!path?.getTotalLength) continue;
    const len = path.getTotalLength();
    for (let t = 0; t <= len; t += 6) {
      const p = path.getPointAtLength(t);
      if (p.x >= rect.x && p.x <= rect.x + rect.w && p.y >= rect.y && p.y <= rect.y + rect.h) {
        const d = (p.x - cx) ** 2 + (p.y - cy) ** 2;
        if (d < bestD) { bestD = d; best = id; }
      }
    }
  }
  return best;
}
