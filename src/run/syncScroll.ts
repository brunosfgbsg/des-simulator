import { useEffect, type RefObject } from 'react';

/**
 * Deslocamento horizontal sincronizado: quando se desloca uma tabela
 * `.table-scroll.sync` dentro do contentor, todas as outras acompanham, para
 * que as colunas das várias secções fiquem sempre alinhadas.
 */
export function useSyncedScroll(container: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const el = container.current;
    if (!el) return;
    // Só a tabela que o utilizador está a deslocar comanda as outras (evita ecos).
    let leader: HTMLElement | null = null;
    const onStart = (e: Event) => {
      leader = (e.target as HTMLElement | null)?.closest?.('.table-scroll.sync') ?? null;
    };
    const onScroll = (e: Event) => {
      const src = e.target;
      if (!(src instanceof HTMLElement) || !src.classList.contains('sync')) return;
      if (leader && leader !== src) return;
      for (const other of el.querySelectorAll<HTMLElement>('.table-scroll.sync')) if (other !== src && other.scrollLeft !== src.scrollLeft) other.scrollLeft = src.scrollLeft;
    };
    const starts = ['touchstart', 'pointerdown', 'wheel'] as const;
    for (const t of starts) el.addEventListener(t, onStart, { capture: true, passive: true });
    el.addEventListener('scroll', onScroll, true);
    return () => {
      for (const t of starts) el.removeEventListener(t, onStart, { capture: true });
      el.removeEventListener('scroll', onScroll, true);
    };
  }, [container]);
}

/** Largura mínima de uma tabela com colunas fixas: ocupa o contentor ou a soma das colunas. */
export const tableWidth = (cols: number[]) => ({ width: `max(100%, ${cols.reduce((a, b) => a + b, 0)}px)` });
