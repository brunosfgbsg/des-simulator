import { describe, expect, it } from 'vitest';
import { defaultModel } from './factory';
import { migrateModel } from './migrate';
import { modelMode } from './types';
import type { Model } from './types';
import { defaultEventsModel } from './events';
import { DEMO_MODELS } from './examples/demos';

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

import { runEventsCheck } from '../run/eventsCheck';

describe('Verificar fluxo (acontecimentos)', () => {
  it('guarda a lista de acontecimentos futuros e os ficheiros depois de cada rotina', () => {
    const r = runEventsCheck(defaultModel('events'), 20);
    expect(r.error).toBeUndefined();
    expect(r.steps).toHaveLength(20);
    expect(r.steps[0].routineId).toBe('inicio');
    expect(r.steps[0].snap?.fel).toEqual([{ t: 0, eventId: 'chegada', entity: 0, newType: 'Entidade' }]);
    expect(r.steps[1].routineId).toBe('chegada');
    // Depois da 1.ª chegada: servidor ocupado pela entidade 1, fila vazia.
    expect(r.steps[1].snap?.files).toEqual({ Fila_Servidor: [], Recurso_Servidor: [1] });
    for (const s of r.steps) for (let i = 1; i < (s.snap?.fel.length ?? 0); i++) expect(s.snap!.fel[i].t).toBeGreaterThanOrEqual(s.snap!.fel[i - 1].t);
  });
});

describe('entidade atual e retirada (validação por caminho)', () => {
  const msgs = (m: Model) => validateModel(m).map((i) => i.message).join('\n');
  it('o modelo inicial e os exemplos não têm erros de entidades', () => {
    expect(validateModel(defaultEventsModel())).toEqual([]);
    for (const d of DEMO_MODELS) expect(validateModel(d.build())).toEqual([]);
  });
  it('usar a entidade retirada antes de um Remover dá erro', () => {
    const m = defaultEventsModel();
    const bad: Model = { ...m, blocks: m.blocks.map((b) => (b.id === 'livre' && b.type === 'decide' ? { ...b, entity: 'removed' } : b)) };
    expect(msgs(bad)).toMatch(/Servidor livre\?.*usa a entidade retirada/);
  });
  it('inserir a entidade atual depois de a eliminar dá erro', () => {
    const m = defaultEventsModel();
    const bad: Model = { ...m, blocks: m.blocks.map((b) => (b.id === 'ocupar_2' && b.type === 'evInsert' ? { ...b, entity: 'current' } : b)) };
    expect(msgs(bad)).toMatch(/Ocupar de novo.*já foi eliminada/);
  });
});
