import { useRef, useState } from 'react';
import type { Model } from '../model/types';
import { deleteFromLibrary, listModels, loadFromLibrary, newLibraryId, saveToLibrary } from './modelLibrary';

interface Props {
  current: Model;
  currentId: string;
  onClose: () => void;
  onOpen: (m: Model, id: string) => void;
  onNew: () => void;
  onExample: () => void;
  onImport: (f: File) => void;
  onNotice: (msg: string) => void;
}

function fileName(m: Model): string {
  return `${m.name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || 'modelo'}.json`;
}

/** Exporta o modelo: no iPhone/iPad usa a folha de partilha (Guardar em Ficheiros, AirDrop...). */
async function exportModel(m: Model): Promise<string> {
  const text = JSON.stringify(m, null, 2);
  const file = new File([text], fileName(m), { type: 'application/json' });
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await nav.share({ files: [file], title: m.name });
      return '';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return '';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return `Exportado para ${file.name}.`;
}

const fmtDate = (t: number) => new Date(t).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });

export function ModelsDialog({ current, currentId, onClose, onOpen, onNew, onExample, onImport, onNotice }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [, refresh] = useState(0);
  // garante que o modelo atual aparece com o estado mais recente
  saveToLibrary(currentId, current);
  const list = listModels();

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal models" onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          Modelos
          <button className="icon-btn close" onClick={onClose} title="Fechar">✕</button>
        </div>
        <p className="panel-desc">Os modelos ficam guardados neste dispositivo e funcionam sem internet. Exporte para os passar para outro dispositivo.</p>
        <div className="models-actions">
          <button className="primary-btn" onClick={onNew}>＋ Novo</button>
          <button className="small-btn" onClick={() => fileRef.current?.click()}>📂 Importar ficheiro</button>
          <button className="small-btn" onClick={async () => { const msg = await exportModel(current); if (msg) onNotice(msg); }}>⤓ Exportar atual</button>
          <button className="small-btn" onClick={onExample}>★ Exemplo da pizaria</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) onImport(f); e.target.value = ''; }} />
        <ul className="models-list">
          {list.map((e) => (
            <li key={e.id} className={e.id === currentId ? 'current' : ''}>
              <button className="models-open" onClick={() => { if (e.id === currentId) return onClose(); const m = loadFromLibrary(e.id); if (m) onOpen(m, e.id); }}>
                <strong>{e.name}</strong>
                <span className="muted">{e.blocks} bloco(s) · {fmtDate(e.updated)}{e.id === currentId ? ' · aberto' : ''}</span>
              </button>
              <button
                className="icon-btn"
                title="Duplicar"
                onClick={() => {
                  const m = loadFromLibrary(e.id);
                  if (m) { saveToLibrary(newLibraryId(), { ...m, name: `${m.name} (cópia)` }); refresh((x) => x + 1); }
                }}
              >
                ⧉
              </button>
              <button
                className="icon-btn"
                title="Apagar"
                disabled={e.id === currentId}
                onClick={() => {
                  if (window.confirm(`Apagar o modelo "${e.name}" deste dispositivo? Não é possível desfazer.`)) { deleteFromLibrary(e.id); refresh((x) => x + 1); }
                }}
              >
                🗑
              </button>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
