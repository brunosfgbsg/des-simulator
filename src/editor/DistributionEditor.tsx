import type { Distribution, DistributionType } from '../model/types';
import { validateDistribution } from '../model/validate';
import { ExprInput, Field, NumberInput, Select } from './fields';
import { useModel } from './modelContext';
import { tr } from '../i18n';

const LABELS: Record<DistributionType, string> = {
  constant: tr('Constante', 'Constant'),
  uniform: tr('Uniforme', 'Uniform'),
  exponential: tr('Exponencial', 'Exponential'),
  normal: 'Normal',
  lognormal: 'Lognormal',
  triangular: 'Triangular',
  erlang: 'Erlang',
  weibull: 'Weibull',
  discrete: tr('Discreta (empírica)', 'Discrete (empirical)'),
  expression: tr('Expressão', 'Expression'),
};

/** Converte para outro tipo tentando manter a média aproximada. */
function convert(d: Distribution, type: DistributionType): Distribution {
  const mean = approxMean(d);
  const stream = d.stream;
  const m = Number.isFinite(mean) && mean > 0 ? +mean.toFixed(4) : 1;
  const base = { stream };
  switch (type) {
    case 'constant': return { ...base, type, value: m };
    case 'uniform': return { ...base, type, min: +(m * 0.5).toFixed(4), max: +(m * 1.5).toFixed(4) };
    case 'exponential': return { ...base, type, mean: m };
    case 'normal': return { ...base, type, mean: m, sd: +(m * 0.1).toFixed(4) };
    case 'lognormal': return { ...base, type, mean: m, sd: +(m * 0.25).toFixed(4) };
    case 'triangular': return { ...base, type, min: +(m * 0.5).toFixed(4), mode: m, max: +(m * 1.5).toFixed(4) };
    case 'erlang': return { ...base, type, mean: m, k: 2 };
    case 'weibull': return { ...base, type, shape: 2, scale: m };
    case 'discrete': return { ...base, type, values: [{ value: m, prob: 1 }] };
    case 'expression': return { ...base, type, expr: String(m) };
  }
}

function approxMean(d: Distribution): number {
  switch (d.type) {
    case 'constant': return d.value;
    case 'uniform': return (d.min + d.max) / 2;
    case 'exponential': case 'normal': case 'lognormal': case 'erlang': return d.mean;
    case 'triangular': return (d.min + d.mode + d.max) / 3;
    case 'weibull': return d.scale;
    case 'discrete': return d.values.reduce((s, v) => s + v.value * v.prob, 0);
    case 'expression': return NaN;
  }
}

export function DistributionEditor({ value, onChange }: { value: Distribution; onChange: (d: Distribution) => void }) {
  const showStreams = useModel().settings.showStreams ?? false;
  const d = value;
  const set = (patch: Record<string, unknown>) => onChange({ ...d, ...patch } as Distribution);
  const num = (key: string, label: string, integer = false) => (
    <Field label={label} key={key}>
      <NumberInput value={(d as unknown as Record<string, number>)[key]} onChange={(v) => set({ [key]: v })} integer={integer} />
    </Field>
  );
  const errors = validateDistribution(d);

  return (
    <div className="dist-editor">
      <Field label={tr('Distribuição', 'Distribution')}>
        <Select
          value={d.type}
          onChange={(t) => onChange(convert(d, t))}
          options={(Object.keys(LABELS) as DistributionType[]).map((t) => ({ value: t, label: LABELS[t] }))}
        />
      </Field>
      <div className="dist-params">
        {d.type === 'constant' && num('value', tr('Valor', 'Value'))}
        {d.type === 'uniform' && [num('min', tr('Mínimo', 'Minimum')), num('max', tr('Máximo', 'Maximum'))]}
        {d.type === 'exponential' && num('mean', tr('Média', 'Mean'))}
        {(d.type === 'normal' || d.type === 'lognormal') && [num('mean', tr('Média', 'Mean')), num('sd', tr('Desvio padrão', 'Standard deviation'))]}
        {d.type === 'triangular' && [num('min', tr('Mínimo', 'Minimum')), num('mode', tr('Moda', 'Mode')), num('max', tr('Máximo', 'Maximum'))]}
        {d.type === 'erlang' && [num('mean', tr('Média', 'Mean')), num('k', tr('k (fases)', 'k (phases)'), true)]}
        {d.type === 'weibull' && [num('shape', tr('Forma', 'Shape')), num('scale', tr('Escala', 'Scale'))]}
      </div>
      {d.type === 'expression' && (
        <Field label={tr('Expressão', 'Expression')} hint={tr('Ex.: UNIF(2, 4) + 0.5 * NEF(Fila_Processo_1)', 'E.g.: UNIF(2, 4) + 0.5 * NQ(Queue_Process_1)')}>
          <ExprInput value={d.expr} onChange={(expr) => set({ expr })} />
        </Field>
      )}
      {d.type === 'discrete' && (
        <div className="table-editor">
          <div className="table-row head"><span>{tr('Valor', 'Value')}</span><span>Prob.</span><span /></div>
          {d.values.map((v, i) => (
            <div className="table-row" key={i}>
              <NumberInput value={v.value} onChange={(x) => set({ values: d.values.map((w, j) => (j === i ? { ...w, value: x } : w)) })} />
              <NumberInput value={v.prob} onChange={(x) => set({ values: d.values.map((w, j) => (j === i ? { ...w, prob: x } : w)) })} />
              <button className="icon-btn" title={tr('Remover', 'Remove')} onClick={() => set({ values: d.values.filter((_, j) => j !== i) })}>✕</button>
            </div>
          ))}
          <button className="small-btn" onClick={() => set({ values: [...d.values, { value: 0, prob: 0 }] })}>{tr('+ valor', '+ value')}</button>
        </div>
      )}
      {showStreams && (
        <Field label={tr('Fluxo aleatório', 'Random stream')} hint={tr('Opcional. Use 1, 2, 3… um número diferente por distribuição. Vazio = automático.', 'Optional. Use 1, 2, 3… a different number for each distribution. Empty = automatic.')}>
          <NumberInput value={d.stream} onChange={(v) => set({ stream: v })} onClear={() => set({ stream: undefined })} integer />
        </Field>
      )}
      {errors.map((e) => <div key={e} className="field-error">{e}</div>)}
    </div>
  );
}
