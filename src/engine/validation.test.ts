/**
 * Bateria de validação do motor: modelos de referência com resultados
 * teóricos conhecidos (teoria das filas) e casos determinísticos com valores
 * exatos. Corre em cada publicação (npm test no workflow do GitHub Pages).
 *
 * Critério estatístico: a teoria tem de cair dentro de 2 × semi-amplitude do
 * IC a 95% entre replicações (ou de uma pequena tolerância relativa, quando o
 * IC é muito estreito).
 *
 * Com VALIDATION_REPORT=<ficheiro> escreve também uma tabela com os
 * resultados (usada em docs/validacao.md).
 */
import { afterAll, describe, expect, it } from 'vitest';
import { writeFileSync } from 'fs';
import type { Block, Connection, Distribution, Model } from '../model/types';
import { validateModel } from '../model/validate';
import { runReplication, type ReplicationResult } from './simulator';
import { summarize } from './stats';
import { defaultEventsModel } from '../model/events';
import { defaultModel } from '../model/factory';

const pos = { x: 0, y: 0 };
const expo = (mean: number): Distribution => ({ type: 'exponential', mean });

function model(blocks: Block[], links: [string, string, string?][], opts: Partial<Model['settings']> & { resources?: Model['resources']; variables?: Model['variables']; attributes?: Model['attributes'] } = {}): Model {
  const { resources = [], variables = [], attributes = [], ...settings } = opts;
  const connections: Connection[] = links.map(([from, to, port], i) => ({ id: `c${i}`, from, fromPort: port ?? 'out', to }));
  return {
    formatVersion: 1,
    name: 'validação',
    settings: { runLength: 100000, warmUp: 5000, replications: 10, seed: 2026, confidenceLevel: 0.95, timeUnit: 'min', ...settings },
    resources,
    variables,
    attributes,
    blocks,
    connections,
  };
}
const create = (id: string, inter: Distribution, extra: Partial<Extract<Block, { type: 'create' }>> = {}): Block => ({ id, type: 'create', name: id, position: pos, entityType: 'E', interarrival: inter, firstArrival: 0, ...extra });
const proc = (id: string, res: string, dur: Distribution, qty = 1): Block => ({
  id, type: 'process', name: id, position: pos, action: 'seizeDelayRelease', resourceId: res, quantity: qty, duration: dur, queueName: `Fila_${id}`, queueDiscipline: 'FIFO',
});
const dispose = (id = 'out'): Block => ({ id, type: 'dispose', name: id, position: pos });

function run(m: Model): ReplicationResult[] {
  expect(validateModel(m)).toEqual([]);
  return Array.from({ length: m.settings.replications }, (_, r) => runReplication(m, r + 1));
}

interface Line { case: string; metric: string; theory: number; mean: number; hw: number; ok: boolean }
const report: Line[] = [];

/** Compara a média entre replicações com o valor teórico. */
function check(name: string, metric: string, values: number[], theory: number, relTol = 0.02) {
  const s = summarize(values, 0.95);
  const ok = Math.abs(s.mean - theory) <= Math.max(2 * s.halfWidth, relTol * Math.abs(theory), 1e-9);
  report.push({ case: name, metric, theory, mean: s.mean, hw: s.halfWidth, ok });
  expect(ok, `${name} · ${metric}: simulado ${s.mean.toFixed(4)} ± ${s.halfWidth.toFixed(4)}, teoria ${theory.toFixed(4)}`).toBe(true);
}
const exact = (name: string, metric: string, value: number, theory: number) => {
  const ok = Math.abs(value - theory) < 1e-9;
  report.push({ case: name, metric, theory, mean: value, hw: 0, ok });
  expect(value, `${name} · ${metric}`).toBeCloseTo(theory, 9);
};

afterAll(() => {
  const file = process.env.VALIDATION_REPORT;
  if (file) writeFileSync(file, JSON.stringify(report, null, 1));
});

// ---------------------------------------------------------------------------
// Teoria
// ---------------------------------------------------------------------------

/** Erlang C: probabilidade de esperar numa M/M/c. */
function erlangC(c: number, a: number): number {
  let sum = 0;
  let term = 1;
  for (let k = 0; k < c; k++) {
    if (k > 0) term *= a / k;
    sum += term;
  }
  const last = (term * a) / c / (1 - a / c);
  return last / (sum + last);
}
function mmc(lambda: number, mu: number, c: number) {
  const a = lambda / mu;
  const lq = (erlangC(c, a) * (a / c)) / (1 - a / c);
  const wq = lq / lambda;
  return { lq, wq, w: wq + 1 / mu, l: lq + a, util: a / c };
}

describe('validação: filas M/M/c', () => {
  for (const [lambda, mu, c] of [
    [0.05, 0.1, 1],
    [0.08, 0.1, 1],
    [0.09, 0.1, 1],
    [0.16, 0.1, 2],
    [0.24, 0.1, 3],
  ] as const) {
    const name = `M/M/${c} ρ=${(lambda / mu / c).toFixed(2)}`;
    it(name, () => {
      const rho = lambda / mu / c;
      const len = rho >= 0.9 ? 400000 : 150000;
      const m = model([create('in', expo(1 / lambda)), proc('srv', 'R', expo(1 / mu)), dispose()], [['in', 'srv'], ['srv', 'out']], {
        runLength: len, warmUp: 10000, resources: [{ id: 'R', name: 'R', capacity: c }],
      });
      const r = run(m);
      const t = mmc(lambda, mu, c);
      check(name, 'Wq (tempo de espera)', r.map((x) => x.queues.Fila_srv.waitingTime.mean), t.wq, 0.04);
      check(name, 'Lq (comprimento da fila)', r.map((x) => x.queues.Fila_srv.length.mean), t.lq, 0.04);
      check(name, 'W (tempo no sistema)', r.map((x) => x.entities.E.timeInSystem.mean), t.w, 0.03);
      check(name, 'L (número no sistema)', r.map((x) => x.entities.E.wip.mean), t.l, 0.03);
      check(name, 'Utilização', r.map((x) => x.resources.R.utilization), t.util, 0.01);
    });
  }
});

describe('validação: serviço não exponencial (Pollaczek-Khinchine)', () => {
  // M/G/1: Lq = (λ²σ² + ρ²) / (2(1 − ρ))
  const cases: [string, Distribution, number, number][] = [
    ['M/D/1 ρ=0.8', { type: 'constant', value: 8 }, 8, 0],
    ['M/U/1 ρ=0.8 (UNIF(4,12))', { type: 'uniform', min: 4, max: 12 }, 8, 64 / 12],
    ['M/T/1 ρ=0.7 (TRIA(4,6,11))', { type: 'triangular', min: 4, mode: 6, max: 11 }, 7, (16 + 36 + 121 - 24 - 44 - 66) / 18],
    ['M/E3/1 ρ=0.8 (ERLA(8,3))', { type: 'erlang', mean: 8, k: 3 }, 8, 64 / 3],
  ];
  for (const [name, dist, es, vs] of cases) {
    it(name, () => {
      const lambda = 0.1;
      const rho = lambda * es;
      const lq = (lambda * lambda * vs + rho * rho) / (2 * (1 - rho));
      const m = model([create('in', expo(10)), proc('srv', 'R', dist), dispose()], [['in', 'srv'], ['srv', 'out']], {
        runLength: 200000, warmUp: 10000, resources: [{ id: 'R', name: 'R', capacity: 1 }],
      });
      const r = run(m);
      check(name, 'Lq (comprimento da fila)', r.map((x) => x.queues.Fila_srv.length.mean), lq, 0.04);
      check(name, 'Wq (tempo de espera)', r.map((x) => x.queues.Fila_srv.waitingTime.mean), lq / lambda, 0.04);
    });
  }
});

describe('validação: redes de filas', () => {
  it('Filas em série M/M/1 → M/M/1 (teorema de Burke)', () => {
    const name = 'Série M/M/1 → M/M/1';
    const m = model(
      [create('in', expo(10)), proc('s1', 'R1', expo(6)), proc('s2', 'R2', expo(8)), dispose()],
      [['in', 's1'], ['s1', 's2'], ['s2', 'out']],
      { runLength: 200000, resources: [{ id: 'R1', name: 'R1', capacity: 1 }, { id: 'R2', name: 'R2', capacity: 1 }] },
    );
    const r = run(m);
    const a = mmc(0.1, 1 / 6, 1);
    const b = mmc(0.1, 1 / 8, 1);
    check(name, 'Wq posto 1', r.map((x) => x.queues.Fila_s1.waitingTime.mean), a.wq, 0.04);
    check(name, 'Wq posto 2', r.map((x) => x.queues.Fila_s2.waitingTime.mean), b.wq, 0.04);
    check(name, 'W total', r.map((x) => x.entities.E.timeInSystem.mean), a.w + b.w, 0.03);
  });

  it('Encaminhamento probabilístico (Decidir 30/70) para duas M/M/1', () => {
    const name = 'Decidir 30%/70% → 2 × M/M/1';
    const m = model(
      [
        create('in', expo(5)),
        { id: 'dec', type: 'decide', name: 'dec', position: pos, mode: 'chance', branches: [{ port: 'a', label: 'A', probability: 0.3 }], elsePort: 'b' },
        proc('sa', 'RA', expo(10)),
        proc('sb', 'RB', expo(5)),
        dispose(),
      ],
      [['in', 'dec'], ['dec', 'sa', 'a'], ['dec', 'sb', 'b'], ['sa', 'out'], ['sb', 'out']],
      { runLength: 200000, resources: [{ id: 'RA', name: 'RA', capacity: 1 }, { id: 'RB', name: 'RB', capacity: 1 }] },
    );
    const r = run(m);
    check(name, 'Wq ramo A (λ = 0,06, ρ = 0,6)', r.map((x) => x.queues.Fila_sa.waitingTime.mean), mmc(0.06, 0.1, 1).wq, 0.05);
    check(name, 'Wq ramo B (λ = 0,14, ρ = 0,7)', r.map((x) => x.queues.Fila_sb.waitingTime.mean), mmc(0.14, 0.2, 1).wq, 0.05);
  });

  it('M/M/1/K com desistência (Decidir por NEF)', () => {
    // Quem chega com NEF ≥ K − 1 desiste: capacidade total K = 5.
    const name = 'M/M/1/5 (desiste se NEF ≥ 4)';
    const K = 5;
    const lambda = 0.1;
    const mu = 0.125;
    const rho = lambda / mu;
    const p = Array.from({ length: K + 1 }, (_, n) => ((1 - rho) * rho ** n) / (1 - rho ** (K + 1)));
    const L = p.reduce((a, pn, n) => a + n * pn, 0);
    const Lq = L - (1 - p[0]);
    const m = model(
      [
        create('in', expo(1 / lambda)),
        { id: 'dec', type: 'decide', name: 'dec', position: pos, mode: 'condition', branches: [{ port: 'sai', label: 'Desiste', condition: `NEF(Fila_srv) >= ${K - 1}` }], elsePort: 'fica' },
        proc('srv', 'R', expo(1 / mu)),
        dispose(),
        dispose('desiste'),
      ],
      [['in', 'dec'], ['dec', 'desiste', 'sai'], ['dec', 'srv', 'fica'], ['srv', 'out']],
      { runLength: 200000, resources: [{ id: 'R', name: 'R', capacity: 1 }] },
    );
    const r = run(m);
    check(name, 'Lq (comprimento da fila)', r.map((x) => x.queues.Fila_srv.length.mean), Lq, 0.04);
    check(name, 'Utilização', r.map((x) => x.resources.R.utilization), 1 - p[0], 0.02);
    // Fração que desiste = P(K) (PASTA: as chegadas veem a distribuição estacionária).
    check(name, 'Fração que desiste', r.map((x) => 1 - x.queues.Fila_srv.entered / x.entities.E.created), p[K], 0.05);
  });
});

describe('validação: lei de Little em cada replicação', () => {
  it('Lq = λ·Wq e L = λ·W (M/M/2 com serviço triangular)', () => {
    const name = 'Lei de Little (M/T/2)';
    const m = model([create('in', expo(4)), proc('srv', 'R', { type: 'triangular', min: 2, mode: 6, max: 10 }), dispose()], [['in', 'srv'], ['srv', 'out']], {
      runLength: 200000, warmUp: 0, replications: 5, resources: [{ id: 'R', name: 'R', capacity: 2 }],
    });
    for (const x of run(m)) {
      const lam = x.queues.Fila_srv.entered / x.observedTime;
      const lq = x.queues.Fila_srv.length.mean;
      const lw = lam * x.queues.Fila_srv.waitingTime.mean;
      expect(Math.abs(lq - lw) / lq).toBeLessThan(0.01);
    }
    report.push({ case: name, metric: 'Lq − λ·Wq (erro relativo < 1% em todas)', theory: 0, mean: 0, hw: 0, ok: true });
  });
});

describe('validação: blocos equivalentes dão resultados idênticos', () => {
  it('Processo = Ocupar + Esperar + Libertar', () => {
    const base = { runLength: 20000, warmUp: 0, replications: 3, resources: [{ id: 'R', name: 'R', capacity: 2 }] };
    const a = run(model([create('in', expo(4)), proc('srv', 'R', expo(7)), dispose()], [['in', 'srv'], ['srv', 'out']], base));
    const b = run(
      model(
        [
          create('in', expo(4)),
          { id: 'srv', type: 'seize', name: 'srv', position: pos, resourceId: 'R', quantity: 1, queueName: 'Fila_srv', queueDiscipline: 'FIFO' },
          { id: 'del', type: 'delay', name: 'del', position: pos, duration: expo(7) },
          { id: 'rel', type: 'release', name: 'rel', position: pos, resourceId: 'R', quantity: 1 },
          dispose(),
        ],
        [['in', 'srv'], ['srv', 'del'], ['del', 'rel'], ['rel', 'out']],
        base,
      ),
    );
    for (let i = 0; i < 3; i++) {
      expect(b[i].queues.Fila_srv.waitingTime.mean).toBeCloseTo(a[i].queues.Fila_srv.waitingTime.mean, 9);
      expect(b[i].entities.E.timeInSystem.mean).toBeCloseTo(a[i].entities.E.timeInSystem.mean, 9);
    }
    report.push({ case: 'Processo vs Ocupar+Esperar+Libertar', metric: 'Wq e W iguais em todas as replicações', theory: 0, mean: 0, hw: 0, ok: true });
  });
});

describe('validação: casos determinísticos (valores exatos)', () => {
  it('D/D/1: chegadas cada 10, serviço 7 → nunca há espera; utilização 70%', () => {
    const m = model([create('in', { type: 'constant', value: 10 }), proc('srv', 'R', { type: 'constant', value: 7 }), dispose()], [['in', 'srv'], ['srv', 'out']], {
      runLength: 1000, warmUp: 0, replications: 1, resources: [{ id: 'R', name: 'R', capacity: 1 }],
    });
    const [x] = run(m);
    exact('D/D/1 (10, 7)', 'Wq', x.queues.Fila_srv.waitingTime.mean, 0);
    exact('D/D/1 (10, 7)', 'Utilização', x.resources.R.utilization, 0.7);
    exact('D/D/1 (10, 7)', 'Saídas', x.entities.E.out, 100);
  });

  it('Lote de 4 em t = 0 com serviço 5: esperas 0, 5, 10, 15', () => {
    const m = model([create('in', { type: 'constant', value: 1000 }, { batchSize: 4, maxArrivals: 1 }), proc('srv', 'R', { type: 'constant', value: 5 }), dispose()], [['in', 'srv'], ['srv', 'out']], {
      runLength: 100, warmUp: 0, replications: 1, resources: [{ id: 'R', name: 'R', capacity: 1 }],
    });
    const [x] = run(m);
    exact('Lote de 4, serviço 5', 'Wq média', x.queues.Fila_srv.waitingTime.mean, 7.5);
    exact('Lote de 4, serviço 5', 'Wq máxima', x.queues.Fila_srv.waitingTime.max, 15);
    exact('Lote de 4, serviço 5', 'Lq média no tempo', x.queues.Fila_srv.length.mean, (3 * 5 + 2 * 5 + 1 * 5) / 100);
  });

  it('Acontecimento no instante final ainda conta', () => {
    const m = model([create('in', { type: 'constant', value: 1000 }, { batchSize: 2, maxArrivals: 1, firstArrival: 90 }), proc('srv', 'R', { type: 'constant', value: 10 }), dispose()], [['in', 'srv'], ['srv', 'out']], {
      runLength: 100, warmUp: 0, replications: 1, resources: [{ id: 'R', name: 'R', capacity: 1 }],
    });
    const [x] = run(m);
    exact('Lote de 2 em t=90, serviço 10, fim em 100', 'Wq média', x.queues.Fila_srv.waitingTime.mean, 5);
    exact('Lote de 2 em t=90, serviço 10, fim em 100', 'Wq máxima', x.queues.Fila_srv.waitingTime.max, 10);
  });

  it('Warm-up: só conta o que acontece depois', () => {
    const m = model([create('in', { type: 'constant', value: 10 }), proc('srv', 'R', { type: 'constant', value: 7 }), dispose()], [['in', 'srv'], ['srv', 'out']], {
      runLength: 1000, warmUp: 500, replications: 1, resources: [{ id: 'R', name: 'R', capacity: 1 }],
    });
    const [x] = run(m);
    exact('D/D/1 com warm-up 500', 'Saídas depois do warm-up', x.entities.E.out, 50);
    exact('D/D/1 com warm-up 500', 'Utilização', x.resources.R.utilization, 0.7);
  });

  it('Disciplina por atributo: o de menor prioridade é servido primeiro', () => {
    // 3 chegam juntas com prioridade 3, 1, 2 (pela ordem); o recurso está ocupado pela primeira.
    const m = model(
      [
        create('in', { type: 'constant', value: 1000 }, { batchSize: 4, maxArrivals: 1 }),
        { id: 'set', type: 'assign', name: 'set', position: pos, assignments: [{ target: 'variable', name: 'n', expression: 'n + 1' }, { target: 'attribute', name: 'prio', expression: 'if(n == 2, 3, if(n == 3, 1, if(n == 4, 2, 0)))' }] },
        { ...(proc('srv', 'R', { type: 'constant', value: 1 }) as Extract<Block, { type: 'process' }>), queueDiscipline: 'lowestAttribute', priorityAttribute: 'prio' },
        { id: 'rec', type: 'record', name: 'rec', position: pos, statistic: 'ordem', kind: 'expression', expression: 'prio * 10 ^ (TNOW - 1)' },
        dispose(),
      ],
      [['in', 'set'], ['set', 'srv'], ['srv', 'rec'], ['rec', 'out']],
      { runLength: 100, warmUp: 0, replications: 1, resources: [{ id: 'R', name: 'R', capacity: 1 }], variables: [{ name: 'n', initial: 0 }], attributes: [{ name: 'prio', initial: 0 }] },
    );
    const [x] = run(m);
    // Saídas em t = 1, 2, 3, 4 com prioridades 0, 1, 2, 3 → soma 0·1 + 1·10 + 2·100 + 3·1000.
    exact('Fila por menor atributo', 'Ordem de serviço (0, 1, 2, 3)', x.records.ordem.mean * 4, 3210);
  });
});

describe('validação: cobertura dos intervalos de confiança', () => {
  it('≈95% dos IC a 95% contêm a utilização teórica', () => {
    // 100 experiências independentes de 5 replicações, M/M/1 com ρ = 0,5.
    let hits = 0;
    const N = 100;
    for (let e = 0; e < N; e++) {
      const m = model([create('in', expo(2)), proc('srv', 'R', expo(1)), dispose()], [['in', 'srv'], ['srv', 'out']], {
        runLength: 2000, warmUp: 100, replications: 5, seed: 1000 + e, resources: [{ id: 'R', name: 'R', capacity: 1 }],
      });
      const s = summarize(run(m).map((x) => x.resources.R.utilization), 0.95);
      if (Math.abs(s.mean - 0.5) <= s.halfWidth) hits++;
    }
    report.push({ case: 'Cobertura do IC 95% (100 experiências)', metric: 'Fração de IC que contêm ρ = 0,5', theory: 0.95, mean: hits / N, hw: 0, ok: hits >= 88 });
    expect(hits).toBeGreaterThanOrEqual(88);
  });
});

// ---------------------------------------------------------------------------
// Planeamento de Acontecimentos: o mesmo sistema escrito com rotinas
// ---------------------------------------------------------------------------

/** M/M/c no modo Planeamento de Acontecimentos (a partir do modelo inicial do modo). */
function eventsMMc(lambda: number, mu: number, c: number, settings: Partial<Model['settings']>): Model {
  const m = defaultEventsModel();
  return {
    ...m,
    settings: { ...m.settings, replications: 10, seed: 2026, ...settings },
    variables: [{ name: 'CapServidor', initial: c }],
    blocks: m.blocks.map((b): Block => {
      if (b.type !== 'evSchedule') return b;
      if (b.id === 'planear_cheg') return { ...b, delay: expo(1 / lambda) };
      if (b.id.startsWith('planear_fim')) return { ...b, delay: expo(1 / mu) };
      return b;
    }),
  };
}

describe('validação: Planeamento de Acontecimentos (filas M/M/c)', () => {
  for (const [lambda, mu, c] of [
    [0.08, 0.1, 1],
    [0.16, 0.1, 2],
  ] as const) {
    const name = `Acontecimentos M/M/${c} ρ=${(lambda / mu / c).toFixed(2)}`;
    it(name, () => {
      const r = run(eventsMMc(lambda, mu, c, { runLength: 150000, warmUp: 10000 }));
      const t = mmc(lambda, mu, c);
      check(name, 'Wq (tempo de espera)', r.map((x) => x.queues.Fila_Servidor.waitingTime.mean), t.wq, 0.04);
      check(name, 'Lq (comprimento da fila)', r.map((x) => x.queues.Fila_Servidor.length.mean), t.lq, 0.04);
      check(name, 'W (tempo no sistema)', r.map((x) => x.entities.Entidade.timeInSystem.mean), t.w, 0.03);
      check(name, 'L (número no sistema)', r.map((x) => x.entities.Entidade.wip.mean), t.l, 0.03);
      check(name, 'Utilização', r.map((x) => x.resources.Recurso_Servidor.utilization), t.util, 0.01);
    });
  }

  it('o modelo inicial dá os mesmos resultados nos dois modos', () => {
    const settings = { runLength: 20000, warmUp: 500, replications: 20 };
    const ev = run({ ...defaultEventsModel(), settings: { ...defaultEventsModel().settings, ...settings } });
    const pr = run({ ...defaultModel(), settings: { ...defaultModel().settings, ...settings } });
    const name = 'Modelo inicial: Acontecimentos vs Fluxo do Processo';
    const util = summarize(pr.map((x) => x.resources.Recurso_1.utilization), 0.95);
    const wq = summarize(pr.map((x) => x.queues.Fila_Processo_1.waitingTime.mean), 0.95);
    check(name, 'Utilização', ev.map((x) => x.resources.Recurso_Servidor.utilization), util.mean, 0.01);
    check(name, 'Wq (tempo de espera)', ev.map((x) => x.queues.Fila_Servidor.waitingTime.mean), wq.mean, 0.08);
  });

  it('inserir num ficheiro de recursos cheio dá erro', () => {
    const m = defaultEventsModel();
    // Sem o Decidir: insere sempre em Recurso_Servidor, que tem capacidade 1.
    const bad: Model = {
      ...m,
      connections: m.connections.filter((c) => c.from !== 'livre' && c.to !== 'livre').concat({ id: 'x', from: 'ins_fila', fromPort: 'out', to: 'rem_fila_1' }),
      blocks: m.blocks.filter((b) => b.id !== 'livre' && b.id !== 'fim_espera'),
    };
    expect(validateModel(bad)).toEqual([]);
    expect(() => runReplication(bad, 1)).toThrow(/está cheio/);
  });

  it('retirar de um ficheiro vazio dá erro', () => {
    const m = defaultEventsModel();
    // Sem o Decidir "Há fila?": tenta sempre retirar o próximo da fila.
    const bad: Model = {
      ...m,
      connections: m.connections.filter((c) => c.from !== 'ha_fila' && c.to !== 'ha_fila').concat({ id: 'x', from: 'sair', fromPort: 'out', to: 'rem_fila_2' }),
      blocks: m.blocks.filter((b) => b.id !== 'ha_fila' && b.id !== 'fim_livre'),
    };
    expect(validateModel(bad)).toEqual([]);
    expect(() => runReplication(bad, 1)).toThrow(/está vazio/);
  });

  it('uma saída sem ligação é erro de validação (falta o Terminar acontecimento)', () => {
    const m = defaultEventsModel();
    const bad: Model = { ...m, connections: m.connections.filter((c) => c.to !== 'fim_chegada'), blocks: m.blocks.filter((b) => b.id !== 'fim_chegada') };
    expect(validateModel(bad).map((i) => i.message).join('\n')).toMatch(/Planear fim de serviço.*Terminar acontecimento/);
  });

  it('NAF conta os acontecimentos planeados', () => {
    const m = defaultEventsModel();
    const withRec: Model = {
      ...m,
      settings: { ...m.settings, runLength: 100, replications: 1 },
      blocks: [...m.blocks, { id: 'rec', routine: 'chegada', type: 'record', name: 'rec', position: pos, statistic: 'naf', kind: 'expression', expression: 'NAF(Chegada)' }],
      connections: m.connections.map((c) => (c.id === 'c3' ? { ...c, to: 'rec' } : c)).concat({ id: 'cr', from: 'rec', fromPort: 'out', to: 'ins_fila' }),
    };
    const [x] = run(withRec);
    // Depois de planear a próxima chegada há sempre exatamente 1 Chegada na lista.
    exact('NAF', 'NAF(Chegada) depois de planear a próxima chegada', x.records.naf.mean, 1);
  });
});
