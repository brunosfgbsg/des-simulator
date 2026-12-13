import type { DecisionCriterion } from '../model/types';
import { normalize } from './decision';
import { rowOf, type ExperimentResults } from './experiment';

/**
 * Método AHP (Analytic Hierarchy Process, Saaty).
 *
 * 1. Pesos dos critérios: o utilizador compara os indicadores dois a dois na
 *    escala 1 (igual), 5 (fortemente) e 9 (extremamente mais importante); os pesos são o vetor próprio principal da matriz, com a
 *    razão de consistência RC = IC / IA (aceitável se < 0,10).
 * 2. Prioridades dos cenários em cada critério: calculadas a partir dos
 *    resultados simulados. A nota 0–1 de cada cenário (1 = melhor) é
 *    convertida numa comparação par a par na mesma escala:
 *    a_ij = 1 + 8·(nota_i − nota_j) quando i é melhor (o melhor contra o pior
 *    vale 9, cenários iguais valem 1) e o inverso quando é pior.
 * 3. Prioridade global = Σ peso do critério × prioridade do cenário.
 */

/** Índice aleatório de Saaty (n = 1..15). */
const RI = [0, 0, 0, 0.58, 0.9, 1.12, 1.24, 1.32, 1.41, 1.45, 1.49, 1.51, 1.48, 1.56, 1.57, 1.59];

export const pairKey = (a: string, b: string) => `${a}||${b}`;

/** Escala usada nas comparações dos indicadores (pedido do Bruno: só 1, 5 e 9). */
export const SAATY_VALUES = [9, 5, 1, 1 / 5, 1 / 9];

/** Arredonda para o valor mais próximo da escala (em escala logarítmica). */
export function snapSaaty(a: number): number {
  if (!(a > 0)) return 1;
  return SAATY_VALUES.reduce((best, v) => (Math.abs(Math.log(v / a)) < Math.abs(Math.log(best / a)) ? v : best));
}

/** Valor a_ij da comparação guardada (procura também o par inverso), na escala 1, 5, 9. */
export function judgment(stored: Record<string, number> | undefined, a: string, b: string): number {
  const v = stored?.[pairKey(a, b)];
  if (v !== undefined && v > 0) return snapSaaty(v);
  const w = stored?.[pairKey(b, a)];
  if (w !== undefined && w > 0) return snapSaaty(1 / w);
  return 1;
}

export interface Priorities {
  weights: number[];
  lambdaMax: number;
  ci: number;
  cr: number;
  consistent: boolean;
}

/** Vetor próprio principal (método das potências) e consistência. */
export function priorities(m: number[][]): Priorities {
  const n = m.length;
  if (n === 0) return { weights: [], lambdaMax: 0, ci: 0, cr: 0, consistent: true };
  let w = new Array(n).fill(1 / n);
  for (let it = 0; it < 200; it++) {
    const next = m.map((row) => row.reduce((a, x, j) => a + x * w[j], 0));
    const s = next.reduce((a, b) => a + b, 0);
    const nw = next.map((x) => x / s);
    const diff = nw.reduce((a, x, i) => a + Math.abs(x - w[i]), 0);
    w = nw;
    if (diff < 1e-12) break;
  }
  const mw = m.map((row) => row.reduce((a, x, j) => a + x * w[j], 0));
  const lambdaMax = mw.reduce((a, x, i) => a + x / w[i], 0) / n;
  const ci = n > 2 ? (lambdaMax - n) / (n - 1) : 0;
  const ri = RI[Math.min(n, RI.length - 1)];
  const cr = n > 2 && ri > 0 ? ci / ri : 0;
  return { weights: w, lambdaMax, ci, cr, consistent: cr < 0.1 };
}

/** Matriz dos critérios a partir das comparações guardadas. */
export function criteriaMatrix(criteria: DecisionCriterion[], stored: Record<string, number> | undefined): number[][] {
  return criteria.map((a) => criteria.map((b) => (a.key === b.key ? 1 : judgment(stored, a.key, b.key))));
}

/** Matriz par a par dos cenários num critério, a partir dos valores simulados. */
export function alternativesMatrix(values: number[], better: DecisionCriterion['better']): number[][] {
  const note = normalize(values, better).map((x) => (Number.isFinite(x) ? x : 0));
  return note.map((a) => note.map((b) => (a >= b ? 1 + 8 * (a - b) : 1 / (1 + 8 * (b - a)))));
}

export interface AhpRow {
  scenarioId: string;
  name: string;
  /** Prioridade global (0–1, soma 1 entre cenários). */
  priority: number;
  /** Contribuição de cada critério (peso × prioridade local). */
  parts: number[];
  local: number[];
  rank: number;
  firstShare: number;
}

export interface AhpResult {
  criteria: Priorities;
  /** Consistência das matrizes dos cenários em cada critério. */
  local: Priorities[];
  ranking: AhpRow[];
}

export function ahp(results: ExperimentResults, criteria: DecisionCriterion[], stored: Record<string, number> | undefined): AhpResult | null {
  const sc = results.scenarios;
  if (sc.length < 2 || criteria.length === 0) return null;
  const crit = priorities(criteriaMatrix(criteria, stored));
  const global = (vals: number[][]) => {
    const loc = criteria.map((c, k) => priorities(alternativesMatrix(vals[k], c.better)));
    const pr = sc.map((_, s) => criteria.reduce((a, _c, k) => a + crit.weights[k] * loc[k].weights[s], 0));
    return { loc, pr };
  };
  const main = global(criteria.map((c) => sc.map((s) => rowOf(s, c.key)?.summary.mean ?? NaN)));

  const wins = sc.map(() => 0);
  for (let r = 0; r < results.replications; r++) {
    const { pr } = global(criteria.map((c) => sc.map((s) => rowOf(s, c.key)?.perReplication[r] ?? NaN)));
    const best = Math.max(...pr);
    const winners = pr.map((v, i) => (v >= best - 1e-12 ? i : -1)).filter((i) => i >= 0);
    for (const i of winners) wins[i] += 1 / winners.length;
  }

  const order = main.pr.map((p, i) => ({ i, p })).sort((a, b) => b.p - a.p);
  const rank = new Array<number>(sc.length);
  order.forEach((o, k) => (rank[o.i] = k > 0 && Math.abs(o.p - order[k - 1].p) < 1e-9 ? rank[order[k - 1].i] : k + 1));
  return {
    criteria: crit,
    local: main.loc,
    ranking: order.map(({ i }) => ({
      scenarioId: sc[i].scenarioId,
      name: sc[i].name,
      priority: main.pr[i],
      local: main.loc.map((l) => l.weights[i]),
      parts: main.loc.map((l, k) => crit.weights[k] * l.weights[i]),
      rank: rank[i],
      firstShare: results.replications ? (wins[i] / results.replications) * 100 : NaN,
    })),
  };
}
