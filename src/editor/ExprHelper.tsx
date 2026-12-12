import { useState } from 'react';
import { blockQueueName } from '../model/validate';
import { useModel } from './modelContext';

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

type Tab = 'entidade' | 'variaveis' | 'filas' | 'recursos' | 'funcoes';

/**
 * Ajudante de expressões: lista tudo o que pode ser usado numa expressão
 * (atributos, variáveis, filas, recursos, operadores e funções) e insere o
 * elemento escolhido na posição do cursor.
 */
export function ExprHelper({ onInsert }: { onInsert: (s: Snippet) => void }) {
  const model = useModel();
  const [tab, setTab] = useState<Tab>('entidade');
  const [hint, setHint] = useState<string>('Toque num elemento para o inserir na expressão.');

  const queues = model.blocks.map(blockQueueName).filter((q): q is string => !!q);
  const groups: Record<Tab, { title: string; items: Snippet[]; empty: string }> = {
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
    filas: {
      title: 'Filas',
      items: queues.map((q) => ({ text: `NQ(${q})`, help: `número de entidades à espera na fila ${q}` })),
      empty: 'Ainda não há filas. Elas aparecem quando um bloco ocupa um recurso.',
    },
    recursos: {
      title: 'Recursos',
      items: model.resources.flatMap((r) => [
        { text: `NR(${r.id})`, help: `unidades ocupadas de ${r.name}` },
        { text: `livres(${r.id})`, help: `unidades livres de ${r.name}` },
        { text: `MR(${r.id})`, help: `capacidade de ${r.name} (${r.capacity})` },
      ]),
      empty: 'Ainda não há recursos. Crie-os no painel do modelo.',
    },
    funcoes: { title: 'Funções', items: [...FUNCTIONS, ...RANDOM], empty: '' },
  };
  const g = groups[tab];

  return (
    <div className="expr-helper" onMouseDown={(e) => e.preventDefault() /* mantém o foco no campo */}>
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
      <div className="expr-items">
        {g.items.length === 0 && <span className="panel-desc">{g.empty}</span>}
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
