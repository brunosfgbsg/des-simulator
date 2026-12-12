import { expect, it } from 'vitest';
import type { Model } from '../model/types';
import { runReplication } from './simulator';
it('acontecimentos no instante final ainda contam (lote de 2 em t = 90, serviço 10, fim em 100)', () => {
  const pos = { x: 0, y: 0 };
  const m: Model = {
    formatVersion: 1, name: 't',
    settings: { runLength: 100, warmUp: 0, replications: 1, seed: 1, confidenceLevel: 0.95, timeUnit: 'min' },
    resources: [{ id: 'R', name: 'R', capacity: 1 }], variables: [], attributes: [],
    blocks: [
      { id: 'a', type: 'create', name: 'C', position: pos, entityType: 'E', interarrival: { type: 'constant', value: 1000 }, firstArrival: 90, batchSize: 2, maxArrivals: 1 },
      { id: 'p', type: 'process', name: 'P', position: pos, action: 'seizeDelayRelease', resourceId: 'R', quantity: 1, duration: { type: 'constant', value: 10 }, queueName: 'Fila_P', queueDiscipline: 'FIFO' },
      { id: 'd', type: 'dispose', name: 'S', position: pos },
    ],
    connections: [{ id: 'c1', from: 'a', fromPort: 'out', to: 'p' }, { id: 'c2', from: 'p', fromPort: 'out', to: 'd' }],
  };
  const q = runReplication(m, 1).queues.Fila_P;
  expect(q.waitingTime.n).toBe(2);
  expect(q.waitingTime.mean).toBe(5);
  expect(q.waitingTime.min).toBe(0);
  expect(q.waitingTime.max).toBe(10);
  expect(q.length.mean).toBeCloseTo(0.1, 12);
});
