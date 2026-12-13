import type { Indicator, Model, Scenario } from '../model/types';
import type { ReportRow, SimulationReport } from '../engine/runner';
import { tQuantile, type Summary } from '../engine/stats';
import { applyScenario, BASE_ID } from '../model/parameters';

/** Linha do relatório de um cenário (sem os dados brutos nem as séries no tempo). */
export interface ScenarioRow {
  key: string;
  section: string;
  item: string;
  metric: string;
  unit: ReportRow['unit'];
  summary: Summary;
  perReplication: number[];
}

export interface ScenarioResult {
  scenarioId: string;
  name: string;
  rows: ScenarioRow[];
}

export interface ExperimentResults {
  scenarios: ScenarioResult[];
  replications: number;
  confidenceLevel: number;
  timeUnit: string;
  elapsedMs: number;
}

/** Remove a capacidade do nome do recurso ("Recurso 1 (cap. 2)" → "Recurso 1"), que varia entre cenários. */
export const cleanItem = (item: string) => item.replace(/ \(cap\. [\d.]+\)$/, '');

export function trimReport(scenario: Scenario, r: SimulationReport): ScenarioResult {
  return {
    scenarioId: scenario.id,
    name: scenario.name,
    rows: r.sections.flatMap((s) =>
      s.rows.map((row) => ({ key: row.key ?? `${s.title}|${row.item}|${row.metric}`, section: s.title, item: cleanItem(row.item), metric: row.metric, unit: row.unit, summary: row.summary, perReplication: row.perReplication })),
    ),
  };
}

/** Expressões a calcular no fim de cada replicação (indicadores personalizados). */
export function finalExpressions(model: Model): { name: string; expression: string }[] {
  return (model.experiment?.indicators ?? []).filter((i) => i.kind === 'expression' && i.expression?.trim()).map((i) => ({ name: i.id, expression: i.expression! }));
}

/** Modelos a simular, um por cenário. */
export function scenarioModels(model: Model): { scenario: Scenario; model: Model }[] {
  return (model.experiment?.scenarios ?? []).map((s) => ({ scenario: s, model: applyScenario(model, s) }));
}

// ---------------------------------------------------------------------------
// Indicadores
// ---------------------------------------------------------------------------

/** Sentido do "melhor" sugerido para uma linha do relatório. */
export function defaultBetter(key: string): Indicator['better'] {
  const [section, , metric] = key.split('|');
  if (section === 'resource') return 'none';
  if (/Saídas|Contagem/.test(metric)) return 'higher';
  if (section === 'variable' || section === 'custom' || /Entradas|Observações|ocupações/.test(metric)) return 'none';
  return 'lower';
}

const MAIN = /^(entity\|.*\|(Tempo no sistema|Saídas do sistema)|queue\|.*\|(Tempo de espera|Comprimento \(média no tempo\))|resource\|.*\|Utilização|record\|.*\|(Intervalo|Tempo entre|Valor|Contagem).*)$/;

export interface ResolvedIndicator extends Indicator {
  /** Chave da linha nos resultados. */
  key: string;
}

/** Indicadores dos gráficos e da comparação: os escolhidos ou, se não houver, os principais do relatório. */
export function resolveIndicators(model: Model, results: ExperimentResults | null): ResolvedIndicator[] {
  const chosen = model.experiment?.indicators;
  if (chosen) return chosen.map((i) => ({ ...i, key: i.kind === 'expression' ? `custom|${i.id}|Valor no fim` : i.rowKey ?? '' }));
  const rows = results?.scenarios[0]?.rows ?? [];
  return rows.filter((r) => MAIN.test(r.key)).map((r) => ({ id: r.key, name: rowLabel(r), kind: 'report', rowKey: r.key, better: defaultBetter(r.key), key: r.key }));
}

export const rowLabel = (r: Pick<ScenarioRow, 'item' | 'metric'>) => `${r.item}: ${r.metric}`;

/** Indicadores principais como lista editável (para quando o utilizador muda a lista pela primeira vez). */
export function materializeIndicators(model: Model, results: ExperimentResults | null): Indicator[] {
  return resolveIndicators(model, results).map(({ key: _k, ...i }) => i);
}

// ---------------------------------------------------------------------------
// Comparação de cenários (números aleatórios comuns + t emparelhado)
// ---------------------------------------------------------------------------

export interface Comparison {
  scenarioId: string;
  /** Média das diferenças cenário − referência. */
  mean: number;
  halfWidth: number;
  /** Diferença em % da média da referência. */
  percent: number;
  n: number;
  significant: boolean;
  verdict: 'better' | 'worse' | 'equal' | 'different' | 'na';
}

/**
 * Compara cada cenário com o de referência, replicação a replicação (as mesmas
 * sementes em todos os cenários): IC da média das diferenças com t de Student
 * emparelhado; com k comparações usa a correção de Bonferroni (α/k em cada).
 */
export function compareScenarios(ref: number[], others: { scenarioId: string; values: number[] }[], confidence: number, better: Indicator['better']): Comparison[] {
  const k = Math.max(1, others.length);
  const alpha = (1 - confidence) / k;
  const refMean = mean(ref.filter(Number.isFinite));
  return others.map(({ scenarioId, values }) => {
    const d: number[] = [];
    for (let r = 0; r < Math.min(ref.length, values.length); r++) if (Number.isFinite(ref[r]) && Number.isFinite(values[r])) d.push(values[r] - ref[r]);
    const n = d.length;
    if (n === 0) return { scenarioId, mean: NaN, halfWidth: NaN, percent: NaN, n, significant: false, verdict: 'na' };
    const m = mean(d);
    const sd = n > 1 ? Math.sqrt(d.reduce((a, x) => a + (x - m) ** 2, 0) / (n - 1)) : NaN;
    const hw = n > 1 ? tQuantile(1 - alpha / 2, n - 1) * (sd / Math.sqrt(n)) : NaN;
    const tol = 1e-12 * Math.max(1, Math.abs(refMean));
    const significant = n > 1 && (sd === 0 ? Math.abs(m) > tol : Math.abs(m) > hw);
    const verdict: Comparison['verdict'] = n < 2 ? 'na' : !significant ? 'equal' : better === 'none' ? 'different' : (m < 0) === (better === 'lower') ? 'better' : 'worse';
    return { scenarioId, mean: m, halfWidth: hw, percent: refMean !== 0 && Number.isFinite(refMean) ? (m / Math.abs(refMean)) * 100 : NaN, n, significant, verdict };
  });
}

const mean = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : NaN);

/** Valores por replicação de um indicador num cenário. */
export function rowOf(res: ScenarioResult | undefined, key: string): ScenarioRow | undefined {
  return res?.rows.find((r) => r.key === key);
}

export const referenceId = (model: Model) => {
  const exp = model.experiment;
  return exp?.referenceId && exp.scenarios.some((s) => s.id === exp.referenceId) ? exp.referenceId : BASE_ID;
};

// ---------------------------------------------------------------------------
// Últimos resultados guardados no dispositivo
// ---------------------------------------------------------------------------

const KEY = (modelId: string) => `des-simulator:experiment:${modelId}`;

export interface StoredExperiment {
  results: ExperimentResults;
  fingerprint: string;
  savedAt: number;
}

export function saveExperimentResults(modelId: string, fingerprint: string, results: ExperimentResults) {
  try {
    localStorage.setItem(KEY(modelId), JSON.stringify({ results, fingerprint, savedAt: Date.now() } satisfies StoredExperiment));
  } catch {
    /* sem espaço: os resultados ficam só na janela */
  }
}

export function loadExperimentResults(modelId: string): StoredExperiment | null {
  try {
    const s = localStorage.getItem(KEY(modelId));
    return s ? (JSON.parse(s) as StoredExperiment) : null;
  } catch {
    return null;
  }
}

export interface BestResult {
  /** Cenário com a melhor média. */
  bestId: string;
  /** Cenários sem diferença significativa para o melhor (empatados). */
  tied: string[];
  /** Comparação de cada outro cenário com o melhor (diferença outro − melhor). */
  vsBest: Comparison[];
}

/**
 * Escolhe um único melhor cenário: o de melhor média; depois compara-o com cada
 * um dos outros (t emparelhado, Bonferroni com k = cenários − 1). Os que não
 * diferem significativamente ficam "empatados" com o melhor.
 */
export function bestScenario(series: { scenarioId: string; values: number[] }[], confidence: number, better: Indicator['better']): BestResult | null {
  if (better === 'none' || series.length < 2) return null;
  const avg = (v: number[]) => mean(v.filter(Number.isFinite));
  const valid = series.filter((s) => Number.isFinite(avg(s.values)));
  if (valid.length < 2) return null;
  const best = valid.reduce((a, b) => ((better === 'lower' ? avg(b.values) < avg(a.values) : avg(b.values) > avg(a.values)) ? b : a));
  const vsBest = compareScenarios(best.values, series.filter((s) => s !== best), confidence, better);
  return { bestId: best.scenarioId, tied: vsBest.filter((c) => c.verdict === 'equal').map((c) => c.scenarioId), vsBest };
}
