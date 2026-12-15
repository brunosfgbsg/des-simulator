import type { ModelMode } from '../model/types';
import { MODEL_MODE_LABELS } from '../model/types';
import { tr } from '../i18n';

interface Props {
  onClose: () => void;
  onCreate: (mode: ModelMode) => void;
}

/** O modo Planeamento de Acontecimentos já se pode modelar. */
export const EVENTS_MODE_AVAILABLE = true;
/** Falta o motor: simular chega numa próxima versão. */
const EVENTS_ENGINE_READY = true;

const MODES: { mode: ModelMode; icon: string; text: string }[] = [
  {
    mode: 'process',
    icon: '⇢',
    text: tr('As entidades percorrem um fluxograma de blocos (Criar, Processo, Decidir, Reter, …). Os acontecimentos são planeados automaticamente pelo motor.', 'Entities move through a flowchart of blocks (Create, Process, Decide, Hold, …). Events are scheduled automatically by the engine.'),
  },
  {
    mode: 'events',
    icon: '⏲',
    text: tr('Desenha-se uma rotina para cada tipo de acontecimento: planear acontecimentos futuros, inserir e remover entidades de ficheiros, decidir e atribuir.', 'You draw a routine for each event type: schedule future events, insert and remove entities from files, decide and assign.'),
  },
];

/** Escolha do modo de simulação ao criar um modelo novo (não pode ser mudado depois). */
export function NewModelDialog({ onClose, onCreate }: Props) {
  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal new-model" onClick={(e) => e.stopPropagation()}>
        <div className="panel-title">
          {tr('Novo modelo', 'New model')}
          <button className="icon-btn close" onClick={onClose} title={tr('Fechar', 'Close')}>✕</button>
        </div>
        <p className="panel-desc">{tr('Escolha o modo de simulação. Depois de criado, o modelo fica sempre neste modo.', 'Choose the simulation mode. Once created, the model always stays in this mode.')}</p>
        <div className="mode-cards">
          {MODES.map(({ mode, icon, text }) => {
            const available = mode === 'process' || EVENTS_MODE_AVAILABLE;
            return (
              <button key={mode} className={`mode-card mode-${mode}`} disabled={!available} onClick={() => onCreate(mode)}>
                <span className="mode-icon">{icon}</span>
                <span className="mode-text">
                  <strong>{MODEL_MODE_LABELS[mode]}</strong>
                  <span>{text}</span>
                  {!available && <em className="mode-soon">{tr('Em desenvolvimento: disponível numa próxima versão.', 'In development: available in a future version.')}</em>}
                  {available && mode === 'events' && !EVENTS_ENGINE_READY && <em className="mode-soon">{tr('Já pode modelar; simular chega numa próxima versão.', 'You can already model; simulating comes in a future version.')}</em>}
                </span>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
