import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Background,
  BackgroundVariant,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  SelectionMode,
  useReactFlow,
  type Connection as FlowConnection,
  type Edge,
  type EdgeChangeset,
  type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import type { Block, BlockType, Model, Position, Submodel } from '../model/types';
import { MODEL_FORMAT_VERSION, MODEL_MODE_LABELS, MODE_SHORT, inputPorts, modelMode, routineOf } from '../model/types';
import { validateModel, type ValidationIssue } from '../model/validate';
import { createBlock, defaultModel, uniqueId } from '../model/factory';
import { autoConnect } from './autoConnect';
import { getAutoConnect, getDoubleTapDelete } from '../prefs';
import { NewModelDialog } from './NewModelDialog';
import { EventsCheckPanel } from '../run/EventsCheckPanel';
import { EventJump, EventToken, JUMP_MS, reachedBlocks, removedEntities, useEventToken } from '../run/EventToken';
import { runEventsCheck, type EventsCheckResult } from '../run/eventsCheck';
import { eventKey, renameEventInExprs } from '../model/events';
import { migrateModel } from '../model/migrate';
import { blockHasQueue } from '../model/queues';
import { ModelContext } from './modelContext';
import { BlockNode, type BlockNodeType } from './BlockNode';
import { PortNode, SubmodelNode, type PortNodeType, type SubmodelNodeType } from './SubmodelNode';
import { SubmodelPanel } from './SubmodelPanel';
import {
  addEmptySubmodel,
  addPort,
  blocksInside,
  connectionLevel,
  connectionNodes,
  deleteItems,
  findSubmodel,
  flattenModel,
  groupIntoSubmodel,
  isInPort,
  levelOfItem,
  portNodeId,
  portOfNode,
  removeLastPort,
  representative,
  submodelPath,
  submodelsOf,
  ungroupSubmodel,
  type Level,
} from '../model/submodels';
import { BLOCK_CATALOG, edgeLabel, paletteFor, summarizeBlock } from './blockCatalog';
import { RoutineTabs } from './RoutineTabs';
import { PropertiesPanel } from './PropertiesPanel';
import { ModelPanel } from './ModelPanel';
import { useModelHistory } from './useModelHistory';
import { useMediaQuery } from './useMediaQuery';
import { SettingsDialog } from './SettingsDialog';
import { HelpDialog } from './HelpDialog';
import { ModelsDialog } from './ModelsDialog';
import { SimulationPanel } from '../run/SimulationPanel';
import { ExperimentsDialog } from '../run/ExperimentsDialog';
import { runFlowCheck, type FlowCheckResult } from '../run/flowCheck';
import { FlowCheckPanel, FlowOverlay, activeBlockIds, useFlowPlayer } from '../run/FlowCheck';
import { usePaletteDrag } from './usePaletteDrag';
import { copyBlocks, pasteClip, type Clip } from './clipboard';
import { autoLayoutLevel } from './layout';
import { canSplice, edgeUnderRect, spliceBlock } from './splice';
import { useTheme } from '../theme';
import { tr } from '../i18n';

const nodeTypes = { block: BlockNode, submodel: SubmodelNode, port: PortNode };
type AnyNode = BlockNodeType | SubmodelNodeType | PortNodeType;

/** Aplica posições de nós (blocos, submodelos e portas do submodelo aberto). */
function applyPositions(m: Model, pos: Map<string, Position>, level: Level): Model {
  const subs = m.submodels?.map((s) => {
    let r: Submodel = pos.has(s.id) ? { ...s, position: pos.get(s.id)! } : s;
    if (s.id === level) {
      const mv = (kind: 'in' | 'out') => (p: Submodel['inputs'][number], i: number) => {
        const q = pos.get(portNodeId(`${kind}${i + 1}`));
        return q ? { ...p, position: q } : p;
      };
      r = { ...r, inputs: r.inputs.map(mv('in')), outputs: r.outputs.map(mv('out')) };
    }
    return r;
  });
  return { ...m, blocks: m.blocks.map((b) => (pos.has(b.id) ? { ...b, position: pos.get(b.id)! } : b)), ...(subs ? { submodels: subs } : {}) };
}
const SNAP_KEY = 'des-simulator:snap';

function isTyping(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}

function EditorInner() {
  const { model, modelId, update, open, undo, redo, canUndo, canRedo } = useModelHistory(() => defaultModel());
  const issues = useMemo(() => validateModel(model), [model]);
  const flow = useReactFlow();
  const theme = useTheme();
  const canvasRef = useRef<HTMLDivElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedEdges, setSelectedEdges] = useState<Set<string>>(new Set());
  const phone = useMediaQuery('(max-width: 700px), (max-height: 500px)');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(!phone);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [experimentsOpen, setExperimentsOpen] = useState(false);
  const [modelsOpen, setModelsOpen] = useState(false);
  const [newModelOpen, setNewModelOpen] = useState(false);
  const [results, setResults] = useState<{ mode: 'run' | 'view'; key: number } | null>(null);
  const runSimulationNow = () => setResults((r) => ({ mode: 'run', key: (r?.key ?? 0) + 1 }));
  const [flowCheck, setFlowCheck] = useState<{ result: FlowCheckResult; key: number } | null>(null);
  const [flowSelected, setFlowSelected] = useState<number | null>(null);
  const flowPlayer = useFlowPlayer(flowCheck?.result ?? null, flowCheck?.key ?? 0);
  const startFlowCheck = () => {
    setFlowSelected(null);
    setFlowCheck((f) => ({ result: runFlowCheck(model), key: (f?.key ?? 0) + 1 }));
    if (phone) setSheetOpen(false);
    // O painel do log ocupa parte do ecrã: reenquadra o fluxograma.
    setTimeout(() => flow.fitView({ padding: 0.12, duration: 300 }), 80);
  };
  const [snap, setSnap] = useState(() => localStorage.getItem(SNAP_KEY) !== '0');
  const [selectMode, setSelectMode] = useState(false);
  const [clip, setClip] = useState<Clip | null>(null);
  const [sideTab, setSideTab] = useState<'block' | 'model'>('block');
  /** Ligação onde o bloco arrastado vai ser inserido (realçada). */
  const [spliceEdge, setSpliceEdge] = useState<string | null>(null);

  useEffect(() => localStorage.setItem(SNAP_KEY, snap ? '1' : '0'), [snap]);

  // --- Submodelo aberto (null = modelo principal)
  const [level, setLevel] = useState<Level>(null);
  const levelSub = findSubmodel(model, level);
  useEffect(() => {
    if (level && !levelSub) setLevel(null);
  }, [level, levelSub]);
  const flatModel = useMemo(() => flattenModel(model), [model]);

  // --- Planeamento de Acontecimentos: cada rotina (Início, Acontecimento) num separador
  const evMode = modelMode(model) === 'events';
  const [routineSel, setRoutineSel] = useState<string | null>(null);
  const routines = useMemo(
    () => (evMode ? [...model.blocks.filter((b) => b.type === 'evStart'), ...model.blocks.filter((b) => b.type === 'evEvent')] : []),
    [evMode, model.blocks],
  );
  const routine = routines.find((r) => r.id === routineSel)?.id ?? routines[0]?.id ?? null;
  const inView = useCallback((b: Block) => !evMode || routineOf(b) === routine, [evMode, routine]);
  const openRoutine = useCallback((id: string) => {
    setRoutineSel(id);
    setNodes([]);
    setSelectedEdges(new Set());
    setTimeout(() => flow.fitView({ padding: 0.15, duration: 250 }), 120);
  }, [flow]);

  /** Problemas de cada nó visível (um submodelo junta os dos blocos lá dentro). */
  const issuesByNode = useMemo(() => {
    const map = new Map<string, ValidationIssue[]>();
    for (const i of issues) {
      if (!i.ref) continue;
      const node = representative(model, i.ref, level);
      if (node) map.set(node, [...(map.get(node) ?? []), i]);
    }
    return map;
  }, [issues, model, level]);

  const openSubmodel = useCallback((id: string | null) => {
    setLevel(id);
    setNodes([]);
    setSelectedEdges(new Set());
    setTimeout(() => flow.fitView({ padding: 0.15, duration: 250 }), 220);
  }, [flow]);

  // --- Nós: o modelo é a fonte de verdade; o estado local guarda medidas e seleção.
  const [nodes, setNodes] = useState<AnyNode[]>([]);
  useEffect(() => {
    const resourceName = (id: string) => model.resources.find((r) => r.id === id)?.name ?? (id ? `?${id}` : tr('(sem recurso)', '(no resource)'));
    const msgs = (id: string) => (issuesByNode.get(id) ?? []).map((i) => i.message);
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      const keep = (id: string) => byId.get(id) ?? {};
      const blockName = (id: string) => model.blocks.find((x) => x.id === id)?.name ?? '?';
      const out: AnyNode[] = model.blocks.filter((b) => (b.parent ?? null) === level && inView(b)).map((b) => ({
        ...keep(b.id),
        id: b.id,
        type: 'block' as const,
        position: b.position,
        data: {
          block: b,
          summary: summarizeBlock(b, resourceName, blockName),
          issues: msgs(b.id),
          queueName: b.type === 'match' ? `${b.queueName}_1…${b.inputs}` : blockHasQueue(b) && 'queueName' in b ? b.queueName : undefined,
        },
      }));
      for (const s of submodelsOf(model)) {
        if ((s.parent ?? null) !== level) continue;
        out.push({
          ...keep(s.id),
          id: s.id,
          type: 'submodel' as const,
          position: s.position,
          data: { sub: s, blockCount: blocksInside(model, s.id).length, issues: msgs(s.id), onOpen: openSubmodel },
        });
      }
      const cur = findSubmodel(model, level);
      if (cur) {
        cur.inputs.forEach((p, i) => {
          const port = `in${i + 1}`;
          const id = portNodeId(port);
          out.push({ ...keep(id), id, type: 'port' as const, position: p.position, deletable: false, data: { kind: 'in', port, label: p.label, linked: model.connections.some((c) => c.to === cur.id && c.toPort === port) } });
        });
        cur.outputs.forEach((p, i) => {
          const port = `out${i + 1}`;
          const id = portNodeId(port);
          out.push({ ...keep(id), id, type: 'port' as const, position: p.position, deletable: false, data: { kind: 'out', port, label: p.label, linked: model.connections.some((c) => c.from === cur.id && c.fromPort === port) } });
        });
      }
      return out;
    });
  }, [model, issuesByNode, level, openSubmodel, inView]);

  // No modo "Verificar fluxo" os blocos sem entidades ficam esbatidos.
  const flowActive = useMemo(() => {
    if (!flowPlayer) return null;
    const set = new Set<string>();
    for (const id of activeBlockIds(flowPlayer)) {
      const node = representative(model, id, level);
      if (node) set.add(node);
    }
    return set;
  }, [flowPlayer, model, level]);
  // Verificar fluxo (acontecimentos): realça os blocos executados pela rotina atual.
  const [evCheck, setEvCheck] = useState<EventsCheckResult | null>(null);
  const [evStep, setEvStep] = useState(0);
  const [evAuto, setEvAuto] = useState(false);
  const evCur = evCheck?.steps[evStep];
  const evToken = useEventToken(evCur?.actions, evCheck ? `${evStep}:${evCheck.steps.length}` : 'off');
  const evActive = useMemo(
    () => (evCheck && evCur ? reachedBlocks(evCur.routineId, evToken.moves, evToken.idx) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [evCheck, evCur, evToken.idx],
  );
  const gotoEvStep = (i: number, r: EventsCheckResult | null = evCheck) => {
    if (!r) return;
    const k = Math.max(0, Math.min(r.steps.length - 1, i));
    setEvStep(k);
    const rid = r.steps[k]?.routineId;
    if (rid && rid !== routine) openRoutine(rid);
  };
  const startEvCheck = () => {
    const r = runEventsCheck(model);
    setEvCheck(r);
    gotoEvStep(0, r);
    if (phone) setSheetOpen(false);
  };
  useEffect(() => { if (!evMode) setEvCheck(null); }, [evMode]);
  useEffect(() => { if (!evCheck) setEvAuto(false); }, [evCheck]);
  // Fim da rotina: o token salta para o separador do próximo acontecimento da lista.
  const evNext = evCheck?.steps[evStep + 1];
  const evJump = evCheck && evCur && evNext && evToken.done
    ? {
        fromBlock: evToken.moves.length ? evToken.moves[evToken.moves.length - 1].to! : evCur.routineId,
        toRoutine: evNext.routineId,
        label: tr(`próximo: ${model.blocks.find((b) => b.id === evNext.routineId)?.name ?? '?'} · t = ${Number(evNext.t.toFixed(3))}`, `next: ${model.blocks.find((b) => b.id === evNext.routineId)?.name ?? '?'} · t = ${Number(evNext.t.toFixed(3))}`),
      }
    : null;
  // Reprodução automática: quando o token chega ao fim, passa ao acontecimento seguinte.
  useEffect(() => {
    if (!evAuto || !evCheck || !evToken.done) return;
    if (evStep >= evCheck.steps.length - 1) { setEvAuto(false); return; }
    const t = setTimeout(() => gotoEvStep(evStep + 1), JUMP_MS + 450);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [evAuto, evToken.done, evStep, evCheck]);
  const shownNodes = useMemo(
    () => (evActive ? nodes.map((n) => ({ ...n, className: evActive.has(n.id) ? 'flow-on' : 'flow-off' })) : flowActive ? nodes.map((n) => ({ ...n, className: n.type === 'port' || flowActive.has(n.id) ? 'flow-on' : 'flow-off' })) : nodes),
    [nodes, flowActive, evActive],
  );

  const selectedIds = nodes.filter((n) => n.selected && n.type !== 'port').map((n) => n.id);
  const selectedBlock = selectedIds.length === 1 ? model.blocks.find((b) => b.id === selectedIds[0]) : undefined;
  const selectedSub = selectedIds.length === 1 ? findSubmodel(model, selectedIds[0]) : undefined;
  const hasSelection = selectedIds.length > 0 || selectedEdges.size > 0;

  // Ao selecionar um bloco mostra as suas propriedades. No iPhone a folha só abre
  // com um toque simples no bloco (onNodeTap), nunca ao arrastá-lo nem ao largar
  // um bloco novo da paleta.
  const selectedBlockId = selectedBlock?.id ?? selectedSub?.id;
  const justAdded = useRef<string | null>(null);
  useEffect(() => {
    if (selectedBlockId) setSideTab('block');
    justAdded.current = null;
  }, [phone, selectedBlockId]);

  const edges: Edge[] = model.connections.filter((c) => connectionLevel(model, c) === level && (!evMode || model.blocks.some((b) => b.id === c.from && inView(b)))).map((c) => {
    const from = model.blocks.find((b) => b.id === c.from);
    const label = from ? edgeLabel(from, c.fromPort) : '';
    const { source, target } = connectionNodes(model, c);
    return {
      id: c.id,
      source,
      sourceHandle: c.fromPort,
      target,
      targetHandle: c.toPort ?? null,
      type: 'smoothstep',
      selected: selectedEdges.has(c.id),
      className: c.id === spliceEdge ? 'splice-target' : undefined,
      interactionWidth: 28,
      markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
      ...(label
        ? { label, labelStyle: { fontSize: 11, fill: '#9d174d', fontWeight: 600 }, labelBgStyle: { fill: '#fdf2f8' }, labelBgPadding: [4, 2] as [number, number], labelBgBorderRadius: 4 }
        : {}),
    };
  });

  // Apagar um Acontecimento apaga também os blocos da sua rotina.
  const removeBlocks = useCallback((ids: Set<string>) => update((m) => {
    const all = new Set(ids);
    for (const b of m.blocks) if (b.routine && ids.has(b.routine)) all.add(b.id);
    return deleteItems(m, all);
  }), [update]);

  // Dois toques seguidos no mesmo bloco ou ligação apagam-no (opção nas Definições).
  const lastTap = useRef<{ id: string; t: number } | null>(null);
  const doubleTap = (id: string) => {
    if (!getDoubleTapDelete()) return false;
    const now = Date.now();
    const hit = lastTap.current && lastTap.current.id === id && now - lastTap.current.t < 400;
    lastTap.current = hit ? null : { id, t: now };
    return !!hit;
  };
  const onNodeTap = useCallback((_e: unknown, node: AnyNode) => {
    if (flowCheck || evCheck || portOfNode(node.id)) return;
    if (doubleTap(`n:${node.id}`)) { removeBlocks(new Set([node.id])); if (phone) setSheetOpen(false); return; }
    if (phone && !selectMode) setSheetOpen(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [removeBlocks, flowCheck, evCheck, phone, selectMode]);
  const onEdgeTap = useCallback((_e: unknown, edge: Edge) => {
    if (flowCheck || evCheck) return;
    if (doubleTap(`e:${edge.id}`)) update((m) => ({ ...m, connections: m.connections.filter((c) => c.id !== edge.id) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update, flowCheck, evCheck]);

  const selectOnly = useCallback((ids: string[]) => {
    const set = new Set(ids);
    setNodes((ns) => ns.map((n) => ({ ...n, selected: set.has(n.id) })));
    setSelectedEdges(new Set());
  }, []);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<AnyNode>) => {
      // No modo de seleção múltipla, tocar num bloco acrescenta-o à seleção.
      if (selectMode && changes.getByType('select').some((c) => c.selected)) {
        const add = new Set(changes.getByType('select').filter((c) => c.selected).map((c) => c.id));
        setNodes((ns) => ns.map((n) => (add.has(n.id) ? { ...n, selected: true } : n)));
      } else {
        setNodes((ns) => changes.applyTo(ns));
      }
      const moved = changes.getByType('position').filter((c) => c.position);
      if (moved.length) {
        const pos = new Map(moved.map((c) => [c.id, c.position!]));
        update((m) => applyPositions(m, pos, level), `move:${[...pos.keys()].join(',')}`);
      }
      const removed = changes.getByType('remove').filter((c) => !portOfNode(c.id));
      if (removed.length) removeBlocks(new Set(removed.map((c) => c.id)));
    },
    [update, removeBlocks, selectMode, level],
  );

  const onEdgesChange = useCallback(
    (changes: EdgeChangeset<Edge>) => {
      const sel = changes.getByType('select');
      if (sel.length) {
        setSelectedEdges((prev) => {
          const next = new Set(prev);
          for (const c of sel) (c.selected ? next.add(c.id) : next.delete(c.id));
          return next;
        });
      }
      const removed = new Set(changes.getByType('remove').map((c) => c.id));
      if (removed.size) update((m) => ({ ...m, connections: m.connections.filter((c) => !removed.has(c.id)) }));
    },
    [update],
  );

  const onConnect = useCallback(
    (c: FlowConnection) => {
      if (!c.source || !c.target || c.source === c.target) return;
      // Pontos de entrada/saída do submodelo aberto: a ligação usa o id do submodelo.
      const srcPort = portOfNode(c.source);
      const tgtPort = portOfNode(c.target);
      if ((srcPort || tgtPort) && !level) return;
      const source = srcPort ? level! : c.source;
      const port = srcPort ?? c.sourceHandle ?? 'out';
      const targetId = tgtPort ? level! : c.target;
      update((m) => {
        let toPort: string | undefined;
        const targetSub = !tgtPort ? findSubmodel(m, c.target) : undefined;
        if (tgtPort) toPort = tgtPort;
        else if (targetSub) {
          // Entrada de um submodelo: a escolhida, ou a 1.ª.
          toPort = c.targetHandle && isInPort(c.targetHandle) ? c.targetHandle : targetSub.inputs.length ? 'in1' : undefined;
          if (!toPort) return m;
        } else {
          // Blocos com várias entradas (Sincronizar): fica a entrada escolhida ou a 1.ª livre.
          const target = m.blocks.find((b) => b.id === c.target);
          const ins = target ? inputPorts(target) : [];
          if (ins.length) {
            const taken = new Set(m.connections.filter((x) => x.to === c.target && !(x.from === source && x.fromPort === port)).map((x) => x.toPort));
            toPort = c.targetHandle && ins.includes(c.targetHandle) ? c.targetHandle : (ins.find((p) => !taken.has(p)) ?? ins[0]);
          }
        }
        return {
          ...m,
          // Cada saída tem uma só ligação: uma ligação nova substitui a anterior.
          connections: [
            ...m.connections.filter((x) => !(x.from === source && x.fromPort === port)),
            { id: uniqueId('c', m.connections.map((x) => x.id)), from: source, fromPort: port, to: targetId, ...(toPort ? { toPort } : {}) },
          ],
        };
      });
    },
    [update, level],
  );

  const addBlock = useCallback(
    (type: BlockType, screen?: { x: number; y: number }, intoConnection?: string | null) => {
      let point = screen;
      if (!point) {
        const r = canvasRef.current!.getBoundingClientRect();
        point = { x: r.left + r.width / 2 - 95, y: r.top + r.height / 2 - 30 };
      }
      const position = flow.screenToFlowPosition(point);
      const g = snap ? 10 : 1;
      let newId = '';
      update((m) => {
        const created = createBlock(type, { x: Math.round(position.x / g) * g, y: Math.round(position.y / g) * g }, m);
        const b0 = (level ? { ...created, parent: level } : created) as Block;
        const b = (evMode && routine && type !== 'evStart' && type !== 'evEvent' ? { ...b0, routine } : b0) as Block;
        newId = b.id;
        const next = { ...m, blocks: [...m.blocks, b] };
        if (intoConnection) return spliceBlock(next, b.id, intoConnection);
        return getAutoConnect() ? autoConnect(next, b.id, evMode ? (x) => routineOf(x) === routine : undefined, !screen) : next;
      });
      setTimeout(() => { justAdded.current = newId; selectOnly([newId]); }, 0);
    },
    [flow, update, snap, selectOnly, level, evMode, routine],
  );

  // --- Inserir um bloco solto numa ligação, ao largá-lo em cima dela
  const BLOCK_W = 190;
  const BLOCK_H = 60;
  const edgeAtFlowRect = useCallback(
    (x: number, y: number, w: number, h: number, exclude?: string) =>
      edgeUnderRect({ x, y, w, h }, model.connections.filter((c) => c.from !== exclude && c.to !== exclude).map((c) => c.id)),
    [model.connections],
  );
  const paletteEdge = (type: BlockType, sx: number, sy: number) => {
    if (type === 'create' || type === 'dispose') return null; // sem entrada ou sem saída
    const p = flow.screenToFlowPosition({ x: sx - 95, y: sy - 25 });
    return edgeAtFlowRect(p.x, p.y, BLOCK_W, BLOCK_H);
  };
  const onNodeDrag = useCallback(
    (_e: unknown, node: AnyNode) => {
      if (selectedIds.length > 1 || !canSplice(model, node.id)) { setSpliceEdge(null); return; }
      const w = node.measured?.width ?? BLOCK_W;
      const h = node.measured?.height ?? BLOCK_H;
      setSpliceEdge(edgeAtFlowRect(node.position.x, node.position.y, w, h, node.id));
    },
    [model, selectedIds.length, edgeAtFlowRect],
  );
  const onNodeDragStop = useCallback(
    (_e: unknown, node: AnyNode) => {
      if (spliceEdge) update((m) => spliceBlock(m, node.id, spliceEdge));
      setSpliceEdge(null);
    },
    [spliceEdge, update],
  );

  const palette = usePaletteDrag({
    isOverCanvas: (x, y) => {
      const r = canvasRef.current?.getBoundingClientRect();
      if (!r || x < r.left || x > r.right || y < r.top || y > r.bottom) return false;
      // não larga por baixo da folha de propriedades aberta no iPhone
      const sheet = document.querySelector('.side.sheet:not(.hidden)')?.getBoundingClientRect();
      return !(sheet && y > sheet.top);
    },
    onDrop: (type, x, y) => addBlock(type, { x: x - 95, y: y - 25 }, paletteEdge(type, x, y)),
    onTap: (type) => addBlock(type),
    onMove: (type, x, y) => setSpliceEdge(paletteEdge(type, x, y)),
    onEnd: () => setSpliceEdge(null),
  });

  const updateBlock = (b: Block) => update((m) => {
    const old = m.blocks.find((x) => x.id === b.id);
    const next = { ...m, blocks: m.blocks.map((x) => (x.id === b.id ? b : x)) };
    // Mudar o nome de um acontecimento atualiza as expressões NAF().
    return old?.type === 'evEvent' && old.name !== b.name ? renameEventInExprs(next, eventKey(old.name), eventKey(b.name)) : next;
  }, `edit:${b.id}`);

  const updateSub = (s: Submodel) => update((m) => ({ ...m, submodels: submodelsOf(m).map((x) => (x.id === s.id ? s : x)) }), `edit:${s.id}`);

  const focusBlock = (id: string) => {
    const item = model.blocks.find((x) => x.id === id) ?? findSubmodel(model, id);
    if (!item) return;
    if (phone) setSheetOpen(true);
    const lvl = levelOfItem(model, id);
    const blk = model.blocks.find((x) => x.id === id);
    const r = blk && evMode ? routineOf(blk) : undefined;
    if (r && r !== routine) {
      openRoutine(r);
      setTimeout(() => { selectOnly([id]); flow.setCenter(item.position.x + 95, item.position.y + 30, { zoom: 1, duration: 300 }); }, 200);
      return;
    }
    const go = () => {
      selectOnly([id]);
      flow.setCenter(item.position.x + 95, item.position.y + 30, { zoom: 1, duration: 300 });
    };
    if (lvl !== level) {
      setLevel(lvl);
      setNodes([]);
      setTimeout(go, 120);
    } else go();
  };

  // --- Submodelos: agrupar a seleção (ou criar um vazio), desagrupar
  const groupSel = () => {
    let id = '';
    if (selectedIds.length === 0) {
      const r = canvasRef.current!.getBoundingClientRect();
      const p = flow.screenToFlowPosition({ x: r.left + r.width / 2 - 95, y: r.top + r.height / 2 - 30 });
      update((m) => { const x = addEmptySubmodel(m, level, { x: Math.round(p.x / 10) * 10, y: Math.round(p.y / 10) * 10 }); id = x.id; return x.model; });
      setNotice(tr('Submodelo vazio criado. Toque em "Abrir" para lhe pôr blocos.', 'Empty submodel created. Tap "Open" to add blocks to it.'));
    } else {
      const ids = new Set(selectedIds);
      update((m) => { const x = groupIntoSubmodel(m, level, ids); if (!x) return m; id = x.id; return x.model; });
      setNotice(tr(`${selectedIds.length} elemento(s) agrupados num submodelo. Toque em "Abrir" para ver o conteúdo.`, `${selectedIds.length} element(s) grouped into a submodel. Tap "Open" to see the contents.`));
    }
    setTimeout(() => { if (id) { justAdded.current = id; selectOnly([id]); } }, 0);
  };
  const ungroup = (id: string) => {
    update((m) => ungroupSubmodel(m, id));
    setSelectedEdges(new Set());
  };

  // --- Edição: copiar, colar, duplicar, apagar, alinhar
  const copySel = useCallback(() => {
    const c = copyBlocks(model, new Set(selectedIds));
    if (c) { setClip(c); setNotice(tr(`${c.blocks.length} bloco(s) copiado(s).`, `${c.blocks.length} block(s) copied.`)); }
  }, [model, selectedIds]);
  const paste = useCallback((c: Clip | null = clip) => {
    if (!c) return;
    let ids: string[] = [];
    update((m) => {
      const r = pasteClip(m, c, level);
      ids = r.ids;
      if (!evMode || !routine) return r.model;
      const pasted = new Set(r.ids);
      return { ...r.model, blocks: r.model.blocks.map((b) => (pasted.has(b.id) && b.type !== 'evStart' && b.type !== 'evEvent' ? { ...b, routine } : b)) };
    });
    setTimeout(() => selectOnly(ids), 0);
  }, [clip, update, selectOnly, level, evMode, routine]);
  const duplicate = useCallback(() => paste(copyBlocks(model, new Set(selectedIds))), [model, selectedIds, paste]);
  const deleteSel = useCallback(() => {
    const ids = new Set(selectedIds);
    const eds = selectedEdges;
    update((m) => {
      const r = deleteItems(m, ids);
      return { ...r, connections: r.connections.filter((c) => !eds.has(c.id)) };
    });
    setSelectedEdges(new Set());
  }, [selectedIds, selectedEdges, update]);
  const arrange = () => {
    const only = selectedIds.length > 1 ? new Set(selectedIds) : evMode ? new Set(model.blocks.filter(inView).map((b) => b.id)) : undefined;
    update((m) => autoLayoutLevel(m, level, only));
    setTimeout(() => flow.fitView({ padding: 0.1, duration: 300 }), 50);
  };
  const selectAll = () => selectOnly(nodes.filter((n) => n.type !== 'port').map((n) => n.id));

  // Guarda a posição da área do fluxograma em variáveis CSS, para centrar a
  // janela dos resultados sobre ela (e não sobre a app inteira).
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const root = document.documentElement.style;
    const upd = () => {
      const r = el.getBoundingClientRect();
      root.setProperty('--cv-top', `${r.top}px`);
      root.setProperty('--cv-left', `${r.left}px`);
      root.setProperty('--cv-right', `${window.innerWidth - r.right}px`);
      root.setProperty('--cv-bottom', `${window.innerHeight - r.bottom}px`);
    };
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    window.addEventListener('resize', upd);
    return () => { ro.disconnect(); window.removeEventListener('resize', upd); };
  }, []);

  // Reenquadra depois de o layout (paleta, painéis) assentar, útil em ecrãs pequenos.
  useEffect(() => {
    const t = setTimeout(() => flow.fitView({ padding: 0.1 }), 150);
    return () => clearTimeout(t);
  }, [flow, phone]);

  // --- Teclado
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping() || !(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
      else if (k === 'c') { e.preventDefault(); copySel(); }
      else if (k === 'v') { e.preventDefault(); paste(); }
      else if (k === 'd') { e.preventDefault(); duplicate(); }
      else if (k === 'a') { e.preventDefault(); selectAll(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // --- Ficheiros e biblioteca
  const loadModel = (m: Model, msg: string, id?: string) => {
    open(m, id);
    setLevel(null);
    setNodes([]);
    setSelectedEdges(new Set());
    setNotice(msg);
    setModelsOpen(false);
    setTimeout(() => flow.fitView({ padding: 0.1 }), 50);
  };
  const importFile = async (file: File) => {
    try {
      const m = JSON.parse(await file.text()) as Model;
      if (m.formatVersion !== MODEL_FORMAT_VERSION || !Array.isArray(m.blocks) || !Array.isArray(m.connections))
        throw new Error(tr('o ficheiro não é um modelo deste simulador', 'the file is not a model of this simulator'));
      loadModel(migrateModel(m), tr(`Modelo "${m.name}" importado e guardado na lista de modelos.`, `Model "${m.name}" imported and saved to the model list.`));
    } catch (e) {
      setNotice(tr(`Não foi possível abrir o ficheiro: ${e instanceof Error ? e.message : String(e)}`, `Could not open the file: ${e instanceof Error ? e.message : String(e)}`));
    }
  };

  const tool = (label: string, icon: string, onClick: () => void, opts: { disabled?: boolean; active?: boolean; title?: string } = {}) => (
    <button className={opts.active ? 'active' : ''} onClick={onClick} disabled={opts.disabled} title={opts.title ?? label}>
      <span className="ti">{icon}</span><span className="tl">{label}</span>
    </button>
  );

  const showBlockTab = !!selectedBlock && sideTab === 'block';

  return (
    <div className={`app ${flowCheck ? 'flow-on' : ''}`}>
      <header className="topbar">
        <strong className="brand">DES Simulator</strong>
        <button className="model-name" onClick={() => setModelsOpen(true)} title={tr('Modelos guardados', 'Saved models')}>{model.name} ▾</button>
        <span className={`mode-badge mode-${modelMode(model)}`} title={tr(`Modo de simulação: ${MODEL_MODE_LABELS[modelMode(model)]} (escolhido ao criar o modelo)`, `Simulation mode: ${MODEL_MODE_LABELS[modelMode(model)]} (chosen when the model was created)`)}>{MODE_SHORT[modelMode(model)]}</span>
        <div className="toolbar">
          <button onClick={() => setModelsOpen(true)} title={tr('Modelos: novo, abrir, importar, exportar', 'Models: new, open, import, export')}>📂<span className="lbl"> {tr('Modelos', 'Models')}</span></button>
          <span className="sep" />
          <button onClick={undo} disabled={!canUndo} title={tr('Desfazer (Ctrl+Z)', 'Undo (Ctrl+Z)')}>↶</button>
          <button onClick={redo} disabled={!canRedo} title={tr('Refazer (Ctrl+Y)', 'Redo (Ctrl+Y)')}>↷</button>
          <span className="sep" />
          <button
            className="run-btn"
            onClick={runSimulationNow}
            disabled={issues.length > 0}
            title={issues.length ? tr('Corrija os problemas do modelo para poder simular', 'Fix the model problems to be able to simulate') : tr('Correr a simulação', 'Run the simulation')}
          >
            ▶<span className="lbl"> {tr('Simular', 'Simulate')}</span>
          </button>
          <button
            className={`flow-btn ${flowCheck || evCheck ? 'active' : ''}`}
            onClick={() => (evMode ? (evCheck ? setEvCheck(null) : startEvCheck()) : flowCheck ? setFlowCheck(null) : startFlowCheck())}
            disabled={!flowCheck && !evCheck && issues.length > 0}
            title={issues.length ? tr(`Corrija os problemas do modelo para poder verificar ${evMode ? 'as rotinas' : 'o fluxo'}`, `Fix the model problems to be able to check the ${evMode ? 'routines' : 'flow'}`) : evMode ? tr('Executar os acontecimentos um a um e ver a lista de acontecimentos futuros e os ficheiros', 'Run the events one by one and see the future event list and the files') : tr('Ver as entidades a percorrer o fluxograma, passo a passo', 'Watch the entities move through the flowchart, step by step')}
          >
            🔍<span className="lbl"> {evMode ? tr('Verificar rotinas', 'Check routines') : tr('Verificar fluxo', 'Check flow')}</span>
          </button>
          <button className={`exp-btn ${experimentsOpen ? 'active' : ''}`} onClick={() => { setFlowCheck(null); setExperimentsOpen(true); }} title={tr('Cenários: fazer variar parâmetros e comparar resultados', 'Scenarios: vary parameters and compare results')}>
            🧪<span className="lbl"> {tr('Experiências', 'Experiments')}</span>
          </button>
          <span className="sep" />
          <button onClick={() => setSettingsOpen(true)} title={tr('Definições e atualizações', 'Settings and updates')}>⚙<span className="lbl"> {tr('Definições', 'Settings')}</span></button>
          <button onClick={() => setHelpOpen(true)} title={tr('Ajuda: blocos, funções e exemplos', 'Help: blocks, functions and examples')}>?<span className="lbl"> {tr('Ajuda', 'Help')}</span></button>
        </div>
        <button className={issues.length ? 'status bad' : 'status ok'} onClick={() => setIssuesOpen((o) => !o)} title={tr('Mostrar ou esconder a lista de problemas', 'Show or hide the list of problems')}>
          {phone ? (issues.length ? `⚠ ${issues.length}` : '✓') : issues.length ? tr(`${issues.length} problema(s)`, `${issues.length} problem(s)`) : tr('Modelo válido', 'Valid model')}
        </button>
        {phone && (
          <button className="sheet-toggle" onClick={() => setSheetOpen((o) => !o)}>
            {sheetOpen ? (phone ? tr('Fechar', 'Close') : tr('Fechar painel', 'Close panel')) : selectedBlock ? (phone ? tr('Bloco', 'Block') : tr('Propriedades', 'Properties')) : tr('Modelo', 'Model')}
          </button>
        )}
      </header>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {helpOpen && (
        <HelpDialog
          onClose={() => setHelpOpen(false)}
          onOpenExample={(m) => { setHelpOpen(false); loadModel(m, tr(`Exemplo "${m.name.replace(/^Exemplo: /, '')}" aberto como modelo novo.`, `Example "${m.name.replace(/^Example: /, '')}" opened as a new model.`)); }}
        />
      )}
      {modelsOpen && (
        <ModelsDialog
          current={model}
          currentId={modelId}
          onClose={() => setModelsOpen(false)}
          onOpen={(m, id) => loadModel(m, tr(`Modelo "${m.name}" aberto.`, `Model "${m.name}" opened.`), id)}
          onNew={() => { setModelsOpen(false); setNewModelOpen(true); }}
          onImport={importFile}
          onNotice={setNotice}
        />
      )}
      {newModelOpen && (
        <NewModelDialog
          onClose={() => setNewModelOpen(false)}
          onCreate={(mode) => { setNewModelOpen(false); loadModel(defaultModel(mode), tr(`Modelo novo criado (${MODEL_MODE_LABELS[mode]}).`, `New model created (${MODEL_MODE_LABELS[mode]}).`)); }}
        />
      )}
      {results && (
        <SimulationPanel
          key={results.key}
          model={model}
          modelId={modelId}
          mode={results.mode}
          canRun={issues.length === 0}
          onRerun={runSimulationNow}
          onClose={() => setResults(null)}
        />
      )}
      {experimentsOpen && (
        <ExperimentsDialog model={model} modelId={modelId} modelIssues={issues.length} update={update} onClose={() => setExperimentsOpen(false)} />
      )}
      {notice && (
        <div className="notice" onClick={() => setNotice(null)}>{notice} <span className="dismiss">✕</span></div>
      )}
      <div className="workspace">
        <nav className="palette">
          <div className="palette-title">{tr('Blocos', 'Blocks')}</div>
          {paletteFor(modelMode(model)).map((t) => {
            const info = BLOCK_CATALOG[t];
            return (
              <div
                key={t}
                className="palette-item"
                role="button"
                tabIndex={0}
                title={tr(`${info.description}. Arraste para o fluxograma ou toque para adicionar ao centro.`, `${info.description}. Drag onto the flowchart or tap to add it in the centre.`)}
                onPointerDown={(e) => palette.onPointerDown(t, e)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addBlock(t); } }}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span className="palette-icon" style={{ background: info.color }}>{info.icon}</span>
                {info.label}
              </div>
            );
          })}
          <div className="palette-title palette-sep">{tr('Análise', 'Analysis')}</div>
          <div
            className="palette-item results-item"
            role="button"
            tabIndex={0}
            title={tr('Ver os últimos resultados deste modelo, sem simular de novo', 'See the latest results of this model, without simulating again')}
            onClick={() => setResults((r) => ({ mode: 'view', key: (r?.key ?? 0) + 1 }))}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setResults((r) => ({ mode: 'view', key: (r?.key ?? 0) + 1 })); } }}
          >
            <span className="palette-icon results-icon">📊</span>
            {tr('Resultados', 'Results')}
          </div>
          <p className="palette-help">{tr('Arraste um bloco para o fluxograma (ou toque para o pôr ao centro). Para ligar, arraste da saída (direita) até outro bloco, ou toque na saída e depois na entrada.', 'Drag a block onto the flowchart (or tap it to place it in the centre). To connect, drag from the exit (right) to another block, or tap the exit and then the input.')}</p>
        </nav>
        <main className={`canvas ${level ? 'in-sub' : ''}`} ref={canvasRef}>
          <ReactFlow
            nodes={shownNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onNodeClick={onNodeTap}
            onEdgeClick={onEdgeTap}
            onPaneClick={() => { if (selectMode) selectOnly([]); if (phone) setSheetOpen(false); }}
            deleteKeyCode={['Delete', 'Backspace']}
            fitView
            fitViewOptions={{ padding: 0.1 }}
            minZoom={0.2}
            snapToGrid={snap}
            snapGrid={[10, 10]}
            connectionRadius={40}
            selectionOnDrag={selectMode}
            panOnDrag={!selectMode}
            selectionMode={SelectionMode.Partial}
            forceColorMode={theme}
          >
            <Background variant={snap ? BackgroundVariant.Lines : BackgroundVariant.Dots} gap={20} lineWidth={0.5} color={theme === 'dark' ? (snap ? '#1c2230' : '#2a3140') : snap ? '#f1f2f5' : '#e5e7eb'} />
            <Controls showInteractive={false} />
            {evCheck && evCur && <EventToken model={model} moves={evToken.moves} idx={evToken.idx} entity={evCur.entity} removed={removedEntities(evCur.actions, model)} />}
            {flowCheck && flowPlayer && <FlowOverlay player={flowPlayer} model={flatModel} nodeOf={(id) => representative(model, id, level)} selected={flowSelected} onSelect={setFlowSelected} />}
            {!phone && !flowCheck && <MiniMap pannable zoomable bgColor={theme === 'dark' ? '#111827' : undefined} maskColor={theme === 'dark' ? 'rgba(0,0,0,0.5)' : undefined} />}
          </ReactFlow>
          <div className="canvas-tools">
            {tool(tr('Selecionar', 'Select'), '⬚', () => { setSelectMode((s) => !s); }, { active: selectMode, title: tr('Modo de seleção: arraste para selecionar vários blocos; toque para acrescentar', 'Selection mode: drag to select several blocks; tap to add') })}
            {tool(tr('Tudo', 'All'), '▣', selectAll, { title: tr('Selecionar todos os blocos (Ctrl+A)', 'Select all blocks (Ctrl+A)') })}
            {tool(tr('Duplicar', 'Duplicate'), '⧉', duplicate, { disabled: selectedIds.length === 0, title: tr('Duplicar a seleção (Ctrl+D)', 'Duplicate the selection (Ctrl+D)') })}
            {tool(tr('Copiar', 'Copy'), '⎘', copySel, { disabled: selectedIds.length === 0, title: tr('Copiar a seleção (Ctrl+C)', 'Copy the selection (Ctrl+C)') })}
            {tool(tr('Colar', 'Paste'), '📋', () => paste(), { disabled: !clip, title: tr('Colar (Ctrl+V)', 'Paste (Ctrl+V)') })}
            {!evMode && tool(selectedIds.length ? tr('Agrupar', 'Group') : tr('Submodelo', 'Submodel'), '▦', groupSel, { title: selectedIds.length ? tr('Agrupar os blocos selecionados num submodelo', 'Group the selected blocks into a submodel') : tr('Criar um submodelo vazio (para agrupar blocos, selecione-os primeiro)', 'Create an empty submodel (to group blocks, select them first)') })}
            {!evMode && selectedSub && tool(tr('Desagrupar', 'Ungroup'), '⊞', () => ungroup(selectedSub.id), { title: tr('Desfazer o submodelo: os blocos passam para este nível', 'Undo the submodel: the blocks move to this level') })}
            {tool(tr('Apagar', 'Delete'), '🗑', deleteSel, { disabled: !hasSelection, title: tr('Apagar blocos e ligações selecionados (Delete)', 'Delete the selected blocks and connections (Delete)') })}
            {tool(tr('Alinhar', 'Arrange'), '⇶', arrange, { disabled: model.blocks.length === 0, title: selectedIds.length > 1 ? tr('Alinhar automaticamente os blocos selecionados', 'Automatically arrange the selected blocks') : tr('Alinhar automaticamente todo o fluxograma', 'Automatically arrange the whole flowchart') })}
            {tool(tr('Grelha', 'Grid'), '#', () => setSnap((s) => !s), { active: snap, title: tr('Grelha magnética', 'Snap to grid') })}
            {evMode && (
              <RoutineTabs
                routines={routines}
                active={routine}
                issues={(id) => issues.filter((i) => { const b = model.blocks.find((x) => x.id === i.ref); return !!b && routineOf(b) === id; }).length}
                onOpen={(id) => { if (id === routine) selectOnly([id]); else openRoutine(id); }}
                onAdd={() => {
                  let id = '';
                  update((m) => {
                    const b = createBlock('evEvent', { x: 0, y: 0 }, m);
                    id = b.id;
                    return { ...m, blocks: [...m.blocks, b] };
                  });
                  setTimeout(() => { openRoutine(id); setTimeout(() => { justAdded.current = null; selectOnly([id]); }, 150); }, 0);
                }}
              />
            )}
            {level && (
              <div className="level-bar">
                <button className="level-up" onClick={() => openSubmodel(levelSub?.parent ?? null)} title={tr('Voltar ao nível de cima', 'Back to the level above')}>‹ {tr('Voltar', 'Back')}</button>
                <span className="crumbs">
                  <button onClick={() => openSubmodel(null)}>{tr('Modelo', 'Model')}</button>
                  {submodelPath(model, level).map((s) => (
                    <span key={s.id}>
                      <span className="crumb-sep">›</span>
                      <button className={s.id === level ? 'here' : ''} onClick={() => (s.id === level ? undefined : openSubmodel(s.id))}>▦ {s.name}</button>
                    </span>
                  ))}
                </span>
              </div>
            )}
          </div>
          {palette.ghost && (
            <div className={`drag-ghost ${palette.ghost.overCanvas ? 'ok' : ''}`} style={{ left: palette.ghost.x, top: palette.ghost.y, borderColor: BLOCK_CATALOG[palette.ghost.type].color }}>
              <span className="palette-icon" style={{ background: BLOCK_CATALOG[palette.ghost.type].color }}>{BLOCK_CATALOG[palette.ghost.type].icon}</span>
              {BLOCK_CATALOG[palette.ghost.type].label}
            </div>
          )}
        </main>
        <ModelContext.Provider value={model}>
        <aside className={`side ${phone ? 'sheet' : ''} ${phone && !sheetOpen ? 'hidden' : ''}`}>
          {(selectedBlock || selectedSub) && (
            <div className="side-tabs">
              <button className={sideTab === 'block' ? 'active' : ''} onClick={() => setSideTab('block')}>{tr('Bloco', 'Block')}</button>
              <button className={sideTab === 'model' ? 'active' : ''} onClick={() => setSideTab('model')}>{tr('Modelo', 'Model')}</button>
            </div>
          )}
          {selectedSub && sideTab === 'block' ? (
            <SubmodelPanel
              key={selectedSub.id}
              sub={selectedSub}
              model={model}
              issues={(issuesByNode.get(selectedSub.id) ?? []).map((i) => i.message)}
              onChange={updateSub}
              onOpen={() => { openSubmodel(selectedSub.id); if (phone) setSheetOpen(false); }}
              onUngroup={() => ungroup(selectedSub.id)}
              onDelete={() => removeBlocks(new Set([selectedSub.id]))}
              onAddPort={(k) => update((m) => addPort(m, selectedSub.id, k))}
              onRemovePort={(k) => update((m) => removeLastPort(m, selectedSub.id, k))}
              onSelectBlock={(id) => { focusBlock(id); }}
            />
          ) : showBlockTab ? (
            <PropertiesPanel
              key={selectedBlock.id}
              block={selectedBlock}
              model={model}
              issues={(issuesByNode.get(selectedBlock.id) ?? []).map((i) => i.message)}
              onChange={updateBlock}
              onDelete={() => removeBlocks(new Set([selectedBlock.id]))}
              onRemovePort={(port) => update((m) => ({ ...m, connections: m.connections.filter((c) => !(c.from === selectedBlock.id && c.fromPort === port) && !(c.to === selectedBlock.id && c.toPort === port)) }))}
            />
          ) : (
            <ModelPanel model={model} onChange={(m, key) => update(() => m, key)} onSelectBlock={focusBlock} />
          )}
        </aside>
        </ModelContext.Provider>
      </div>
      {evJump && <EventJump key={`${evStep}:${evJump.fromBlock}`} {...evJump} />}
      {evCheck && evMode && <EventsCheckPanel result={evCheck} model={model} step={evStep} onStep={(i) => { setEvAuto(false); gotoEvStep(i); }} onClose={() => setEvCheck(null)} auto={evAuto} onAuto={setEvAuto} ended={evToken.done} />}
      {flowCheck && flowPlayer && <FlowCheckPanel player={flowPlayer} model={model} selected={flowSelected} onSelect={setFlowSelected} onClose={() => setFlowCheck(null)} />}
      {!flowCheck && issues.length > 0 && issuesOpen && (
        <footer className="issues">
          <div className="issues-title">{tr('Problemas no modelo', 'Model problems')} ({issues.length}) <button className="icon-btn" onClick={() => setIssuesOpen(false)} title={tr('Esconder', 'Hide')}>✕</button></div>
          <ul>
            {issues.map((i, k) => (
              <li key={k} className={i.ref && (model.blocks.some((b) => b.id === i.ref) || findSubmodel(model, i.ref)) ? 'clickable' : ''} onClick={() => { if (i.ref && (model.blocks.some((b) => b.id === i.ref) || findSubmodel(model, i.ref))) focusBlock(i.ref); if (phone) setIssuesOpen(false); }}>
                {i.message}
              </li>
            ))}
          </ul>
        </footer>
      )}
    </div>
  );
}

export function Editor() {
  return (
    <ReactFlowProvider>
      <EditorInner />
    </ReactFlowProvider>
  );
}
