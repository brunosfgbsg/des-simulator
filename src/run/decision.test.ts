import { describe, expect, it } from 'vitest';
import { decide, normalize, weightsOk } from './decision';
import type { ExperimentResults, ScenarioResult } from './experiment';

const sc = (id: string, wait: number[], out: number[]): ScenarioResult => ({
  scenarioId: id,
  name: id,
  rows: [
    { key: 'w', section: 'Filas', item: 'F', metric: 'Tempo de espera', unit: 'time', summary: { mean: avg(wait), halfWidth: 0, sd: 0, min: 0, max: 0, n: wait.length }, perReplication: wait },
    { key: 'o', section: 'Entidades', item: 'E', metric: 'Saídas', unit: 'count', summary: { mean: avg(out), halfWidth: 0, sd: 0, min: 0, max: 0, n: out.length }, perReplication: out },
  ],
});
const avg = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;

describe('suporte à decisão', () => {
  it('normaliza 0–1 no sentido do melhor', () => {
    expect(normalize([10, 20, 30], 'lower')).toEqual([1, 0.5, 0]);
    expect(normalize([10, 20, 30], 'higher')).toEqual([0, 0.5, 1]);
    expect(normalize([5, 5], 'lower')).toEqual([1, 1]);
  });

  it('os pesos têm de somar 100%', () => {
    expect(weightsOk([{ key: 'w', weight: 60, better: 'lower' }, { key: 'o', weight: 40, better: 'higher' }])).toBe(true);
    expect(weightsOk([{ key: 'w', weight: 60, better: 'lower' }])).toBe(false);
  });

  it('ordena pela soma ponderada e conta as vitórias por replicação', () => {
    const res: ExperimentResults = {
      scenarios: [sc('A', [10, 12], [100, 100]), sc('B', [2, 3], [90, 92]), sc('C', [6, 6], [120, 118])],
      replications: 2, confidenceLevel: 0.95, timeUnit: 'min', elapsedMs: 0,
    };
    // Só espera: B é o melhor.
    let r = decide(res, [{ key: 'w', weight: 100, better: 'lower' }]);
    expect(r[0].scenarioId).toBe('B');
    expect(r[0].score).toBeCloseTo(100);
    expect(r[0].firstShare).toBe(100);
    // Só saídas: C é o melhor.
    r = decide(res, [{ key: 'o', weight: 100, better: 'higher' }]);
    expect(r[0].scenarioId).toBe('C');
    // 50/50: C (espera média, mais saídas) ganha a B.
    r = decide(res, [{ key: 'w', weight: 50, better: 'lower' }, { key: 'o', weight: 50, better: 'higher' }]);
    expect(r.map((x) => x.scenarioId)).toEqual(['C', 'B', 'A']);
    expect(r[0].parts.reduce((a, b) => a + b, 0)).toBeCloseTo(r[0].score);
    expect(r.map((x) => x.rank)).toEqual([1, 2, 3]);
  });
});
