import { describe, expect, it } from 'vitest';
import pizzaria from './examples/pizzaria.json';
import type { Model } from './types';
import { queueNameFor, renameQueueInExpr, syncQueueNames } from './queues';
import { validateModel } from './validate';

describe('filas automáticas', () => {
  it('deriva o nome da fila do nome do bloco', () => {
    expect(queueNameFor('Cozer piza')).toBe('Fila_Cozer_piza');
    expect(queueNameFor('Atender ao balcão')).toBe('Fila_Atender_ao_balcao');
  });

  it('o exemplo já está sincronizado e válido', () => {
    const m = pizzaria as Model;
    expect(syncQueueNames(m)).toBe(m);
    expect(validateModel(m)).toEqual([]);
  });

  it('ao mudar o nome do bloco atualiza a fila e as expressões NEF', () => {
    const m = structuredClone(pizzaria) as Model;
    const coze = m.blocks.find((b) => b.id === 'coze')!;
    coze.name = 'Forno';
    const s = syncQueueNames(m);
    const b = s.blocks.find((x) => x.id === 'coze');
    expect(b && 'queueName' in b && b.queueName).toBe('Fila_Forno');
    expect(s.timeStatistics?.[0].expression).toBe('NRO(forno) + NEF(Fila_Forno)');
    expect(validateModel(s)).toEqual([]);
  });

  it('só substitui dentro de NEF(...)', () => {
    expect(renameQueueInExpr('NEF( A ) + A + NEF(AB)', 'A', 'B')).toBe('NEF( B ) + A + NEF(AB)');
  });
});
