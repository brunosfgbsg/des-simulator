import type { Model, Position } from '../model/types';
import { hasInput, inputPorts, outputPorts } from '../model/types';
import { uniqueId } from '../model/factory';
import { findSubmodel, isOutPort } from '../model/submodels';

/**
 * Um bloco ou submodelo pode ser inserido numa ligação se recebe e envia
 * entidades e ainda não está ligado a nada por fora. (As ligações dentro de
 * um submodelo, a partir das suas portas, não contam.)
 */
export function canSplice(m: Model, id: string | undefined): boolean {
  return !!id && splicePorts(m, id) !== null;
}

/** Portas a usar ao inserir: entrada (toPort) e saída (fromPort). */
function splicePorts(m: Model, id: string): { in?: string; out: string } | null {
  const block = m.blocks.find((b) => b.id === id);
  if (block) {
    if (!hasInput(block) || outputPorts(block).length === 0) return null;
    if (m.connections.some((c) => c.from === id || c.to === id)) return null;
    const inPort = inputPorts(block)[0];
    return { ...(inPort ? { in: inPort } : {}), out: outputPorts(block)[0] };
  }
  const sub = findSubmodel(m, id);
  if (!sub || sub.inputs.length === 0 || sub.outputs.length === 0) return null;
  // por fora: chega a uma entrada (to = sub, toPort in*) ou sai de uma saída (from = sub, fromPort out*)
  const outside = m.connections.some((c) => (c.to === id && !isOutPort(c.toPort)) || (c.from === id && isOutPort(c.fromPort)));
  return outside ? null : { in: 'in1', out: 'out1' };
}

/** Insere o bloco/submodelo na ligação A → B, ficando A → item → B (na 1.ª entrada e na 1.ª saída). */
export function spliceBlock(m: Model, itemId: string, connectionId: string): Model {
  const conn = m.connections.find((c) => c.id === connectionId);
  const ports = splicePorts(m, itemId);
  if (!conn || !ports || conn.from === itemId || conn.to === itemId) return m;
  const id = uniqueId('c', m.connections.map((c) => c.id));
  return {
    ...moveForSplice(m, conn.from, itemId, conn.to),
    connections: [
      ...m.connections.map((c) => {
        if (c.id !== conn.id) return c;
        const { toPort: _old, ...rest } = c;
        return { ...rest, to: itemId, ...(ports.in ? { toPort: ports.in } : {}) };
      }),
      { id, from: itemId, fromPort: ports.out, to: conn.to, ...(conn.toPort ? { toPort: conn.toPort } : {}) },
    ],
  };
}

const COL = 240;

/**
 * Põe o item inserido uma coluna à direita de A, na mesma linha, e afasta B
 * (e tudo o que está à direita dele, ao mesmo nível) se não houver espaço.
 * Só para fluxos da esquerda para a direita; nos outros casos deixa tudo onde está.
 */
function moveForSplice(m: Model, fromId: string, midId: string, toId: string): Model {
  const pos = (id: string): Position | undefined => m.blocks.find((b) => b.id === id)?.position ?? findSubmodel(m, id)?.position;
  const levelOf = (id: string) => m.blocks.find((b) => b.id === id)?.parent ?? findSubmodel(m, id)?.parent;
  const a = pos(fromId);
  const z = pos(toId);
  if (!a || !z || z.x <= a.x) return m;
  const level = levelOf(midId);
  const mid = { x: a.x + COL, y: a.y };
  const shift = Math.max(0, a.x + 2 * COL - z.x);
  const edge = z.x - 10;
  const place = <T extends { id: string; position: Position; parent?: string }>(it: T): T => {
    if (it.id === midId) return { ...it, position: mid };
    if (shift && it.parent === level && it.position.x >= edge) return { ...it, position: { ...it.position, x: it.position.x + shift } };
    return it;
  };
  return { ...m, blocks: m.blocks.map(place), ...(m.submodels ? { submodels: m.submodels.map(place) } : {}) };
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
