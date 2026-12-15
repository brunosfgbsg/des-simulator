import type { Distribution, Model } from '../types';
import { emptyModel } from '../factory';
import { queueNameFor } from '../queues';
import { DIAMOND_OFFSET, SQUARE_OFFSET } from '../events';
import { resourceIdFor } from '../resources';
import { tr } from '../../i18n';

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
    name: tr('Exemplo: Banco com 2 caixas', 'Example: Bank with 2 tellers'),
    description:
      tr('Fila M/M/2. Chegadas com intervalo EXPO(1) min, 2 caixas com serviço EXPO(1,6) min (utilização 80%). ', 'M/M/2 queue. Arrivals with EXPO(1) min interval, 2 tellers with EXPO(1.6) min service (utilisation 80%). ') +
      tr('Valores teóricos: tempo médio na fila ≈ 2,84 min, número médio na fila ≈ 2,84, tempo no sistema ≈ 4,44 min. ', 'Theoretical values: average waiting time ≈ 2.84 min, average number in queue ≈ 2.84, time in system ≈ 4.44 min. ') +
      tr('Experimente o separador Gráficos para escolher o warm-up com o método de Welch.', 'Try the Charts tab to choose the warm-up with Welch\'s method.'),
    settings: settings(10000, 500, 10),
    resources: [{ id: resourceIdFor(tr('Caixas', 'Tellers')), name: tr('Caixas', 'Tellers'), capacity: 2 }],
    blocks: [
      { id: 'chegada', type: 'create', name: tr('Chegada de clientes', 'Customer arrivals'), position: { x: 0, y: 0 }, entityType: tr('Cliente', 'Customer'), interarrival: { type: 'exponential', mean: 1 }, firstArrival: 0 },
      { id: 'atender', type: 'process', name: tr('Atendimento', 'Service'), position: { x: 260, y: 0 }, action: 'seizeDelayRelease', resourceId: resourceIdFor(tr('Caixas', 'Tellers')), quantity: 1, duration: { type: 'exponential', mean: 1.6 }, queueName: queueNameFor(tr('Atendimento', 'Service')), queueDiscipline: 'FIFO' },
      { id: 'tempo', type: 'record', name: tr('Tempo no banco', 'Time in bank'), position: { x: 520, y: 0 }, statistic: tr('Tempo no banco', 'Time in bank'), kind: 'interval', since: 'createTime' },
      { id: 'saida', type: 'dispose', name: tr('Saída', 'Exit'), position: { x: 780, y: 0 } },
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
    name: tr('Exemplo: Oficina com urgências', 'Example: Workshop with urgent jobs'),
    description:
      tr('Carros chegam com intervalo EXPO(20) min; 30% são urgentes. O bloco Atribuir dá prioridade 1 aos urgentes e 2 aos normais, ', 'Cars arrive with EXPO(20) min interval; 30% are urgent. The Assign block gives priority 1 to urgent cars and 2 to normal ones, ') +
      tr('e a fila da reparação ordena pelo menor valor do atributo prioridade. Compare o tempo na oficina dos dois tipos.', 'and the repair queue is ordered by the lowest value of the priority attribute. Compare the time in the workshop of both types.'),
    settings: settings(4800, 480, 10),
    resources: [{ id: resourceIdFor(tr('Mecânicos', 'Mechanics')), name: tr('Mecânicos', 'Mechanics'), capacity: 2 }],
    attributes: [{ name: tr('prioridade', 'priority'), initial: 2 }],
    blocks: [
      { id: 'chegada', type: 'create', name: tr('Chegada de carros', 'Car arrivals'), position: { x: 0, y: 80 }, entityType: tr('Carro', 'Car'), interarrival: { type: 'exponential', mean: 20 }, firstArrival: 0 },
      { id: 'triagem', type: 'decide', name: tr('Triagem', 'Triage'), position: { x: 240, y: 63 }, mode: 'chance', branches: [{ port: 'p1', label: tr('Urgente', 'Urgent'), probability: 0.3 }], elsePort: 'senao' },
      { id: 'urg', type: 'assign', name: tr('Marcar urgente', 'Mark urgent'), position: { x: 480, y: 0 }, assignments: [{ target: 'attribute', name: tr('prioridade', 'priority'), expression: '1' }] },
      { id: 'norm', type: 'assign', name: tr('Marcar normal', 'Mark normal'), position: { x: 480, y: 160 }, assignments: [{ target: 'attribute', name: tr('prioridade', 'priority'), expression: '2' }] },
      { id: 'reparar', type: 'process', name: tr('Reparação', 'Repair'), position: { x: 720, y: 80 }, action: 'seizeDelayRelease', resourceId: resourceIdFor(tr('Mecânicos', 'Mechanics')), quantity: 1, duration: { type: 'triangular', min: 15, mode: 30, max: 60 }, queueName: queueNameFor(tr('Reparação', 'Repair')), queueDiscipline: 'lowestAttribute', priorityAttribute: tr('prioridade', 'priority') },
      { id: 'qual', type: 'decide', name: tr('Tipo de carro', 'Car type'), position: { x: 960, y: 63 }, mode: 'condition', branches: [{ port: 'p1', label: tr('Urgente', 'Urgent'), condition: tr('prioridade == 1', 'priority == 1') }], elsePort: 'senao' },
      { id: 'tu', type: 'record', name: tr('Tempo urgentes', 'Time urgent'), position: { x: 1200, y: 0 }, statistic: tr('Tempo na oficina (urgentes)', 'Time in workshop (urgent)'), kind: 'interval', since: 'createTime' },
      { id: 'tn', type: 'record', name: tr('Tempo normais', 'Time normal'), position: { x: 1200, y: 160 }, statistic: tr('Tempo na oficina (normais)', 'Time in workshop (normal)'), kind: 'interval', since: 'createTime' },
      { id: 'saida', type: 'dispose', name: tr('Saída', 'Exit'), position: { x: 1440, y: 80 } },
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
  const q = queueNameFor(tr('Atender chamada', 'Answer call'));
  return {
    ...emptyModel(),
    name: tr('Exemplo: Call center com desistências', 'Example: Call centre with balking'),
    description:
      tr(`Chamadas com intervalo EXPO(0,8) min e 3 operadores com atendimento TRIA(1, 2, 3) min. `, `Calls with EXPO(0.8) min interval and 3 operators with TRIA(1, 2, 3) min service. `) +
      tr(`Quem encontra 5 ou mais chamadas em espera (NEF(${q}) >= 5) desliga logo. `, `Callers who find 5 or more calls waiting (NQ(${q}) >= 5) hang up at once. `) +
      tr('O relatório mostra quantas chamadas desistiram e o tempo de espera de quem foi atendido.', 'The report shows how many calls balked and the waiting time of those who were served.'),
    settings: settings(1440, 60, 10),
    resources: [{ id: tr('Operadores', 'Operators'), name: tr('Operadores', 'Operators'), capacity: 3 }],
    blocks: [
      { id: 'chegada', type: 'create', name: tr('Chamadas', 'Calls'), position: { x: 0, y: 80 }, entityType: tr('Chamada', 'Call'), interarrival: { type: 'exponential', mean: 0.8 }, firstArrival: 0 },
      { id: 'cheia', type: 'decide', name: tr('Fila cheia?', 'Queue full?'), position: { x: 240, y: 63 }, mode: 'condition', branches: [{ port: 'p1', label: tr('Desiste', 'Balks'), condition: `NEF(${q}) >= 5` }], elsePort: 'senao' },
      { id: 'desist', type: 'record', name: tr('Desistências', 'Balking'), position: { x: 480, y: 0 }, statistic: tr('Desistências', 'Balking'), kind: 'count' },
      { id: 'fora', type: 'dispose', name: tr('Desligou', 'Hung up'), position: { x: 720, y: 0 } },
      { id: 'atender', type: 'process', name: tr('Atender chamada', 'Answer call'), position: { x: 480, y: 200 }, action: 'seizeDelayRelease', resourceId: tr('Operadores', 'Operators'), quantity: 1, duration: { type: 'triangular', min: 1, mode: 2, max: 3 }, queueName: q, queueDiscipline: 'FIFO' },
      { id: 'tempo', type: 'record', name: tr('Tempo da chamada', 'Call time'), position: { x: 720, y: 200 }, statistic: tr('Tempo total da chamada', 'Total call time'), kind: 'interval', since: 'createTime' },
      { id: 'fim', type: 'dispose', name: tr('Atendida', 'Answered'), position: { x: 960, y: 200 } },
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
 * se o ficheiro de recursos tiver lugar, sai da fila, ocupa o servidor e planeia
 * o fim do serviço. Se não houver lugar, a rotina termina (Terminar acontecimento).
 * Devolve o primeiro e o último bloco do ramo principal.
 */
function serveSteps(r: ReturnType<typeof routineBuilder>, routine: string, i0: number, p: Stage, who: 'current' | 'removed') {
  const id = (s: string) => `${routine}_${p.stage}_${s}`;
  r.add({ id: id('fila'), routine, type: 'evInsert', name: tr(`${p.stage}: entrar na fila`, `${p.stage}: join queue`), position: r.at(i0), file: p.queue, entity: who });
  r.add({ id: id('livre'), routine, type: 'decide', name: tr(`${p.stage}: há lugar?`, `${p.stage}: free space?`), position: r.at(i0 + 1), mode: 'active', file: p.active, branches: [{ port: 'p1', label: tr('Sim', 'Yes'), condition: `NEF(${p.active}) < ${p.cap}` }], elsePort: 'senao' });
  r.end(routine, id('espera'), tr(`${p.stage}: terminar (fica à espera)`, `${p.stage}: end (waits)`), r.below(i0 + 1), id('livre'), 'senao');
  r.add({ id: id('sair'), routine, type: 'evRemove', name: tr(`${p.stage}: sair da fila`, `${p.stage}: leave queue`), position: r.at(i0 + 2), file: p.queue, which: 'first' });
  r.add({ id: id('ocupar'), routine, type: 'evInsert', name: tr(`${p.stage}: ocupar`, `${p.stage}: seize`), position: r.at(i0 + 3), file: p.active, entity: 'removed' });
  r.add({ id: id('fim'), routine, type: 'evSchedule', name: tr(`${p.stage}: planear fim`, `${p.stage}: schedule end`), position: r.at(i0 + 4), eventId: p.endEvent, delay: p.service, entity: 'removed' });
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
  r.add({ id: id('hafila'), routine, type: 'decide', name: tr(`${p.stage}: há fila?`, `${p.stage}: queue waiting?`), position: r.at(i0), mode: 'queue', file: p.queue, branches: [{ port: 'p1', label: tr('Sim', 'Yes'), condition: `NEF(${p.queue}) > 0` }], elsePort: 'senao' });
  if (onEmpty) r.link(id('hafila'), onEmpty, 'senao');
  else r.end(routine, id('livre'), tr(`${p.stage}: terminar (fica livre)`, `${p.stage}: end (becomes free)`), r.below(i0), id('hafila'), 'senao');
  r.add({ id: id('prox'), routine, type: 'evRemove', name: tr(`${p.stage}: próximo da fila`, `${p.stage}: next in queue`), position: r.at(i0 + 1), file: p.queue, which: 'first' });
  r.add({ id: id('reocupar'), routine, type: 'evInsert', name: tr(`${p.stage}: ocupar de novo`, `${p.stage}: seize again`), position: r.at(i0 + 2), file: p.active, entity: 'removed' });
  r.add({ id: id('refim'), routine, type: 'evSchedule', name: tr(`${p.stage}: planear novo fim`, `${p.stage}: schedule new end`), position: r.at(i0 + 3), eventId: p.endEvent, delay: p.service, entity: 'removed' });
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
  const stage: Stage = { stage: tr('Caixa', 'Teller'), queue: tr('Fila_Caixas', 'Queue_Tellers'), active: tr('Recurso_Caixas', 'Resource_Tellers'), cap: tr('NumCaixas', 'NumTellers'), endEvent: 'fim', service: { type: 'exponential', mean: 1.6 } };
  r.add({ id: 'inicio', type: 'evStart', name: tr('Início', 'Start'), position: r.at(0) });
  r.add({ id: 'primeira', routine: 'inicio', type: 'evSchedule', name: tr('Primeira chegada', 'First arrival'), position: r.at(1), eventId: 'chegada', delay: { type: 'constant', value: 0 }, entity: 'new', entityType: tr('Cliente', 'Customer') });
  r.link('inicio', 'primeira');
  r.end('inicio', 'fim_inicio', tr('Terminar Início', 'End Start'), r.at(2), 'primeira');
  r.add({ id: 'chegada', type: 'evEvent', name: tr('Chegada', 'Arrival'), position: r.at(0) });
  r.add({ id: 'proxima', routine: 'chegada', type: 'evSchedule', name: tr('Próxima chegada', 'Next arrival'), position: r.at(1), eventId: 'chegada', delay: { type: 'exponential', mean: 1 }, entity: 'new', entityType: tr('Cliente', 'Customer') });
  r.link('chegada', 'proxima');
  const serve = serveSteps(r, 'chegada', 2, stage, 'current');
  r.link('proxima', serve.first);
  r.end('chegada', 'fim_chegada', tr('Terminar chegada', 'End arrival'), r.at(7), serve.last);
  r.add({ id: 'fim', type: 'evEvent', name: tr('Fim de atendimento', 'End of service'), position: r.at(0) });
  r.add({ id: 'libertar', routine: 'fim', type: 'evRemove', name: tr('Libertar a caixa', 'Free the teller'), position: r.at(1), file: tr('Recurso_Caixas', 'Resource_Tellers'), which: 'current' });
  r.add({ id: 'saida', routine: 'fim', type: 'evDispose', name: tr('Cliente sai', 'Customer leaves'), position: r.at(2), entity: 'current' });
  r.link('fim', 'libertar');
  r.link('libertar', 'saida');
  const resume = resumeSteps(r, 'fim', 3, stage);
  r.link('saida', resume.first);
  r.end('fim', 'fim_atend', tr('Terminar atendimento', 'End service'), r.at(7), resume.last);
  return {
    ...emptyModel(),
    mode: 'events',
    name: tr('Exemplo: Banco com 2 caixas (acontecimentos)', 'Example: Bank with 2 tellers (events)'),
    description: tr('O mesmo banco M/M/2 do exemplo do Fluxo do Processo, escrito com rotinas de acontecimentos. Teoria: Wq ≈ 2,84 min, utilização 80%.', 'The same M/M/2 bank as the Process Flow example, written with event routines. Theory: Wq ≈ 2.84 min, utilisation 80%.'),
    settings: settings(10000, 500),
    variables: [{ name: tr('NumCaixas', 'NumTellers'), initial: 2 }],
    files: [{ name: tr('Fila_Caixas', 'Queue_Tellers'), discipline: 'FIFO' }, { name: tr('Recurso_Caixas', 'Resource_Tellers'), discipline: 'FIFO', capacity: tr('NumCaixas', 'NumTellers') }],
    blocks,
    connections,
  };
}

/** Oficina com duas etapas em série: inspeção (1 inspetor) e reparação (2 mecânicos). */
function twoStageEvents(): Model {
  const blocks: B[] = [];
  const connections: C[] = [];
  const r = routineBuilder(blocks, connections);
  const insp: Stage = { stage: tr('Inspeção', 'Inspection'), queue: tr('Fila_Inspecao', 'Queue_Inspection'), active: tr('Recurso_Inspecao', 'Resource_Inspection'), cap: tr('NumInspetores', 'NumInspectors'), endEvent: 'fim_insp', service: { type: 'triangular', min: 4, mode: 6, max: 8 } };
  const rep: Stage = { stage: tr('Reparação', 'Repair'), queue: tr('Fila_Reparacao', 'Queue_Repair'), active: tr('Recurso_Reparacao', 'Resource_Repair'), cap: tr('NumMecanicos', 'NumMechanics'), endEvent: 'fim_rep', service: { type: 'exponential', mean: 15 } };
  r.add({ id: 'inicio', type: 'evStart', name: tr('Início', 'Start'), position: r.at(0) });
  r.add({ id: 'primeira', routine: 'inicio', type: 'evSchedule', name: tr('Primeira chegada', 'First arrival'), position: r.at(1), eventId: 'chegada', delay: { type: 'constant', value: 0 }, entity: 'new', entityType: tr('Carro', 'Car') });
  r.link('inicio', 'primeira');
  r.end('inicio', 'fim_inicio', tr('Terminar Início', 'End Start'), r.at(2), 'primeira');

  r.add({ id: 'chegada', type: 'evEvent', name: tr('Chegada', 'Arrival'), position: r.at(0) });
  r.add({ id: 'proxima', routine: 'chegada', type: 'evSchedule', name: tr('Próxima chegada', 'Next arrival'), position: r.at(1), eventId: 'chegada', delay: { type: 'exponential', mean: 10 }, entity: 'new', entityType: tr('Carro', 'Car') });
  r.link('chegada', 'proxima');
  const serveInsp = serveSteps(r, 'chegada', 2, insp, 'current');
  r.link('proxima', serveInsp.first);
  r.end('chegada', 'fim_chegada', tr('Terminar chegada', 'End arrival'), r.at(7), serveInsp.last);

  // Fim da inspeção: liberta o inspetor, serve o próximo carro da inspeção (se
  // houver) e manda o carro inspecionado para a reparação.
  r.add({ id: 'fim_insp', type: 'evEvent', name: tr('Fim de inspeção', 'End of inspection'), position: r.at(0) });
  r.add({ id: 'lib_insp', routine: 'fim_insp', type: 'evRemove', name: tr('Libertar o inspetor', 'Free the inspector'), position: r.at(1), file: tr('Recurso_Inspecao', 'Resource_Inspection'), which: 'current' });
  r.link('fim_insp', 'lib_insp');
  const toRep = serveSteps(r, 'fim_insp', 6, rep, 'current');
  const res = resumeSteps(r, 'fim_insp', 2, insp, toRep.first);
  r.link('lib_insp', res.first);
  r.link(res.last, toRep.first);
  r.end('fim_insp', 'fim_fim_insp', tr('Terminar inspeção', 'End inspection'), r.at(11), toRep.last);

  r.add({ id: 'fim_rep', type: 'evEvent', name: tr('Fim de reparação', 'End of repair'), position: r.at(0) });
  r.add({ id: 'lib_rep', routine: 'fim_rep', type: 'evRemove', name: tr('Libertar o mecânico', 'Free the mechanic'), position: r.at(1), file: tr('Recurso_Reparacao', 'Resource_Repair'), which: 'current' });
  r.add({ id: 'tempo', routine: 'fim_rep', type: 'record', name: tr('Tempo na oficina', 'Time in workshop'), position: r.at(2), statistic: tr('Tempo na oficina', 'Time in workshop'), kind: 'interval', since: 'createTime' });
  r.add({ id: 'saida', routine: 'fim_rep', type: 'evDispose', name: tr('Carro sai', 'Car leaves'), position: r.at(3), entity: 'current' });
  r.link('fim_rep', 'lib_rep');
  r.link('lib_rep', 'tempo');
  r.link('tempo', 'saida');
  const resRep = resumeSteps(r, 'fim_rep', 4, rep);
  r.link('saida', resRep.first);
  r.end('fim_rep', 'fim_fim_rep', tr('Terminar reparação', 'End repair'), r.at(8), resRep.last);
  return {
    ...emptyModel(),
    mode: 'events',
    name: tr('Exemplo: Oficina com inspeção e reparação (acontecimentos)', 'Example: Workshop with inspection and repair (events)'),
    description: tr('Duas etapas em série. No fim da inspeção a mesma rotina serve o próximo carro da inspeção e manda o carro inspecionado para a reparação.', 'Two stages in series. At the end of an inspection the same routine serves the next car in inspection and sends the inspected car to repair.'),
    settings: settings(10000, 500),
    variables: [{ name: tr('NumInspetores', 'NumInspectors'), initial: 1 }, { name: tr('NumMecanicos', 'NumMechanics'), initial: 2 }],
    files: [
      { name: tr('Fila_Inspecao', 'Queue_Inspection'), discipline: 'FIFO' },
      { name: tr('Recurso_Inspecao', 'Resource_Inspection'), discipline: 'FIFO', capacity: tr('NumInspetores', 'NumInspectors') },
      { name: tr('Fila_Reparacao', 'Queue_Repair'), discipline: 'FIFO' },
      { name: tr('Recurso_Reparacao', 'Resource_Repair'), discipline: 'FIFO', capacity: tr('NumMecanicos', 'NumMechanics') },
    ],
    blocks,
    connections,
  };
}

export const DEMO_MODELS: DemoModel[] = [
  { key: 'banco', title: tr('Banco com 2 caixas', 'Bank with 2 tellers'), summary: tr('Fila M/M/2 com valores teóricos para comparar. Bom para mostrar o warm-up e o método de Welch.', 'M/M/2 queue with theoretical values to compare. Good for showing the warm-up and Welch\'s method.'), build: bank },
  { key: 'oficina', title: tr('Oficina com urgências', 'Workshop with urgent jobs'), summary: tr('Decidir por probabilidade, Atribuir um atributo e fila por prioridade.', 'Decide by chance, Assign an attribute and a priority queue.'), build: workshop },
  { key: 'callcenter', title: tr('Call center com desistências', 'Call centre with balking'), summary: tr('Decidir por condição com NEF: quem encontra a fila cheia desliga.', 'Decide by condition with NQ: callers who find the queue full hang up.'), build: callCenter },
  { key: 'banco-ev', mode: 'events', title: tr('Banco com 2 caixas (acontecimentos)', 'Bank with 2 tellers (events)'), summary: tr('O banco M/M/2 escrito com rotinas: Chegada e Fim de atendimento, filas e ficheiro de recursos com a capacidade numa variável.', 'The M/M/2 bank written with routines: Arrival and End of service, queues and a resource file with its capacity in a variable.'), build: bankEvents },
  { key: 'oficina-ev', mode: 'events', title: tr('Oficina com inspeção e reparação (acontecimentos)', 'Workshop with inspection and repair (events)'), summary: tr('Duas etapas em série: o fim da inspeção serve o próximo carro e manda o atual para a reparação.', 'Two stages in series: the end of inspection serves the next car and sends the current one to repair.'), build: twoStageEvents },
];
