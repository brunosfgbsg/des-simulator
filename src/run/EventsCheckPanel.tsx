import type { Model } from '../model/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EventsCheckResult } from './eventsCheck';
import { eventsTable, eventsTableCsv } from './eventsCheck';
import { shareFile } from '../editor/ModelsDialog';

const fmt = (v: number) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(3)).toString());

interface Props {
  result: EventsCheckResult;
  model: Model;
  step: number;
  onStep: (i: number) => void;
  onClose: () => void;
  /** Reprodução automática (o token percorre cada rotina e passa à seguinte). */
  auto: boolean;
  onAuto: (on: boolean) => void;
  /** O token chegou ao fim da rotina: realça o próximo acontecimento da lista. */
  ended?: boolean;
}

/**
 * Verificar fluxo do Planeamento de Acontecimentos: avança acontecimento a
 * acontecimento e mostra o que a rotina fez, a lista de acontecimentos futuros
 * e o conteúdo dos ficheiros no fim de cada rotina.
 */
export function EventsCheckPanel({ result, model, step, onStep, onClose, auto, onAuto, ended }: Props) {
  const { steps } = result;
  const n = steps.length;
  const cur = steps[step];
  const name = (id: string) => model.blocks.find((b) => b.id === id)?.name ?? '?';
  const last = step === n - 1;
  const [view, setView] = useState<'step' | 'table'>('step');
  const table = useMemo(() => (view === 'table' ? eventsTable(result, model) : null), [view, result, model]);
  const curRow = useRef<HTMLTableRowElement | null>(null);
  useEffect(() => { curRow.current?.scrollIntoView({ block: 'nearest' }); }, [step, view]);
  const exportCsv = () => {
    const t = table ?? eventsTable(result, model);
    void shareFile(new File(['\ufeff' + eventsTableCsv(t)], `${model.name || 'modelo'} - acontecimentos.csv`, { type: 'text/csv' }), model.name);
  };
  const printPdf = () => {
    const html = document.documentElement;
    html.classList.add('print-ev');
    const done = () => { html.classList.remove('print-ev'); window.removeEventListener('afterprint', done); };
    window.addEventListener('afterprint', done);
    setTimeout(() => { window.print(); setTimeout(done, 1000); }, 50);
  };
  const removedIds = (cur?.actions ?? []).filter((a) => a.kind === 'leaveQueue' && model.blocks.find((b) => b.id === a.blockId)?.type === 'evRemove' && (model.blocks.find((b) => b.id === a.blockId) as { which?: string }).which === 'first').map((a) => a.entity);
  const shown = (cur?.actions ?? []).filter((a) => a.kind !== 'move' && (a.kind !== 'create' || a.blockId !== cur!.routineId));
  const capOf = (file: string) => {
    const f = model.files?.find((x) => x.name === file);
    if (!f?.capacity) return undefined;
    return cur?.snap?.variables[f.capacity];
  };
  return (
    <div className="flow-panel ev-check">
      <div className="flow-controls">
        <strong className="flow-title">🔍 Acontecimento a acontecimento</strong>
        <button onClick={() => onStep(0)} disabled={step === 0} title="Primeiro">⏮</button>
        <button onClick={() => onStep(step - 1)} disabled={step === 0} title="Acontecimento anterior">◀︎</button>
        <button className={`flow-play ${auto ? 'on' : ''}`} onClick={() => onAuto(!auto)} disabled={last && !auto} title={auto ? 'Pausa' : 'Reproduzir: o token percorre cada rotina e passa sozinho ao acontecimento seguinte'}>
          {auto ? '⏸︎' : '▶︎'}
        </button>
        <button onClick={() => onStep(step + 1)} disabled={last} title="Executar só o acontecimento seguinte">▶︎|</button>
        <button onClick={() => onStep(n - 1)} disabled={last} title="Último">⏭</button>
        <input type="range" min={0} max={Math.max(0, n - 1)} value={step} onChange={(e) => onStep(Number(e.target.value))} aria-label="Acontecimento" />
        <span className="flow-clock">{n ? `${step + 1} de ${n}` : 'sem acontecimentos'}{cur ? ` · TNOW = ${fmt(cur.t)} ${model.settings.timeUnit}` : ''}</span>
        <span className="seg ev-view" role="radiogroup" aria-label="Vista">
          <button className={view === 'step' ? 'active' : ''} onClick={() => setView('step')}>Passo a passo</button>
          <button className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}>Tabela</button>
        </span>
        <button className="flow-close" onClick={onClose} title="Fechar">✕</button>
      </div>
      {result.error && last && <div className="flow-error">⚠ {result.error}</div>}
      {result.truncated && last && <div className="flow-note">Mostram-se só os primeiros {n} acontecimentos.</div>}
      {view === 'table' && table ? (
        <div className="ev-table-wrap">
          <div className="ev-table-tools">
            <span className="muted">Uma linha por acontecimento, com o estado no fim da rotina. Toque numa linha para a ver passo a passo.</span>
            <button className="small-btn" onClick={exportCsv} title="Ficheiro CSV para abrir no Excel">⤓ Excel (CSV)</button>
            <button className="small-btn" onClick={printPdf} title="Imprimir ou guardar em PDF">🖨 PDF</button>
          </div>
          <h3 className="ev-print-title">{model.name} · tabela de acontecimentos</h3>
          <table className="ev-table">
            <thead><tr>{table.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>
              {table.rows.map((r, i) => (
                <tr key={i} ref={i === step ? curRow : undefined} className={i === step ? 'current' : ''} onClick={() => { onStep(i); setView('step'); }}>
                  {r.map((c, j) => <td key={j} className={j === r.length - 1 ? 'fel' : ''}>{typeof c === 'number' && j === 1 ? fmt(c) : c}</td>)}
                </tr>
              ))}
            </tbody>
          </table>
          {result.error && <div className="flow-error">⚠ {result.error}</div>}
        </div>
      ) : cur ? (
        <div className="flow-body ev-body">
          <section className="ev-col">
            <div className="flow-log-head">
              {cur.routineId && model.blocks.find((b) => b.id === cur.routineId)?.type === 'evStart' ? 'Rotina Início' : `Acontecimento: ${name(cur.routineId)}`}
              {cur.entity ? <> · <span className="ent-badge ent-a">A</span> atual: n.º {cur.entity}</> : ' · sem entidade atual'}
              {removedIds.length > 0 && <> · <span className="ent-badge ent-r">R</span> retirada: n.º {removedIds.join(' → n.º ')}</>}
            </div>
            <ol className="ev-actions">
              {shown.map((a, i) => (
                <li key={i} className={`k-${a.kind} ${a.result === false ? 'false' : ''}`}>
                  <b>{name(a.blockId)}</b>: {a.text}
                  {a.details && a.details.length > 0 && <span className="muted"> ({a.details.join('; ')})</span>}
                </li>
              ))}
              {shown.length === 0 && <li className="muted">(a rotina não fez nada)</li>}
            </ol>
          </section>
          <section className="ev-col">
            <div className="flow-log-head">Lista de acontecimentos futuros</div>
            {cur.snap ? (
              cur.snap.fel.length ? (
                <table className="ev-fel">
                  <thead><tr><th>Instante</th><th>Acontecimento</th><th>Entidade</th></tr></thead>
                  <tbody>
                    {cur.snap.fel.map((x, i) => (
                      <tr key={i} className={i === 0 ? `next ${ended ? 'pulse' : ''}` : ''}>
                        <td>{fmt(x.t)}</td>
                        <td>{name(x.eventId)}</td>
                        <td>{x.newType !== undefined ? `nova (${x.newType})` : x.entity ? `n.º ${x.entity}` : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="muted">Vazia: a simulação termina.</p>
            ) : <p className="muted">A rotina parou com erro.</p>}
          </section>
          <section className="ev-col">
            <div className="flow-log-head">Ficheiros</div>
            {cur.snap && Object.entries(cur.snap.files).map(([f, ids]) => {
              const cap = capOf(f);
              return (
                <div key={f} className="ev-file">
                  <code>{f}</code> <span className="muted">{ids.length}{cap !== undefined ? ` de ${fmt(cap)}` : ''}</span>
                  <div className="ev-chips">{ids.length ? ids.map((id) => <span key={id} className="ev-chip">{id}</span>) : <span className="muted">vazio</span>}</div>
                </div>
              );
            })}
            {cur.snap && Object.keys(cur.snap.variables).length > 0 && (
              <>
                <div className="flow-log-head">Variáveis</div>
                {Object.entries(cur.snap.variables).map(([k, v]) => <div key={k}><code>{k}</code> = {fmt(v)}</div>)}
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="flow-empty">{result.error ?? 'Sem acontecimentos para mostrar.'}</div>
      )}
    </div>
  );
}
