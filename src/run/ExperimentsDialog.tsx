import { getLang, locale, tr } from '../i18n';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { Distribution, Experiment, Indicator, Model, ParameterValue, Scenario } from '../model/types';
import { BASE_ID, emptyExperiment, listParameters, scenarioValue, type ParameterDef } from '../model/parameters';
import { validateModel } from '../model/validate';
import { describeDistribution } from '../editor/blockCatalog';
import { DistributionEditor } from '../editor/DistributionEditor';
import { ExprInput, NumberInput } from '../editor/fields';
import { ModelContext } from '../editor/modelContext';
import { modelFingerprint } from './lastResults';
import { tableWidth, useSyncedScroll } from './syncScroll';
import { DecisionTab } from './DecisionTab';
import { AhpTab } from './AhpTab';
import type { ExperimentWorkerOut } from '../engine/experimentWorker';
import {
  bestScenario,
  compareScenarios,
  defaultBetter,
  finalExpressions,
  loadExperimentResults,
  materializeIndicators,
  referenceId,
  resolveIndicators,
  rowLabel,
  rowOf,
  saveExperimentResults,
  scenarioModels,
  type ExperimentResults,
  type ResolvedIndicator,
  type ScenarioRow,
} from './experiment';

type Tab = 'params' | 'scenarios' | 'results' | 'charts' | 'compare' | 'decision' | 'ahp';
const TABS: { id: Tab; label: string; short: string }[] = [
  { id: 'params', label: tr('1 Parâmetros', '1 Parameters'), short: tr('Parâm.', 'Param.') },
  { id: 'scenarios', label: tr('2 Cenários', '2 Scenarios'), short: tr('Cenár.', 'Scen.') },
  { id: 'results', label: tr('3 Resultados', '3 Results'), short: tr('Result.', 'Results') },
  { id: 'charts', label: tr('4 Evoluções gráficas', '4 Charts'), short: tr('Gráf.', 'Charts') },
  { id: 'compare', label: tr('5 Comparação', '5 Comparison'), short: tr('Comp.', 'Comp.') },
  { id: 'decision', label: tr('6 Decisão', '6 Decision'), short: tr('Decisão', 'Decision') },
  { id: 'ahp', label: '7 AHP', short: 'AHP' },
];

export const fmtNum = (v: number | undefined, unit?: ScenarioRow['unit']) => {
  if (v === undefined || !Number.isFinite(v)) return '–';
  if (unit === 'count' && Number.isInteger(v)) return v.toLocaleString(locale());
  const abs = Math.abs(v);
  const digits = abs >= 1000 ? 1 : abs >= 100 ? 2 : abs >= 1 ? 3 : 4;
  return v.toLocaleString(locale(), { minimumFractionDigits: digits, maximumFractionDigits: digits }) + (unit === 'percent' ? ' %' : '');
};

const fmtValue = (v: ParameterValue) => (typeof v === 'object' ? describeDistribution(v as Distribution) : typeof v === 'number' ? v.toLocaleString(locale()) : v);

let idSeq = 0;
const newId = (p: string) => `${p}${Date.now().toString(36)}${(idSeq++).toString(36)}`;

/** Impressão digital do que influencia os resultados da experiência. */
function experimentFingerprint(model: Model): string {
  // A ordem e os nomes dos cenários não contam: só mudam a apresentação.
  return scenarioModels(model).map((s) => `${s.scenario.id}:${modelFingerprint(s.model)}`).sort().join(',') + '|' + JSON.stringify(finalExpressions(model));
}

/** Ordena os resultados pela ordem atual dos cenários (os apagados saem; os novos só depois de simular). */
function orderResults(results: ExperimentResults, scenarios: Scenario[]): ExperimentResults {
  const byId = new Map(results.scenarios.map((r) => [r.scenarioId, r]));
  const ordered = scenarios.flatMap((s) => {
    const r = byId.get(s.id);
    return r ? [{ ...r, name: s.name }] : [];
  });
  return { ...results, scenarios: ordered };
}

interface Props {
  model: Model;
  modelId: string;
  /** Problemas do modelo (não se pode simular enquanto houver). */
  modelIssues: number;
  update: (fn: (m: Model) => Model, coalesceKey?: string) => void;
  onClose: () => void;
}

/** Janela tr('Experiências', 'Experiments'): parâmetros, cenários, resultados, gráficos e comparação. */
export function ExperimentsDialog({ model, modelId, modelIssues, update, onClose }: Props) {
  const exp = model.experiment ?? emptyExperiment();
  const [tab, setTab] = useState<Tab>(() => (exp.parameters.length ? 'scenarios' : 'params'));
  const [stored] = useState(() => loadExperimentResults(modelId));
  const [results, setResults] = useState<ExperimentResults | null>(stored?.results ?? null);
  const [resultsFp, setResultsFp] = useState<string | null>(stored?.fingerprint ?? null);
  const [progress, setProgress] = useState<Extract<ExperimentWorkerOut, { type: 'progress' }> | null>(null);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const workerRef = useRef<Worker | null>(null);
  const modalRef = useRef<HTMLDivElement>(null);
  useSyncedScroll(modalRef);
  const params = useMemo(() => listParameters(model), [model]);
  const fingerprint = useMemo(() => experimentFingerprint(model), [model]);
  const stale = results !== null && resultsFp !== fingerprint;
  // Resultados pela ordem (e com os nomes) atuais das linhas dos cenários.
  const shown = useMemo(() => (results ? orderResults(results, exp.scenarios) : null), [results, exp.scenarios]);

  useEffect(() => () => workerRef.current?.terminate(), []);

  const setExp = (fn: (e: Experiment) => Experiment, key?: string) => update((m) => ({ ...m, experiment: fn(m.experiment ?? emptyExperiment()) }), key);

  // Problemas de cada cenário (ex.: probabilidades que somam mais de 1).
  const runs = useMemo(() => scenarioModels({ ...model, experiment: exp }), [model, exp]);
  const scenarioIssues = useMemo(
    () => runs.map((r) => ({ scenario: r.scenario, issues: r.scenario.id === BASE_ID ? [] : validateModel(r.model).map((i) => i.message) })).filter((x) => x.issues.length),
    [runs],
  );
  const canRun = modelIssues === 0 && scenarioIssues.length === 0 && exp.scenarios.length > 0;

  const run = () => {
    if (!canRun) return;
    workerRef.current?.terminate();
    const w = new Worker(new URL('../engine/experimentWorker.ts', import.meta.url), { type: 'module' });
    workerRef.current = w;
    const fp = fingerprint;
    setRunning(true);
    setError(null);
    setProgress(null);
    setTab('results');
    w.onmessage = (e: MessageEvent<ExperimentWorkerOut>) => {
      const m = e.data;
      if (m.type === 'progress') setProgress(m);
      else if (m.type === 'done') {
        setResults(m.results);
        setResultsFp(fp);
        setRunning(false);
        saveExperimentResults(modelId, fp, m.results);
        w.terminate();
      } else {
        setError(m.scenario ? tr(`Cenário "${m.scenario}": ${m.message}`, `Scenario "${m.scenario}": ${m.message}`) : m.message);
        setRunning(false);
        w.terminate();
      }
    };
    w.onerror = (e) => {
      setError(e.message || tr('erro no motor de simulação', 'simulation engine error'));
      setRunning(false);
    };
    w.postMessage({ runs: runs.map((r) => ({ scenario: r.scenario, model: r.model })), finalExpressions: finalExpressions(model), lang: getLang() });
  };

  const cancel = () => {
    workerRef.current?.terminate();
    setRunning(false);
  };

  const close = () => {
    workerRef.current?.terminate();
    onClose();
  };

  const runButton = (
    <button className="primary-btn" onClick={run} disabled={!canRun || running} title={canRun ? tr('Simular todos os cenários', 'Simulate all scenarios') : tr('Corrija os problemas primeiro', 'Fix the problems first')}>
      {tr('▶ Simular cenários', '▶ Simulate scenarios')}
    </button>
  );

  return (
    <ModelContext.Provider value={model}>
      <div className="modal-backdrop over-canvas" onClick={close}>
        <div className="modal results experiments" ref={modalRef} role="dialog" aria-label={tr('Experiências', 'Experiments')} onClick={(e) => e.stopPropagation()}>
          <div className="exp-head">
            <div className="panel-title">
              {tr('Experiências', 'Experiments')}
              <span className="results-actions">
                <button className="icon-btn close" onClick={close} title={tr('Fechar', 'Close')}>✕</button>
              </span>
            </div>
            <div className="segmented exp-tabs" role="tablist">
              {TABS.map((t) => (
                <button key={t.id} role="tab" aria-selected={tab === t.id} className={tab === t.id ? 'active' : ''} onClick={() => { setTab(t.id); modalRef.current?.scrollTo({ top: 0 }); }}>
                  <span className="long">{t.label}</span>
                  <span className="short">{t.short}</span>
                </button>
              ))}
            </div>
          </div>

          {tab === 'params' && <ParamsTab params={params} exp={exp} model={model} setExp={setExp} onNext={() => setTab('scenarios')} />}

          {tab === 'scenarios' && (
            <ScenariosTab
              params={params}
              exp={exp}
              model={model}
              setExp={setExp}
              runButton={runButton}
              modelIssues={modelIssues}
              scenarioIssues={scenarioIssues}
              goParams={() => setTab('params')}
            />
          )}

          {(tab === 'results' || tab === 'charts' || tab === 'compare' || tab === 'decision' || tab === 'ahp') && (
            <>
              {running && (
                <div className="exp-running">
                  <div className="progress">
                    <div className="progress-bar" style={{ width: `${Math.round((progress?.fraction ?? 0) * 100)}%` }} />
                    <span>{progress ? tr(`Cenário ${progress.scenario} de ${progress.scenarios} · replicação ${progress.replication} de ${progress.replications}`, `Scenario ${progress.scenario} of ${progress.scenarios} · replication ${progress.replication} of ${progress.replications}`) : tr('A preparar…', 'Preparing…')}</span>
                  </div>
                  <button className="small-btn" onClick={cancel}>{tr('Cancelar', 'Cancel')}</button>
                </div>
              )}
              {error && <p className="field-error big">{error}</p>}
              {!running && !results && (
                <div className="results-empty">
                  <p>{tr('Ainda não há resultados dos cenários.', 'There are no scenario results yet.')}</p>
                  {runButton}
                </div>
              )}
              {!running && results && stale && (
                <div className="stale-warning">
                  <strong>{tr('Atenção:', 'Warning:')}</strong> {tr('os cenários ou o modelo mudaram depois desta simulação.', 'the scenarios or the model changed after this simulation.')}
                  {runButton}
                </div>
              )}
              {shown && !running && tab === 'results' && <ResultsTab results={shown} model={model} />}
              {shown && !running && tab === 'charts' && <ChartsTab results={shown} model={model} setExp={setExp} />}
              {shown && !running && tab === 'compare' && <CompareTab results={shown} model={model} setExp={setExp} />}
              {shown && !running && tab === 'decision' && <DecisionTab results={shown} model={model} setExp={setExp} />}
              {shown && !running && tab === 'ahp' && <AhpTab results={shown} model={model} setExp={setExp} goDecision={() => setTab('decision')} />}
            </>
          )}
        </div>
      </div>
    </ModelContext.Provider>
  );
}

// ---------------------------------------------------------------------------
// 1. Parâmetros
// ---------------------------------------------------------------------------

function ParamsTab({ params, exp, model, setExp, onNext }: { params: ParameterDef[]; exp: Experiment; model: Model; setExp: (fn: (e: Experiment) => Experiment) => void; onNext: () => void }) {
  const chosen = new Set(exp.parameters);
  const groups = [...new Set(params.map((p) => p.group))];
  const toggle = (key: string, on: boolean) =>
    setExp((e) => {
      const order = params.map((p) => p.key);
      const next = on ? [...e.parameters, key] : e.parameters.filter((k) => k !== key);
      return { ...e, parameters: next.sort((a, b) => order.indexOf(a) - order.indexOf(b)) };
    });
  return (
    <div className="exp-params">
      <p className="panel-desc">{tr('Escolha os parâmetros que quer fazer variar. No separador Cenários cada um passa a ser uma coluna.', 'Choose the parameters you want to vary. In the Scenarios tab each one becomes a column.')}</p>
      {params.length === 0 && <p className="panel-desc">{tr('O modelo não tem parâmetros que se possam variar.', 'The model has no parameters that can be varied.')}</p>}
      {groups.map((g) => (
        <section key={g} className="results-section">
          <h3>{g}</h3>
          {params.filter((p) => p.group === g).map((p) => (
            <label key={p.key} className="exp-param">
              <input type="checkbox" checked={chosen.has(p.key)} onChange={(e) => toggle(p.key, e.target.checked)} />
              <span className="exp-param-name"><strong>{p.element}</strong> · {p.label}</span>
              <span className="exp-param-value">{fmtValue(p.get(model))}</span>
            </label>
          ))}
        </section>
      ))}
      {exp.parameters.length > 0 && (
        <p><button className="primary-btn" onClick={onNext}>{tr('Definir cenários →', 'Define scenarios →')}</button></p>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 2. Cenários
// ---------------------------------------------------------------------------

function ScenariosTab({ params, exp, model, setExp, runButton, modelIssues, scenarioIssues, goParams }: {
  params: ParameterDef[];
  exp: Experiment;
  model: Model;
  setExp: (fn: (e: Experiment) => Experiment, key?: string) => void;
  runButton: React.ReactNode;
  modelIssues: number;
  scenarioIssues: { scenario: Scenario; issues: string[] }[];
  goParams: () => void;
}) {
  const cols = exp.parameters.map((k) => params.find((p) => p.key === k)).filter((p): p is ParameterDef => !!p);
  const [editing, setEditing] = useState<{ scenarioId: string; key: string } | null>(null);

  const setScenario = (id: string, fn: (s: Scenario) => Scenario, key?: string) => setExp((e) => ({ ...e, scenarios: e.scenarios.map((s) => (s.id === id ? fn(s) : s)) }), key);
  const setValue = (id: string, key: string, v: ParameterValue) => setScenario(id, (s) => ({ ...s, values: { ...s.values, [key]: v } }), `exp:${id}:${key}`);

  const add = (from?: Scenario) =>
    setExp((e) => {
      const src = from ?? e.scenarios[e.scenarios.length - 1];
      const values: Record<string, ParameterValue> = {};
      for (const p of cols) values[p.key] = structuredClone(src ? scenarioValue(model, src, p) : p.get(model));
      const n = e.scenarios.length;
      let name = tr(`Cenário ${n}`, `Scenario ${n}`);
      for (let i = n; e.scenarios.some((s) => s.name === name); i++) name = tr(`Cenário ${i + 1}`, `Scenario ${i + 1}`);
      return { ...e, scenarios: [...e.scenarios, { id: newId('s'), name, values }] };
    });
  const remove = (id: string) => setExp((e) => ({ ...e, scenarios: e.scenarios.filter((s) => s.id !== id), ...(e.referenceId === id ? { referenceId: undefined } : {}) }));
  const move = (id: string, d: -1 | 1) =>
    setExp((e) => {
      const i = e.scenarios.findIndex((s) => s.id === id);
      const j = i + d;
      if (i < 0 || j < 0 || j >= e.scenarios.length) return e;
      const sc = [...e.scenarios];
      [sc[i], sc[j]] = [sc[j], sc[i]];
      return { ...e, scenarios: sc };
    });

  const editingDef = editing && cols.find((p) => p.key === editing.key);
  const editingScenario = editing && exp.scenarios.find((s) => s.id === editing.scenarioId);

  return (
    <div className="exp-scenarios">
      {cols.length === 0 ? (
        <p className="panel-desc">
          {tr('Ainda não escolheu parâmetros.', 'You have not chosen any parameters yet.')} <button className="small-btn" onClick={goParams}>{tr('Escolher parâmetros', 'Choose parameters')}</button>
        </p>
      ) : (
        <p className="panel-desc">
          {tr(
            `Cada linha é um cenário. A Base usa sempre os valores do modelo. Todos os cenários correm com as mesmas sementes (${model.settings.replications} replicações), para que as diferenças se devam só aos parâmetros.`,
            `Each row is a scenario. Base always uses the model values. All scenarios run with the same seeds (${model.settings.replications} replications), so that the differences are due only to the parameters.`,
          )}
        </p>
      )}
      <div className="table-scroll">
        <table className="results-table exp-table">
          <thead>
            <tr>
              <th className="sticky">{tr('Cenário', 'Scenario')}</th>
              {cols.map((p) => (
                <th key={p.key}><span className="exp-col-el">{p.element}</span><br />{p.label}</th>
              ))}
              <th />
            </tr>
          </thead>
          <tbody>
            {exp.scenarios.map((s, idx) => {
              const base = s.id === BASE_ID;
              return (
                <tr key={s.id} className={base ? 'base' : ''}>
                  <td className="sticky">
                    {base ? <strong>{s.name}</strong> : (
                      <input type="text" className="exp-name" value={s.name} onChange={(e) => setScenario(s.id, (x) => ({ ...x, name: e.target.value }), `exp:${s.id}:name`)} />
                    )}
                  </td>
                  {cols.map((p) => {
                    const v = scenarioValue(model, s, p);
                    if (base) return <td key={p.key} className="exp-cell base-cell">{fmtValue(v)}</td>;
                    return (
                      <td key={p.key} className="exp-cell">
                        {p.kind === 'distribution' ? (
                          <button className="dist-cell" onClick={() => setEditing({ scenarioId: s.id, key: p.key })}>{fmtValue(v)}</button>
                        ) : p.kind === 'expression' ? (
                          <ExprInput value={String(v)} onChange={(x) => setValue(s.id, p.key, x)} />
                        ) : (
                          <NumberInput value={Number(v)} integer={p.kind === 'int'} onChange={(x) => setValue(s.id, p.key, x)} />
                        )}
                      </td>
                    );
                  })}
                  <td className="exp-row-actions">
                    <button className="small-btn" title={tr('Duplicar', 'Duplicate')} onClick={() => add(s)}>⧉</button>
                    <button className="small-btn" title={tr('Subir', 'Move up')} disabled={idx === 0} onClick={() => move(s.id, -1)}>↑</button>
                    <button className="small-btn" title={tr('Descer', 'Move down')} disabled={idx === exp.scenarios.length - 1} onClick={() => move(s.id, 1)}>↓</button>
                    {!base && <button className="small-btn danger" title={tr('Apagar', 'Delete')} onClick={() => remove(s.id)}>✕</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="exp-actions">
        <button className="small-btn" onClick={() => add()}>{tr('+ Cenário', '+ Scenario')}</button>
        {runButton}
      </div>
      {modelIssues > 0 && <p className="field-error">{tr(`O modelo tem ${modelIssues} problema(s). Corrija-os antes de simular.`, `The model has ${modelIssues} problem(s). Fix them before simulating.`)}</p>}
      {scenarioIssues.map(({ scenario, issues }) => (
        <p key={scenario.id} className="field-error">{scenario.name}: {issues.join('; ')}</p>
      ))}

      {editing && editingDef && editingScenario && (
        <div className="modal-backdrop" onClick={() => setEditing(null)}>
          <div className="modal" role="dialog" aria-label={tr('Distribuição', 'Distribution')} onClick={(e) => e.stopPropagation()}>
            <div className="panel-title">
              {editingScenario.name}: {editingDef.element} · {editingDef.label}
              <button className="icon-btn close" onClick={() => setEditing(null)}>✕</button>
            </div>
            <DistributionEditor
              value={scenarioValue(model, editingScenario, editingDef) as Distribution}
              onChange={(d) => setValue(editingScenario.id, editingDef.key, d)}
            />
            <p><button className="primary-btn" onClick={() => setEditing(null)}>{tr('Concluído', 'Done')}</button></p>
          </div>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 3. Resultados
// ---------------------------------------------------------------------------

function ResultsTab({ results, model }: { results: ExperimentResults; model: Model }) {
  const sc = results.scenarios;
  const ci = tr(`IC ${Math.round(results.confidenceLevel * 100)}%`, `CI ${Math.round(results.confidenceLevel * 100)}%`);
  const names = new Map((model.experiment?.indicators ?? []).map((i) => [i.id, i.name]));
  const first = sc[0]?.rows ?? [];
  const sections = [...new Set(first.map((r) => r.section))];
  const cols = [190, ...sc.map(() => 150)];
  return (
    <div>
      <p className="panel-desc">
        {tr(
          `${sc.length} cenário(s), ${results.replications} replicações cada, em ${(results.elapsedMs / 1000).toFixed(1)} s. Média entre replicações ± semi-amplitude do ${ci}. Tempos em ${results.timeUnit}.`,
          `${sc.length} scenario(s), ${results.replications} replications each, in ${(results.elapsedMs / 1000).toFixed(1)} s. Mean across replications ± half-width of the ${ci}. Times in ${results.timeUnit}.`,
        )}
      </p>
      {sections.map((sec) => {
        const rows = first.filter((r) => r.section === sec);
        return (
          <section key={sec} className="results-section">
            <h3>{sec}</h3>
            <div className="table-scroll sync">
              <table className="results-table fixed" style={tableWidth(cols)}>
                <colgroup>{cols.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
                <thead>
                  <tr>
                    <th className="sticky">{tr('Indicador', 'Indicator')}</th>
                    {sc.map((s) => <th key={s.scenarioId} className="num">{s.name}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={r.key}>
                      <td className="sticky">
                        {(i === 0 || rows[i - 1].item !== r.item) && <span className="exp-item">{r.section === tr('Indicadores personalizados', 'Custom indicators') ? names.get(r.item) ?? r.item : r.item}</span>}
                        <span className="exp-metric">{r.metric}</span>
                      </td>
                      {sc.map((s) => {
                        const x = rowOf(s, r.key);
                        return (
                          <td key={s.scenarioId} className="num">
                            <strong>{fmtNum(x?.summary.mean, r.unit)}</strong>
                            {x && Number.isFinite(x.summary.halfWidth) && <span className="exp-hw"> ± {fmtNum(x.summary.halfWidth, r.unit === 'percent' ? 'number' : r.unit)}</span>}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        );
      })}
    </div>
  );
}

// ---------------------------------------------------------------------------
// 4. Evoluções gráficas
// ---------------------------------------------------------------------------

function indicatorRow(results: ExperimentResults, ind: ResolvedIndicator) {
  return results.scenarios.map((s) => rowOf(s, ind.key));
}

/** Barras horizontais (uma por cenário) com o intervalo de confiança. */
function ScenarioBars({ results, ind, refId }: { results: ExperimentResults; ind: ResolvedIndicator; refId: string }) {
  const rows = indicatorRow(results, ind);
  const unit = rows.find(Boolean)?.unit;
  const [sel, setSel] = useState<number | null>(null);
  const lo = rows.map((r) => (r ? r.summary.mean - (Number.isFinite(r.summary.halfWidth) ? r.summary.halfWidth : 0) : 0));
  const hi = rows.map((r) => (r ? r.summary.mean + (Number.isFinite(r.summary.halfWidth) ? r.summary.halfWidth : 0) : 0));
  const min = Math.min(0, ...lo.filter(Number.isFinite));
  const max = Math.max(0, ...hi.filter(Number.isFinite));
  const span = max - min || 1;
  const pct = (v: number) => `${(((v - min) / span) * 100).toFixed(2)}%`;
  if (rows.every((r) => !r)) return <p className="panel-desc">{tr('Sem dados para este indicador (simule de novo).', 'No data for this indicator (simulate again).')}</p>;
  const hwUnit = unit === 'percent' ? 'number' : unit;
  const cols = { gridTemplateColumns: `repeat(${results.scenarios.length}, minmax(56px, 1fr))` };
  return (
    <div className="vbars-scroll">
      <div className="vbars" role="img" aria-label={tr(`${ind.name} por cenário`, `${ind.name} by scenario`)} style={{ minWidth: results.scenarios.length * 60 }}>
        <div className="vbars-plot" style={cols}>
          <span className="vbar-zero" style={{ bottom: pct(0) }} />
          {results.scenarios.map((s, i) => {
            const r = rows[i];
            const m = r?.summary.mean ?? NaN;
            const hw = r?.summary.halfWidth ?? NaN;
            const ok = Number.isFinite(m);
            const lo = ok ? Math.min(m, 0) : 0;
            const hi = ok ? Math.max(m, 0) : 0;
            const top = ok ? Math.max(m, Number.isFinite(hw) ? m + hw : m, 0) : 0;
            return (
              <div key={s.scenarioId} className={`vbar-col ${sel === i ? 'sel' : ''}`} onClick={() => setSel(sel === i ? null : i)}
                title={`${s.name}: ${fmtNum(m, unit)}${Number.isFinite(hw) ? ` ± ${fmtNum(hw, hwUnit)}` : ''}`}>
                {ok && <span className={`vbar ${s.scenarioId === refId ? 'ref' : ''}`} style={{ bottom: pct(lo), height: `calc(${pct(hi)} - ${pct(lo)})` }} />}
                {ok && Number.isFinite(hw) && hw > 0 && <span className="vwhisker" style={{ bottom: pct(m - hw), height: `calc(${pct(m + hw)} - ${pct(m - hw)})` }} />}
                <span className="vbar-value" style={{ bottom: `calc(${pct(top)} + 3px)` }}>
                  {fmtNum(m, unit)}
                  {sel === i && Number.isFinite(hw) && <><br />± {fmtNum(hw, hwUnit)}</>}
                </span>
              </div>
            );
          })}
        </div>
        <div className="vbars-names" style={cols}>
          {results.scenarios.map((s) => <span key={s.scenarioId}>{s.name}{s.scenarioId === refId ? ' (ref.)' : ''}</span>)}
        </div>
      </div>
    </div>
  );
}

function ChartsTab({ results, model, setExp }: { results: ExperimentResults; model: Model; setExp: (fn: (e: Experiment) => Experiment) => void }) {
  const inds = resolveIndicators(model, results);
  const refId = referenceId(model);
  const [adding, setAdding] = useState(false);
  const edit = (fn: (list: Indicator[]) => Indicator[]) => setExp((e) => ({ ...e, indicators: fn(e.indicators ?? materializeIndicators(model, results)) }));
  return (
    <div>
      <p className="panel-desc">
        {tr(
          `Média de cada cenário com o IC ${Math.round(results.confidenceLevel * 100)}% (linha preta). Toque numa barra para ver o intervalo. Use “+ Indicador” para juntar qualquer valor do relatório ou um indicador calculado por expressão.`,
          `Mean of each scenario with the ${Math.round(results.confidenceLevel * 100)}% CI (black line). Tap a bar to see the interval. Use “+ Indicator” to add any report value or an indicator computed by expression.`,
        )}
      </p>
      <div className="exp-actions">
        <button className="primary-btn" onClick={() => setAdding(true)}>{tr('+ Indicador', '+ Indicator')}</button>
        {model.experiment?.indicators && (
          <button className="small-btn" onClick={() => setExp((e) => ({ ...e, indicators: undefined }))}>{tr('Repor indicadores principais', 'Reset main indicators')}</button>
        )}
      </div>
      {inds.length === 0 && <p className="panel-desc">{tr('Não há indicadores. Junte um com “+ Indicador”.', 'There are no indicators. Add one with “+ Indicator”.')}</p>}
      <div className="exp-charts">
        {inds.map((ind) => (
          <div key={ind.id} className="exp-chart">
            <div className="exp-chart-title">
              <span>{ind.name}</span>
              <button className="icon-btn" title={tr('Tirar este indicador', 'Remove this indicator')} onClick={() => edit((l) => l.filter((x) => x.id !== ind.id))}>✕</button>
            </div>
            <ScenarioBars results={results} ind={ind} refId={refId} />
          </div>
        ))}
      </div>
      {adding && <IndicatorPicker results={results} onClose={() => setAdding(false)} onAdd={(i) => { edit((l) => [...l, i]); setAdding(false); }} />}
    </div>
  );
}

function IndicatorPicker({ results, onAdd, onClose }: { results: ExperimentResults; onAdd: (i: Indicator) => void; onClose: () => void }) {
  const [mode, setMode] = useState<'report' | 'expression'>('report');
  const rows = (results.scenarios[0]?.rows ?? []).filter((r) => r.section !== tr('Indicadores personalizados', 'Custom indicators'));
  const [rowKey, setRowKey] = useState(rows[0]?.key ?? '');
  const [name, setName] = useState('');
  const [expression, setExpression] = useState('');
  const [better, setBetter] = useState<Indicator['better'] | null>(null);
  const row = rows.find((r) => r.key === rowKey);
  const b = better ?? (mode === 'report' && row ? defaultBetter(row.key) : 'lower');
  const sections = [...new Set(rows.map((r) => r.section))];
  const ok = mode === 'report' ? !!row : name.trim() !== '' && expression.trim() !== '';
  const add = () => {
    if (!ok) return;
    if (mode === 'report') onAdd({ id: newId('i'), name: rowLabel(row!), kind: 'report', rowKey: row!.key, better: b });
    else onAdd({ id: newId('i'), name: name.trim(), kind: 'expression', expression: expression.trim(), better: b });
  };
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-label={tr('Novo indicador', 'New indicator')} onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          {tr('Novo indicador', 'New indicator')}
          <button className="icon-btn close" onClick={onClose}>✕</button>
        </div>
        <div className="segmented">
          <button className={mode === 'report' ? 'active' : ''} onClick={() => setMode('report')}>{tr('Do relatório', 'From the report')}</button>
          <button className={mode === 'expression' ? 'active' : ''} onClick={() => setMode('expression')}>{tr('Expressão', 'Expression')}</button>
        </div>
        {mode === 'report' ? (
          <label className="field">
            <span className="field-label">{tr('Valor do relatório', 'Report value')}</span>
            <select value={rowKey} onChange={(e) => { setRowKey(e.target.value); setBetter(null); }}>
              {sections.map((s) => (
                <optgroup key={s} label={s}>
                  {rows.filter((r) => r.section === s).map((r) => <option key={r.key} value={r.key}>{rowLabel(r)}</option>)}
                </optgroup>
              ))}
            </select>
          </label>
        ) : (
          <>
            <label className="field">
              <span className="field-label">{tr('Nome', 'Name')}</span>
              <input type="text" value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <div className="field">
              <span className="field-label">{tr('Expressão (calculada no fim de cada replicação)', 'Expression (computed at the end of each replication)')}</span>
              <ExprInput value={expression} onChange={setExpression} />
            </div>
            <p className="panel-desc">
              {tr(
                'Pode usar variáveis e as funções de estatística, por exemplo TMF(fila) tempo médio na fila, NMF(fila) número médio na fila, TUR(recurso) taxa de utilização, NMO(recurso) número médio ocupado. Contam a partir do fim do warm-up.',
                'You can use variables and the statistics functions, for example AWQ(queue) average wait in queue, ANQ(queue) average number in queue, RUT(resource) utilization, ANR(resource) average number busy. They count from the end of the warm-up.',
              )}
            </p>
          </>
        )}
        <label className="field">
          <span className="field-label">{tr('Na comparação de cenários', 'In the scenario comparison')}</span>
          <select value={b} onChange={(e) => setBetter(e.target.value as Indicator['better'])}>
            <option value="lower">{tr('Menos é melhor', 'Lower is better')}</option>
            <option value="higher">{tr('Mais é melhor', 'Higher is better')}</option>
            <option value="none">{tr('Só indicar se é diferente', 'Only show if different')}</option>
          </select>
        </label>
        <p>
          <button className="primary-btn" disabled={!ok} onClick={add}>{tr('Juntar indicador', 'Add indicator')}</button>
        </p>
        {mode === 'expression' && <p className="panel-desc">{tr('Os indicadores por expressão aparecem depois de simular os cenários de novo.', 'Expression indicators appear after simulating the scenarios again.')}</p>}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 5. Comparação
// ---------------------------------------------------------------------------

const COMPARE_COLS = [130, 150, 100, 100, 80, 190];

function CompareTab({ results, model, setExp }: { results: ExperimentResults; model: Model; setExp: (fn: (e: Experiment) => Experiment) => void }) {
  const inds = resolveIndicators(model, results);
  const refId = referenceId(model);
  const ref = results.scenarios.find((s) => s.scenarioId === refId) ?? results.scenarios[0];
  const n = results.scenarios.length;
  const conf = results.confidenceLevel;
  const perConf = 1 - (1 - conf) / Math.max(1, n - 1);
  const nameOf = (id: string) => results.scenarios.find((s) => s.scenarioId === id)?.name ?? id;
  const setBetter = (ind: ResolvedIndicator, better: Indicator['better']) =>
    setExp((e) => ({ ...e, indicators: (e.indicators ?? materializeIndicators(model, results)).map((x) => (x.id === ind.id ? { ...x, better } : x)) }));

  if (n < 2) return <p className="panel-desc">{tr('Precisa de pelo menos dois cenários para comparar.', 'You need at least two scenarios to compare.')}</p>;

  const analysed = inds.map((ind) => {
    const series = results.scenarios.map((s) => ({ scenarioId: s.scenarioId, values: rowOf(s, ind.key)?.perReplication ?? [] }));
    const refRow = rowOf(ref, ind.key);
    const vsRef = refRow ? compareScenarios(refRow.perReplication, series.filter((x) => x.scenarioId !== ref.scenarioId), conf, ind.better) : [];
    return { ind, refRow, vsRef, best: bestScenario(series, conf, ind.better) };
  });
  const summary = (b: NonNullable<(typeof analysed)[number]['best']>) =>
    b.tied.length === 0 ? <><strong>{nameOf(b.bestId)}</strong> {tr('é o melhor cenário', 'is the best scenario')}</> : <><strong>{nameOf(b.bestId)}</strong> {tr('tem a melhor média, mas não se distingue de', 'has the best mean, but is not distinguishable from')} {b.tied.map(nameOf).join(', ')}</>;

  return (
    <div>
      <section className="results-section best-summary">
        <h3>{tr('Melhor cenário por indicador', 'Best scenario per indicator')}</h3>
        <ul>
          {analysed.map(({ ind, best }) => (
            <li key={ind.id}>
              <span className="best-ind">{ind.name}:</span>{' '}
              {best ? <span className={best.tied.length ? 'best-tie' : 'best-win'}>{best.tied.length ? '≈' : '★'} {summary(best)}</span> : <span className="verdict neutral">{tr('sem sentido de melhor', 'no better direction')}</span>}
            </li>
          ))}
        </ul>
      </section>
      <p className="panel-desc">
        {tr(
          `Todos os cenários usaram as mesmas sementes em cada replicação (números aleatórios comuns). O melhor cenário é o de melhor média; depois compara-se com cada um dos outros, replicação a replicação (t de Student emparelhado${n > 2 ? `, ${fmtPct(perConf)} de confiança em cada comparação pela correção de Bonferroni, ${fmtPct(conf)} no conjunto` : `, ${fmtPct(conf)} de confiança`}). Se a diferença não é significativa, os cenários ficam empatados. As colunas de diferença comparam com o cenário escolhido abaixo.`,
          `All scenarios used the same seeds in each replication (common random numbers). The best scenario is the one with the best mean; it is then compared with each of the others, replication by replication (paired Student's t${n > 2 ? `, ${fmtPct(perConf)} confidence in each comparison by the Bonferroni correction, ${fmtPct(conf)} overall` : `, ${fmtPct(conf)} confidence`}). If the difference is not significant, the scenarios are tied. The difference columns compare with the scenario chosen below.`,
        )}
      </p>
      <label className="field compare-ref">
        <span className="field-label">{tr('Diferenças em relação a', 'Differences relative to')}</span>
        <select value={ref.scenarioId} onChange={(e) => setExp((x) => ({ ...x, referenceId: e.target.value }))}>
          {results.scenarios.map((s) => <option key={s.scenarioId} value={s.scenarioId}>{s.name}</option>)}
        </select>
      </label>
      {analysed.map(({ ind, refRow, vsRef, best }) => {
        const unit = refRow?.unit;
        const du = unit === 'percent' ? 'number' : unit;
        const verdict = (id: string) => {
          if (best) {
            if (id === best.bestId) return <span className="verdict good">★ {best.tied.length ? tr('Melhor média', 'Best mean') : tr('Melhor', 'Best')}</span>;
            const c = best.vsBest.find((x) => x.scenarioId === id);
            if (!c || c.verdict === 'na') return <span className="verdict neutral">–</span>;
            return c.verdict === 'equal' ? <span className="verdict neutral">{tr('≈ Empatado', '≈ Tied')}</span> : <span className="verdict bad">{tr('▼ Pior', '▼ Worse')}</span>;
          }
          if (id === ref.scenarioId) return <span className="verdict neutral">ref.</span>;
          const c = vsRef.find((x) => x.scenarioId === id);
          return c?.verdict === 'different' ? <span className="verdict diff">{tr('≠ Diferente', '≠ Different')}</span> : <span className="verdict neutral">{tr('= Sem diferença', '= No difference')}</span>;
        };
        return (
          <section key={ind.id} className="results-section">
            <h3 className="compare-title">
              <span>{ind.name}</span>
              <select value={ind.better} onChange={(e) => setBetter(ind, e.target.value as Indicator['better'])} aria-label={tr('Sentido do melhor', 'Better direction')}>
                <option value="lower">{tr('menos é melhor', 'lower is better')}</option>
                <option value="higher">{tr('mais é melhor', 'higher is better')}</option>
                <option value="none">{tr('sem sentido de melhor', 'no better direction')}</option>
              </select>
            </h3>
            {!refRow ? (
              <p className="panel-desc">{tr('Sem dados (simule de novo).', 'No data (simulate again).')}</p>
            ) : (
              <div className="table-scroll sync">
                <table className="results-table compare-table fixed" style={tableWidth(COMPARE_COLS)}>
                  <colgroup>{COMPARE_COLS.map((w, i) => <col key={i} style={{ width: w }} />)}</colgroup>
                  <thead>
                    <tr>
                      <th className="sticky">{tr('Cenário', 'Scenario')}</th>
                      <th>{tr('Classificação', 'Ranking')}</th>
                      <th className="num">{tr('Média', 'Mean')}</th>
                      <th className="num">{tr('Dif. vs', 'Diff. vs')} {ref.name}</th>
                      <th className="num">%</th>
                      <th className="num">{tr('IC da diferença', 'CI of the difference')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {results.scenarios.map((s) => {
                      const c = vsRef.find((x) => x.scenarioId === s.scenarioId);
                      const isRef = s === ref;
                      return (
                        <tr key={s.scenarioId} className={best?.bestId === s.scenarioId ? 'best' : isRef ? 'base' : ''}>
                          <td className="sticky">{s.name}{isRef ? ' (ref.)' : ''}</td>
                          <td>{verdict(s.scenarioId)}</td>
                          <td className="num">{fmtNum(rowOf(s, ind.key)?.summary.mean, unit)}</td>
                          <td className="num">{isRef || !c ? '' : fmtSigned(c.mean, du)}</td>
                          <td className="num">{isRef || !c ? '' : Number.isFinite(c.percent) ? `${c.percent > 0 ? '+' : ''}${c.percent.toLocaleString(locale(), { maximumFractionDigits: 1 })} %` : '–'}</td>
                          <td className="num">{isRef || !c ? '' : Number.isFinite(c.halfWidth) ? `[${fmtNum(c.mean - c.halfWidth, du)}; ${fmtNum(c.mean + c.halfWidth, du)}]${c.significant ? ' *' : ''}` : '–'}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        );
      })}
      <p className="panel-desc">{tr(`* diferença significativa em relação a ${ref.name}.`, `* significant difference relative to ${ref.name}.`)}</p>
    </div>
  );
}

const fmtPct = (p: number) => `${(p * 100).toLocaleString(locale(), { maximumFractionDigits: 2 })}%`;
const fmtSigned = (v: number, unit?: ScenarioRow['unit']) => (Number.isFinite(v) && v > 0 ? '+' : '') + fmtNum(v, unit);
