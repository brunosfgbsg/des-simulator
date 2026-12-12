import { useEffect, useState } from 'react';

/** Aspeto da app: claro, escuro ou automático (segue o sistema do iPad/iPhone). */
export type ThemeChoice = 'light' | 'dark' | 'auto';
export type Theme = 'light' | 'dark';

const KEY = 'des-simulator:theme';
const listeners = new Set<() => void>();
const darkQuery = () => window.matchMedia('(prefers-color-scheme: dark)');

export function getThemeChoice(): ThemeChoice {
  const v = localStorage.getItem(KEY);
  return v === 'light' || v === 'dark' || v === 'auto' ? v : 'light';
}

export function resolveTheme(c: ThemeChoice = getThemeChoice()): Theme {
  return c === 'auto' ? (darkQuery().matches ? 'dark' : 'light') : c;
}

function apply() {
  const t = resolveTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="color-scheme"]')?.setAttribute('content', t);
  listeners.forEach((l) => l());
}

export function setThemeChoice(c: ThemeChoice) {
  localStorage.setItem(KEY, c);
  apply();
}

/** Aplica o tema guardado e acompanha as mudanças do sistema (modo automático). */
export function initTheme() {
  apply();
  darkQuery().addEventListener?.('change', () => getThemeChoice() === 'auto' && apply());
}

/** Tema efetivo atual, atualizado quando muda. */
export function useTheme(): Theme {
  const [t, setT] = useState<Theme>(() => resolveTheme());
  useEffect(() => {
    const l = () => setT(resolveTheme());
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return t;
}
