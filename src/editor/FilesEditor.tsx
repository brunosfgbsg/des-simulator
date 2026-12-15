import type { EventFile, Model, QueueDiscipline } from '../model/types';
import { renameFile } from '../model/events';
import { fnDisplayName } from '../model/expr';
import { uniqueId } from '../model/factory';
import { Select, TextInput } from './fields';
import { tr } from '../i18n';

const DISCIPLINES: { value: QueueDiscipline; label: string }[] = [
  { value: 'FIFO', label: 'FIFO' },
  { value: 'LIFO', label: 'LIFO' },
  { value: 'lowestAttribute', label: tr('Menor atributo', 'Lowest attribute') },
  { value: 'highestAttribute', label: tr('Maior atributo', 'Highest attribute') },
];

interface Props {
  model: Model;
  onChange: (m: Model, key?: string) => void;
}

/**
 * Ficheiros do Planeamento de Acontecimentos: filas de espera e ficheiros de
 * recursos (com uma variável de capacidade, dão a utilização no relatório).
 */
export function FilesEditor({ model, onChange }: Props) {
  const files = model.files ?? [];
  const setFile = (i: number, patch: Partial<EventFile>, key: string) =>
    onChange({ ...model, files: files.map((f, j) => (j === i ? { ...f, ...patch } : f)) }, key);
  const usage = (name: string) => model.blocks.filter((b) => (b.type === 'evInsert' || b.type === 'evRemove') && b.file === name).length;
  return (
    <fieldset>
      <legend>{tr('Ficheiros', 'Files')}</legend>
      <p className="panel-desc">
        {tr(
          'Filas de espera e ficheiros de recursos (as unidades ocupadas de um recurso). Num ficheiro de recursos indique a variável com a capacidade: o relatório mostra a utilização e inserir com o ficheiro cheio dá erro. Use nas expressões, ex.: ',
          'Queues and resource files (the busy units of a resource). For a resource file, choose the variable holding its capacity: the report shows the utilization, and inserting into a full file is an error. Use them in expressions, e.g.: ',
        )}
        <code>{fnDisplayName('NEF')}({files[0]?.name ?? tr('Fila', 'Queue')})</code>
        {tr('. Ao mudar o nome, os blocos e as expressões são atualizados.', '. Renaming updates the blocks and expressions.')}
      </p>
      {files.length > 0 && <div className="table-row files head"><span>{tr('Nome', 'Name')}</span><span>{tr('Disciplina', 'Discipline')}</span><span>{tr('Capacidade', 'Capacity')}</span><span /></div>}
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
              options={[{ value: '', label: tr('(fila)', '(queue)') }, ...model.variables.map((v) => ({ value: v.name, label: v.name }))]}
            />
            <button
              className="icon-btn"
              title={usage(f.name) ? tr(`Remover (usado em ${usage(f.name)} bloco(s))`, `Remove (used in ${usage(f.name)} block(s))`) : tr('Remover', 'Remove')}
              onClick={() => (usage(f.name) === 0 || window.confirm(tr(`O ficheiro "${f.name}" é usado em ${usage(f.name)} bloco(s). Remover mesmo assim?`, `The file "${f.name}" is used in ${usage(f.name)} block(s). Remove anyway?`))) && onChange({ ...model, files: files.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </div>
          {(f.discipline === 'lowestAttribute' || f.discipline === 'highestAttribute') && (
            <div className="table-row files sub">
              <span className="muted">{tr('Atributo de prioridade', 'Priority attribute')}</span>
              <Select
                value={f.priorityAttribute ?? ''}
                onChange={(priorityAttribute) => setFile(i, { priorityAttribute }, `file-attr:${i}`)}
                options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]}
              />
            </div>
          )}
        </div>
      ))}
      <button className="small-btn" onClick={() => onChange({ ...model, files: [...files, { name: uniqueId(tr('Fila_', 'Queue_'), files.map((f) => f.name)), discipline: 'FIFO' }] })}>
        {tr('+ fila de espera', '+ queue')}
      </button>{' '}
      <button
        className="small-btn"
        onClick={() => {
          const name = uniqueId(tr('Recurso_', 'Resource_'), files.map((f) => f.name));
          const cap = uniqueId('Cap', [...model.variables, ...model.attributes].map((v) => v.name));
          onChange({ ...model, variables: [...model.variables, { name: cap, initial: 1 }], files: [...files, { name, discipline: 'FIFO', capacity: cap }] });
        }}
      >
        {tr('+ recurso', '+ resource')}
      </button>
    </fieldset>
  );
}
