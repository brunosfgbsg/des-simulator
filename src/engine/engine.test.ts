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

/** Portão: entidades chegam de 1 em 1 (t = 0..9) e ficam retidas até um "abridor" pôr Aberto = 1 em t = 5. */
function gate(afterHold: { name: string; expression: string }[] = []): Model {
  const pos = { x: 0, y: 0 };
  return {
    formatVersion: 1,
    name: 'Portão',
    settings: { runLength: 100, warmUp: 0, replications: 1, seed: 1, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [{ name: 'Aberto', initial: 0 }],
    attributes: [],
    blocks: [
      { id: 'a', type: 'create', name: 'Chegadas', position: pos, entityType: 'Cliente', interarrival: { type: 'constant', value: 1 }, firstArrival: 0, maxArrivals: 10 },
      { id: 'h', type: 'hold', name: 'Portao', position: pos, condition: 'Aberto == 1', queueName: 'Fila_Portao', queueDiscipline: 'FIFO' },
      { id: 's', type: 'assign', name: 'Depois', position: pos, assignments: afterHold.map((x) => ({ target: 'variable' as const, ...x })) },
      { id: 'r', type: 'record', name: 'Espera', position: pos, statistic: 'Espera', kind: 'interval', since: 'createTime' },
      { id: 'd', type: 'dispose', name: 'Saída', position: pos },
      { id: 'o', type: 'create', name: 'Abridor', position: pos, entityType: 'Abridor', interarrival: { type: 'constant', value: 1 }, firstArrival: 5.5, maxArrivals: 1 },
      { id: 'oa', type: 'assign', name: 'Abrir', position: pos, assignments: [{ target: 'variable', name: 'Aberto', expression: '1' }] },
      { id: 'od', type: 'dispose', name: 'Fim', position: pos },
    ],
    connections: [
      { id: 'c1', from: 'a', fromPort: 'out', to: 'h' },
      { id: 'c2', from: 'h', fromPort: 'out', to: afterHold.length ? 's' : 'r' },
      { id: 'c3', from: 's', fromPort: 'out', to: 'r' },
      { id: 'c4', from: 'r', fromPort: 'out', to: 'd' },
      { id: 'c5', from: 'o', fromPort: 'out', to: 'oa' },
      { id: 'c6', from: 'oa', fromPort: 'out', to: 'od' },
    ],
  };
}

describe('bloco Reter', () => {
  it('retém até a condição ser verdadeira', () => {
    const m = gate();
    expect(validateModel(m).filter((i) => !i.message.includes('Depois'))).toEqual([]);
    const r = runReplication(m, 1);
    // t = 0..5 esperam até 5,5; t = 6..9 passam logo.
    expect(r.records.Espera.n).toBe(10);
    expect(r.records.Espera.mean).toBeCloseTo((5.5 + 4.5 + 3.5 + 2.5 + 1.5 + 0.5) / 10, 9);
    expect(r.queues.Fila_Portao.waitingTime.max).toBeCloseTo(5.5, 9);
  });
  it('deixa passar uma de cada vez, testando a condição antes de cada uma', () => {
    // Depois de passar, cada entidade fecha o portão: só uma passa.
    const r = runReplication(gate([{ name: 'Aberto', expression: '0' }]), 1);
    expect(r.records.Espera.n).toBe(1);
    expect(r.queues.Fila_Portao.length.final).toBe(9);
  });
});

describe('verificar fluxo', () => {
  it('regista o percurso das entidades com as verificações', async () => {
    const { runFlowCheck } = await import('../run/flowCheck');
    const res = runFlowCheck(pizzaria as Model, 15);
    expect(res.error).toBeUndefined();
    const ids = new Set(res.steps.map((s) => s.entity));
    expect(ids.size).toBe(15);
    const decide = res.steps.find((s) => s.kind === 'decide' && s.details?.some((d) => d.includes('NEF(')));
    expect(decide?.details?.[0]).toMatch(/→ (VERDADEIRO|FALSO)/);
    expect(res.steps.some((s) => s.kind === 'dispose')).toBe(true);
    // O tempo nunca anda para trás.
    for (let i = 1; i < res.steps.length; i++) expect(res.steps[i].t).toBeGreaterThanOrEqual(res.steps[i - 1].t);
  });
  it('mostra o erro quando uma saída não está ligada', async () => {
    const { runFlowCheck } = await import('../run/flowCheck');
    const m = gate();
    m.connections = m.connections.filter((c) => c.id !== 'c4');
    const res = runFlowCheck(m);
    expect(res.error).toMatch(/não está ligada/);
    expect(res.steps.length).toBeGreaterThan(0);
  });
});

describe('funções estatísticas nas expressões', () => {
  it('TMF, TXF, NXF, NTF, NMO, TUR coincidem com os resultados no fim', () => {
    const m = mmc(10, 8, 1, 5000, 0, 1);
    m.variables = [{ name: 'X', initial: 0 }];
    m.timeStatistics = [];
    // Regista no fim de cada serviço o valor das funções; a última observação = valor final.
    const fns = ['TMF(Fila)', 'TXF(Fila)', 'NXF(Fila)', 'NTF(Fila)', 'NMO(srv)', 'TUR(srv)', 'NMF(Fila)', 'NXO(srv)'];
    m.blocks.splice(2, 0, ...fns.map((f, i) => ({ id: `r${i}`, type: 'record' as const, name: `R${i}`, position: { x: 0, y: 0 }, statistic: f, kind: 'expression' as const, expression: f })));
    m.connections = [
      { id: 'c1', from: 'a', fromPort: 'out', to: 'p' },
      { id: 'c2', from: 'p', fromPort: 'out', to: 'r0' },
      ...fns.slice(1).map((_, i) => ({ id: `cr${i}`, from: `r${i}`, fromPort: 'out', to: `r${i + 1}` })),
      { id: 'cz', from: `r${fns.length - 1}`, fromPort: 'out', to: 'd' },
    ];
    expect(validateModel(m)).toEqual([]);
    const r = runReplication(m, 1);
    const q = r.queues.Fila;
    expect(r.records['TXF(Fila)'].max).toBeCloseTo(q.waitingTime.max, 6);
    expect(r.records['NXF(Fila)'].max).toBe(q.length.max);
    expect(r.records['NTF(Fila)'].max).toBe(q.entered);
    expect(r.records['NXO(srv)'].max).toBe(1);
    const tur = r.records['TUR(srv)'];
    expect(tur.min).toBeGreaterThanOrEqual(0);
    expect(tur.max).toBeLessThanOrEqual(1);
    expect(r.records['TMF(Fila)'].mean).toBeGreaterThan(0);
  });
});

describe('bloco Reter com várias entidades a libertar', () => {
  it('liberta N de uma vez, mesmo que a condição deixe de ser verdadeira', () => {
    // Depois de passar, cada entidade fecha o portão; com N = 4 saem 4.
    const m = gate([{ name: 'Aberto', expression: '0' }]);
    (m.blocks.find((b) => b.id === 'h') as { releaseCount?: string }).releaseCount = '4';
    const r = runReplication(m, 1);
    expect(r.records.Espera.n).toBe(4);
    expect(r.queues.Fila_Portao.length.final).toBe(6);
  });
  it('se N for maior que a fila, saem todas as da fila', () => {
    const m = gate([{ name: 'Aberto', expression: '0' }]);
    (m.blocks.find((b) => b.id === 'h') as { releaseCount?: string }).releaseCount = '50';
    const r = runReplication(m, 1);
    // Em t = 5,5 estão 6 na fila e saem todas; as seguintes encontram o portão fechado.
    expect(r.records.Espera.n).toBe(6);
    expect(r.queues.Fila_Portao.length.final).toBe(4);
  });
});

describe('séries no tempo (gráficos)', () => {
  it('as médias por intervalo batem com a média no tempo global', () => {
    const m = mmc(10, 8, 1, 10000, 0, 2);
    const rep = runSimulation(m);
    const s = rep.series!;
    expect(s.times.length).toBe(200);
    expect(s.binWidth).toBe(50);
    const q = s.items.find((i) => i.kind === 'queue')!;
    const lq = row(rep, 'Filas de espera', 'Fila', 'Comprimento (média no tempo)').perReplication;
    for (let r = 0; r < 2; r++) {
      const avg = q.perReplication[r].reduce((a, b) => a + b, 0) / 200;
      expect(avg).toBeCloseTo(lq[r], 9);
    }
    const res = s.items.find((i) => i.kind === 'resource')!;
    expect(res.label).toBe('Servidor');
    expect(Math.max(...res.perReplication[0])).toBeLessThanOrEqual(1);
    expect(rep.raw[0]).not.toHaveProperty('series');
  });
});

/** Entidades chegam em t = 0..9 a um Reter em modo sinal; em t = 5,5 um "abridor" passa por um Sinal. */
function signalModel(limit = '', holdSignal = '1', signal = '1'): Model {
  const m = gate();
  const h = m.blocks.find((b) => b.id === 'h') as Extract<Model['blocks'][number], { type: 'hold' }>;
  h.mode = 'signal';
  h.signal = holdSignal;
  m.attributes = [{ name: 'tipo', initial: 0 }];
  m.blocks.push(
    { id: 'sg', type: 'signal', name: 'Sinal', position: { x: 0, y: 0 }, signal, limit },
    { id: 'ta', type: 'assign', name: 'Tipo', position: { x: 0, y: 0 }, assignments: [{ target: 'attribute', name: 'tipo', expression: 'if(TNOW % 2 == 0, 2, 1)' }] },
  );
  m.connections = m.connections.map((c) => (c.id === 'c5' ? { ...c, to: 'sg' } : c.id === 'c1' ? { ...c, to: 'ta' } : c));
  m.connections.push({ id: 'c7', from: 'sg', fromPort: 'out', to: 'oa' }, { id: 'c8', from: 'ta', fromPort: 'out', to: 'h' });
  return m;
}

describe('Reter por sinal e bloco Sinal', () => {
  it('o sinal liberta todas as que esperam', () => {
    const m = signalModel();
    expect(validateModel(m).filter((i) => i.ref !== 's')).toEqual([]);
    const r = runReplication(m, 1);
    expect(r.records.Espera.n).toBe(6);
    expect(r.records.Espera.max).toBeCloseTo(5.5, 9);
    expect(r.queues.Fila_Portao.length.final).toBe(4);
  });
  it('o limite restringe quantas saem', () => {
    const r = runReplication(signalModel('2'), 1);
    expect(r.records.Espera.n).toBe(2);
    expect(r.queues.Fila_Portao.length.final).toBe(8);
  });
  it('só saem as que esperam pelo código enviado', () => {
    // t par → tipo 2; em t = 5,5 esperam t = 0..5, das quais 0, 2, 4 têm tipo 2.
    const r = runReplication(signalModel('', 'tipo', '2'), 1);
    expect(r.records.Espera.n).toBe(3);
  });
});

describe('Reter por tempo máximo de espera', () => {
  const timed = (maxWait: string, releaseCount = '1'): Model => {
    const m = gate();
    m.blocks = m.blocks.map((b) => (b.type === 'hold' ? { ...b, mode: 'time' as const, maxWait, releaseCount } : b));
    return m;
  };
  it('cada entidade sai quando acaba o seu tempo', () => {
    const r = runReplication(timed('3'), 1);
    expect(r.records.Espera.n).toBe(10);
    expect(r.records.Espera.mean).toBeCloseTo(3, 9);
    expect(r.records.Espera.min).toBeCloseTo(3, 9);
  });
  it('com 2 a libertar sai também a seguinte da fila', () => {
    // 0 sai em 3 com a 1 (espera 2); 2 sai em 5 com a 3; ... → média 2,5.
    const r = runReplication(timed('3', '2'), 1);
    expect(r.records.Espera.n).toBe(10);
    expect(r.records.Espera.mean).toBeCloseTo(2.5, 9);
  });
  it('valida o tempo em falta', () => {
    expect(validateModel(timed('')).map((i) => i.message).join()).toMatch(/falta o tempo máximo de espera/);
  });
});
