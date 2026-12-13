import { useState } from 'react';
import type { DecisionCriterion, Experiment, Model } from '../model/types';
import { NumberInput } from '../editor/fields';
import { decide, weightSum, weightsOk } from './decision';
import { defaultBetter, rowLabel, type ExperimentResults, type ScenarioRow } from './experiment';
import { tableWidth } from './syncScroll';

const CUSTOM = 'Indicadores personalizados';
const pct = (v: number, d = 1) => (Number.isFinite(v) ? `${v.toLocaleString('pt-PT', { maximumFractionDigits: d })}` : '–');

/**
 * Separador "Decisão": o utilizador escolhe os indicadores (critérios), o peso
 * de cada um (soma 100%) e o sentido do melhor; a app ordena os cenários pela
 * soma ponderada das notas normalizadas (ver decision.ts).
 */
export function DecisionTab({ results, model, setExp }: { results: ExperimentResults; model: Model; setExp: (fn: (e: Experiment) => Experiment, key?: string) => void }) {
  const criteria = model.experiment?.decision ?? [];
  const [showMethod, setShowMethod] = useState(false);
  const names = new Map((model.experiment?.indicators ?? []).map((i) => [i.id, i.name]));
  const rows = results.scenarios[0]?.rows ?? [];
  const label = (r: ScenarioRow) => (r.section === CUSTOM ? names.get(r.item) ?? r.item : rowLabel(r));
  const rowByKey = new Map(rows.map((r) => [r.key, r]));
  const sections = [...new Set(rows.map((r) => r.section))];
  const chosen = new Map(criteria.map((c) => [c.key, c]));

  const set = (fn: (c: DecisionCriterion[]) => DecisionCriterion[], key?: string) => setExp((e) => ({ ...e, decision: fn(e.decision ?? []) }), key);
  const toggle = (r: ScenarioRow, on: boolean) =>
    set((c) => (on ? [...c, { key: r.key, weight: 0, better: defaultBetter(r.key) === 'higher' ? 'higher' : 'lower' }] : c.filter((x) => x.key !== r.key)));
  const update = (key: string, patch: Partial<DecisionCriterion>, coalesce?: string) => set((c) => c.map((x) => (x.key === key ? { ...x, ...patch } : x)), coalesce);
  const equal = () =>
    set((c) => {
      const n = c.length;
      const base = Math.floor((100 / n) * 100) / 100;
      return c.map((x, i) => ({ ...x, weight: i === n - 1 ? +(100 - base * (n - 1)).toFixed(2) : base }));
    });
  const rescale = () =>
    set((c) => {
      const s = weightSum(c);
      if (s <= 0) return c;
      const w = c.map((x) => Math.round((x.weight / s) * 10000) / 100);
      const diff = +(100 - w.reduce((a, b) => a + b, 0)).toFixed(2);
      return c.map((x, i) => ({ ...x, weight: i === c.length - 1 ? +(w[i] + diff).toFixed(2) : w[i] }));
    });

  const sum = weightSum(criteria);
  const ok = weightsOk(criteria);
  const valid = criteria.filter((c) => rowByKey.has(c.key));
  const ranking = ok && valid.length === criteria.length ? decide(results, criteria) : [];
  const cols = [56, 150, 160, 100, ...criteria.map(() => 120)];

  return (
    <div className="decision">
      <p className="panel-desc">
        Escolha os indicadores que contam para a decisão, o peso de cada um (a soma tem de dar 100%) e se é melhor ter
        menos ou mais. A app dá a cada cenário uma pontuação de 0 a 100 e ordena-os.{' '}
        <button className="link-btn" onClick={() => setShowMethod((v) => !v)}>{showMethod ? 'Esconder o método' : 'Como é calculado?'}</button>
      </p>
      {showMethod && (
        <div className="decision-method panel-desc">
          <p>
            <strong>1. Nota de 0 a 1 em cada indicador.</strong> Como os indicadores têm unidades diferentes (minutos,
            entidades, %), cada um é convertido numa nota: o cenário com o melhor valor tem 1, o pior tem 0 e os outros
            ficam proporcionalmente no meio. Se todos os cenários tiverem o mesmo valor, todos têm 1.
          </p>
          <p><strong>2. Pontuação = Σ nota × peso</strong> (de 0 a 100). Um cenário com 100 é o melhor em todos os indicadores escolhidos.</p>
          <p>
            <strong>3. Robustez.</strong> Como os cenários usaram as mesmas sementes, o cálculo repete-se em cada
            replicação. “1.º lugar em” diz em que % das replicações o cenário ficou à frente: perto de 100% é uma escolha
            segura; valores repartidos querem dizer que a ordem depende do acaso e convém mais replicações.
          </p>
          <p>
            Nota: as notas são relativas aos cenários simulados. Acrescentar ou retirar um cenário pode mudar as notas
            dos outros.
          </p>
        </div>
      )}

      <section className="results-section">
        <h3>Critérios</h3>
        {sections.map((sec) => (
          <div key={sec} className="decision-group">
            <div className="decision-group-title">{sec}</div>
            {rows.filter((r) => r.section === sec).map((r) => {
              const c = chosen.get(r.key);
              return (
                <div key={r.key} className={`decision-crit ${c ? 'on' : ''}`}>
                  <label className="decision-crit-name">
                    <input type="checkbox" checked={!!c} onChange={(e) => toggle(r, e.target.checked)} />
                    <span>{label(r)}</span>
                  </label>
                  {c && (
                    <span className="decision-crit-opts">
                      <span className="decision-weight">
                        <NumberInput value={c.weight} min={0} onChange={(v) => update(c.key, { weight: v }, `dec:${c.key}`)} onClear={() => update(c.key, { weight: 0 }, `dec:${c.key}`)} />
                        <span>%</span>
                      </span>
                      <select value={c.better} onChange={(e) => update(c.key, { better: e.target.value as DecisionCriterion['better'] })} aria-label="Sentido do melhor">
                        <option value="lower">menos é melhor</option>
                        <option value="higher">mais é melhor</option>
                      </select>
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        ))}
        {criteria.some((c) => !rowByKey.has(c.key)) && (
          <p className="field-error">Há critérios sem resultados (o modelo mudou). Retire-os ou simule de novo.</p>
        )}
        <div className={`decision-sum ${ok ? 'ok' : 'bad'}`}>
          {criteria.length === 0 ? 'Escolha pelo menos um indicador.' : <>Soma dos pesos: <strong>{pct(sum, 2)}%</strong>{ok ? ' ✓' : sum < 100 ? ` (faltam ${pct(100 - sum, 2)}%)` : ` (sobram ${pct(sum - 100, 2)}%)`}</>}
          {criteria.length > 0 && (
            <span className="decision-sum-actions">
              <button className="small-btn" onClick={equal}>Pesos iguais</button>
              {!ok && sum > 0 && <button className="small-btn" onClick={rescale}>Ajustar para 100%</button>}
            </span>
          )}
        </div>
      </section>

      {ranking.length > 0 && (
        <section className="results-section">
          <h3>Ranking dos cenários</h3>
          <p className="decision-winner">
            🏆 <strong>{ranking[0].name}</strong> {ranking.filter((r) => r.rank === 1).length > 1 ? 'empatado em 1.º lugar' : 'é o cenário recomendado'}
            {' '}com {pct(ranking[0].score)} pontos
            {Number.isFinite(ranking[0].firstShare) ? `, 1.º lugar em ${pct(ranking[0].firstShare, 0)}% das replicações.` : '.'}
          </p>
          <div className="table-scroll sync">
            <table className="results-table fixed decision-table" style={tableWidth(cols)}>
              <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th className="sticky">Cenário</th>
                  <th>Pontuação (0–100)</th>
                  <th className="num">1.º lugar em</th>
                  {criteria.map((c) => (
                    <th key={c.key} className="num">{label(rowByKey.get(c.key)!)}<br /><span className="exp-col-el">{pct(c.weight, 2)}% · {c.better === 'lower' ? 'menos' : 'mais'}</span></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ranking.map((r) => (
                  <tr key={r.scenarioId} className={r.rank === 1 ? 'best' : ''}>
                    <td className="num">{r.rank}.º</td>
                    <td className="sticky">{r.name}</td>
                    <td>
                      <span className="score-cell">
                        <span className="score-track"><span className="score-bar" style={{ width: `${Math.max(0, Math.min(100, r.score))}%` }} /></span>
                        <strong>{pct(r.score)}</strong>
                      </span>
                    </td>
                    <td className="num">{pct(r.firstShare, 0)}%</td>
                    {r.parts.map((p, k) => (
                      <td key={k} className="num" title={`nota ${pct(r.notes[k] * 100, 0)}% × peso ${pct(criteria[k].weight, 2)}%`}>
                        {pct(p)}<span className="exp-hw"> (nota {pct(r.notes[k], 2)})</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="panel-desc">
            Nas colunas dos indicadores: pontos que cada indicador dá ao cenário (nota × peso). A pontuação é a soma.
          </p>
        </section>
      )}
    </div>
  );
}
