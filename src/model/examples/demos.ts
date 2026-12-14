import type { Distribution, Model } from '../types';
import { emptyModel } from '../factory';
import { queueNameFor } from '../queues';
import { DIAMOND_OFFSET, SQUARE_OFFSET } from '../events';

/**
 * Modelos de exemplo para demonstrações (abrem-se a partir da Ajuda e ficam
 * como modelos novos na lista de Modelos, sem alterar o modelo atual).
 */
export interface DemoModel {
  key: string;
  /** Modo de simulação do exemplo (por omissão, Fluxo do Processo). */
  mode?: 'process' | 'events';
  title: string;
  summary: string;
  build: () => Model;
}

const settings = (runLength: number, warmUp: number, replications = 10) =>
  ({ runLength, warmUp, replications, seed: 12345, confidenceLevel: 0.95, timeUnit: 'min' });

/** M/M/2: chegadas EXPO(1), 2 caixas, serviço EXPO(1,6). Dá para comparar com a teoria. */
function bank(): Model {
  return {
    ...emptyModel(),
    name: 'Exemplo: Banco com 2 caixas',
    description:
      'Fila M/M/2. Chegadas com intervalo EXPO(1) min, 2 caixas com serviço EXPO(1,6) min (utilização 80%). ' +
      'Valores teóricos: tempo médio na fila ≈ 2,84 min, número médio na fila ≈ 2,84, tempo no sistema ≈ 4,44 min. ' +
      'Experimente o separador Gráficos para escolher o warm-up com o método de Welch.',
    settings: settings(10000, 500, 10),
    resources: [{ id: 'Caixas', name: 'Caixas', capacity: 2 }],
    blocks: [
      { id: 'chegada', type: 'create', name: 'Chegada de clientes', position: { x: 0, y: 0 }, entityType: 'Cliente', interarrival: { type: 'exponential', mean: 1 }, firstArrival: 0 },
      { id: 'atender', type: 'process', name: 'Atendimento', position: { x: 260, y: 0 }, action: 'seizeDelayRelease', resourceId: 'Caixas', quantity: 1, duration: { type: 'exponential', mean: 1.6 }, queueName: queueNameFor('Atendimento'), queueDiscipline: 'FIFO' },
      { id: 'tempo', type: 'record', name: 'Tempo no banco', position: { x: 520, y: 0 }, statistic: 'Tempo no banco', kind: 'interval', since: 'createTime' },
      { id: 'saida', type: 'dispose', name: 'Saída', position: { x: 780, y: 0 } },
    ],
    connections: [
      { id: 'c1', from: 'chegada', fromPort: 'out', to: 'atender' },
      { id: 'c2', from: 'atender', fromPort: 'out', to: 'tempo' },
      { id: 'c3', from: 'tempo', fromPort: 'out', to: 'saida' },
    ],
  };
}

/** Prioridades: 30% urgentes passam à frente na fila dos mecânicos. */
function workshop(): Model {
  return {
    ...emptyModel(),
    name: 'Exemplo: Oficina com urgências',
    description:
      'Carros chegam com intervalo EXPO(20) min; 30% são urgentes. O bloco Atribuir dá prioridade 1 aos urgentes e 2 aos normais, ' +
      'e a fila da reparação ordena pelo menor valor do atributo prioridade. Compare o tempo na oficina dos dois tipos.',
    settings: settings(4800, 480, 10),
    resources: [{ id: 'Mecanicos', name: 'Mecânicos', capacity: 2 }],
    attributes: [{ name: 'prioridade', initial: 2 }],
    blocks: [
      { id: 'chegada', type: 'create', name: 'Chegada de carros', position: { x: 0, y: 80 }, entityType: 'Carro', interarrival: { type: 'exponential', mean: 20 }, firstArrival: 0 },
      { id: 'triagem', type: 'decide', name: 'Triagem', position: { x: 240, y: 63 }, mode: 'chance', branches: [{ port: 'p1', label: 'Urgente', probability: 0.3 }], elsePort: 'senao' },
      { id: 'urg', type: 'assign', name: 'Marcar urgente', position: { x: 480, y: 0 }, assignments: [{ target: 'attribute', name: 'prioridade', expression: '1' }] },
      { id: 'norm', type: 'assign', name: 'Marcar normal', position: { x: 480, y: 160 }, assignments: [{ target: 'attribute', name: 'prioridade', expression: '2' }] },
      { id: 'reparar', type: 'process', name: 'Reparação', position: { x: 720, y: 80 }, action: 'seizeDelayRelease', resourceId: 'Mecanicos', quantity: 1, duration: { type: 'triangular', min: 15, mode: 30, max: 60 }, queueName: queueNameFor('Reparação'), queueDiscipline: 'lowestAttribute', priorityAttribute: 'prioridade' },
      { id: 'qual', type: 'decide', name: 'Tipo de carro', position: { x: 960, y: 63 }, mode: 'condition', branches: [{ port: 'p1', label: 'Urgente', condition: 'prioridade == 1' }], elsePort: 'senao' },
      { id: 'tu', type: 'record', name: 'Tempo urgentes', position: { x: 1200, y: 0 }, statistic: 'Tempo na oficina (urgentes)', kind: 'interval', since: 'createTime' },
      { id: 'tn', type: 'record', name: 'Tempo normais', position: { x: 1200, y: 160 }, statistic: 'Tempo na oficina (normais)', kind: 'interval', since: 'createTime' },
      { id: 'saida', type: 'dispose', name: 'Saída', position: { x: 1440, y: 80 } },
    ],
    connections: [
      { id: 'c1', from: 'chegada', fromPort: 'out', to: 'triagem' },
      { id: 'c2', from: 'triagem', fromPort: 'p1', to: 'urg' },
      { id: 'c3', from: 'triagem', fromPort: 'senao', to: 'norm' },
      { id: 'c4', from: 'urg', fromPort: 'out', to: 'reparar' },
      { id: 'c5', from: 'norm', fromPort: 'out', to: 'reparar' },
      { id: 'c6', from: 'reparar', fromPort: 'out', to: 'qual' },
      { id: 'c7', from: 'qual', fromPort: 'p1', to: 'tu' },
      { id: 'c8', from: 'qual', fromPort: 'senao', to: 'tn' },
      { id: 'c9', from: 'tu', fromPort: 'out', to: 'saida' },
      { id: 'c10', from: 'tn', fromPort: 'out', to: 'saida' },
    ],
  };
}

/** Desistências: quem encontra 5 ou mais em espera desliga. Usa NEF numa condição. */
function callCenter(): Model {
  const q = queueNameFor('Atender chamada');
  return {
    ...emptyModel(),
    name: 'Exemplo: Call center com desistências',
    description:
      `Chamadas com intervalo EXPO(0,8) min e 3 operadores com atendimento TRIA(1, 2, 3) min. ` +
      `Quem encontra 5 ou mais chamadas em espera (NEF(${q}) >= 5) desliga logo. ` +
      'O relatório mostra quantas chamadas desistiram e o tempo de espera de quem foi atendido.',
    settings: settings(1440, 60, 10),
    resources: [{ id: 'Operadores', name: 'Operadores', capacity: 3 }],
    blocks: [
      { id: 'chegada', type: 'create', name: 'Chamadas', position: { x: 0, y: 80 }, entityType: 'Chamada', interarrival: { type: 'exponential', mean: 0.8 }, firstArrival: 0 },
      { id: 'cheia', type: 'decide', name: 'Fila cheia?', position: { x: 240, y: 63 }, mode: 'condition', branches: [{ port: 'p1', label: 'Desiste', condition: `NEF(${q}) >= 5` }], elsePort: 'senao' },
      { id: 'desist', type: 'record', name: 'Desistências', position: { x: 480, y: 0 }, statistic: 'Desistências', kind: 'count' },
      { id: 'fora', type: 'dispose', name: 'Desligou', position: { x: 720, y: 0 } },
      { id: 'atender', type: 'process', name: 'Atender chamada', position: { x: 480, y: 200 }, action: 'seizeDelayRelease', resourceId: 'Operadores', quantity: 1, duration: { type: 'triangular', min: 1, mode: 2, max: 3 }, queueName: q, queueDiscipline: 'FIFO' },
      { id: 'tempo', type: 'record', name: 'Tempo da chamada', position: { x: 720, y: 200 }, statistic: 'Tempo total da chamada', kind: 'interval', since: 'createTime' },
      { id: 'fim', type: 'dispose', name: 'Atendida', position: { x: 960, y: 200 } },
    ],
    connections: [
      { id: 'c1', from: 'chegada', fromPort: 'out', to: 'cheia' },
      { id: 'c2', from: 'cheia', fromPort: 'p1', to: 'desist' },
      { id: 'c3', from: 'cheia', fromPort: 'senao', to: 'atender' },
      { id: 'c4', from: 'desist', fromPort: 'out', to: 'fora' },
      { id: 'c5', from: 'atender', fromPort: 'out', to: 'tempo' },
      { id: 'c6', from: 'tempo', fromPort: 'out', to: 'fim' },
    ],
  };
}

// ---------------------------------------------------------------------------
// Planeamento de Acontecimentos
// ---------------------------------------------------------------------------

type B = Model['blocks'][number];
type C = Model['connections'][number];

/** Pequeno construtor de rotinas: blocos em linha (com quebra) e ligações. */
function routineBuilder(blocks: B[], connections: C[]) {
  let n = 0;
  const link = (from: string, to: string, fromPort = 'out') => connections.push({ id: `c${++n}`, from, fromPort, to });
  const at = (i: number) => ({ x: (i % 4) * 230 + (i >= 4 ? 230 : 0), y: i >= 4 ? 300 * Math.floor(i / 4) : 0 });
  /** Posição do fim do ramo "Não" de um Decidir: por baixo do losango `i`. */
  const below = (i: number) => ({ x: at(i).x + 105, y: at(i).y + 140 });
  /** Terminar acontecimento a seguir a `from` (saída `port`). */
  const end = (routine: string, id: string, name: string, position: { x: number; y: number }, from: string, port = 'out') => {
    blocks.push({ id, routine, type: 'evEnd', name, position: { x: position.x, y: position.y - SQUARE_OFFSET } });
    link(from, id, port);
  };
  const add = (b: B) => blocks.push(b.type === 'evStart' || b.type === 'evEvent' ? { ...b, position: { x: b.position.x, y: b.position.y - SQUARE_OFFSET } } : b.type === 'decide' ? { ...b, position: { x: b.position.x, y: b.position.y - DIAMOND_OFFSET } } : b);
  return { link, at, below, end, add };
}

type Stage = { stage: string; queue: string; active: string; cap: string; endEvent: string; service: Distribution };

/**
 * Passos para servir a entidade `who` num servidor com fila: entra na fila e,
 * se o ficheiro de ativos tiver lugar, sai da fila, ocupa o servidor e planeia
 * o fim do serviço. Se não houver lugar, a rotina termina (Terminar acontecimento).
 * Devolve o primeiro e o último bloco do ramo principal.
 */
function serveSteps(r: ReturnType<typeof routineBuilder>, routine: string, i0: number, p: Stage, who: 'current' | 'removed') {
  const id = (s: string) => `${routine}_${p.stage}_${s}`;
  r.add({ id: id('fila'), routine, type: 'evInsert', name: `${p.stage}: entrar na fila`, position: r.at(i0), file: p.queue, entity: who });
  r.add({ id: id('livre'), routine, type: 'decide', name: `${p.stage}: há lugar?`, position: r.at(i0 + 1), mode: 'active', file: p.active, branches: [{ port: 'p1', label: 'Sim', condition: `NEF(${p.active}) < ${p.cap}` }], elsePort: 'senao' });
  r.end(routine, id('espera'), `${p.stage}: terminar (fica à espera)`, r.below(i0 + 1), id('livre'), 'senao');
  r.add({ id: id('sair'), routine, type: 'evRemove', name: `${p.stage}: sair da fila`, position: r.at(i0 + 2), file: p.queue, which: 'first' });
  r.add({ id: id('ocupar'), routine, type: 'evInsert', name: `${p.stage}: ocupar`, position: r.at(i0 + 3), file: p.active, entity: 'removed' });
  r.add({ id: id('fim'), routine, type: 'evSchedule', name: `${p.stage}: planear fim`, position: r.at(i0 + 4), eventId: p.endEvent, delay: p.service, entity: 'removed' });
  r.link(id('fila'), id('livre'));
  r.link(id('livre'), id('sair'), 'p1');
  r.link(id('sair'), id('ocupar'));
  r.link(id('ocupar'), id('fim'));
  return { first: id('fila'), last: id('fim') };
}

/**
 * Retoma o servidor depois de um fim de serviço: se houver fila, o próximo
 * ocupa-o. Sem fila, segue para `onEmpty` ou termina a rotina.
 */
function resumeSteps(r: ReturnType<typeof routineBuilder>, routine: string, i0: number, p: Stage, onEmpty?: string) {
  const id = (s: string) => `${routine}_${p.stage}_${s}`;
  r.add({ id: id('hafila'), routine, type: 'decide', name: `${p.stage}: há fila?`, position: r.at(i0), mode: 'queue', file: p.queue, branches: [{ port: 'p1', label: 'Sim', condition: `NEF(${p.queue}) > 0` }], elsePort: 'senao' });
  if (onEmpty) r.link(id('hafila'), onEmpty, 'senao');
  else r.end(routine, id('livre'), `${p.stage}: terminar (fica livre)`, r.below(i0), id('hafila'), 'senao');
  r.add({ id: id('prox'), routine, type: 'evRemove', name: `${p.stage}: próximo da fila`, position: r.at(i0 + 1), file: p.queue, which: 'first' });
  r.add({ id: id('reocupar'), routine, type: 'evInsert', name: `${p.stage}: ocupar de novo`, position: r.at(i0 + 2), file: p.active, entity: 'removed' });
  r.add({ id: id('refim'), routine, type: 'evSchedule', name: `${p.stage}: planear novo fim`, position: r.at(i0 + 3), eventId: p.endEvent, delay: p.service, entity: 'removed' });
  r.link(id('hafila'), id('prox'), 'p1');
  r.link(id('prox'), id('reocupar'));
  r.link(id('reocupar'), id('refim'));
  return { first: id('hafila'), last: id('refim') };
}

/** Banco com 2 caixas (M/M/2), escrito com acontecimentos: Chegada e Fim de atendimento. */
function bankEvents(): Model {
  const blocks: B[] = [];
  const connections: C[] = [];
  const r = routineBuilder(blocks, connections);
  const stage: Stage = { stage: 'Caixa', queue: 'Fila_Caixas', active: 'Ativo_Caixas', cap: 'NumCaixas', endEvent: 'fim', service: { type: 'exponential', mean: 1.6 } };
  r.add({ id: 'inicio', type: 'evStart', name: 'Início', position: r.at(0) });
  r.add({ id: 'primeira', routine: 'inicio', type: 'evSchedule', name: 'Primeira chegada', position: r.at(1), eventId: 'chegada', delay: { type: 'constant', value: 0 }, entity: 'new', entityType: 'Cliente' });
  r.link('inicio', 'primeira');
  r.end('inicio', 'fim_inicio', 'Terminar Início', r.at(2), 'primeira');
  r.add({ id: 'chegada', type: 'evEvent', name: 'Chegada', position: r.at(0) });
  r.add({ id: 'proxima', routine: 'chegada', type: 'evSchedule', name: 'Próxima chegada', position: r.at(1), eventId: 'chegada', delay: { type: 'exponential', mean: 1 }, entity: 'new', entityType: 'Cliente' });
  r.link('chegada', 'proxima');
  const serve = serveSteps(r, 'chegada', 2, stage, 'current');
  r.link('proxima', serve.first);
  r.end('chegada', 'fim_chegada', 'Terminar chegada', r.at(7), serve.last);
  r.add({ id: 'fim', type: 'evEvent', name: 'Fim de atendimento', position: r.at(0) });
  r.add({ id: 'libertar', routine: 'fim', type: 'evRemove', name: 'Libertar a caixa', position: r.at(1), file: 'Ativo_Caixas', which: 'current' });
  r.add({ id: 'saida', routine: 'fim', type: 'evDispose', name: 'Cliente sai', position: r.at(2), entity: 'current' });
  r.link('fim', 'libertar');
  r.link('libertar', 'saida');
  const resume = resumeSteps(r, 'fim', 3, stage);
  r.link('saida', resume.first);
  r.end('fim', 'fim_atend', 'Terminar atendimento', r.at(7), resume.last);
  return {
    ...emptyModel(),
    mode: 'events',
    name: 'Exemplo: Banco com 2 caixas (acontecimentos)',
    description: 'O mesmo banco M/M/2 do exemplo do Fluxo do Processo, escrito com rotinas de acontecimentos. Teoria: Wq ≈ 2,84 min, utilização 80%.',
    settings: settings(10000, 500),
    variables: [{ name: 'NumCaixas', initial: 2 }],
    files: [{ name: 'Fila_Caixas', discipline: 'FIFO' }, { name: 'Ativo_Caixas', discipline: 'FIFO', capacity: 'NumCaixas' }],
    blocks,
    connections,
  };
}

/** Oficina com duas etapas em série: inspeção (1 inspetor) e reparação (2 mecânicos). */
function twoStageEvents(): Model {
  const blocks: B[] = [];
  const connections: C[] = [];
  const r = routineBuilder(blocks, connections);
  const insp: Stage = { stage: 'Inspeção', queue: 'Fila_Inspecao', active: 'Ativo_Inspecao', cap: 'NumInspetores', endEvent: 'fim_insp', service: { type: 'triangular', min: 4, mode: 6, max: 8 } };
  const rep: Stage = { stage: 'Reparação', queue: 'Fila_Reparacao', active: 'Ativo_Reparacao', cap: 'NumMecanicos', endEvent: 'fim_rep', service: { type: 'exponential', mean: 15 } };
  r.add({ id: 'inicio', type: 'evStart', name: 'Início', position: r.at(0) });
  r.add({ id: 'primeira', routine: 'inicio', type: 'evSchedule', name: 'Primeira chegada', position: r.at(1), eventId: 'chegada', delay: { type: 'constant', value: 0 }, entity: 'new', entityType: 'Carro' });
  r.link('inicio', 'primeira');
  r.end('inicio', 'fim_inicio', 'Terminar Início', r.at(2), 'primeira');

  r.add({ id: 'chegada', type: 'evEvent', name: 'Chegada', position: r.at(0) });
  r.add({ id: 'proxima', routine: 'chegada', type: 'evSchedule', name: 'Próxima chegada', position: r.at(1), eventId: 'chegada', delay: { type: 'exponential', mean: 10 }, entity: 'new', entityType: 'Carro' });
  r.link('chegada', 'proxima');
  const serveInsp = serveSteps(r, 'chegada', 2, insp, 'current');
  r.link('proxima', serveInsp.first);
  r.end('chegada', 'fim_chegada', 'Terminar chegada', r.at(7), serveInsp.last);

  // Fim da inspeção: liberta o inspetor, serve o próximo carro da inspeção (se
  // houver) e manda o carro inspecionado para a reparação.
  r.add({ id: 'fim_insp', type: 'evEvent', name: 'Fim de inspeção', position: r.at(0) });
  r.add({ id: 'lib_insp', routine: 'fim_insp', type: 'evRemove', name: 'Libertar o inspetor', position: r.at(1), file: 'Ativo_Inspecao', which: 'current' });
  r.link('fim_insp', 'lib_insp');
  const toRep = serveSteps(r, 'fim_insp', 6, rep, 'current');
  const res = resumeSteps(r, 'fim_insp', 2, insp, toRep.first);
  r.link('lib_insp', res.first);
  r.link(res.last, toRep.first);
  r.end('fim_insp', 'fim_fim_insp', 'Terminar inspeção', r.at(11), toRep.last);

  r.add({ id: 'fim_rep', type: 'evEvent', name: 'Fim de reparação', position: r.at(0) });
  r.add({ id: 'lib_rep', routine: 'fim_rep', type: 'evRemove', name: 'Libertar o mecânico', position: r.at(1), file: 'Ativo_Reparacao', which: 'current' });
  r.add({ id: 'tempo', routine: 'fim_rep', type: 'record', name: 'Tempo na oficina', position: r.at(2), statistic: 'Tempo na oficina', kind: 'interval', since: 'createTime' });
  r.add({ id: 'saida', routine: 'fim_rep', type: 'evDispose', name: 'Carro sai', position: r.at(3), entity: 'current' });
  r.link('fim_rep', 'lib_rep');
  r.link('lib_rep', 'tempo');
  r.link('tempo', 'saida');
  const resRep = resumeSteps(r, 'fim_rep', 4, rep);
  r.link('saida', resRep.first);
  r.end('fim_rep', 'fim_fim_rep', 'Terminar reparação', r.at(8), resRep.last);
  return {
    ...emptyModel(),
    mode: 'events',
    name: 'Exemplo: Oficina com inspeção e reparação (acontecimentos)',
    description: 'Duas etapas em série. No fim da inspeção a mesma rotina serve o próximo carro da inspeção e manda o carro inspecionado para a reparação.',
    settings: settings(10000, 500),
    variables: [{ name: 'NumInspetores', initial: 1 }, { name: 'NumMecanicos', initial: 2 }],
    files: [
      { name: 'Fila_Inspecao', discipline: 'FIFO' },
      { name: 'Ativo_Inspecao', discipline: 'FIFO', capacity: 'NumInspetores' },
      { name: 'Fila_Reparacao', discipline: 'FIFO' },
      { name: 'Ativo_Reparacao', discipline: 'FIFO', capacity: 'NumMecanicos' },
    ],
    blocks,
    connections,
  };
}

export const DEMO_MODELS: DemoModel[] = [
  { key: 'banco', title: 'Banco com 2 caixas', summary: 'Fila M/M/2 com valores teóricos para comparar. Bom para mostrar o warm-up e o método de Welch.', build: bank },
  { key: 'oficina', title: 'Oficina com urgências', summary: 'Decidir por probabilidade, Atribuir um atributo e fila por prioridade.', build: workshop },
  { key: 'callcenter', title: 'Call center com desistências', summary: 'Decidir por condição com NEF: quem encontra a fila cheia desliga.', build: callCenter },
  { key: 'banco-ev', mode: 'events', title: 'Banco com 2 caixas (acontecimentos)', summary: 'O banco M/M/2 escrito com rotinas: Chegada e Fim de atendimento, filas e ficheiro de ativos com a capacidade numa variável.', build: bankEvents },
  { key: 'oficina-ev', mode: 'events', title: 'Oficina com inspeção e reparação (acontecimentos)', summary: 'Duas etapas em série: o fim da inspeção serve o próximo carro e manda o atual para a reparação.', build: twoStageEvents },
];
