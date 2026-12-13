/** Estatística de observações (média aritmética, desvio padrão, mín., máx.). */
export class Tally {
  n = 0;
  sum = 0;
  sumSq = 0;
  min = Infinity;
  max = -Infinity;

  add(x: number) {
    this.n++;
    this.sum += x;
    this.sumSq += x * x;
    if (x < this.min) this.min = x;
    if (x > this.max) this.max = x;
  }

  reset() {
    this.n = 0;
    this.sum = 0;
    this.sumSq = 0;
    this.min = Infinity;
    this.max = -Infinity;
  }

  get mean(): number {
    return this.n ? this.sum / this.n : NaN;
  }

  get sd(): number {
    if (this.n < 2) return NaN;
    return Math.sqrt(Math.max(0, (this.sumSq - (this.sum * this.sum) / this.n) / (this.n - 1)));
  }
}

/**
 * Estatística contínua no tempo: cada valor pesa o tempo durante o qual vigorou
 * (como o Av-len da classe BSF).
 */
export class TimeWeighted {
  private area = 0;
  /** Área acumulada desde o início, sem reinício no warm-up (para as séries no tempo). */
  private total = 0;
  private start: number;
  private lastT: number;
  value: number;
  min: number;
  max: number;

  constructor(t0: number, v0 = 0) {
    this.start = t0;
    this.lastT = t0;
    this.value = v0;
    this.min = v0;
    this.max = v0;
  }

  set(t: number, v: number) {
    this.area += this.value * (t - this.lastT);
    this.total += this.value * (t - this.lastT);
    this.lastT = t;
    this.value = v;
    if (v < this.min) this.min = v;
    if (v > this.max) this.max = v;
  }

  add(t: number, dv: number) {
    this.set(t, this.value + dv);
  }

  /** Reinicia no instante t (fim do warm-up), mantendo o valor atual. */
  reset(t: number) {
    this.area = 0;
    this.start = t;
    this.lastT = t;
    this.min = this.value;
    this.max = this.value;
  }

  /** Integral do valor de 0 (ou da criação) até t, ignorando o warm-up. */
  totalArea(t: number): number {
    return this.total + this.value * (t - this.lastT);
  }

  mean(t: number): number {
    const span = t - this.start;
    if (span <= 0) return this.value;
    return (this.area + this.value * (t - this.lastT)) / span;
  }
}

// ---------------------------------------------------------------------------
// Intervalos de confiança entre replicações (t de Student)
// ---------------------------------------------------------------------------

function lnGamma(x: number): number {
  const c = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const tmp = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const ci of c) ser += ci / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

/** Função beta incompleta regularizada I_x(a, b) (fração contínua de Lentz). */
function betaInc(x: number, a: number, b: number): number {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lnGamma(a + b) - lnGamma(a) - lnGamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  const cf = (xx: number, aa: number, bb: number) => {
    const FPMIN = 1e-300;
    let c = 1;
    let d = 1 - ((aa + bb) * xx) / (aa + 1);
    if (Math.abs(d) < FPMIN) d = FPMIN;
    d = 1 / d;
    let h = d;
    for (let m = 1; m <= 300; m++) {
      const m2 = 2 * m;
      let aa2 = (m * (bb - m) * xx) / ((aa - 1 + m2) * (aa + m2));
      d = 1 + aa2 * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa2 / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      h *= d * c;
      aa2 = (-(aa + m) * (aa + bb + m) * xx) / ((aa + m2) * (aa + 1 + m2));
      d = 1 + aa2 * d;
      if (Math.abs(d) < FPMIN) d = FPMIN;
      c = 1 + aa2 / c;
      if (Math.abs(c) < FPMIN) c = FPMIN;
      d = 1 / d;
      const del = d * c;
      h *= del;
      if (Math.abs(del - 1) < 3e-14) break;
    }
    return h;
  };
  return x < (a + 1) / (a + b + 2) ? (bt * cf(x, a, b)) / a : 1 - (bt * cf(1 - x, b, a)) / b;
}

/** Função de distribuição da t de Student com df graus de liberdade. */
export function tCdf(t: number, df: number): number {
  const x = df / (df + t * t);
  const p = 0.5 * betaInc(x, df / 2, 0.5);
  return t >= 0 ? 1 - p : p;
}

/** Quantil da t de Student (por bisseção). */
export function tQuantile(p: number, df: number): number {
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (tCdf(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}

export interface Summary {
  /** Média das médias das replicações. */
  mean: number;
  /** Semi-amplitude do intervalo de confiança (NaN com uma só replicação). */
  halfWidth: number;
  /** Desvio padrão entre replicações. */
  sd: number;
  /** Menor e maior valor entre replicações. */
  min: number;
  max: number;
  n: number;
}

/** Resume uma métrica observada em várias replicações. */
export function summarize(values: number[], confidence: number): Summary {
  const v = values.filter((x) => Number.isFinite(x));
  const n = v.length;
  if (n === 0) return { mean: NaN, halfWidth: NaN, sd: NaN, min: NaN, max: NaN, n: 0 };
  const mean = v.reduce((a, b) => a + b, 0) / n;
  const sd = n > 1 ? Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1)) : NaN;
  const halfWidth = n > 1 ? tQuantile(1 - (1 - confidence) / 2, n - 1) * (sd / Math.sqrt(n)) : NaN;
  return { mean, halfWidth, sd, min: Math.min(...v), max: Math.max(...v), n };
}
