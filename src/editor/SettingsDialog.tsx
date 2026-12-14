import { useState } from 'react';
import { APP_VERSION, checkForUpdates } from '../updates';
import { getThemeChoice, setThemeChoice, type ThemeChoice } from '../theme';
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

  const check = async () => {
    setState('checking');
    setMsg('A procurar atualizações…');
    const r = await checkForUpdates();
    setState('done');
    if (r.status === 'offline') setMsg('Sem ligação à internet. A app continua a funcionar offline; tente mais tarde.');
    else if (r.status === 'latest') setMsg(`Já tem a versão mais recente (v${r.latest}).`);
    else setMsg(`A instalar a versão v${r.latest}… A app vai recarregar. O seu modelo fica guardado.`);
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" onClick={(e) => e.stopPropagation()} role="dialog" aria-label="Definições">
        <div className="panel-title">
          Definições
          <button className="icon-btn close" onClick={onClose} title="Fechar">✕</button>
        </div>
        <fieldset>
          <legend>Aspeto</legend>
          <div className="segmented" role="radiogroup" aria-label="Aspeto">
            {([['light', '☀ Claro'], ['dark', '☾ Escuro'], ['auto', '◐ Automático']] as const).map(([v, label]) => (
              <button key={v} role="radio" aria-checked={theme === v} className={theme === v ? 'active' : ''} onClick={() => chooseTheme(v)}>{label}</button>
            ))}
          </div>
          <p className="panel-desc">Automático segue o modo claro/escuro do iPad ou iPhone.</p>
        </fieldset>
        <fieldset>
          <legend>Verificar fluxo</legend>
          <label className="inline-check">
            <input type="checkbox" checked={flowHl} onChange={(e) => { setFlowHl(e.target.checked); setFlowHighlight(e.target.checked); }} />
            Realçar os blocos durante a verificação
          </label>
          <p className="panel-desc">
            Ativo: o bloco onde a entidade está fica com uma moldura amarela e os blocos sem entidades ficam esbatidos.
            Desativo: o fluxograma mantém o aspeto normal e só se veem as entidades a mover-se.
          </p>
        </fieldset>
        <fieldset>
          <legend>Editor</legend>
          <label className="inline-check">
            <input type="checkbox" checked={dblDel} onChange={(e) => { setDblDel(e.target.checked); setDoubleTapDelete(e.target.checked); }} />
            Dois toques num bloco ou numa ligação apagam-no
          </label>
          <label className="inline-check">
            <input type="checkbox" checked={autoCon} onChange={(e) => { setAutoCon(e.target.checked); setAutoConnect(e.target.checked); }} />
            Ligar automaticamente cada bloco novo
          </label>
          <p className="panel-desc">
            Com a ligação automática, um bloco acrescentado da paleta liga-se à saída livre mais próxima. Se não houver nenhuma saída livre (o normal num modelo completo), é inserido a seguir ao bloco mais próximo, na ligação que sai dele. Arrastado para um sítio, a saída dele liga-se também ao bloco mais próximo que ainda não tem ligação de entrada.
            Pode desfazer com ↶.
          </p>
        </fieldset>
        <fieldset>
          <legend>Atualizações</legend>
          <p>Versão instalada: <strong>v{APP_VERSION}</strong></p>
          <button className="primary-btn" onClick={check} disabled={state === 'checking'}>
            Procurar atualizações
          </button>
          {msg && <p className="panel-desc">{msg}</p>}
        </fieldset>
        <fieldset>
          <legend>Sobre</legend>
          <p className="panel-desc">
            DES Simulator: simulação de eventos discretos com editor gráfico de blocos. Funciona offline; os modelos ficam
            guardados neste dispositivo. Use Exportar para guardar uma cópia em ficheiro.
          </p>
        </fieldset>
      </div>
    </div>
  );
}
