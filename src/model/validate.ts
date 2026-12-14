import {
  type Block,
  type Distribution,
  type Model,
  MODEL_FORMAT_VERSION,
  hasInput,
  inputPorts,
  matchPorts,
  outputPorts,
  processSeizes,
  processUsesResource,
  blockAllowedInMode,
  modelMode,
} from './types';
import { ExprError, collectRefs, parseExpr } from './expr';
import { flattenModel, validateSubmodels } from './submodels';
import { validateEventsModel } from './validateEvents';

/** Nome do tipo de bloco, para as mensagens. */
export const BLOCK_TYPE_LABEL = (t: string) => `"${t}"`;

export interface ValidationIssue {
  /** Bloco ou ligação em causa, para o editor poder destacá-lo. */
  ref?: string;
  message: string;
}

/** Nomes reservados que não podem ser usados para variáveis ou atributos. */
export const RESERVED_NAMES = ['TNOW', 'createTime', 'entityType'];

/** Valida os parâmetros de uma distribuição. Devolve as mensagens de erro. */
export function validateDistribution(d: Distribution): string[] {
  const errs: string[] = [];
  const finite = (v: unknown) => typeof v === 'number' && Number.isFinite(v);
  const need = (cond: boolean, msg: string) => {
    if (!cond) errs.push(msg);
  };
  switch (d.type) {
    case 'constant':
      need(finite(d.value) && d.value >= 0, 'constante deve ser um número ≥ 0');
      break;
    case 'uniform':
      need(finite(d.min) && finite(d.max) && d.min >= 0 && d.min <= d.max, 'uniforme exige 0 ≤ min ≤ max');
      break;
    case 'exponential':
      need(finite(d.mean) && d.mean > 0, 'exponencial exige média > 0');
      break;
    case 'normal':
    case 'lognormal':
      need(finite(d.mean) && finite(d.sd) && d.sd >= 0, `${d.type} exige desvio padrão ≥ 0`);
      if (d.type === 'lognormal') need(d.mean > 0, 'lognormal exige média > 0');
      break;
    case 'triangular':
      need(
        finite(d.min) && finite(d.mode) && finite(d.max) && d.min >= 0 && d.min <= d.mode && d.mode <= d.max && d.min < d.max,
        'triangular exige 0 ≤ min ≤ moda ≤ max e min < max',
      );
      break;
    case 'erlang':
      need(finite(d.mean) && d.mean > 0 && Number.isInteger(d.k) && d.k >= 1, 'erlang exige média > 0 e k inteiro ≥ 1');
      break;
    case 'weibull':
      need(finite(d.shape) && finite(d.scale) && d.shape > 0 && d.scale > 0, 'weibull exige forma e escala > 0');
      break;
    case 'discrete': {
      need(d.values.length > 0, 'discreta exige pelo menos um valor');
      const total = d.values.reduce((s, v) => s + v.prob, 0);
      need(d.values.every((v) => finite(v.value) && finite(v.prob) && v.prob >= 0), 'discreta: valores e probabilidades têm de ser números ≥ 0');
      need(Math.abs(total - 1) < 1e-9, `discreta: as probabilidades somam ${total}, deviam somar 1`);
      break;
    }
    case 'expression':
      need(d.expr.trim().length > 0, 'expressão vazia');
      break;
  }
  return errs;
}

function blockDistributions(b: Block): [string, Distribution][] {
  if (b.type === 'create') return [['tempo entre chegadas', b.interarrival]];
  if (b.type === 'delay' || b.type === 'process') return [['duração', b.duration]];
  return [];
}

/** Nome válido para usar em expressões (variáveis, atributos, filas, recursos). */
export const IDENTIFIER_RE = /^[A-Za-z_\u00C0-\u024F][A-Za-z0-9_\u00C0-\u024F]*$/;

/** Nome da fila de um bloco, se o bloco tiver fila. */
export function blockQueueName(b: Block): string | undefined {
  if (b.type === 'seize' || b.type === 'hold' || b.type === 'batch') return b.queueName;
  if (b.type === 'process' && processSeizes(b)) return b.queueName;
  return undefined;
}

/** Nomes de todas as filas de um bloco (o Sincronizar tem uma por entrada). */
export function blockQueueNames(b: Block): string[] {
  if (b.type === 'match') return matchPorts(b, 'in').map((_, i) => `${b.queueName}_${i + 1}`);
  const q = blockQueueName(b);
  return q === undefined ? [] : [q];
}

/**
 * Verifica a consistência estrutural do modelo: referências, parâmetros e
 * ligações do fluxograma. Não avalia expressões (isso cabe ao motor).
 */
export function validateModel(original: Model): ValidationIssue[] {
  // Os submodelos são só organização: valida-se o modelo achatado.
  const model = flattenModel(original);
  const issues: ValidationIssue[] = [...validateSubmodels(original)];
  const add = (message: string, ref?: string) => issues.push({ message, ref });

  if (model.formatVersion !== MODEL_FORMAT_VERSION) {
    add(`versão de formato ${model.formatVersion} não suportada (esperada ${MODEL_FORMAT_VERSION})`);
  }

  // --- Parâmetros da simulação
  const s = model.settings;
  if (!(s.runLength > 0)) add('a duração da simulação tem de ser > 0');
  if (!(s.warmUp >= 0 && s.warmUp < s.runLength)) add('o warm-up tem de estar entre 0 e a duração da simulação');
  if (!(Number.isInteger(s.replications) && s.replications >= 1)) add('o número de replicações tem de ser um inteiro ≥ 1');
  if (!(s.confidenceLevel > 0 && s.confidenceLevel < 1)) add('o nível de confiança tem de estar entre 0 e 1');

  if (modelMode(model) === 'events') return validateEventsModel(model, issues);
  for (const b of model.blocks) {
    if (!blockAllowedInMode(b.type, 'process')) add(`bloco "${b.name}": este bloco só existe no modo Planeamento de Acontecimentos`, b.id);
  }

  // --- Nomes únicos
  const checkUnique = (items: string[], what: string) => {
    const seen = new Set<string>();
    for (const it of items) {
      if (seen.has(it)) add(`${what} repetido: "${it}"`, it);
      seen.add(it);
    }
    return seen;
  };
  const blockIds = checkUnique(model.blocks.map((b) => b.id), 'id de bloco');
  {
    const seen = new Map<string, string>();
    for (const b of model.blocks) {
      const key = b.name.trim().toLowerCase();
      if (!key) add('há um bloco sem nome', b.id);
      else if (seen.has(key)) add(`nome de bloco repetido: "${b.name}"`, b.id);
      seen.set(key, b.id);
    }
  }
  checkUnique(model.connections.map((c) => c.id), 'id de ligação');
  const resources = new Map(model.resources.map((r) => [r.id, r]));
  checkUnique(model.resources.map((r) => r.id), 'id de recurso');
  const variables = checkUnique(model.variables.map((v) => v.name), 'variável');
  const attributes = checkUnique(model.attributes.map((a) => a.name), 'atributo');
  for (const n of [...variables, ...attributes]) {
    if (RESERVED_NAMES.includes(n)) add(`"${n}" é um nome reservado`);
    if (variables.has(n) && attributes.has(n)) add(`"${n}" está declarado como variável e como atributo`);
  }
  for (const n of [...variables, ...attributes]) {
    if (!IDENTIFIER_RE.test(n)) add(`"${n}" não é um nome válido (use letras, números e _, sem espaços)`);
  }
  for (const r of model.resources) {
    if (!IDENTIFIER_RE.test(r.id)) add(`recurso "${r.name}": o identificador "${r.id}" tem de ser letras, números e _`, r.id);
    if (!(Number.isInteger(r.capacity) && r.capacity >= 1)) add(`recurso "${r.name}": capacidade tem de ser um inteiro ≥ 1`, r.id);
  }

  // --- Filas (uma por bloco que ocupa recursos)
  const queues = new Set<string>();
  for (const b of model.blocks) for (const q of blockQueueNames(b)) {
    if (queues.has(q)) add(`há dois blocos com fila chamada "${q}": dê nomes diferentes aos blocos`, b.id);
    queues.add(q);
  }

  // --- Expressões
  const knownNames = new Set([...variables, ...attributes, ...RESERVED_NAMES]);
  const checkExpr = (src: string | undefined, where: string, ref: string) => {
    if (!src?.trim()) return;
    try {
      const refs = collectRefs(parseExpr(src));
      for (const n of refs.names) if (!knownNames.has(n)) add(`${where}: "${n}" não é uma variável nem um atributo declarado`, ref);
      for (const q of refs.queues) if (!queues.has(q)) add(`${where}: a fila "${q}" não existe`, ref);
      for (const r of refs.resources) if (!resources.has(r)) add(`${where}: o recurso "${r}" não existe`, ref);
    } catch (e) {
      if (e instanceof ExprError) add(`${where}: erro na expressão "${src}" (${e.message})`, ref);
      else throw e;
    }
  };

  // --- Blocos
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  if (!model.blocks.some((b) => b.type === 'create')) add('o modelo precisa de pelo menos um bloco "Criar"');

  for (const b of model.blocks) {
    const where = `bloco "${b.name}"`;
    for (const [label, d] of blockDistributions(b)) {
      for (const e of validateDistribution(d)) add(`${where}, ${label}: ${e}`, b.id);
      if (d.type === 'expression') checkExpr(d.expr, `${where}, ${label}`, b.id);
    }
    switch (b.type) {
      case 'create':
        if (!(b.firstArrival >= 0)) add(`${where}: primeira chegada tem de ser ≥ 0`, b.id);
        if (b.batchSize !== undefined && !(Number.isInteger(b.batchSize) && b.batchSize >= 1))
          add(`${where}: tamanho do lote tem de ser um inteiro ≥ 1`, b.id);
        break;
      case 'process': {
        if (!processUsesResource(b)) break;
        const r = b.resourceId ? resources.get(b.resourceId) : undefined;
        if (!r) add(`${where}: escolha um recurso`, b.id);
        else if (!(Number.isInteger(b.quantity) && b.quantity >= 1 && b.quantity <= r.capacity))
          add(`${where}: quantidade tem de estar entre 1 e a capacidade de "${r.name}" (${r.capacity})`, b.id);
        if (processSeizes(b) && (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute')) {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(`${where}: a disciplina por atributo exige um atributo declarado`, b.id);
        }
        break;
      }
      case 'seize':
      case 'release': {
        const r = resources.get(b.resourceId);
        if (!r) add(`${where}: recurso "${b.resourceId}" não existe`, b.id);
        else if (!(Number.isInteger(b.quantity) && b.quantity >= 1 && b.quantity <= r.capacity))
          add(`${where}: quantidade tem de estar entre 1 e a capacidade de "${r.name}" (${r.capacity})`, b.id);
        if (b.type === 'seize' && (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute')) {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(`${where}: a disciplina por atributo exige um atributo declarado`, b.id);
        }
        break;
      }
      case 'assign':
        if (b.assignments.length === 0) add(`${where}: sem atribuições`, b.id);
        for (const a of b.assignments) {
          const declared = a.target === 'variable' ? variables : attributes;
          if (!declared.has(a.name))
            add(`${where}: ${a.target === 'variable' ? 'variável' : 'atributo'} "${a.name}" não está declarado`, b.id);
          if (!a.expression.trim()) add(`${where}: expressão vazia para "${a.name}"`, b.id);
          else checkExpr(a.expression, where, b.id);
        }
        break;
      case 'decide': {
        const ports = outputPorts(b);
        if (new Set(ports).size !== ports.length) add(`${where}: portas de saída repetidas`, b.id);
        if (b.branches.length === 0) add(`${where}: precisa de pelo menos um ramo além do "senão"`, b.id);
        if (b.mode === 'chance') {
          const total = b.branches.reduce((acc, br) => acc + (br.probability ?? NaN), 0);
          if (!(total >= 0 && total <= 1 + 1e-9)) add(`${where}: as probabilidades têm de somar no máximo 1`, b.id);
        } else if (b.branches.some((br) => !br.condition?.trim())) {
          add(`${where}: todos os ramos precisam de uma condição`, b.id);
        } else {
          for (const br of b.branches) checkExpr(br.condition, `${where}, ramo "${br.label}"`, b.id);
        }
        break;
      }
      case 'hold':
        if (b.mode === 'signal') {
          if (!b.signal?.trim()) add(`${where}: falta o código do sinal`, b.id);
          else checkExpr(b.signal, `${where}, sinal`, b.id);
        } else if (b.mode === 'time') {
          if (!b.maxWait?.trim()) add(`${where}: falta o tempo máximo de espera`, b.id);
          else checkExpr(b.maxWait, `${where}, tempo máximo de espera`, b.id);
        } else {
          if (!b.condition.trim()) add(`${where}: falta a condição para deixar passar`, b.id);
          else checkExpr(b.condition, where, b.id);
        }
        if (b.mode !== 'signal') {
          if (b.releaseCount !== undefined && !b.releaseCount.trim()) add(`${where}: falta o número de entidades a libertar`, b.id);
          else checkExpr(b.releaseCount, `${where}, entidades a libertar`, b.id);
        }
        if (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute') {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(`${where}: a disciplina por atributo exige um atributo declarado`, b.id);
        }
        break;
      case 'signal':
        if (!b.signal.trim()) add(`${where}: falta o código do sinal`, b.id);
        else checkExpr(b.signal, `${where}, sinal`, b.id);
        checkExpr(b.limit, `${where}, limite`, b.id);
        if (!model.blocks.some((x) => (x.type === 'hold' && x.mode === 'signal') || (x.type === 'batch' && x.early && !!x.earlySignal?.trim()))) add(`${where}: não há nenhum bloco Reter ou Juntar à espera de sinal`, b.id);
        break;
      case 'batch':
        if (!b.size.trim()) add(`${where}: falta o tamanho do lote`, b.id);
        else checkExpr(b.size, `${where}, tamanho do lote`, b.id);
        if (b.groupBy === 'attribute' && !(b.attribute && attributes.has(b.attribute))) add(`${where}: escolha o atributo que as entidades têm de ter igual`, b.id);
        if (b.early) {
          if (!b.earlyCondition?.trim() && !b.earlySignal?.trim() && !b.maxWait?.trim())
            add(`${where}: indique uma condição, um sinal ou um tempo máximo de espera para formar o lote mais cedo`, b.id);
          checkExpr(b.earlyCondition, `${where}, condição`, b.id);
          checkExpr(b.earlySignal, `${where}, sinal`, b.id);
          checkExpr(b.maxWait, `${where}, tempo máximo de espera`, b.id);
          if (b.earlySignal?.trim() && !model.blocks.some((x) => x.type === 'signal')) add(`${where}: não há nenhum bloco Sinal que envie o sinal`, b.id);
        }
        if (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute') {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(`${where}: a disciplina por atributo exige um atributo declarado`, b.id);
        }
        break;
      case 'separate':
        if (b.mode === 'duplicate') {
          if (!b.copies?.trim()) add(`${where}: falta o número de cópias`, b.id);
          else checkExpr(b.copies, `${where}, cópias`, b.id);
        } else if (!model.blocks.some((x) => (x.type === 'batch' && x.temporary) || (x.type === 'match' && x.group && x.groupTemporary !== false))) add(`${where}: não há nenhum bloco Juntar ou Sincronizar com grupo temporário`, b.id);
        break;
      case 'match':
        if (!(Number.isInteger(b.inputs) && b.inputs >= 2 && b.inputs <= 5)) add(`${where}: o número de entradas tem de estar entre 2 e 5`, b.id);
        if (b.matchBy === 'attribute' && !(b.attribute && attributes.has(b.attribute))) add(`${where}: escolha o atributo que as entidades têm de ter igual`, b.id);
        break;
      case 'record':
        if (!b.statistic.trim()) add(`${where}: falta o nome da estatística`, b.id);
        if (b.kind === 'interval' && !(b.since === 'createTime' || (b.since && (attributes.has(b.since) || variables.has(b.since)))))
          add(`${where}: escolha o atributo ou variável com o instante de referência`, b.id);
        if (b.kind === 'expression' && !b.expression?.trim()) add(`${where}: falta a expressão`, b.id);
        if (b.kind === 'expression') checkExpr(b.expression, where, b.id);
        break;
    }
  }

  // --- Estatísticas contínuas
  const tsNames = new Set<string>();
  for (const t of model.timeStatistics ?? []) {
    if (!t.name.trim()) add('estatística contínua sem nome');
    if (tsNames.has(t.name)) add(`estatística contínua repetida: "${t.name}"`);
    tsNames.add(t.name);
    if (!t.expression.trim()) add(`estatística contínua "${t.name}": falta a expressão`);
    else checkExpr(t.expression, `estatística contínua "${t.name}"`, `ts:${t.name}`);
  }

  // --- Ligações
  const used = new Set<string>();
  const inUsed = new Set<string>();
  const next = new Map<string, string[]>();
  for (const c of model.connections) {
    const from = blocks.get(c.from);
    const to = blocks.get(c.to);
    if (!from || !to) {
      add(`ligação "${c.id}" refere um bloco inexistente`, c.id);
      continue;
    }
    if (!outputPorts(from).includes(c.fromPort)) add(`ligação "${c.id}": "${from.name}" não tem a saída "${c.fromPort}"`, c.id);
    if (!hasInput(to)) add(`ligação "${c.id}": "${to.name}" não pode receber entidades`, c.id);
    const ins = inputPorts(to);
    if (ins.length && !(c.toPort && ins.includes(c.toPort))) add(`ligação "${c.id}": escolha a entrada de "${to.name}"`, c.id);
    if (c.toPort) inUsed.add(`${c.to}:${c.toPort}`);
    const key = `${c.from}:${c.fromPort}`;
    if (used.has(key)) add(`"${from.name}": a saída "${c.fromPort}" tem mais de uma ligação`, c.from);
    used.add(key);
    next.set(c.from, [...(next.get(c.from) ?? []), c.to]);
  }
  for (const b of model.blocks) {
    for (const p of outputPorts(b)) {
      if (!used.has(`${b.id}:${p}`)) add(`"${b.name}": a saída "${p}" não está ligada`, b.id);
    }
    for (const p of inputPorts(b)) {
      if (!inUsed.has(`${b.id}:${p}`)) add(`"${b.name}": a entrada ${p.slice(2)} não está ligada`, b.id);
    }
  }

  // --- Alcançabilidade: todos os blocos devem ser alcançáveis a partir de um "Criar"
  const reached = new Set<string>();
  const stack = model.blocks.filter((b) => b.type === 'create').map((b) => b.id);
  while (stack.length) {
    const id = stack.pop()!;
    if (reached.has(id)) continue;
    reached.add(id);
    stack.push(...(next.get(id) ?? []));
  }
  for (const id of blockIds) {
    if (!reached.has(id)) add(`"${blocks.get(id)!.name}" não é alcançável a partir de nenhum bloco "Criar"`, id);
  }

  return issues;
}
