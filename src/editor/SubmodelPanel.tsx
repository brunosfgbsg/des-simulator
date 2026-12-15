import type { Model, Submodel } from '../model/types';
import { blocksInside, findSubmodel } from '../model/submodels';
import { Field, TextInput } from './fields';
import { SUBMODEL_COLOR } from './SubmodelNode';
import { tr } from '../i18n';

interface Props {
  sub: Submodel;
  model: Model;
  issues?: string[];
  onChange: (s: Submodel) => void;
  onOpen: () => void;
  onUngroup: () => void;
  onDelete: () => void;
  onAddPort: (kind: 'in' | 'out') => void;
  onRemovePort: (kind: 'in' | 'out') => void;
  onSelectBlock: (id: string) => void;
}

/** Propriedades de um submodelo selecionado. */
export function SubmodelPanel({ sub, model, issues = [], onChange, onOpen, onUngroup, onDelete, onAddPort, onRemovePort, onSelectBlock }: Props) {
  const inside = blocksInside(model, sub.id);
  const portList = (kind: 'in' | 'out') => {
    const list = kind === 'in' ? sub.inputs : sub.outputs;
    const setLabel = (i: number, label: string) => {
      const next = list.map((p, k) => (k === i ? { ...p, label } : p));
      onChange(kind === 'in' ? { ...sub, inputs: next } : { ...sub, outputs: next });
    };
    return (
      <fieldset>
        <legend>{kind === 'in' ? tr('Entradas', 'Inputs') : tr('Saídas', 'Exits')}</legend>
        {list.length === 0 && <p className="muted">{kind === 'in' ? tr('Sem entradas.', 'No inputs.') : tr('Sem saídas.', 'No exits.')}</p>}
        {list.map((p, i) => (
          <Field key={i} label={`${kind === 'in' ? tr('Entrada', 'Input') : tr('Saída', 'Exit')} ${i + 1}`}>
            <TextInput value={p.label} onChange={(v) => setLabel(i, v)} />
          </Field>
        ))}
        <div className="row-btns">
          <button className="small-btn" onClick={() => onAddPort(kind)}>+ {kind === 'in' ? tr('Entrada', 'Input') : tr('Saída', 'Exit')}</button>
          {list.length > 0 && (
            <button className="small-btn" onClick={() => onRemovePort(kind)} title={tr('Retira a última e as ligações que tem', 'Removes the last one and its connections')}>{tr('− Retirar a última', '− Remove the last')}</button>
          )}
        </div>
      </fieldset>
    );
  };

  return (
    <div className="panel">
      <div className="panel-title" style={{ borderColor: SUBMODEL_COLOR }}>
        <span style={{ color: SUBMODEL_COLOR }}>▦</span> Submodelo
        <button className="danger-btn" onClick={onDelete} title={tr('Apagar o submodelo e todos os blocos lá dentro', 'Delete the submodel and all the blocks inside')}>{tr('Apagar', 'Delete')}</button>
      </div>
      <p className="panel-desc">
        {tr('Agrupa blocos numa só caixa. As entidades entram pelas entradas (à esquerda) e saem pelas saídas (à direita). A simulação é igual à do modelo sem o submodelo.', 'Groups blocks into a single box. Entities enter through the inputs (left) and leave through the exits (right). The simulation is the same as the model without the submodel.')}
      </p>
      {issues.length > 0 && (
        <ul className="block-issues">
          {issues.map((m, i) => <li key={i}>⚠ {m}</li>)}
        </ul>
      )}
      <div className="row-btns sub-actions">
        <button className="small-btn primary" onClick={onOpen}>{tr('Abrir submodelo ›', 'Open submodel ›')}</button>
        <button className="small-btn" onClick={onUngroup} title={tr('Os blocos passam para o nível de cima, com as mesmas ligações', 'The blocks move to the level above, with the same connections')}>{tr('Desagrupar', 'Ungroup')}</button>
      </div>
      <Field label={tr('Nome', 'Name')}>
        <TextInput value={sub.name} onChange={(name) => onChange({ ...sub, name })} />
      </Field>
      <Field label={tr('Descrição', 'Description')}>
        <TextInput value={sub.description ?? ''} onChange={(description) => onChange({ ...sub, description: description || undefined })} />
      </Field>
      {portList('in')}
      {portList('out')}
      <fieldset>
        <legend>{tr('Blocos lá dentro', 'Blocks inside')} ({inside.length})</legend>
        {inside.length === 0 && <p className="muted">{tr('Ainda vazio. Abra o submodelo para pôr blocos.', 'Still empty. Open the submodel to add blocks.')}</p>}
        {inside.map((b) => (
          <button key={b.id} className="list-row" onClick={() => onSelectBlock(b.id)}>
            <span>{b.name}</span>
            {b.parent !== sub.id && <span className="muted">em {findSubmodel(model, b.parent)?.name}</span>}
          </button>
        ))}
      </fieldset>
    </div>
  );
}
