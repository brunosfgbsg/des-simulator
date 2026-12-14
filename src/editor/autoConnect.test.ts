import { describe, expect, it } from 'vitest';
import { autoConnect } from './autoConnect';
import { defaultModel } from '../model/factory';
import { createBlock } from '../model/factory';
import type { Block } from '../model/types';

describe('ligação automática de um bloco novo', () => {
  it('liga à saída livre mais próxima e, com place, põe o bloco à direita', () => {
    const m = defaultModel();
    // Tira a ligação do último bloco para ficar uma saída livre.
    const last = m.connections[m.connections.length - 1];
    const base = { ...m, connections: m.connections.filter((c) => c !== last), blocks: m.blocks.filter((b) => b.id !== last.to) };
    const src = base.blocks.find((b) => b.id === last.from)!;
    const nb = createBlock('dispose', { x: 0, y: 900 }, base) as Block;
    const r = autoConnect({ ...base, blocks: [...base.blocks, nb] }, nb.id, undefined, true);
    const c = r.connections.find((x) => x.to === nb.id)!;
    expect(c.from).toBe(src.id);
    expect(r.blocks.find((b) => b.id === nb.id)!.position.x).toBeGreaterThan(src.position.x);
  });
  it('sem saídas livres: insere o bloco a seguir ao bloco mais próximo', () => {
    const m = defaultModel();
    const first = m.connections[0];
    const src = m.blocks.find((b) => b.id === first.from)!;
    const nb = createBlock('assign', { x: src.position.x + 200, y: src.position.y }, m) as Block;
    const r = autoConnect({ ...m, blocks: [...m.blocks, nb] }, nb.id, undefined, true);
    expect(r.connections.find((c) => c.to === nb.id)?.from).toBe(first.from);
    expect(r.connections.find((c) => c.from === nb.id)?.to).toBe(first.to);
  });
  it('não liga quando não há saídas livres ou o bloco não tem entrada', () => {
    const m = defaultModel();
    const nb = createBlock('create', { x: 0, y: 0 }, m) as Block;
    const r = autoConnect({ ...m, blocks: [...m.blocks, nb] }, nb.id);
    expect(r.connections.length).toBe(m.connections.length);
  });
  it('bloco arrastado entre dois blocos: liga a entrada e a saída', () => {
    const m = defaultModel();
    const first = m.connections[0];
    const base = { ...m, connections: m.connections.filter((c) => c !== first) };
    const nb = createBlock('assign', { x: 100, y: 0 }, base) as Block;
    const r = autoConnect({ ...base, blocks: [...base.blocks, nb] }, nb.id);
    expect(r.connections.find((c) => c.to === nb.id)?.from).toBe(first.from);
    expect(r.connections.find((c) => c.from === nb.id)?.to).toBe(first.to);
  });
});
