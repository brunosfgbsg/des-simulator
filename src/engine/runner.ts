import type { Model } from '../model/types';
import { runReplication, type ReplicationResult } from './simulator';
import { summarize, type Summary } from './stats';

export interface ReportRow {
  /** Elemento do modelo (fila, recurso, estatística...). */
  item: string;
  /** Métrica (ex.: "Tempo de espera médio"). */
  metric: string;
  unit: 'time' | 'count' | 'percent' | 'number';
  /** Média entre replicações, com intervalo de confiança. */
  summary: Summary;
  /** Mínimo e máximo observados em todas as replicações (quando faz sentido). */
  observedMin?: number;
  observedMax?: number;
  /** Valor em cada replicação. */
  perReplication: number[];
}

export interface ReportSection {
  title: string;
  rows: ReportRow[];
}

export interface SimulationReport {
  modelName: string;
  timeUnit: string;
  runLength: number;
  warmUp: number;
  replications: number;
  confidenceLevel: number;
  elapsedMs: number;
  totalEvents: number;
  sections: ReportSection[];
  raw: ReplicationResult[];
  /**
   * Evolução no tempo (separador Gráficos): média no tempo em cada um de
   * SERIES_BINS intervalos iguais de [0, duração], incluindo o warm-up.
   * perReplication[r][k] = valor da replicação r no intervalo k.
   */
  series?: {
    binWidth: number;
    /** Centro de cada intervalo. */
    times: number[];
    items: { kind: 'queue' | 'resource' | 'system'; id: string; label: string; perReplication: number[][] }[];
  };
}

/** Número de intervalos das séries no tempo. */
export const SERIES_BINS = 200;

export interface RunProgress {
  replication: number;
  replications: number;
  fraction: number;
}

/** Corre todas as replicações e calcula os intervalos de confiança. */
export function runSimulation(model: Model, onProgress?: (p: RunProgress) => void): SimulationReport {
  const t0 = performance.now();
  const n = model.settings.replications;
  const raw: ReplicationResult[] = [];
  for (let r = 1; r <= n; r++) {
    raw.push(
      runReplication(model, r, {
        seriesBins: SERIES_BINS,
        onProgress: (f) => onProgress?.({ replication: r, replications: n, fraction: (r - 1 + f) / n }),
      }),
    );
    onProgress?.({ replication: r, replications: n, fraction: r / n });
  }
  return buildReport(model, raw, performance.now() - t0);
}

export function buildReport(model: Model, raw: ReplicationResult[], elapsedMs: number): SimulationReport {
  const cl = model.settings.confidenceLevel;
  const keys = <T,>(get: (r: ReplicationResult) => Record<string, T>) => [...new Set(raw.flatMap((r) => Object.keys(get(r))))];
  const row = (item: string, metric: string, unit: ReportRow['unit'], values: number[], mins?: number[], maxs?: number[]): ReportRow => ({
    item,
    metric,
    unit,
    summary: summarize(values, cl),
    observedMin: mins ? Math.min(...mins.filter(Number.isFinite)) : undefined,
    observedMax: maxs ? Math.max(...maxs.filter(Number.isFinite)) : undefined,
    perReplication: values,
  });

  const sections: ReportSection[] = [];

  // Entidades
  const ent: ReportRow[] = [];
  for (const k of keys((r) => r.entities)) {
    const e = raw.map((r) => r.entities[k]);
    ent.push(row(k, 'Tempo no sistema', 'time', e.map((x) => x?.timeInSystem.mean ?? NaN), e.map((x) => x?.timeInSystem.min ?? NaN), e.map((x) => x?.timeInSystem.max ?? NaN)));
    ent.push(row(k, 'Saídas do sistema', 'count', e.map((x) => x?.out ?? 0)));
    ent.push(row(k, 'Número no sistema (média no tempo)', 'number', e.map((x) => x?.wip.mean ?? NaN), e.map((x) => x?.wip.min ?? NaN), e.map((x) => x?.wip.max ?? NaN)));
  }
  sections.push({ title: 'Entidades', rows: ent });

  // Filas
  const qs: ReportRow[] = [];
  for (const k of keys((r) => r.queues)) {
    const q = raw.map((r) => r.queues[k]);
    qs.push(row(k, 'Tempo de espera', 'time', q.map((x) => x.waitingTime.mean), q.map((x) => x.waitingTime.min), q.map((x) => x.waitingTime.max)));
    qs.push(row(k, 'Comprimento (média no tempo)', 'number', q.map((x) => x.length.mean), q.map((x) => x.length.min), q.map((x) => x.length.max)));
    qs.push(row(k, 'Entradas', 'count', q.map((x) => x.entered)));
  }
  sections.push({ title: 'Filas de espera', rows: qs });

  // Recursos
  const rs: ReportRow[] = [];
  for (const k of keys((r) => r.resources)) {
    const x = raw.map((r) => r.resources[k]);
    const name = `${x[0].name} (cap. ${x[0].capacity})`;
    rs.push(row(name, 'Utilização', 'percent', x.map((v) => v.utilization * 100)));
    rs.push(row(name, 'Unidades ocupadas (média no tempo)', 'number', x.map((v) => v.busy.mean), x.map((v) => v.busy.min), x.map((v) => v.busy.max)));
    rs.push(row(name, 'Número de ocupações', 'count', x.map((v) => v.seized)));
  }
  sections.push({ title: 'Recursos', rows: rs });

  // Registos
  const rec: ReportRow[] = [];
  for (const k of keys((r) => r.records)) {
    const x = raw.map((r) => r.records[k]);
    const kind = x[0].kind;
    if (kind === 'count') rec.push(row(k, 'Contagem', 'count', x.map((v) => v.count)));
    else {
      const label = kind === 'interval' ? 'Intervalo (média)' : kind === 'timeBetween' ? 'Tempo entre passagens (média)' : 'Valor (média)';
      rec.push(row(k, label, kind === 'expression' ? 'number' : 'time', x.map((v) => v.mean), x.map((v) => v.min), x.map((v) => v.max)));
      rec.push(row(k, 'Observações', 'count', x.map((v) => v.n)));
    }
  }
  if (rec.length) sections.push({ title: 'Registos', rows: rec });

  // Estatísticas contínuas
  const ts: ReportRow[] = [];
  for (const k of keys((r) => r.timeStatistics)) {
    const x = raw.map((r) => r.timeStatistics[k]);
    ts.push(row(k, 'Média no tempo', 'number', x.map((v) => v.mean), x.map((v) => v.min), x.map((v) => v.max)));
  }
  if (ts.length) sections.push({ title: 'Estatísticas contínuas', rows: ts });

  // Variáveis
  const vs: ReportRow[] = [];
  for (const k of keys((r) => r.variables)) vs.push(row(k, 'Valor final', 'number', raw.map((r) => r.variables[k])));
  if (vs.length) sections.push({ title: 'Variáveis', rows: vs });

  return {
    modelName: model.name,
    timeUnit: model.settings.timeUnit,
    runLength: model.settings.runLength,
    warmUp: model.settings.warmUp,
    replications: raw.length,
    confidenceLevel: cl,
    elapsedMs,
    totalEvents: raw.reduce((a, r) => a + r.events, 0),
    sections,
    // As séries ficam só em `series` (não se repetem em cada replicação).
    raw: raw.map(({ series: _s, ...r }) => r),
    ...(buildSeries(model, raw) ?? {}),
  };
}

function buildSeries(model: Model, raw: ReplicationResult[]): Pick<SimulationReport, 'series'> | undefined {
  const first = raw[0]?.series;
  if (!first) return undefined;
  const bw = first.binWidth;
  const n = first.system.length;
  const times = Array.from({ length: n }, (_, k) => (k + 0.5) * bw);
  const items: NonNullable<SimulationReport['series']>['items'] = [];
  for (const q of Object.keys(first.queues)) items.push({ kind: 'queue', id: q, label: q, perReplication: raw.map((r) => r.series?.queues[q] ?? []) });
  for (const id of Object.keys(first.resources)) {
    const name = model.resources.find((r) => r.id === id)?.name ?? id;
    items.push({ kind: 'resource', id, label: name, perReplication: raw.map((r) => r.series?.resources[id] ?? []) });
  }
  items.push({ kind: 'system', id: 'system', label: 'Entidades no sistema', perReplication: raw.map((r) => r.series?.system ?? []) });
  return { series: { binWidth: bw, times, items } };
}
