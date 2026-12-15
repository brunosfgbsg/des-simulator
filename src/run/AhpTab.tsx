import { locale, tr } from '../i18n';
import { useState } from 'react';
import type { Experiment, Model } from '../model/types';
import { ahp, criteriaMatrix, judgment, pairKey, priorities, SAATY_VALUES } from './ahp';
import { rowLabel, type ExperimentResults, type ScenarioRow } from './experiment';
import { tableWidth } from './syncScroll';

const CUSTOM = tr('Indicadores personalizados', 'Custom indicators');
const num = (v: number, d = 1) => (Number.isFinite(v) ? v.toLocaleString(locale(), { maximumFractionDigits: d }) : '–');

/** Escala de Saaty reduzida: 1, 5 e 9. */
const SAATY: Record<number, string> = {
  1: tr('igualmente importantes', 'equally important'),
  5: tr('fortemente mais importante', 'strongly more important'),
  9: tr('extremamente mais importante', 'extremely more important'),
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
        <p>{tr('O AHP usa os indicadores escolhidos no separador Decisão.', 'AHP uses the indicators chosen in the Decision tab.')}</p>
        <button className="primary-btn" onClick={goDecision}>{tr('Escolher indicadores', 'Choose indicators')}</button>
      </div>
    );
  }
  if (criteria.some((c) => !rowByKey.has(c.key))) {
    return <p className="field-error">{tr('Há indicadores do separador Decisão sem resultados (o modelo mudou). Retire-os ou simule de novo.', 'Some indicators of the Decision tab have no results (the model changed). Remove them or simulate again.')}</p>;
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
        {tr(
          'AHP (Analytic Hierarchy Process): compare os indicadores escolhidos no separador Decisão, dois a dois. A app calcula os pesos e a consistência dos seus julgamentos e ordena os cenários.',
          'AHP (Analytic Hierarchy Process): compare the indicators chosen in the Decision tab, two at a time. The app computes the weights and the consistency of your judgements and ranks the scenarios.',
        )}{' '}
        <button className="link-btn" onClick={() => setShowMethod((v) => !v)}>{showMethod ? tr('Esconder o método', 'Hide the method') : tr('Como é calculado?', 'How is it calculated?')}</button>
      </p>
      {showMethod && (
        <div className="decision-method panel-desc">
          {tr(<>
          <p><strong>1. Pesos dos indicadores.</strong> Cada comparação usa a escala de Saaty com três níveis: 1 = igual importância, 5 = fortemente mais importante, 9 = extremamente mais importante. Os botões da esquerda favorecem o primeiro indicador e os da direita o segundo. Os pesos são o vetor próprio principal da matriz de comparações.</p>
          <p><strong>2. Consistência.</strong> RC = IC / IA, com IC = (λmáx − n)/(n − 1) e IA o índice aleatório de Saaty. Com RC abaixo de 10% os julgamentos são aceitáveis; acima disso convém rever as comparações (por exemplo, se A &gt; B e B &gt; C, então A deve ser mais importante que C).</p>
          <p><strong>3. Cenários.</strong> Em cada indicador, os cenários são comparados a partir dos resultados simulados: o melhor contra o pior vale 9, cenários iguais valem 1, e os restantes ficam proporcionalmente no meio. Daí sai a prioridade de cada cenário nesse indicador.</p>
          <p><strong>4. Prioridade global</strong> = Σ peso do indicador × prioridade do cenário (soma 100% entre cenários). O cálculo repete-se em cada replicação para ver em que % delas cada cenário fica em 1.º lugar.</p>
          </>, <>
          <p><strong>1. Indicator weights.</strong> Each comparison uses Saaty's scale with three levels: 1 = equal importance, 5 = strongly more important, 9 = extremely more important. The buttons on the left favour the first indicator and those on the right the second. The weights are the principal eigenvector of the comparison matrix.</p>
          <p><strong>2. Consistency.</strong> CR = CI / RI, with CI = (λmax − n)/(n − 1) and RI Saaty's random index. With CR below 10% the judgements are acceptable; above that, you should review the comparisons (for example, if A &gt; B and B &gt; C, then A should be more important than C).</p>
          <p><strong>3. Scenarios.</strong> For each indicator, the scenarios are compared using the simulated results: the best against the worst is worth 9, equal scenarios are worth 1, and the rest fall proportionally in between. This gives the priority of each scenario for that indicator.</p>
          <p><strong>4. Global priority</strong> = Σ indicator weight × scenario priority (adds up to 100% across scenarios). The calculation is repeated for each replication to see in what % of them each scenario comes 1st.</p>
          </>)}
        </div>
      )}

      <section className="results-section">
        <h3>{tr('Comparações par a par', 'Pairwise comparisons')}</h3>
        {criteria.length < 2 && <p className="panel-desc">{tr('Com um só indicador não há comparações: o peso é 100%.', 'With a single indicator there are no comparisons: the weight is 100%.')}</p>}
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
              <div className="segmented ahp-scale" role="radiogroup" aria-label={tr(`${label(a)} contra ${label(b)}`, `${label(a)} versus ${label(b)}`)}>
                {SAATY_VALUES.map((x) => (
                  <button key={x} role="radio" aria-checked={Math.abs(cur - x) < 1e-9} className={Math.abs(cur - x) < 1e-9 ? 'active' : ''} onClick={() => setPair(a, b, x)}
                    title={x === 1 ? SAATY[1] : `${x > 1 ? label(a) : label(b)}: ${SAATY[Math.round(x > 1 ? x : 1 / x)]}`}>
                    {x === 1 ? '1' : Math.round(x > 1 ? x : 1 / x)}
                  </button>
                ))}
              </div>
              <div className="ahp-verdict">{who ? <><strong>{who}</strong> {tr('é', 'is')} {SAATY[v]} ({v})</> : <>{tr('Os dois são', 'Both are')} {SAATY[1]} (1)</>}</div>
            </div>
          );
        })}
      </section>

      <section className="results-section">
        <h3>{tr('Pesos dos indicadores', 'Indicator weights')}</h3>
        <div className="table-scroll">
          <table className="results-table">
            <thead><tr><th>{tr('Indicador', 'Indicator')}</th><th className="num">{tr('Peso AHP', 'AHP weight')}</th><th className="num">{tr('Peso na Decisão', 'Weight in Decision')}</th></tr></thead>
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
            {tr('Razão de consistência RC', 'Consistency ratio CR')} = {num(crit.cr * 100)}% {crit.consistent ? tr('✓ aceitável (< 10%)', '✓ acceptable (< 10%)') : tr('⚠ acima de 10%: reveja as comparações', '⚠ above 10%: review the comparisons')}
            <span className="exp-hw"> ({tr('λmáx', 'λmax')} = {num(crit.lambdaMax, 3)})</span>
          </p>
        )}
        <p><button className="small-btn" onClick={useWeights}>{tr('Usar os pesos do AHP no separador Decisão', 'Use the AHP weights in the Decision tab')}</button></p>
      </section>

      {res && (
        <section className="results-section">
          <h3>{tr('Ranking AHP dos cenários', 'AHP scenario ranking')}</h3>
          <p className="decision-winner">
            🏆 <strong>{res.ranking[0].name}</strong> {res.ranking.filter((r) => r.rank === 1).length > 1 ? tr('empatado em 1.º lugar', 'tied in 1st place') : tr('é o cenário recomendado', 'is the recommended scenario')}
            {' '}{tr('com prioridade', 'with priority')} {num(res.ranking[0].priority * 100)}%
            {Number.isFinite(res.ranking[0].firstShare) ? tr(`, 1.º lugar em ${num(res.ranking[0].firstShare, 0)}% das replicações.`, `, 1st place in ${num(res.ranking[0].firstShare, 0)}% of the replications.`) : '.'}
            {!crit.consistent && tr(' Atenção: os julgamentos não são consistentes.', ' Warning: the judgements are not consistent.')}
          </p>
          <div className="table-scroll sync">
            <table className="results-table fixed decision-table" style={tableWidth(cols)}>
              <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
              <thead>
                <tr>
                  <th className="num">#</th>
                  <th className="sticky">{tr('Cenário', 'Scenario')}</th>
                  <th>{tr('Prioridade global', 'Global priority')}</th>
                  <th className="num">{tr('1.º lugar em', '1st place in')}</th>
                  {criteria.map((c, k) => (
                    <th key={c.key} className="num">{label(c.key)}<br /><span className="exp-col-el">{tr('peso', 'weight')} {num(crit.weights[k] * 100)}% · {c.better === 'lower' ? tr('menos', 'lower') : tr('mais', 'higher')}</span></th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {res.ranking.map((r) => (
                  <tr key={r.scenarioId} className={r.rank === 1 ? 'best' : ''}>
                    <td className="num">{tr(`${r.rank}.º`, `${r.rank}`)}</td>
                    <td className="sticky">{r.name}</td>
                    <td>
                      <span className="score-cell">
                        <span className="score-track"><span className="score-bar" style={{ width: `${(r.priority / res.ranking[0].priority) * 100}%` }} /></span>
                        <strong>{num(r.priority * 100)}%</strong>
                      </span>
                    </td>
                    <td className="num">{num(r.firstShare, 0)}%</td>
                    {r.parts.map((p, k) => (
                      <td key={k} className="num" title={tr(`prioridade local ${num(r.local[k] * 100)}% × peso ${num(crit.weights[k] * 100)}%`, `local priority ${num(r.local[k] * 100)}% × weight ${num(crit.weights[k] * 100)}%`)}>
                        {num(p * 100)}%<span className="exp-hw"> (local {num(r.local[k] * 100, 0)}%)</span>
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="panel-desc">
            {tr(
              `Nas colunas dos indicadores: contribuição para a prioridade global (peso × prioridade local do cenário). As comparações dos cenários vêm dos resultados (RC máximo ${num(maxLocalCr * 100)}%).`,
              `In the indicator columns: contribution to the global priority (weight × local priority of the scenario). The scenario comparisons come from the results (max CR ${num(maxLocalCr * 100)}%).`,
            )}
          </p>
        </section>
      )}
    </div>
  );
}
