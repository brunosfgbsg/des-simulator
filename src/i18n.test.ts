import { afterEach, describe, expect, it } from 'vitest';
import { setLang, tr } from './i18n';
import { exprForDisplay, exprForStorage, parseExpr } from './model/expr';
import { migrateModel } from './model/migrate';
import { DEMO_MODELS } from './model/examples/demos';
import { validateModel } from './model/validate';
import { runSimulation } from './engine/runner';
import { defaultEventsModel } from './model/events';
import type { Model } from './model/types';

afterEach(() => setLang('pt'));

describe('idioma', () => {
  it('tr escolhe o texto do idioma atual', () => {
    expect(tr('Criar', 'Create')).toBe('Criar');
    setLang('en');
    expect(tr('Criar', 'Create')).toBe('Create');
  });

  it('as expressões guardam-se com os nomes em português e mostram-se em inglês', () => {
    setLang('en');
    expect(exprForDisplay('NEF(Fila_A) > 0 and NRL(R) >= 1')).toBe('NQ(Fila_A) > 0 and NFR(R) >= 1');
    expect(exprForStorage('NQ(Fila_A) > 0 and NFR(R) >= 1')).toBe('NEF(Fila_A) > 0 and NRL(R) >= 1');
    expect(exprForStorage('AWQ(Q) + RUT(R) + NFE(fim)')).toBe('TMF(Q) + TUR(R) + NAF(fim)');
    setLang('pt');
    expect(exprForDisplay('NEF(Fila_A)')).toBe('NEF(Fila_A)');
    // os nomes ingleses são sempre aceites
    expect(() => parseExpr('NQ(Fila_A) + MR(R)')).not.toThrow();
  });

  it('migra os ficheiros Ativo_ para Recurso_ (blocos e expressões)', () => {
    const m = defaultEventsModel();
    const res = m.files!.find((f) => f.capacity)!.name;
    const old = res.replace(/^Recurso_/, 'Ativo_');
    const json = JSON.parse(JSON.stringify(m).split(res).join(old)) as Model;
    const out = migrateModel(json);
    expect(JSON.stringify(out)).not.toContain('Ativo_');
    expect(out.files!.some((f) => f.name === res)).toBe(true);
    expect(validateModel(out)).toEqual([]);
  });

  it('os exemplos em inglês são válidos e correm', () => {
    setLang('en');
    for (const d of DEMO_MODELS) {
      const m = d.build();
      expect(validateModel(m), d.key).toEqual([]);
      const r = runSimulation({ ...m, settings: { ...m.settings, replications: 2, runLength: 500, warmUp: 0 } });
      expect(r.sections.length, d.key).toBeGreaterThan(0);
    }
  });
});
