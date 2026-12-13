import { useState } from 'react';
import type { Experiment, Model } from '../model/types';
import { ahp, criteriaMatrix, judgment, pairKey, priorities, SAATY_VALUES } from './ahp';
import { rowLabel, type ExperimentResults, type ScenarioRow } from './experiment';
import { tableWidth } from './syncScroll';

const CUSTOM = 'Indicadores personalizados';
const num = (v: number, d = 1) => (Number.isFinite(v) ? v.toLocaleString('pt-PT', { maximumFractionDigits: d }) : '–');

/** Escala de Saaty reduzida: 1, 5 e 9. */
const SAATY: Record<number, string> = {
  1: 'igualmente importantes',
  5: 'fortemente mais importante',
  9: 'extremamente mais importante',
};

/**
 * Separador AHP: comparações par a par dos indicadores escolhidos no
 * separador Decisão (pesos pelo vetor próprio, com razão de consistência) e
 * prioridades dos cenários calculadas a partir dos resultados simulados.
 */
export function AhpTab({ results, model, setExp, goDecision }: {
  results: ExperimentResults;
  model: Model;
  setExp: (fn: (e: Experiment) => Experiment, key?: string) => void;
  goDecision: () => void;
}) {
  const criteria = model.experiment?.decision ?? [];
  const stored = model.experiment?.ahp;
  const [showMethod, setShowMethod] = useState(false);
  const names = new Map((model.experiment?.indicators ?? []).map((i) => [i.id, i.name]));
  const rowByKey = new Map((results.scenarios[0]?.rows ?? []).map((r) => [r.key, r]));
  const label = (key: string) => {
    const r: ScenarioRow | undefined = rowByKey.get(key);
    return !r ? key : r.section === CUSTOM ? names.get(r.item) ?? r.item : rowLabel(r);
  };

  if (criteria.length === 0) {
    return (
      <div className="results-empty">
        <p>O AHP usa os indicadores escolhidos no separador Decisão.</p>
        <button className="primary-btn" onClick={goDecision}>Escolher indicadores</button>
      </div>
    );
  }
  if (criteria.some((c) => !rowByKey.has(c.key))) {
    return <p className="field-error">Há indicadores do separador Decisão sem resultados (o modelo mudou). Retire-os ou simule de novo.</p>;
  }

  const setPair = (a: string, b: string, v: number) =>
    setExp((e) => {
      const next = { ...(e.ahp ?? {}) };
      delete next[pairKey(b, a)];
      next[pairKey(a, b)] = v;
      return { ...e, ahp: next };
    }, `ahp:${a}:${b}`);

  const pairs: [number, number][] = [];
  for (let i = 0; i < criteria.length; i++) for (let j = i + 1; j < criteria.length; j++) pairs.push([i, j]);
  const crit = priorities(criteriaMatrix(criteria, stored));
  const res = criteria.length >= 1 ? ahp(results, criteria, stored) : null;
  const useWeights = () =>
    setExp((e) => {
      const w = crit.weights.map((x) => Math.round(x * 10000) / 100);
      const diff = +(100 - w.reduce((a, b) => a + b, 0)).toFixed(2);
      return { ...e, decision: (e.decision ?? []).map((c, i) => ({ ...c, weight: i === w.length - 1 ? +(w[i] + diff).toFixed(2) : w[i] })) };
    });
  const maxLocalCr = res ? Math.max(0, ...res.local.map((l) => l.cr)) : 0;
  const cols = [56, 150, 170, 100, ...criteria.map(() => 120)];

  return (
    <div className="ahp">
      <p className="panel-desc">
        AHP (Analytic Hierarchy Process): compare os indicadores escolhidos no separador Decisão, dois a dois. A app
        calcula os pesos e a consistência dos seus julgamentos e ordena os cenários.{' '}
        <button className="link-btn" onClick={() => setShowMethod((v) => !v)}>{showMethod ? 'Esconder o método' : 'Como é calculado?'}</button>
      </p>
      {showMethod && (
        <div className="decision-method panel-desc">
          <p><strong>1. Pesos dos indicadores.</strong> Cada comparação usa a escala de Saaty com três níveis: 1 = igual importância, 5 = fortemente mais importante, 9 = extremamente mais importante. Os botões da esquerda favorecem o primeiro indicador e os da direita o segundo. Os pesos são o vetor próprio principal da matriz de comparações.</p>
          <p><strong>2. Consistência.</strong> RC = IC / IA, com IC = (λmáx − n)/(n − 1) e IA o índice aleatório de Saaty. Com RC abaixo de 10% os julgamentos são aceitáveis; acima disso convém rever as comparações (por exemplo, se A &gt; B e B &gt; C, então A deve ser mais importante que C).</p>
          <p><strong>3. Cenários.</strong> Em cada indicador, os cenários são comparados a partir dos resultados simulados: o melhor contra o pior vale 9, cenários iguais valem 1, e os restantes ficam proporcionalmente no meio. Daí sai a prioridade de cada cenário nesse indicador.</p>
          <p><strong>4. Prioridade global</strong> = Σ peso do indicador × prioridade do cenário (soma 100% entre cenários). O cálculo repete-se em cada replicação para ver em que % delas cada cenário fica em 1.º lugar.</p>
        </div>
      )}

      <section className="results-section">
        <h3>Comparações par a par</h3>
        {criteria.length < 2 && <p className="panel-desc">Com um só indicador não há comparações: o peso é 100%.</p>}
        {pairs.map(([i, j]) => {
          const a = criteria[i].key;
          const b = criteria[j].key;
          const cur = judgment(stored, a, b);
          const v = Math.round(cur >= 1 ? cur : 1 / cur);
          const who = cur > 1 ? label(a) : cur < 1 ? label(b) : null;
          const s = cur > 1 ? 1 : cur < 1 ? -1 : 0;
          return (
            <div key={pairKey(a, b)} className="ahp-pair">
              <div className="ahp-names">
                <span className={s > 0 ? 'win' : ''}>{label(a)}</span>
                <span className={s < 0 ? 'win' : ''}>{label(b)}</span>
              </div>
              <div className="segmented ahp-scale" role="radiogroup" aria-label={`${label(a)} contra ${label(b)}`}>
                {SAATY_VALUES.map((x) => (
                  <button key={x} role="radio" aria-checked={Math.abs(cur - x) < 1e-9} className={Math.abs(cur - x) < 1e-9 ? 'active' : ''} onClick={() => setPair(a, b, x)}
                    title={x === 1 ? SAATY[1] : `${x > 1 ? label(a) : label(b)}: ${SAATY[Math.round(x > 1 ? x : 1 / x)]}`}>
                    {x === 1 ? '1' : Math.round(x > 1 ? x : 1 / x)}
                  </button>
                ))}
              </div>
              <div className="ahp-verdict">{who ? <><strong>{who}</strong> é {SAATY[v]} ({v})</> : <>Os dois são {SAATY[1]} (1)</>}</div>
            </div>
          );
        })}
      </section>

      <section className="results-section">
        <h3>Pesos dos indicadores</h3>
        <div className="table-scroll">
          <table className="results-table">
            <thead><tr><th>Indicador</th><th className="num">Peso AHP</th><th className="num">Peso na Decisão</th></tr></thead>
            <tbody>
              {criteria.map((c, k) => (
                <tr key={c.key}>
                  <td>{label(c.key)}</td>
                  <td className="num"><strong>{num(crit.weights[k] * 100)}%</strong></td>
                  <td className="num">{num(c.weight, 2)}%</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {criteria.length > 2 && (
          <p className={`ahp-cr ${crit.consistent ? 'ok' : 'bad'}`}>
            Razão de consistência RC = {num(crit.cr * 100)}% {crit.consistent ? '✓ aceitável (< 10%)' : '⚠ acima de 10%: reveja as comparações'}
            <span className="exp-hw"> (λmáx = {num(crit.lambdaMax, 3)})</span>
          </p>
        )}
        <p><button className="small-btn" onClick={useWeights}>Usar os pesos do AHP no separador Decisão</button></p>
      </section>

      {res && (
        <section className="results-section">
          <h3>Ranking AHP dos cenários</h3>
          <p className="decision-winner">
            🏆 <strong>{res.ranking[0].name}</strong> {res.ranking.filter((r) => r.rank === 1).length > 1 ? 'empatado em 1.º lugar' : 'é o cenário recomendado'}
            {' '}com prioridade {num(res.ranking[0].priority * 100)}%
            {Number.isFinite(res.ranking[0].firstShare) ? `, 1.º lugar em ${num(res.ranking[0].firstShare, 0)}% das replicações.` : '.'}
            {!crit.consistent && ' Atenção: os julgamentos não são consistentes.'}
          </p>
          <div className="table-scroll sync">
            <table className="results-table fixed decision-table" style={tableWidth(cols)}>
              <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th className="sticky">Cenário</th>
                  <th>Prioridade global</th>
                  <th className="num">1.º lugar em</th>
                  {criteria.map((c, k) => (
                    <th key={c.key} className="num">{label(c.key)}<br /><span className="exp-col-el">peso {num(crit.weights[k] * 100)}% · {c.better === 'lower' ? 'menos' : 'mais'}</span></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.ranking.map((r) => (
                  <tr key={r.scenarioId} className={r.rank === 1 ? 'best' : ''}>
                    <td className="num">{r.rank}.º</td>
                    <td className="sticky">{r.name}</td>
                    <td>
                      <span className="score-cell">
                        <span className="score-track"><span className="score-bar" style={{ width: `${(r.priority / res.ranking[0].priority) * 100}%` }} /></span>
                        <strong>{num(r.priority * 100)}%</strong>
                      </span>
                    </td>
                    <td className="num">{num(r.firstShare, 0)}%</td>
                    {r.parts.map((p, k) => (
                      <td key={k} className="num" title={`prioridade local ${num(r.local[k] * 100)}% × peso ${num(crit.weights[k] * 100)}%`}>
                        {num(p * 100)}%<span className="exp-hw"> (local {num(r.local[k] * 100, 0)}%)</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="panel-desc">
            Nas colunas dos indicadores: contribuição para a prioridade global (peso × prioridade local do cenário). As
            comparações dos cenários vêm dos resultados (RC máximo {num(maxLocalCr * 100)}%).
          </p>
        </section>
      )}
    </div>
  );
}
