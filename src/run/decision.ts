import type { DecisionCriterion } from '../model/types';
import { tQuantile } from '../engine/stats';
import { rowOf, type ExperimentResults } from './experiment';

/**
 * Suporte à decisão (soma ponderada com normalização mín.–máx.).
 *
 * Os indicadores têm unidades diferentes, por isso cada um é primeiro
 * convertido numa nota de 0 a 1 entre os cenários: 1 para o melhor valor, 0
 * para o pior (no sentido escolhido: menos ou mais é melhor) e proporcional
 * entre os dois. A pontuação de cada cenário é a soma das notas × pesos
 * (0 a 100). Se todos os cenários têm o mesmo valor num indicador, todos
 * recebem a nota máxima nesse indicador.
 *
 * Como os cenários usaram as mesmas sementes, repete-se o cálculo em cada
 * replicação: a percentagem de replicações em que um cenário fica em 1.º lugar
 * mostra se o ranking é robusto ou se depende do acaso.
 */
export interface DecisionRow {
  scenarioId: string;
  name: string;
  /** Pontuação final 0–100 (com as médias dos cenários). */
  score: number;
  /** Contribuição de cada critério (nota × peso), pela ordem dos critérios. */
  parts: number[];
  /** Nota 0–1 de cada critério. */
  notes: number[];
  /** Posição (1 = melhor); empates partilham a posição. */
  rank: number;
  /** % das replicações em que fica em 1.º lugar. */
  firstShare: number;
  /** Pontuação média por replicação e semi-amplitude do IC. */
  repMean: number;
  repHalfWidth: number;
}

export const weightSum = (c: DecisionCriterion[]) => c.reduce((a, x) => a + (Number.isFinite(x.weight) ? x.weight : 0), 0);
export const weightsOk = (c: DecisionCriterion[]) => c.length > 0 && Math.abs(weightSum(c) - 100) < 0.01 && c.every((x) => x.weight >= 0);

/** Notas 0–1 de um critério para um conjunto de valores (um por cenário). */
export function normalize(values: number[], better: DecisionCriterion['better']): number[] {
  const ok = values.filter(Number.isFinite);
  if (!ok.length) return values.map(() => NaN);
  const min = Math.min(...ok);
  const max = Math.max(...ok);
  const span = max - min;
  return values.map((v) => (!Number.isFinite(v) ? NaN : span <= 1e-12 * Math.max(1, Math.abs(max)) ? 1 : better === 'lower' ? (max - v) / span : (v - min) / span));
}

function scores(matrix: number[][], criteria: DecisionCriterion[]) {
  // matrix[c][s] = valor do critério c no cenário s
  const notes = matrix.map((vals, c) => normalize(vals, criteria[c].better));
  const n = matrix[0]?.length ?? 0;
  return Array.from({ length: n }, (_, s) => {
    const parts = criteria.map((cr, c) => (Number.isFinite(notes[c][s]) ? notes[c][s] * cr.weight : 0));
    return { notes: notes.map((x) => x[s]), parts, score: parts.reduce((a, b) => a + b, 0) };
  });
}

export function decide(results: ExperimentResults, criteria: DecisionCriterion[]): DecisionRow[] {
  const sc = results.scenarios;
  if (!sc.length || !criteria.length) return [];
  const mean = criteria.map((cr) => sc.map((s) => rowOf(s, cr.key)?.summary.mean ?? NaN));
  const main = scores(mean, criteria);

  // Por replicação
  const reps = results.replications;
  const wins = sc.map(() => 0);
  const repScores: number[][] = sc.map(() => []);
  for (let r = 0; r < reps; r++) {
    const m = criteria.map((cr) => sc.map((s) => rowOf(s, cr.key)?.perReplication[r] ?? NaN));
    const sr = scores(m, criteria).map((x) => x.score);
    sr.forEach((v, i) => repScores[i].push(v));
    const best = Math.max(...sr);
    const winners = sr.map((v, i) => (v >= best - 1e-9 ? i : -1)).filter((i) => i >= 0);
    for (const i of winners) wins[i] += 1 / winners.length;
  }

  const order = main.map((x, i) => ({ i, score: x.score })).sort((a, b) => b.score - a.score);
  const rank = new Array<number>(sc.length);
  order.forEach((o, k) => (rank[o.i] = k > 0 && Math.abs(o.score - order[k - 1].score) < 1e-9 ? rank[order[k - 1].i] : k + 1));

  return order.map(({ i }) => {
    const v = repScores[i];
    const m = v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN;
    const sd = v.length > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1)) : NaN;
    return {
      scenarioId: sc[i].scenarioId,
      name: sc[i].name,
      score: main[i].score,
      parts: main[i].parts,
      notes: main[i].notes,
      rank: rank[i],
      firstShare: reps ? (wins[i] / reps) * 100 : NaN,
      repMean: m,
      repHalfWidth: v.length > 1 ? tHalf(v.length - 1, results.confidenceLevel) * (sd / Math.sqrt(v.length)) : NaN,
    };
  });
}

const tHalf = (df: number, conf: number) => tQuantile(1 - (1 - conf) / 2, df);
