import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import type { Block } from '../model/types';
import { outputPorts, hasInput, inputPorts } from '../model/types';
import { BLOCK_CATALOG, portLabel } from './blockCatalog';

export type BlockNodeData = { block: Block; summary: string; issues: string[]; queueName?: string };
export type BlockNodeType = Node<BlockNodeData, 'block'>;

export function BlockNode({ id, data, selected }: NodeProps<BlockNodeType>) {
  const { block, summary, issues, queueName } = data;
  const info = BLOCK_CATALOG[block.type];
  const ports = outputPorts(block);
  const ins = inputPorts(block);
  const bad = issues.length > 0;
  const ent = entityBadge(block);
  // Quando as portas mudam (Separar → Duplicar, entradas do Sincronizar, ramos do Decidir),
  // o React Flow tem de voltar a medir os pontos de ligação, senão os novos não aceitam ligações.
  const updateInternals = useUpdateNodeInternals();
  const portsKey = `${ports.join(',')}|${ins.join(',')}`;
  useEffect(() => updateInternals(id), [id, portsKey, updateInternals]);

  return (
    <div
      className={`block-node t-${block.type} ${bad ? 'has-issue' : ''} ${selected ? 'selected' : ''}`}
      style={{ borderColor: bad ? '#dc2626' : info.color, boxShadow: selected ? `0 0 0 3px ${info.color}66` : undefined }}
      title={bad ? issues.join('\n') : undefined}
    >
      {hasInput(block) && ins.length === 0 && <Handle type="target" position={Position.Left} className="h-in" />}
      {ins.map((p, i) => (
        <Handle key={p} id={p} type="target" position={Position.Left} className="h-in" style={{ top: `${((i + 1) / (ins.length + 1)) * 100}%` }}>
          <span className="port-label in">{i + 1}</span>
        </Handle>
      ))}
      <div className="block-head" style={{ background: info.color }}>
        <span className="block-icon">{info.icon}</span> <span className="block-label">{info.label}</span>
        {ent && <span className={`ent-badge ent-${ent.cls}`} title={ent.title}>{ent.text}</span>}
        {bad && <span className="issue-badge" aria-label={`${issues.length} problema(s)`}>⚠ {issues.length}</span>}
      </div>
      <div className="block-body">
        <div className="block-name">{block.name}</div>
        {summary && <div className="block-summary">{summary}</div>}
        {queueName && <div className="block-queue" title="Fila de espera deste bloco">⧗ {queueName}</div>}
      </div>
      {queueName && <div className="queue-glyph" aria-hidden><i /><i /><i /></div>}
      {ports.map((p, i) => (
        <Handle
          key={p}
          id={p}
          type="source"
          position={Position.Right}
          className="h-out"
          style={{ top: `${((i + 1) / (ports.length + 1)) * 100}%` }}
        >
          {(block.type === 'decide' || block.type === 'separate') && portLabel(block, p) && <span className="port-label">{portLabel(block, p)}</span>}
          {block.type === 'match' && <span className="port-label">{i + 1}</span>}
        </Handle>
      ))}
    </div>
  );
}

/**
 * Planeamento de Acontecimentos: com que entidade o bloco trabalha.
 * A = atual (a do acontecimento), R = retirada (a última retirada de um ficheiro), N = nova.
 */
function entityBadge(b: Block): { text: string; cls: string; title: string } | null {
  if (b.routine === undefined) return null;
  const A = { text: 'A', cls: 'a', title: 'Entidade atual (a do acontecimento)' };
  const R = { text: 'R', cls: 'r', title: 'Entidade retirada (a última retirada de um ficheiro nesta rotina)' };
  const of = (ref: string | undefined) => (ref === 'removed' ? R : A);
  switch (b.type) {
    case 'evSchedule': return b.entity === 'new' ? { text: 'N', cls: 'n', title: 'Entidade nova (nasce quando o acontecimento ocorrer)' } : of(b.entity);
    case 'evInsert': case 'evDispose': return of(b.entity);
    case 'evRemove': return b.which === 'current' ? A : { text: '→R', cls: 'r', title: 'Retira a primeira do ficheiro: passa a ser a entidade retirada' };
    case 'assign': case 'record': return of(b.entity);
    case 'decide': return b.mode === 'chance' ? null : of(b.entity);
    default: return null;
  }
}
