/**
 * Submodelos: grupos de blocos que aparecem como uma só caixa no editor.
 *
 * Os blocos continuam todos em `model.blocks` (cada um com `parent` = id do
 * submodelo onde está), por isso nomes, filas, recursos e parâmetros das
 * experiências não mudam. As ligações podem passar pelas portas de um
 * submodelo (ver o comentário de `Submodel` em types.ts); antes de validar ou
 * simular, `flattenModel` substitui cada caminho através de portas por uma
 * ligação direta entre blocos.
 */
import type { Block, Connection, Model, Position, Submodel } from './types';
import { uniqueId } from './factory';
import { tr } from '../i18n';

export const isInPort = (p: string | undefined) => !!p && /^in\d+$/.test(p);
export const isOutPort = (p: string | undefined) => !!p && /^out\d+$/.test(p);
export const portIndex = (p: string) => Number(p.replace(/^\D+/, '')) - 1;

/** Nível do editor: id do submodelo aberto, ou null para o modelo principal. */
export type Level = string | null;

const lv = (p: string | undefined): Level => p ?? null;

export function submodelsOf(m: Model): Submodel[] {
  return m.submodels ?? [];
}

export function findSubmodel(m: Model, id: string | null | undefined): Submodel | undefined {
  return id ? m.submodels?.find((s) => s.id === id) : undefined;
}

// ---------------------------------------------------------------------------
// Achatamento (usado pelo motor e pela validação)
// ---------------------------------------------------------------------------

/**
 * Devolve o modelo sem submodelos: cada ligação que sai de um bloco passa a
 * apontar para o bloco final, seguindo as portas pelo caminho. As ligações que
 * acabam numa porta sem continuação desaparecem (a saída do bloco fica "não
 * ligada" e a validação diz isso). Os ids das ligações mantêm-se.
 */
export function flattenModel(m: Model): Model {
  const subs = m.submodels;
  if (!subs?.length) return m;
  const subIds = new Set(subs.map((s) => s.id));
  const out = new Map<string, Connection>();
  for (const c of m.connections) out.set(`${c.from}:${c.fromPort}`, c);
  const resolve = (to: string, toPort: string | undefined): { to: string; toPort?: string } | null => {
    const seen = new Set<string>();
    while (subIds.has(to)) {
      const key = `${to}:${toPort}`;
      if (seen.has(key)) return null;
      seen.add(key);
      const c = out.get(key);
      if (!c) return null;
      to = c.to;
      toPort = c.toPort;
    }
    return { to, toPort };
  };
  const connections: Connection[] = [];
  for (const c of m.connections) {
    if (subIds.has(c.from)) continue;
    const r = resolve(c.to, c.toPort);
    if (!r) continue;
    const { toPort: _old, ...rest } = c;
    connections.push({ ...rest, to: r.to, ...(r.toPort ? { toPort: r.toPort } : {}) });
  }
  const { submodels: _s, ...flat } = m;
  return { ...flat, connections };
}

/** Problemas próprios dos submodelos (portas sem continuação, nomes). */
export function validateSubmodels(m: Model): { message: string; ref?: string }[] {
  const issues: { message: string; ref?: string }[] = [];
  const subs = submodelsOf(m);
  if (!subs.length) return issues;
  const fromKeys = new Set(m.connections.map((c) => `${c.from}:${c.fromPort}`));
  const names = new Set<string>();
  for (const s of subs) {
    const where = tr(`submodelo "${s.name}"`, `submodel "${s.name}"`);
    if (!s.name.trim()) issues.push({ message: tr('há um submodelo sem nome', 'there is a submodel without a name'), ref: s.id });
    const key = s.name.trim().toLowerCase();
    if (key && names.has(key)) issues.push({ message: tr(`nome de submodelo repetido: "${s.name}"`, `duplicate submodel name: "${s.name}"`), ref: s.id });
    names.add(key);
    s.inputs.forEach((p, i) => {
      const port = `in${i + 1}`;
      const usedOutside = m.connections.some((c) => c.to === s.id && c.toPort === port);
      if (usedOutside && !fromKeys.has(`${s.id}:${port}`))
        issues.push({ message: tr(`${where}: a entrada "${p.label}" não está ligada a nenhum bloco lá dentro`, `${where}: the input "${p.label}" is not connected to any block inside`), ref: s.id });
    });
    s.outputs.forEach((p, i) => {
      const port = `out${i + 1}`;
      const usedInside = m.connections.some((c) => c.to === s.id && c.toPort === port);
      if (usedInside && !fromKeys.has(`${s.id}:${port}`))
        issues.push({ message: tr(`${where}: a saída "${p.label}" não está ligada a nenhum bloco cá fora`, `${where}: the exit "${p.label}" is not connected to any block outside`), ref: s.id });
    });
  }
  return issues;
}

// ---------------------------------------------------------------------------
// Níveis
// ---------------------------------------------------------------------------

/** Caminho do modelo principal até ao submodelo (inclusive). */
export function submodelPath(m: Model, id: Level): Submodel[] {
  const path: Submodel[] = [];
  const seen = new Set<string>();
  let s = findSubmodel(m, id);
  while (s && !seen.has(s.id)) {
    seen.add(s.id);
    path.unshift(s);
    s = findSubmodel(m, s.parent);
  }
  return path;
}

/** Nível onde está um bloco ou submodelo. */
export function levelOfItem(m: Model, id: string): Level {
  const b = m.blocks.find((x) => x.id === id);
  if (b) return lv(b.parent);
  return lv(findSubmodel(m, id)?.parent);
}

/**
 * Nó visível no nível `level` que representa o bloco ou submodelo `id`: o
 * próprio, ou o submodelo (filho direto de `level`) onde está. null se está
 * fora deste nível.
 */
export function representative(m: Model, id: string, level: Level): string | null {
  let cur: string | undefined = id;
  const seen = new Set<string>();
  while (cur && !seen.has(cur)) {
    seen.add(cur);
    const parent = levelOfItem(m, cur);
    if (parent === level) return cur;
    if (parent === null) return null;
    cur = parent;
  }
  return null;
}

/** Todos os submodelos dentro de `id` (filhos, netos, …), incluindo o próprio. */
export function subtreeSubmodels(m: Model, id: string): Set<string> {
  const set = new Set([id]);
  let grew = true;
  while (grew) {
    grew = false;
    for (const s of submodelsOf(m)) if (s.parent && set.has(s.parent) && !set.has(s.id)) { set.add(s.id); grew = true; }
  }
  return set;
}

/** Blocos dentro de um submodelo, a qualquer profundidade. */
export function blocksInside(m: Model, id: string): Block[] {
  const subs = subtreeSubmodels(m, id);
  return m.blocks.filter((b) => b.parent && subs.has(b.parent));
}

/** Nível onde uma extremidade de ligação é desenhada. */
function endLevel(m: Model, id: string, port: string | undefined, side: 'from' | 'to'): Level {
  const s = findSubmodel(m, id);
  if (s) {
    // Por dentro, a entrada é uma origem e a saída um destino.
    const inner = side === 'from' ? isInPort(port) : isOutPort(port);
    return inner ? s.id : lv(s.parent);
  }
  return levelOfItem(m, id);
}

/** Nível onde a ligação é desenhada. */
export function connectionLevel(m: Model, c: Connection): Level {
  return endLevel(m, c.from, c.fromPort, 'from');
}

/** Id do nó das portas desenhadas dentro de um submodelo. */
export const portNodeId = (port: string) => `port:${port}`;
export const portOfNode = (nodeId: string) => (nodeId.startsWith('port:') ? nodeId.slice(5) : null);

/** Nós de origem e destino de uma ligação no nível em que é desenhada. */
export function connectionNodes(m: Model, c: Connection): { source: string; target: string } {
  const fromSub = findSubmodel(m, c.from);
  const toSub = findSubmodel(m, c.to);
  return {
    source: fromSub && isInPort(c.fromPort) ? portNodeId(c.fromPort) : c.from,
    target: toSub && isOutPort(c.toPort) ? portNodeId(c.toPort!) : c.to,
  };
}

// ---------------------------------------------------------------------------
// Agrupar, desagrupar e apagar
// ---------------------------------------------------------------------------

const BLOCK_W = 190;

function itemPosition(m: Model, id: string): Position | undefined {
  return m.blocks.find((b) => b.id === id)?.position ?? findSubmodel(m, id)?.position;
}

function allIds(m: Model): string[] {
  return [...m.blocks.map((b) => b.id), ...submodelsOf(m).map((s) => s.id)];
}

function uniqueSubName(m: Model, base = tr('Submodelo', 'Submodel')): string {
  const taken = new Set(submodelsOf(m).map((s) => s.name.toLowerCase()));
  let i = 1;
  while (taken.has(`${base} ${i}`.toLowerCase())) i++;
  return `${base} ${i}`;
}

/** Cria um submodelo vazio (com uma entrada e uma saída) no nível indicado. */
export function addEmptySubmodel(m: Model, level: Level, position: Position): { model: Model; id: string } {
  const id = uniqueId('sub_', allIds(m));
  const sub: Submodel = {
    id,
    name: uniqueSubName(m),
    position,
    ...(level ? { parent: level } : {}),
    inputs: [{ label: tr('Entrada 1', 'Input 1'), position: { x: 0, y: 100 } }],
    outputs: [{ label: tr('Saída 1', 'Exit 1'), position: { x: 420, y: 100 } }],
  };
  return { model: { ...m, submodels: [...submodelsOf(m), sub] }, id };
}

/**
 * Junta num submodelo novo os blocos e submodelos indicados (todos do nível
 * `level`). As ligações que entram no grupo passam pelas entradas do submodelo
 * (uma por cada destino lá dentro) e as que saem passam pelas saídas (uma por
 * cada destino cá fora).
 */
export function groupIntoSubmodel(m: Model, level: Level, ids: Set<string>): { model: Model; id: string } | null {
  const members = [...ids].filter((id) => levelOfItem(m, id) === level && itemPosition(m, id));
  if (!members.length) return null;
  const set = new Set(members);
  const id = uniqueId('sub_', allIds(m));
  const inside = (node: string) => set.has(node);

  const inputs: { key: string; to: string; toPort?: string }[] = [];
  const outputs: { key: string; to: string; toPort?: string }[] = [];
  const connIds = m.connections.map((c) => c.id);
  const newId = () => {
    const x = uniqueId('c', connIds);
    connIds.push(x);
    return x;
  };
  const connections: Connection[] = [];
  const extra: Connection[] = [];
  for (const c of m.connections) {
    if (connectionLevel(m, c) !== level) { connections.push(c); continue; }
    const { source, target } = connectionNodes(m, c);
    const sIn = inside(source);
    const tIn = inside(target);
    if (sIn === tIn) { connections.push(c); continue; }
    const key = `${c.to}:${c.toPort ?? ''}`;
    if (tIn) {
      // entra no grupo
      let i = inputs.findIndex((p) => p.key === key);
      if (i < 0) {
        i = inputs.push({ key, to: c.to, toPort: c.toPort }) - 1;
        extra.push({ id: newId(), from: id, fromPort: `in${i + 1}`, to: c.to, ...(c.toPort ? { toPort: c.toPort } : {}) });
      }
      const { toPort: _t, ...rest } = c;
      connections.push({ ...rest, to: id, toPort: `in${i + 1}` });
    } else {
      // sai do grupo
      let i = outputs.findIndex((p) => p.key === key);
      if (i < 0) {
        i = outputs.push({ key, to: c.to, toPort: c.toPort }) - 1;
        extra.push({ id: newId(), from: id, fromPort: `out${i + 1}`, to: c.to, ...(c.toPort ? { toPort: c.toPort } : {}) });
      }
      const { toPort: _t, ...rest } = c;
      connections.push({ ...rest, to: id, toPort: `out${i + 1}` });
    }
  }

  const pos = members.map((x) => itemPosition(m, x)!);
  const minX = Math.min(...pos.map((p) => p.x));
  const maxX = Math.max(...pos.map((p) => p.x));
  const minY = Math.min(...pos.map((p) => p.y));
  const avgY = pos.reduce((a, p) => a + p.y, 0) / pos.length;
  const posOf = (node: string) => itemPosition(m, node);
  /** Os pontos são mais baixos que os blocos: centra-os na altura do bloco ligado. */
  const PORT_DY = 10;
  const portY = (node: string, k: number) => (posOf(node)?.y ?? minY + k * 80) + PORT_DY;
  const sub: Submodel = {
    id,
    name: uniqueSubName(m),
    position: { x: Math.round(minX / 10) * 10, y: Math.round(avgY / 10) * 10 },
    ...(level ? { parent: level } : {}),
    inputs: inputs.map((p, k) => ({ label: tr(`Entrada ${k + 1}`, `Input ${k + 1}`), position: { x: minX - 220, y: portY(p.to, k) } })),
    outputs: outputs.map((_p, k) => ({ label: tr(`Saída ${k + 1}`, `Exit ${k + 1}`), position: { x: maxX + BLOCK_W + 80, y: minY + k * 80 } })),
  };
  // As saídas ficam à altura do bloco que as alimenta.
  sub.outputs.forEach((o, k) => {
    const feeder = connections.find((c) => c.to === id && c.toPort === `out${k + 1}`);
    const y = feeder ? posOf(feeder.from)?.y : undefined;
    if (y !== undefined) o.position = { ...o.position, y: y + PORT_DY };
  });

  return {
    id,
    model: {
      ...m,
      blocks: m.blocks.map((b) => (set.has(b.id) ? { ...b, parent: id } : b)),
      submodels: [...submodelsOf(m).map((s) => (set.has(s.id) ? { ...s, parent: id } : s)), sub],
      connections: [...connections, ...extra],
    },
  };
}

/** Desfaz o submodelo: o conteúdo passa para o nível de cima, ligado como antes. */
export function ungroupSubmodel(m: Model, id: string): Model {
  const sub = findSubmodel(m, id);
  if (!sub) return m;
  const parent = sub.parent;
  const setParent = <T extends { parent?: string }>(x: T): T => {
    const { parent: _p, ...rest } = x;
    return (parent ? { ...rest, parent } : rest) as T;
  };
  // Desloca o conteúdo para ficar à volta da posição da caixa.
  const children = [...m.blocks.filter((b) => b.parent === id), ...submodelsOf(m).filter((s) => s.parent === id)];
  const minX = children.length ? Math.min(...children.map((c) => c.position.x)) : 0;
  const minY = children.length ? Math.min(...children.map((c) => c.position.y)) : 0;
  const shift = (p: Position): Position => ({ x: p.x - minX + sub.position.x, y: p.y - minY + sub.position.y });
  const contOf = new Map(m.connections.filter((c) => c.from === id).map((c) => [c.fromPort, c]));
  const connections: Connection[] = [];
  for (const c of m.connections) {
    if (c.from === id) continue;
    if (c.to === id) {
      const cont = contOf.get(c.toPort ?? '');
      if (!cont) continue;
      const { toPort: _t, ...rest } = c;
      connections.push({ ...rest, to: cont.to, ...(cont.toPort ? { toPort: cont.toPort } : {}) });
    } else connections.push(c);
  }
  return {
    ...m,
    blocks: m.blocks.map((b) => (b.parent === id ? { ...setParent(b), position: shift(b.position) } : b)),
    submodels: submodelsOf(m).filter((s) => s.id !== id).map((s) => (s.parent === id ? { ...setParent(s), position: shift(s.position) } : s)),
    connections,
  };
}

/** Apaga blocos e submodelos (com todo o seu conteúdo) e as ligações que lhes tocam. */
export function deleteItems(m: Model, ids: Set<string>): Model {
  const subs = new Set<string>();
  for (const id of ids) if (findSubmodel(m, id)) for (const s of subtreeSubmodels(m, id)) subs.add(s);
  const gone = new Set<string>([...ids, ...subs]);
  for (const b of m.blocks) if (b.parent && subs.has(b.parent)) gone.add(b.id);
  const left = submodelsOf(m).filter((s) => !gone.has(s.id));
  return {
    ...m,
    blocks: m.blocks.filter((b) => !gone.has(b.id)),
    ...(m.submodels ? { submodels: left } : {}),
    connections: m.connections.filter((c) => !gone.has(c.from) && !gone.has(c.to)),
  };
}

/** Acrescenta uma entrada ou saída ao submodelo. */
export function addPort(m: Model, id: string, kind: 'in' | 'out'): Model {
  return {
    ...m,
    submodels: submodelsOf(m).map((s) => {
      if (s.id !== id) return s;
      const list = kind === 'in' ? s.inputs : s.outputs;
      const last = list[list.length - 1]?.position;
      const port = {
        label: tr(`${kind === 'in' ? 'Entrada' : 'Saída'} ${list.length + 1}`, `${kind === 'in' ? 'Input' : 'Exit'} ${list.length + 1}`),
        position: last ? { x: last.x, y: last.y + 80 } : { x: kind === 'in' ? 0 : 600, y: 100 },
      };
      return kind === 'in' ? { ...s, inputs: [...s.inputs, port] } : { ...s, outputs: [...s.outputs, port] };
    }),
  };
}

/** Retira a última entrada ou saída do submodelo e as ligações que lhe tocam. */
export function removeLastPort(m: Model, id: string, kind: 'in' | 'out'): Model {
  const s = findSubmodel(m, id);
  if (!s) return m;
  const list = kind === 'in' ? s.inputs : s.outputs;
  if (!list.length) return m;
  const port = `${kind}${list.length}`;
  return {
    ...m,
    submodels: submodelsOf(m).map((x) => (x.id !== id ? x : kind === 'in' ? { ...x, inputs: x.inputs.slice(0, -1) } : { ...x, outputs: x.outputs.slice(0, -1) })),
    connections: m.connections.filter((c) => !((c.from === id && c.fromPort === port) || (c.to === id && c.toPort === port))),
  };
}

/** Remove referências a submodelos que já não existem (modelos antigos ou editados à mão). */
export function cleanSubmodels(m: Model): Model {
  if (!m.submodels && !m.blocks.some((b) => b.parent)) return m;
  const ids = new Set(submodelsOf(m).map((s) => s.id));
  const fix = <T extends { parent?: string }>(x: T): T => {
    if (!x.parent || ids.has(x.parent)) return x;
    const { parent: _p, ...rest } = x;
    return rest as T;
  };
  const subs = submodelsOf(m).map((s) => ({ ...fix(s), inputs: s.inputs ?? [], outputs: s.outputs ?? [] }));
  // um submodelo não pode estar dentro de si próprio
  for (const s of subs) {
    const seen = new Set<string>();
    let p = s.parent;
    while (p && p !== s.id && !seen.has(p)) { seen.add(p); p = subs.find((x) => x.id === p)?.parent; }
    if (p === s.id) delete s.parent;
  }
  return { ...m, blocks: m.blocks.map(fix), submodels: subs };
}
