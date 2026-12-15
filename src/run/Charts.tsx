import { locale, tr } from '../i18n';
import { useMemo, useState, type PointerEvent } from 'react';
import type { SimulationReport } from '../engine/runner';

/** Séries ao longo do tempo devolvidas pelo motor (médias no tempo por intervalo). */
export type TimeSeriesSet = NonNullable<SimulationReport['series']>;

/** Média móvel de Welch com janela w (Law & Kelton). */
export function welchMovingAverage(y: number[], w: number): number[] {
  const m = y.length;
  const out: number[] = [];
  for (let i = 0; i < m - w; i++) {
    const half = Math.min(i, w);
    let s = 0;
    for (let k = i - half; k <= i + half; k++) s += y[k];
    out.push(s / (2 * half + 1));
  }
  return out;
}

const KIND_LABEL = { queue: tr('Fila (nº em fila)', 'Queue (number in queue)'), resource: tr('Recurso (nº ocupado)', 'Resource (number busy)'), system: tr('Sistema', 'System') } as const;
const W = 640;
const H = 260;
const PAD = { l: 44, r: 12, t: 12, b: 28 };

function niceTicks(min: number, max: number, n = 5): number[] {
  if (!(max > min)) return [min];
  const raw = (max - min) / n;
  const p = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((k) => k * p).find((s) => s >= raw) ?? raw;
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
  return out;
}

const fmt = (v: number) => v.toLocaleString(locale(), { maximumFractionDigits: Math.abs(v) >= 100 ? 0 : Math.abs(v) >= 10 ? 1 : 2 });

/**
 * Gráficos ao longo do tempo: média entre replicações (e cada replicação, se
 * pedido) e a média móvel de Welch, com o warm-up atual marcado. Serve para
 * escolher o período de aquecimento: o warm-up deve ficar onde a curva de
 * Welch estabiliza.
 */
export function Charts({ series, warmUp, runLength, timeUnit }: { series?: TimeSeriesSet; warmUp: number; runLength: number; timeUnit: string }) {
  const [sel, setSel] = useState(0);
  const [showReps, setShowReps] = useState(false);
  const [welch, setWelch] = useState(true);
  const [w, setW] = useState(10);
  const [hover, setHover] = useState<number | null>(null);

  const item = series?.items[sel];
  const data = useMemo(() => {
    if (!series || !item) return null;
    const m = series.times.length;
    const reps = item.perReplication;
    const mean = Array.from({ length: m }, (_, k) => reps.reduce((s, r) => s + (r[k] ?? 0), 0) / Math.max(1, reps.length));
    return { mean, reps, wa: welchMovingAverage(mean, Math.min(w, Math.floor((m - 1) / 2))) };
  }, [series, item, w]);

  if (!series || series.items.length === 0 || !item || !data) {
    return <p className="panel-desc">{tr('Esta simulação não tem dados ao longo do tempo. Simule de novo com a versão atual da app para ver os gráficos.', 'This simulation has no data over time. Run it again with the current version of the app to see the charts.')}</p>;
  }

  const t = series.times;
  const all = showReps ? data.reps.flat() : data.mean;
  const yMax = Math.max(1e-9, ...all, ...(welch ? data.wa : [])) * 1.05;
  const x = (v: number) => PAD.l + (v / runLength) * (W - PAD.l - PAD.r);
  const y = (v: number) => H - PAD.b - (v / yMax) * (H - PAD.t - PAD.b);
  const line = (vals: number[]) => vals.map((v, k) => `${k ? 'L' : 'M'}${x(t[k]).toFixed(1)},${y(v).toFixed(1)}`).join('');

  const onMove = (e: PointerEvent<SVGSVGElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const tx = ((e.clientX - r.left) / r.width) * W;
    const tv = ((tx - PAD.l) / (W - PAD.l - PAD.r)) * runLength;
    let k = 0;
    for (let i = 1; i < t.length; i++) if (Math.abs(t[i] - tv) < Math.abs(t[k] - tv)) k = i;
    setHover(k);
  };

  return (
    <div className="charts">
      <div className="charts-controls">
        <select value={sel} onChange={(e) => { setSel(Number(e.target.value)); setHover(null); }}>
          {series.items.map((it, i) => <option key={`${it.kind}:${it.id}`} value={i}>{KIND_LABEL[it.kind]}: {it.label}</option>)}
        </select>
        <label className="inline-check"><input type="checkbox" checked={welch} onChange={(e) => setWelch(e.target.checked)} /> {tr('Média móvel de Welch', 'Welch moving average')}</label>
        {welch && (
          <label className="inline-check charts-w">
            {tr('janela', 'window')} w = {w}
            <input type="range" min={1} max={Math.max(1, Math.floor(t.length / 4))} value={w} onChange={(e) => setW(Number(e.target.value))} />
          </label>
        )}
        <label className="inline-check"><input type="checkbox" checked={showReps} onChange={(e) => setShowReps(e.target.checked)} /> {tr('Cada replicação', 'Each replication')}</label>
      </div>
      <svg className="chart" viewBox={`0 0 ${W} ${H}`} onPointerMove={onMove} onPointerLeave={() => setHover(null)} role="img" aria-label={tr(`${item.label} ao longo do tempo`, `${item.label} over time`)}>
        {niceTicks(0, yMax).map((v) => (
          <g key={`y${v}`}>
            <line className="grid" x1={PAD.l} x2={W - PAD.r} y1={y(v)} y2={y(v)} />
            <text className="tick" x={PAD.l - 4} y={y(v) + 3} textAnchor="end">{fmt(v)}</text>
          </g>
        ))}
        {niceTicks(0, runLength, 6).map((v) => (
          <text key={`x${v}`} className="tick" x={x(v)} y={H - PAD.b + 14} textAnchor={x(v) > W - PAD.r - 20 ? 'end' : 'middle'}>{fmt(v)}</text>
        ))}
        <text className="tick" x={W - PAD.r} y={H - 2} textAnchor="end">{tr('tempo', 'time')} ({timeUnit})</text>
        {warmUp > 0 && (
          <g>
            <rect className="warmup-area" x={PAD.l} y={PAD.t} width={x(warmUp) - PAD.l} height={H - PAD.t - PAD.b} />
            <line className="warmup" x1={x(warmUp)} x2={x(warmUp)} y1={PAD.t} y2={H - PAD.b} />
            <text className="tick warmup-label" x={x(warmUp) + 3} y={PAD.t + 10}>warm-up</text>
          </g>
        )}
        {showReps && data.reps.map((r, i) => <path key={i} className="rep" d={line(r)} />)}
        <path className="mean" d={line(data.mean)} />
        {welch && <path className="welch" d={line(data.wa)} />}
        {hover !== null && (
          <g>
            <line className="cursor" x1={x(t[hover])} x2={x(t[hover])} y1={PAD.t} y2={H - PAD.b} />
            <circle className="mean-dot" cx={x(t[hover])} cy={y(data.mean[hover])} r={3} />
          </g>
        )}
      </svg>
      <div className="charts-legend">
        <span><i className="sw mean" /> {tr(`média das ${data.reps.length} replicações`, `mean of the ${data.reps.length} replications`)}</span>
        {welch && <span><i className="sw welch" /> {tr('média móvel de Welch', 'Welch moving average')} (w = {w})</span>}
        {showReps && <span><i className="sw rep" /> {tr('cada replicação', 'each replication')}</span>}
        {warmUp > 0 && <span><i className="sw warmup" /> {tr('warm-up atual', 'current warm-up')}</span>}
      </div>
      <p className="panel-desc charts-readout">
        {hover !== null
          ? <>t ≈ {fmt(t[hover])} {timeUnit}: {tr('média', 'mean')} {fmt(data.mean[hover])}{welch && hover < data.wa.length ? `, Welch ${fmt(data.wa[hover])}` : ''}</>
          : <>{tr(`Cada ponto é a média no tempo num intervalo de ${fmt(series.binWidth)} ${timeUnit}. Toque no gráfico para ler os valores.`, `Each point is the time average over an interval of ${fmt(series.binWidth)} ${timeUnit}. Tap the chart to read the values.`)}</>}
      </p>
      <p className="panel-desc">
        <strong>{tr('Escolher o warm-up (método de Welch):', "Choosing the warm-up (Welch's method):")}</strong>{' '}
        {tr(
          'com várias replicações, a curva de Welch suaviza a média. O warm-up deve ficar no instante a partir do qual a curva deixa de subir ou descer e oscila à volta de um nível estável. Se a curva ainda estiver irregular, aumente a janela w ou o número de replicações.',
          'with several replications, the Welch curve smooths the mean. The warm-up should be at the time after which the curve stops rising or falling and oscillates around a stable level. If the curve is still irregular, increase the window w or the number of replications.',
        )}
      </p>
    </div>
  );
}
