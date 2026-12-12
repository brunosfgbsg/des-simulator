import { useCallback, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  Background,
  Controls,
  MarkerType,
  MiniMap,
  ReactFlow,
  ReactFlowProvider,
  useReactFlow,
  type Connection as FlowConnection,
  type Edge,
  type EdgeChangeset,
  type NodeChangeset,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import pizzaria from '../model/examples/pizzaria.json';
import type { Block, BlockType, Model } from '../model/types';
import { MODEL_FORMAT_VERSION } from '../model/types';
import { validateModel } from '../model/validate';
import { createBlock, emptyModel, uniqueId } from '../model/factory';
import { migrateModel } from '../model/migrate';
import { ModelContext } from './modelContext';
import { BlockNode, type BlockNodeType } from './BlockNode';
import { BLOCK_CATALOG, PALETTE_ORDER, summarizeBlock } from './blockCatalog';
import { PropertiesPanel } from './PropertiesPanel';
import { ModelPanel } from './ModelPanel';
import { loadSavedModel, useModelHistory } from './useModelHistory';
import { useMediaQuery } from './useMediaQuery';
import { SettingsDialog } from './SettingsDialog';
import { SimulationPanel } from '../run/SimulationPanel';

const nodeTypes = { block: BlockNode };
const DRAG_MIME = 'application/des-block';
const example = () => structuredClone(pizzaria) as Model;

function isTyping(): boolean {
  const el = document.activeElement;
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT');
}

function EditorInner() {
  const { model, update, replace, undo, redo, canUndo, canRedo } = useModelHistory(() => loadSavedModel() ?? example());
  const issues = useMemo(() => validateModel(model), [model]);
  const flow = useReactFlow();
  const canvasRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [selectedEdges, setSelectedEdges] = useState<Set<string>>(new Set());
  const phone = useMediaQuery('(max-width: 700px)');
  const [sheetOpen, setSheetOpen] = useState(false);
  const [issuesOpen, setIssuesOpen] = useState(!phone);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [runModel, setRunModel] = useState<Model | null>(null);

  // --- Nós: o modelo é a fonte de verdade; o estado local guarda medidas e seleção.
  const [nodes, setNodes] = useState<BlockNodeType[]>([]);
  useEffect(() => {
    const issueRefs = new Set(issues.map((i) => i.ref));
    const resourceName = (id: string) => model.resources.find((r) => r.id === id)?.name ?? (id ? `?${id}` : '(sem recurso)');
    setNodes((prev) => {
      const byId = new Map(prev.map((n) => [n.id, n]));
      return model.blocks.map((b) => ({
        ...byId.get(b.id),
        id: b.id,
        type: 'block' as const,
        position: b.position,
        data: { block: b, summary: summarizeBlock(b, resourceName), hasIssue: issueRefs.has(b.id) },
      }));
    });
  }, [model, issues]);

  const selectedIds = nodes.filter((n) => n.selected).map((n) => n.id);
  const selectedBlock = selectedIds.length === 1 ? model.blocks.find((b) => b.id === selectedIds[0]) : undefined;

  // No iPhone o painel lateral é uma folha inferior que abre ao selecionar um bloco.
  const selectedBlockId = selectedBlock?.id;
  useEffect(() => {
    if (phone && selectedBlockId) setSheetOpen(true);
  }, [phone, selectedBlockId]);

  const edges: Edge[] = model.connections.map((c) => ({
    id: c.id,
    source: c.from,
    sourceHandle: c.fromPort,
    target: c.to,
    type: 'smoothstep',
    selected: selectedEdges.has(c.id),
    interactionWidth: 24,
    markerEnd: { type: MarkerType.ArrowClosed, width: 16, height: 16 },
  }));

  const removeBlocks = useCallback(
    (ids: Set<string>) =>
      update((m) => ({
        ...m,
        blocks: m.blocks.filter((b) => !ids.has(b.id)),
        connections: m.connections.filter((c) => !ids.has(c.from) && !ids.has(c.to)),
      })),
    [update],
  );

  const onNodesChange = useCallback(
    (changes: NodeChangeset<BlockNodeType>) => {
      setNodes((ns) => changes.applyTo(ns));
      const moved = changes.getByType('position').filter((c) => c.position);
      if (moved.length) {
        const pos = new Map(moved.map((c) => [c.id, c.position!]));
        update((m) => ({ ...m, blocks: m.blocks.map((b) => (pos.has(b.id) ? { ...b, position: pos.get(b.id)! } : b)) }), `move:${[...pos.keys()].join(',')}`);
      }
      const removed = changes.getByType('remove');
      if (removed.length) removeBlocks(new Set(removed.map((c) => c.id)));
    },
    [update, removeBlocks],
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
      update((m) => ({
        ...m,
        // Cada saída tem uma só ligação: uma ligação nova substitui a anterior.
        connections: [
          ...m.connections.filter((x) => !(x.from === c.source && x.fromPort === port)),
          { id: uniqueId('c', m.connections.map((x) => x.id)), from: c.source, fromPort: port, to: c.target },
        ],
      }));
    },
    [update],
  );

  const addBlock = useCallback(
    (type: BlockType, screen?: { x: number; y: number }) => {
      let point = screen;
      if (!point) {
        const r = canvasRef.current!.getBoundingClientRect();
        point = { x: r.left + r.width / 2 - 95, y: r.top + r.height / 2 - 30 };
      }
      const position = flow.screenToFlowPosition(point);
      let newId = '';
      update((m) => {
        const b = createBlock(type, { x: Math.round(position.x), y: Math.round(position.y) }, m);
        newId = b.id;
        return { ...m, blocks: [...m.blocks, b] };
      });
      // seleciona o bloco novo
      setTimeout(() => setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === newId }))), 0);
    },
    [flow, update],
  );

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    const type = e.dataTransfer.getData(DRAG_MIME) as BlockType;
    if (type && type in BLOCK_CATALOG) addBlock(type, { x: e.clientX - 95, y: e.clientY - 20 });
  };

  const updateBlock = (b: Block) => update((m) => ({ ...m, blocks: m.blocks.map((x) => (x.id === b.id ? b : x)) }), `edit:${b.id}`);

  const selectBlock = (id: string) => {
    setNodes((ns) => ns.map((n) => ({ ...n, selected: n.id === id })));
    const b = model.blocks.find((x) => x.id === id);
    if (b) flow.setCenter(b.position.x + 95, b.position.y + 30, { zoom: 1, duration: 300 });
  };

  // Reenquadra depois de o layout (paleta, painéis) assentar, útil em ecrãs pequenos.
  useEffect(() => {
    const t = setTimeout(() => flow.fitView({ padding: 0.1 }), 150);
    return () => clearTimeout(t);
  }, [flow, phone]);

  // --- Teclado: desfazer / refazer
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping() || !(e.ctrlKey || e.metaKey)) return;
      const k = e.key.toLowerCase();
      if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); }
      else if ((k === 'z' && e.shiftKey) || k === 'y') { e.preventDefault(); redo(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [undo, redo]);

  // --- Ficheiros
  const loadModel = (m: Model, msg: string) => {
    replace(m);
    setNodes([]);
    setSelectedEdges(new Set());
    setNotice(msg);
    setTimeout(() => flow.fitView({ padding: 0.1 }), 50);
  };
  const exportModel = () => {
    const blob = new Blob([JSON.stringify(model, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${model.name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || 'modelo'}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const importFile = async (file: File) => {
    try {
      const m = JSON.parse(await file.text()) as Model;
      if (m.formatVersion !== MODEL_FORMAT_VERSION || !Array.isArray(m.blocks) || !Array.isArray(m.connections))
        throw new Error('o ficheiro não é um modelo deste simulador');
      loadModel(migrateModel(m), `Modelo "${m.name}" aberto.`);
    } catch (e) {
      setNotice(`Não foi possível abrir o ficheiro: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="app">
      <header className="topbar">
        <strong>DES Simulator</strong>
        <span className="model-name">{model.name}</span>
        <div className="toolbar">
          <button onClick={() => (model.blocks.length === 0 || window.confirm('Começar um modelo novo? O atual será substituído (exporte-o primeiro se o quiser guardar).')) && loadModel(emptyModel(), 'Modelo novo.')} title="Novo modelo">＋<span className="lbl"> Novo</span></button>
          <button onClick={() => fileRef.current?.click()} title="Abrir ficheiro JSON">📂<span className="lbl"> Abrir</span></button>
          <button onClick={exportModel} title="Exportar para JSON">⤓<span className="lbl"> Exportar</span></button>
          <button onClick={() => loadModel(example(), 'Exemplo da pizaria carregado.')} title="Carregar o exemplo">★<span className="lbl"> Exemplo</span></button>
          <span className="sep" />
          <button onClick={undo} disabled={!canUndo} title="Desfazer (Ctrl+Z)">↶</button>
          <button onClick={redo} disabled={!canRedo} title="Refazer (Ctrl+Y)">↷</button>
          <span className="sep" />
          <button
            className="run-btn"
            onClick={() => setRunModel(structuredClone(model))}
            disabled={issues.length > 0}
            title={issues.length ? 'Corrija os problemas do modelo para poder simular' : 'Correr a simulação'}
          >
            ▶<span className="lbl"> Simular</span>
          </button>
          <span className="sep" />
          <button onClick={() => setSettingsOpen(true)} title="Definições e atualizações">⚙<span className="lbl"> Definições</span></button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) importFile(f); e.target.value = ''; }} />
        <button className={issues.length ? 'status bad' : 'status ok'} onClick={() => setIssuesOpen((o) => !o)} title="Mostrar ou esconder a lista de problemas">
          {issues.length ? `${issues.length} problema(s)` : 'Modelo válido'}
        </button>
        {phone && (
          <button className="sheet-toggle" onClick={() => setSheetOpen((o) => !o)}>
            {sheetOpen ? 'Fechar painel' : selectedBlock ? 'Propriedades' : 'Modelo'}
          </button>
        )}
      </header>
      {settingsOpen && <SettingsDialog onClose={() => setSettingsOpen(false)} />}
      {runModel && <SimulationPanel model={runModel} onClose={() => setRunModel(null)} />}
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
                draggable
                title={`${info.description}. Arraste para o fluxograma ou clique para adicionar.`}
                onDragStart={(e) => { e.dataTransfer.setData(DRAG_MIME, t); e.dataTransfer.effectAllowed = 'move'; }}
                onClick={() => addBlock(t)}
              >
                <span className="palette-icon" style={{ background: info.color }}>{info.icon}</span>
                {info.label}
              </div>
            );
          })}
          <p className="palette-help">Ligue a saída (direita) de um bloco à entrada (esquerda) de outro. Toque num bloco ou numa ligação para o editar ou apagar.</p>
        </nav>
        <main className="canvas" ref={canvasRef} onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'move'; }} onDrop={onDrop}>
          <ReactFlow
            nodes={nodes}
            edges={edges}
            nodeTypes={nodeTypes}
            onNodesChange={onNodesChange}
            onEdgesChange={onEdgesChange}
            onConnect={onConnect}
            deleteKeyCode={['Delete', 'Backspace']}
            fitView
            fitViewOptions={{ padding: 0.1 }}
            minZoom={0.2}
            snapToGrid
            snapGrid={[10, 10]}
          >
            <Background />
            <Controls />
            {!phone && <MiniMap pannable zoomable />}
          </ReactFlow>
          {selectedEdges.size > 0 && (
            <button
              className="floating-delete"
              onClick={() => {
                const ids = selectedEdges;
                update((m) => ({ ...m, connections: m.connections.filter((c) => !ids.has(c.id)) }));
                setSelectedEdges(new Set());
              }}
            >
              Apagar ligação
            </button>
          )}
        </main>
        <ModelContext.Provider value={model}>
        <aside className={`side ${phone ? 'sheet' : ''} ${phone && !sheetOpen ? 'hidden' : ''}`}>
          {selectedBlock ? (
            <PropertiesPanel
              key={selectedBlock.id}
              block={selectedBlock}
              model={model}
              onChange={updateBlock}
              onDelete={() => removeBlocks(new Set([selectedBlock.id]))}
              onRemovePort={(port) => update((m) => ({ ...m, connections: m.connections.filter((c) => !(c.from === selectedBlock.id && c.fromPort === port)) }))}
            />
          ) : (
            <ModelPanel model={model} onChange={(m, key) => update(() => m, key)} />
          )}
        </aside>
        </ModelContext.Provider>
      </div>
      {issues.length > 0 && issuesOpen && (
        <footer className="issues">
          <div className="issues-title">Problemas no modelo ({issues.length})</div>
          <ul>
            {issues.map((i, k) => (
              <li key={k} className={i.ref && model.blocks.some((b) => b.id === i.ref) ? 'clickable' : ''} onClick={() => { if (i.ref) selectBlock(i.ref); if (phone) setIssuesOpen(false); }}>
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
