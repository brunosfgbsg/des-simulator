import { useEffect } from 'react';
import { Handle, Position, useUpdateNodeInternals, type Node, type NodeProps } from '@xyflow/react';
import type { Block } from '../model/types';
import { outputPorts, hasInput, inputPorts } from '../model/types';
import { BLOCK_CATALOG, portLabel } from './blockCatalog';
import { tr } from '../i18n';

export type BlockNodeData = { block: Block; summary: string; issues: string[]; queueName?: string };
export type BlockNodeType = Node<BlockNodeData, 'block'>;

export function BlockNode({ id, data, selected }: NodeProps<BlockNodeType>) {
  const { block, summary, issues, queueName } = data;
  const info = BLOCK_CATALOG[block.type];
  const ports = outputPorts(block);
  const ins = inputPorts(block);
  const bad = issues.length > 0;
  const ent = entityBadge(block);
  const diamond = block.type === 'decide';
  // Quando as portas mudam (Separar → Duplicar, entradas do Sincronizar, ramos do Decidir),
  // o React Flow tem de voltar a medir os pontos de ligação, senão os novos não aceitam ligações.
  const updateInternals = useUpdateNodeInternals();
  const portsKey = `${ports.join(',')}|${ins.join(',')}`;
  useEffect(() => updateInternals(id), [id, portsKey, updateInternals]);

  return (
    <div
      className={`block-node t-${block.type} ${bad ? 'has-issue' : ''} ${selected ? 'selected' : ''}`}
      style={diamond ? undefined : { borderColor: bad ? '#dc2626' : info.color, boxShadow: selected ? `0 0 0 3px ${info.color}66` : undefined }}
      title={bad ? issues.join('\n') : undefined}
    >
      {hasInput(block) && ins.length === 0 && <Handle type="target" position={Position.Left} className="h-in" />}
      {ins.map((p, i) => (
        <Handle key={p} id={p} type="target" position={Position.Left} className="h-in" style={{ top: `${((i + 1) / (ins.length + 1)) * 100}%` }}>
          <span className="port-label in">{i + 1}</span>
        </Handle>
      ))}
      {diamond && (
        <svg className="diamond-bg" viewBox="0 0 160 100" preserveAspectRatio="none" aria-hidden>
          {selected && <polygon points="80,-3 165,50 80,103 -5,50" fill="none" stroke={`${info.color}55`} strokeWidth={6} />}
          <polygon points="80,2 158,50 80,98 2,50" className="diamond-shape" stroke={bad ? '#dc2626' : info.color} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
        </svg>
      )}
      {diamond && (
        <div className="diamond-badges">
          {ent && <span className={`ent-badge ent-${ent.cls}`} title={ent.title}>{ent.text}</span>}
          {bad && <span className="issue-badge" aria-label={tr(`${issues.length} problema(s)`, `${issues.length} problem(s)`)}>⚠ {issues.length}</span>}
        </div>
      )}
      {diamond && (
        <div className="diamond-body">
          <span className="block-icon" style={{ color: info.color }}>{info.icon}</span>
          <div className="block-name">{block.name}</div>
          {summary && <div className="block-summary">{summary}</div>}
        </div>
      )}
      {!diamond && <div className="block-head" style={{ background: info.color }}>
        <span className="block-icon">{info.icon}</span> <span className="block-label">{info.label}</span>
        {ent && <span className={`ent-badge ent-${ent.cls}`} title={ent.title}>{ent.text}</span>}
        {bad && <span className="issue-badge" aria-label={tr(`${issues.length} problema(s)`, `${issues.length} problem(s)`)}>⚠ {issues.length}</span>}
      </div>}
      {!diamond && <div className="block-body">
        <div className="block-name">{block.name}</div>
        {summary && <div className="block-summary">{summary}</div>}
        {queueName && <div className="block-queue" title={tr('Fila de espera deste bloco', 'Queue of this block')}>⧗ {queueName}</div>}
      </div>}
      {queueName && <div className="queue-glyph" aria-hidden><i /><i /><i /></div>}
      {ports.map((p, i) => (
        <Handle
          key={p}
          id={p}
          type="source"
          position={diamond ? diamondPort(block, p).position : Position.Right}
          className={`h-out ${diamond ? `h-${diamondPort(block, p).position}` : ''}`}
          style={diamond ? diamondPort(block, p).style : { top: `${((i + 1) / (ports.length + 1)) * 100}%` }}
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
  const A = { text: tr('A', 'C'), cls: 'a', title: tr('Entidade atual (a do acontecimento)', "Current entity (the event's entity)") };
  const R = { text: 'R', cls: 'r', title: tr('Entidade retirada (a última retirada de um ficheiro nesta rotina)', 'Removed entity (the last one removed from a file in this routine)') };
  const of = (ref: string | undefined) => (ref === 'removed' ? R : A);
  switch (b.type) {
    case 'evSchedule': return b.entity === 'new' ? { text: 'N', cls: 'n', title: tr('Entidade nova (nasce quando o acontecimento ocorrer)', 'New entity (created when the event occurs)') } : of(b.entity);
    case 'evInsert': case 'evDispose': return of(b.entity);
    case 'evRemove': return b.which === 'current' ? A : { text: '→R', cls: 'r', title: tr('Retira a primeira do ficheiro: passa a ser a entidade retirada', 'Removes the first one from the file: it becomes the removed entity') };
    case 'assign': case 'record': return of(b.entity);
    case 'decide': return b.mode === 'chance' ? null : of(b.entity);
    default: return null;
  }
}

/**
 * Saídas do Decidir (losango): o 1.º ramo sai pelo vértice da direita, o
 * "senão" pelo vértice de baixo, o 2.º ramo pelo de cima e os restantes pela
 * direita, espaçados.
 */
function diamondPort(b: Block, port: string): { position: Position; style: React.CSSProperties } {
  if (b.type !== 'decide') return { position: Position.Right, style: {} };
  if (port === b.elsePort) return { position: Position.Bottom, style: { left: '50%' } };
  const k = b.branches.findIndex((br) => br.port === port);
  if (k === 0) return { position: Position.Right, style: { top: '50%' } };
  if (k === 1) return { position: Position.Top, style: { left: '50%' } };
  return { position: Position.Right, style: { top: `${Math.min(90, 50 + (k - 1) * 14)}%` } };
}
