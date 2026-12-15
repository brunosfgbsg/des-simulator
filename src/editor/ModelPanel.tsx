import type { Model } from '../model/types';
import { MODEL_MODE_LABELS, modelMode } from '../model/types';
import { blockHasQueue } from '../model/queues';
import { blockQueueNames } from '../model/validate';
import { uniqueId } from '../model/factory';
import { resourceIdFor } from '../model/resources';
import { ExprInput, Field, NumberInput, TextInput } from './fields';
import { FilesEditor } from './FilesEditor';
import { tr } from '../i18n';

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
  const resName = (id?: string) => model.resources.find((r) => r.id === id)?.name ?? tr('(sem recurso)', '(no resource)');
  const usage = (id: string) => model.blocks.filter((b) => 'resourceId' in b && b.resourceId === id).length;
  const setSettings = (patch: Partial<Model['settings']>) => onChange({ ...model, settings: { ...s, ...patch } }, 'settings');


  const listEditor = (kind: 'variables' | 'attributes', title: string, hint: string) => {
    const items = model[kind];
    const set = (next: typeof items) => onChange({ ...model, [kind]: next }, kind);
    return (
      <fieldset>
        <legend>{title}</legend>
        <p className="panel-desc">{hint}</p>
        {items.length > 0 && <div className="table-row head"><span>{tr('Nome', 'Name')}</span><span>{tr('Valor inicial', 'Initial value')}</span><span /></div>}
        {items.map((v, i) => (
          <div className="table-row" key={i}>
            <TextInput value={v.name} onChange={(name) => set(items.map((x, j) => (j === i ? { ...x, name } : x)))} />
            <NumberInput value={v.initial} onChange={(initial) => set(items.map((x, j) => (j === i ? { ...x, initial } : x)))} />
            <button className="icon-btn" title={tr('Remover', 'Remove')} onClick={() => set(items.filter((_, j) => j !== i))}>✕</button>
          </div>
        ))}
        <button
          className="small-btn"
          onClick={() =>
            onChange({
              ...model,
              [kind]: [...items, { name: uniqueId(kind === 'variables' ? 'Var' : tr('Atrib', 'Attr'), [...model.variables, ...model.attributes].map((x) => x.name)), initial: 0 }],
            })
          }
        >
          + {kind === 'variables' ? tr('variável', 'variable') : tr('atributo', 'attribute')}
        </button>
      </fieldset>
    );
  };

  return (
    <div className="panel">
      <div className="panel-title">{tr('Modelo', 'Model')}</div>
      <p className="panel-desc">{tr('Toque num bloco para editar as suas propriedades.', 'Tap a block to edit its properties.')}</p>
      <Field label={tr('Nome do modelo', 'Model name')}>
        <TextInput value={model.name} onChange={(name) => onChange({ ...model, name }, 'name')} />
      </Field>
      <Field label={tr('Modo de simulação', 'Simulation mode')}>
        <span className={`mode-badge mode-${modelMode(model)}`} title={tr('Escolhido ao criar o modelo; não pode ser mudado', 'Chosen when the model was created; cannot be changed')}>{MODEL_MODE_LABELS[modelMode(model)]}</span>
      </Field>
      <Field label={tr('Descrição', 'Description')}>
        <textarea value={model.description ?? ''} rows={2} onChange={(e) => onChange({ ...model, description: e.target.value }, 'desc')} />
      </Field>

      <fieldset>
        <legend>{tr('Simulação', 'Simulation')}</legend>
        <div className="grid2">
          <Field label={tr('Duração de cada replicação', 'Length of each replication')}><NumberInput value={s.runLength} onChange={(runLength) => setSettings({ runLength })} /></Field>
          <Field label={tr('Unidade de tempo', 'Time unit')}><TextInput value={s.timeUnit} onChange={(timeUnit) => setSettings({ timeUnit })} /></Field>
          <Field label="Warm-up"><NumberInput value={s.warmUp} onChange={(warmUp) => setSettings({ warmUp })} /></Field>
          <Field label={tr('Replicações', 'Replications')}><NumberInput value={s.replications} onChange={(replications) => setSettings({ replications })} integer /></Field>
          <Field label={tr('Nível de confiança', 'Confidence level')}><NumberInput value={s.confidenceLevel} onChange={(confidenceLevel) => setSettings({ confidenceLevel })} /></Field>
          <Field label={tr('Semente', 'Seed')}><NumberInput value={s.seed} onChange={(seed) => setSettings({ seed })} integer /></Field>
        </div>
        <label className="inline-check" title={tr('Mostra o campo &quot;Fluxo aleatório&quot; nas distribuições, para controlar as sequências de números aleatórios (como as sementes do VBA).', 'Shows the "Random stream" field in distributions, to control the random number sequences (like the VBA seeds).')}>
          <input type="checkbox" checked={s.showStreams ?? false} onChange={(e) => setSettings({ showStreams: e.target.checked })} />
          {tr('Avançado: mostrar fluxos aleatórios nas distribuições', 'Advanced: show random streams in distributions')}
        </label>
      </fieldset>

      {modelMode(model) === 'events' && <FilesEditor model={model} onChange={onChange} />}

      {modelMode(model) === 'process' && <>
      <fieldset>
        <legend>{tr('Recursos', 'Resources')}</legend>
        <p className="panel-desc">{tr('O identificador é gerado a partir do nome (sem espaços nem acentos) e é o que se usa nas expressões, ex.: ', 'The identifier is generated from the name (no spaces or accents) and is what you use in expressions, e.g.: ')}<code>{tr('NRL(Recurso_1)', 'NFR(Resource_1)')}</code>{tr('. Ao mudar o nome, as expressões são atualizadas.', '. Renaming updates the expressions.')}</p>
        {model.resources.length > 0 && <div className="table-row res head"><span>{tr('Nome', 'Name')}</span><span>{tr('Identificador', 'Identifier')}</span><span>{tr('Capac.', 'Cap.')}</span><span /></div>}
        {model.resources.map((r, i) => (
          <div className="table-row res" key={i}>
            <TextInput value={r.name} onChange={(name) => onChange({ ...model, resources: model.resources.map((x, j) => (j === i ? { ...x, name } : x)) }, `res-name:${i}`)} />
            <code className="res-id" title={tr(`Gerado a partir do nome; é o que se usa nas expressões, ex.: NRL(${r.id})`, `Generated from the name; it is what you use in expressions, e.g.: NFR(${r.id})`)}>{r.id}</code>
            <NumberInput value={r.capacity} integer onChange={(capacity) => onChange({ ...model, resources: model.resources.map((x, j) => (j === i ? { ...x, capacity } : x)) }, `res-cap:${i}`)} />
            <button
              className="icon-btn"
              title={usage(r.id) ? tr(`Remover (usado em ${usage(r.id)} bloco(s))`, `Remove (used in ${usage(r.id)} block(s))`) : tr('Remover', 'Remove')}
              onClick={() => (usage(r.id) === 0 || window.confirm(tr(`O recurso "${r.name}" é usado em ${usage(r.id)} bloco(s). Remover mesmo assim?`, `The resource "${r.name}" is used in ${usage(r.id)} block(s). Remove anyway?`))) && onChange({ ...model, resources: model.resources.filter((_, j) => j !== i) })}
            >
              ✕
            </button>
          </div>
        ))}
        <button
          className="small-btn"
          onClick={() => {
            const name = uniqueId(tr('Recurso ', 'Resource '), model.resources.map((r) => r.name));
            const id = resourceIdFor(name);
            onChange({ ...model, resources: [...model.resources, { id, name, capacity: 1 }] });
          }}
        >
          {tr('+ recurso', '+ resource')}
        </button>
      </fieldset>


      <fieldset>
        <legend>{tr('Filas de espera', 'Queues')}</legend>
        <p className="panel-desc">{tr('Criadas automaticamente, uma por cada bloco que ocupa um recurso. O nome vem do nome do bloco. Toque numa fila para ver o bloco.', 'Created automatically, one for each block that seizes a resource. The name comes from the block name. Tap a queue to see the block.')}</p>
        {queueBlocks.length === 0 && <p className="panel-desc">{tr('Ainda não há filas.', 'There are no queues yet.')}</p>}
        {queueBlocks.map((b) => (
          <button key={b.id} className="list-row" onClick={() => onSelectBlock?.(b.id)}>
            <code>{blockQueueNames(b).join(', ')}</code>
            <span className="muted">{b.name} · {resName('resourceId' in b ? b.resourceId : undefined)}</span>
          </button>
        ))}
      </fieldset>

      </>}

      {listEditor('variables', tr('Variáveis globais', 'Global variables'), tr('Partilhadas por todo o modelo.', 'Shared by the whole model.'))}
      {listEditor('attributes', tr('Atributos das entidades', 'Entity attributes'), tr('Cada entidade tem a sua cópia. createTime e entityType existem sempre.', 'Each entity has its own copy. createTime and entityType always exist.'))}

      <fieldset>
        <legend>{tr('Estatísticas contínuas no tempo', 'Continuous time statistics')}</legend>
        <p className="panel-desc">
          {tr('Medem um estado do sistema ao longo do tempo (não valores de entidades) e dão a média no tempo, o mínimo e o máximo. Ex.: ', 'They measure a system state over time (not entity values) and give the time average, minimum and maximum. E.g.: ')}
          <code>{tr('NEF(Fila_Processo_1) + NRO(Recurso_1)', 'NQ(Queue_Process_1) + NR(Resource_1)')}</code>
          {tr('. Se o valor for 0 durante 90 min e 10 durante 10 min, a média no tempo é 1. O comprimento das filas e a utilização dos recursos já são calculados automaticamente.', '. If the value is 0 for 90 min and 10 for 10 min, the time average is 1. Queue lengths and resource utilizations are already computed automatically.')}
        </p>
        {(model.timeStatistics ?? []).map((t, i, arr) => (
          <div className="branch" key={i}>
            <div className="assign-row">
              <TextInput value={t.name} onChange={(name) => onChange({ ...model, timeStatistics: arr.map((x, j) => (j === i ? { ...x, name } : x)) }, `ts:${i}`)} />
              <button className="icon-btn" title={tr('Remover', 'Remove')} onClick={() => onChange({ ...model, timeStatistics: arr.filter((_, j) => j !== i) })}>✕</button>
            </div>
            <ExprInput value={t.expression} onChange={(expression) => onChange({ ...model, timeStatistics: arr.map((x, j) => (j === i ? { ...x, expression } : x)) }, `ts:${i}`)} />
          </div>
        ))}
        <button
          className="small-btn"
          onClick={() => {
            const arr = model.timeStatistics ?? [];
            onChange({ ...model, timeStatistics: [...arr, { name: uniqueId(tr('Estatística ', 'Statistic '), arr.map((x) => x.name)), expression: '' }] });
          }}
        >
          {tr('+ estatística contínua', '+ continuous statistic')}
        </button>
      </fieldset>
    </div>
  );
}
