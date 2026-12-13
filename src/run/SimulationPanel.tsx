import { useEffect, useRef, useState } from 'react';
import type { Model } from '../model/types';
import type { ReportRow, SimulationReport } from '../engine/runner';
import type { WorkerOut } from '../engine/worker';
import { Charts } from './Charts';
import { loadResults, modelFingerprint, saveResults } from './lastResults';
import { tableWidth, useSyncedScroll } from './syncScroll';

const fmt = (v: number | undefined, unit?: ReportRow['unit']) => {
  if (v === undefined || !Number.isFinite(v)) return '–';
  if (unit === 'count' && Number.isInteger(v)) return v.toLocaleString('pt-PT');
  const abs = Math.abs(v);
  const digits = abs >= 1000 ? 1 : abs >= 100 ? 2 : abs >= 1 ? 3 : 4;
  return v.toLocaleString('pt-PT', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + (unit === 'percent' ? ' %' : '');
};

function toCsv(r: SimulationReport): string {
  const head = ['Secção', 'Elemento', 'Métrica', 'Média', 'Semi-amplitude IC', 'Desvio padrão', 'Mínimo observado', 'Máximo observado', ...r.raw.map((x) => `Rep. ${x.replication}`)];
  const lines = [head];
  for (const s of r.sections)
    for (const row of s.rows)
      lines.push([s.title, row.item, row.metric, row.summary.mean, row.summary.halfWidth, row.summary.sd, row.observedMin ?? '', row.observedMax ?? '', ...row.perReplication].map(String));
  return lines.map((l) => l.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(';')).join('\n');
}

interface Props {
  /** Modelo atual. */
  model: Model;
  /** Identificador do modelo na biblioteca (para guardar/ler os últimos resultados). */
  modelId: string;
  /** "run": corre a simulação agora; "view": mostra os últimos resultados guardados. */
  mode: 'run' | 'view';
  /** Pode simular (o modelo não tem problemas). */
  canRun: boolean;
  onRerun: () => void;
  onClose: () => void;
}

/** Janela que corre a simulação num Web Worker (ou mostra a última) e apresenta o relatório. */
export function SimulationPanel({ model, modelId, mode, canRun, onRerun, onClose }: Props) {
  const [stored] = useState(() => (mode === 'view' ? loadResults(modelId) : null));
  const [progress, setProgress] = useState<{ replication: number; replications: number; fraction: number } | null>(null);
  const [report, setReport] = useState<SimulationReport | null>(stored?.report ?? null);
  const [error, setError] = useState<string | null>(null);
  const [showReps, setShowReps] = useState(false);
  const [tab, setTab] = useState<'tables' | 'charts'>('tables');
  const workerRef = useRef<Worker | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  useSyncedScroll(modalRef);
  const [runModel] = useState(() => structuredClone(model));

  useEffect(() => {
    if (mode !== 'run') return;
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = w;
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const m = e.data;
      if (m.type === 'progress') setProgress(m);
      else if (m.type === 'done') {
        setReport(m.report);
        saveResults(modelId, runModel, m.report);
      } else setError(m.message);
    };
    w.onerror = (e) => setError(e.message || 'erro no motor de simulação');
    w.postMessage({ model: runModel });
    return () => w.terminate();
  }, [mode, modelId, runModel]);

  const exportCsv = () => {
    if (!report) return;
    const blob = new Blob(['\ufeff' + toCsv(report)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${report.modelName || 'resultados'} - resultados.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const s = mode === 'view' && report
    ? { replications: report.replications, runLength: report.runLength, warmUp: report.warmUp, timeUnit: report.timeUnit, confidenceLevel: report.confidenceLevel, seed: model.settings.seed }
    : runModel.settings;
  const running = mode === 'run' && !report && !error;
  // Colunas com largura fixa, iguais em todas as secções (o deslocamento horizontal é sincronizado).
  const cols = [140, 190, 100, 100, 90, 90, ...(showReps && report ? report.raw.map(() => 90) : [])];
  const ciLabel = `IC ${Math.round(s.confidenceLevel * 100)}%`;
  const stale = mode === 'view' && stored !== null && stored.fingerprint !== modelFingerprint(model);
  const savedAt = stored ? new Date(stored.savedAt).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' }) : '';

  return (
    <div className="modal-backdrop over-canvas" onClick={() => { workerRef.current?.terminate(); onClose(); }}>
      <div className="modal results" ref={modalRef} role="dialog" aria-label="Resultados da simulação" onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          {running ? 'A simular…' : error ? 'Erro na simulação' : mode === 'view' ? 'Últimos resultados' : 'Resultados'}
          <span className="results-actions">
            {report && <button className="small-btn" onClick={exportCsv}>Exportar CSV</button>}
            <button className="icon-btn close" onClick={() => { workerRef.current?.terminate(); onClose(); }} title={running ? 'Cancelar' : 'Fechar'}>✕</button>
          </span>
        </div>

        {mode === 'view' && !stored && (
          <div className="results-empty">
            <p>Este modelo ainda não tem resultados guardados.</p>
            <button className="primary-btn" onClick={onRerun} disabled={!canRun}>▶ Simular agora</button>
            {!canRun && <p className="panel-desc">Corrija primeiro os problemas do modelo.</p>}
          </div>
        )}

        {stale && (
          <div className="stale-warning">
            <strong>Atenção:</strong> o modelo foi alterado depois desta simulação ({savedAt}). Estes resultados já não
            representam a versão atual do modelo.
            <button className="primary-btn" onClick={onRerun} disabled={!canRun} title={canRun ? '' : 'Corrija os problemas do modelo'}>▶ Simular de novo</button>
          </div>
        )}

        {(mode === 'run' || report) && (
          <p className="panel-desc">
            {report?.modelName ?? model.name}: {s.replications} replicação(ões) de {fmt(s.runLength)} {s.timeUnit}
            {s.warmUp > 0 ? `, warm-up ${fmt(s.warmUp)} ${s.timeUnit}` : ''}
            {mode === 'view' && stored ? `. Simulado em ${savedAt}${stale ? '' : ' (modelo sem alterações desde então)'}.` : `, semente ${s.seed}.`}
          </p>
        )}

        {running && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${Math.round((progress?.fraction ?? 0) * 100)}%` }} />
            <span>{progress ? `Replicação ${progress.replication} de ${progress.replications}` : 'A preparar…'}</span>
          </div>
        )}

        {error && <p className="field-error big">{error}</p>}

        {report && (
          <div className="segmented results-tabs" role="tablist">
            <button role="tab" aria-selected={tab === 'tables'} className={tab === 'tables' ? 'active' : ''} onClick={() => setTab('tables')}>Tabelas</button>
            <button role="tab" aria-selected={tab === 'charts'} className={tab === 'charts' ? 'active' : ''} onClick={() => setTab('charts')}>Gráficos</button>
          </div>
        )}

        {report && tab === 'charts' && (
          <Charts series={report.series} warmUp={report.warmUp} runLength={report.runLength} timeUnit={report.timeUnit} />
        )}

        {report && tab === 'tables' && (
          <>
            <p className="panel-desc">
              {report.totalEvents.toLocaleString('pt-PT')} acontecimentos em {(report.elapsedMs / 1000).toFixed(1)} s.
              Média entre replicações e semi-amplitude do {ciLabel} (t de Student).
              {report.replications < 2 && ' Com uma só replicação não há intervalo de confiança.'}
              {' '}Tempos em {report.timeUnit}.
            </p>
            {report.raw.length > 0 && <label className="inline-check">
              <input type="checkbox" checked={showReps} onChange={(e) => setShowReps(e.target.checked)} /> Mostrar valores por replicação
            </label>}
            {report.sections.map((sec) => (
              <section key={sec.title} className="results-section">
                <h3>{sec.title}</h3>
                {sec.rows.length === 0 ? (
                  <p className="panel-desc">Sem dados.</p>
                ) : (
                  <div className="table-scroll sync">
                    <table className="results-table fixed" style={tableWidth(cols)}>
                      <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
                      <thead>
                        <tr>
                          <th>Elemento</th><th>Métrica</th><th>Média</th><th>± {ciLabel}</th><th>Mín.</th><th>Máx.</th>
                          {showReps && report.raw.map((r) => <th key={r.replication}>R{r.replication}</th>)}
                        </tr>
                      </thead>
                      <tbody>
                        {sec.rows.map((row, i) => (
                          <tr key={i}>
                            <td>{i === 0 || sec.rows[i - 1].item !== row.item ? row.item : ''}</td>
                            <td>{row.metric}</td>
                            <td className="num strong">{fmt(row.summary.mean, row.unit)}</td>
                            <td className="num">{fmt(row.summary.halfWidth, row.unit === 'percent' ? 'number' : row.unit)}</td>
                            <td className="num">{fmt(row.observedMin ?? row.summary.min, row.unit)}</td>
                            <td className="num">{fmt(row.observedMax ?? row.summary.max, row.unit)}</td>
                            {showReps && row.perReplication.map((v, k) => <td key={k} className="num">{fmt(v, row.unit)}</td>)}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            ))}
            <p className="panel-desc">
              Mín. e Máx.: valores extremos observados em todas as replicações (nas contagens e utilizações, entre as médias das replicações).
            </p>
          </>
        )}
      </div>
    </div>
  );
}
