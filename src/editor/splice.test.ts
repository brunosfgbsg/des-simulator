import { describe, expect, it } from 'vitest';
import { defaultModel, createBlock } from '../model/factory';
import { canSplice, spliceBlock } from './splice';
import { validateModel } from '../model/validate';
import { addEmptySubmodel, flattenModel } from '../model/submodels';

describe('inserir bloco numa ligação', () => {
  it('A → B passa a A → novo → B', () => {
    const m0 = defaultModel();
    const b = createBlock('delay', { x: 0, y: 0 }, m0);
    const m = { ...m0, blocks: [...m0.blocks, b] };
    expect(canSplice(m, b.id)).toBe(true);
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
    for (const b of m.blocks) expect(canSplice(m, b.id)).toBe(false);
    const d = createBlock('dispose', { x: 0, y: 0 }, m);
    expect(canSplice({ ...m, blocks: [...m.blocks, d] }, d.id)).toBe(false);
  });

  it('insere um submodelo (com um bloco lá dentro) no meio da ligação', () => {
    const m0 = defaultModel();
    const { model: m1, id } = addEmptySubmodel(m0, null, { x: 0, y: 300 });
    const inner = { ...createBlock('delay', { x: 200, y: 100 }, m1), parent: id };
    const m = {
      ...m1,
      blocks: [...m1.blocks, inner],
      connections: [
        ...m1.connections,
        { id: 'i1', from: id, fromPort: 'in1', to: inner.id },
        { id: 'i2', from: inner.id, fromPort: 'out', to: id, toPort: 'out1' },
      ],
    };
    expect(canSplice(m, id)).toBe(true);
    const conn = m.connections[0];
    const r = spliceBlock(m, id, conn.id);
    expect(r.connections.find((c) => c.id === conn.id)).toMatchObject({ to: id, toPort: 'in1' });
    expect(r.connections.some((c) => c.from === id && c.fromPort === 'out1' && c.to === conn.to)).toBe(true);
    expect(validateModel(flattenModel(r))).toEqual([]);
    const sub = r.submodels!.find((s) => s.id === id)!;
    expect(sub.position.x).toBeGreaterThan(r.blocks.find((b) => b.id === conn.from)!.position.x);
    // já ligado por fora: não volta a inserir
    expect(canSplice(r, id)).toBe(false);
  });
});
