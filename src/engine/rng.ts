import type { Distribution } from '../model/types';

/**
 * Gerador xoshiro128** (32 bits), rápido e com boa qualidade estatística.
 * Cada fluxo (stream) de cada replicação tem o seu gerador independente,
 * semeado a partir de (semente base, replicação, fluxo) com splitmix32.
 */
export class Rng {
  private s = new Uint32Array(4);

  constructor(seed: number, replication: number, stream: number) {
    let x = (hash3(seed, replication, stream) >>> 0) || 0x9e3779b9;
    for (let i = 0; i < 4; i++) {
      x = (x + 0x9e3779b9) >>> 0;
      let z = x;
      z = Math.imul(z ^ (z >>> 16), 0x85ebca6b) >>> 0;
      z = Math.imul(z ^ (z >>> 13), 0xc2b2ae35) >>> 0;
      this.s[i] = (z ^ (z >>> 16)) >>> 0;
    }
  }

  /** Número uniforme em (0, 1), nunca 0 nem 1. */
  next(): number {
    const s = this.s;
    const result = Math.imul(rotl(Math.imul(s[1], 5) >>> 0, 7), 9) >>> 0;
    const t = (s[1] << 9) >>> 0;
    s[2] ^= s[0];
    s[3] ^= s[1];
    s[1] ^= s[2];
    s[0] ^= s[3];
    s[2] ^= t;
    s[3] = rotl(s[3], 11);
    return (result + 0.5) / 4294967296;
  }
}

function rotl(x: number, k: number): number {
  return ((x << k) | (x >>> (32 - k))) >>> 0;
}

function hash3(a: number, b: number, c: number): number {
  let h = 0x811c9dc5;
  for (const v of [a, b, c]) {
    h = Math.imul(h ^ (v & 0xffff), 0x01000193) >>> 0;
    h = Math.imul(h ^ ((v >>> 16) & 0xffff), 0x01000193) >>> 0;
  }
  return h;
}

// ---------------------------------------------------------------------------
// Amostragem
// ---------------------------------------------------------------------------

export function sampleUniform(r: Rng, a: number, b: number): number {
  return a + (b - a) * r.next();
}

export function sampleExpo(r: Rng, mean: number): number {
  return -mean * Math.log(r.next());
}

export function sampleNormal(r: Rng, mean: number, sd: number): number {
  // Box-Muller
  const u1 = r.next();
  const u2 = r.next();
  return mean + sd * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

export function sampleTriangular(r: Rng, min: number, mode: number, max: number): number {
  const u = r.next();
  const c = (mode - min) / (max - min);
  return u < c ? min + Math.sqrt(u * (max - min) * (mode - min)) : max - Math.sqrt((1 - u) * (max - min) * (max - mode));
}

/**
 * Amostra uma distribuição. Durações negativas (possíveis na normal) são
 * truncadas a 0. As do tipo "expressão" são avaliadas por `evalExpression`.
 */
export function sample(d: Distribution, r: Rng, evalExpression: (src: string) => number): number {
  switch (d.type) {
    case 'constant':
      return d.value;
    case 'uniform':
      return sampleUniform(r, d.min, d.max);
    case 'exponential':
      return sampleExpo(r, d.mean);
    case 'normal':
      return Math.max(0, sampleNormal(r, d.mean, d.sd));
    case 'lognormal': {
      // parâmetros dados pela média e desvio padrão da própria lognormal
      const s2 = Math.log(1 + (d.sd * d.sd) / (d.mean * d.mean));
      const mu = Math.log(d.mean) - s2 / 2;
      return Math.exp(sampleNormal(r, mu, Math.sqrt(s2)));
    }
    case 'triangular':
      return sampleTriangular(r, d.min, d.mode, d.max);
    case 'erlang': {
      let p = 1;
      for (let i = 0; i < d.k; i++) p *= r.next();
      return (-d.mean / d.k) * Math.log(p);
    }
    case 'weibull':
      return d.scale * Math.pow(-Math.log(r.next()), 1 / d.shape);
    case 'discrete': {
      const u = r.next();
      let acc = 0;
      for (const v of d.values) {
        acc += v.prob;
        if (u <= acc) return v.value;
      }
      return d.values[d.values.length - 1].value;
    }
    case 'expression':
      return Math.max(0, evalExpression(d.expr));
  }
}
