/**
 * Acesso a ficheiros no computador (Chrome/Edge no Mac, Windows, Linux) pela
 * File System Access API: a app pergunta onde guardar e, depois, consegue
 * voltar a gravar no MESMO ficheiro sem criar cópias. No iPhone/iPad (Safari)
 * esta API não existe e usa-se a folha de partilha.
 */

/* Tipos mínimos (a API ainda não está nos tipos do TypeScript para DOM). */
interface FsWritable { write(data: Blob | string): Promise<void>; close(): Promise<void> }
export interface FsFileHandle {
  kind: 'file';
  name: string;
  getFile(): Promise<File>;
  createWritable(): Promise<FsWritable>;
  queryPermission?(d: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
  requestPermission?(d: { mode: 'read' | 'readwrite' }): Promise<PermissionState>;
}
interface PickerType { description: string; accept: Record<string, string[]> }
interface FsWindow {
  showSaveFilePicker?: (o: { suggestedName?: string; types?: PickerType[]; id?: string; startIn?: string }) => Promise<FsFileHandle>;
  showOpenFilePicker?: (o: { types?: PickerType[]; id?: string; multiple?: boolean; startIn?: string }) => Promise<FsFileHandle[]>;
}
const fsWin = () => window as unknown as FsWindow;

/** true no Chrome/Edge de computador (onde é possível escolher o local e regravar o mesmo ficheiro). */
export function hasFileSystemAccess(): boolean {
  return typeof window !== 'undefined' && typeof fsWin().showSaveFilePicker === 'function' && typeof fsWin().showOpenFilePicker === 'function';
}

function typesFor(name: string): PickerType[] {
  const ext = name.toLowerCase().endsWith('.csv') ? '.csv' : '.json';
  return ext === '.csv'
    ? [{ description: 'CSV', accept: { 'text/csv': ['.csv'] } }]
    : [{ description: 'JSON', accept: { 'application/json': ['.json'] } }];
}

const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError';

/** Pergunta onde guardar (o sistema avisa se o ficheiro já existir). null = cancelado. */
export async function pickSaveFile(suggestedName: string, id = 'des-simulator'): Promise<FsFileHandle | null> {
  try {
    return await fsWin().showSaveFilePicker!({ suggestedName, types: typesFor(suggestedName), id, startIn: 'documents' });
  } catch (e) {
    if (isAbort(e)) return null;
    throw e;
  }
}

/** Pergunta que ficheiro abrir. null = cancelado. */
export async function pickOpenFile(id = 'des-simulator'): Promise<FsFileHandle | null> {
  try {
    const [h] = await fsWin().showOpenFilePicker!({ types: typesFor('.json'), id, startIn: 'documents' });
    return h ?? null;
  } catch (e) {
    if (isAbort(e)) return null;
    throw e;
  }
}

export async function writeHandle(h: FsFileHandle, data: Blob | string) {
  const w = await h.createWritable();
  await w.write(data);
  await w.close();
}

/** Garante a permissão (o Chrome pode perguntar ao utilizador). Tem de ser chamado após um toque/clique. */
export async function ensurePermission(h: FsFileHandle, mode: 'read' | 'readwrite'): Promise<boolean> {
  if (!h.queryPermission || !h.requestPermission) return true;
  if ((await h.queryPermission({ mode })) === 'granted') return true;
  return (await h.requestPermission({ mode })) === 'granted';
}

// ---------------------------------------------------------------------------
// Ficheiro de modelos escolhido pelo utilizador (o "handle" guarda-se no
// IndexedDB, porque o localStorage não o consegue guardar).
// ---------------------------------------------------------------------------
const DB = 'des-simulator-files';
const STORE = 'handles';
const LIB_KEY = 'library-file';

function openDb(): Promise<IDBDatabase> {
  return new Promise((res, rej) => {
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE);
    r.onsuccess = () => res(r.result);
    r.onerror = () => rej(r.error);
  });
}

async function tx<T>(mode: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openDb();
  try {
    return await new Promise<T>((res, rej) => {
      const r = f(db.transaction(STORE, mode).objectStore(STORE));
      r.onsuccess = () => res(r.result);
      r.onerror = () => rej(r.error);
    });
  } finally {
    db.close();
  }
}

export async function getLibraryHandle(): Promise<FsFileHandle | null> {
  if (!hasFileSystemAccess() || typeof indexedDB === 'undefined') return null;
  try {
    return ((await tx('readonly', (s) => s.get(LIB_KEY))) as FsFileHandle | undefined) ?? null;
  } catch {
    return null;
  }
}

export async function setLibraryHandle(h: FsFileHandle | null) {
  try {
    await tx<unknown>('readwrite', (s) => (h ? s.put(h, LIB_KEY) : s.delete(LIB_KEY)) as IDBRequest<unknown>);
  } catch { /* sem IndexedDB: pergunta outra vez da próxima */ }
}
