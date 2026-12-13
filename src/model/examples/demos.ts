import type { Model } from '../types';
import { emptyModel } from '../factory';
import { queueNameFor } from '../queues';

/**
 * Modelos de exemplo para demonstrações (abrem-se a partir da Ajuda e ficam
 * como modelos novos na lista de Modelos, sem alterar o modelo atual).
 */
export interface DemoModel {
  key: string;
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
      { id: 'triagem', type: 'decide', name: 'Triagem', position: { x: 240, y: 80 }, mode: 'chance', branches: [{ port: 'p1', label: 'Urgente', probability: 0.3 }], elsePort: 'senao' },
      { id: 'urg', type: 'assign', name: 'Marcar urgente', position: { x: 480, y: 0 }, assignments: [{ target: 'attribute', name: 'prioridade', expression: '1' }] },
      { id: 'norm', type: 'assign', name: 'Marcar normal', position: { x: 480, y: 160 }, assignments: [{ target: 'attribute', name: 'prioridade', expression: '2' }] },
      { id: 'reparar', type: 'process', name: 'Reparação', position: { x: 720, y: 80 }, action: 'seizeDelayRelease', resourceId: 'Mecanicos', quantity: 1, duration: { type: 'triangular', min: 15, mode: 30, max: 60 }, queueName: queueNameFor('Reparação'), queueDiscipline: 'lowestAttribute', priorityAttribute: 'prioridade' },
      { id: 'qual', type: 'decide', name: 'Tipo de carro', position: { x: 960, y: 80 }, mode: 'condition', branches: [{ port: 'p1', label: 'Urgente', condition: 'prioridade == 1' }], elsePort: 'senao' },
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
      { id: 'cheia', type: 'decide', name: 'Fila cheia?', position: { x: 240, y: 80 }, mode: 'condition', branches: [{ port: 'p1', label: 'Desiste', condition: `NEF(${q}) >= 5` }], elsePort: 'senao' },
      { id: 'desist', type: 'record', name: 'Desistências', position: { x: 480, y: 220 }, statistic: 'Desistências', kind: 'count' },
      { id: 'fora', type: 'dispose', name: 'Desligou', position: { x: 720, y: 220 } },
      { id: 'atender', type: 'process', name: 'Atender chamada', position: { x: 480, y: 0 }, action: 'seizeDelayRelease', resourceId: 'Operadores', quantity: 1, duration: { type: 'triangular', min: 1, mode: 2, max: 3 }, queueName: q, queueDiscipline: 'FIFO' },
      { id: 'tempo', type: 'record', name: 'Tempo da chamada', position: { x: 720, y: 0 }, statistic: 'Tempo total da chamada', kind: 'interval', since: 'createTime' },
      { id: 'fim', type: 'dispose', name: 'Atendida', position: { x: 960, y: 0 } },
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

export const DEMO_MODELS: DemoModel[] = [
  { key: 'banco', title: 'Banco com 2 caixas', summary: 'Fila M/M/2 com valores teóricos para comparar. Bom para mostrar o warm-up e o método de Welch.', build: bank },
  { key: 'oficina', title: 'Oficina com urgências', summary: 'Decidir por probabilidade, Atribuir um atributo e fila por prioridade.', build: workshop },
  { key: 'callcenter', title: 'Call center com desistências', summary: 'Decidir por condição com NEF: quem encontra a fila cheia desliga.', build: callCenter },
];
