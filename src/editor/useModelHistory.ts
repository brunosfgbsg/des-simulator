import { useCallback, useEffect, useRef, useState } from 'react';
import type { Model } from '../model/types';
import { migrateModel } from '../model/migrate';
import { syncQueueNames } from '../model/queues';

const STORAGE_KEY = 'des-simulator:model';
const MAX_HISTORY = 100;

export function loadSavedModel(): Model | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? migrateModel(JSON.parse(raw) as Model) : null;
  } catch {
    return null;
  }
}

/**
 * Estado do modelo com desfazer/refazer e gravação automática no browser.
 * `update(fn, coalesceKey)`: alterações seguidas com a mesma chave (ex.: escrever
 * num campo, arrastar um bloco) contam como um só passo para o desfazer.
 */
export function useModelHistory(initial: () => Model) {
  const [state, setState] = useState(() => ({ past: [] as Model[], present: initial(), future: [] as Model[] }));
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(state.present)), 300);
    return () => clearTimeout(t);
  }, [state.present]);

  const update = useCallback((fn: (m: Model) => Model, coalesceKey?: string) => {
    setState((s) => {
      const next = syncQueueNames(fn(s.present));
      if (next === s.present) return s;
      const coalesce = coalesceKey !== undefined && coalesceKey === lastKey.current;
      lastKey.current = coalesceKey ?? null;
      return {
        past: coalesce ? s.past : [...s.past, s.present].slice(-MAX_HISTORY),
        present: next,
        future: [],
      };
    });
  }, []);

  const replace = useCallback((m: Model) => update(() => m), [update]);

  const undo = useCallback(() => {
    lastKey.current = null;
    setState((s) => (s.past.length ? { past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s));
  }, []);
  const redo = useCallback(() => {
    lastKey.current = null;
    setState((s) => (s.future.length ? { past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s));
  }, []);

  return { model: state.present, update, replace, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
