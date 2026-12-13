import { describe, expect, it } from 'vitest';
import type { Model } from './types';
import pizzaria from './examples/pizzaria.json';
import { validateModel } from './validate';
import { runSimulation } from '../engine/runner';
import { runFlowCheck } from '../run/flowCheck';
import { migrateModel } from './migrate';
import {
  addEmptySubmodel,
  connectionLevel,
  deleteItems,
  flattenModel,
  groupIntoSubmodel,
  representative,
  ungroupSubmodel,
} from './submodels';

const base = () => migrateModel(structuredClone(pizzaria) as unknown as Model);
const quick = (m: Model): Model => ({ ...m, settings: { ...m.settings, runLength: 600, replications: 3 } });
const sortConns = (m: Model) =>
  m.connections.map((c) => `${c.from}:${c.fromPort}>${c.to}:${c.toPort ?? ''}`).sort();
const means = (m: Model) => runSimulation(quick(m), undefined, { series: false }).sections.flatMap((s) => s.rows.map((r) => `${r.key}=${r.summary.mean}`));

describe('submodelos', () => {
  it('agrupar não muda o modelo achatado nem os resultados', () => {
    const m = base();
    expect(validateModel(m)).toEqual([]);
    // agrupa os blocos do meio (nem os Criar nem os Eliminar)
    const middle = new Set(m.blocks.filter((b) => b.type !== 'create' && b.type !== 'dispose').map((b) => b.id));
    const g = groupIntoSubmodel(m, null, middle)!;
    expect(g).not.toBeNull();
    const sub = g.model.submodels!.find((s) => s.id === g.id)!;
    expect(sub.inputs.length).toBeGreaterThan(0);
    expect(sub.outputs.length).toBeGreaterThan(0);
    expect(validateModel(g.model)).toEqual([]);
    expect(sortConns(flattenModel(g.model))).toEqual(sortConns(m));
    expect(means(g.model)).toEqual(means(m));
  });

  it('submodelos dentro de submodelos e desagrupar', () => {
    const m = base();
    const ids = m.blocks.filter((b) => b.type !== 'create' && b.type !== 'dispose').map((b) => b.id);
    const outer = groupIntoSubmodel(m, null, new Set(ids))!;
    // dentro do primeiro, agrupa metade dos blocos
    const half = new Set(ids.slice(0, Math.ceil(ids.length / 2)));
    const inner = groupIntoSubmodel(outer.model, outer.id, half)!;
    expect(inner.model.submodels!.find((s) => s.id === inner.id)!.parent).toBe(outer.id);
    expect(validateModel(inner.model)).toEqual([]);
    expect(sortConns(flattenModel(inner.model))).toEqual(sortConns(m));
    // um bloco do submodelo de dentro é representado pelo de fora no nível principal
    expect(representative(inner.model, ids[0], null)).toBe(outer.id);
    expect(representative(inner.model, ids[0], outer.id)).toBe(inner.id);
    expect(representative(inner.model, ids[0], inner.id)).toBe(ids[0]);
    // todas as ligações ficam num nível que existe
    for (const c of inner.model.connections) {
      const l = connectionLevel(inner.model, c);
      expect(l === null || inner.model.submodels!.some((s) => s.id === l)).toBe(true);
    }
    // desagrupar tudo devolve as ligações originais
    const back = ungroupSubmodel(ungroupSubmodel(inner.model, inner.id), outer.id);
    expect(back.submodels).toEqual([]);
    expect(back.blocks.every((b) => !b.parent)).toBe(true);
    expect(sortConns(back)).toEqual(sortConns(m));
  });

  it('Verificar fluxo funciona com submodelos', () => {
    const m = base();
    const g = groupIntoSubmodel(m, null, new Set(m.blocks.filter((b) => b.type === 'process').map((b) => b.id)))!;
    const a = runFlowCheck(m);
    const b = runFlowCheck(g.model);
    expect(b.error).toBeUndefined();
    expect(b.steps).toEqual(a.steps);
  });

  it('avisa quando uma porta não continua', () => {
    const m = base();
    const g = groupIntoSubmodel(m, null, new Set(m.blocks.filter((b) => b.type === 'process').map((b) => b.id)))!;
    // apaga a ligação de dentro da entrada 1
    const broken = { ...g.model, connections: g.model.connections.filter((c) => !(c.from === g.id && c.fromPort === 'in1')) };
    const issues = validateModel(broken);
    expect(issues.some((i) => i.ref === g.id && /entrada/.test(i.message))).toBe(true);
    // e a de fora da saída 1
    const broken2 = { ...g.model, connections: g.model.connections.filter((c) => !(c.from === g.id && c.fromPort === 'out1')) };
    expect(validateModel(broken2).some((i) => i.ref === g.id && /saída/.test(i.message))).toBe(true);
  });

  it('apagar um submodelo apaga o conteúdo', () => {
    const m = base();
    const procs = m.blocks.filter((b) => b.type === 'process').map((b) => b.id);
    const g = groupIntoSubmodel(m, null, new Set(procs))!;
    const e = addEmptySubmodel(g.model, g.id, { x: 0, y: 0 });
    const d = deleteItems(e.model, new Set([g.id]));
    expect(d.submodels).toEqual([]);
    expect(d.blocks.some((b) => procs.includes(b.id))).toBe(false);
    expect(d.connections.some((c) => c.from === g.id || c.to === g.id)).toBe(false);
  });

  it('migrar limpa referências a submodelos inexistentes', () => {
    const m = base();
    const bad = { ...m, blocks: m.blocks.map((b, i) => (i === 0 ? { ...b, parent: 'nao_existe' } : b)) };
    expect(migrateModel(bad).blocks[0].parent).toBeUndefined();
  });
});

describe('submodelos no editor', () => {
  it('copiar e colar um submodelo copia o conteúdo com ids e nomes novos', async () => {
    const { copyBlocks, pasteClip } = await import('../editor/clipboard');
    const m = base();
    const procs = m.blocks.filter((b) => b.type === 'process').map((b) => b.id);
    const g = groupIntoSubmodel(m, null, new Set(procs))!;
    const clip = copyBlocks(g.model, new Set([g.id]))!;
    expect(clip.submodels!.length).toBe(1);
    expect(clip.blocks.length).toBe(procs.length);
    const r = pasteClip(g.model, clip, null);
    expect(r.ids.length).toBe(1);
    const copy = r.model.submodels!.find((s) => s.id === r.ids[0])!;
    expect(copy.name).toMatch(/cópia/);
    const inside = r.model.blocks.filter((b) => b.parent === copy.id);
    expect(inside.length).toBe(procs.length);
    // as ligações internas da cópia apontam para a cópia
    expect(r.model.connections.some((c) => c.from === copy.id && c.fromPort === 'in1' && inside.some((b) => b.id === c.to))).toBe(true);
    // a cópia não está ligada por fora; o resto continua válido exceto os avisos de portas soltas
    expect(validateModel(r.model).every((i) => i.ref !== g.id)).toBe(true);
  });

  it('alinhar dentro de um submodelo mexe só nesse nível', async () => {
    const { autoLayoutLevel } = await import('../editor/layout');
    const m = base();
    const procs = m.blocks.filter((b) => b.type === 'process').map((b) => b.id);
    const g = groupIntoSubmodel(m, null, new Set(procs))!;
    const laid = autoLayoutLevel(g.model, g.id);
    const outside = (x: Model) => x.blocks.filter((b) => !b.parent).map((b) => b.position);
    expect(outside(laid)).toEqual(outside(g.model));
    const sub = laid.submodels!.find((s) => s.id === g.id)!;
    expect(sub.inputs[0].position.x).toBeLessThan(Math.min(...laid.blocks.filter((b) => b.parent === g.id).map((b) => b.position.x)));
  });
});
