import type { Model, ModelMode } from '../model/types';
import { modelMode } from '../model/types';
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
  /** Modo de simulação (em entradas antigas pode faltar: Fluxo do Processo). */
  mode?: ModelMode;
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

export function saveToLibrary(id: string, m: Model, updated?: number) {
  const raw = JSON.stringify(m);
  const prev = listModels().find((e) => e.id === id);
  // gravar o mesmo conteúdo não muda a data (importante para a sincronização)
  if (updated === undefined && prev && localStorage.getItem(MODEL_KEY(id)) === raw) return;
  localStorage.setItem(MODEL_KEY(id), raw);
  const list = listModels().filter((e) => e.id !== id);
  list.push({ id, name: m.name, updated: updated ?? Date.now(), blocks: m.blocks.length, mode: modelMode(m) });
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

// ---------------------------------------------------------------------------
// Ficheiro com todos os modelos (biblioteca), para guardar numa pasta na nuvem
// e abrir noutro dispositivo. Não há servidor: o ficheiro fica onde o utilizador escolher.
// ---------------------------------------------------------------------------

export const LIBRARY_FILE_KIND = 'des-simulator-library';
export const LIBRARY_FILE_NAME = 'DES Simulator - modelos.json';
const SYNC_KEY = 'des-simulator:last-cloud-save';

export interface LibraryFile {
  kind: typeof LIBRARY_FILE_KIND;
  version: 1;
  exportedAt: number;
  models: { id: string; updated: number; model: Model }[];
}

export function isLibraryFile(x: unknown): x is LibraryFile {
  return !!x && typeof x === 'object' && (x as LibraryFile).kind === LIBRARY_FILE_KIND && Array.isArray((x as LibraryFile).models);
}

export function exportLibrary(): LibraryFile {
  const models = listModels()
    .map((e) => ({ id: e.id, updated: e.updated, model: loadFromLibrary(e.id) }))
    .filter((e): e is { id: string; updated: number; model: Model } => !!e.model);
  return { kind: LIBRARY_FILE_KIND, version: 1, exportedAt: Date.now(), models };
}

export interface MergeResult {
  added: string[];
  updated: string[];
  unchanged: number;
  /** Modelos deste dispositivo mais recentes do que a cópia do ficheiro (ficam como estão). */
  newerHere: string[];
}

/**
 * Junta os modelos do ficheiro à biblioteca: os que não existem são
 * acrescentados, os que são mais recentes no ficheiro substituem os locais e
 * os que foram alterados depois neste dispositivo ficam como estão.
 * Modelos apagados num dispositivo não são apagados no outro.
 */
export function mergeLibrary(file: LibraryFile): MergeResult {
  const local = new Map(listModels().map((e) => [e.id, e]));
  const r: MergeResult = { added: [], updated: [], unchanged: 0, newerHere: [] };
  for (const { id, updated, model } of file.models) {
    if (!id || !model || !Array.isArray(model.blocks)) continue;
    const here = local.get(id);
    if (!here) {
      saveToLibrary(id, migrateModel(model), updated);
      r.added.push(id);
    } else if (updated > here.updated) {
      saveToLibrary(id, migrateModel(model), updated);
      r.updated.push(id);
    } else if (updated < here.updated) {
      r.newerHere.push(here.name);
    } else r.unchanged++;
  }
  return r;
}

export function getLastCloudSave(): number | null {
  const v = Number(localStorage.getItem(SYNC_KEY));
  return Number.isFinite(v) && v > 0 ? v : null;
}

export function setLastCloudSave(t: number) {
  localStorage.setItem(SYNC_KEY, String(t));
}

/**
 * Conteúdo a gravar num ficheiro de modelos que já existe: os modelos deste
 * dispositivo mais os que só estão no ficheiro (por exemplo, criados no outro
 * dispositivo), ficando sempre a versão mais recente de cada um. Assim, gravar
 * nunca faz desaparecer do ficheiro modelos de outro dispositivo.
 */
export function libraryUnion(existing: LibraryFile | null): { file: LibraryFile; keptFromFile: number } {
  const mine = exportLibrary();
  if (!existing) return { file: mine, keptFromFile: 0 };
  const byId = new Map(mine.models.map((e) => [e.id, e]));
  let keptFromFile = 0;
  for (const e of existing.models) {
    if (!e?.id || !e.model) continue;
    const here = byId.get(e.id);
    if (!here) keptFromFile++;
    if (!here || e.updated > here.updated) byId.set(e.id, e);
  }
  return { file: { ...mine, models: [...byId.values()] }, keptFromFile };
}
