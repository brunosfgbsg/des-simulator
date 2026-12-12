import { describe, expect, it } from 'vitest';
import { ExprError, collectRefs, evalExpr, parseExpr, renameLegacyFunctions, type EvalContext } from './expr';

const ctx: EvalContext = {
  value: (n) => ({ x: 2, y: 3, TNOW: 10, createTime: 4 })[n] ?? NaN,
  nq: (q) => (q === 'Fila_forno' ? 4 : 0),
  nr: (r) => (r === 'forno' ? 2 : 0),
  mr: (r) => (r === 'forno' ? 3 : 1),
  random: () => 0.5,
};
const ev = (s: string) => evalExpr(parseExpr(s), ctx);

describe('expressões', () => {
  it('aritmética e precedência', () => {
    expect(ev('1 + 2 * 3')).toBe(7);
    expect(ev('(1 + 2) * 3')).toBe(9);
    expect(ev('-2 ^ 2')).toBe(-4);
    expect(ev('2 ^ 3 ^ 2')).toBe(512);
    expect(ev('TNOW - createTime')).toBe(6);
  });
  it('comparações e lógica', () => {
    expect(ev('x == 2 and y > 2')).toBe(1);
    expect(ev('x = 3 or not (y <> 3)')).toBe(1);
    expect(ev('x = 3 and y = 3')).toBe(0);
    expect(ev('if(x < y, 10, 20)')).toBe(10);
  });
  it('funções de estado', () => {
    expect(ev('NEF(Fila_forno)')).toBe(4);
    expect(ev('NRL(forno)')).toBe(1);
    expect(ev('NRO(forno) < CR(forno)')).toBe(1);
  });
  it('aceita os nomes antigos e converte-os', () => {
    expect(ev('NQ(Fila_forno) + livres(forno) + NR(forno) + MR(forno)')).toBe(4 + 1 + 2 + 3);
    expect(renameLegacyFunctions('NQ(F) > 2 and livres( r ) < MR(r) + NR (r) + NRX(1)')).toBe('NEF(F) > 2 and NRL( r ) < CR(r) + NRO (r) + NRX(1)');
  });
  it('referências', () => {
    const r = collectRefs(parseExpr('NEF(Fila_forno) > x + NRL(forno)'));
    expect([...r.names]).toEqual(['x']);
    expect([...r.queues]).toEqual(['Fila_forno']);
    expect([...r.resources]).toEqual(['forno']);
  });
  it('erros', () => {
    expect(() => parseExpr('1 +')).toThrow(ExprError);
    expect(() => parseExpr('foo(1)')).toThrow(/função desconhecida/);
    expect(() => parseExpr('NEF(1)')).toThrow(/fila/);
    expect(() => parseExpr('x $ 2')).toThrow(/carácter/);
  });
});
