import type { Block } from '../model/types';

interface Props {
  routines: Block[];
  active: string | null;
  issues: (routineId: string) => number;
  onOpen: (id: string) => void;
  onAdd: () => void;
}

/**
 * Separadores do Planeamento de Acontecimentos: um por rotina (Início e cada
 * Acontecimento). Tocar no separador ativo seleciona o bloco da rotina, para
 * mudar o nome nas propriedades.
 */
export function RoutineTabs({ routines, active, issues, onOpen, onAdd }: Props) {
  return (
    <div className="routine-tabs" role="tablist" aria-label="Rotinas dos acontecimentos">
      <span className="routine-tabs-label">Rotinas</span>
      {routines.map((r) => {
        const n = issues(r.id);
        return (
          <button
            key={r.id}
            role="tab"
            aria-selected={r.id === active}
            className={`routine-tab ${r.type === 'evStart' ? 'start' : ''} ${r.id === active ? 'active' : ''}`}
            onClick={() => onOpen(r.id)}
            title={r.id === active ? 'Toque de novo para editar o nome' : `Abrir a rotina ${r.name}`}
          >
            <span className="routine-icon">{r.type === 'evStart' ? '⏻' : '⚡'}</span>
            <span className="routine-name">{r.name}</span>
            {n > 0 && <span className="routine-issues">⚠ {n}</span>}
          </button>
        );
      })}
      <button className="routine-tab add" onClick={onAdd} title="Criar um novo tipo de acontecimento, com a sua rotina">＋ Acontecimento</button>
    </div>
  );
}
