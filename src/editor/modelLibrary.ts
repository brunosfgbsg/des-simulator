import type { Model } from '../model/types';
import { migrateModel } from '../model/migrate';
import { deleteResults } from '../run/lastResults';

/**
 * Biblioteca de modelos guardados no próprio dispositivo (localStorage), para
 * trabalhar em vários modelos sem ter de exportar ficheiros.
 */
const INDEX_KEY = 'des-simulator:library';
const MODEL_KEY = (id: string) => `des-simulator:library:${id}`;
const CURRENT_KEY = 'des-simulator:current';

export interface LibraryEntry {
  id: string;
  name: string;
  updated: number;
  blocks: number;
}

export function listModels(): LibraryEntry[] {
  try {
    const list = JSON.parse(localStorage.getItem(INDEX_KEY) ?? '[]') as LibraryEntry[];
    return list.sort((a, b) => b.updated - a.updated);
  } catch {
    return [];
  }
}

function writeIndex(list: LibraryEntry[]) {
  localStorage.setItem(INDEX_KEY, JSON.stringify(list));
}

export function newLibraryId(): string {
  return `m${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
}

export function saveToLibrary(id: string, m: Model) {
  localStorage.setItem(MODEL_KEY(id), JSON.stringify(m));
  const list = listModels().filter((e) => e.id !== id);
  list.push({ id, name: m.name, updated: Date.now(), blocks: m.blocks.length });
  writeIndex(list);
}

export function loadFromLibrary(id: string): Model | null {
  try {
    const raw = localStorage.getItem(MODEL_KEY(id));
    return raw ? migrateModel(JSON.parse(raw) as Model) : null;
  } catch {
    return null;
  }
}

export function deleteFromLibrary(id: string) {
  localStorage.removeItem(MODEL_KEY(id));
  deleteResults(id);
  writeIndex(listModels().filter((e) => e.id !== id));
}

export function getCurrentId(): string | null {
  return localStorage.getItem(CURRENT_KEY);
}

export function setCurrentId(id: string) {
  localStorage.setItem(CURRENT_KEY, id);
}
