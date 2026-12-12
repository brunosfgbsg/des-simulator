import { Handle, Position, type Node, type NodeProps } from '@xyflow/react';
import type { Block } from '../model/types';
import { outputPorts, hasInput } from '../model/types';
import { BLOCK_CATALOG } from './blockCatalog';

export type BlockNodeData = { block: Block; summary: string; hasIssue: boolean };
export type BlockNodeType = Node<BlockNodeData, 'block'>;

export function BlockNode({ data, selected }: NodeProps<BlockNodeType>) {
  const { block, summary, hasIssue } = data;
  const info = BLOCK_CATALOG[block.type];
  const ports = outputPorts(block);
  const portLabel = (p: string) =>
    block.type === 'decide' ? (block.branches.find((b) => b.port === p)?.label ?? 'Senão') : '';

  return (
    <div
      className="block-node"
      style={{ borderColor: hasIssue ? '#dc2626' : info.color, boxShadow: selected ? `0 0 0 2px ${info.color}55` : undefined }}
    >
      {hasInput(block) && <Handle type="target" position={Position.Left} />}
      <div className="block-head" style={{ background: info.color }}>
        <span className="block-icon">{info.icon}</span> {info.label}
      </div>
      <div className="block-body">
        <div className="block-name">{block.name}</div>
        {summary && <div className="block-summary">{summary}</div>}
      </div>
      {ports.map((p, i) => (
        <Handle
          key={p}
          id={p}
          type="source"
          position={Position.Right}
          style={{ top: `${((i + 1) / (ports.length + 1)) * 100}%` }}
        >
          {block.type === 'decide' && <span className="port-label">{portLabel(p)}</span>}
        </Handle>
      ))}
    </div>
  );
}
