import { ViewportPortal, useViewport } from '@xyflow/react';
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import type { TraceEntry } from '../engine/simulator';
import type { Model } from '../model/types';
import { edgePath } from './FlowCheck';
import { tr } from '../i18n';

/** Tempo de cada ligação percorrida pelo token (ms). */
export const TOKEN_MOVE_MS = 450;
/** Espera antes do primeiro movimento: dá tempo a mudar de separador. */
const START_DELAY_MS = 350;

/**
 * Avança o token do acontecimento pelas ligações percorridas na rotina.
 * Devolve o índice do movimento atual (-1 antes de começar) e se já acabou.
 */
export function useEventToken(actions: TraceEntry[] | undefined, key: string) {
  const moves = (actions ?? []).filter((a) => a.kind === 'move');
  const [idx, setIdx] = useState(-1);
  useEffect(() => {
    setIdx(-1);
    if (!moves.length) {
      const t = setTimeout(() => setIdx(0), START_DELAY_MS);
      return () => clearTimeout(t);
    }
    let i = -1;
    let timer: ReturnType<typeof setTimeout>;
    const tick = () => {
      i++;
      setIdx(i);
      if (i < moves.length) timer = setTimeout(tick, TOKEN_MOVE_MS);
    };
    timer = setTimeout(tick, START_DELAY_MS);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return { moves, idx, done: idx >= moves.length };
}

/**
 * Entidades retiradas na rotina: número da entidade e quantos movimentos do
 * token aconteceram antes de ser retirada (para a mostrar a partir daí).
 */
export function removedEntities(actions: TraceEntry[] | undefined, model: Model): { id: number; afterMoves: number }[] {
  const out: { id: number; afterMoves: number }[] = [];
  let moves = 0;
  for (const a of actions ?? []) {
    if (a.kind === 'move') moves++;
    else if (a.kind === 'leaveQueue') {
      const b = model.blocks.find((x) => x.id === a.blockId);
      if (b?.type === 'evRemove' && b.which === 'first') out.push({ id: a.entity, afterMoves: moves });
    }
  }
  return out;
}

/** Blocos já alcançados pelo token: a cabeça da rotina e o destino de cada movimento feito. */
export function reachedBlocks(routineId: string, moves: TraceEntry[], idx: number): Set<string> {
  const s = new Set<string>([routineId]);
  for (let i = 0; i < Math.min(idx + 1, moves.length); i++) {
    s.add(moves[i].blockId);
    if (i < idx || idx >= moves.length) s.add(moves[i].to!);
  }
  return s;
}

/** O token do acontecimento a percorrer a ligação atual (camada sobre o fluxograma). */
export function EventToken({ model, moves, idx, entity, removed = [] }: { model: Model; moves: TraceEntry[]; idx: number; entity: number; removed?: { id: number; afterMoves: number }[] }) {
  const { zoom } = useViewport();
  const k = Math.min(1.6, Math.max(1, 0.8 / zoom));
  if (!moves.length || idx < 0) return null;
  const i = Math.min(idx, moves.length - 1);
  const m = moves[i];
  const conn = model.connections.find((c) => c.from === m.blockId && c.fromPort === (m.port ?? 'out') && c.to === m.to);
  const d = conn ? edgePath(conn.id) : null;
  if (!d) return null;
  const r = [...removed].reverse().find((x) => i >= x.afterMoves);
  return (
    <ViewportPortal>
      <div
        key={`${i}-${conn!.id}`}
        className="flow-dot moving ev-token"
        style={{ offsetPath: `path('${d}')`, transform: `scale(${k})`, animationDuration: `${TOKEN_MOVE_MS}ms` }}
        title={entity ? tr(`Token do acontecimento (entidade n.º ${entity})`, `Event token (entity #${entity})`) : tr('Token do acontecimento', 'Event token')}
      >
        {entity ? `${tr('A', 'C')}${entity}` : ''}
        {r && <span className="ev-token-r" title={tr(`Entidade retirada n.º ${r.id}`, `Removed entity #${r.id}`)}>R{r.id}</span>}
      </div>
    </ViewportPortal>
  );
}

/**
 * Depois de a rotina terminar: o token salta do bloco Terminar acontecimento
 * para o separador do próximo acontecimento da lista de acontecimentos futuros,
 * para se ver o ciclo do motor (retirar da lista → avançar o relógio → executar a rotina).
 */
export function EventJump({ fromBlock, toRoutine, label }: { fromBlock: string; toRoutine: string; label: string }) {
  const [pos, setPos] = useState<{ x: number; y: number; tx: number; ty: number; go: boolean; gone: boolean } | null>(null);
  useEffect(() => {
    const a = document.querySelector(`.react-flow__node[data-id="${CSS.escape(fromBlock)}"]`)?.getBoundingClientRect();
    const b = document.querySelector(`.routine-tab[data-routine="${CSS.escape(toRoutine)}"]`)?.getBoundingClientRect();
    if (!a || !b) { setPos(null); return; }
    setPos({ x: a.left + a.width / 2, y: a.top + a.height / 2, tx: b.left + b.width / 2, ty: b.top + b.height / 2, go: false, gone: false });
    const t1 = setTimeout(() => setPos((p) => (p ? { ...p, go: true } : p)), 60);
    const t2 = setTimeout(() => setPos((p) => (p ? { ...p, gone: true } : p)), 60 + JUMP_MS + 250);
    return () => { clearTimeout(t1); clearTimeout(t2); };
  }, [fromBlock, toRoutine]);
  if (!pos) return null;
  const x = pos.go ? pos.tx : pos.x;
  const y = pos.go ? pos.ty : pos.y;
  return createPortal(
    <div className={`ev-jump ${pos.gone ? 'gone' : ''}`} style={{ transform: `translate(${x}px, ${y}px)`, transitionDuration: `${JUMP_MS}ms` }}>
      <span className="ev-jump-dot" />
      <span className="ev-jump-label">{label}</span>
    </div>,
    document.body,
  );
}

/** Duração do salto do token para o separador do acontecimento seguinte (ms). */
export const JUMP_MS = 650;
