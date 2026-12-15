import type { Assignment, Block, DecideBlock, EntityRef, EventFile, Model, QueueDiscipline } from '../model/types';
import { modelMode, routineOf } from '../model/types';
import { eventBlocks, eventKey } from '../model/events';
import { processSeizes } from '../model/types';
import { uniqueId } from '../model/factory';
import { blockQueueNames } from '../model/validate';
import { BLOCK_CATALOG, PROCESS_ACTION_LABELS } from './blockCatalog';
import { DistributionEditor } from './DistributionEditor';
import { ExprInput, Field, NumberInput, Select, TextInput } from './fields';
import { fnDisplayName } from '../model/expr';
import { tr } from '../i18n';

interface Props {
  block: Block;
  model: Model;
  /** Problemas de validação deste bloco. */
  issues?: string[];
  onChange: (b: Block) => void;
  onDelete: () => void;
  /** Remove as ligações de uma porta que deixou de existir (ramos do Decidir). */
  onRemovePort: (port: string) => void;
}

const DISCIPLINES: { value: QueueDiscipline; label: string }[] = [
  { value: 'FIFO', label: tr('FIFO (primeiro a chegar)', 'FIFO (first in)') },
  { value: 'LIFO', label: tr('LIFO (último a chegar)', 'LIFO (last in)') },
  { value: 'lowestAttribute', label: tr('Menor valor de atributo', 'Lowest attribute value') },
  { value: 'highestAttribute', label: tr('Maior valor de atributo', 'Highest attribute value') },
];

export function PropertiesPanel({ block, model, issues = [], onChange, onDelete, onRemovePort }: Props) {
  const info = BLOCK_CATALOG[block.type];
  const set = (patch: Partial<Block>) => onChange({ ...block, ...patch } as Block);
  const evMode = modelMode(model) === 'events';
  const routineBlock = model.blocks.find((x) => x.id === routineOf(block));
  const isStartRoutine = routineBlock?.type === 'evStart';
  const entityField = (value: EntityRef, onSel: (v: EntityRef) => void, label = tr('Entidade', 'Entity')) => (
    <Field label={label}>
      <Select
        value={value}
        onChange={onSel}
        options={[
          { value: 'current', label: tr('Entidade atual (a do acontecimento)', 'Current entity (the event\'s entity)') },
          { value: 'removed', label: tr('Entidade retirada do ficheiro (nesta rotina)', 'Entity removed from the file (in this routine)') },
        ]}
      />
    </Field>
  );

  const resourceSelect = (value: string | undefined, onSel: (id: string) => void) =>
    model.resources.length === 0 ? (
      <span className="field-error">{tr('Ainda não há recursos. Crie um no painel do modelo (clique numa zona vazia).', 'There are no resources yet. Create one in the model panel (tap an empty area).')}</span>
    ) : (
      <Select
        value={value ?? ''}
        onChange={onSel}
        options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...model.resources.map((r) => ({ value: r.id, label: `${r.name} (cap. ${r.capacity})` }))]}
      />
    );

  const queueFields = (b: { queueName: string; queueDiscipline: QueueDiscipline; priorityAttribute?: string }) => (
    <fieldset>
      <legend>{tr('Fila de espera', 'Queue')}</legend>
      <div className="field">
        <span className="field-label">{tr('Nome da fila', 'Queue name')}</span>
        <code className="queue-name">{b.queueName}</code>
        <span className="field-hint">{tr('Automático, a partir do nome do bloco. Use em expressões: ', 'Automatic, from the block name. Use in expressions: ')}{fnDisplayName('NEF')}({b.queueName})</span>
      </div>
      <Field label={tr('Disciplina', 'Discipline')}>
        <Select value={b.queueDiscipline} onChange={(queueDiscipline) => set({ queueDiscipline } as Partial<Block>)} options={DISCIPLINES} />
      </Field>
      {(b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute') && (
        <Field label={tr('Atributo de prioridade', 'Priority attribute')}>
          <Select
            value={b.priorityAttribute ?? ''}
            onChange={(priorityAttribute) => set({ priorityAttribute } as Partial<Block>)}
            options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]}
          />
        </Field>
      )}
    </fieldset>
  );

  return (
    <div className="panel">
      <div className="panel-title" style={{ borderColor: info.color }}>
        <span style={{ color: info.color }}>{info.icon}</span> {info.label}
        <button className="danger-btn" onClick={onDelete} title={tr('Apagar bloco (tecla Delete)', 'Delete block (Delete key)')}>{tr('Apagar', 'Delete')}</button>
      </div>
      <p className="panel-desc">{info.description}</p>
      {issues.length > 0 && (
        <ul className="block-issues">
          {issues.map((m, i) => <li key={i}>⚠ {m}</li>)}
        </ul>
      )}
      <Field label={tr('Nome', 'Name')} hint={'queueName' in block && block.queueName ? tr('O nome da fila acompanha o nome do bloco', 'The queue name follows the block name') : undefined}>
        <TextInput value={block.name} onChange={(name) => set({ name })} />
      </Field>

      {block.type === 'create' && (
        <>
          <Field label={tr('Tipo de entidade', 'Entity type')}>
            <TextInput value={block.entityType} onChange={(entityType) => set({ entityType })} />
          </Field>
          <fieldset>
            <legend>{tr('Tempo entre chegadas', 'Time between arrivals')}</legend>
            <DistributionEditor value={block.interarrival} onChange={(interarrival) => set({ interarrival })} />
          </fieldset>
          <Field label={tr('Instante da primeira chegada', 'First arrival time')}>
            <NumberInput value={block.firstArrival} onChange={(firstArrival) => set({ firstArrival })} />
          </Field>
          <Field label={tr('Entidades por chegada', 'Entities per arrival')}>
            <NumberInput value={block.batchSize ?? 1} onChange={(batchSize) => set({ batchSize })} integer />
          </Field>
          <Field label={tr('Máximo de chegadas', 'Max arrivals')} hint={tr('Vazio = sem limite', 'Empty = no limit')}>
            <NumberInput value={block.maxArrivals} onChange={(maxArrivals) => set({ maxArrivals: maxArrivals > 0 ? maxArrivals : undefined })} onClear={() => set({ maxArrivals: undefined })} integer />
          </Field>
        </>
      )}

      {block.type === 'process' && (
        <>
          <Field label={tr('Ação', 'Action')}>
            <Select
              value={block.action}
              onChange={(action) => set({ action })}
              options={Object.entries(PROCESS_ACTION_LABELS).map(([value, label]) => ({ value: value as keyof typeof PROCESS_ACTION_LABELS, label }))}
            />
          </Field>
          {block.action !== 'delay' && (
            <>
              <Field label={tr('Recurso', 'Resource')}>{resourceSelect(block.resourceId, (resourceId) => set({ resourceId }))}</Field>
              <Field label={tr('Quantidade', 'Quantity')}>
                <NumberInput value={block.quantity} onChange={(quantity) => set({ quantity })} integer />
              </Field>
            </>
          )}
          <fieldset>
            <legend>{tr('Duração', 'Duration')}</legend>
            <DistributionEditor value={block.duration} onChange={(duration) => set({ duration })} />
          </fieldset>
          {processSeizes(block) && queueFields(block)}
        </>
      )}

      {(block.type === 'seize' || block.type === 'release') && (
        <>
          <Field label={tr('Recurso', 'Resource')}>{resourceSelect(block.resourceId, (resourceId) => set({ resourceId }))}</Field>
          <Field label={tr('Quantidade', 'Quantity')}>
            <NumberInput value={block.quantity} onChange={(quantity) => set({ quantity })} integer />
          </Field>
          {block.type === 'seize' && queueFields(block)}
        </>
      )}

      {block.type === 'signal' && (
        <>
          <Field label={tr('Código do sinal', 'Signal code')} hint={tr('Número ou expressão. Liberta as entidades que esperam por este código num bloco Reter em modo sinal.', 'Number or expression. Releases the entities waiting for this code in a Hold block in signal mode.')}>
            <ExprInput value={block.signal} onChange={(signal) => set({ signal })} />
          </Field>
          <Field label={tr('Máximo a libertar por bloco Reter', 'Max released per Hold block')} hint={tr('Vazio = todas as que esperam por este sinal.', 'Empty = all those waiting for this signal.')}>
            <ExprInput value={block.limit ?? ''} onChange={(limit) => set({ limit })} />
          </Field>
          <p className="panel-desc">{tr('A entidade que passa pelo Sinal continua logo para o bloco seguinte. As entidades libertadas seguem a seguir, pela ordem da fila. Um sinal enviado quando ninguém espera perde-se.', 'The entity passing through the Signal block moves straight on to the next block. The released entities follow, in queue order. A signal sent when nobody is waiting is lost.')}</p>
        </>
      )}

      {block.type === 'batch' && (
        <>
          <Field label={tr('Tamanho do lote', 'Batch size')} hint={tr('Número de entidades por lote (número ou expressão).', 'Number of entities per batch (number or expression).')}>
            <ExprInput value={block.size} onChange={(size) => set({ size })} />
          </Field>
          <Field label={tr('Juntar', 'Batch')}>
            <Select
              value={block.groupBy}
              onChange={(groupBy) => set({ groupBy, attribute: groupBy === 'attribute' ? (block.attribute ?? model.attributes[0]?.name) : block.attribute })}
              options={[
                { value: 'any', label: tr('Quaisquer entidades', 'Any entities') },
                { value: 'attribute', label: tr('Com o mesmo valor de atributo', 'With the same attribute value') },
              ]}
            />
          </Field>
          {block.groupBy === 'attribute' &&
            (model.attributes.length === 0 ? (
              <span className="field-error">{tr('Ainda não há atributos. Crie um no painel do modelo (clique numa zona vazia).', 'There are no attributes yet. Create one in the model panel (tap an empty area).')}</span>
            ) : (
              <Field label={tr('Atributo', 'Attribute')} hint={tr('Só formam lote entidades com o mesmo valor deste atributo.', 'Only entities with the same value of this attribute form a batch.')}>
                <Select value={block.attribute ?? ''} onChange={(attribute) => set({ attribute })} options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]} />
              </Field>
            ))}
          <Field label={tr('Tipo de lote', 'Batch type')}>
            <Select
              value={block.temporary ? 'temp' : 'perm'}
              onChange={(v) => set({ temporary: v === 'temp' })}
              options={[
                { value: 'temp', label: tr('Temporário (o Separar desfaz)', 'Temporary (Separate undoes it)') },
                { value: 'perm', label: tr('Permanente', 'Permanent') },
              ]}
            />
          </Field>
          <label className="inline-check" title={tr('O lote pode formar-se antes de completo, por condição, sinal ou tempo máximo de espera', 'The batch can form before it is full, by condition, signal or maximum wait time')}>
            <input type="checkbox" checked={!!block.early} onChange={(e) => set({ early: e.target.checked })} /> {tr('Flexível', 'Flexible')}
          </label>
          {block.early && (
            <fieldset>
              <legend>{tr('Formar antes de completo (o que acontecer primeiro)', 'Form before full (whichever happens first)')}</legend>
              <p className="panel-desc">{tr('O lote forma-se com as entidades que estiverem à espera (até ao tamanho do lote). Deixe vazio o que não quiser usar.', 'The batch forms with the entities that are waiting (up to the batch size). Leave empty what you do not want to use.')}</p>
              <Field label={tr('Condição', 'Condition')} hint={tr('Testada sempre que algo muda no sistema, com os atributos da primeira entidade da fila.', 'Tested whenever something changes in the system, with the attributes of the first entity in the queue.')}>
                <ExprInput value={block.earlyCondition ?? ''} onChange={(earlyCondition) => set({ earlyCondition })} />
              </Field>
              <Field label={tr('Sinal', 'Signal')} hint={tr('Código do sinal (número ou expressão). Um bloco Sinal que envie este código forma o lote.', 'Signal code (number or expression). A Signal block sending this code forms the batch.')}>
                <ExprInput value={block.earlySignal ?? ''} onChange={(earlySignal) => set({ earlySignal })} />
              </Field>
              <Field label={tr('Tempo máximo de espera', 'Max wait time')} hint={tr('Contado desde que a primeira entidade do lote chega (número ou expressão).', 'Counted from the arrival of the first entity of the batch (number or expression).')}>
                <ExprInput value={block.maxWait ?? ''} onChange={(maxWait) => set({ maxWait })} />
              </Field>
            </fieldset>
          )}
          {queueFields(block)}
          <p className="panel-desc">
            {tr('O lote segue como uma só entidade: a primeira da fila, com os seus atributos, leva as outras.', 'The batch moves as a single entity: the first in the queue, with its attributes, carries the others.')}{' '}
            {block.temporary
              ? tr('Num bloco Separar as entidades originais voltam a seguir, cada uma com os seus atributos.', 'In a Separate block the original entities carry on again, each with its own attributes.')
              : tr('As outras entidades saem do sistema nesse momento (contam como saídas).', 'The other entities leave the system at that moment (they count as exits).')}
          </p>
        </>
      )}

      {block.type === 'separate' && (
        <>
          <Field label={tr('Ação', 'Action')}>
            <Select
              value={block.mode}
              onChange={(mode) => {
                if (mode === 'split') onRemovePort('dup');
                set({ mode, copies: block.copies ?? '1' });
              }}
              options={[
                { value: 'split', label: tr('Desfazer o lote', 'Split batch') },
                { value: 'duplicate', label: tr('Duplicar a entidade', 'Duplicate entity') },
              ]}
            />
          </Field>
          {block.mode === 'duplicate' && (
            <Field label={tr('Número de cópias', 'Number of copies')} hint={tr('Número ou expressão. As cópias têm os mesmos atributos e saem pela saída Cópias; a original sai pela saída Original.', 'Number or expression. The copies have the same attributes and leave through the Copies exit; the original leaves through the Original exit.')}>
              <ExprInput value={block.copies ?? '1'} onChange={(copies) => set({ copies })} />
            </Field>
          )}
          {block.mode === 'split' && (
            <p className="panel-desc">
              {tr(
                'Desfaz um lote temporário formado num bloco Juntar: a entidade que leva o lote e as que ela transporta seguem pela saída, cada uma com os seus atributos. Uma entidade sem lote passa sem mudar nada.',
                'Splits a temporary batch formed in a Batch block: the entity carrying the batch and the ones it carries leave through the exit, each with its own attributes. An entity without a batch passes unchanged.',
              )}
            </p>
          )}
        </>
      )}

      {block.type === 'match' && (
        <>
          <Field label={tr('Número de entradas', 'Number of inputs')} hint={tr('De 2 a 5. Cada entrada tem a sua fila e a sua saída (a entidade que entra pela entrada 2 sai pela saída 2).', 'From 2 to 5. Each input has its own queue and exit (the entity entering through input 2 leaves through exit 2).')}>
            <Select
              value={String(block.inputs)}
              onChange={(v) => {
                const n = Number(v);
                for (let i = n + 1; i <= block.inputs; i++) {
                  onRemovePort(`in${i}`);
                  onRemovePort(`out${i}`);
                }
                set({ inputs: n });
              }}
              options={[2, 3, 4, 5].map((n) => ({ value: String(n), label: String(n) }))}
            />
          </Field>
          <Field label={tr('Modo de sincronização', 'Match mode')}>
            <Select
              value={block.matchBy}
              onChange={(matchBy) => set({ matchBy, attribute: matchBy === 'attribute' ? (block.attribute ?? model.attributes[0]?.name) : block.attribute })}
              options={[
                { value: 'any', label: tr('Quaisquer entidades', 'Any entities') },
                { value: 'attribute', label: tr('Com o mesmo valor de atributo', 'With the same attribute value') },
              ]}
            />
          </Field>
          {block.matchBy === 'attribute' &&
            (model.attributes.length === 0 ? (
              <span className="field-error">{tr('Ainda não há atributos. Crie um no painel do modelo (clique numa zona vazia).', 'There are no attributes yet. Create one in the model panel (tap an empty area).')}</span>
            ) : (
              <Field label={tr('Atributo', 'Attribute')} hint={tr('Só saem juntas entidades com o mesmo valor deste atributo (ex.: o número da encomenda).', 'Only entities with the same value of this attribute leave together (e.g. the order number).')}>
                <Select value={block.attribute ?? ''} onChange={(attribute) => set({ attribute })} options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]} />
              </Field>
            ))}
          <label className="inline-check" title={tr('As entidades sincronizadas saem juntas num grupo, pela saída 1', 'The matched entities leave together as a group, through exit 1')}>
            <input
              type="checkbox"
              checked={!!block.group}
              onChange={(e) => {
                if (e.target.checked) for (let i = 2; i <= block.inputs; i++) onRemovePort(`out${i}`);
                set({ group: e.target.checked, groupTemporary: block.groupTemporary ?? true });
              }}
            />{' '}
            {tr('Juntar num grupo', 'Group together')}
          </label>
          {block.group && (
            <Field label={tr('Tipo de grupo', 'Group type')}>
              <Select
                value={block.groupTemporary === false ? 'perm' : 'temp'}
                onChange={(v) => set({ groupTemporary: v === 'temp' })}
                options={[
                  { value: 'temp', label: tr('Temporário (o Separar desfaz)', 'Temporary (Separate undoes it)') },
                  { value: 'perm', label: tr('Permanente', 'Permanent') },
                ]}
              />
            </Field>
          )}
          <Field label={tr('Filas', 'Queues')}>
            <code className="queue-name">{blockQueueNames(block).join(', ')}</code>
            <span className="field-hint">{tr('Automáticas, a partir do nome do bloco. Disciplina FIFO.', 'Automatic, from the block name. FIFO discipline.')}</span>
          </Field>
          <p className="panel-desc">
            {tr(
              `Cada entidade espera na fila da sua entrada. Quando há uma em cada fila${block.matchBy === 'attribute' ? ' com o mesmo valor do atributo' : ''}, saem todas ao mesmo tempo${block.group ? `, num grupo que segue pela saída 1 (a entidade da entrada 1 leva as outras${block.groupTemporary === false ? '; as outras saem do sistema' : '; o Separar devolve-as'}).` : ', cada uma pela saída com o número da sua entrada.'} Útil para montagens (peça A + peça B) ou para juntar um pedido com o seu documento.`,
              `Each entity waits in the queue of its input. When there is one in each queue${block.matchBy === 'attribute' ? ' with the same attribute value' : ''}, they all leave at the same time${block.group ? `, as a group leaving through exit 1 (the entity from input 1 carries the others${block.groupTemporary === false ? '; the others leave the system' : '; Separate gives them back'}).` : ', each through the exit with the number of its input.'} Useful for assembly (part A + part B) or to match an order with its document.`,
            )}
          </p>
        </>
      )}

      {block.type === 'hold' && (
        <>
          <Field label={tr('Esperar por', 'Wait for')}>
            <Select
              value={block.mode ?? 'condition'}
              onChange={(mode) => set({ mode, signal: block.signal ?? '1', maxWait: block.maxWait ?? '10', releaseCount: block.releaseCount ?? '1' })}
              options={[
                { value: 'condition', label: tr('Condição', 'Condition') },
                { value: 'signal', label: tr('Sinal', 'Signal') },
                { value: 'time', label: tr('Tempo máximo de espera', 'Max wait time') },
              ]}
            />
          </Field>
          {block.mode === 'signal' && (
            <Field label={tr('Código do sinal', 'Signal code')} hint={tr('Número ou expressão (avaliada quando a entidade chega, pode usar atributos). A entidade fica retida até um bloco Sinal enviar este código.', 'Number or expression (evaluated when the entity arrives; may use attributes). The entity is held until a Signal block sends this code.')}>
              <ExprInput value={block.signal ?? '1'} onChange={(signal) => set({ signal })} />
            </Field>
          )}
          {block.mode === 'time' && (
            <Field label={tr('Tempo máximo de espera', 'Max wait time')} hint={tr('Contado para cada entidade desde que chega (número ou expressão, avaliada à chegada; pode usar atributos ou distribuições).', 'Counted for each entity from its arrival (number or expression, evaluated on arrival; may use attributes or distributions).')}>
              <ExprInput value={block.maxWait ?? ''} onChange={(maxWait) => set({ maxWait })} />
            </Field>
          )}
          {(block.mode ?? 'condition') === 'condition' && (
            <Field label={tr('Deixar passar quando', 'Release when')} hint={tr('Condição lógica. Enquanto for verdadeira, as entidades passam uma de cada vez; caso contrário esperam na fila.', 'Logical condition. While it is true, entities pass one at a time; otherwise they wait in the queue.')}>
              <ExprInput value={block.condition} onChange={(condition) => set({ condition })} />
            </Field>
          )}
          {block.mode !== 'signal' && (
            <Field
              label={tr('Entidades a libertar', 'Entities to release')}
              hint={
                block.mode === 'time'
                  ? tr('Quantas saem quando acaba o tempo de uma entidade: ela e as primeiras da fila (número ou expressão). Se forem mais do que as que estão na fila, saem todas.', 'How many leave when an entity\'s time is up: that entity and the first ones in the queue (number or expression). If more than are in the queue, all leave.')
                  : tr('Quantas saem de cada vez que a condição é verdadeira (número ou expressão, ex.: NRL(Recurso_1)). Se forem mais do que as que estão na fila, saem todas.', 'How many leave each time the condition is true (number or expression, e.g. NFR(Resource_1)). If more than are in the queue, all leave.')
              }
            >
              <ExprInput value={block.releaseCount ?? '1'} onChange={(releaseCount) => set({ releaseCount })} />
            </Field>
          )}
          {queueFields(block)}
          {(block.mode ?? 'condition') === 'condition' && (
            <p className="panel-desc">
              {tr(
                'A condição é testada quando a entidade chega e de novo sempre que algo muda no sistema (outra entidade chega ou sai, um recurso é libertado, uma variável muda...). Usa os atributos da primeira entidade da fila. Com 1 entidade a libertar, a condição volta a ser testada antes de cada uma; com N, saem até N de uma vez, por ordem da fila.',
                'The condition is tested when the entity arrives and again whenever something changes in the system (another entity arrives or leaves, a resource is released, a variable changes...). It uses the attributes of the first entity in the queue. With 1 entity to release, the condition is tested again before each one; with N, up to N leave at once, in queue order.',
              )}
            </p>
          )}
          {block.mode === 'time' && (
            <p className="panel-desc">
              {tr(
                'Cada entidade tem o seu próprio relógio: sai quando passar o tempo máximo desde a sua chegada. Com N entidades a libertar, saem com ela as N − 1 primeiras da fila.',
                'Each entity has its own clock: it leaves when the maximum time since its arrival has passed. With N entities to release, the first N − 1 in the queue leave with it.',
              )}
            </p>
          )}
        </>
      )}

      {block.type === 'delay' && (
        <fieldset>
          <legend>{tr('Duração', 'Duration')}</legend>
          <DistributionEditor value={block.duration} onChange={(duration) => set({ duration })} />
        </fieldset>
      )}

      {block.type === 'evStart' && (
        <p className="panel-desc">{tr('Esta rotina corre uma só vez, no instante 0. Use-a para planear a primeira chegada de cada tipo (com uma entidade nova) e dar valores iniciais a variáveis.', 'This routine runs only once, at time 0. Use it to schedule the first arrival of each type (with a new entity) and to set initial values of variables.')}</p>
      )}

      {block.type === 'evEvent' && (
        <div className="field">
          <span className="field-label">{tr('Identificador', 'Identifier')}</span>
          <code className="queue-name">{eventKey(block.name)}</code>
          <span className="field-hint">{tr(`Automático, a partir do nome. Use em expressões: NAF(${eventKey(block.name)}) dá quantos acontecimentos deste tipo estão planeados. Apagar este bloco apaga a rotina toda.`, `Automatic, from the name. Use in expressions: NFE(${eventKey(block.name)}) gives how many events of this type are scheduled. Deleting this block deletes the whole routine.`)}</span>
        </div>
      )}

      {block.type === 'evSchedule' && (
        <>
          <Field label={tr('Acontecimento a planear', 'Event to schedule')}>
            <Select
              value={block.eventId}
              onChange={(eventId) => set({ eventId })}
              options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...eventBlocks(model).map((e) => ({ value: e.id, label: e.name }))]}
            />
          </Field>
          <fieldset>
            <legend>{tr('Atraso (ocorre em TNOW + atraso)', 'Delay (occurs at TNOW + delay)')}</legend>
            <DistributionEditor value={block.delay} onChange={(delay) => set({ delay })} />
          </fieldset>
          <Field label={tr('Entidade levada pelo acontecimento', 'Entity carried by the event')}>
            <Select
              value={block.entity}
              onChange={(entity) => set({ entity })}
              options={[
                { value: 'new', label: tr('Nova entidade (ex.: próxima chegada)', 'New entity (e.g. next arrival)') },
                ...(isStartRoutine ? [] : [{ value: 'current' as const, label: tr('Entidade atual (a do acontecimento)', 'Current entity (the event\'s entity)') }, { value: 'removed' as const, label: tr('Entidade retirada do ficheiro', 'Entity removed from the file') }]),
              ]}
            />
          </Field>
          {block.entity === 'new' && (
            <Field label={tr('Tipo da entidade nova', 'New entity type')}>
              <TextInput value={block.entityType ?? ''} onChange={(entityType) => set({ entityType })} />
            </Field>
          )}
        </>
      )}

      {(block.type === 'evInsert' || block.type === 'evRemove') && (
        <Field label={tr('Ficheiro', 'File')} hint={(model.files ?? []).length === 0 ? tr('Ainda não há ficheiros: crie-os no painel do modelo.', 'There are no files yet: create them in the model panel.') : undefined}>
          <Select value={block.file} onChange={(file) => set({ file })} options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...(model.files ?? []).map((f) => ({ value: f.name, label: f.name }))]} />
        </Field>
      )}
      {block.type === 'evInsert' && entityField(block.entity, (entity) => set({ entity }))}
      {block.type === 'evInsert' && <p className="panel-desc">{tr('A entidade fica no ficheiro segundo a disciplina dele. Num ficheiro de recursos cheio a simulação para com erro: verifique antes a capacidade com um Decidir.', 'The entity is placed in the file according to its discipline. Inserting into a full resource file stops the simulation with an error: check the capacity first with a Decide block.')}</p>}
      {block.type === 'evRemove' && (
        <>
          <Field label={tr('Qual entidade', 'Which entity')}>
            <Select
              value={block.which}
              onChange={(which) => set({ which })}
              options={[
                { value: 'first', label: tr('A primeira do ficheiro (passa a ser a entidade retirada)', 'First in the file (becomes the removed entity)') },
                { value: 'current', label: tr('A entidade atual (a do acontecimento)', 'The current entity (the event\'s entity)') },
              ]}
            />
          </Field>
          <p className="panel-desc">
            {block.which === 'first'
              ? tr('Se o ficheiro estiver vazio a simulação para com erro: verifique antes com um Decidir do tipo Fila.', 'If the file is empty the simulation stops with an error: check first with a Decide block of type Queue.')
              : tr('Útil no fim de um serviço: retira a entidade do ficheiro de recursos. Se ela não estiver no ficheiro, a simulação para com erro.', 'Useful at the end of a service: removes the entity from the resource file. If it is not in the file, the simulation stops with an error.')}
          </p>
        </>
      )}
      {block.type === 'evDispose' && entityField(block.entity, (entity) => set({ entity }))}

      {evMode && (block.type === 'assign' || block.type === 'record' || (block.type === 'decide' && block.mode !== 'chance')) && entityField(block.entity ?? 'current', (entity) => set({ entity }), tr('Entidade (para os atributos)', 'Entity (for the attributes)'))}

      {block.type === 'assign' && <AssignEditor block={block} model={model} onChange={(assignments) => set({ assignments })} />}

      {block.type === 'decide' && <DecideEditor block={block} onChange={(patch) => set(patch)} onRemovePort={onRemovePort} files={evMode ? model.files ?? [] : undefined} />}

      {block.type === 'record' && (
        <>
          <Field label={tr('Nome da estatística', 'Statistic name')}>
            <TextInput value={block.statistic} onChange={(statistic) => set({ statistic })} />
          </Field>
          <Field label={tr('O que registar', 'What to record')}>
            <Select
              value={block.kind}
              onChange={(kind) => set({ kind, since: kind === 'interval' ? (block.since ?? 'createTime') : block.since })}
              options={[
                { value: 'interval', label: tr('Intervalo: TNOW − instante guardado', 'Interval: TNOW − stored time') },
                { value: 'timeBetween', label: tr('Tempo entre passagens (tempo de ciclo)', 'Time between passages (cycle time)') },
                { value: 'expression', label: tr('Valor de uma expressão', 'Expression value') },
                { value: 'count', label: tr('Contagem de passagens', 'Count of passages') },
              ]}
            />
          </Field>
          {block.kind === 'interval' && (
            <Field label={tr('Instante de referência', 'Reference time')} hint={tr('Atributo ou variável com o instante de início. createTime dá o tempo no sistema.', 'Attribute or variable holding the start time. createTime gives the time in system.')}>
              <Select
                value={block.since ?? ''}
                onChange={(since) => set({ since })}
                options={[
                  { value: '', label: tr('(escolha)', '(choose)') },
                  { value: 'createTime', label: tr('createTime (criação da entidade)', 'createTime (entity creation)') },
                  ...model.attributes.map((a) => ({ value: a.name, label: tr(`${a.name} (atributo)`, `${a.name} (attribute)`) })),
                  ...model.variables.map((v) => ({ value: v.name, label: tr(`${v.name} (variável)`, `${v.name} (variable)`) })),
                ]}
              />
            </Field>
          )}
          {block.kind === 'expression' && (
            <Field label={tr('Expressão', 'Expression')}>
              <ExprInput value={block.expression ?? ''} onChange={(expression) => set({ expression })} />
            </Field>
          )}
          <p className="panel-desc">
            {tr({
              interval: 'Regista TNOW − instante de referência em cada passagem. Para marcar um início, use antes um bloco Atribuir com, por exemplo, inicio = TNOW.',
              timeBetween: 'Regista o tempo desde a passagem anterior de uma entidade por este bloco.',
              expression: 'Regista o valor da expressão em cada passagem.',
              count: 'Conta as entidades que passam (total e por unidade de tempo).',
            }, {
              interval: 'Records TNOW − reference time at each passage. To mark a start, use an Assign block before, e.g. start = TNOW.',
              timeBetween: 'Records the time since the previous passage of an entity through this block.',
              expression: 'Records the value of the expression at each passage.',
              count: 'Counts the entities passing (total and per time unit).',
            })[block.kind]}{' '}
            {tr('O relatório mostra média, desvio padrão, mínimo, máximo e número de observações.', 'The report shows the mean, standard deviation, minimum, maximum and number of observations.')}
          </p>
        </>
      )}
    </div>
  );
}

function AssignEditor({ block, model, onChange }: { block: { assignments: Assignment[] }; model: Model; onChange: (a: Assignment[]) => void }) {
  const rows = block.assignments;
  const upd = (i: number, patch: Partial<Assignment>) => onChange(rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const namesFor = (t: Assignment['target']) => (t === 'variable' ? model.variables : model.attributes).map((v) => v.name);
  return (
    <fieldset>
      <legend>{tr('Atribuições', 'Assignments')}</legend>
      {rows.length === 0 && <p className="panel-desc">{tr('Sem atribuições. Declare variáveis ou atributos no painel do modelo.', 'No assignments. Declare variables or attributes in the model panel.')}</p>}
      {rows.map((r, i) => (
        <div className="assign-card" key={i}>
          <div className="assign-row">
            <Select
              value={r.target}
              onChange={(target) => upd(i, { target, name: namesFor(target)[0] ?? '' })}
              options={[{ value: 'attribute', label: tr('Atributo', 'Attribute') }, { value: 'variable', label: tr('Variável', 'Variable') }]}
            />
            <div className="grow">
              <Select value={r.name} onChange={(name) => upd(i, { name })} options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...namesFor(r.target).map((n) => ({ value: n, label: n }))]} />
            </div>
            <button className="icon-btn" title={tr('Remover', 'Remove')} onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button>
          </div>
          <div className="assign-value">
            <span className="assign-value-label">{r.name ? tr(`Novo valor de ${r.name}`, `New value of ${r.name}`) : tr('Novo valor', 'New value')}</span>
            <ExprInput value={r.expression} onChange={(expression) => upd(i, { expression })} />
          </div>
        </div>
      ))}
      <button
        className="small-btn"
        onClick={() => {
          const target: Assignment['target'] = model.attributes.length || !model.variables.length ? 'attribute' : 'variable';
          onChange([...rows, { target, name: namesFor(target)[0] ?? '', expression: '0' }]);
        }}
      >
        {tr('+ atribuição', '+ assignment')}
      </button>
    </fieldset>
  );
}

/** Condição por omissão dos tipos Fila e Recurso do Decidir. */
function defaultFileCondition(mode: 'queue' | 'active', file: EventFile | undefined): string {
  if (!file) return '';
  return mode === 'queue' ? `NEF(${file.name}) > 0` : `NEF(${file.name}) < ${file.capacity ?? 1}`;
}

function DecideEditor({ block, onChange, onRemovePort, files }: { block: DecideBlock; onChange: (p: Partial<DecideBlock>) => void; onRemovePort: (port: string) => void; files?: EventFile[] }) {
  const upd = (i: number, patch: Partial<DecideBlock['branches'][number]>) =>
    onChange({ branches: block.branches.map((b, j) => (j === i ? { ...b, ...patch } : b)) });
  const totalProb = block.branches.reduce((s, b) => s + (b.probability ?? 0), 0);
  const fileMode = block.mode === 'queue' || block.mode === 'active';
  const choices = !files ? [] : block.mode === 'active' ? files.filter((f) => f.capacity) : files.filter((f) => !f.capacity);
  /** Passa ao tipo Fila/Ativo: um só ramo "Sim" com a condição por omissão; o senão é o "Não". */
  const toFileMode = (mode: 'queue' | 'active', fileName?: string) => {
    const list = !files ? [] : mode === 'active' ? files.filter((f) => f.capacity) : files.filter((f) => !f.capacity);
    const f = list.find((x) => x.name === fileName) ?? list[0];
    const first = block.branches[0] ?? { port: 'p1', label: tr('Sim', 'Yes') };
    for (const b of block.branches.slice(1)) onRemovePort(b.port);
    onChange({ mode, file: f?.name ?? '', branches: [{ port: first.port, label: tr('Sim', 'Yes'), condition: defaultFileCondition(mode, f) }] });
  };
  return (
    <>
      <Field label={tr('Tipo de decisão', 'Decision type')}>
        <Select
          value={block.mode}
          onChange={(mode) => {
            if (mode === 'queue' || mode === 'active') return toFileMode(mode);
            onChange({
              mode,
              file: undefined,
              branches: block.branches.map((b) => (mode === 'chance' ? { ...b, probability: b.probability ?? 0.5 } : { ...b, condition: b.condition ?? '' })),
            });
          }}
          options={[
            { value: 'chance', label: tr('Probabilidade', 'Probability') },
            { value: 'condition', label: tr('Condição (estado, atributos, variáveis)', 'Condition (state, attributes, variables)') },
            ...(files
              ? [
                  { value: 'queue' as const, label: tr('Fila (tem entidades?)', 'Queue (has entities?)') },
                  { value: 'active' as const, label: tr('Recurso (tem lugar livre?)', 'Resource (has free space?)') },
                ]
              : []),
          ]}
        />
      </Field>
      {fileMode && (
        <>
          <Field label={block.mode === 'queue' ? tr('Fila', 'Queue') : tr('Ficheiro de recursos', 'Resource file')} hint={choices.length === 0 ? tr(`Ainda não há ${block.mode === 'queue' ? 'filas' : 'ficheiros de recursos'}: crie-os no painel do modelo.`, `There are no ${block.mode === 'queue' ? 'queues' : 'resource files'} yet: create them in the model panel.`) : undefined}>
            <Select value={block.file ?? ''} onChange={(file) => toFileMode(block.mode as 'queue' | 'active', file)} options={[{ value: '', label: tr('(escolha)', '(choose)') }, ...choices.map((f) => ({ value: f.name, label: f.name }))]} />
          </Field>
          <Field label={tr('Condição do Sim', '"Yes" condition')} hint={block.mode === 'queue' ? tr('Por omissão: a fila não está vazia. Pode editar.', 'By default: the queue is not empty. You can edit it.') : tr('Por omissão: o recurso tem lugar livre (entidades no ficheiro abaixo da capacidade). Pode editar.', 'By default: the resource has free space (entities in the file below capacity). You can edit it.')}>
            <ExprInput value={block.branches[0]?.condition ?? ''} onChange={(condition) => upd(0, { condition })} />
          </Field>
          <p className="panel-desc">{tr('Saídas: ', 'Exits: ')}<b>{tr('Sim', 'Yes')}</b>{tr(' se a condição for verdadeira, ', ' if the condition is true, ')}<b>{tr('Não', 'No')}</b>{tr(' caso contrário.', ' otherwise.')}</p>
        </>
      )}
      {!fileMode && <fieldset>
        <legend>{tr('Ramos', 'Branches')}</legend>
        {block.branches.map((b, i) => (
          <div className="branch" key={b.port}>
            <div className="assign-row">
              <TextInput value={b.label} onChange={(label) => upd(i, { label })} />
              {block.mode === 'chance' && (
                <NumberInput value={b.probability} onChange={(probability) => upd(i, { probability })} />
              )}
              <button
                className="icon-btn"
                title={tr('Remover ramo', 'Remove branch')}
                disabled={block.branches.length <= 1}
                onClick={() => {
                  onRemovePort(b.port);
                  onChange({ branches: block.branches.filter((_, j) => j !== i) });
                }}
              >
                ✕
              </button>
            </div>
            {block.mode === 'condition' && (
              <ExprInput value={b.condition ?? ''} onChange={(condition) => upd(i, { condition })} />
            )}
          </div>
        ))}
        <div className="branch else">
          {tr('Senão', 'Else')}{block.mode === 'chance' ? tr(` (probabilidade ${Math.max(0, 1 - totalProb).toFixed(3)})`, ` (probability ${Math.max(0, 1 - totalProb).toFixed(3)})`) : tr(' (nenhuma condição verdadeira)', ' (no condition true)')}
        </div>
        <button
          className="small-btn"
          onClick={() =>
            onChange({
              branches: [
                ...block.branches,
                { port: uniqueId('p', [...block.branches.map((x) => x.port), block.elsePort]), label: tr(`Ramo ${block.branches.length + 1}`, `Branch ${block.branches.length + 1}`), ...(block.mode === 'chance' ? { probability: 0 } : { condition: '' }) },
              ],
            })
          }
        >
          {tr('+ ramo', '+ branch')}
        </button>
      </fieldset>}
      {block.mode === 'condition' && (
        <p className="panel-desc">
          {tr('Funções de estado (use o botão ƒx): ', 'State functions (use the ƒx button): ')}<code>{fnDisplayName('NEF')}({tr('fila', 'queue')})</code> {tr('número de entidades na fila', 'number of entities in the queue')},{' '}
          <code>{fnDisplayName('NRO')}({tr('recurso', 'resource')})</code> {tr('recursos ocupados', 'busy units')}, <code>{fnDisplayName('NRL')}({tr('recurso', 'resource')})</code> {tr('recursos livres', 'free units')}, <code>{fnDisplayName('CR')}({tr('recurso', 'resource')})</code> {tr('capacidade', 'capacity')}. {tr('Também: atributos, variáveis, ', 'Also: attributes, variables, ')}<code>TNOW</code>,{' '}
          <code>and</code>, <code>or</code>, <code>not</code>.
        </p>
      )}
    </>
  );
}
