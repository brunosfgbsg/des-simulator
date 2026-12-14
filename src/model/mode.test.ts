import { describe, expect, it } from 'vitest';
import { defaultModel } from './factory';
import { migrateModel } from './migrate';
import { modelMode } from './types';

describe('modo de simulação', () => {
  it('modelos antigos sem modo passam a Fluxo do Processo', () => {
    const { mode: _omit, ...old } = defaultModel();
    expect(modelMode(old as { mode?: undefined })).toBe('process');
    expect(migrateModel(old).mode).toBe('process');
  });
  it('o modo Planeamento de Acontecimentos mantém-se ao migrar', () => {
    const m = defaultModel('events');
    expect(m.mode).toBe('events');
    expect(migrateModel(m).mode).toBe('events');
  });
});
