import type { Model } from '../model/types';
import { MODEL_MODE_LABELS, modelMode } from '../model/types';
import { blockHasQueue } from '../model/queues';
import { blockQueueNames } from '../model/validate';
import { uniqueId } from '../model/factory';
import { resourceIdFor } from '../model/resources';
import { ExprInput, Field, NumberInput, TextInput } from './fields';
import { FilesEditor } from './FilesEditor';

interface Props {
  model: Model;
  onChange: (m: Model, coalesceKey?: string) => void;
  /** Mostra e seleciona um bloco no fluxograma. */
  onSelectBlock?: (id: string) => void;
}

/** Painel mostrado quando nenhum bloco está selecionado: dados globais do modelo. */
export function ModelPanel({ model, onChange, onSelectBlock }: Props) {
  const s = model.settings;
  const queueBlocks = model.blocks.filter(blockHasQueue);
  const resName = (id?: string) => model.resources.find((r) => r.id === id)?.name ?? '(sem recurso)';
  const usage = (id: string) => model.blocks.filter((b) => 'resourceId' in b && b.resourceId === id).length;
  const setSettings = (patch: Partial<Model['settings']>) => onChange({ ...model, settings: { ...s, ...patch } }, 'settings');


  const listEditor = (kind: 'variables' | 'attributes', title: string, hint: string) => {
    const items = model[kind];
    const set = (next: typeof items) => onChange({ ...model, [kind]: next }, kind);
    return (
      <fieldset>
        <legend>{title}</legend>
        <p className="panel-desc">{hint}</p>
        {items.length > 0 && <div className="table-row head"><span>Nome</span><span>Valor inicial</span><span /></div>}
        {items.map((v, i) => (
          <div className="table-row" key={i}>
            <TextInput value={v.name} onChange={(name) => set(items.map((x, j) => (j === i ? { ...x, name } : x)))} />
            <NumberInput value={v.initial} onChange={(initial) => set(items.map((x, j) => (j === i ? { ...x, initial } : x)))} />
            <button className="icon-btn" title="Remover" onClick={() => set(items.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <button
          className="small-btn"
          onClick={() =>
            onChange({
              ...model,
              [kind]: [...items, { name: uniqueId(kind === 'variables' ? 'Var' : 'Atrib', [...model.variables, ...model.attributes].map((x) => x.name)), initial: 0 }],
            })
          }
        >
          + {kind === 'variables' ? 'variável' : 'atributo'}
        </button>
      </fieldset>
    );
  };

  return (
    <div className="panel">
      <div className="panel-title">Modelo</div>
      <p className="panel-desc">Toque num bloco para editar as suas propriedades.</p>
      <Field label="Nome do modelo">
        <TextInput value={model.name} onChange={(name) => onChange({ ...model, name }, 'name')} />
      </Field>
      <Field label="Modo de simulação">
        <span className={`mode-badge mode-${modelMode(model)}`} title="Escolhido ao criar o modelo; não pode ser mudado">{MODEL_MODE_LABELS[modelMode(model)]}</span>
      </Field>
      <Field label="Descrição">
        <textarea value={model.description ?? ''} rows={2} onChange={(e) => onChange({ ...model, description: e.target.value }, 'desc')} />
      </Field>

      <fieldset>
        <legend>Simulação</legend>
        <div className="grid2">
          <Field label="Duração de cada replicação"><NumberInput value={s.runLength} onChange={(runLength) => setSettings({ runLength })} /></Field>
          <Field label="Unidade de tempo"><TextInput value={s.timeUnit} onChange={(timeUnit) => setSettings({ timeUnit })} /></Field>
          <Field label="Warm-up"><NumberInput value={s.warmUp} onChange={(warmUp) => setSettings({ warmUp })} /></Field>
          <Field label="Replicações"><NumberInput value={s.replications} onChange={(replications) => setSettings({ replications })} integer /></Field>
          <Field label="Nível de confiança"><NumberInput value={s.confidenceLevel} onChange={(confidenceLevel) => setSettings({ confidenceLevel })} /></Field>
          <Field label="Semente"><NumberInput value={s.seed} onChange={(seed) => setSettings({ seed })} integer /></Field>
        </div>
        <label className="inline-check" title="Mostra o campo &quot;Fluxo aleatório&quot; nas distribuições, para controlar as sequências de números aleatórios (como as sementes do VBA).">
          <input type="checkbox" checked={s.showStreams ?? false} onChange={(e) => setSettings({ showStreams: e.target.checked })} />
          Avançado: mostrar fluxos aleatórios nas distribuições
        </label>
      </fieldset>

      {modelMode(model) === 'events' && <FilesEditor model={model} onChange={onChange} />}

      {modelMode(model) === 'process' && <>
      <fieldset>
        <legend>Recursos</legend>
        <p className="panel-desc">O identificador é gerado a partir do nome (sem espaços nem acentos) e é o que se usa nas expressões, ex.: <code>NRL(Recurso_1)</code>. Ao mudar o nome, as expressões são atualizadas.</p>
        {model.resources.length > 0 && <div className="table-row res head"><span>Nome</span><span>Identificador</span><span>Capac.</span><span /></div>}
        {model.resources.map((r, i) => (
          <div className="table-row res" key={i}>
            <TextInput value={r.name} onChange={(name) => onChange({ ...model, resources: model.resources.map((x, j) => (j === i ? { ...x, name } : x)) }, `res-name:${i}`)} />
            <code className="res-id" title={`Gerado a partir do nome; é o que se usa nas expressões, ex.: NRL(${r.id})`}>{r.id}</code>
            <NumberInput value={r.capacity} integer onChange={(capacity) => onChange({ ...model, resources: model.resources.map((x, j) => (j === i ? { ...x, capacity } : x)) }, `res-cap:${i}`)} />
            <button
              className="icon-btn"
              title={usage(r.id) ? `Remover (usado em ${usage(r.id)} bloco(s))` : 'Remover'}
              onClick={() => (usage(r.id) === 0 || window.confirm(`O recurso "${r.name}" é usado em ${usage(r.id)} bloco(s). Remover mesmo assim?`)) && onChange({ ...model, resources: model.resources.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          className="small-btn"
          onClick={() => {
            const name = uniqueId('Recurso ', model.resources.map((r) => r.name));
            const id = resourceIdFor(name);
            onChange({ ...model, resources: [...model.resources, { id, name, capacity: 1 }] });
          }}
        >
          + recurso
        </button>
      </fieldset>


      <fieldset>
        <legend>Filas de espera</legend>
        <p className="panel-desc">Criadas automaticamente, uma por cada bloco que ocupa um recurso. O nome vem do nome do bloco. Toque numa fila para ver o bloco.</p>
        {queueBlocks.length === 0 && <p className="panel-desc">Ainda não há filas.</p>}
        {queueBlocks.map((b) => (
          <button key={b.id} className="list-row" onClick={() => onSelectBlock?.(b.id)}>
            <code>{blockQueueNames(b).join(', ')}</code>
            <span className="muted">{b.name} · {resName('resourceId' in b ? b.resourceId : undefined)}</span>
          </button>
        ))}
      </fieldset>

      </>}

      {listEditor('variables', 'Variáveis globais', 'Partilhadas por todo o modelo.')}
      {listEditor('attributes', 'Atributos das entidades', 'Cada entidade tem a sua cópia. createTime e entityType existem sempre.')}

      <fieldset>
        <legend>Estatísticas contínuas no tempo</legend>
        <p className="panel-desc">
          Medem um estado do sistema ao longo do tempo (não valores de entidades) e dão a média no tempo, o mínimo e o máximo.
          Ex.: <code>NEF(Fila_Processo_1) + NRO(Recurso_1)</code>. Se o valor for 0 durante 90 min e 10 durante 10 min, a média no
          tempo é 1. O comprimento das filas e a utilização dos recursos já são calculados automaticamente.
        </p>
        {(model.timeStatistics ?? []).map((t, i, arr) => (
          <div className="branch" key={i}>
            <div className="assign-row">
              <TextInput value={t.name} onChange={(name) => onChange({ ...model, timeStatistics: arr.map((x, j) => (j === i ? { ...x, name } : x)) }, `ts:${i}`)} />
              <button className="icon-btn" title="Remover" onClick={() => onChange({ ...model, timeStatistics: arr.filter((_, j) => j !== i) })}>✕</button>
            </div>
            <ExprInput value={t.expression} onChange={(expression) => onChange({ ...model, timeStatistics: arr.map((x, j) => (j === i ? { ...x, expression } : x)) }, `ts:${i}`)} />
          </div>
        ))}
        <button
          className="small-btn"
          onClick={() => {
            const arr = model.timeStatistics ?? [];
            onChange({ ...model, timeStatistics: [...arr, { name: uniqueId('Estatística ', arr.map((x) => x.name)), expression: '' }] });
          }}
        >
          + estatística contínua
        </button>
      </fieldset>
    </div>
  );
}
