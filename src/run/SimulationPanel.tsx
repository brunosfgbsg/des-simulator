import { useEffect, useRef, useState } from 'react';
import type { Model } from '../model/types';
import type { ReportRow, SimulationReport } from '../engine/runner';
import type { WorkerOut } from '../engine/worker';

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

/** Janela que corre a simulação num Web Worker e mostra o relatório. */
export function SimulationPanel({ model, onClose }: { model: Model; onClose: () => void }) {
  const [progress, setProgress] = useState<{ replication: number; replications: number; fraction: number } | null>(null);
  const [report, setReport] = useState<SimulationReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [showReps, setShowReps] = useState(false);
  const workerRef = useRef<Worker | null>(null);

  useEffect(() => {
    const w = new Worker(new URL('../engine/worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = w;
    w.onmessage = (e: MessageEvent<WorkerOut>) => {
      const m = e.data;
      if (m.type === 'progress') setProgress(m);
      else if (m.type === 'done') setReport(m.report);
      else setError(m.message);
    };
    w.onerror = (e) => setError(e.message || 'erro no motor de simulação');
    w.postMessage({ model });
    return () => w.terminate();
  }, [model]);

  const exportCsv = () => {
    if (!report) return;
    const blob = new Blob(['﻿' + toCsv(report)], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${report.modelName || 'resultados'} - resultados.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const s = model.settings;
  const running = !report && !error;
  const ciLabel = `IC ${Math.round(s.confidenceLevel * 100)}%`;

  return (
    <div className="modal-backdrop">
      <div className="modal results" role="dialog" aria-label="Resultados da simulação">
        <div className="panel-title">
          {running ? 'A simular…' : error ? 'Erro na simulação' : 'Resultados'}
          <span className="results-actions">
            {report && <button className="small-btn" onClick={exportCsv}>Exportar CSV</button>}
            <button className="icon-btn close" onClick={() => { workerRef.current?.terminate(); onClose(); }} title={running ? 'Cancelar' : 'Fechar'}>✕</button>
          </span>
        </div>
        <p className="panel-desc">
          {model.name}: {s.replications} replicação(ões) de {fmt(s.runLength)} {s.timeUnit}
          {s.warmUp > 0 ? `, warm-up ${fmt(s.warmUp)} ${s.timeUnit}` : ''}, semente {s.seed}.
        </p>

        {running && (
          <div className="progress">
            <div className="progress-bar" style={{ width: `${Math.round((progress?.fraction ?? 0) * 100)}%` }} />
            <span>{progress ? `Replicação ${progress.replication} de ${progress.replications}` : 'A preparar…'}</span>
          </div>
        )}

        {error && <p className="field-error big">{error}</p>}

        {report && (
          <>
            <p className="panel-desc">
              {report.totalEvents.toLocaleString('pt-PT')} acontecimentos em {(report.elapsedMs / 1000).toFixed(1)} s.
              Média entre replicações e semi-amplitude do {ciLabel} (t de Student).
              {report.replications < 2 && ' Com uma só replicação não há intervalo de confiança.'}
              {' '}Tempos em {report.timeUnit}.
            </p>
            <label className="inline-check">
              <input type="checkbox" checked={showReps} onChange={(e) => setShowReps(e.target.checked)} /> Mostrar valores por replicação
            </label>
            {report.sections.map((sec) => (
              <section key={sec.title} className="results-section">
                <h3>{sec.title}</h3>
                {sec.rows.length === 0 ? (
                  <p className="panel-desc">Sem dados.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="results-table">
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
