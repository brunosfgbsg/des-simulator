import { describe, expect, it } from 'vitest';
import { defaultModel, createBlock } from '../model/factory';
import { canSplice, spliceBlock } from './splice';
import { validateModel } from '../model/validate';

describe('inserir bloco numa ligação', () => {
  it('A → B passa a A → novo → B', () => {
    const m0 = defaultModel();
    const b = createBlock('delay', { x: 0, y: 0 }, m0);
    const m = { ...m0, blocks: [...m0.blocks, b] };
    expect(canSplice(m, b)).toBe(true);
    const conn = m.connections[0];
    const r = spliceBlock(m, b.id, conn.id);
    expect(r.connections).toHaveLength(m.connections.length + 1);
    expect(r.connections.find((c) => c.id === conn.id)!.to).toBe(b.id);
    expect(r.connections.some((c) => c.from === b.id && c.to === conn.to)).toBe(true);
    expect(validateModel(r)).toEqual([]);
    // fica entre A e B, sem se sobrepor
    const pos = (id: string) => r.blocks.find((x) => x.id === id)!.position;
    expect(pos(b.id).x).toBeGreaterThan(pos(conn.from).x);
    expect(pos(conn.to).x).toBeGreaterThanOrEqual(pos(b.id).x + 240);
  });

  it('não insere blocos já ligados, Criar ou Eliminar', () => {
    const m = defaultModel();
    for (const b of m.blocks) expect(canSplice(m, b)).toBe(false);
    const d = createBlock('dispose', { x: 0, y: 0 }, m);
    expect(canSplice({ ...m, blocks: [...m.blocks, d] }, d)).toBe(false);
  });
});
