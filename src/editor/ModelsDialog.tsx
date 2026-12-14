import { useRef, useState } from 'react';
import { MODE_SHORT } from '../model/types';
import type { Model } from '../model/types';
import {
  deleteFromLibrary, exportLibrary, getLastCloudSave, isLibraryFile, LIBRARY_FILE_NAME, listModels, loadFromLibrary,
  mergeLibrary, newLibraryId, saveToLibrary, setLastCloudSave,
} from './modelLibrary';

interface Props {
  current: Model;
  currentId: string;
  onClose: () => void;
  onOpen: (m: Model, id: string) => void;
  onNew: () => void;
  onImport: (f: File) => void;
  onNotice: (msg: string) => void;
}

function fileName(m: Model): string {
  return `${m.name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || 'modelo'}.json`;
}

/** Exporta o modelo: no iPhone/iPad usa a folha de partilha (Guardar em Ficheiros, AirDrop...). */
async function exportModel(m: Model): Promise<string> {
  const r = await shareFile(new File([JSON.stringify(m, null, 2)], fileName(m), { type: 'application/json' }), m.name);
  return r === 'downloaded' ? `Exportado para ${fileName(m)}.` : '';
}

/** Partilha um ficheiro (folha de partilha no iPad/iPhone) ou descarrega-o no computador. */
export async function shareFile(file: File, title: string): Promise<'shared' | 'cancelled' | 'downloaded'> {
  const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
  if (nav.share && nav.canShare?.({ files: [file] }) && matchMedia('(pointer: coarse)').matches) {
    try {
      await nav.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
    }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(file);
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  return 'downloaded';
}

const fmtDate = (t: number) => new Date(t).toLocaleString('pt-PT', { dateStyle: 'short', timeStyle: 'short' });

export function ModelsDialog({ current, currentId, onClose, onOpen, onNew, onImport, onNotice }: Props) {
  const fileRef = useRef<HTMLInputElement>(null);
  const cloudRef = useRef<HTMLInputElement>(null);
  const [, refresh] = useState(0);
  const [cloudMsg, setCloudMsg] = useState('');
  const lastSave = getLastCloudSave();
  // garante que o modelo atual aparece com o estado mais recente
  saveToLibrary(currentId, current);
  const list = listModels();
  const changedSince = lastSave === null ? list.length : list.filter((e) => e.updated > lastSave).length;

  const saveToCloud = async () => {
    const data = exportLibrary();
    const file = new File([JSON.stringify(data, null, 1)], LIBRARY_FILE_NAME, { type: 'application/json' });
    const r = await shareFile(file, 'Modelos DES Simulator');
    if (r === 'cancelled') return setCloudMsg('Cancelado. Nada foi guardado.');
    setLastCloudSave(data.exportedAt);
    setCloudMsg(r === 'shared'
      ? `${data.models.length} modelo(s) enviados. Se escolheu "Guardar em Ficheiros" › iCloud Drive, o outro dispositivo já os pode abrir. ` +
        'Se o iOS criou uma cópia com outro nome (por exemplo "… 2.json"), pode apagar a antiga na app Ficheiros.'
      : `${data.models.length} modelo(s) guardados em "${LIBRARY_FILE_NAME}".`);
  };

  const openFromCloud = async (files: File[]) => {
    const msgs: string[] = [];
    let reloadCurrent = false;
    for (const f of files) {
      let data: unknown;
      try { data = JSON.parse(await f.text()); } catch { msgs.push(`${f.name}: não é um ficheiro de modelos.`); continue; }
      if (isLibraryFile(data)) {
        const r = mergeLibrary(data);
        if (r.updated.includes(currentId)) reloadCurrent = true;
        msgs.push(
          [`${r.added.length} modelo(s) novo(s)`, `${r.updated.length} atualizado(s)`, `${r.unchanged} sem alterações`].join(', ') + '.' +
          (r.newerHere.length ? ` Mantive a versão deste dispositivo, mais recente, de: ${r.newerHere.join(', ')}.` : ''),
        );
      } else if (files.length === 1) {
        return onImport(f);
      } else msgs.push(`${f.name}: abra os modelos soltos um de cada vez.`);
    }
    if (reloadCurrent) {
      const m = loadFromLibrary(currentId);
      if (m) { onOpen(m, currentId); onNotice(`Modelos do iCloud: ${msgs.join(' ')}`); return; }
    }
    setCloudMsg(msgs.join(' '));
    refresh((x) => x + 1);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal models" onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          Modelos
          <button className="icon-btn close" onClick={onClose} title="Fechar">✕</button>
        </div>
        <p className="panel-desc">Os modelos ficam guardados neste dispositivo e funcionam sem internet. Para os ter também no outro dispositivo, use o iCloud (abaixo).</p>
        <div className="models-actions">
          <button className="primary-btn" onClick={onNew}>＋ Novo</button>
          <button className="small-btn" onClick={() => fileRef.current?.click()}>📂 Importar ficheiro</button>
          <button className="small-btn" onClick={async () => { const msg = await exportModel(current); if (msg) onNotice(msg); }}>⤓ Exportar atual</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void openFromCloud([f]); }} />
        <input ref={cloudRef} type="file" accept=".json,application/json" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void openFromCloud(fs); }} />
        <fieldset className="cloud-sync">
          <legend>☁ iCloud: passar os modelos entre o iPad e o iPhone</legend>
          <div className="models-actions">
            <button className="primary-btn" onClick={saveToCloud}>☁↑ Guardar todos no iCloud</button>
            <button className="small-btn" onClick={() => cloudRef.current?.click()}>☁↓ Abrir do iCloud</button>
          </div>
          <p className="panel-desc">
            <b>Guardar:</b> na folha de partilha escolha "Guardar em Ficheiros" › iCloud Drive, sempre na mesma pasta. O ficheiro tem
            sempre o mesmo nome; se o iOS perguntar, escolha <b>Substituir</b>. Quem decide o nome final é o iOS (a app não consegue ver o
            iCloud), por isso, se aparecer uma cópia como "… 2.json", apague a antiga na app Ficheiros.{' '}
            <b>Abrir:</b> no outro dispositivo escolha o ficheiro mais recente (pode escolher vários). Os modelos juntam-se aos deste
            dispositivo: fica sempre a versão mais recente de cada um e nada é apagado. Os ficheiros ficam só na sua conta iCloud.
          </p>
          <p className="panel-desc">
            {lastSave ? `Última cópia para o iCloud: ${fmtDate(lastSave)}.` : 'Ainda não guardou os modelos no iCloud neste dispositivo.'}
            {lastSave && changedSince > 0 ? ` ${changedSince} modelo(s) alterado(s) desde então.` : ''}
          </p>
          {cloudMsg && <p className="cloud-msg">{cloudMsg}</p>}
        </fieldset>
        <ul className="models-list">
          {list.map((e) => (
            <li key={e.id} className={e.id === currentId ? 'current' : ''}>
              <button className="models-open" onClick={() => { if (e.id === currentId) return onClose(); const m = loadFromLibrary(e.id); if (m) onOpen(m, e.id); }}>
                <strong>{e.name}</strong>
                <span className="muted">{MODE_SHORT[e.mode ?? 'process']} · {e.blocks} bloco(s) · {fmtDate(e.updated)}{e.id === currentId ? ' · aberto' : ''}</span>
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
