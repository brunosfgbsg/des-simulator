import type { Block, Model } from '../model/types';
import { hasInput, inputPorts, outputPorts } from '../model/types';
import { uniqueId } from '../model/factory';
import { canSplice, spliceBlock } from './splice';

/** Largura aproximada de um bloco no fluxograma (os quadrados das rotinas são mais pequenos). */
const SQUARES = new Set(['evStart', 'evEvent', 'evEnd']);
const widthOf = (b: Block) => (SQUARES.has(b.type) ? 56 : 190);

/**
 * Liga o bloco `newId` à saída livre mais próxima: de um bloco do mesmo nível
 * (e da mesma rotina, no Planeamento de Acontecimentos) com uma saída sem ligação.
 * Mede-se da saída (lado direito do bloco) à entrada do bloco novo (lado esquerdo).
 * Com `place`, o bloco novo passa para a direita do bloco a que ficou ligado.
 * Se não houver nenhuma saída livre, o bloco é inserido a seguir ao bloco mais
 * próximo, na ligação que sai dele.
 * Sem `place` (bloco arrastado), a saída do bloco novo liga-se também à entrada
 * livre mais próxima (de um bloco que ainda não tem nenhuma ligação de entrada).
 */
export function autoConnect(m: Model, newId: string, visible: (b: Block) => boolean = () => true, place = false): Model {
  const nb = m.blocks.find((b) => b.id === newId);
  if (!nb) return m;
  const near = (b: Block) => b.id !== newId && (b.parent ?? null) === (nb.parent ?? null) && visible(b);
  const nextId = (cs: Model['connections']) => uniqueId('c', cs.map((c) => c.id));
  let blocks = m.blocks;
  let connections = m.connections;
  let from: Block | null = null;

  // 1) Entrada do bloco novo ← saída livre mais próxima.
  if (hasInput(nb)) {
    const used = new Set(connections.map((c) => `${c.from}:${c.fromPort}`));
    let best: { b: Block; port: string; d: number } | null = null;
    const tx = nb.position.x;
    const ty = nb.position.y + 30;
    for (const b of m.blocks) {
      if (!near(b)) continue;
      outputPorts(b).filter((p) => !used.has(`${b.id}:${p}`)).forEach((port, i) => {
        const d = Math.hypot(tx - (b.position.x + widthOf(b)), ty - (b.position.y + 30 + i * 8));
        if (!best || d < best.d) best = { b, port, d };
      });
    }
    if (best) {
      const { b, port } = best as { b: Block; port: string };
      from = b;
      const toPort = inputPorts(nb)[0];
      connections = [...connections, { id: nextId(connections), from: b.id, fromPort: port, to: newId, ...(toPort ? { toPort } : {}) }];
      // Bloco posto com um toque (sem posição escolhida): fica à direita do bloco a que se liga.
      if (place) {
        const sq = (x: Block) => (SQUARES.has(x.type) ? 5 : 0);
        blocks = blocks.map((x) => (x.id === newId ? { ...x, position: { x: b.position.x + widthOf(b) + 50, y: b.position.y + sq(b) - sq(x) } } : x));
      }
    }
  }

  // 1b) Nenhuma saída livre (num modelo completo é o normal): insere o bloco novo
  //     a seguir ao bloco mais próximo, na ligação que sai dele (A → novo → B).
  if (!from && canSplice(m, newId)) {
    let best: { conn: string; d: number } | null = null;
    const tx = nb.position.x;
    const ty = nb.position.y + 30;
    for (const b of m.blocks) {
      if (!near(b)) continue;
      const out = m.connections.find((c) => c.from === b.id && c.fromPort === outputPorts(b)[0]);
      if (!out) continue;
      const d = Math.hypot(tx - (b.position.x + widthOf(b)), ty - (b.position.y + 30));
      if (!best || d < best.d) best = { conn: out.id, d };
    }
    if (best) return spliceBlock(m, newId, best.conn);
  }

  // 2) Bloco arrastado para um sítio escolhido: a sua saída → entrada livre mais próxima
  //    (um bloco sem nenhuma ligação de entrada), para se poder pôr um bloco antes de outro.
  const outs = outputPorts(nb);
  if (!place && outs.length) {
    const hasIn = new Set(connections.map((c) => c.to));
    let best: { b: Block; d: number } | null = null;
    const sx = nb.position.x + widthOf(nb);
    const sy = nb.position.y + 30;
    for (const b of m.blocks) {
      if (!near(b) || b === from || !hasInput(b) || hasIn.has(b.id) || inputPorts(b).length > 1) continue;
      const d = Math.hypot(b.position.x - sx, b.position.y + 30 - sy);
      if (!best || d < best.d) best = { b, d };
    }
    if (best) {
      const toPort = inputPorts(best.b)[0];
      connections = [...connections, { id: nextId(connections), from: newId, fromPort: outs[0], to: best.b.id, ...(toPort ? { toPort } : {}) }];
    }
  }
  return blocks === m.blocks && connections === m.connections ? m : { ...m, blocks, connections };
}
