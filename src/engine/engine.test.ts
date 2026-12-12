import { describe, expect, it } from 'vitest';
import type { Model } from '../model/types';
import pizzaria from '../model/examples/pizzaria.json';
import { blockQueueName, validateModel } from '../model/validate';
import { Rng, sample } from './rng';
import { summarize, tQuantile } from './stats';
import { runReplication } from './simulator';
import { runSimulation } from './runner';

/** Fila simples: Criar → Processo (c servidores) → Eliminar. */
function mmc(meanInter: number, meanService: number, c: number, runLength: number, warmUp: number, reps: number): Model {
  return {
    formatVersion: 1,
    name: `M/M/${c}`,
    settings: { runLength, warmUp, replications: reps, seed: 2026, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [{ id: 'srv', name: 'Servidor', capacity: c }],
    variables: [],
    attributes: [],
    blocks: [
      { id: 'a', type: 'create', name: 'Chegadas', position: { x: 0, y: 0 }, entityType: 'Cliente', interarrival: { type: 'exponential', mean: meanInter }, firstArrival: 0 },
      { id: 'p', type: 'process', name: 'Servir', position: { x: 0, y: 0 }, action: 'seizeDelayRelease', resourceId: 'srv', quantity: 1, duration: { type: 'exponential', mean: meanService }, queueName: 'Fila', queueDiscipline: 'FIFO' },
      { id: 'd', type: 'dispose', name: 'Saída', position: { x: 0, y: 0 } },
    ],
    connections: [
      { id: 'c1', from: 'a', fromPort: 'out', to: 'p' },
      { id: 'c2', from: 'p', fromPort: 'out', to: 'd' },
    ],
  };
}

const row = (rep: ReturnType<typeof runSimulation>, section: string, item: string, metric: string) =>
  rep.sections.find((s) => s.title === section)!.rows.find((r) => r.item.startsWith(item) && r.metric === metric)!;

describe('números aleatórios', () => {
  it('são reprodutíveis e independentes por fluxo', () => {
    const a = new Rng(1, 1, 1), b = new Rng(1, 1, 1), c = new Rng(1, 1, 2);
    const xa = [a.next(), a.next()], xb = [b.next(), b.next()], xc = [c.next(), c.next()];
    expect(xa).toEqual(xb);
    expect(xa).not.toEqual(xc);
  });
  it('as distribuições têm a média certa', () => {
    const r = new Rng(7, 1, 1);
    const mean = (d: Parameters<typeof sample>[0]) => {
      let s = 0;
      for (let i = 0; i < 200000; i++) s += sample(d, r, () => 0);
      return s / 200000;
    };
    expect(mean({ type: 'uniform', min: 2, max: 6 })).toBeCloseTo(4, 1);
    expect(mean({ type: 'exponential', mean: 5 })).toBeCloseTo(5, 1);
    expect(mean({ type: 'triangular', min: 1, mode: 2, max: 6 })).toBeCloseTo(3, 1);
    expect(mean({ type: 'erlang', mean: 6, k: 3 })).toBeCloseTo(6, 1);
    expect(mean({ type: 'lognormal', mean: 10, sd: 3 })).toBeCloseTo(10, 0);
    expect(mean({ type: 'normal', mean: 20, sd: 2 })).toBeCloseTo(20, 1);
    expect(mean({ type: 'discrete', values: [{ value: 1, prob: 0.25 }, { value: 3, prob: 0.75 }] })).toBeCloseTo(2.5, 1);
  });
});

describe('estatísticas', () => {
  it('quantis da t de Student', () => {
    expect(tQuantile(0.975, 9)).toBeCloseTo(2.262, 3);
    expect(tQuantile(0.975, 1)).toBeCloseTo(12.706, 2);
    expect(tQuantile(0.95, 30)).toBeCloseTo(1.697, 3);
  });
  it('intervalo de confiança', () => {
    const s = summarize([10, 12, 11, 13, 9], 0.95);
    expect(s.mean).toBe(11);
    expect(s.halfWidth).toBeCloseTo(2.776 * Math.sqrt(2.5) / Math.sqrt(5), 2);
  });
});

describe('validação contra a teoria das filas', () => {
  it('M/M/1 com ρ = 0,8: Wq = 32, Lq = 3,2, utilização 80%', () => {
    const rep = runSimulation(mmc(10, 8, 1, 200000, 5000, 10));
    const wq = row(rep, 'Filas de espera', 'Fila', 'Tempo de espera').summary;
    const lq = row(rep, 'Filas de espera', 'Fila', 'Comprimento (média no tempo)').summary;
    const u = row(rep, 'Recursos', 'Servidor', 'Utilização').summary;
    expect(Math.abs(wq.mean - 32)).toBeLessThan(Math.max(wq.halfWidth * 1.5, 1.6));
    expect(Math.abs(lq.mean - 3.2)).toBeLessThan(Math.max(lq.halfWidth * 1.5, 0.16));
    expect(Math.abs(u.mean - 80)).toBeLessThan(1);
  });
  it('M/M/2 com ρ = 0,8: Lq = 2,844, Wq = 14,22', () => {
    const rep = runSimulation(mmc(5, 8, 2, 200000, 5000, 10));
    const wq = row(rep, 'Filas de espera', 'Fila', 'Tempo de espera').summary;
    const lq = row(rep, 'Filas de espera', 'Fila', 'Comprimento (média no tempo)').summary;
    expect(Math.abs(wq.mean - 14.22)).toBeLessThan(Math.max(wq.halfWidth * 1.5, 0.75));
    expect(Math.abs(lq.mean - 2.844)).toBeLessThan(Math.max(lq.halfWidth * 1.5, 0.15));
  });
});

describe('motor', () => {
  it('é reprodutível com a mesma semente', () => {
    const m = mmc(10, 8, 1, 5000, 0, 1);
    expect(runReplication(m, 1)).toEqual(runReplication(m, 1));
    expect(runReplication(m, 1).queues.Fila.waitingTime.mean).not.toBe(runReplication(m, 2).queues.Fila.waitingTime.mean);
  });

  it('o warm-up reinicia as estatísticas', () => {
    const m = mmc(10, 8, 1, 10000, 4000, 1);
    const r = runReplication(m, 1);
    expect(r.observedTime).toBe(6000);
    expect(r.entities.Cliente.out).toBeLessThan(800);
  });

  it('decisão por probabilidade divide nas proporções certas', () => {
    const m = mmc(1, 0.5, 1, 20000, 0, 1);
    m.blocks.splice(1, 0, { id: 'dec', type: 'decide', name: 'Dec', position: { x: 0, y: 0 }, mode: 'chance', branches: [{ port: 'a', label: 'A', probability: 0.3 }], elsePort: 'b' });
    m.blocks.push({ id: 'ra', type: 'record', name: 'RA', position: { x: 0, y: 0 }, statistic: 'A', kind: 'count' });
    m.connections = [
      { id: 'c1', from: 'a', fromPort: 'out', to: 'dec' },
      { id: 'c2', from: 'dec', fromPort: 'a', to: 'ra' },
      { id: 'c3', from: 'ra', fromPort: 'out', to: 'd' },
      { id: 'c4', from: 'dec', fromPort: 'b', to: 'p' },
      { id: 'c5', from: 'p', fromPort: 'out', to: 'd' },
    ];
    expect(validateModel(m)).toEqual([]);
    const r = runReplication(m, 1);
    const total = r.entities.Cliente.created;
    expect(r.records.A.count / total).toBeCloseTo(0.3, 1);
  });

  it('corre o exemplo da pizaria com todas as estatísticas', () => {
    const m = structuredClone(pizzaria) as Model;
    m.settings.runLength = 20000;
    m.settings.replications = 3;
    const rep = runSimulation(m);
    const titles = rep.sections.map((s) => s.title);
    expect(titles).toEqual(['Entidades', 'Filas de espera', 'Recursos', 'Registos', 'Estatísticas contínuas', 'Variáveis']);
    const uForno = row(rep, 'Recursos', 'Forno', 'Utilização').summary.mean;
    expect(uForno).toBeGreaterThan(30);
    expect(uForno).toBeLessThan(100);
    const between = row(rep, 'Registos', 'Tempo entre pizas', 'Tempo entre passagens (média)').summary.mean;
    expect(between).toBeGreaterThan(0);
    // Ninguém fica na fila do balcão com 5 ou mais (desistem). O nome da fila vem do bloco.
    const qBalcao = blockQueueName(m.blocks.find((b) => b.id === 'atend_bal')!)!;
    expect(row(rep, 'Filas de espera', qBalcao, 'Comprimento (média no tempo)').observedMax).toBeLessThanOrEqual(5);
  });
});
