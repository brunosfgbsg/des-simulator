import { describe, expect, it } from 'vitest';
import type { Block, Connection, Model } from '../model/types';
import { validateModel } from '../model/validate';
import { runReplication } from './simulator';
import { runFlowCheck } from '../run/flowCheck';

const pos = { x: 0, y: 0 };
function model(blocks: Block[], connections: Connection[]): Model {
  return {
    formatVersion: 1,
    name: 'Lotes',
    settings: { runLength: 100, warmUp: 0, replications: 1, seed: 1, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [],
    variables: [],
    attributes: [{ name: 'cor', initial: 0 }],
    blocks,
    connections,
  };
}
const create: Block = { id: 'a', type: 'create', name: 'Chegadas', position: pos, entityType: 'Peça', interarrival: { type: 'constant', value: 1 }, firstArrival: 0, maxArrivals: 9 };
const batch = (temporary: boolean, extra: Partial<Extract<Block, { type: 'batch' }>> = {}): Block => ({
  id: 'j', type: 'batch', name: 'Juntar', position: pos, size: '3', groupBy: 'any', temporary, queueName: 'Fila_Juntar', queueDiscipline: 'FIFO', ...extra,
});
const delay: Block = { id: 'w', type: 'delay', name: 'Transporte', position: pos, duration: { type: 'constant', value: 5 } };
const rec: Block = { id: 'r', type: 'record', name: 'Tempo', position: pos, statistic: 'Tempo', kind: 'interval', since: 'createTime' };
const out: Block = { id: 'd', type: 'dispose', name: 'Saída', position: pos };
const c = (id: string, from: string, to: string, fromPort = 'out'): Connection => ({ id, from, fromPort, to });

describe('blocos Juntar e Separar', () => {
  it('lote temporário: junta 3, transporta e separa', () => {
    const m = model(
      [create, batch(true), delay, { id: 's', type: 'separate', name: 'Separar', position: pos, mode: 'split' }, rec, out],
      [c('1', 'a', 'j'), c('2', 'j', 'w'), c('3', 'w', 's'), c('4', 's', 'r'), c('5', 'r', 'd')],
    );
    expect(validateModel(m)).toEqual([]);
    const r = runReplication(m, 1);
    // Lotes em t = 2, 5, 8; esperas 2, 1, 0 + transporte 5 → média 6.
    expect(r.records.Tempo.n).toBe(9);
    expect(r.records.Tempo.mean).toBeCloseTo(6, 9);
    expect(r.records.Tempo.max).toBeCloseTo(7, 9);
    expect(r.entities['Peça'].out).toBe(9);
    expect(r.queues.Fila_Juntar.waitingTime.mean).toBeCloseTo(1, 9);
    expect(r.entities['Peça'].wip.final).toBe(0);
  });

  it('lote permanente: só o representante continua', () => {
    const m = model([create, batch(false), delay, rec, out], [c('1', 'a', 'j'), c('2', 'j', 'w'), c('3', 'w', 'r'), c('4', 'r', 'd')]);
    expect(validateModel(m)).toEqual([]);
    const r = runReplication(m, 1);
    expect(r.records.Tempo.n).toBe(3);
    expect(r.records.Tempo.mean).toBeCloseTo(7, 9); // representante = a primeira, espera 2 + 5
    expect(r.entities['Peça'].out).toBe(9);
    expect(r.entities['Peça'].wip.final).toBe(0);
  });

  it('lote temporário que sai sem separar leva as entidades', () => {
    const m = model([create, batch(true), out], [c('1', 'a', 'j'), c('2', 'j', 'd')]);
    const r = runReplication(m, 1);
    expect(r.entities['Peça'].out).toBe(9);
    expect(r.entities['Peça'].wip.final).toBe(0);
  });

  it('por atributo: só junta entidades com o mesmo valor', () => {
    const m = model(
      [
        create,
        { id: 'cor', type: 'assign', name: 'Cor', position: pos, assignments: [{ target: 'attribute', name: 'cor', expression: 'if(TNOW % 2 == 0, 1, 2)' }] },
        batch(true, { size: '2', groupBy: 'attribute', attribute: 'cor' }),
        { id: 's', type: 'separate', name: 'Separar', position: pos, mode: 'split' },
        rec,
        out,
      ],
      [c('1', 'a', 'cor'), c('2', 'cor', 'j'), c('3', 'j', 's'), c('4', 's', 'r'), c('5', 'r', 'd')],
    );
    expect(validateModel(m)).toEqual([]);
    const r = runReplication(m, 1);
    // pares {0,2},{1,3},{4,6},{5,7}; a 8 fica à espera. Cada uma espera 2 ou 0.
    expect(r.records.Tempo.n).toBe(8);
    expect(r.records.Tempo.mean).toBeCloseTo(1, 9);
    expect(r.queues.Fila_Juntar.length.final).toBe(1);
  });

  it('duplicar: cria cópias que saem pela saída Cópias', () => {
    const m = model(
      [
        { ...create, maxArrivals: 5 } as Block,
        { id: 's', type: 'separate', name: 'Duplicar', position: pos, mode: 'duplicate', copies: '2' },
        rec,
        out,
        { id: 'd2', type: 'dispose', name: 'Original', position: pos },
      ],
      [c('1', 'a', 's'), c('2', 's', 'd2'), c('3', 's', 'r', 'dup'), c('4', 'r', 'd')],
    );
    expect(validateModel(m)).toEqual([]);
    const r = runReplication(m, 1);
    expect(r.entities['Peça'].created).toBe(15);
    expect(r.entities['Peça'].out).toBe(15);
    expect(r.records.Tempo.n).toBe(10);
  });

  it('verificar fluxo mostra o lote', () => {
    const m = model([create, batch(true), delay, { id: 's', type: 'separate', name: 'Separar', position: pos, mode: 'split' }, out], [c('1', 'a', 'j'), c('2', 'j', 'w'), c('3', 'w', 's'), c('4', 's', 'd')]);
    const f = runFlowCheck(m, 9);
    expect(f.steps.some((e) => e.kind === 'batch')).toBe(true);
    expect(f.steps.some((e) => e.kind === 'unbatch' && /desfaz o lote: saem 3/.test(e.text))).toBe(true);
  });
});
