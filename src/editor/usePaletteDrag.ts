import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import type { BlockType } from '../model/types';

export interface PaletteGhost {
  type: BlockType;
  x: number;
  y: number;
  overCanvas: boolean;
}

const MOVE_THRESHOLD = 8;
const LONG_PRESS_MS = 300;

/**
 * Arrastar blocos da paleta para o fluxograma, com rato, caneta ou dedo.
 * Usa eventos de ponteiro (o arrastar HTML5 não funciona no iPhone/iPad).
 * - Rato: começa a arrastar ao mover alguns píxeis.
 * - Toque: começa ao mover na direção do fluxograma (a outra direção continua
 *   a deslizar a paleta) ou ao manter o dedo pousado um instante.
 * Um toque simples continua a adicionar o bloco no centro (onTap).
 */
export function usePaletteDrag(opts: {
  isOverCanvas: (x: number, y: number) => boolean;
  onDrop: (type: BlockType, x: number, y: number) => void;
  onTap: (type: BlockType) => void;
  /** Chamado enquanto se arrasta (para realçar onde o bloco vai ficar). */
  onMove?: (type: BlockType, x: number, y: number) => void;
  /** Chamado quando o arrastar acaba (largado ou cancelado). */
  onEnd?: () => void;
}) {
  const optsRef = useRef(opts);
  optsRef.current = opts;
  const [ghost, setGhost] = useState<PaletteGhost | null>(null);
  const st = useRef<{
    type: BlockType;
    pointerId: number;
    x0: number;
    y0: number;
    dragging: boolean;
    touch: boolean;
    timer?: ReturnType<typeof setTimeout>;
    cancelled: boolean;
    /** Eixo em que a paleta desliza: um toque nesse eixo é deslizar, não arrastar. */
    scrollAxis: 'x' | 'y';
  } | null>(null);

  const finish = useCallback(() => {
    const s = st.current;
    if (s?.timer) clearTimeout(s.timer);
    st.current = null;
    setGhost(null);
    optsRef.current.onEnd?.();
  }, []);

  useEffect(() => {
    const move = (e: PointerEvent) => {
      const s = st.current;
      if (!s || e.pointerId !== s.pointerId) return;
      const dx = e.clientX - s.x0;
      const dy = e.clientY - s.y0;
      if (s.cancelled) return;
      if (!s.dragging) {
        if (Math.hypot(dx, dy) < MOVE_THRESHOLD) return;
        if (s.timer) clearTimeout(s.timer);
        if (s.touch) {
          // Movimento ao longo da paleta: deixa o iOS deslizá-la.
          const along = s.scrollAxis === 'x' ? Math.abs(dx) : Math.abs(dy);
          const across = s.scrollAxis === 'x' ? Math.abs(dy) : Math.abs(dx);
          if (along >= across) { s.cancelled = true; return; }
        }
        s.dragging = true;
      }
      const over = optsRef.current.isOverCanvas(e.clientX, e.clientY);
      setGhost({ type: s.type, x: e.clientX, y: e.clientY, overCanvas: over });
      optsRef.current.onMove?.(s.type, e.clientX, e.clientY);
    };
    const up = (e: PointerEvent) => {
      const s = st.current;
      if (!s || e.pointerId !== s.pointerId) return;
      if (s.dragging) {
        if (optsRef.current.isOverCanvas(e.clientX, e.clientY)) optsRef.current.onDrop(s.type, e.clientX, e.clientY);
      } else if (!s.cancelled) {
        optsRef.current.onTap(s.type);
      }
      finish();
    };
    const cancel = (e: PointerEvent) => {
      const s = st.current;
      if (!s || e.pointerId !== s.pointerId) return;
      // O browser tomou conta do gesto (deslizar a paleta).
      finish();
    };
    // Enquanto se arrasta, impede o iOS de deslizar a página ou a paleta.
    const touchMove = (e: TouchEvent) => {
      if (st.current?.dragging) e.preventDefault();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('touchmove', touchMove, { passive: false });
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
      window.removeEventListener('touchmove', touchMove);
    };
  }, [finish]);

  const onPointerDown = useCallback((type: BlockType, e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const touch = e.pointerType !== 'mouse';
    // Liberta a captura implícita do toque para recebermos os movimentos na janela.
    if (touch && (e.target as Element).hasPointerCapture?.(e.pointerId)) (e.target as Element).releasePointerCapture(e.pointerId);
    const pal = (e.currentTarget as HTMLElement).parentElement;
    const scrollAxis: 'x' | 'y' = pal && pal.clientWidth > pal.clientHeight ? 'x' : 'y';
    const s = { type, pointerId: e.pointerId, x0: e.clientX, y0: e.clientY, dragging: false, touch, cancelled: false, scrollAxis } as NonNullable<typeof st.current>;
    if (touch) {
      s.timer = setTimeout(() => {
        if (st.current !== s || s.cancelled) return;
        s.dragging = true;
        navigator.vibrate?.(10);
        setGhost({ type, x: s.x0, y: s.y0, overCanvas: false });
      }, LONG_PRESS_MS);
    }
    st.current = s;
  }, []);

  return { ghost, onPointerDown };
}
