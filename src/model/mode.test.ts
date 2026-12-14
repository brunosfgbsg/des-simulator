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

import { validateModel } from './validate';

describe('validação do Planeamento de Acontecimentos', () => {
  it('o modelo inicial é válido', () => {
    expect(validateModel(defaultModel('events'))).toEqual([]);
  });
  it('blocos de um modo não são aceites no outro', () => {
    const ev = defaultModel('events');
    const pr = defaultModel('process');
    expect(validateModel({ ...pr, blocks: [...pr.blocks, ev.blocks[0]] }).length).toBeGreaterThan(0);
    expect(validateModel({ ...ev, blocks: [...ev.blocks, pr.blocks[1]] }).some((i) => i.message.includes('não existe no modo'))).toBe(true);
  });
  it('ligações entre rotinas diferentes e ficheiros inexistentes dão erro', () => {
    const ev = defaultModel('events');
    const bad = {
      ...ev,
      connections: [...ev.connections, { id: 'x', from: 'planear_fim_1', fromPort: 'out', to: 'sair' }],
      blocks: ev.blocks.map((b) => (b.id === 'ins_fila' ? { ...b, file: 'Nada' } : b)),
    };
    const msgs = validateModel(bad).map((i) => i.message).join('\n');
    expect(msgs).toContain('rotinas diferentes');
    expect(msgs).toContain('"Nada" não existe');
  });
  it('NAF e NEF de ficheiros são aceites; recursos não', () => {
    const ev = defaultModel('events');
    const withExpr = (c: string) => ({ ...ev, blocks: ev.blocks.map((b) => (b.id === 'livre' && b.type === 'decide' ? { ...b, branches: [{ ...b.branches[0], condition: c }] } : b)) });
    expect(validateModel(withExpr('NAF(Fim_de_servico) == 0 and NEF(Fila_Servidor) > 0'))).toEqual([]);
    expect(validateModel(withExpr('NRL(Servidor) > 0')).length).toBeGreaterThan(0);
  });
});
