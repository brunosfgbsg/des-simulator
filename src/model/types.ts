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

/**
 * Ocupar recurso. Se não houver unidades livres, a entidade espera na fila
 * própria deste bloco; o comprimento e o tempo de espera dessa fila são
 * calculados automaticamente.
 */
export interface SeizeBlock extends BlockBase {
  type: 'seize';
  resourceId: string;
  quantity: number;
  queueDiscipline: QueueDiscipline;
  /** Atributo usado quando a disciplina é por atributo (prioridade). */
  priorityAttribute?: string;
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
  mode: 'chance' | 'condition';
  branches: DecideBranch[];
  elsePort: string;
  /** Fluxo aleatório para o modo "chance". */
  stream?: number;
}

/** Registar uma estatística definida pelo utilizador. */
export interface RecordBlock extends BlockBase {
  type: 'record';
  statistic: string;
  /** "timeInSystem" regista TNOW - createTime; "count" conta passagens. */
  kind: 'timeInSystem' | 'count' | 'expression';
  expression?: string;
}

/** Eliminar a entidade (saída do sistema). Não tem saída. */
export interface DisposeBlock extends BlockBase {
  type: 'dispose';
}

export type Block =
  | CreateBlock
  | SeizeBlock
  | ReleaseBlock
  | DelayBlock
  | AssignBlock
  | DecideBlock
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
}

export interface Model {
  formatVersion: typeof MODEL_FORMAT_VERSION;
  name: string;
  description?: string;
  settings: SimulationSettings;
  resources: Resource[];
  variables: GlobalVariable[];
  attributes: AttributeDef[];
  blocks: Block[];
  connections: Connection[];
}

/** Porta de saída por omissão. */
export const DEFAULT_PORT = 'out';

/** Portas de saída de um bloco. */
export function outputPorts(block: Block): string[] {
  switch (block.type) {
    case 'dispose':
      return [];
    case 'decide':
      return [...block.branches.map((b) => b.port), block.elsePort];
    default:
      return [DEFAULT_PORT];
  }
}

/** Indica se o bloco recebe entidades. */
export function hasInput(block: Block): boolean {
  return block.type !== 'create';
}
