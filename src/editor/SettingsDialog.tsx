import { useState } from 'react';
import { APP_VERSION, checkForUpdates } from '../updates';
import { getThemeChoice, setThemeChoice, type ThemeChoice } from '../theme';
import { chooseLang, getLang, tr, type Lang } from '../i18n';
import { getAutoConnect, getDoubleTapDelete, getFlowHighlight, setAutoConnect, setDoubleTapDelete, setFlowHighlight } from '../prefs';

/** Menu de definições: aspeto, versão instalada e procura de atualizações. */
export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const [state, setState] = useState<'idle' | 'checking' | 'done'>('idle');
  const [msg, setMsg] = useState('');
  const [theme, setTheme] = useState<ThemeChoice>(getThemeChoice);
  const chooseTheme = (t: ThemeChoice) => { setTheme(t); setThemeChoice(t); };
  const [flowHl, setFlowHl] = useState(getFlowHighlight);
  const [dblDel, setDblDel] = useState(getDoubleTapDelete);
  const [autoCon, setAutoCon] = useState(getAutoConnect);
  const lang = getLang();
  const pickLang = (l: Lang) => { if (l !== lang) chooseLang(l); };

  const check = async () => {
    setState('checking');
    setMsg(tr('A procurar atualizações…', 'Checking for updates…'));
    const r = await checkForUpdates();
    setState('done');
    if (r.status === 'offline') setMsg(tr('Sem ligação à internet. A app continua a funcionar offline; tente mais tarde.', 'No internet connection. The app keeps working offline; try again later.'));
    else if (r.status === 'latest') setMsg(tr(`Já tem a versão mais recente (v${r.latest}).`, `You already have the latest version (v${r.latest}).`));
    else setMsg(tr(`A instalar a versão v${r.latest}… A app vai recarregar. O seu modelo fica guardado.`, `Installing version v${r.latest}… The app will reload. Your model is kept.`));
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={tr('Definições', 'Settings')}>
        <div className="panel-title">
          {tr('Definições', 'Settings')}
          <button className="icon-btn close" onClick={onClose} title={tr('Fechar', 'Close')}>✕</button>
        </div>
        <fieldset>
          <legend>{tr('Idioma', 'Language')}</legend>
          <div className="segmented" role="radiogroup" aria-label={tr('Idioma', 'Language')}>
            {([['pt', 'Português'], ['en', 'English']] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={lang === v} className={lang === v ? 'active' : ''} onClick={() => pickLang(v)}>{label}</button>
            ))}
          </div>
          <p className="panel-desc">{tr('Ao mudar de idioma a app recarrega. Os modelos não mudam: os nomes que escreveu ficam iguais.', 'Changing the language reloads the app. Models are not changed: the names you typed stay the same.')}</p>
        </fieldset>
        <fieldset>
          <legend>{tr('Aspeto', 'Appearance')}</legend>
          <div className="segmented" role="radiogroup" aria-label={tr('Aspeto', 'Appearance')}>
            {([['light', tr('☀ Claro', '☀ Light')], ['dark', tr('☾ Escuro', '☾ Dark')], ['auto', tr('◐ Automático', '◐ Automatic')]] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? 'active' : ''} onClick={() => chooseTheme(v)}>{label}</button>
            ))}
          </div>
          <p className="panel-desc">{tr('Automático segue o modo claro/escuro do iPad ou iPhone.', 'Automatic follows the light/dark mode of the iPad or iPhone.')}</p>
        </fieldset>
        <fieldset>
          <legend>{tr('Verificar fluxo', 'Check flow')}</legend>
          <label className="inline-check">
            <input type="checkbox" checked={flowHl} onChange={(e) => { setFlowHl(e.target.checked); setFlowHighlight(e.target.checked); }} />
            {tr('Realçar os blocos durante a verificação', 'Highlight the blocks during the check')}
          </label>
          <p className="panel-desc">
            {tr(
              'Ativo: o bloco onde a entidade está fica com uma moldura amarela e os blocos sem entidades ficam esbatidos. Desativo: o fluxograma mantém o aspeto normal e só se veem as entidades a mover-se.',
              'On: the block where the entity is gets a yellow frame and blocks without entities are dimmed. Off: the flowchart keeps its normal look and only the moving entities are shown.',
            )}
          </p>
        </fieldset>
        <fieldset>
          <legend>{tr('Editor', 'Editor')}</legend>
          <label className="inline-check">
            <input type="checkbox" checked={dblDel} onChange={(e) => { setDblDel(e.target.checked); setDoubleTapDelete(e.target.checked); }} />
            {tr('Dois toques num bloco ou numa ligação apagam-no', 'Double-tapping a block or connection deletes it')}
          </label>
          <label className="inline-check">
            <input type="checkbox" checked={autoCon} onChange={(e) => { setAutoCon(e.target.checked); setAutoConnect(e.target.checked); }} />
            {tr('Ligar automaticamente cada bloco novo', 'Connect each new block automatically')}
          </label>
          <p className="panel-desc">
            {tr(
              'Com a ligação automática, um bloco acrescentado da paleta liga-se à saída livre mais próxima. Sem saídas livres, não se liga nada. Arrastado para um sítio, a saída dele liga-se também ao bloco mais próximo que ainda não tem ligação de entrada. Pode desfazer com ↶.',
              'With automatic connection, a block added from the palette is connected to the nearest free exit. With no free exits, nothing is connected. When dragged to a spot, its exit is also connected to the nearest block that has no incoming connection yet. You can undo with ↶.',
            )}
          </p>
        </fieldset>
        <fieldset>
          <legend>{tr('Atualizações', 'Updates')}</legend>
          <p>{tr('Versão instalada:', 'Installed version:')} <strong>v{APP_VERSION}</strong></p>
          <button className="primary-btn" onClick={check} disabled={state === 'checking'}>
            {tr('Procurar atualizações', 'Check for updates')}
          </button>
          {msg && <p className="panel-desc">{msg}</p>}
        </fieldset>
        <fieldset>
          <legend>{tr('Sobre', 'About')}</legend>
          <p className="panel-desc">
            {tr(
              'DES Simulator: simulação de eventos discretos com editor gráfico de blocos. Funciona offline; os modelos ficam guardados neste dispositivo. Use Exportar para guardar uma cópia em ficheiro.',
              'DES Simulator: discrete-event simulation with a graphical block editor. Works offline; models are stored on this device. Use Export to save a copy to a file.',
            )}
          </p>
        </fieldset>
        <p className="settings-credit">
          DES Simulator v{APP_VERSION} · {tr('Concebido e desenvolvido por', 'Designed and Developed by')} Bruno S. Gonçalves
        </p>
      </div>
    </div>
  );
}
