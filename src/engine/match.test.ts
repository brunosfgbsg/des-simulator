import { describe, expect, it } from 'vitest';
import type { Model } from '../model/types';
import { validateModel } from '../model/validate';
import { syncQueueNames } from '../model/queues';
import { runReplication } from './simulator';
import { runFlowCheck } from '../run/flowCheck';

/** A chega a cada 1 (10 entidades), B a cada 2 (5 entidades); Sincronizar junta uma de cada. */
function matchModel(byAttribute = false): Model {
  const pos = { x: 0, y: 0 };
  return {
    formatVersion: 1,
    name: 'Sincronizar',
    settings: { runLength: 100, warmUp: 0, replications: 1, seed: 1, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [],
    attributes: [{ name: 'cor', initial: 0 }],
    blocks: [
      { id: 'a', type: 'create', name: 'A', position: pos, entityType: 'A', interarrival: { type: 'constant', value: 1 }, firstArrival: 0, maxArrivals: 10 },
      { id: 'aa', type: 'assign', name: 'Cor A', position: pos, assignments: [{ target: 'attribute', name: 'cor', expression: 'if(TNOW % 2 == 0, 1, 2)' }] },
      { id: 'b', type: 'create', name: 'B', position: pos, entityType: 'B', interarrival: { type: 'constant', value: 2 }, firstArrival: 0, maxArrivals: 5 },
      { id: 'ba', type: 'assign', name: 'Cor B', position: pos, assignments: [{ target: 'attribute', name: 'cor', expression: '2' }] },
      { id: 'm', type: 'match', name: 'Juntar', position: pos, inputs: 2, matchBy: byAttribute ? 'attribute' : 'any', attribute: byAttribute ? 'cor' : undefined, queueName: 'Fila_Juntar' },
      { id: 'ra', type: 'record', name: 'Espera A', position: pos, statistic: 'EsperaA', kind: 'interval', since: 'createTime' },
      { id: 'rb', type: 'record', name: 'Espera B', position: pos, statistic: 'EsperaB', kind: 'interval', since: 'createTime' },
      { id: 'da', type: 'dispose', name: 'Saída A', position: pos },
      { id: 'db', type: 'dispose', name: 'Saída B', position: pos },
    ],
    connections: [
      { id: 'c1', from: 'a', fromPort: 'out', to: 'aa' },
      { id: 'c2', from: 'aa', fromPort: 'out', to: 'm', toPort: 'in1' },
      { id: 'c3', from: 'b', fromPort: 'out', to: 'ba' },
      { id: 'c4', from: 'ba', fromPort: 'out', to: 'm', toPort: 'in2' },
      { id: 'c5', from: 'm', fromPort: 'out1', to: 'ra' },
      { id: 'c6', from: 'm', fromPort: 'out2', to: 'rb' },
      { id: 'c7', from: 'ra', fromPort: 'out', to: 'da' },
      { id: 'c8', from: 'rb', fromPort: 'out', to: 'db' },
    ],
  };
}

describe('bloco Sincronizar', () => {
  it('modelo válido', () => {
    expect(validateModel(matchModel())).toEqual([]);
    expect(validateModel(matchModel(true))).toEqual([]);
  });

  it('junta uma entidade de cada entrada, pela ordem de chegada', () => {
    const r = runReplication(matchModel(), 1);
    // Par j: A chega em j, B em 2j → A espera j, B não espera.
    expect(r.records.EsperaA.n).toBe(5);
    expect(r.records.EsperaA.mean).toBeCloseTo(2, 9);
    expect(r.records.EsperaA.max).toBeCloseTo(4, 9);
    expect(r.records.EsperaB.mean).toBe(0);
    expect(r.queues.Fila_Juntar_1.length.final).toBe(5);
    expect(r.queues.Fila_Juntar_2.length.final).toBe(0);
    expect(r.entities.A.out).toBe(5);
    expect(r.entities.B.out).toBe(5);
  });

  it('por atributo: só junta entidades com o mesmo valor', () => {
    const r = runReplication(matchModel(true), 1);
    // B (cor 2) chega em 0,2,…,8 e espera pela A seguinte de cor 2 (instantes ímpares).
    expect(r.records.EsperaB.n).toBe(5);
    expect(r.records.EsperaB.mean).toBeCloseTo(1, 9);
    expect(r.records.EsperaA.mean).toBe(0);
    expect(r.queues.Fila_Juntar_1.length.final).toBe(5); // as A de cor 1 ficam à espera
  });

  it('valida entradas por ligar e atributo em falta', () => {
    const m = matchModel(true);
    m.connections = m.connections.filter((c) => c.id !== 'c4');
    (m.blocks.find((b) => b.id === 'm') as Extract<Model['blocks'][number], { type: 'match' }>).attribute = undefined;
    const msgs = validateModel(m).map((i) => i.message).join('\n');
    expect(msgs).toMatch(/entrada 2 não está ligada/);
    expect(msgs).toMatch(/escolha o atributo/);
  });

  it('mudar o nome do bloco muda o nome das filas nas expressões', () => {
    const m = matchModel();
    m.timeStatistics = [{ name: 'Espera', expression: 'NEF(Fila_Juntar_1) + TMF(Fila_Juntar_2)' }];
    m.blocks = m.blocks.map((b) => (b.id === 'm' ? { ...b, name: 'Montagem' } : b));
    const s = syncQueueNames(m);
    expect(s.timeStatistics![0].expression).toBe('NEF(Fila_Montagem_1) + TMF(Fila_Montagem_2)');
    expect(validateModel(s)).toEqual([]);
  });

  it('o verificar fluxo explica a sincronização', () => {
    const f = runFlowCheck(matchModel(), 10);
    expect(f.steps.some((e) => e.kind === 'leaveQueue' && /sincronizada/.test(e.text))).toBe(true);
  });

  describe('juntar num grupo', () => {
    const grouped = (temporary: boolean): Model => {
      const m = matchModel();
      m.blocks = m.blocks.map((b) => (b.id === 'm' ? { ...b, group: true, groupTemporary: temporary } : b));
      m.connections = m.connections.filter((c) => c.id !== 'c6' && c.id !== 'c8');
      m.blocks = m.blocks.filter((b) => b.id !== 'rb' && b.id !== 'db');
      if (temporary) {
        m.blocks.push({ id: 'sp', type: 'separate', name: 'Separar', position: { x: 0, y: 0 }, mode: 'split' });
        m.connections = m.connections.map((c) => (c.id === 'c5' ? { ...c, to: 'sp' } : c));
        m.connections.push({ id: 'c9', from: 'sp', fromPort: 'out', to: 'ra' });
      }
      return m;
    };
    it('temporário: o grupo sai pela saída 1 e o Separar devolve as entidades', () => {
      const m = grouped(true);
      expect(validateModel(m)).toEqual([]);
      const r = runReplication(m, 1);
      // 5 pares: A espera j, B não espera → média (0+1+2+3+4)/10.
      expect(r.records.EsperaA.n).toBe(10);
      expect(r.records.EsperaA.mean).toBeCloseTo(1, 9);
      expect(r.entities.A.out).toBe(5);
      expect(r.entities.B.out).toBe(5);
    });
    it('permanente: só segue a entidade da entrada 1', () => {
      const m = grouped(false);
      expect(validateModel(m)).toEqual([]);
      const r = runReplication(m, 1);
      expect(r.records.EsperaA.n).toBe(5);
      expect(r.records.EsperaA.mean).toBeCloseTo(2, 9);
      expect(r.entities.B.out).toBe(5);
    });
  });
});
