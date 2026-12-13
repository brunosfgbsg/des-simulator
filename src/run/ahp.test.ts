import { describe, expect, it } from 'vitest';
import { ahp, alternativesMatrix, judgment, pairKey, priorities, snapSaaty } from './ahp';
import type { ExperimentResults, ScenarioResult } from './experiment';

describe('AHP', () => {
  it('matriz consistente dá os pesos exatos e RC = 0', () => {
    // pesos 0.6, 0.3, 0.1 → a_ij = w_i / w_j
    const w = [0.6, 0.3, 0.1];
    const p = priorities(w.map((a) => w.map((b) => a / b)));
    p.weights.forEach((x, i) => expect(x).toBeCloseTo(w[i], 9));
    expect(p.cr).toBeCloseTo(0, 9);
    expect(p.consistent).toBe(true);
  });

  it('exemplo clássico de Saaty (RC ≈ 0,03) e matriz inconsistente', () => {
    const p = priorities([[1, 3, 5], [1 / 3, 1, 3], [1 / 5, 1 / 3, 1]]);
    expect(p.weights[0]).toBeCloseTo(0.637, 3);
    expect(p.weights[1]).toBeCloseTo(0.258, 3);
    expect(p.cr).toBeCloseTo(0.033, 2);
    const bad = priorities([[1, 9, 1 / 9], [1 / 9, 1, 9], [9, 1 / 9, 1]]);
    expect(bad.consistent).toBe(false);
  });

  it('cenários: o melhor contra o pior vale 9', () => {
    const m = alternativesMatrix([10, 5, 0], 'lower');
    expect(m[2][0]).toBe(9);
    expect(m[0][2]).toBeCloseTo(1 / 9);
    expect(m[1][1]).toBe(1);
  });

  it('ordena os cenários pelos pesos dos critérios', () => {
    const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
    const sc = (id: string, w: number[], o: number[]): ScenarioResult => ({
      scenarioId: id, name: id,
      rows: [
        { key: 'w', section: 'F', item: 'F', metric: 'Espera', unit: 'time', summary: { mean: avg(w), halfWidth: 0, sd: 0, min: 0, max: 0, n: 2 }, perReplication: w },
        { key: 'o', section: 'E', item: 'E', metric: 'Saídas', unit: 'count', summary: { mean: avg(o), halfWidth: 0, sd: 0, min: 0, max: 0, n: 2 }, perReplication: o },
      ],
    });
    const res: ExperimentResults = { scenarios: [sc('A', [10, 12], [100, 100]), sc('B', [2, 3], [90, 92]), sc('C', [6, 6], [120, 118])], replications: 2, confidenceLevel: 0.95, timeUnit: 'min', elapsedMs: 0 };
    const crit = [{ key: 'w', weight: 0, better: 'lower' as const }, { key: 'o', weight: 0, better: 'higher' as const }];
    // espera muito mais importante (9) → B ganha
    let r = ahp(res, crit, { [pairKey('w', 'o')]: 9 })!;
    expect(r.ranking[0].scenarioId).toBe('B');
    expect(r.criteria.weights[0]).toBeCloseTo(0.9);
    // saídas muito mais importantes → C ganha
    r = ahp(res, crit, { [pairKey('w', 'o')]: 1 / 9 })!;
    expect(r.ranking[0].scenarioId).toBe('C');
    expect(r.ranking.reduce((a, x) => a + x.priority, 0)).toBeCloseTo(1);
  });

  it('escala só com 1, 5 e 9', () => {
    expect([2, 3, 4, 6, 7, 8].map(snapSaaty)).toEqual([1, 5, 5, 5, 9, 9]);
    expect(snapSaaty(1 / 3)).toBeCloseTo(1 / 5);
    expect(judgment({ [pairKey('a', 'b')]: 7 }, 'b', 'a')).toBeCloseTo(1 / 9);
  });
});
