import { useMemo } from 'react';
import {
  Background,
  Controls,
  MiniMap,
  ReactFlow,
  useNodesState,
  type Edge,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import pizzaria from './model/examples/pizzaria.json';
import type { Model } from './model/types';
import { validateModel } from './model/validate';
import { BlockNode, type BlockNodeType } from './editor/BlockNode';
import { summarizeBlock } from './editor/blockCatalog';

const nodeTypes = { block: BlockNode };

/**
 * Passo 1: visualizador do modelo da pizaria, para confirmar o formato JSON.
 * O editor completo (paleta, ligações, propriedades) chega no passo 2.
 */
export default function App() {
  const model = pizzaria as Model;
  const issues = useMemo(() => validateModel(model), [model]);
  const issueRefs = new Set(issues.map((i) => i.ref));
  const resourceName = (id: string) => model.resources.find((r) => r.id === id)?.name ?? `?${id}`;

  const [nodes, , onNodesChange] = useNodesState<BlockNodeType>(
    model.blocks.map((b) => ({
      id: b.id,
      type: 'block',
      position: b.position,
      data: { block: b, summary: summarizeBlock(b, resourceName), hasIssue: issueRefs.has(b.id) },
    })),
  );
  const edges: Edge[] = model.connections.map((c) => ({
    id: c.id,
    source: c.from,
    sourceHandle: c.fromPort,
    target: c.to,
    type: 'smoothstep',
  }));

  return (
    <div className="app">
      <header className="topbar">
        <strong>DES Simulator</strong>
        <span className="model-name">{model.name}</span>
        <span className={issues.length ? 'status bad' : 'status ok'}>
          {issues.length ? `${issues.length} problema(s) no modelo` : 'Modelo válido'}
        </span>
      </header>
      <main className="canvas">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          fitView
          fitViewOptions={{ padding: 0.05 }}
          minZoom={0.2}
        >
          <Background />
          <Controls />
          <MiniMap pannable zoomable />
        </ReactFlow>
      </main>
      {issues.length > 0 && (
        <aside className="issues">
          <ul>{issues.map((i, k) => <li key={k}>{i.message}</li>)}</ul>
        </aside>
      )}
    </div>
  );
}
