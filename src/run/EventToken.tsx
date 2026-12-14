import { ViewportPortal, useViewport } from '@xyflow/react';
import { useEffect, useState } from 'react';
import type { TraceEntry } from '../engine/simulator';
import type { Model } from '../model/types';
import { edgePath } from './FlowCheck';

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
export function EventToken({ model, moves, idx, entity }: { model: Model; moves: TraceEntry[]; idx: number; entity: number }) {
  const { zoom } = useViewport();
  const k = Math.min(1.6, Math.max(1, 0.8 / zoom));
  if (!moves.length || idx < 0) return null;
  const i = Math.min(idx, moves.length - 1);
  const m = moves[i];
  const conn = model.connections.find((c) => c.from === m.blockId && c.fromPort === (m.port ?? 'out') && c.to === m.to);
  const d = conn ? edgePath(conn.id) : null;
  if (!d) return null;
  return (
    <ViewportPortal>
      <div
        key={`${i}-${conn!.id}`}
        className="flow-dot moving ev-token"
        style={{ offsetPath: `path('${d}')`, transform: `scale(${k})`, animationDuration: `${TOKEN_MOVE_MS}ms` }}
        title={entity ? `Token do acontecimento (entidade n.º ${entity})` : 'Token do acontecimento'}
      >
        {entity || ''}
      </div>
    </ViewportPortal>
  );
}
