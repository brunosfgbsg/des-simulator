import { useState } from 'react';
import { blockQueueNames } from '../model/validate';
import { EVENT_FUNCTIONS, STATE_FUNCTIONS } from '../model/expr';
import { modelMode } from '../model/types';
import { eventBlocks, eventKey } from '../model/events';
import { useModel } from './modelContext';
import type { Model } from '../model/types';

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
  ...['+', '-', '*', '/', '^', '%'].map((o) => ({ text: ` ${o} `, label: o, help: { '+': 'soma', '-': 'subtração', '*': 'multiplicação', '/': 'divisão', '^': 'potência', '%': 'resto da divisão' }[o]! })),
  { text: '()', cursor: 1, label: '( )', help: 'parênteses' },
  ...['==', '!=', '<', '<=', '>', '>='].map((o) => ({ text: ` ${o} `, label: o, help: { '==': 'igual', '!=': 'diferente', '<': 'menor', '<=': 'menor ou igual', '>': 'maior', '>=': 'maior ou igual' }[o]! })),
  { text: ' and ', label: 'and', help: 'e lógico: as duas condições verdadeiras' },
  { text: ' or ', label: 'or', help: 'ou lógico: pelo menos uma verdadeira' },
  { text: 'not ', label: 'not', help: 'negação' },
];

/** Teclado numérico, para não ter de abrir o teclado do iPad/iPhone. */
const DIGITS: Snippet[] = [...'1234567890'.split('').map((d) => ({ text: d, label: d, help: `algarismo ${d}` })), { text: '.', label: '.', help: 'ponto decimal' }];

const FUNCTIONS: Snippet[] = [
  fn('if', 'condição, valor se sim, valor se não', 'escolhe um valor conforme a condição'),
  fn('min', 'a, b, …', 'menor dos valores'),
  fn('max', 'a, b, …', 'maior dos valores'),
  fn('abs', 'x', 'valor absoluto'),
  fn('round', 'x', 'arredonda ao inteiro mais próximo'),
  fn('floor', 'x', 'arredonda para baixo'),
  fn('ceil', 'x', 'arredonda para cima'),
  fn('sqrt', 'x', 'raiz quadrada'),
  fn('exp', 'x', 'exponencial'),
  fn('ln', 'x', 'logaritmo natural'),
  fn('log10', 'x', 'logaritmo de base 10'),
];

const RANDOM: Snippet[] = [
  fn('UNIF', 'mín, máx', 'número aleatório uniforme'),
  fn('EXPO', 'média', 'número aleatório exponencial'),
  fn('NORM', 'média, desvio', 'número aleatório normal'),
  fn('TRIA', 'mín, moda, máx', 'número aleatório triangular'),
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
    if (b.type === 'signal') add(b.signal, `enviado por ${b.name}`);
    if (b.type === 'hold' && b.mode === 'signal') add(b.signal, `esperado por ${b.name}`);
    if (b.type === 'batch' && b.early) add(b.earlySignal, `esperado por ${b.name}`);
  }
  return [...uses].map(([code, w]) => ({ text: code, label: code, help: `sinal ${code}: ${w.join('; ')}` }));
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
  const [hint, setHint] = useState<string>('Toque num elemento para o inserir na expressão.');

  const evMode = modelMode(model) === 'events';
  const queues = evMode ? (model.files ?? []).map((f) => f.name) : model.blocks.flatMap(blockQueueNames);
  const stateFns: StateFn[] = evMode ? [...STATE_FUNCTIONS.filter((f) => f.arg === 'queue'), ...EVENT_FUNCTIONS] : [...STATE_FUNCTIONS];
  const kinds = evMode ? (['queue', 'event'] as const) : (['queue', 'resource'] as const);
  const kindTitle = { queue: evMode ? 'Ficheiros (filas e ativos)' : 'Filas de espera', resource: 'Recursos', event: 'Acontecimentos' };
  const argWord = { queue: evMode ? 'ficheiro' : 'fila', resource: 'recurso', event: 'acontecimento' };
  const groups: Record<Tab, { title: string; items: Snippet[]; empty: string }> = {
    estado: { title: 'Estado do sistema', items: [], empty: '' },
    entidade: {
      title: 'Atributos',
      items: [
        ...model.attributes.map((a) => ({ text: a.name, help: `atributo da entidade (inicial ${a.initial})` })),
        { text: 'createTime', help: 'instante em que a entidade foi criada' },
        { text: 'entityType', help: 'tipo da entidade' },
      ],
      empty: '',
    },
    variaveis: {
      title: 'Variáveis',
      items: [
        ...model.variables.map((v) => ({ text: v.name, help: `variável global (inicial ${v.initial})` })),
        { text: 'TNOW', help: 'tempo atual da simulação' },
      ],
      empty: '',
    },
    sinais: {
      title: 'Sinais',
      items: signalCodes(model),
      empty: 'Ainda não há sinais no modelo. Os sinais são enviados por blocos Sinal e esperados por blocos Reter (modo sinal) ou Juntar.',
    },
    funcoes: {
      title: 'Funções',
      items: [...stateFns.map((f) => fn(f.name, argWord[f.arg], `${f.title}: ${f.help}`)), ...FUNCTIONS, ...RANDOM],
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
          <div className="expr-step">1. Escolha a função</div>
          {kinds.map((kind) => (
            <div key={kind}>
              <div className="expr-group">{kindTitle[kind]}</div>
              <div className="expr-fns">
                {stateFns.filter((f) => f.arg === kind).map((f) => (
                  <button
                    key={f.name}
                    className={`expr-fn ${stateFn?.name === f.name ? 'active' : ''}`}
                    onClick={() => { setStateFn(f); setHint(`${f.name}: ${f.title}, ${f.help}.`); }}
                  >
                    <span className="sigla">{f.name}</span>
                    <span className="fn-title">{f.title}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {stateFn && <p className="expr-fn-help">{stateFn.name}: {stateFn.help}{['TMF', 'TXF', 'NMF', 'NXF', 'NTF', 'NMO', 'NXO', 'TUR'].includes(stateFn.name) ? '. Valor acumulado desde o início (ou desde o fim do warm-up) até ao instante atual.' : '.'}</p>}
          {stateFn && (
            <>
              <div className="expr-step">2. Escolha {stateFn.arg === 'queue' ? (evMode ? 'o ficheiro' : 'a fila') : stateFn.arg === 'event' ? 'o acontecimento' : 'o recurso'}</div>
              <div className="expr-items">
                {(stateFn.arg === 'queue'
                  ? queues.map((q) => ({ id: q, label: q }))
                  : stateFn.arg === 'event'
                    ? eventBlocks(model).map((e) => ({ id: eventKey(e.name), label: e.name }))
                    : model.resources.map((r) => ({ id: r.id, label: `${r.name} (${r.id})` }))).map((p) => (
                  <button
                    key={p.id}
                    className="expr-chip"
                    onClick={() => { onInsert({ text: `${stateFn.name}(${p.id})`, help: '' }); setHint(`${stateFn.name}(${p.id}): ${stateFn.title.toLowerCase()} ${p.label}.`); }}
                  >
                    {p.label}
                  </button>
                ))}
                {stateFn.arg === 'queue' && queues.length === 0 && <span className="panel-desc">{evMode ? 'Ainda não há ficheiros. Crie-os no painel do modelo.' : 'Ainda não há filas. Aparecem quando um bloco ocupa um recurso.'}</span>}
                {stateFn.arg === 'resource' && model.resources.length === 0 && <span className="panel-desc">Ainda não há recursos. Crie-os no painel do modelo.</span>}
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
