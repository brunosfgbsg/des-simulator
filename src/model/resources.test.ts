import { describe, expect, it } from 'vitest';
import type { Model } from './types';
import pizzaria from './examples/pizzaria.json';
import { migrateModel } from './migrate';
import { resourceIdFor, syncResourceIds } from './resources';
import { validateModel } from './validate';

describe('identificador dos recursos', () => {
  it('deriva do nome', () => {
    expect(resourceIdFor('Forno a lenha')).toBe('Forno_a_lenha');
    expect(resourceIdFor('Balcão')).toBe('Balcao');
    expect(resourceIdFor('2 fornos')).toBe('R_2_fornos');
  });
  it('renomeia blocos e expressões e mantém o modelo válido', () => {
    const m = migrateModel(structuredClone(pizzaria) as Model);
    expect(validateModel(m)).toEqual([]);
    expect(m.resources.map((r) => r.id)).toEqual(m.resources.map((r) => resourceIdFor(r.name)));
    const forno = m.resources.find((r) => r.name === 'Forno')!;
    const renamed = syncResourceIds({
      ...m,
      resources: m.resources.map((r) => (r === forno ? { ...r, name: 'Forno a lenha' } : r)),
      variables: [...m.variables, { name: 'z', initial: 0 }],
      timeStatistics: [...(m.timeStatistics ?? []), { name: 'livres', expression: 'NRL(Forno) + TUR( Forno ) + NRO(Fornos)' }],
    });
    expect(renamed.resources.some((r) => r.id === 'Forno_a_lenha')).toBe(true);
    expect(renamed.blocks.some((b) => 'resourceId' in b && b.resourceId === 'Forno')).toBe(false);
    expect(renamed.timeStatistics!.at(-1)!.expression).toBe('NRL(Forno_a_lenha) + TUR( Forno_a_lenha ) + NRO(Fornos)');
  });
  it('nomes repetidos dão identificadores únicos', () => {
    const m = syncResourceIds({ ...(structuredClone(pizzaria) as Model), resources: [{ id: 'a', name: 'X', capacity: 1 }, { id: 'b', name: 'X', capacity: 1 }] });
    expect(m.resources.map((r) => r.id)).toEqual(['X', 'X_2']);
  });
});

describe('modelo por omissão', () => {
  it('é válido e já está sincronizado', async () => {
    const { defaultModel } = await import('./factory');
    const m = defaultModel();
    expect(validateModel(m)).toEqual([]);
    expect(migrateModel(structuredClone(m))).toEqual(m);
    expect(m.settings.runLength).toBe(1440);
    expect(m.settings.replications).toBe(10);
  });
});
