import { describe, expect, it } from 'vitest';
import { DEMO_MODELS } from './demos';
import { validateModel } from '../validate';
import { runSimulation } from '../../engine/runner';

describe('modelos de exemplo', () => {
  for (const d of DEMO_MODELS) {
    it(`${d.title} é válido e simula`, () => {
      const m = d.build();
      expect(validateModel(m)).toEqual([]);
      const r = runSimulation({ ...m, settings: { ...m.settings, replications: 3 } });
      expect(r.totalEvents).toBeGreaterThan(100);
    });
  }
  it('banco aproxima a teoria M/M/2 (Wq ≈ 2,84)', () => {
    const r = runSimulation(DEMO_MODELS[0].build());
    const row = r.sections.flatMap((s) => s.rows).find((x) => x.item === 'Fila_Atendimento' && x.metric === 'Tempo de espera');
    expect(row).toBeDefined();
    expect(row!.summary.mean).toBeGreaterThan(2.4);
    expect(row!.summary.mean).toBeLessThan(3.3);
  });
});

describe('exemplos do Planeamento de Acontecimentos', () => {
  it('banco (acontecimentos) aproxima a teoria M/M/2 (Wq ≈ 2,84)', () => {
    const d = DEMO_MODELS.find((x) => x.key === 'banco-ev')!;
    const r = runSimulation(d.build());
    const row = r.sections.flatMap((s) => s.rows).find((x) => x.item === 'Fila_Caixas' && x.metric === 'Tempo no ficheiro');
    expect(row!.summary.mean).toBeGreaterThan(2.4);
    expect(row!.summary.mean).toBeLessThan(3.3);
  });
});
