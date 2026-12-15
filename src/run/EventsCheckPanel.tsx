import type { Model } from '../model/types';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { EventsCheckResult } from './eventsCheck';
import { eventsTable, eventsTableCsv } from './eventsCheck';
import { shareFile } from '../editor/ModelsDialog';
import { tr } from '../i18n';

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
    void shareFile(new File(['\ufeff' + eventsTableCsv(t)], tr(`${model.name || 'modelo'} - acontecimentos.csv`, `${model.name || 'model'} - events.csv`), { type: 'text/csv' }), model.name);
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
        <strong className="flow-title">🔍 {tr('Acontecimento a acontecimento', 'Event by event')}</strong>
        <button onClick={() => onStep(0)} disabled={step === 0} title={tr('Primeiro', 'First')}>⏮</button>
        <button onClick={() => onStep(step - 1)} disabled={step === 0} title={tr('Acontecimento anterior', 'Previous event')}>◀︎</button>
        <button className={`flow-play ${auto ? 'on' : ''}`} onClick={() => onAuto(!auto)} disabled={last && !auto} title={auto ? tr('Pausa', 'Pause') : tr('Reproduzir: o token percorre cada rotina e passa sozinho ao acontecimento seguinte', 'Play: the token runs through each routine and moves on to the next event by itself')}>
          {auto ? '⏸︎' : '▶︎'}
        </button>
        <button onClick={() => onStep(step + 1)} disabled={last} title={tr('Executar só o acontecimento seguinte', 'Run only the next event')}>▶︎|</button>
        <button onClick={() => onStep(n - 1)} disabled={last} title={tr('Último', 'Last')}>⏭</button>
        <input type="range" min={0} max={Math.max(0, n - 1)} value={step} onChange={(e) => onStep(Number(e.target.value))} aria-label={tr('Acontecimento', 'Event')} />
        <span className="flow-clock">{n ? tr(`${step + 1} de ${n}`, `${step + 1} of ${n}`) : tr('sem acontecimentos', 'no events')}{cur ? ` · TNOW = ${fmt(cur.t)} ${model.settings.timeUnit}` : ''}</span>
        <span className="seg ev-view" role="radiogroup" aria-label={tr('Vista', 'View')}>
          <button className={view === 'step' ? 'active' : ''} onClick={() => setView('step')}>{tr('Passo a passo', 'Step by step')}</button>
          <button className={view === 'table' ? 'active' : ''} onClick={() => setView('table')}>{tr('Tabela', 'Table')}</button>
        </span>
        <button className="flow-close" onClick={onClose} title={tr('Fechar', 'Close')}>✕</button>
      </div>
      {result.error && last && <div className="flow-error">⚠ {result.error}</div>}
      {result.truncated && last && <div className="flow-note">{tr(`Mostram-se só os primeiros ${n} acontecimentos.`, `Only the first ${n} events are shown.`)}</div>}
      {view === 'table' && table ? (
        <div className="ev-table-wrap">
          <div className="ev-table-tools">
            <span className="muted">{tr('Uma linha por acontecimento, com o estado no fim da rotina. Toque numa linha para a ver passo a passo.', 'One row per event, with the state at the end of the routine. Tap a row to see it step by step.')}</span>
            <button className="small-btn" onClick={exportCsv} title={tr('Ficheiro CSV para abrir no Excel', 'CSV file to open in Excel')}>⤓ Excel (CSV)</button>
            <button className="small-btn" onClick={printPdf} title={tr('Imprimir ou guardar em PDF', 'Print or save as PDF')}>🖨 PDF</button>
          </div>
          <h3 className="ev-print-title">{model.name} · {tr('tabela de acontecimentos', 'event table')}</h3>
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
              {cur.routineId && model.blocks.find((b) => b.id === cur.routineId)?.type === 'evStart' ? tr('Rotina Início', 'Start routine') : tr(`Acontecimento: ${name(cur.routineId)}`, `Event: ${name(cur.routineId)}`)}
              {cur.entity ? <> · <span className="ent-badge ent-a">{tr('A', 'C')}</span> {tr(`atual: n.º ${cur.entity}`, `current: #${cur.entity}`)}</> : tr(' · sem entidade atual', ' · no current entity')}
              {removedIds.length > 0 && <> · <span className="ent-badge ent-r">R</span> {tr(`retirada: n.º ${removedIds.join(' → n.º ')}`, `removed: #${removedIds.join(' → #')}`)}</>}
            </div>
            <ol className="ev-actions">
              {shown.map((a, i) => (
                <li key={i} className={`k-${a.kind} ${a.result === false ? 'false' : ''}`}>
                  <b>{name(a.blockId)}</b>: {a.text}
                  {a.details && a.details.length > 0 && <span className="muted"> ({a.details.join('; ')})</span>}
                </li>
              ))}
              {shown.length === 0 && <li className="muted">{tr('(a rotina não fez nada)', '(the routine did nothing)')}</li>}
            </ol>
          </section>
          <section className="ev-col">
            <div className="flow-log-head">{tr('Lista de acontecimentos futuros', 'Future event list')}</div>
            {cur.snap ? (
              cur.snap.fel.length ? (
                <table className="ev-fel">
                  <thead><tr><th>{tr('Instante', 'Time')}</th><th>{tr('Acontecimento', 'Event')}</th><th>{tr('Entidade', 'Entity')}</th></tr></thead>
                  <tbody>
                    {cur.snap.fel.map((x, i) => (
                      <tr key={i} className={i === 0 ? `next ${ended ? 'pulse' : ''}` : ''}>
                        <td>{fmt(x.t)}</td>
                        <td>{name(x.eventId)}</td>
                        <td>{x.newType !== undefined ? tr(`nova (${x.newType})`, `new (${x.newType})`) : x.entity ? tr(`n.º ${x.entity}`, `#${x.entity}`) : '—'}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              ) : <p className="muted">{tr('Vazia: a simulação termina.', 'Empty: the simulation ends.')}</p>
            ) : <p className="muted">{tr('A rotina parou com erro.', 'The routine stopped with an error.')}</p>}
          </section>
          <section className="ev-col">
            <div className="flow-log-head">{tr('Ficheiros', 'Files')}</div>
            {cur.snap && Object.entries(cur.snap.files).map(([f, ids]) => {
              const cap = capOf(f);
              return (
                <div key={f} className="ev-file">
                  <code>{f}</code> <span className="muted">{ids.length}{cap !== undefined ? tr(` de ${fmt(cap)}`, ` of ${fmt(cap)}`) : ''}</span>
                  <div className="ev-chips">{ids.length ? ids.map((id) => <span key={id} className="ev-chip">{id}</span>) : <span className="muted">{tr('vazio', 'empty')}</span>}</div>
                </div>
              );
            })}
            {cur.snap && Object.keys(cur.snap.variables).length > 0 && (
              <>
                <div className="flow-log-head">{tr('Variáveis', 'Variables')}</div>
                {Object.entries(cur.snap.variables).map(([k, v]) => <div key={k}><code>{k}</code> = {fmt(v)}</div>)}
              </>
            )}
          </section>
        </div>
      ) : (
        <div className="flow-empty">{result.error ?? tr('Sem acontecimentos para mostrar.', 'No events to show.')}</div>
      )}
    </div>
  );
}
