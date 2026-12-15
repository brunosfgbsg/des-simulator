import { locale, tr } from '../i18n';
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
  return `${m.name.replace(/[^\p{L}\p{N}_ -]+/gu, '').trim() || tr('modelo', 'model')}.json`;
}

/** Exporta o modelo: no iPhone/iPad usa a folha de partilha (Guardar em Ficheiros, AirDrop...). */
async function exportModel(m: Model): Promise<string> {
  const r = await shareFile(new File([JSON.stringify(m, null, 2)], fileName(m), { type: 'application/json' }), m.name);
  return r === 'downloaded' ? tr(`Exportado para ${fileName(m)}.`, `Exported to ${fileName(m)}.`) : '';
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

const fmtDate = (t: number) => new Date(t).toLocaleString(locale(), { dateStyle: 'short', timeStyle: 'short' });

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
    const r = await shareFile(file, tr('Modelos DES Simulator', 'DES Simulator models'));
    if (r === 'cancelled') return setCloudMsg(tr('Cancelado. Nada foi guardado.', 'Cancelled. Nothing was saved.'));
    setLastCloudSave(data.exportedAt);
    setCloudMsg(r === 'shared'
      ? tr(`${data.models.length} modelo(s) enviados. Se escolheu "Guardar em Ficheiros" › iCloud Drive, o outro dispositivo já os pode abrir. `, `${data.models.length} model(s) sent. If you chose "Save to Files" › iCloud Drive, the other device can now open them. `) +
        tr('Se o iOS criou uma cópia com outro nome (por exemplo "… 2.json"), pode apagar a antiga na app Ficheiros.', 'If iOS created a copy with another name (for example "… 2.json"), you can delete the old one in the Files app.')
      : tr(`${data.models.length} modelo(s) guardados em "${LIBRARY_FILE_NAME}".`, `${data.models.length} model(s) saved to "${LIBRARY_FILE_NAME}".`));
  };

  const openFromCloud = async (files: File[]) => {
    const msgs: string[] = [];
    let reloadCurrent = false;
    for (const f of files) {
      let data: unknown;
      try { data = JSON.parse(await f.text()); } catch { msgs.push(tr(`${f.name}: não é um ficheiro de modelos.`, `${f.name}: not a models file.`)); continue; }
      if (isLibraryFile(data)) {
        const r = mergeLibrary(data);
        if (r.updated.includes(currentId)) reloadCurrent = true;
        msgs.push(
          [tr(`${r.added.length} modelo(s) novo(s)`, `${r.added.length} new model(s)`), tr(`${r.updated.length} atualizado(s)`, `${r.updated.length} updated`), tr(`${r.unchanged} sem alterações`, `${r.unchanged} unchanged`)].join(', ') + '.' +
          (r.newerHere.length ? tr(` Mantive a versão deste dispositivo, mais recente, de: ${r.newerHere.join(', ')}.`, ` Kept this device's newer version of: ${r.newerHere.join(', ')}.`) : ''),
        );
      } else if (files.length === 1) {
        return onImport(f);
      } else msgs.push(tr(`${f.name}: abra os modelos soltos um de cada vez.`, `${f.name}: open single models one at a time.`));
    }
    if (reloadCurrent) {
      const m = loadFromLibrary(currentId);
      if (m) { onOpen(m, currentId); onNotice(tr(`Modelos do iCloud: ${msgs.join(' ')}`, `Models from iCloud: ${msgs.join(' ')}`)); return; }
    }
    setCloudMsg(msgs.join(' '));
    refresh((x) => x + 1);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal models" onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          {tr('Modelos', 'Models')}
          <button className="icon-btn close" onClick={onClose} title={tr('Fechar', 'Close')}>✕</button>
        </div>
        <p className="panel-desc">{tr('Os modelos ficam guardados neste dispositivo e funcionam sem internet. Para os ter também no outro dispositivo, use o iCloud (abaixo).', 'Models are stored on this device and work without internet. To have them on your other device too, use iCloud (below).')}</p>
        <div className="models-actions">
          <button className="primary-btn" onClick={onNew}>{tr('＋ Novo', '＋ New')}</button>
          <button className="small-btn" onClick={() => fileRef.current?.click()}>{tr('📂 Importar ficheiro', '📂 Import file')}</button>
          <button className="small-btn" onClick={async () => { const msg = await exportModel(current); if (msg) onNotice(msg); }}>{tr('⤓ Exportar atual', '⤓ Export current')}</button>
        </div>
        <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void openFromCloud([f]); }} />
        <input ref={cloudRef} type="file" accept=".json,application/json" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void openFromCloud(fs); }} />
        <fieldset className="cloud-sync">
          <legend>{tr('☁ iCloud: passar os modelos entre o iPad e o iPhone', '☁ iCloud: move models between iPad and iPhone')}</legend>
          <div className="models-actions">
            <button className="primary-btn" onClick={saveToCloud}>{tr('☁↑ Guardar todos no iCloud', '☁↑ Save all to iCloud')}</button>
            <button className="small-btn" onClick={() => cloudRef.current?.click()}>{tr('☁↓ Abrir do iCloud', '☁↓ Open from iCloud')}</button>
          </div>
          <p className="panel-desc">
            {tr(
              <><b>Guardar:</b> na folha de partilha escolha "Guardar em Ficheiros" › iCloud Drive, sempre na mesma pasta. O ficheiro tem sempre o mesmo nome; se o iOS perguntar, escolha <b>Substituir</b>. Quem decide o nome final é o iOS (a app não consegue ver o iCloud), por isso, se aparecer uma cópia como "… 2.json", apague a antiga na app Ficheiros. <b>Abrir:</b> no outro dispositivo escolha o ficheiro mais recente (pode escolher vários). Os modelos juntam-se aos deste dispositivo: fica sempre a versão mais recente de cada um e nada é apagado. Os ficheiros ficam só na sua conta iCloud.</>,
              <><b>Save:</b> in the share sheet choose "Save to Files" › iCloud Drive, always in the same folder. The file always has the same name; if iOS asks, choose <b>Replace</b>. iOS decides the final name (the app cannot see iCloud), so if a copy like "… 2.json" appears, delete the old one in the Files app. <b>Open:</b> on the other device choose the most recent file (you can choose several). The models are merged with those on this device: the newest version of each is kept and nothing is deleted. The files stay only in your iCloud account.</>,
            )}
          </p>
          <p className="panel-desc">
            {lastSave ? tr(`Última cópia para o iCloud: ${fmtDate(lastSave)}.`, `Last copy to iCloud: ${fmtDate(lastSave)}.`) : tr('Ainda não guardou os modelos no iCloud neste dispositivo.', 'You have not saved the models to iCloud on this device yet.')}
            {lastSave && changedSince > 0 ? tr(` ${changedSince} modelo(s) alterado(s) desde então.`, ` ${changedSince} model(s) changed since then.`) : ''}
          </p>
          {cloudMsg && <p className="cloud-msg">{cloudMsg}</p>}
        </fieldset>
        <ul className="models-list">
          {list.map((e) => (
            <li key={e.id} className={e.id === currentId ? 'current' : ''}>
              <button className="models-open" onClick={() => { if (e.id === currentId) return onClose(); const m = loadFromLibrary(e.id); if (m) onOpen(m, e.id); }}>
                <strong>{e.name}</strong>
                <span className="muted">{MODE_SHORT[e.mode ?? 'process']} · {tr(`${e.blocks} bloco(s)`, `${e.blocks} block(s)`)} · {fmtDate(e.updated)}{e.id === currentId ? tr(' · aberto', ' · open') : ''}</span>
              </button>
              <button
                className="icon-btn"
                title={tr('Duplicar', 'Duplicate')}
                onClick={() => {
                  const m = loadFromLibrary(e.id);
                  if (m) { saveToLibrary(newLibraryId(), { ...m, name: tr(`${m.name} (cópia)`, `${m.name} (copy)`) }); refresh((x) => x + 1); }
                }}
              >
                ⧉
              </button>
              <button
                className="icon-btn"
                title={tr('Apagar', 'Delete')}
                disabled={e.id === currentId}
                onClick={() => {
                  if (window.confirm(tr(`Apagar o modelo "${e.name}" deste dispositivo? Não é possível desfazer.`, `Delete the model "${e.name}" from this device? This cannot be undone.`))) { deleteFromLibrary(e.id); refresh((x) => x + 1); }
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
