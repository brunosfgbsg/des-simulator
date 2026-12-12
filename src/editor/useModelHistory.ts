import { useCallback, useEffect, useRef, useState } from 'react';
import type { Model } from '../model/types';
import { migrateModel } from '../model/migrate';
import { syncQueueNames } from '../model/queues';
import { syncResourceIds } from '../model/resources';
import { getCurrentId, loadFromLibrary, newLibraryId, saveToLibrary, setCurrentId } from './modelLibrary';

/** Chave usada pelas versões ≤ 0.1.1 (um só modelo). */
const LEGACY_KEY = 'des-simulator:model';
const MAX_HISTORY = 100;

/** Modelo aberto da última vez (ou o da versão antiga, passado para a biblioteca). */
export function loadInitialModel(fallback: () => Model): { id: string; model: Model } {
  const cur = getCurrentId();
  const m = cur ? loadFromLibrary(cur) : null;
  if (cur && m) return { id: cur, model: m };
  const id = newLibraryId();
  let model: Model | null = null;
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (raw) model = migrateModel(JSON.parse(raw) as Model);
  } catch {
    model = null;
  }
  return { id, model: model ?? fallback() };
}

/**
 * Estado do modelo com desfazer/refazer e gravação automática no dispositivo.
 * `update(fn, coalesceKey)`: alterações seguidas com a mesma chave (ex.: escrever
 * num campo, arrastar um bloco) contam como um só passo para o desfazer.
 */
export function useModelHistory(initial: () => Model) {
  const [state, setState] = useState(() => {
    const { id, model } = loadInitialModel(initial);
    return { id, past: [] as Model[], present: migrateModel(model), future: [] as Model[] };
  });
  const lastKey = useRef<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => {
      saveToLibrary(state.id, state.present);
      setCurrentId(state.id);
    }, 300);
    return () => clearTimeout(t);
  }, [state.id, state.present]);

  const update = useCallback((fn: (m: Model) => Model, coalesceKey?: string) => {
    setState((s) => {
      const next = syncResourceIds(syncQueueNames(fn(s.present)));
      if (next === s.present) return s;
      const coalesce = coalesceKey !== undefined && coalesceKey === lastKey.current;
      lastKey.current = coalesceKey ?? null;
      return {
        ...s,
        past: coalesce ? s.past : [...s.past, s.present].slice(-MAX_HISTORY),
        present: next,
        future: [],
      };
    });
  }, []);

  /** Substitui o modelo atual (desfazível), mantendo o mesmo lugar na biblioteca. */
  const replace = useCallback((m: Model) => update(() => m), [update]);

  /** Abre outro modelo da biblioteca (ou um novo, sem id), com histórico limpo. */
  const open = useCallback((m: Model, id?: string) => {
    lastKey.current = null;
    setState({ id: id ?? newLibraryId(), past: [], present: migrateModel(m), future: [] });
  }, []);

  const undo = useCallback(() => {
    lastKey.current = null;
    setState((s) => (s.past.length ? { ...s, past: s.past.slice(0, -1), present: s.past[s.past.length - 1], future: [s.present, ...s.future] } : s));
  }, []);
  const redo = useCallback(() => {
    lastKey.current = null;
    setState((s) => (s.future.length ? { ...s, past: [...s.past, s.present], present: s.future[0], future: s.future.slice(1) } : s));
  }, []);

  return { model: state.present, modelId: state.id, update, replace, open, undo, redo, canUndo: state.past.length > 0, canRedo: state.future.length > 0 };
}
