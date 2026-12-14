import type { EventFile, Model, QueueDiscipline } from '../model/types';
import { renameFile } from '../model/events';
import { uniqueId } from '../model/factory';
import { Select, TextInput } from './fields';

const DISCIPLINES: { value: QueueDiscipline; label: string }[] = [
  { value: 'FIFO', label: 'FIFO' },
  { value: 'LIFO', label: 'LIFO' },
  { value: 'lowestAttribute', label: 'Menor atributo' },
  { value: 'highestAttribute', label: 'Maior atributo' },
];

interface Props {
  model: Model;
  onChange: (m: Model, key?: string) => void;
}

/**
 * Ficheiros do Planeamento de Acontecimentos: filas de espera e ficheiros de
 * ativos (com uma variável de capacidade, dão a utilização no relatório).
 */
export function FilesEditor({ model, onChange }: Props) {
  const files = model.files ?? [];
  const setFile = (i: number, patch: Partial<EventFile>, key: string) =>
    onChange({ ...model, files: files.map((f, j) => (j === i ? { ...f, ...patch } : f)) }, key);
  const usage = (name: string) => model.blocks.filter((b) => (b.type === 'evInsert' || b.type === 'evRemove') && b.file === name).length;
  return (
    <fieldset>
      <legend>Ficheiros</legend>
      <p className="panel-desc">
        Filas de espera e ficheiros de ativos (as unidades ocupadas de um recurso). Num ficheiro de ativos indique a variável com a
        capacidade: o relatório mostra a utilização e inserir com o ficheiro cheio dá erro. Use nas expressões, ex.:{' '}
        <code>NEF({files[0]?.name ?? 'Fila'})</code>. Ao mudar o nome, os blocos e as expressões são atualizados.
      </p>
      {files.length > 0 && <div className="table-row files head"><span>Nome</span><span>Disciplina</span><span>Capacidade</span><span /></div>}
      {files.map((f, i) => (
        <div key={i}>
          <div className="table-row files">
            <TextInput
              value={f.name}
              onChange={(name) => {
                const renamed = renameFile(model, f.name, name);
                onChange({ ...renamed, files: files.map((x, j) => (j === i ? { ...x, name } : x)) }, `file-name:${i}`);
              }}
            />
            <Select value={f.discipline} onChange={(discipline) => setFile(i, { discipline }, `file-disc:${i}`)} options={DISCIPLINES} />
            <Select
              value={f.capacity ?? ''}
              onChange={(capacity) => setFile(i, { capacity: capacity || undefined }, `file-cap:${i}`)}
              options={[{ value: '', label: '(fila)' }, ...model.variables.map((v) => ({ value: v.name, label: v.name }))]}
            />
            <button
              className="icon-btn"
              title={usage(f.name) ? `Remover (usado em ${usage(f.name)} bloco(s))` : 'Remover'}
              onClick={() => (usage(f.name) === 0 || window.confirm(`O ficheiro "${f.name}" é usado em ${usage(f.name)} bloco(s). Remover mesmo assim?`)) && onChange({ ...model, files: files.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </div>
          {(f.discipline === 'lowestAttribute' || f.discipline === 'highestAttribute') && (
            <div className="table-row files sub">
              <span className="muted">Atributo de prioridade</span>
              <Select
                value={f.priorityAttribute ?? ''}
                onChange={(priorityAttribute) => setFile(i, { priorityAttribute }, `file-attr:${i}`)}
                options={[{ value: '', label: '(escolha)' }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]}
              />
            </div>
          )}
        </div>
      ))}
      <button className="small-btn" onClick={() => onChange({ ...model, files: [...files, { name: uniqueId('Fila_', files.map((f) => f.name)), discipline: 'FIFO' }] })}>
        + fila de espera
      </button>{' '}
      <button
        className="small-btn"
        onClick={() => {
          const name = uniqueId('Ativos_', files.map((f) => f.name));
          const cap = uniqueId('Cap', [...model.variables, ...model.attributes].map((v) => v.name));
          onChange({ ...model, variables: [...model.variables, { name: cap, initial: 1 }], files: [...files, { name, discipline: 'FIFO', capacity: cap }] });
        }}
      >
        + ficheiro de ativos
      </button>
    </fieldset>
  );
}
