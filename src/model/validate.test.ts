import { describe, expect, it } from 'vitest';
import pizzaria from './examples/pizzaria.json';
import type { Model } from './types';
import { validateDistribution, validateModel } from './validate';
import { migrateModel } from './migrate';

const base = () => structuredClone(pizzaria) as Model;

describe('modelo da pizaria', () => {
  it('é válido', () => {
    expect(validateModel(base())).toEqual([]);
  });

  it('deteta uma saída por ligar', () => {
    const m = base();
    m.connections = m.connections.filter((c) => c.from !== 'coze');
    const msgs = validateModel(m).map((i) => i.message);
    expect(msgs.some((t) => t.includes('"Cozer piza": a saída "out" não está ligada'))).toBe(true);
    expect(msgs.some((t) => t.includes('não é alcançável'))).toBe(true);
  });

  it('deteta recurso inexistente e atributo por declarar', () => {
    const m = base();
    m.attributes = [];
    const proc = m.blocks.find((b) => b.id === 'coze');
    if (proc?.type === 'process') proc.resourceId = 'grelhador';
    const msgs = validateModel(m).map((i) => i.message);
    expect(msgs.some((t) => t.includes('escolha um recurso'))).toBe(true);
    expect(msgs.some((t) => t.includes('atributo "entrega" não está declarado'))).toBe(true);
  });

  it('deteta referências inválidas em expressões', () => {
    const m = base();
    const d = m.blocks.find((b) => b.id === 'fila_cheia');
    if (d?.type === 'decide') d.branches[0].condition = 'NEF(Fila_grelha) > x';
    const msgs = validateModel(m).map((i) => i.message);
    expect(msgs.some((t) => t.includes('a fila "Fila_grelha" não existe'))).toBe(true);
    expect(msgs.some((t) => t.includes('"x" não é uma variável'))).toBe(true);
  });

  it('valida o instante de referência do Registar e as estatísticas contínuas', () => {
    const m = base();
    const r = m.blocks.find((b) => b.id === 'regista');
    if (r?.type === 'record') r.since = 'inicio';
    m.timeStatistics = [{ name: 'X', expression: 'NRO(grelha)' }];
    const msgs = validateModel(m).map((i) => i.message);
    expect(msgs.some((t) => t.includes('instante de referência'))).toBe(true);
    expect(msgs.some((t) => t.includes('o recurso "grelha" não existe'))).toBe(true);
  });

  it('migra o tipo antigo timeInSystem', () => {
    const m = base();
    const r = m.blocks.find((b) => b.id === 'regista') as unknown as { kind: string; since?: string };
    r.kind = 'timeInSystem';
    delete r.since;
    expect(validateModel(migrateModel(m))).toEqual([]);
  });

  it('deteta warm-up inválido', () => {
    const m = base();
    m.settings.warmUp = m.settings.runLength;
    expect(validateModel(m).some((i) => i.message.includes('warm-up'))).toBe(true);
  });
});

describe('distribuições', () => {
  it('aceita parâmetros válidos', () => {
    expect(validateDistribution({ type: 'triangular', min: 1, mode: 2, max: 5 })).toEqual([]);
    expect(validateDistribution({ type: 'discrete', values: [{ value: 1, prob: 0.3 }, { value: 2, prob: 0.7 }] })).toEqual([]);
  });
  it('rejeita parâmetros inválidos', () => {
    expect(validateDistribution({ type: 'uniform', min: 5, max: 1 })).toHaveLength(1);
    expect(validateDistribution({ type: 'exponential', mean: 0 })).toHaveLength(1);
    expect(validateDistribution({ type: 'discrete', values: [{ value: 1, prob: 0.5 }] })).toHaveLength(1);
  });
});
