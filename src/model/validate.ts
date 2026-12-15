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
import { ExprError, collectRefs, exprForDisplay, parseExpr } from './expr';
import { flattenModel, validateSubmodels } from './submodels';
import { validateEventsModel } from './validateEvents';
import { tr } from '../i18n';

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
      need(finite(d.value) && d.value >= 0, tr('constante deve ser um número ≥ 0', 'constant must be a number ≥ 0'));
      break;
    case 'uniform':
      need(finite(d.min) && finite(d.max) && d.min >= 0 && d.min <= d.max, tr('uniforme exige 0 ≤ min ≤ max', 'uniform requires 0 ≤ min ≤ max'));
      break;
    case 'exponential':
      need(finite(d.mean) && d.mean > 0, tr('exponencial exige média > 0', 'exponential requires mean > 0'));
      break;
    case 'normal':
    case 'lognormal':
      need(finite(d.mean) && finite(d.sd) && d.sd >= 0, tr(`${d.type} exige desvio padrão ≥ 0`, `${d.type} requires standard deviation ≥ 0`));
      if (d.type === 'lognormal') need(d.mean > 0, tr('lognormal exige média > 0', 'lognormal requires mean > 0'));
      break;
    case 'triangular':
      need(
        finite(d.min) && finite(d.mode) && finite(d.max) && d.min >= 0 && d.min <= d.mode && d.mode <= d.max && d.min < d.max,
        tr('triangular exige 0 ≤ min ≤ moda ≤ max e min < max', 'triangular requires 0 ≤ min ≤ mode ≤ max and min < max'),
      );
      break;
    case 'erlang':
      need(finite(d.mean) && d.mean > 0 && Number.isInteger(d.k) && d.k >= 1, tr('erlang exige média > 0 e k inteiro ≥ 1', 'erlang requires mean > 0 and integer k ≥ 1'));
      break;
    case 'weibull':
      need(finite(d.shape) && finite(d.scale) && d.shape > 0 && d.scale > 0, tr('weibull exige forma e escala > 0', 'weibull requires shape and scale > 0'));
      break;
    case 'discrete': {
      need(d.values.length > 0, tr('discreta exige pelo menos um valor', 'discrete requires at least one value'));
      const total = d.values.reduce((s, v) => s + v.prob, 0);
      need(d.values.every((v) => finite(v.value) && finite(v.prob) && v.prob >= 0), tr('discreta: valores e probabilidades têm de ser números ≥ 0', 'discrete: values and probabilities must be numbers ≥ 0'));
      need(Math.abs(total - 1) < 1e-9, tr(`discreta: as probabilidades somam ${total}, deviam somar 1`, `discrete: the probabilities add up to ${total}, they should add up to 1`));
      break;
    }
    case 'expression':
      need(d.expr.trim().length > 0, tr('expressão vazia', 'empty expression'));
      break;
  }
  return errs;
}

function blockDistributions(b: Block): [string, Distribution][] {
  if (b.type === 'create') return [[tr('tempo entre chegadas', 'time between arrivals'), b.interarrival]];
  if (b.type === 'delay' || b.type === 'process') return [[tr('duração', 'duration'), b.duration]];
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
    add(tr(`versão de formato ${model.formatVersion} não suportada (esperada ${MODEL_FORMAT_VERSION})`, `format version ${model.formatVersion} not supported (expected ${MODEL_FORMAT_VERSION})`));
  }

  // --- Parâmetros da simulação
  const s = model.settings;
  if (!(s.runLength > 0)) add(tr('a duração da simulação tem de ser > 0', 'the simulation length must be > 0'));
  if (!(s.warmUp >= 0 && s.warmUp < s.runLength)) add(tr('o warm-up tem de estar entre 0 e a duração da simulação', 'the warm-up must be between 0 and the simulation length'));
  if (!(Number.isInteger(s.replications) && s.replications >= 1)) add(tr('o número de replicações tem de ser um inteiro ≥ 1', 'the number of replications must be an integer ≥ 1'));
  if (!(s.confidenceLevel > 0 && s.confidenceLevel < 1)) add(tr('o nível de confiança tem de estar entre 0 e 1', 'the confidence level must be between 0 and 1'));

  if (modelMode(model) === 'events') return validateEventsModel(model, issues);
  for (const b of model.blocks) {
    if (!blockAllowedInMode(b.type, 'process')) add(tr(`bloco "${b.name}": este bloco só existe no modo Planeamento de Acontecimentos`, `block "${b.name}": this block only exists in Event Scheduling mode`), b.id);
  }

  // --- Nomes únicos
  const checkUnique = (items: string[], what: string) => {
    const seen = new Set<string>();
    for (const it of items) {
      if (seen.has(it)) add(tr(`${what} repetido: "${it}"`, `duplicate ${what}: "${it}"`), it);
      seen.add(it);
    }
    return seen;
  };
  const blockIds = checkUnique(model.blocks.map((b) => b.id), tr('id de bloco', 'block id'));
  {
    const seen = new Map<string, string>();
    for (const b of model.blocks) {
      const key = b.name.trim().toLowerCase();
      if (!key) add(tr('há um bloco sem nome', 'there is a block without a name'), b.id);
      else if (seen.has(key)) add(tr(`nome de bloco repetido: "${b.name}"`, `duplicate block name: "${b.name}"`), b.id);
      seen.set(key, b.id);
    }
  }
  checkUnique(model.connections.map((c) => c.id), tr('id de ligação', 'connection id'));
  const resources = new Map(model.resources.map((r) => [r.id, r]));
  checkUnique(model.resources.map((r) => r.id), tr('id de recurso', 'resource id'));
  const variables = checkUnique(model.variables.map((v) => v.name), tr('variável', 'variable'));
  const attributes = checkUnique(model.attributes.map((a) => a.name), tr('atributo', 'attribute'));
  for (const n of [...variables, ...attributes]) {
    if (RESERVED_NAMES.includes(n)) add(tr(`"${n}" é um nome reservado`, `"${n}" is a reserved name`));
    if (variables.has(n) && attributes.has(n)) add(tr(`"${n}" está declarado como variável e como atributo`, `"${n}" is declared both as a variable and as an attribute`));
  }
  for (const n of [...variables, ...attributes]) {
    if (!IDENTIFIER_RE.test(n)) add(tr(`"${n}" não é um nome válido (use letras, números e _, sem espaços)`, `"${n}" is not a valid name (use letters, digits and _, no spaces)`));
  }
  for (const r of model.resources) {
    if (!IDENTIFIER_RE.test(r.id)) add(tr(`recurso "${r.name}": o identificador "${r.id}" tem de ser letras, números e _`, `resource "${r.name}": the identifier "${r.id}" must be letters, digits and _`), r.id);
    if (!(Number.isInteger(r.capacity) && r.capacity >= 1)) add(tr(`recurso "${r.name}": capacidade tem de ser um inteiro ≥ 1`, `resource "${r.name}": capacity must be an integer ≥ 1`), r.id);
  }

  // --- Filas (uma por bloco que ocupa recursos)
  const queues = new Set<string>();
  for (const b of model.blocks) for (const q of blockQueueNames(b)) {
    if (queues.has(q)) add(tr(`há dois blocos com fila chamada "${q}": dê nomes diferentes aos blocos`, `two blocks have a queue called "${q}": give the blocks different names`), b.id);
    queues.add(q);
  }

  // --- Expressões
  const knownNames = new Set([...variables, ...attributes, ...RESERVED_NAMES]);
  const checkExpr = (src: string | undefined, where: string, ref: string) => {
    if (!src?.trim()) return;
    try {
      const refs = collectRefs(parseExpr(src));
      for (const n of refs.names) if (!knownNames.has(n)) add(tr(`${where}: "${n}" não é uma variável nem um atributo declarado`, `${where}: "${n}" is not a declared variable or attribute`), ref);
      for (const q of refs.queues) if (!queues.has(q)) add(tr(`${where}: a fila "${q}" não existe`, `${where}: the queue "${q}" does not exist`), ref);
      for (const r of refs.resources) if (!resources.has(r)) add(tr(`${where}: o recurso "${r}" não existe`, `${where}: the resource "${r}" does not exist`), ref);
    } catch (e) {
      if (e instanceof ExprError) add(tr(`${where}: erro na expressão "${src}" (${e.message})`, `${where}: error in expression "${exprForDisplay(src)}" (${e.message})`), ref);
      else throw e;
    }
  };

  // --- Blocos
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  if (!model.blocks.some((b) => b.type === 'create')) add(tr('o modelo precisa de pelo menos um bloco "Criar"', 'the model needs at least one "Create" block'));

  for (const b of model.blocks) {
    const where = tr(`bloco "${b.name}"`, `block "${b.name}"`);
    for (const [label, d] of blockDistributions(b)) {
      for (const e of validateDistribution(d)) add(`${where}, ${label}: ${e}`, b.id);
      if (d.type === 'expression') checkExpr(d.expr, `${where}, ${label}`, b.id);
    }
    switch (b.type) {
      case 'create':
        if (!(b.firstArrival >= 0)) add(tr(`${where}: primeira chegada tem de ser ≥ 0`, `${where}: first arrival must be ≥ 0`), b.id);
        if (b.batchSize !== undefined && !(Number.isInteger(b.batchSize) && b.batchSize >= 1))
          add(tr(`${where}: tamanho do lote tem de ser um inteiro ≥ 1`, `${where}: batch size must be an integer ≥ 1`), b.id);
        break;
      case 'process': {
        if (!processUsesResource(b)) break;
        const r = b.resourceId ? resources.get(b.resourceId) : undefined;
        if (!r) add(tr(`${where}: escolha um recurso`, `${where}: choose a resource`), b.id);
        else if (!(Number.isInteger(b.quantity) && b.quantity >= 1 && b.quantity <= r.capacity))
          add(tr(`${where}: quantidade tem de estar entre 1 e a capacidade de "${r.name}" (${r.capacity})`, `${where}: quantity must be between 1 and the capacity of "${r.name}" (${r.capacity})`), b.id);
        if (processSeizes(b) && (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute')) {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(tr(`${where}: a disciplina por atributo exige um atributo declarado`, `${where}: an attribute-based discipline requires a declared attribute`), b.id);
        }
        break;
      }
      case 'seize':
      case 'release': {
        const r = resources.get(b.resourceId);
        if (!r) add(tr(`${where}: recurso "${b.resourceId}" não existe`, `${where}: resource "${b.resourceId}" does not exist`), b.id);
        else if (!(Number.isInteger(b.quantity) && b.quantity >= 1 && b.quantity <= r.capacity))
          add(tr(`${where}: quantidade tem de estar entre 1 e a capacidade de "${r.name}" (${r.capacity})`, `${where}: quantity must be between 1 and the capacity of "${r.name}" (${r.capacity})`), b.id);
        if (b.type === 'seize' && (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute')) {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(tr(`${where}: a disciplina por atributo exige um atributo declarado`, `${where}: an attribute-based discipline requires a declared attribute`), b.id);
        }
        break;
      }
      case 'assign':
        if (b.assignments.length === 0) add(tr(`${where}: sem atribuições`, `${where}: no assignments`), b.id);
        for (const a of b.assignments) {
          const declared = a.target === 'variable' ? variables : attributes;
          if (!declared.has(a.name))
            add(tr(`${where}: ${a.target === 'variable' ? tr('variável', 'variable') : tr('atributo', 'attribute')} "${a.name}" não está declarado`, `${where}: ${a.target === 'variable' ? 'variable' : 'attribute'} "${a.name}" is not declared`), b.id);
          if (!a.expression.trim()) add(tr(`${where}: expressão vazia para "${a.name}"`, `${where}: empty expression for "${a.name}"`), b.id);
          else checkExpr(a.expression, where, b.id);
        }
        break;
      case 'decide': {
        const ports = outputPorts(b);
        if (new Set(ports).size !== ports.length) add(tr(`${where}: portas de saída repetidas`, `${where}: duplicate exit ports`), b.id);
        if (b.branches.length === 0) add(tr(`${where}: precisa de pelo menos um ramo além do "senão"`, `${where}: needs at least one branch besides "else"`), b.id);
        if (b.mode === 'chance') {
          const total = b.branches.reduce((acc, br) => acc + (br.probability ?? NaN), 0);
          if (!(total >= 0 && total <= 1 + 1e-9)) add(tr(`${where}: as probabilidades têm de somar no máximo 1`, `${where}: the probabilities must add up to at most 1`), b.id);
        } else if (b.branches.some((br) => !br.condition?.trim())) {
          add(tr(`${where}: todos os ramos precisam de uma condição`, `${where}: every branch needs a condition`), b.id);
        } else {
          for (const br of b.branches) checkExpr(br.condition, tr(`${where}, ramo "${br.label}"`, `${where}, branch "${br.label}"`), b.id);
        }
        break;
      }
      case 'hold':
        if (b.mode === 'signal') {
          if (!b.signal?.trim()) add(tr(`${where}: falta o código do sinal`, `${where}: the signal code is missing`), b.id);
          else checkExpr(b.signal, `${where}, sinal`, b.id);
        } else if (b.mode === 'time') {
          if (!b.maxWait?.trim()) add(tr(`${where}: falta o tempo máximo de espera`, `${where}: the max wait time is missing`), b.id);
          else checkExpr(b.maxWait, tr(`${where}, tempo máximo de espera`, `${where}, max wait time`), b.id);
        } else {
          if (!b.condition.trim()) add(tr(`${where}: falta a condição para deixar passar`, `${where}: the release condition is missing`), b.id);
          else checkExpr(b.condition, where, b.id);
        }
        if (b.mode !== 'signal') {
          if (b.releaseCount !== undefined && !b.releaseCount.trim()) add(tr(`${where}: falta o número de entidades a libertar`, `${where}: the number of entities to release is missing`), b.id);
          else checkExpr(b.releaseCount, tr(`${where}, entidades a libertar`, `${where}, entities to release`), b.id);
        }
        if (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute') {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(tr(`${where}: a disciplina por atributo exige um atributo declarado`, `${where}: an attribute-based discipline requires a declared attribute`), b.id);
        }
        break;
      case 'signal':
        if (!b.signal.trim()) add(tr(`${where}: falta o código do sinal`, `${where}: the signal code is missing`), b.id);
        else checkExpr(b.signal, `${where}, sinal`, b.id);
        checkExpr(b.limit, `${where}, limite`, b.id);
        if (!model.blocks.some((x) => (x.type === 'hold' && x.mode === 'signal') || (x.type === 'batch' && x.early && !!x.earlySignal?.trim()))) add(tr(`${where}: não há nenhum bloco Reter ou Juntar à espera de sinal`, `${where}: there is no Hold or Batch block waiting for a signal`), b.id);
        break;
      case 'batch':
        if (!b.size.trim()) add(tr(`${where}: falta o tamanho do lote`, `${where}: the batch size is missing`), b.id);
        else checkExpr(b.size, tr(`${where}, tamanho do lote`, `${where}, batch size`), b.id);
        if (b.groupBy === 'attribute' && !(b.attribute && attributes.has(b.attribute))) add(tr(`${where}: escolha o atributo que as entidades têm de ter igual`, `${where}: choose the attribute the entities must share`), b.id);
        if (b.early) {
          if (!b.earlyCondition?.trim() && !b.earlySignal?.trim() && !b.maxWait?.trim())
            add(tr(`${where}: indique uma condição, um sinal ou um tempo máximo de espera para formar o lote mais cedo`, `${where}: give a condition, a signal or a max wait time to form the batch early`), b.id);
          checkExpr(b.earlyCondition, tr(`${where}, condição`, `${where}, condition`), b.id);
          checkExpr(b.earlySignal, tr(`${where}, sinal`, `${where}, signal`), b.id);
          checkExpr(b.maxWait, tr(`${where}, tempo máximo de espera`, `${where}, max wait time`), b.id);
          if (b.earlySignal?.trim() && !model.blocks.some((x) => x.type === 'signal')) add(tr(`${where}: não há nenhum bloco Sinal que envie o sinal`, `${where}: there is no Signal block sending the signal`), b.id);
        }
        if (b.queueDiscipline === 'lowestAttribute' || b.queueDiscipline === 'highestAttribute') {
          if (!b.priorityAttribute || !attributes.has(b.priorityAttribute))
            add(tr(`${where}: a disciplina por atributo exige um atributo declarado`, `${where}: an attribute-based discipline requires a declared attribute`), b.id);
        }
        break;
      case 'separate':
        if (b.mode === 'duplicate') {
          if (!b.copies?.trim()) add(tr(`${where}: falta o número de cópias`, `${where}: the number of copies is missing`), b.id);
          else checkExpr(b.copies, tr(`${where}, cópias`, `${where}, copies`), b.id);
        } else if (!model.blocks.some((x) => (x.type === 'batch' && x.temporary) || (x.type === 'match' && x.group && x.groupTemporary !== false))) add(tr(`${where}: não há nenhum bloco Juntar ou Sincronizar com grupo temporário`, `${where}: there is no Batch or Match block with a temporary group`), b.id);
        break;
      case 'match':
        if (!(Number.isInteger(b.inputs) && b.inputs >= 2 && b.inputs <= 5)) add(tr(`${where}: o número de entradas tem de estar entre 2 e 5`, `${where}: the number of inputs must be between 2 and 5`), b.id);
        if (b.matchBy === 'attribute' && !(b.attribute && attributes.has(b.attribute))) add(tr(`${where}: escolha o atributo que as entidades têm de ter igual`, `${where}: choose the attribute the entities must share`), b.id);
        break;
      case 'record':
        if (!b.statistic.trim()) add(tr(`${where}: falta o nome da estatística`, `${where}: the statistic name is missing`), b.id);
        if (b.kind === 'interval' && !(b.since === 'createTime' || (b.since && (attributes.has(b.since) || variables.has(b.since)))))
          add(tr(`${where}: escolha o atributo ou variável com o instante de referência`, `${where}: choose the attribute or variable holding the reference time`), b.id);
        if (b.kind === 'expression' && !b.expression?.trim()) add(tr(`${where}: falta a expressão`, `${where}: the expression is missing`), b.id);
        if (b.kind === 'expression') checkExpr(b.expression, where, b.id);
        break;
    }
  }

  // --- Estatísticas contínuas
  const tsNames = new Set<string>();
  for (const t of model.timeStatistics ?? []) {
    if (!t.name.trim()) add(tr('estatística contínua sem nome', 'continuous statistic without a name'));
    if (tsNames.has(t.name)) add(tr(`estatística contínua repetida: "${t.name}"`, `duplicate continuous statistic: "${t.name}"`));
    tsNames.add(t.name);
    if (!t.expression.trim()) add(tr(`estatística contínua "${t.name}": falta a expressão`, `continuous statistic "${t.name}": the expression is missing`));
    else checkExpr(t.expression, tr(`estatística contínua "${t.name}"`, `continuous statistic "${t.name}"`), `ts:${t.name}`);
  }

  // --- Ligações
  const used = new Set<string>();
  const inUsed = new Set<string>();
  const next = new Map<string, string[]>();
  for (const c of model.connections) {
    const from = blocks.get(c.from);
    const to = blocks.get(c.to);
    if (!from || !to) {
      add(tr(`ligação "${c.id}" refere um bloco inexistente`, `connection "${c.id}" refers to a block that does not exist`), c.id);
      continue;
    }
    if (!outputPorts(from).includes(c.fromPort)) add(tr(`ligação "${c.id}": "${from.name}" não tem a saída "${c.fromPort}"`, `connection "${c.id}": "${from.name}" has no exit "${c.fromPort}"`), c.id);
    if (!hasInput(to)) add(tr(`ligação "${c.id}": "${to.name}" não pode receber entidades`, `connection "${c.id}": "${to.name}" cannot receive entities`), c.id);
    const ins = inputPorts(to);
    if (ins.length && !(c.toPort && ins.includes(c.toPort))) add(tr(`ligação "${c.id}": escolha a entrada de "${to.name}"`, `connection "${c.id}": choose the input of "${to.name}"`), c.id);
    if (c.toPort) inUsed.add(`${c.to}:${c.toPort}`);
    const key = `${c.from}:${c.fromPort}`;
    if (used.has(key)) add(tr(`"${from.name}": a saída "${c.fromPort}" tem mais de uma ligação`, `"${from.name}": exit "${c.fromPort}" has more than one connection`), c.from);
    used.add(key);
    next.set(c.from, [...(next.get(c.from) ?? []), c.to]);
  }
  for (const b of model.blocks) {
    for (const p of outputPorts(b)) {
      if (!used.has(`${b.id}:${p}`)) add(tr(`"${b.name}": a saída "${p}" não está ligada`, `"${b.name}": exit "${p}" is not connected`), b.id);
    }
    for (const p of inputPorts(b)) {
      if (!inUsed.has(`${b.id}:${p}`)) add(tr(`"${b.name}": a entrada ${p.slice(2)} não está ligada`, `"${b.name}": input ${p.slice(2)} is not connected`), b.id);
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
    if (!reached.has(id)) add(tr(`"${blocks.get(id)!.name}" não é alcançável a partir de nenhum bloco "Criar"`, `"${blocks.get(id)!.name}" cannot be reached from any "Create" block`), id);
  }

  return issues;
}
