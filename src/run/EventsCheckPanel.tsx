import type { Model } from '../model/types';
import type { EventsCheckResult } from './eventsCheck';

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
}

/**
 * Verificar fluxo do Planeamento de Acontecimentos: avança acontecimento a
 * acontecimento e mostra o que a rotina fez, a lista de acontecimentos futuros
 * e o conteúdo dos ficheiros no fim de cada rotina.
 */
export function EventsCheckPanel({ result, model, step, onStep, onClose, auto, onAuto }: Props) {
  const { steps } = result;
  const n = steps.length;
  const cur = steps[step];
  const name = (id: string) => model.blocks.find((b) => b.id === id)?.name ?? '?';
  const last = step === n - 1;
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
        <button className="flow-close" onClick={onClose} title="Fechar">✕</button>
      </div>
      {result.error && last && <div className="flow-error">⚠ {result.error}</div>}
      {result.truncated && last && <div className="flow-note">Mostram-se só os primeiros {n} acontecimentos.</div>}
      {cur ? (
        <div className="flow-body ev-body">
          <section className="ev-col">
            <div className="flow-log-head">
              {cur.routineId && model.blocks.find((b) => b.id === cur.routineId)?.type === 'evStart' ? 'Rotina Início' : `Acontecimento: ${name(cur.routineId)}`}
              {cur.entity ? ` · entidade n.º ${cur.entity}` : ''}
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
                      <tr key={i} className={i === 0 ? 'next' : ''}>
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
