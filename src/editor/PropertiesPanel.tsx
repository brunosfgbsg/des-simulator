import type { Assignment, Block, DecideBlock, EntityRef, EventFile, Model, QueueDiscipline } from '../model/types';
import { modelMode, routineOf } from '../model/types';
import { eventBlocks, eventKey } from '../model/events';
import { processSeizes } from '../model/types';
import { uniqueId } from '../model/factory';
import { blockQueueNames } from '../model/validate';
import { BLOCK_CATALOG, PROCESS_ACTION_LABELS } from './blockCatalog';
import { DistributionEditor } from './DistributionEditor';
import { ExprInput, Field, NumberInput, Select, TextInput } from './fields';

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
  { value: 'FIFO', label: 'FIFO (primeiro a chegar)' },
  { value: 'LIFO', label: 'LIFO (último a chegar)' },
  { value: 'lowestAttribute', label: 'Menor valor de atributo' },
  { value: 'highestAttribute', label: 'Maior valor de atributo' },
];

export function PropertiesPanel({ block, model, issues = [], onChange, onDelete, onRemovePort }: Props) {
  const info = BLOCK_CATALOG[block.type];
  const set = (patch: Partial<Block>) => onChange({ ...block, ...patch } as Block);
  const evMode = modelMode(model) === 'events';
  const routineBlock = model.blocks.find((x) => x.id === routineOf(block));
  const isStartRoutine = routineBlock?.type === 'evStart';
  const entityField = (value: EntityRef, onSel: (v: EntityRef) => void, label = 'Entidade') => (
    <Field label={label}>
      <Select
        value={value}
        onChange={onSel}
        options={[
          { value: 'current', label: 'Entidade atual (a do acontecimento)' },
          { value: 'removed', label: 'Entidade retirada do ficheiro (nesta rotina)' },
        ]}
      />
    </Field>
  );

  const resourceSelect = (value: string | undefined, onSel: (id: string) => void) =>
    model.resources.length === 0 ? (
      <span className="field-error">Ainda não há recursos. Crie um no painel do modelo (clique numa zona vazia).</span>
    ) : (
      <Select
        value={value ?? ''}
        onChange={onSel}
        options={[{ value: '', label: '(escolha)' }, ...model.resources.map((r) => ({ value: r.id, label: `${r.name} (cap. ${r.capacity})` }))]}
      />
    );

  const queueFields = (b: { queueName: string; queueDiscipline: QueueDiscipline; priorityAttribute?: string }) => (
    <fieldset>
      <legend>Fila de espera</legend>
      <div className="field">
        <span className="field-label">Nome da fila</span>
        <code className="queue-name">{b.queueName}</code>
        <span className="field-hint">Automático, a partir do nome do bloco. Use em expressões: NEF({b.queueName})</span>
      </div>
      <Field label="Disciplina">
        <Select value={b.queueDiscipline} onChange={(queueDiscipline) => set({ queueDiscipline } as Partial<Block>)} options={DISCIPLINES} />
      </Field>
      {(b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute') && (
        <Field label="Atributo de prioridade">
          <Select
            value={b.priorityAttribute ?? ''}
            onChange={(priorityAttribute) => set({ priorityAttribute } as Partial<Block>)}
            options={[{ value: '', label: '(escolha)' }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]}
          />
        </Field>
      )}
    </fieldset>
  );

  return (
    <div className="panel">
      <div className="panel-title" style={{ borderColor: info.color }}>
        <span style={{ color: info.color }}>{info.icon}</span> {info.label}
        <button className="danger-btn" onClick={onDelete} title="Apagar bloco (tecla Delete)">Apagar</button>
      </div>
      <p className="panel-desc">{info.description}</p>
      {issues.length > 0 && (
        <ul className="block-issues">
          {issues.map((m, i) => <li key={i}>⚠ {m}</li>)}
        </ul>
      )}
      <Field label="Nome" hint={'queueName' in block && block.queueName ? 'O nome da fila acompanha o nome do bloco' : undefined}>
        <TextInput value={block.name} onChange={(name) => set({ name })} />
      </Field>

      {block.type === 'create' && (
        <>
          <Field label="Tipo de entidade">
            <TextInput value={block.entityType} onChange={(entityType) => set({ entityType })} />
          </Field>
          <fieldset>
            <legend>Tempo entre chegadas</legend>
            <DistributionEditor value={block.interarrival} onChange={(interarrival) => set({ interarrival })} />
          </fieldset>
          <Field label="Instante da primeira chegada">
            <NumberInput value={block.firstArrival} onChange={(firstArrival) => set({ firstArrival })} />
          </Field>
          <Field label="Entidades por chegada">
            <NumberInput value={block.batchSize ?? 1} onChange={(batchSize) => set({ batchSize })} integer />
          </Field>
          <Field label="Máximo de chegadas" hint="Vazio = sem limite">
            <NumberInput value={block.maxArrivals} onChange={(maxArrivals) => set({ maxArrivals: maxArrivals > 0 ? maxArrivals : undefined })} onClear={() => set({ maxArrivals: undefined })} integer />
          </Field>
        </>
      )}

      {block.type === 'process' && (
        <>
          <Field label="Ação">
            <Select
              value={block.action}
              onChange={(action) => set({ action })}
              options={Object.entries(PROCESS_ACTION_LABELS).map(([value, label]) => ({ value: value as keyof typeof PROCESS_ACTION_LABELS, label }))}
            />
          </Field>
          {block.action !== 'delay' && (
            <>
              <Field label="Recurso">{resourceSelect(block.resourceId, (resourceId) => set({ resourceId }))}</Field>
              <Field label="Quantidade">
                <NumberInput value={block.quantity} onChange={(quantity) => set({ quantity })} integer />
              </Field>
            </>
          )}
          <fieldset>
            <legend>Duração</legend>
            <DistributionEditor value={block.duration} onChange={(duration) => set({ duration })} />
          </fieldset>
          {processSeizes(block) && queueFields(block)}
        </>
      )}

      {(block.type === 'seize' || block.type === 'release') && (
        <>
          <Field label="Recurso">{resourceSelect(block.resourceId, (resourceId) => set({ resourceId }))}</Field>
          <Field label="Quantidade">
            <NumberInput value={block.quantity} onChange={(quantity) => set({ quantity })} integer />
          </Field>
          {block.type === 'seize' && queueFields(block)}
        </>
      )}

      {block.type === 'signal' && (
        <>
          <Field label="Código do sinal" hint="Número ou expressão. Liberta as entidades que esperam por este código num bloco Reter em modo sinal.">
            <ExprInput value={block.signal} onChange={(signal) => set({ signal })} />
          </Field>
          <Field label="Máximo a libertar por bloco Reter" hint="Vazio = todas as que esperam por este sinal.">
            <ExprInput value={block.limit ?? ''} onChange={(limit) => set({ limit })} />
          </Field>
          <p className="panel-desc">A entidade que passa pelo Sinal continua logo para o bloco seguinte. As entidades libertadas seguem a seguir, pela ordem da fila. Um sinal enviado quando ninguém espera perde-se.</p>
        </>
      )}

      {block.type === 'batch' && (
        <>
          <Field label="Tamanho do lote" hint="Número de entidades por lote (número ou expressão).">
            <ExprInput value={block.size} onChange={(size) => set({ size })} />
          </Field>
          <Field label="Juntar">
            <Select
              value={block.groupBy}
              onChange={(groupBy) => set({ groupBy, attribute: groupBy === 'attribute' ? (block.attribute ?? model.attributes[0]?.name) : block.attribute })}
              options={[
                { value: 'any', label: 'Quaisquer entidades' },
                { value: 'attribute', label: 'Com o mesmo valor de atributo' },
              ]}
            />
          </Field>
          {block.groupBy === 'attribute' &&
            (model.attributes.length === 0 ? (
              <span className="field-error">Ainda não há atributos. Crie um no painel do modelo (clique numa zona vazia).</span>
            ) : (
              <Field label="Atributo" hint="Só formam lote entidades com o mesmo valor deste atributo.">
                <Select value={block.attribute ?? ''} onChange={(attribute) => set({ attribute })} options={[{ value: '', label: '(escolha)' }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]} />
              </Field>
            ))}
          <Field label="Tipo de lote">
            <Select
              value={block.temporary ? 'temp' : 'perm'}
              onChange={(v) => set({ temporary: v === 'temp' })}
              options={[
                { value: 'temp', label: 'Temporário (o Separar desfaz)' },
                { value: 'perm', label: 'Permanente' },
              ]}
            />
          </Field>
          <label className="inline-check" title="O lote pode formar-se antes de completo, por condição, sinal ou tempo máximo de espera">
            <input type="checkbox" checked={!!block.early} onChange={(e) => set({ early: e.target.checked })} /> Flexível
          </label>
          {block.early && (
            <fieldset>
              <legend>Formar antes de completo (o que acontecer primeiro)</legend>
              <p className="panel-desc">O lote forma-se com as entidades que estiverem à espera (até ao tamanho do lote). Deixe vazio o que não quiser usar.</p>
              <Field label="Condição" hint="Testada sempre que algo muda no sistema, com os atributos da primeira entidade da fila.">
                <ExprInput value={block.earlyCondition ?? ''} onChange={(earlyCondition) => set({ earlyCondition })} />
              </Field>
              <Field label="Sinal" hint="Código do sinal (número ou expressão). Um bloco Sinal que envie este código forma o lote.">
                <ExprInput value={block.earlySignal ?? ''} onChange={(earlySignal) => set({ earlySignal })} />
              </Field>
              <Field label="Tempo máximo de espera" hint="Contado desde que a primeira entidade do lote chega (número ou expressão).">
                <ExprInput value={block.maxWait ?? ''} onChange={(maxWait) => set({ maxWait })} />
              </Field>
            </fieldset>
          )}
          {queueFields(block)}
          <p className="panel-desc">
            O lote segue como uma só entidade: a primeira da fila, com os seus atributos, leva as outras.{' '}
            {block.temporary
              ? 'Num bloco Separar as entidades originais voltam a seguir, cada uma com os seus atributos.'
              : 'As outras entidades saem do sistema nesse momento (contam como saídas).'}
          </p>
        </>
      )}

      {block.type === 'separate' && (
        <>
          <Field label="Ação">
            <Select
              value={block.mode}
              onChange={(mode) => {
                if (mode === 'split') onRemovePort('dup');
                set({ mode, copies: block.copies ?? '1' });
              }}
              options={[
                { value: 'split', label: 'Desfazer o lote' },
                { value: 'duplicate', label: 'Duplicar a entidade' },
              ]}
            />
          </Field>
          {block.mode === 'duplicate' && (
            <Field label="Número de cópias" hint="Número ou expressão. As cópias têm os mesmos atributos e saem pela saída Cópias; a original sai pela saída Original.">
              <ExprInput value={block.copies ?? '1'} onChange={(copies) => set({ copies })} />
            </Field>
          )}
          {block.mode === 'split' && (
            <p className="panel-desc">
              Desfaz um lote temporário formado num bloco Juntar: a entidade que leva o lote e as que ela transporta seguem pela saída, cada uma com
              os seus atributos. Uma entidade sem lote passa sem mudar nada.
            </p>
          )}
        </>
      )}

      {block.type === 'match' && (
        <>
          <Field label="Número de entradas" hint="De 2 a 5. Cada entrada tem a sua fila e a sua saída (a entidade que entra pela entrada 2 sai pela saída 2).">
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
          <Field label="Modo de sincronização">
            <Select
              value={block.matchBy}
              onChange={(matchBy) => set({ matchBy, attribute: matchBy === 'attribute' ? (block.attribute ?? model.attributes[0]?.name) : block.attribute })}
              options={[
                { value: 'any', label: 'Quaisquer entidades' },
                { value: 'attribute', label: 'Com o mesmo valor de atributo' },
              ]}
            />
          </Field>
          {block.matchBy === 'attribute' &&
            (model.attributes.length === 0 ? (
              <span className="field-error">Ainda não há atributos. Crie um no painel do modelo (clique numa zona vazia).</span>
            ) : (
              <Field label="Atributo" hint="Só saem juntas entidades com o mesmo valor deste atributo (ex.: o número da encomenda).">
                <Select value={block.attribute ?? ''} onChange={(attribute) => set({ attribute })} options={[{ value: '', label: '(escolha)' }, ...model.attributes.map((a) => ({ value: a.name, label: a.name }))]} />
              </Field>
            ))}
          <label className="inline-check" title="As entidades sincronizadas saem juntas num grupo, pela saída 1">
            <input
              type="checkbox"
              checked={!!block.group}
              onChange={(e) => {
                if (e.target.checked) for (let i = 2; i <= block.inputs; i++) onRemovePort(`out${i}`);
                set({ group: e.target.checked, groupTemporary: block.groupTemporary ?? true });
              }}
            />{' '}
            Juntar num grupo
          </label>
          {block.group && (
            <Field label="Tipo de grupo">
              <Select
                value={block.groupTemporary === false ? 'perm' : 'temp'}
                onChange={(v) => set({ groupTemporary: v === 'temp' })}
                options={[
                  { value: 'temp', label: 'Temporário (o Separar desfaz)' },
                  { value: 'perm', label: 'Permanente' },
                ]}
              />
            </Field>
          )}
          <Field label="Filas">
            <code className="queue-name">{blockQueueNames(block).join(', ')}</code>
            <span className="field-hint">Automáticas, a partir do nome do bloco. Disciplina FIFO.</span>
          </Field>
          <p className="panel-desc">
            Cada entidade espera na fila da sua entrada. Quando há uma em cada fila{block.matchBy === 'attribute' ? ' com o mesmo valor do atributo' : ''}, saem todas ao mesmo tempo
            {block.group
              ? `, num grupo que segue pela saída 1 (a entidade da entrada 1 leva as outras${block.groupTemporary === false ? '; as outras saem do sistema' : '; o Separar devolve-as'}).`
              : ', cada uma pela saída com o número da sua entrada.'} Útil para montagens (peça A + peça B) ou para juntar um pedido com o seu documento.
          </p>
        </>
      )}

      {block.type === 'hold' && (
        <>
          <Field label="Esperar por">
            <Select
              value={block.mode ?? 'condition'}
              onChange={(mode) => set({ mode, signal: block.signal ?? '1', maxWait: block.maxWait ?? '10', releaseCount: block.releaseCount ?? '1' })}
              options={[
                { value: 'condition', label: 'Condição' },
                { value: 'signal', label: 'Sinal' },
                { value: 'time', label: 'Tempo máximo de espera' },
              ]}
            />
          </Field>
          {block.mode === 'signal' && (
            <Field label="Código do sinal" hint="Número ou expressão (avaliada quando a entidade chega, pode usar atributos). A entidade fica retida até um bloco Sinal enviar este código.">
              <ExprInput value={block.signal ?? '1'} onChange={(signal) => set({ signal })} />
            </Field>
          )}
          {block.mode === 'time' && (
            <Field label="Tempo máximo de espera" hint="Contado para cada entidade desde que chega (número ou expressão, avaliada à chegada; pode usar atributos ou distribuições).">
              <ExprInput value={block.maxWait ?? ''} onChange={(maxWait) => set({ maxWait })} />
            </Field>
          )}
          {(block.mode ?? 'condition') === 'condition' && (
            <Field label="Deixar passar quando" hint="Condição lógica. Enquanto for verdadeira, as entidades passam uma de cada vez; caso contrário esperam na fila.">
              <ExprInput value={block.condition} onChange={(condition) => set({ condition })} />
            </Field>
          )}
          {block.mode !== 'signal' && (
            <Field
              label="Entidades a libertar"
              hint={
                block.mode === 'time'
                  ? 'Quantas saem quando acaba o tempo de uma entidade: ela e as primeiras da fila (número ou expressão). Se forem mais do que as que estão na fila, saem todas.'
                  : 'Quantas saem de cada vez que a condição é verdadeira (número ou expressão, ex.: NRL(Recurso_1)). Se forem mais do que as que estão na fila, saem todas.'
              }
            >
              <ExprInput value={block.releaseCount ?? '1'} onChange={(releaseCount) => set({ releaseCount })} />
            </Field>
          )}
          {queueFields(block)}
          {(block.mode ?? 'condition') === 'condition' && (
            <p className="panel-desc">
              A condição é testada quando a entidade chega e de novo sempre que algo muda no sistema (outra entidade chega ou sai, um
              recurso é libertado, uma variável muda...). Usa os atributos da primeira entidade da fila. Com 1 entidade a libertar, a condição volta a ser testada antes de cada uma; com N, saem até N de uma vez, por ordem da fila.
            </p>
          )}
          {block.mode === 'time' && (
            <p className="panel-desc">
              Cada entidade tem o seu próprio relógio: sai quando passar o tempo máximo desde a sua chegada. Com N entidades a libertar, saem com ela as
              N − 1 primeiras da fila.
            </p>
          )}
        </>
      )}

      {block.type === 'delay' && (
        <fieldset>
          <legend>Duração</legend>
          <DistributionEditor value={block.duration} onChange={(duration) => set({ duration })} />
        </fieldset>
      )}

      {block.type === 'evStart' && (
        <p className="panel-desc">Esta rotina corre uma só vez, no instante 0. Use-a para planear a primeira chegada de cada tipo (com uma entidade nova) e dar valores iniciais a variáveis.</p>
      )}

      {block.type === 'evEvent' && (
        <div className="field">
          <span className="field-label">Identificador</span>
          <code className="queue-name">{eventKey(block.name)}</code>
          <span className="field-hint">Automático, a partir do nome. Use em expressões: NAF({eventKey(block.name)}) dá quantos acontecimentos deste tipo estão planeados. Apagar este bloco apaga a rotina toda.</span>
        </div>
      )}

      {block.type === 'evSchedule' && (
        <>
          <Field label="Acontecimento a planear">
            <Select
              value={block.eventId}
              onChange={(eventId) => set({ eventId })}
              options={[{ value: '', label: '(escolha)' }, ...eventBlocks(model).map((e) => ({ value: e.id, label: e.name }))]}
            />
          </Field>
          <fieldset>
            <legend>Atraso (ocorre em TNOW + atraso)</legend>
            <DistributionEditor value={block.delay} onChange={(delay) => set({ delay })} />
          </fieldset>
          <Field label="Entidade levada pelo acontecimento">
            <Select
              value={block.entity}
              onChange={(entity) => set({ entity })}
              options={[
                { value: 'new', label: 'Nova entidade (ex.: próxima chegada)' },
                ...(isStartRoutine ? [] : [{ value: 'current' as const, label: 'Entidade atual (a do acontecimento)' }, { value: 'removed' as const, label: 'Entidade retirada do ficheiro' }]),
              ]}
            />
          </Field>
          {block.entity === 'new' && (
            <Field label="Tipo da entidade nova">
              <TextInput value={block.entityType ?? ''} onChange={(entityType) => set({ entityType })} />
            </Field>
          )}
        </>
      )}

      {(block.type === 'evInsert' || block.type === 'evRemove') && (
        <Field label="Ficheiro" hint={(model.files ?? []).length === 0 ? 'Ainda não há ficheiros: crie-os no painel do modelo.' : undefined}>
          <Select value={block.file} onChange={(file) => set({ file })} options={[{ value: '', label: '(escolha)' }, ...(model.files ?? []).map((f) => ({ value: f.name, label: f.name }))]} />
        </Field>
      )}
      {block.type === 'evInsert' && entityField(block.entity, (entity) => set({ entity }))}
      {block.type === 'evInsert' && <p className="panel-desc">A entidade fica no ficheiro segundo a disciplina dele. Num ficheiro de ativos cheio a simulação para com erro: verifique antes a capacidade com um Decidir.</p>}
      {block.type === 'evRemove' && (
        <>
          <Field label="Qual entidade">
            <Select
              value={block.which}
              onChange={(which) => set({ which })}
              options={[
                { value: 'first', label: 'A primeira do ficheiro (passa a ser a entidade retirada)' },
                { value: 'current', label: 'A entidade atual (a do acontecimento)' },
              ]}
            />
          </Field>
          <p className="panel-desc">
            {block.which === 'first'
              ? 'Se o ficheiro estiver vazio a simulação para com erro: verifique antes com um Decidir do tipo Fila.'
              : 'Útil no fim de um serviço: retira a entidade do ficheiro de ativos. Se ela não estiver no ficheiro, a simulação para com erro.'}
          </p>
        </>
      )}
      {block.type === 'evDispose' && entityField(block.entity, (entity) => set({ entity }))}

      {evMode && (block.type === 'assign' || block.type === 'record' || (block.type === 'decide' && block.mode !== 'chance')) && entityField(block.entity ?? 'current', (entity) => set({ entity }), 'Entidade (para os atributos)')}

      {block.type === 'assign' && <AssignEditor block={block} model={model} onChange={(assignments) => set({ assignments })} />}

      {block.type === 'decide' && <DecideEditor block={block} onChange={(patch) => set(patch)} onRemovePort={onRemovePort} files={evMode ? model.files ?? [] : undefined} />}

      {block.type === 'record' && (
        <>
          <Field label="Nome da estatística">
            <TextInput value={block.statistic} onChange={(statistic) => set({ statistic })} />
          </Field>
          <Field label="O que registar">
            <Select
              value={block.kind}
              onChange={(kind) => set({ kind, since: kind === 'interval' ? (block.since ?? 'createTime') : block.since })}
              options={[
                { value: 'interval', label: 'Intervalo: TNOW − instante guardado' },
                { value: 'timeBetween', label: 'Tempo entre passagens (tempo de ciclo)' },
                { value: 'expression', label: 'Valor de uma expressão' },
                { value: 'count', label: 'Contagem de passagens' },
              ]}
            />
          </Field>
          {block.kind === 'interval' && (
            <Field label="Instante de referência" hint="Atributo ou variável com o instante de início. createTime dá o tempo no sistema.">
              <Select
                value={block.since ?? ''}
                onChange={(since) => set({ since })}
                options={[
                  { value: '', label: '(escolha)' },
                  { value: 'createTime', label: 'createTime (criação da entidade)' },
                  ...model.attributes.map((a) => ({ value: a.name, label: `${a.name} (atributo)` })),
                  ...model.variables.map((v) => ({ value: v.name, label: `${v.name} (variável)` })),
                ]}
              />
            </Field>
          )}
          {block.kind === 'expression' && (
            <Field label="Expressão">
              <ExprInput value={block.expression ?? ''} onChange={(expression) => set({ expression })} />
            </Field>
          )}
          <p className="panel-desc">
            {{
              interval: 'Regista TNOW − instante de referência em cada passagem. Para marcar um início, use antes um bloco Atribuir com, por exemplo, inicio = TNOW.',
              timeBetween: 'Regista o tempo desde a passagem anterior de uma entidade por este bloco.',
              expression: 'Regista o valor da expressão em cada passagem.',
              count: 'Conta as entidades que passam (total e por unidade de tempo).',
            }[block.kind]}{' '}
            O relatório mostra média, desvio padrão, mínimo, máximo e número de observações.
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
      <legend>Atribuições</legend>
      {rows.length === 0 && <p className="panel-desc">Sem atribuições. Declare variáveis ou atributos no painel do modelo.</p>}
      {rows.map((r, i) => (
        <div className="assign-card" key={i}>
          <div className="assign-row">
            <Select
              value={r.target}
              onChange={(target) => upd(i, { target, name: namesFor(target)[0] ?? '' })}
              options={[{ value: 'attribute', label: 'Atributo' }, { value: 'variable', label: 'Variável' }]}
            />
            <div className="grow">
              <Select value={r.name} onChange={(name) => upd(i, { name })} options={[{ value: '', label: '(escolha)' }, ...namesFor(r.target).map((n) => ({ value: n, label: n }))]} />
            </div>
            <button className="icon-btn" title="Remover" onClick={() => onChange(rows.filter((_, j) => j !== i))}>✕</button>
          </div>
          <div className="assign-value">
            <span className="assign-value-label">{r.name ? `Novo valor de ${r.name}` : 'Novo valor'}</span>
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
        + atribuição
      </button>
    </fieldset>
  );
}

/** Condição por omissão dos tipos Fila e Ativo do Decidir. */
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
    const first = block.branches[0] ?? { port: 'p1', label: 'Sim' };
    for (const b of block.branches.slice(1)) onRemovePort(b.port);
    onChange({ mode, file: f?.name ?? '', branches: [{ port: first.port, label: 'Sim', condition: defaultFileCondition(mode, f) }] });
  };
  return (
    <>
      <Field label="Tipo de decisão">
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
            { value: 'chance', label: 'Probabilidade' },
            { value: 'condition', label: 'Condição (estado, atributos, variáveis)' },
            ...(files
              ? [
                  { value: 'queue' as const, label: 'Fila (tem entidades?)' },
                  { value: 'active' as const, label: 'Ativo (tem lugar livre?)' },
                ]
              : []),
          ]}
        />
      </Field>
      {fileMode && (
        <>
          <Field label={block.mode === 'queue' ? 'Fila' : 'Ficheiro de ativos'} hint={choices.length === 0 ? `Ainda não há ${block.mode === 'queue' ? 'filas' : 'ficheiros de ativos'}: crie-os no painel do modelo.` : undefined}>
            <Select value={block.file ?? ''} onChange={(file) => toFileMode(block.mode as 'queue' | 'active', file)} options={[{ value: '', label: '(escolha)' }, ...choices.map((f) => ({ value: f.name, label: f.name }))]} />
          </Field>
          <Field label="Condição do Sim" hint={block.mode === 'queue' ? 'Por omissão: a fila não está vazia. Pode editar.' : 'Por omissão: o ativo tem lugar livre (entidades no ficheiro abaixo da capacidade). Pode editar.'}>
            <ExprInput value={block.branches[0]?.condition ?? ''} onChange={(condition) => upd(0, { condition })} />
          </Field>
          <p className="panel-desc">Saídas: <b>Sim</b> se a condição for verdadeira, <b>Não</b> caso contrário.</p>
        </>
      )}
      {!fileMode && <fieldset>
        <legend>Ramos</legend>
        {block.branches.map((b, i) => (
          <div className="branch" key={b.port}>
            <div className="assign-row">
              <TextInput value={b.label} onChange={(label) => upd(i, { label })} />
              {block.mode === 'chance' && (
                <NumberInput value={b.probability} onChange={(probability) => upd(i, { probability })} />
              )}
              <button
                className="icon-btn"
                title="Remover ramo"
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
          Senão{block.mode === 'chance' ? ` (probabilidade ${Math.max(0, 1 - totalProb).toFixed(3)})` : ' (nenhuma condição verdadeira)'}
        </div>
        <button
          className="small-btn"
          onClick={() =>
            onChange({
              branches: [
                ...block.branches,
                { port: uniqueId('p', [...block.branches.map((x) => x.port), block.elsePort]), label: `Ramo ${block.branches.length + 1}`, ...(block.mode === 'chance' ? { probability: 0 } : { condition: '' }) },
              ],
            })
          }
        >
          + ramo
        </button>
      </fieldset>}
      {block.mode === 'condition' && (
        <p className="panel-desc">
          Funções de estado (use o botão ƒx): <code>NEF(fila)</code> número de entidades na fila,{' '}
          <code>NRO(recurso)</code> recursos ocupados, <code>NRL(recurso)</code> recursos livres, <code>CR(recurso)</code> capacidade. Também: atributos, variáveis, <code>TNOW</code>,{' '}
          <code>and</code>, <code>or</code>, <code>not</code>.
        </p>
      )}
    </>
  );
}
