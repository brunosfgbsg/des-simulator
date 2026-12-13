import type { Block, Model, Position } from '../model/types';
import { connectionLevel, connectionNodes, findSubmodel, portNodeId, type Level } from '../model/submodels';
import { outputPorts } from '../model/types';

const COL_W = 240;
const ROW_H = 120;

/**
 * Alinhamento automático do fluxograma em colunas, da esquerda para a
 * direita: cada bloco fica uma coluna à direita do bloco que o alimenta
 * (ignorando ciclos). Dentro de cada coluna a ordem segue a média das
 * posições dos predecessores, para reduzir cruzamentos.
 */
export function autoLayout(m: Model, only?: Set<string>): Model {
  const blocks = only ? m.blocks.filter((b) => only.has(b.id)) : m.blocks;
  if (blocks.length === 0) return m;
  const ids = new Set(blocks.map((b) => b.id));
  const byId = new Map(blocks.map((b) => [b.id, b]));
  const portIndex = (fromId: string, port: string) => {
    const b = byId.get(fromId);
    return b ? outputPorts(b).indexOf(port) : 0;
  };
  const succ = new Map<string, { to: string; order: number }[]>();
  const preds = new Map<string, string[]>();
  for (const c of m.connections) {
    if (!ids.has(c.from) || !ids.has(c.to)) continue;
    succ.set(c.from, [...(succ.get(c.from) ?? []), { to: c.to, order: portIndex(c.from, c.fromPort) }]);
    preds.set(c.to, [...(preds.get(c.to) ?? []), c.from]);
  }
  for (const list of succ.values()) list.sort((a, b) => a.order - b.order);

  // Arestas de retorno (ciclos) por DFS a partir das raízes.
  const roots = blocks.filter((b) => b.type === 'create' || !(preds.get(b.id)?.length)).map((b) => b.id);
  const back = new Set<string>();
  const state = new Map<string, 1 | 2>();
  const dfs = (id: string) => {
    state.set(id, 1);
    for (const { to } of succ.get(id) ?? []) {
      const s = state.get(to);
      if (s === 1) back.add(`${id}>${to}`);
      else if (!s) dfs(to);
    }
    state.set(id, 2);
  };
  for (const r of roots) if (!state.has(r)) dfs(r);
  for (const b of blocks) if (!state.has(b.id)) dfs(b.id);

  // Coluna = caminho mais longo desde uma raiz (sem arestas de retorno).
  const col = new Map<string, number>();
  const order: string[] = [];
  const indeg = new Map<string, number>(blocks.map((b) => [b.id, 0]));
  for (const [from, list] of succ) for (const { to } of list) if (!back.has(`${from}>${to}`)) indeg.set(to, indeg.get(to)! + 1);
  const queue = blocks.filter((b) => indeg.get(b.id) === 0).map((b) => b.id);
  for (const id of queue) col.set(id, 0);
  while (queue.length) {
    const id = queue.shift()!;
    order.push(id);
    for (const { to } of succ.get(id) ?? []) {
      if (back.has(`${id}>${to}`)) continue;
      col.set(to, Math.max(col.get(to) ?? 0, col.get(id)! + 1));
      indeg.set(to, indeg.get(to)! - 1);
      if (indeg.get(to) === 0) queue.push(to);
    }
  }

  // Ordem dentro de cada coluna.
  const columns = new Map<number, string[]>();
  for (const id of order) columns.set(col.get(id)!, [...(columns.get(col.get(id)!) ?? []), id]);
  const row = new Map<string, number>();
  const maxCol = Math.max(...columns.keys());
  for (let c = 0; c <= maxCol; c++) {
    const list = columns.get(c) ?? [];
    const key = (id: string) => {
      const ps = (preds.get(id) ?? []).filter((p) => row.has(p));
      if (!ps.length) return list.indexOf(id) - 1000;
      // ramos de um Decidir ficam pela ordem das saídas
      const sub = ps.map((p) => row.get(p)! + ((succ.get(p) ?? []).findIndex((s) => s.to === id) * 0.01));
      return sub.reduce((a, b) => a + b, 0) / sub.length;
    };
    const keys = new Map(list.map((id) => [id, key(id)]));
    list.sort((a, b) => keys.get(a)! - keys.get(b)!);
    // aproxima cada bloco da linha do seu predecessor, sem sobreposições
    let next = 0;
    for (const id of list) {
      const k = keys.get(id)!;
      const want = k < -500 ? next : Math.max(next, Math.round(k));
      row.set(id, want);
      next = want + 1;
    }
  }

  const x0 = Math.min(...blocks.map((b) => b.position.x));
  const y0 = Math.min(...blocks.map((b) => b.position.y));
  return {
    ...m,
    blocks: m.blocks.map((b) => (ids.has(b.id) ? { ...b, position: { x: x0 + col.get(b.id)! * COL_W, y: y0 + row.get(b.id)! * ROW_H } } : b)),
  };
}

/**
 * Alinha os nós de um nível do editor: blocos e submodelos desse nível e, dentro
 * de um submodelo, os seus pontos de entrada (à esquerda) e saída (à direita).
 */
export function autoLayoutLevel(m: Model, level: Level, only?: Set<string>): Model {
  if (!m.submodels?.length) return autoLayout(m, only);
  const at = (p?: string) => (p ?? null) === level;
  const pseudo: Block[] = m.blocks.filter((b) => at(b.parent));
  const fake = (id: string, type: 'delay' | 'create' | 'dispose', position: Position) =>
    ({ id, type, name: id, position, ...(type === 'delay' ? { duration: { type: 'constant', value: 0 } } : {}) }) as Block;
  for (const s of m.submodels) if (at(s.parent)) pseudo.push(fake(s.id, 'delay', s.position));
  const cur = findSubmodel(m, level);
  cur?.inputs.forEach((p, i) => pseudo.push(fake(portNodeId(`in${i + 1}`), 'create', p.position)));
  cur?.outputs.forEach((p, i) => pseudo.push(fake(portNodeId(`out${i + 1}`), 'dispose', p.position)));
  const isSub = (id: string) => m.submodels!.some((s) => s.id === id);
  const connections = m.connections
    .filter((c) => connectionLevel(m, c) === level)
    .map((c) => {
      const { source, target } = connectionNodes(m, c);
      // as saídas dos submodelos contam como a saída "out" do nó falso
      return { id: c.id, from: source, fromPort: isSub(source) || source.startsWith('port:') ? 'out' : c.fromPort, to: target };
    });
  const laid = autoLayout({ ...m, blocks: pseudo, connections }, only);
  const pos = new Map(laid.blocks.map((b) => [b.id, b.position]));
  const subs = m.submodels.map((s) => {
    let r = pos.has(s.id) && at(s.parent) ? { ...s, position: pos.get(s.id)! } : s;
    if (s.id === level) {
      r = {
        ...r,
        inputs: r.inputs.map((p, i) => ({ ...p, position: pos.get(portNodeId(`in${i + 1}`)) ?? p.position })),
        outputs: r.outputs.map((p, i) => ({ ...p, position: pos.get(portNodeId(`out${i + 1}`)) ?? p.position })),
      };
    }
    return r;
  });
  return { ...m, blocks: m.blocks.map((b) => (at(b.parent) && pos.has(b.id) ? { ...b, position: pos.get(b.id)! } : b)), submodels: subs };
}
