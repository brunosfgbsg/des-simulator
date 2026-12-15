import { useState } from 'react';
import { blockQueueNames } from '../model/validate';
import { EVENT_FUNCTIONS, STATE_FUNCTIONS } from '../model/expr';
import { modelMode } from '../model/types';
import { eventBlocks, eventKey } from '../model/events';
import { useModel } from './modelContext';
import type { Model } from '../model/types';
import { fnDisplayName } from '../model/expr';
import { tr } from '../i18n';

export interface Snippet {
  /** Texto inserido. */
  text: string;
  /** Posição do cursor depois de inserir (por omissão, no fim). */
  cursor?: number;
  label?: string;
  help: string;
}

const fn = (name: string, args: string, help: string): Snippet => ({ text: `${name}()`, cursor: name.length + 1, label: `${name}(${args})`, help });

const OPERATORS: Snippet[] = [
  ...['+', '-', '*', '/', '^', '%'].map((o) => ({ text: ` ${o} `, label: o, help: tr({ '+': 'soma', '-': 'subtração', '*': 'multiplicação', '/': 'divisão', '^': 'potência', '%': 'resto da divisão' }, { '+': 'addition', '-': 'subtraction', '*': 'multiplication', '/': 'division', '^': 'power', '%': 'remainder' } as Record<string, string>)[o]! })),
  { text: '()', cursor: 1, label: '( )', help: tr('parênteses', 'parentheses') },
  ...['==', '!=', '<', '<=', '>', '>='].map((o) => ({ text: ` ${o} `, label: o, help: tr({ '==': 'igual', '!=': 'diferente', '<': 'menor', '<=': 'menor ou igual', '>': 'maior', '>=': 'maior ou igual' }, { '==': 'equal', '!=': 'not equal', '<': 'less than', '<=': 'less than or equal', '>': 'greater than', '>=': 'greater than or equal' } as Record<string, string>)[o]! })),
  { text: ' and ', label: 'and', help: tr('e lógico: as duas condições verdadeiras', 'logical and: both conditions true') },
  { text: ' or ', label: 'or', help: tr('ou lógico: pelo menos uma verdadeira', 'logical or: at least one true') },
  { text: 'not ', label: 'not', help: tr('negação', 'negation') },
];

/** Teclado numérico, para não ter de abrir o teclado do iPad/iPhone. */
const DIGITS: Snippet[] = [...'1234567890'.split('').map((d) => ({ text: d, label: d, help: tr(`algarismo ${d}`, `digit ${d}`) })), { text: '.', label: '.', help: tr('ponto decimal', 'decimal point') }];

const FUNCTIONS: Snippet[] = [
  fn('if', tr('condição, valor se sim, valor se não', 'condition, value if true, value if false'), tr('escolhe um valor conforme a condição', 'chooses a value depending on the condition')),
  fn('min', 'a, b, …', tr('menor dos valores', 'smallest of the values')),
  fn('max', 'a, b, …', tr('maior dos valores', 'largest of the values')),
  fn('abs', 'x', tr('valor absoluto', 'absolute value')),
  fn('round', 'x', tr('arredonda ao inteiro mais próximo', 'rounds to the nearest integer')),
  fn('floor', 'x', tr('arredonda para baixo', 'rounds down')),
  fn('ceil', 'x', tr('arredonda para cima', 'rounds up')),
  fn('sqrt', 'x', tr('raiz quadrada', 'square root')),
  fn('exp', 'x', tr('exponencial', 'exponential')),
  fn('ln', 'x', tr('logaritmo natural', 'natural logarithm')),
  fn('log10', 'x', tr('logaritmo de base 10', 'base-10 logarithm')),
];

const RANDOM: Snippet[] = [
  fn('UNIF', tr('mín, máx', 'min, max'), tr('número aleatório uniforme', 'uniform random number')),
  fn('EXPO', tr('média', 'mean'), tr('número aleatório exponencial', 'exponential random number')),
  fn('NORM', tr('média, desvio', 'mean, sd'), tr('número aleatório normal', 'normal random number')),
  fn('TRIA', tr('mín, moda, máx', 'min, mode, max'), tr('número aleatório triangular', 'triangular random number')),
];

/** Códigos de sinal usados no modelo: enviados por blocos Sinal ou esperados por Reter/Juntar. */
function signalCodes(model: Model): Snippet[] {
  const uses = new Map<string, string[]>();
  const add = (code: string | undefined, where: string) => {
    const c = code?.trim();
    if (!c) return;
    uses.set(c, [...(uses.get(c) ?? []), where]);
  };
  for (const b of model.blocks) {
    if (b.type === 'signal') add(b.signal, tr(`enviado por ${b.name}`, `sent by ${b.name}`));
    if (b.type === 'hold' && b.mode === 'signal') add(b.signal, tr(`esperado por ${b.name}`, `awaited by ${b.name}`));
    if (b.type === 'batch' && b.early) add(b.earlySignal, tr(`esperado por ${b.name}`, `awaited by ${b.name}`));
  }
  return [...uses].map(([code, w]) => ({ text: code, label: code, help: tr(`sinal ${code}: ${w.join('; ')}`, `signal ${code}: ${w.join('; ')}`) }));
}

type Tab = 'estado' | 'entidade' | 'variaveis' | 'sinais' | 'funcoes';
type StateFn = { name: string; arg: 'queue' | 'resource' | 'event'; title: string; help: string };

/**
 * Ajudante de expressões: lista tudo o que pode ser usado numa expressão
 * (atributos, variáveis, filas, recursos, operadores e funções) e insere o
 * elemento escolhido na posição do cursor.
 */
export function ExprHelper({ onInsert }: { onInsert: (s: Snippet) => void }) {
  const model = useModel();
  const [tab, setTab] = useState<Tab>('estado');
  // NEF fica escolhida à partida, para as filas aparecerem logo.
  const [stateFn, setStateFn] = useState<StateFn | null>(STATE_FUNCTIONS[0]);
  const [hint, setHint] = useState<string>(tr('Toque num elemento para o inserir na expressão.', 'Tap an item to insert it in the expression.'));

  const evMode = modelMode(model) === 'events';
  const queues = evMode ? (model.files ?? []).map((f) => f.name) : model.blocks.flatMap(blockQueueNames);
  const stateFns: StateFn[] = evMode ? [...STATE_FUNCTIONS.filter((f) => f.arg === 'queue'), ...EVENT_FUNCTIONS] : [...STATE_FUNCTIONS];
  const kinds = evMode ? (['queue', 'event'] as const) : (['queue', 'resource'] as const);
  const kindTitle = { queue: evMode ? tr('Ficheiros (filas e recursos)', 'Files (queues and resources)') : tr('Filas de espera', 'Queues'), resource: tr('Recursos', 'Resources'), event: tr('Acontecimentos', 'Events') };
  const argWord = { queue: evMode ? tr('ficheiro', 'file') : tr('fila', 'queue'), resource: tr('recurso', 'resource'), event: tr('acontecimento', 'event') };
  const groups: Record<Tab, { title: string; items: Snippet[]; empty: string }> = {
    estado: { title: tr('Estado do sistema', 'System state'), items: [], empty: '' },
    entidade: {
      title: tr('Atributos', 'Attributes'),
      items: [
        ...model.attributes.map((a) => ({ text: a.name, help: tr(`atributo da entidade (inicial ${a.initial})`, `entity attribute (initial ${a.initial})`) })),
        { text: 'createTime', help: tr('instante em que a entidade foi criada', 'time the entity was created') },
        { text: 'entityType', help: tr('tipo da entidade', 'entity type') },
      ],
      empty: '',
    },
    variaveis: {
      title: tr('Variáveis', 'Variables'),
      items: [
        ...model.variables.map((v) => ({ text: v.name, help: tr(`variável global (inicial ${v.initial})`, `global variable (initial ${v.initial})`) })),
        { text: 'TNOW', help: tr('tempo atual da simulação', 'current simulation time') },
      ],
      empty: '',
    },
    sinais: {
      title: tr('Sinais', 'Signals'),
      items: signalCodes(model),
      empty: tr('Ainda não há sinais no modelo. Os sinais são enviados por blocos Sinal e esperados por blocos Reter (modo sinal) ou Juntar.', 'There are no signals in the model yet. Signals are sent by Signal blocks and awaited by Hold (signal mode) or Batch blocks.'),
    },
    funcoes: {
      title: tr('Funções', 'Functions'),
      items: [...stateFns.map((f) => fn(fnDisplayName(f.name), argWord[f.arg], `${f.title}: ${f.help}`)), ...FUNCTIONS, ...RANDOM],
      empty: '',
    },
  };
  const g = groups[tab];

  return (
    <div className="expr-helper" onMouseDown={(e) => e.preventDefault() /* mantém o foco no campo */}>
      <div className="expr-digits">
        {DIGITS.map((s) => (
          <button key={s.label} className="expr-op expr-digit" title={s.help} onClick={() => { onInsert(s); setHint(`${s.label}: ${s.help}`); }}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="expr-ops">
        {OPERATORS.map((s) => (
          <button key={s.label} className="expr-op" title={s.help} onClick={() => { onInsert(s); setHint(`${s.label}: ${s.help}`); }}>
            {s.label}
          </button>
        ))}
      </div>
      <div className="expr-tabs">
        {(Object.keys(groups) as Tab[]).map((t) => (
          <button key={t} className={t === tab ? 'active' : ''} onClick={() => setTab(t)}>{groups[t].title}</button>
        ))}
      </div>
      {tab === 'estado' && (
        <div className="expr-state">
          <div className="expr-step">{tr('1. Escolha a função', '1. Choose the function')}</div>
          {kinds.map((kind) => (
            <div key={kind}>
              <div className="expr-group">{kindTitle[kind]}</div>
              <div className="expr-fns">
                {stateFns.filter((f) => f.arg === kind).map((f) => (
                  <button
                    key={f.name}
                    className={`expr-fn ${stateFn?.name === f.name ? 'active' : ''}`}
                    onClick={() => { setStateFn(f); setHint(`${fnDisplayName(f.name)}: ${f.title}, ${f.help}.`); }}
                  >
                    <span className="sigla">{fnDisplayName(f.name)}</span>
                    <span className="fn-title">{f.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {stateFn && <p className="expr-fn-help">{fnDisplayName(stateFn.name)}: {stateFn.help}{['TMF', 'TXF', 'NMF', 'NXF', 'NTF', 'NMO', 'NXO', 'TUR'].includes(stateFn.name) ? tr('. Valor acumulado desde o início (ou desde o fim do warm-up) até ao instante atual.', '. Cumulative value from the start (or from the end of the warm-up) to the current time.') : '.'}</p>}
          {stateFn && (
            <>
              <div className="expr-step">{tr('2. Escolha ', '2. Choose the ')}{stateFn.arg === 'queue' ? (evMode ? tr('o ficheiro', 'file') : tr('a fila', 'queue')) : stateFn.arg === 'event' ? tr('o acontecimento', 'event') : tr('o recurso', 'resource')}</div>
              <div className="expr-items">
                {(stateFn.arg === 'queue'
                  ? queues.map((q) => ({ id: q, label: q }))
                  : stateFn.arg === 'event'
                    ? eventBlocks(model).map((e) => ({ id: eventKey(e.name), label: e.name }))
                    : model.resources.map((r) => ({ id: r.id, label: `${r.name} (${r.id})` }))).map((p) => (
                  <button
                    key={p.id}
                    className="expr-chip"
                    onClick={() => { onInsert({ text: `${fnDisplayName(stateFn.name)}(${p.id})`, help: '' }); setHint(`${fnDisplayName(stateFn.name)}(${p.id}): ${stateFn.title.toLowerCase()} ${p.label}.`); }}
                  >
                    {p.label}
                  </button>
                ))}
                {stateFn.arg === 'queue' && queues.length === 0 && <span className="panel-desc">{evMode ? tr('Ainda não há ficheiros. Crie-os no painel do modelo.', 'There are no files yet. Create them in the model panel.') : tr('Ainda não há filas. Aparecem quando um bloco ocupa um recurso.', 'There are no queues yet. They appear when a block seizes a resource.')}</span>}
                {stateFn.arg === 'resource' && model.resources.length === 0 && <span className="panel-desc">{tr('Ainda não há recursos. Crie-os no painel do modelo.', 'There are no resources yet. Create them in the model panel.')}</span>}
              </div>
            </>
          )}
        </div>
      )}
      <div className="expr-items">
        {tab !== 'estado' && g.items.length === 0 && <span className="panel-desc">{g.empty}</span>}
        {g.items.map((s) => (
          <button
            key={s.label ?? s.text}
            className="expr-chip"
            title={s.help}
            onClick={() => { onInsert(s); setHint(`${s.label ?? s.text.trim()}: ${s.help}`); }}
          >
            {s.label ?? s.text.trim()}
          </button>
        ))}
      </div>
      <div className="expr-hint">{hint}</div>
    </div>
  );
}

export { FUNCTIONS as MATH_SNIPPETS, RANDOM as RANDOM_SNIPPETS };
