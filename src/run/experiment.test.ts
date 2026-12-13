import { describe, expect, it } from 'vitest';
import type { Model } from '../model/types';
import { defaultModel } from '../model/factory';
import { applyScenario, BASE_ID, listParameters } from '../model/parameters';
import { syncResourceIds } from '../model/resources';
import { runSimulation } from '../engine/runner';
import { bestScenario, compareScenarios, finalExpressions, resolveIndicators, rowOf, scenarioModels, trimReport, type ExperimentResults } from './experiment';

function withExperiment(): Model {
  const m = defaultModel();
  m.settings.replications = 8;
  m.settings.runLength = 480;
  m.experiment = {
    parameters: ['resource:Recurso_1:capacity'],
    scenarios: [
      { id: BASE_ID, name: 'Base', values: {} },
      { id: 's1', name: 'Igual', values: { 'resource:Recurso_1:capacity': 1 } },
      { id: 's2', name: 'Dois', values: { 'resource:Recurso_1:capacity': 2 } },
    ],
    indicators: [
      { id: 'w', name: 'Espera', kind: 'report', rowKey: 'queue|Fila_Processo_1|Tempo de espera', better: 'lower' },
      { id: 'x', name: 'TMF em segundos', kind: 'expression', expression: 'TMF(Fila_Processo_1) * 60', better: 'lower' },
    ],
  };
  return m;
}

function runAll(m: Model): ExperimentResults {
  const fe = finalExpressions(m);
  const scenarios = scenarioModels(m).map(({ scenario, model }) => trimReport(scenario, runSimulation(model, undefined, { series: false, finalExpressions: fe })));
  return { scenarios, replications: m.settings.replications, confidenceLevel: 0.95, timeUnit: 'min', elapsedMs: 0 };
}

describe('experiências (cenários)', () => {
  it('lista os parâmetros do modelo por omissão', () => {
    const keys = listParameters(defaultModel()).map((p) => p.key);
    expect(keys).toContain('resource:Recurso_1:capacity');
    expect(keys.some((k) => k.endsWith(':duration'))).toBe(true);
    expect(keys.some((k) => k.endsWith(':interarrival'))).toBe(true);
  });

  it('aplica os valores do cenário sem alterar o modelo', () => {
    const m = withExperiment();
    const s2 = applyScenario(m, m.experiment!.scenarios[2]);
    expect(s2.resources[0].capacity).toBe(2);
    expect(m.resources[0].capacity).toBe(1);
    expect(s2.experiment).toBeUndefined();
  });

  const m = withExperiment();
  const res = runAll(m);
  const key = 'queue|Fila_Processo_1|Tempo de espera';

  it('a Base dá os mesmos resultados que a simulação normal', () => {
    const plain = runSimulation({ ...m, experiment: undefined }, undefined, { series: false });
    const row = plain.sections.flatMap((s) => s.rows).find((r) => r.key === key)!;
    expect(rowOf(res.scenarios[0], key)!.perReplication).toEqual(row.perReplication);
  });

  it('números aleatórios comuns: cenário igual à base tem diferenças nulas', () => {
    const base = rowOf(res.scenarios[0], key)!.perReplication;
    const same = rowOf(res.scenarios[1], key)!.perReplication;
    expect(same).toEqual(base);
    const [c] = compareScenarios(base, [{ scenarioId: 's1', values: same }], 0.95, 'lower');
    expect(c.mean).toBe(0);
    expect(c.verdict).toBe('equal');
  });

  it('mais capacidade reduz a espera de forma significativa', () => {
    const base = rowOf(res.scenarios[0], key)!.perReplication;
    const two = rowOf(res.scenarios[2], key)!.perReplication;
    const [c] = compareScenarios(base, [{ scenarioId: 's2', values: two }], 0.95, 'lower');
    expect(c.mean).toBeLessThan(0);
    expect(c.significant).toBe(true);
    expect(c.verdict).toBe('better');
    expect(compareScenarios(base, [{ scenarioId: 's2', values: two }], 0.95, 'higher')[0].verdict).toBe('worse');
  });

  it('Bonferroni alarga os intervalos com mais comparações', () => {
    const base = rowOf(res.scenarios[0], key)!.perReplication;
    const two = rowOf(res.scenarios[2], key)!.perReplication;
    const one = compareScenarios(base, [{ scenarioId: 'a', values: two }], 0.95, 'lower')[0];
    const three = compareScenarios(base, [1, 2, 3].map((i) => ({ scenarioId: String(i), values: two })), 0.95, 'lower')[0];
    expect(three.halfWidth).toBeGreaterThan(one.halfWidth);
  });

  it('indicador por expressão é calculado no fim de cada replicação', () => {
    const ind = resolveIndicators(m, res).find((i) => i.id === 'x')!;
    const custom = rowOf(res.scenarios[0], ind.key)!.perReplication;
    const wait = rowOf(res.scenarios[0], key)!.perReplication;
    custom.forEach((v, r) => expect(v).toBeCloseTo(wait[r] * 60, 9));
  });

  it('mudar o nome do recurso atualiza os parâmetros da experiência', () => {
    const m2 = withExperiment();
    m2.resources[0] = { ...m2.resources[0], name: 'Caixa' };
    const synced = syncResourceIds(m2);
    expect(synced.experiment!.parameters).toEqual(['resource:Caixa:capacity']);
    expect(synced.experiment!.scenarios[2].values).toEqual({ 'resource:Caixa:capacity': 2 });
  });
});

describe('melhor cenário', () => {
  it('escolhe um só melhor e indica empates', () => {
    const a = [10, 11, 12, 10, 11];
    const b = a.map((x) => x - 5); // claramente melhor (menos)
    const c = b.map((x, i) => x + (i % 2 ? 0.01 : -0.01)); // empatado com b
    const r = bestScenario([{ scenarioId: 'a', values: a }, { scenarioId: 'b', values: b }, { scenarioId: 'c', values: c }], 0.95, 'lower')!;
    expect(['b', 'c']).toContain(r.bestId);
    expect(r.tied.length).toBe(1);
    expect(r.vsBest.find((x) => x.scenarioId === 'a')!.verdict).toBe('worse');
    expect(bestScenario([{ scenarioId: 'a', values: a }, { scenarioId: 'b', values: b }], 0.95, 'higher')!.bestId).toBe('a');
    expect(bestScenario([{ scenarioId: 'a', values: a }, { scenarioId: 'b', values: b }], 0.95, 'none')).toBeNull();
  });
});
