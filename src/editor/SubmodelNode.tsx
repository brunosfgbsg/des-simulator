import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import type { Submodel } from '../model/types';
import { tr } from '../i18n';

export const SUBMODEL_COLOR = '#475569';

export type SubmodelNodeData = {
  sub: Submodel;
  /** Número de blocos lá dentro (a qualquer profundidade). */
  blockCount: number;
  issues: string[];
  onOpen: (id: string) => void;
};
export type SubmodelNodeType = Node<SubmodelNodeData, 'submodel'>;

/** Caixa de um submodelo: entradas à esquerda, saídas à direita, botão para abrir. */
export function SubmodelNode({ id, data, selected }: NodeProps<SubmodelNodeType>) {
  const { sub, blockCount, issues, onOpen } = data;
  const bad = issues.length > 0;
  const updateInternals = useUpdateNodeInternals();
  const portsKey = `${sub.inputs.length}|${sub.outputs.length}`;
  useEffect(() => updateInternals(id), [id, portsKey, updateInternals]);
  const top = (i: number, n: number) => `${((i + 1) / (n + 1)) * 100}%`;
  const rows = Math.max(sub.inputs.length, sub.outputs.length);

  return (
    <div
      className={`block-node t-submodel ${bad ? 'has-issue' : ''} ${selected ? 'selected' : ''}`}
      style={{ borderColor: bad ? '#dc2626' : SUBMODEL_COLOR, boxShadow: selected ? `0 0 0 3px ${SUBMODEL_COLOR}66` : undefined, minHeight: 62 + Math.max(0, rows - 2) * 18 }}
      title={bad ? issues.join('\n') : tr('Submodelo: toque duas vezes ou em "Abrir" para ver o conteúdo', 'Submodel: double-tap or tap "Open" to see the contents')}
      onDoubleClick={(e) => { e.stopPropagation(); onOpen(id); }}
    >
      {sub.inputs.map((p, i) => (
        <Handle key={`in${i + 1}`} id={`in${i + 1}`} type="target" position={Position.Left} className="h-in" style={{ top: top(i, sub.inputs.length) }}>
          {sub.inputs.length > 1 && <span className="port-label in sub-port">{p.label}</span>}
        </Handle>
      ))}
      <div className="block-head" style={{ background: SUBMODEL_COLOR }}>
        <span className="block-icon">▦</span> Submodelo
        {bad && <span className="issue-badge" aria-label={tr(`${issues.length} problema(s)`, `${issues.length} problem(s)`)}>⚠ {issues.length}</span>}
      </div>
      <div className="block-body">
        <div className="block-name">{sub.name}</div>
        <div className="block-summary">{tr(`${blockCount} bloco(s) · ${sub.inputs.length} entr. · ${sub.outputs.length} saída(s)`, `${blockCount} block(s) · ${sub.inputs.length} in · ${sub.outputs.length} out`)}</div>
        <button className="sub-open nodrag" onClick={(e) => { e.stopPropagation(); onOpen(id); }} title={tr('Abrir o submodelo', 'Open the submodel')}>{tr('Abrir ›', 'Open ›')}</button>
      </div>
      <div className="sub-stack" aria-hidden />
      {sub.outputs.map((p, i) => (
        <Handle key={`out${i + 1}`} id={`out${i + 1}`} type="source" position={Position.Right} className="h-out" style={{ top: top(i, sub.outputs.length) }}>
          {sub.outputs.length > 1 && <span className="port-label sub-port">{p.label}</span>}
        </Handle>
      ))}
    </div>
  );
}

export type PortNodeData = { kind: 'in' | 'out'; port: string; label: string; linked: boolean };
export type PortNodeType = Node<PortNodeData, 'port'>;

/** Ponto de entrada ou de saída desenhado dentro de um submodelo. */
export function PortNode({ data, selected }: NodeProps<PortNodeType>) {
  const { kind, port, label, linked } = data;
  return (
    <div className={`port-node ${kind} ${selected ? 'selected' : ''} ${linked ? '' : 'unlinked'}`} title={kind === 'in' ? tr('As entidades entram no submodelo por aqui', 'Entities enter the submodel here') : tr('As entidades saem do submodelo por aqui', 'Entities leave the submodel here')}>
      {kind === 'out' && <Handle id={port} type="target" position={Position.Left} className="h-in" />}
      <span className="port-node-icon">{kind === 'in' ? '⇥' : '⇤'}</span>
      <span className="port-node-label">{label}</span>
      {kind === 'in' && <Handle id={port} type="source" position={Position.Right} className="h-out" />}
    </div>
  );
}
