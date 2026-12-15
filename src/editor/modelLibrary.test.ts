import { beforeEach, describe, expect, it } from 'vitest';
import { defaultModel } from '../model/factory';

const store = new Map<string, string>();
(globalThis as { localStorage?: Storage }).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => void store.set(k, v),
  removeItem: (k: string) => void store.delete(k),
  clear: () => store.clear(),
  key: () => null,
  length: 0,
} as Storage;

const lib = await import('./modelLibrary');

describe('sincronização da biblioteca por ficheiro', () => {
  beforeEach(() => store.clear());

  it('acrescenta modelos novos, atualiza os mais recentes e mantém os alterados aqui', () => {
    const a = { ...defaultModel(), name: 'A' };
    const b = { ...defaultModel(), name: 'B' };
    lib.saveToLibrary('a', a, 100);
    lib.saveToLibrary('b', b, 300);
    const file = {
      ...lib.exportLibrary(),
      models: [
        { id: 'a', updated: 200, model: { ...a, name: 'A no iPad' } },
        { id: 'b', updated: 250, model: { ...b, name: 'B antigo' } },
        { id: 'c', updated: 50, model: { ...a, name: 'C' } },
      ],
    };
    expect(lib.isLibraryFile(JSON.parse(JSON.stringify(file)))).toBe(true);
    const r = lib.mergeLibrary(file);
    expect(r.added).toEqual(['c']);
    expect(r.updated).toEqual(['a']);
    expect(r.newerHere).toEqual(['B']);
    expect(lib.loadFromLibrary('a')?.name).toBe('A no iPad');
    expect(lib.loadFromLibrary('b')?.name).toBe('B');
    expect(lib.listModels().find((e) => e.id === 'a')?.updated).toBe(200);
    // importar de novo não muda nada
    const r2 = lib.mergeLibrary(file);
    expect(r2.added.length + r2.updated.length).toBe(0);
  });

  it('gravar o mesmo conteúdo não altera a data', () => {
    const a = defaultModel();
    lib.saveToLibrary('a', a, 100);
    lib.saveToLibrary('a', a);
    expect(lib.listModels()[0].updated).toBe(100);
  });

  it('ao regravar o ficheiro mantém os modelos que só lá estão e a versão mais recente', () => {
    const a = { ...defaultModel(), name: 'A' };
    lib.saveToLibrary('a', a, 300);
    lib.saveToLibrary('b', { ...a, name: 'B' }, 100);
    const existing = {
      ...lib.exportLibrary(),
      models: [
        { id: 'a', updated: 200, model: { ...a, name: 'A antigo' } },
        { id: 'b', updated: 150, model: { ...a, name: 'B no iPad' } },
        { id: 'c', updated: 50, model: { ...a, name: 'C do iPad' } },
      ],
    };
    const { file, keptFromFile } = lib.libraryUnion(existing);
    const names = Object.fromEntries(file.models.map((e) => [e.id, e.model.name]));
    expect(names).toEqual({ a: 'A', b: 'B no iPad', c: 'C do iPad' });
    expect(keptFromFile).toBe(1);
    expect(lib.libraryUnion(null).file.models.length).toBe(2);
  });
});
