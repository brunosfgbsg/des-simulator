import { tr } from '../i18n';

/**
 * Formato do modelo de simulação (versão 1).
 *
 * Um modelo é um fluxograma de blocos ligados. As entidades nascem em blocos
 * "create", percorrem as ligações e saem em blocos "dispose". O motor de
 * simulação (planeamento de acontecimentos) lê este JSON e traduz cada bloco
 * nos acontecimentos correspondentes: chegada, início e fim de serviço, etc.
 *
 * O mesmo ficheiro JSON é lido pelo editor gráfico e por qualquer motor
 * (TypeScript agora, Python/Pyodide mais tarde), por isso este ficheiro é o
 * contrato entre as partes. Ver docs/modelo.md para a explicação completa.
 */

export const MODEL_FORMAT_VERSION = 1;

// ---------------------------------------------------------------------------
// Distribuições estatísticas
// ---------------------------------------------------------------------------

/** Parâmetros comuns a todas as distribuições. */
interface DistributionBase {
  /**
   * Fluxo de números aleatórios a usar (equivalente às "sementes" do VBA).
   * Distribuições com fluxos diferentes são independentes entre si, o que
   * permite comparar cenários com números aleatórios comuns.
   * Se omitido, o motor atribui um fluxo próprio a cada distribuição.
   */
  stream?: number;
}

export type Distribution =
  | (DistributionBase & { type: 'constant'; value: number })
  | (DistributionBase & { type: 'uniform'; min: number; max: number })
  | (DistributionBase & { type: 'exponential'; mean: number })
  | (DistributionBase & { type: 'normal'; mean: number; sd: number })
  | (DistributionBase & { type: 'lognormal'; mean: number; sd: number })
  | (DistributionBase & { type: 'triangular'; min: number; mode: number; max: number })
  | (DistributionBase & { type: 'erlang'; mean: number; k: number })
  | (DistributionBase & { type: 'weibull'; shape: number; scale: number })
  | (DistributionBase & { type: 'discrete'; values: { value: number; prob: number }[] })
  /** Valor calculado por uma expressão, ex.: "TempoBase * 1.2 + entrega". */
  | (DistributionBase & { type: 'expression'; expr: string });

export type DistributionType = Distribution['type'];

// ---------------------------------------------------------------------------
// Elementos globais do modelo
// ---------------------------------------------------------------------------

export interface Resource {
  id: string;
  name: string;
  /** Número de unidades disponíveis (servidores, lugares no forno, ...). */
  capacity: number;
}

/** Variável global, partilhada por todas as entidades. */
export interface GlobalVariable {
  name: string;
  initial: number;
}

/**
 * Atributo de entidade: cada entidade tem a sua cópia.
 * Existem sempre os atributos automáticos `createTime` (instante de criação)
 * e `entityType`, que não precisam de ser declarados.
 */
export interface AttributeDef {
  name: string;
  initial: number;
}

export interface SimulationSettings {
  /** Duração de cada replicação, nas unidades de `timeUnit`. */
  runLength: number;
  /** Período de aquecimento: as estatísticas são reiniciadas neste instante. */
  warmUp: number;
  /** Número de replicações independentes. */
  replications: number;
  /** Semente base; cada replicação deriva a sua a partir desta. */
  seed: number;
  /** Nível de confiança dos intervalos (0.95 = 95%). */
  confidenceLevel: number;
  /** Apenas um rótulo para os relatórios: "min", "h", "s", ... */
  timeUnit: string;
  /**
   * Opção avançada: mostra o campo "fluxo aleatório" nas distribuições.
   * Mesmo escondido, os fluxos já definidos continuam a ser usados.
   */
  showStreams?: boolean;
}

// ---------------------------------------------------------------------------
// Blocos do fluxograma
// ---------------------------------------------------------------------------

export interface Position {
  x: number;
  y: number;
}

interface BlockBase {
  id: string;
  name: string;
  position: Position;
  /** Submodelo onde o bloco está (vazio = modelo principal). Só afeta o editor. */
  parent?: string;
  /**
   * Planeamento de Acontecimentos: rotina (bloco Início ou Acontecimento) a que
   * o bloco pertence; cada rotina aparece num separador próprio do editor.
   */
  routine?: string;
}

/** Criar entidades (chegadas ao sistema). Não tem entrada. */
export interface CreateBlock extends BlockBase {
  type: 'create';
  entityType: string;
  /** Tempo entre chegadas. */
  interarrival: Distribution;
  /** Instante da primeira chegada. */
  firstArrival: number;
  /** Entidades criadas em cada chegada (lotes). Por omissão 1. */
  batchSize?: number;
  /** Número máximo de chegadas. Sem limite se omitido. */
  maxArrivals?: number;
}

export type QueueDiscipline = 'FIFO' | 'LIFO' | 'lowestAttribute' | 'highestAttribute';

/** Propriedades da fila de espera associada a um bloco que ocupa recursos. */
interface QueueProps {
  /**
   * Nome da fila, único no modelo. É usado nos relatórios e nas expressões,
   * ex.: NEF(Fila_Cozer_piza) dá o número de entidades à espera nesta fila.
   */
  queueName: string;
  queueDiscipline: QueueDiscipline;
  /** Atributo usado quando a disciplina é por atributo (prioridade). */
  priorityAttribute?: string;
}

/**
 * Ocupar recurso. Se não houver unidades livres, a entidade espera na fila
 * própria deste bloco; o comprimento e o tempo de espera dessa fila são
 * calculados automaticamente.
 */
export interface SeizeBlock extends BlockBase, QueueProps {
  type: 'seize';
  resourceId: string;
  quantity: number;
}

export type ProcessAction = 'seizeDelayRelease' | 'seizeDelay' | 'delayRelease' | 'delay';

/**
 * Processo: junta numa só caixa as operações mais comuns.
 * - seizeDelayRelease: ocupa o recurso, espera a duração e liberta-o
 * - seizeDelay: ocupa e espera (liberta-se mais à frente noutro bloco)
 * - delayRelease: espera e liberta um recurso ocupado antes
 * - delay: só espera, sem recursos
 * A fila só existe nas ações que ocupam o recurso.
 */
export interface ProcessBlock extends BlockBase, QueueProps {
  type: 'process';
  action: ProcessAction;
  /** Obrigatório em todas as ações exceto "delay". */
  resourceId?: string;
  quantity: number;
  duration: Distribution;
}

export function processSeizes(b: ProcessBlock): boolean {
  return b.action === 'seizeDelayRelease' || b.action === 'seizeDelay';
}

export function processUsesResource(b: ProcessBlock): boolean {
  return b.action !== 'delay';
}

/**
 * Reter: as entidades esperam na fila própria deste bloco até a condição ser
 * verdadeira. Enquanto a condição se verificar, passam uma de cada vez (a
 * condição é testada de novo antes de cada uma, com os atributos da primeira
 * da fila).
 */
export interface HoldBlock extends BlockBase, QueueProps {
  type: 'hold';
  /** Esperar por condição (por omissão) ou por sinal enviado por um bloco Sinal. */
  mode?: 'condition' | 'signal' | 'time';
  /** Modo tempo: tempo máximo de espera de cada entidade (expressão, avaliada à chegada). */
  maxWait?: string;
  /** Modo sinal: código do sinal por que espera (expressão, avaliada quando a entidade chega). */
  signal?: string;
  /** Expressão lógica, ex.: "NRL(Forno) >= 2" ou "Aberto == 1". */
  condition: string;
  /**
   * Quantas entidades sair de cada vez que a condição é verdadeira (expressão,
   * por omissão "1"). Se for maior que a fila, saem todas as da fila.
   */
  releaseCount?: string;
}

/**
 * Sinal: quando uma entidade passa, envia o sinal com o código indicado. Os
 * blocos Reter em modo sinal libertam as entidades que esperam por esse
 * código (no máximo `limit` por bloco Reter; vazio = todas).
 */
export interface SignalBlock extends BlockBase {
  type: 'signal';
  signal: string;
  limit?: string;
}

/**
 * Sincronizar (Match): tem 2 a 5 entradas, cada uma com a sua fila
 * (Fila_<Nome>_1, Fila_<Nome>_2, …). Quando todas as filas têm uma entidade
 * (com o mesmo valor do atributo, se `matchBy` = "attribute"), sai uma de
 * cada fila ao mesmo tempo, cada uma pela saída correspondente à sua entrada.
 */
export interface MatchBlock extends BlockBase {
  type: 'match';
  /** Número de entradas (2 a 5). */
  inputs: number;
  matchBy: 'any' | 'attribute';
  attribute?: string;
  /**
   * Agrupar: as entidades sincronizadas formam um grupo que sai pela saída 1
   * (a da entrada 1 leva as outras). Temporário: o Separar devolve-as;
   * permanente: as outras saem do sistema.
   */
  group?: boolean;
  groupTemporary?: boolean;
  /** Prefixo das filas: a fila da entrada i chama-se `${queueName}_${i}`. */
  queueName: string;
}

/**
 * Juntar (Batch): as entidades esperam na fila do bloco até haver `size`
 * (com o mesmo valor do atributo, se `groupBy` = "attribute"). Formam então um
 * lote que segue como uma só entidade: a primeira da fila, que leva as outras.
 * Lote temporário: o Separar devolve as originais. Permanente: as outras saem
 * do sistema nesse momento.
 */
export interface BatchBlock extends BlockBase, QueueProps {
  type: 'batch';
  /** Tamanho do lote (expressão). */
  size: string;
  groupBy: 'any' | 'attribute';
  attribute?: string;
  temporary: boolean;
  /**
   * Formar o lote mais cedo, com as entidades disponíveis (até `size`), logo
   * que aconteça a primeira destas (as vazias não se usam):
   * - earlyCondition: condição verdadeira (testada após cada acontecimento);
   * - earlySignal: um bloco Sinal envia este código;
   * - maxWait: passou este tempo desde que o lote começou a formar-se.
   */
  early?: boolean;
  earlyCondition?: string;
  earlySignal?: string;
  maxWait?: string;
}

/**
 * Separar: modo "split" desfaz um lote temporário (o representante e as
 * entidades que levava saem todas pela saída "out"); modo "duplicate" cria
 * `copies` cópias da entidade (mesmos atributos), que saem pela saída "dup",
 * seguindo a original pela "out".
 */
export interface SeparateBlock extends BlockBase {
  type: 'separate';
  mode: 'split' | 'duplicate';
  copies?: string;
}

/** Libertar recurso: devolve unidades e serve a próxima entidade em espera. */
export interface ReleaseBlock extends BlockBase {
  type: 'release';
  resourceId: string;
  quantity: number;
}

/** Esperar (atraso) durante um tempo dado por uma distribuição. */
export interface DelayBlock extends BlockBase {
  type: 'delay';
  duration: Distribution;
}

export interface Assignment {
  target: 'variable' | 'attribute';
  name: string;
  /** Expressão, ex.: "Contador + 1", "TNOW - createTime", "1". */
  expression: string;
}

/** Calcular o valor de variáveis globais e/ou atributos da entidade. */
export interface AssignBlock extends BlockBase {
  type: 'assign';
  assignments: Assignment[];
  /** Planeamento de Acontecimentos: entidade cujos atributos são alterados (por omissão a atual). */
  entity?: EntityRef;
}

export interface DecideBranch {
  /** Identificador da porta de saída, usado nas ligações. */
  port: string;
  label: string;
  /** Modo "chance": probabilidade deste ramo (0..1). */
  probability?: number;
  /** Modo "condition": expressão lógica, ex.: "entrega == 1". */
  condition?: string;
}

/**
 * Decidir o caminho. Em modo "chance" escolhe um ramo ao acaso segundo as
 * probabilidades; em modo "condition" segue o primeiro ramo cuja condição é
 * verdadeira. A porta `elsePort` recebe as entidades que não cumprem nenhuma.
 */
export interface DecideBlock extends BlockBase {
  type: 'decide';
  /**
   * chance: probabilidade; condition: condição livre. Só no Planeamento de
   * Acontecimentos: queue (há entidades no ficheiro?) e active (o ficheiro de
   * recursos tem lugar livre?), com a condição pré-preenchida e editável.
   */
  mode: 'chance' | 'condition' | 'queue' | 'active';
  /** Ficheiro escolhido nos modos queue e active. */
  file?: string;
  branches: DecideBranch[];
  elsePort: string;
  /** Fluxo aleatório para o modo "chance". */
  stream?: number;
  /** Planeamento de Acontecimentos: entidade cujos atributos as condições leem (por omissão, a atual). */
  entity?: EntityRef;
}

export type RecordKind = 'interval' | 'timeBetween' | 'count' | 'expression';

/**
 * Registar uma estatística de observação. Para todos os tipos o relatório dá
 * média, desvio padrão, mínimo, máximo e número de observações (e, com várias
 * replicações, o intervalo de confiança da média).
 * - interval: TNOW − valor de um atributo/variável com um instante passado
 *   (ex.: createTime → tempo no sistema; ou um atributo "inicio" marcado antes)
 * - timeBetween: tempo entre passagens consecutivas de entidades (tempo de ciclo)
 * - count: número de passagens
 * - expression: valor de uma expressão no momento da passagem
 */
export interface RecordBlock extends BlockBase {
  type: 'record';
  statistic: string;
  kind: RecordKind;
  /** Para "interval": atributo ou variável com o instante de referência. */
  since?: string;
  /** Para "expression". */
  expression?: string;
  /** Planeamento de Acontecimentos: entidade a que se refere o registo (por omissão a atual). */
  entity?: EntityRef;
}

/** Eliminar a entidade (saída do sistema). Não tem saída. */
export interface DisposeBlock extends BlockBase {
  type: 'dispose';
}

// ---------------------------------------------------------------------------
// Blocos do modo Planeamento de Acontecimentos
// ---------------------------------------------------------------------------

/**
 * Entidade sobre a qual um bloco atua, dentro de uma rotina de acontecimento:
 * - current: a entidade que veio com o acontecimento
 * - removed: a última entidade retirada de um ficheiro nesta rotina
 */
export type EntityRef = 'current' | 'removed';

/** Rotina executada uma vez, no instante 0 (planear as primeiras chegadas, valores iniciais). */
export interface EvStartBlock extends BlockBase {
  type: 'evStart';
}

/**
 * Início da rotina de um tipo de acontecimento. O nome do bloco é o nome do
 * acontecimento; o identificador (sem espaços nem acentos) usa-se em NAF().
 */
export interface EvEventBlock extends BlockBase {
  type: 'evEvent';
}

/** Planear um acontecimento futuro para o instante TNOW + atraso. */
export interface EvScheduleBlock extends BlockBase {
  type: 'evSchedule';
  /** Bloco Acontecimento a executar. */
  eventId: string;
  delay: Distribution;
  /** Entidade levada pelo acontecimento: a atual, a retirada ou uma entidade nova. */
  entity: EntityRef | 'new';
  /** Tipo da entidade nova. */
  entityType?: string;
}

/** Inserir uma entidade num ficheiro (fila de espera ou ficheiro de recursos). */
export interface EvInsertBlock extends BlockBase {
  type: 'evInsert';
  file: string;
  entity: EntityRef;
}

/**
 * Remover uma entidade de um ficheiro.
 * - first: retira a primeira (segundo a disciplina); passa a ser a entidade
 *   retirada. Erro se o ficheiro estiver vazio (verifique antes com um Decidir).
 * - current: retira do ficheiro a entidade do acontecimento (ex.: fim de
 *   serviço num ficheiro de recursos). Erro se não estiver lá.
 */
export interface EvRemoveBlock extends BlockBase {
  type: 'evRemove';
  file: string;
  which: 'first' | 'current';
}

/** Terminar acontecimento (fim da rotina): o motor passa ao acontecimento seguinte. Não tem saída. */
export interface EvEndBlock extends BlockBase {
  type: 'evEnd';
}

/** A entidade sai do sistema (conta para o tempo no sistema). A rotina continua. */
export interface EvDisposeBlock extends BlockBase {
  type: 'evDispose';
  entity: EntityRef;
}

/**
 * Ficheiro do modo Planeamento de Acontecimentos: uma fila de espera ou um
 * ficheiro de recursos (as unidades ocupadas de um recurso). Com capacidade
 * (variável global), o relatório mostra a utilização e inserir com o ficheiro
 * cheio dá erro.
 */
export interface EventFile {
  /** Nome, usado nas expressões, ex.: NEF(Fila_Forno). */
  name: string;
  discipline: QueueDiscipline;
  priorityAttribute?: string;
  /** Variável global com a capacidade (só ficheiros de recursos). */
  capacity?: string;
}

export const EVENT_BLOCK_TYPES = ['evStart', 'evEvent', 'evSchedule', 'evInsert', 'evRemove', 'evDispose', 'evEnd'] as const;

/** Blocos comuns aos dois modos. */
export const SHARED_BLOCK_TYPES = ['assign', 'decide', 'record'] as const;

export type Block =
  | EvStartBlock
  | EvEventBlock
  | EvScheduleBlock
  | EvInsertBlock
  | EvRemoveBlock
  | EvDisposeBlock
  | EvEndBlock
  | CreateBlock
  | ProcessBlock
  | SeizeBlock
  | ReleaseBlock
  | DelayBlock
  | AssignBlock
  | DecideBlock
  | HoldBlock
  | SignalBlock
  | MatchBlock
  | BatchBlock
  | SeparateBlock
  | RecordBlock
  | DisposeBlock;

export type BlockType = Block['type'];

/** Ligação entre a porta de saída de um bloco e a entrada de outro. */
export interface Connection {
  id: string;
  from: string;
  /** Porta de saída. Todos os blocos usam "out", exceto o "decide". */
  fromPort: string;
  to: string;
  /** Porta de entrada, só nos blocos com várias entradas (Sincronizar: "in1", "in2", …). */
  toPort?: string;
}

/**
 * Estatística contínua no tempo: o valor da expressão é acompanhado durante a
 * simulação e o relatório dá a média no tempo (cada valor pesa o tempo que durou), o mínimo e o máximo
 * (ex.: "NEF(Fila_Cozer_piza) + NRO(forno)" = pizas no sistema do forno).
 */
export interface TimeStatistic {
  name: string;
  expression: string;
}

/** Ponto de entrada ou de saída de um submodelo (desenhado lá dentro). */
export interface SubmodelPort {
  label: string;
  /** Posição do ponto dentro do submodelo. */
  position: Position;
}

/**
 * Submodelo: agrupa blocos numa só caixa, para os modelos grandes ficarem
 * legíveis. É só organização visual: o motor "achata" o modelo antes de
 * simular (ver src/model/submodels.ts), por isso filas, recursos, expressões e
 * estatísticas não mudam.
 *
 * As portas são referidas nas ligações pelo id do submodelo e pelo nome da
 * porta: entradas "in1", "in2", … e saídas "out1", "out2", …
 * - por fora: A → (submodelo, "in1") e (submodelo, "out1") → D
 * - por dentro: (submodelo, "in1") → B e C → (submodelo, "out1")
 * Como os nomes de entrada e saída são diferentes, a ligação que continua uma
 * porta é sempre a que sai de (submodelo, porta).
 */
export interface Submodel {
  id: string;
  name: string;
  description?: string;
  /** Posição da caixa no nível de cima. */
  position: Position;
  /** Submodelo onde este está (vazio = modelo principal). */
  parent?: string;
  inputs: SubmodelPort[];
  outputs: SubmodelPort[];
}

/**
 * Modo de simulação, escolhido ao criar o modelo e fixo a partir daí.
 * - process: Fluxo do Processo (as entidades percorrem o fluxograma de blocos)
 * - events: Planeamento de Acontecimentos (uma rotina por tipo de acontecimento)
 * Modelos sem este campo são do modo Fluxo do Processo.
 */
export type ModelMode = 'process' | 'events';

export const MODEL_MODE_LABELS: Record<ModelMode, string> = {
  process: tr('Fluxo do Processo', 'Process Flow'),
  events: tr('Planeamento de Acontecimentos', 'Event Scheduling'),
};

/** Nome curto do modo, para a etiqueta junto ao nome do modelo. */
export const MODE_SHORT: Record<ModelMode, string> = {
  process: tr('Fluxo do Processo', 'Process Flow'),
  events: tr('Planeamento de Acontecimentos', 'Event Scheduling'),
};

export function modelMode(m: { mode?: ModelMode }): ModelMode {
  return m.mode ?? 'process';
}

export interface Model {
  formatVersion: typeof MODEL_FORMAT_VERSION;
  /** Modo de simulação (ver ModelMode). Não pode ser mudado depois de criado. */
  mode?: ModelMode;
  name: string;
  description?: string;
  settings: SimulationSettings;
  resources: Resource[];
  variables: GlobalVariable[];
  attributes: AttributeDef[];
  /** Estatísticas contínuas no tempo (opcional). */
  timeStatistics?: TimeStatistic[];
  blocks: Block[];
  connections: Connection[];
  /** Submodelos (opcional): grupos de blocos, que podem estar uns dentro dos outros. */
  submodels?: Submodel[];
  /** Experiências: cenários que alteram parâmetros do modelo (opcional). */
  experiment?: Experiment;
  /** Planeamento de Acontecimentos: filas de espera e ficheiros de recursos. */
  files?: EventFile[];
}

// ---------------------------------------------------------------------------
// Experiências (cenários)
// ---------------------------------------------------------------------------

/** Valor de um parâmetro num cenário: número, distribuição ou expressão. */
export type ParameterValue = number | string | Distribution;

export interface Scenario {
  id: string;
  name: string;
  /** Valores dos parâmetros escolhidos; os que faltam ficam com o valor do modelo. */
  values: Record<string, ParameterValue>;
}

/**
 * Indicador de desempenho usado nos gráficos e na comparação de cenários:
 * uma linha do relatório (`rowKey`) ou uma expressão calculada no fim de cada
 * replicação (ex.: "TMF(Fila_Processo_1) * 60").
 */
export interface Indicator {
  id: string;
  name: string;
  kind: 'report' | 'expression';
  rowKey?: string;
  expression?: string;
  /** Sentido do "melhor" na comparação. */
  better: 'lower' | 'higher' | 'none';
}

export interface Experiment {
  /** Parâmetros escolhidos para variar (ver src/model/parameters.ts). */
  parameters: string[];
  /** O primeiro é a Base (valores do modelo). */
  scenarios: Scenario[];
  /** Indicadores dos gráficos e da comparação. Se omitido, usa os principais do relatório. */
  indicators?: Indicator[];
  /** Cenário de referência da comparação (por omissão, a Base). */
  referenceId?: string;
  /** Suporte à decisão: critérios (indicadores) com pesos, para ordenar os cenários. */
  decision?: DecisionCriterion[];
  /**
   * AHP: comparações par a par dos critérios do separador Decisão, na escala
   * de Saaty. Chave "chaveA||chaveB" → quanto A é mais importante que B
   * (1/9 … 9). Os pares em falta valem 1 (igual importância).
   */
  ahp?: Record<string, number>;
}

/** Critério da análise multicritério: um indicador do relatório, o seu peso e o sentido do melhor. */
export interface DecisionCriterion {
  /** Chave da linha nos resultados (ex.: "queue|Fila_Processo_1|Tempo de espera"). */
  key: string;
  /** Peso em % (a soma dos critérios deve dar 100). */
  weight: number;
  better: 'lower' | 'higher';
}

/** Porta de saída por omissão. */
export const DEFAULT_PORT = 'out';

/** Portas de saída de um bloco. */
export function outputPorts(block: Block): string[] {
  switch (block.type) {
    case 'dispose':
      return [];
    case 'evEnd':
      return [];
    case 'decide':
      return [...block.branches.map((b) => b.port), block.elsePort];
    case 'match':
      return block.group ? ['out1'] : matchPorts(block, 'out');
    case 'separate':
      return block.mode === 'duplicate' ? [DEFAULT_PORT, 'dup'] : [DEFAULT_PORT];
    default:
      return [DEFAULT_PORT];
  }
}

/** Portas in1..inN / out1..outN do Sincronizar. */
export function matchPorts(block: MatchBlock, kind: 'in' | 'out'): string[] {
  const n = Math.max(2, Math.min(5, Math.floor(block.inputs) || 2));
  return Array.from({ length: n }, (_, i) => `${kind}${i + 1}`);
}

/** Portas de entrada com nome (só o Sincronizar tem; os outros têm uma entrada única). */
export function inputPorts(block: Block): string[] {
  return block.type === 'match' ? matchPorts(block, 'in') : [];
}

/** Indica se o bloco recebe entidades. */
export function hasInput(block: Block): boolean {
  return block.type !== 'create' && block.type !== 'evStart' && block.type !== 'evEvent';
}

/** Rotina a que um bloco pertence (os blocos Início e Acontecimento são a própria rotina). */
export function routineOf(b: Block): string | undefined {
  return b.type === 'evStart' || b.type === 'evEvent' ? b.id : b.routine;
}

/** Blocos que podem ser usados num modelo de cada modo. */
export function blockAllowedInMode(type: BlockType, mode: ModelMode): boolean {
  const ev = (EVENT_BLOCK_TYPES as readonly string[]).includes(type);
  const shared = (SHARED_BLOCK_TYPES as readonly string[]).includes(type);
  return shared || (mode === 'events' ? ev : !ev);
}
