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
import type { Block, BlockType, Model } from '../model/types';
import { MODEL_FORMAT_VERSION, inputPorts } from '../model/types';
import { validateModel, type ValidationIssue } from '../model/validate';
import { createBlock, defaultModel, uniqueId } from '../model/factory';
import { migrateModel } from '../model/migrate';
import { blockHasQueue } from '../model/queues';
import { ModelContext } from './modelContext';
import { BlockNode, type BlockNodeType } from './BlockNode';
import { BLOCK_CATALOG, PALETTE_ORDER, edgeLabel, summarizeBlock } from './blockCatalog';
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
import { autoLayout } from './layout';
import { canSplice, edgeUnderRect, spliceBlock } from './splice';
import { useTheme } from '../theme';

const nodeTypes = { block: BlockNode };
const SNAP_KEY = 'des-simulator:snap';

function isTyping(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}

function EditorInner() {
  const { model, modelId, update, open, undo, redo, canUndo, canRedo } = useModelHistory(defaultModel);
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

  const issuesByBlock = useMemo(() => {
    const map = new Map<string, ValidationIssue[]>();
    for (const i of issues) if (i.ref) map.set(i.ref, [...(map.get(i.ref) ?? []), i]);
    return map;
  }, [issues]);

  // --- Nós: o modelo é a fonte de verdade; o estado local guarda medidas e seleção.
  const [nodes, setNodes] = useState<BlockNodeType[]>([]);
  useEffect(() => {
    const resourceName = (id: string) => model.resources.find((r) => r.id === id)?.name ?? (id ? `?${id}` : '(sem recurso)');
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return model.blocks.map((b) => ({
        ...byId.get(b.id),
        id: b.id,
        type: 'block' as const,
        position: b.position,
        data: {
          block: b,
          summary: summarizeBlock(b, resourceName),
          issues: (issuesByBlock.get(b.id) ?? []).map((i) => i.message),
          queueName: b.type === 'match' ? `${b.queueName}_1…${b.inputs}` : blockHasQueue(b) && 'queueName' in b ? b.queueName : undefined,
        },
      }));
    });
  }, [model, issuesByBlock]);

  // No modo "Verificar fluxo" os blocos sem entidades ficam esbatidos.
  const flowActive = useMemo(() => (flowPlayer ? activeBlockIds(flowPlayer) : null), [flowPlayer]);
  const shownNodes = useMemo(
    () => (flowActive ? nodes.map((n) => ({ ...n, className: flowActive.has(n.id) ? 'flow-on' : 'flow-off' })) : nodes),
    [nodes, flowActive],
  );

  const selectedIds = nodes.filter((n) => n.selected).map((n) => n.id);
  const selectedBlock = selectedIds.length === 1 ? model.blocks.find((b) => b.id === selectedIds[0]) : undefined;
  const hasSelection = selectedIds.length > 0 || selectedEdges.size > 0;

  // Ao selecionar um bloco mostra as suas propriedades (no iPhone abre a folha).
  // Um bloco acabado de largar da paleta fica selecionado mas não abre a folha,
  // para se poderem pôr vários blocos seguidos no iPhone.
  const selectedBlockId = selectedBlock?.id;
  const justAdded = useRef<string | null>(null);
  useEffect(() => {
    if (selectedBlockId) setSideTab('block');
    if (phone && selectedBlockId && justAdded.current !== selectedBlockId) setSheetOpen(true);
    justAdded.current = null;
  }, [phone, selectedBlockId]);

  const edges: Edge[] = model.connections.map((c) => {
    const from = model.blocks.find((b) => b.id === c.from);
    const label = from ? edgeLabel(from, c.fromPort) : '';
    return {
      id: c.id,
      source: c.from,
      sourceHandle: c.fromPort,
      target: c.to,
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

  const removeBlocks = useCallback(
    (ids: Set<string>) =>
      update((m) => ({
        ...m,
        blocks: m.blocks.filter((b) => !ids.has(b.id)),
        connections: m.connections.filter((c) => !ids.has(c.from) && !ids.has(c.to)),
      })),
    [update],
  );

  const selectOnly = useCallback((ids: string[]) => {
    const set = new Set(ids);
    setNodes((ns) => ns.map((n) => ({ ...n, selected: set.has(n.id) })));
    setSelectedEdges(new Set());
  }, []);

  const onNodesChange = useCallback(
    (changes: NodeChangeset<BlockNodeType>) => {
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
        update((m) => ({ ...m, blocks: m.blocks.map((b) => (pos.has(b.id) ? { ...b, position: pos.get(b.id)! } : b)) }), `move:${[...pos.keys()].join(',')}`);
      }
      const removed = changes.getByType('remove');
      if (removed.length) removeBlocks(new Set(removed.map((c) => c.id)));
    },
    [update, removeBlocks, selectMode],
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
      const port = c.sourceHandle ?? 'out';
      update((m) => {
        // Blocos com várias entradas (Sincronizar): fica a entrada escolhida ou a 1.ª livre.
        const target = m.blocks.find((b) => b.id === c.target);
        const ins = target ? inputPorts(target) : [];
        let toPort: string | undefined;
        if (ins.length) {
          const taken = new Set(m.connections.filter((x) => x.to === c.target && !(x.from === c.source && x.fromPort === port)).map((x) => x.toPort));
          toPort = c.targetHandle && ins.includes(c.targetHandle) ? c.targetHandle : (ins.find((p) => !taken.has(p)) ?? ins[0]);
        }
        return {
          ...m,
          // Cada saída tem uma só ligação: uma ligação nova substitui a anterior.
          connections: [
            ...m.connections.filter((x) => !(x.from === c.source && x.fromPort === port)),
            { id: uniqueId('c', m.connections.map((x) => x.id)), from: c.source, fromPort: port, to: c.target, ...(toPort ? { toPort } : {}) },
          ],
        };
      });
    },
    [update],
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
        const b = createBlock(type, { x: Math.round(position.x / g) * g, y: Math.round(position.y / g) * g }, m);
        newId = b.id;
        const next = { ...m, blocks: [...m.blocks, b] };
        return intoConnection ? spliceBlock(next, b.id, intoConnection) : next;
      });
      setTimeout(() => { justAdded.current = newId; selectOnly([newId]); }, 0);
    },
    [flow, update, snap, selectOnly],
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
    (_e: unknown, node: BlockNodeType) => {
      const b = model.blocks.find((x) => x.id === node.id);
      if (selectedIds.length > 1 || !canSplice(model, b)) { setSpliceEdge(null); return; }
      const w = node.measured?.width ?? BLOCK_W;
      const h = node.measured?.height ?? BLOCK_H;
      setSpliceEdge(edgeAtFlowRect(node.position.x, node.position.y, w, h, node.id));
    },
    [model, selectedIds.length, edgeAtFlowRect],
  );
  const onNodeDragStop = useCallback(
    (_e: unknown, node: BlockNodeType) => {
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

  const updateBlock = (b: Block) => update((m) => ({ ...m, blocks: m.blocks.map((x) => (x.id === b.id ? b : x)) }), `edit:${b.id}`);

  const focusBlock = (id: string) => {
    selectOnly([id]);
    const b = model.blocks.find((x) => x.id === id);
    if (b) flow.setCenter(b.position.x + 95, b.position.y + 30, { zoom: 1, duration: 300 });
  };

  // --- Edição: copiar, colar, duplicar, apagar, alinhar
  const copySel = useCallback(() => {
    const c = copyBlocks(model, new Set(selectedIds));
    if (c) { setClip(c); setNotice(`${c.blocks.length} bloco(s) copiado(s).`); }
  }, [model, selectedIds]);
  const paste = useCallback((c: Clip | null = clip) => {
    if (!c) return;
    let ids: string[] = [];
    update((m) => { const r = pasteClip(m, c); ids = r.ids; return r.model; });
    setTimeout(() => selectOnly(ids), 0);
  }, [clip, update, selectOnly]);
  const duplicate = useCallback(() => paste(copyBlocks(model, new Set(selectedIds))), [model, selectedIds, paste]);
  const deleteSel = useCallback(() => {
    const ids = new Set(selectedIds);
    const eds = selectedEdges;
    update((m) => ({
      ...m,
      blocks: m.blocks.filter((b) => !ids.has(b.id)),
      connections: m.connections.filter((c) => !eds.has(c.id) && !ids.has(c.from) && !ids.has(c.to)),
    }));
    setSelectedEdges(new Set());
  }, [selectedIds, selectedEdges, update]);
  const arrange = () => {
    const only = selectedIds.length > 1 ? new Set(selectedIds) : undefined;
    update((m) => autoLayout(m, only));
    setTimeout(() => flow.fitView({ padding: 0.1, duration: 300 }), 50);
  };
  const selectAll = () => selectOnly(model.blocks.map((b) => b.id));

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
        throw new Error('o ficheiro não é um modelo deste simulador');
      loadModel(migrateModel(m), `Modelo "${m.name}" importado e guardado na lista de modelos.`);
    } catch (e) {
      setNotice(`Não foi possível abrir o ficheiro: ${e instanceof Error ? e.message : String(e)}`);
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
        <button className="model-name" onClick={() => setModelsOpen(true)} title="Modelos guardados">{model.name} ▾</button>
        <div className="toolbar">
          <button onClick={() => setModelsOpen(true)} title="Modelos: novo, abrir, importar, exportar">📂<span className="lbl"> Modelos</span></button>
          <span className="sep" />
          <button onClick={undo} disabled={!canUndo} title="Desfazer (Ctrl+Z)">↶</button>
          <button onClick={redo} disabled={!canRedo} title="Refazer (Ctrl+Y)">↷</button>
          <span className="sep" />
          <button
            className="run-btn"
            onClick={runSimulationNow}
            disabled={issues.length > 0}
            title={issues.length ? 'Corrija os problemas do modelo para poder simular' : 'Correr a simulação'}
          >
            ▶<span className="lbl"> Simular</span>
          </button>
          <button
            className={`flow-btn ${flowCheck ? 'active' : ''}`}
            onClick={() => (flowCheck ? setFlowCheck(null) : startFlowCheck())}
            disabled={!flowCheck && issues.length > 0}
            title={issues.length ? 'Corrija os problemas do modelo para poder verificar o fluxo' : 'Ver as entidades a percorrer o fluxograma, passo a passo'}
          >
            🔍<span className="lbl"> Verificar fluxo</span>
          </button>
          <button className={`exp-btn ${experimentsOpen ? 'active' : ''}`} onClick={() => { setFlowCheck(null); setExperimentsOpen(true); }} title="Cenários: fazer variar parâmetros e comparar resultados">
            🧪<span className="lbl"> Experiências</span>
          </button>
          <span className="sep" />
          <button onClick={() => setSettingsOpen(true)} title="Definições e atualizações">⚙<span className="lbl"> Definições</span></button>
          <button onClick={() => setHelpOpen(true)} title="Ajuda: blocos, funções e exemplos">?<span className="lbl"> Ajuda</span></button>
        </div>
        <button className={issues.length ? 'status bad' : 'status ok'} onClick={() => setIssuesOpen((o) => !o)} title="Mostrar ou esconder a lista de problemas">
          {phone ? (issues.length ? `⚠ ${issues.length}` : '✓') : issues.length ? `${issues.length} problema(s)` : 'Modelo válido'}
        </button>
        {phone && (
          <button className="sheet-toggle" onClick={() => setSheetOpen((o) => !o)}>
            {sheetOpen ? (phone ? 'Fechar' : 'Fechar painel') : selectedBlock ? (phone ? 'Bloco' : 'Propriedades') : 'Modelo'}
          </button>
        )}
      </header>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {helpOpen && (
        <HelpDialog
          onClose={() => setHelpOpen(false)}
          onOpenExample={(m) => { setHelpOpen(false); loadModel(m, `Exemplo "${m.name.replace(/^Exemplo: /, '')}" aberto como modelo novo.`); }}
        />
      )}
      {modelsOpen && (
        <ModelsDialog
          current={model}
          currentId={modelId}
          onClose={() => setModelsOpen(false)}
          onOpen={(m, id) => loadModel(m, `Modelo "${m.name}" aberto.`, id)}
          onNew={() => loadModel(defaultModel(), 'Modelo novo criado.')}
          onImport={importFile}
          onNotice={setNotice}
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
          <div className="palette-title">Blocos</div>
          {PALETTE_ORDER.map((t) => {
            const info = BLOCK_CATALOG[t];
            return (
              <div
                key={t}
                className="palette-item"
                role="button"
                tabIndex={0}
                title={`${info.description}. Arraste para o fluxograma ou toque para adicionar ao centro.`}
                onPointerDown={(e) => palette.onPointerDown(t, e)}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); addBlock(t); } }}
                onContextMenu={(e) => e.preventDefault()}
              >
                <span className="palette-icon" style={{ background: info.color }}>{info.icon}</span>
                {info.label}
              </div>
            );
          })}
          <div className="palette-title palette-sep">Análise</div>
          <div
            className="palette-item results-item"
            role="button"
            tabIndex={0}
            title="Ver os últimos resultados deste modelo, sem simular de novo"
            onClick={() => setResults((r) => ({ mode: 'view', key: (r?.key ?? 0) + 1 }))}
            onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setResults((r) => ({ mode: 'view', key: (r?.key ?? 0) + 1 })); } }}
          >
            <span className="palette-icon results-icon">📊</span>
            Resultados
          </div>
          <p className="palette-help">Arraste um bloco para o fluxograma (ou toque para o pôr ao centro). Para ligar, arraste da saída (direita) até outro bloco, ou toque na saída e depois na entrada.</p>
        </nav>
        <main className="canvas" ref={canvasRef}>
          <ReactFlow
            nodes={shownNodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onNodeDrag={onNodeDrag}
            onNodeDragStop={onNodeDragStop}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            onPaneClick={() => { if (selectMode) selectOnly([]); }}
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
            {flowCheck && flowPlayer && <FlowOverlay player={flowPlayer} model={model} selected={flowSelected} onSelect={setFlowSelected} />}
            {!phone && !flowCheck && <MiniMap pannable zoomable bgColor={theme === 'dark' ? '#111827' : undefined} maskColor={theme === 'dark' ? 'rgba(0,0,0,0.5)' : undefined} />}
          </ReactFlow>
          <div className="canvas-tools">
            {tool('Selecionar', '⬚', () => { setSelectMode((s) => !s); }, { active: selectMode, title: 'Modo de seleção: arraste para selecionar vários blocos; toque para acrescentar' })}
            {tool('Tudo', '▣', selectAll, { title: 'Selecionar todos os blocos (Ctrl+A)' })}
            {tool('Duplicar', '⧉', duplicate, { disabled: selectedIds.length === 0, title: 'Duplicar a seleção (Ctrl+D)' })}
            {tool('Copiar', '⎘', copySel, { disabled: selectedIds.length === 0, title: 'Copiar a seleção (Ctrl+C)' })}
            {tool('Colar', '📋', () => paste(), { disabled: !clip, title: 'Colar (Ctrl+V)' })}
            {tool('Apagar', '🗑', deleteSel, { disabled: !hasSelection, title: 'Apagar blocos e ligações selecionados (Delete)' })}
            {tool('Alinhar', '⇶', arrange, { disabled: model.blocks.length === 0, title: selectedIds.length > 1 ? 'Alinhar automaticamente os blocos selecionados' : 'Alinhar automaticamente todo o fluxograma' })}
            {tool('Grelha', '#', () => setSnap((s) => !s), { active: snap, title: 'Grelha magnética' })}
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
          {selectedBlock && (
            <div className="side-tabs">
              <button className={sideTab === 'block' ? 'active' : ''} onClick={() => setSideTab('block')}>Bloco</button>
              <button className={sideTab === 'model' ? 'active' : ''} onClick={() => setSideTab('model')}>Modelo</button>
            </div>
          )}
          {showBlockTab ? (
            <PropertiesPanel
              key={selectedBlock.id}
              block={selectedBlock}
              model={model}
              issues={(issuesByBlock.get(selectedBlock.id) ?? []).map((i) => i.message)}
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
      {flowCheck && flowPlayer && <FlowCheckPanel player={flowPlayer} model={model} selected={flowSelected} onSelect={setFlowSelected} onClose={() => setFlowCheck(null)} />}
      {!flowCheck && issues.length > 0 && issuesOpen && (
        <footer className="issues">
          <div className="issues-title">Problemas no modelo ({issues.length}) <button className="icon-btn" onClick={() => setIssuesOpen(false)} title="Esconder">✕</button></div>
          <ul>
            {issues.map((i, k) => (
              <li key={k} className={i.ref && model.blocks.some((b) => b.id === i.ref) ? 'clickable' : ''} onClick={() => { if (i.ref && model.blocks.some((b) => b.id === i.ref)) focusBlock(i.ref); if (phone) setIssuesOpen(false); }}>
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
