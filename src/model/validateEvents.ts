/**
 * Validação dos modelos do modo Planeamento de Acontecimentos.
 */
import type { Block, EntityRef, Model } from './types';
import { blockAllowedInMode, hasInput, outputPorts, routineOf } from './types';
import { ExprError, collectRefs, exprForDisplay, parseExpr } from './expr';
import { eventKey } from './events';
import { BLOCK_TYPE_LABEL, IDENTIFIER_RE, RESERVED_NAMES, validateDistribution, type ValidationIssue } from './validate';
import { tr } from '../i18n';

export function validateEventsModel(model: Model, issues: ValidationIssue[]): ValidationIssue[] {
  const add = (message: string, ref?: string) => issues.push({ message, ref });

  // --- Nomes
  const seenBlocks = new Map<string, string>();
  for (const b of model.blocks) {
    const key = b.name.trim().toLowerCase();
    if (!key) add(tr('há um bloco sem nome', 'there is a block without a name'), b.id);
    else if (seenBlocks.has(key)) add(tr(`nome de bloco repetido: "${b.name}"`, `duplicate block name: "${b.name}"`), b.id);
    seenBlocks.set(key, b.id);
  }
  const unique = (items: string[], what: string) => {
    const seen = new Set<string>();
    for (const it of items) {
      if (seen.has(it)) add(tr(`${what} repetido: "${it}"`, `duplicate ${what}: "${it}"`));
      seen.add(it);
    }
    return seen;
  };
  const variables = unique(model.variables.map((v) => v.name), tr('variável', 'variable'));
  const attributes = unique(model.attributes.map((a) => a.name), tr('atributo', 'attribute'));
  for (const n of [...variables, ...attributes]) {
    if (RESERVED_NAMES.includes(n)) add(tr(`"${n}" é um nome reservado`, `"${n}" is a reserved name`));
    if (variables.has(n) && attributes.has(n)) add(tr(`"${n}" está declarado como variável e como atributo`, `"${n}" is declared both as a variable and as an attribute`));
    if (!IDENTIFIER_RE.test(n)) add(tr(`"${n}" não é um nome válido (use letras, números e _, sem espaços)`, `"${n}" is not a valid name (use letters, digits and _, no spaces)`));
  }

  // --- Ficheiros
  const files = new Map((model.files ?? []).map((f) => [f.name, f]));
  unique((model.files ?? []).map((f) => f.name), tr('ficheiro', 'file'));
  for (const f of model.files ?? []) {
    if (!IDENTIFIER_RE.test(f.name)) add(tr(`ficheiro "${f.name}": o nome tem de ter só letras, números e _`, `file "${f.name}": the name may only have letters, digits and _`));
    if ((f.discipline === 'lowestAttribute' || f.discipline === 'highestAttribute') && !(f.priorityAttribute && attributes.has(f.priorityAttribute)))
      add(tr(`ficheiro "${f.name}": a disciplina por atributo exige um atributo declarado`, `file "${f.name}": an attribute-based discipline requires a declared attribute`));
    if (f.capacity && !variables.has(f.capacity)) add(tr(`ficheiro "${f.name}": a capacidade "${f.capacity}" não é uma variável declarada`, `file "${f.name}": the capacity "${f.capacity}" is not a declared variable`));
  }

  // --- Acontecimentos e rotinas
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const starts = model.blocks.filter((b) => b.type === 'evStart');
  if (starts.length === 0) add(tr('o modelo precisa de um bloco Início', 'the model needs a Start block'));
  if (starts.length > 1) for (const b of starts.slice(1)) add(tr('só pode haver um bloco Início', 'there can be only one Start block'), b.id);
  const events = new Map<string, string>();
  for (const b of model.blocks) {
    if (b.type !== 'evEvent') continue;
    const k = eventKey(b.name);
    if (events.has(k)) add(tr(`dois acontecimentos com o mesmo identificador "${k}": dê nomes diferentes`, `two events with the same identifier "${k}": give them different names`), b.id);
    events.set(k, b.id);
  }

  // --- Expressões
  const knownNames = new Set([...variables, ...attributes, ...RESERVED_NAMES]);
  const checkExpr = (src: string | undefined, where: string, ref: string) => {
    if (!src?.trim()) return;
    try {
      const refs = collectRefs(parseExpr(src));
      for (const n of refs.names) if (!knownNames.has(n)) add(tr(`${where}: "${n}" não é uma variável nem um atributo declarado`, `${where}: "${n}" is not a declared variable or attribute`), ref);
      for (const q of refs.queues) if (!files.has(q)) add(tr(`${where}: o ficheiro "${q}" não existe`, `${where}: the file "${q}" does not exist`), ref);
      for (const r of refs.resources) add(tr(`${where}: "${r}": neste modo não há recursos; use NEF(ficheiro de recursos) e a variável da capacidade`, `${where}: "${r}": there are no resource functions in this mode; use NQ(resource file) and the capacity variable`), ref);
      for (const e of refs.events ?? []) if (!events.has(e)) add(tr(`${where}: o acontecimento "${e}" não existe`, `${where}: the event "${e}" does not exist`), ref);
    } catch (e) {
      if (e instanceof ExprError) add(tr(`${where}: erro na expressão "${src}" (${e.message})`, `${where}: error in expression "${exprForDisplay(src)}" (${e.message})`), ref);
      else throw e;
    }
  };

  for (const b of model.blocks) {
    const where = tr(`bloco "${b.name}"`, `block "${b.name}"`);
    if (!blockAllowedInMode(b.type, 'events')) {
      add(tr(`${where}: o bloco ${BLOCK_TYPE_LABEL(b.type)} não existe no modo Planeamento de Acontecimentos`, `${where}: the ${BLOCK_TYPE_LABEL(b.type)} block does not exist in Event Scheduling mode`), b.id);
      continue;
    }
    const r = routineOf(b);
    const rb = r ? blocks.get(r) : undefined;
    if (!rb || (rb.type !== 'evStart' && rb.type !== 'evEvent')) add(tr(`${where}: não pertence a nenhuma rotina (Início ou Acontecimento)`, `${where}: does not belong to any routine (Start or Event)`), b.id);
    const fileRef = (name: string) => {
      if (!name) add(tr(`${where}: escolha o ficheiro`, `${where}: choose the file`), b.id);
      else if (!files.has(name)) add(tr(`${where}: o ficheiro "${name}" não existe`, `${where}: the file "${name}" does not exist`), b.id);
    };
    switch (b.type) {
      case 'evSchedule': {
        const target = blocks.get(b.eventId);
        if (!target || target.type !== 'evEvent') add(tr(`${where}: escolha o acontecimento a planear`, `${where}: choose the event to schedule`), b.id);
        for (const e of validateDistribution(b.delay)) add(tr(`${where}, atraso: ${e}`, `${where}, delay: ${e}`), b.id);
        if (b.delay.type === 'expression') checkExpr(b.delay.expr, tr(`${where}, atraso`, `${where}, delay`), b.id);
        if (b.entity !== 'new' && r && blocks.get(r)?.type === 'evStart' && b.entity === 'current')
          add(tr(`${where}: a rotina Início não tem entidade atual; use uma entidade nova`, `${where}: the Start routine has no current entity; use a new entity`), b.id);
        break;
      }
      case 'evInsert':
        fileRef(b.file);
        break;
      case 'evRemove':
        fileRef(b.file);
        break;
      case 'assign':
        if (b.assignments.length === 0) add(tr(`${where}: sem atribuições`, `${where}: no assignments`), b.id);
        for (const a of b.assignments) {
          const declared = a.target === 'variable' ? variables : attributes;
          if (!declared.has(a.name)) add(tr(`${where}: ${a.target === 'variable' ? 'variável' : 'atributo'} "${a.name}" não está declarado`, `${where}: ${a.target === 'variable' ? 'variable' : 'attribute'} "${a.name}" is not declared`), b.id);
          if (!a.expression.trim()) add(tr(`${where}: expressão vazia para "${a.name}"`, `${where}: empty expression for "${a.name}"`), b.id);
          else checkExpr(a.expression, where, b.id);
        }
        break;
      case 'decide':
        if (b.mode === 'queue' || b.mode === 'active') {
          const f = model.files?.find((x) => x.name === b.file);
          if (!b.file) add(tr(`${where}: escolha o ${b.mode === 'queue' ? 'ficheiro' : 'ficheiro de recursos'}`, `${where}: choose the ${b.mode === 'queue' ? 'file' : 'resource file'}`), b.id);
          else if (!f) add(tr(`${where}: o ficheiro "${b.file}" não existe`, `${where}: the file "${b.file}" does not exist`), b.id);
          else if (b.mode === 'active' && !f.capacity) add(tr(`${where}: "${b.file}" não é um ficheiro de recursos (não tem capacidade)`, `${where}: "${b.file}" is not a resource file (it has no capacity)`), b.id);
        }
        if (b.branches.length === 0) add(tr(`${where}: precisa de pelo menos um ramo além do "senão"`, `${where}: needs at least one branch besides "else"`), b.id);
        if (b.mode === 'chance') {
          const total = b.branches.reduce((acc, br) => acc + (br.probability ?? NaN), 0);
          if (!(total >= 0 && total <= 1 + 1e-9)) add(tr(`${where}: as probabilidades têm de somar no máximo 1`, `${where}: the probabilities must add up to at most 1`), b.id);
        } else if (b.branches.some((br) => !br.condition?.trim())) add(tr(`${where}: todos os ramos precisam de uma condição`, `${where}: every branch needs a condition`), b.id);
        else for (const br of b.branches) checkExpr(br.condition, tr(`${where}, ramo "${br.label}"`, `${where}, branch "${br.label}"`), b.id);
        break;
      case 'record':
        if (!b.statistic.trim()) add(tr(`${where}: falta o nome da estatística`, `${where}: the statistic name is missing`), b.id);
        if (b.kind === 'interval' && !(b.since === 'createTime' || (b.since && (attributes.has(b.since) || variables.has(b.since)))))
          add(tr(`${where}: escolha o atributo ou variável com o instante de referência`, `${where}: choose the attribute or variable holding the reference time`), b.id);
        if (b.kind === 'expression') {
          if (!b.expression?.trim()) add(tr(`${where}: falta a expressão`, `${where}: the expression is missing`), b.id);
          else checkExpr(b.expression, where, b.id);
        }
        break;
    }
  }

  for (const t of model.timeStatistics ?? []) {
    if (!t.expression.trim()) add(tr(`estatística contínua "${t.name}": falta a expressão`, `continuous statistic "${t.name}": the expression is missing`));
    else checkExpr(t.expression, tr(`estatística contínua "${t.name}"`, `continuous statistic "${t.name}"`), `ts:${t.name}`);
  }

  // --- Ligações: só dentro da mesma rotina; todas as saídas ligadas (a rotina termina num Terminar acontecimento).
  const used = new Set<string>();
  for (const c of model.connections) {
    const from = blocks.get(c.from);
    const to = blocks.get(c.to);
    if (!from || !to) { add(tr(`ligação "${c.id}" refere um bloco inexistente`, `connection "${c.id}" refers to a block that does not exist`), c.id); continue; }
    if (!outputPorts(from).includes(c.fromPort)) add(tr(`ligação "${c.id}": "${from.name}" não tem a saída "${c.fromPort}"`, `connection "${c.id}": "${from.name}" has no exit "${c.fromPort}"`), c.id);
    if (!hasInput(to)) add(tr(`ligação "${c.id}": "${to.name}" é o início de uma rotina e não pode receber ligações; use Planear acontecimento`, `connection "${c.id}": "${to.name}" is the start of a routine and cannot receive connections; use Schedule event`), c.id);
    if (routineOf(from) !== routineOf(to)) add(tr(`ligação "${c.id}": "${from.name}" e "${to.name}" estão em rotinas diferentes`, `connection "${c.id}": "${from.name}" and "${to.name}" are in different routines`), c.id);
    const key = `${c.from}:${c.fromPort}`;
    if (used.has(key)) add(tr(`"${from.name}": a saída "${c.fromPort}" tem mais de uma ligação`, `"${from.name}": exit "${c.fromPort}" has more than one connection`), c.from);
    used.add(key);
  }
  const hasIn = new Set(model.connections.map((c) => c.to));
  for (const b of model.blocks) {
    if (hasInput(b) && !hasIn.has(b.id)) add(tr(`"${b.name}" não tem nenhuma ligação de entrada`, `"${b.name}" has no incoming connection`), b.id);
    if (!blockAllowedInMode(b.type, 'events')) continue;
    for (const port of outputPorts(b)) {
      if (used.has(`${b.id}:${port}`)) continue;
      const label = b.type === 'decide' ? (port === b.elsePort ? tr('Senão', 'Else') : b.branches.find((br) => br.port === port)?.label ?? port) : '';
      add(tr(`"${b.name}": a saída${label ? ` "${label}"` : ''} não está ligada; termine a rotina com um bloco Terminar acontecimento`, `"${b.name}": the exit${label ? ` "${label}"` : ''} is not connected; end the routine with an End event block`), b.id);
    }
  }
  checkEntityPaths(model, add);
  return issues;
}

/**
 * Percorre cada rotina, caminho a caminho, e verifica o uso das duas entidades:
 * - a entidade retirada só existe depois de um Remover do ficheiro "a primeira";
 * - uma entidade já eliminada não pode voltar a ser planeada, inserida ou eliminada.
 * Os caminhos que se juntam levam todos os estados possíveis (análise de fluxo).
 */
function checkEntityPaths(model: Model, add: (message: string, ref?: string) => void) {
  // Estado: bit 1 = há entidade retirada; bit 2 = atual eliminada; bit 4 = retirada eliminada.
  const HAS_R = 1, CUR_GONE = 2, REM_GONE = 4;
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const next = new Map<string, string[]>();
  for (const c of model.connections) next.set(c.from, [...(next.get(c.from) ?? []), c.to]);
  const seen = new Map<string, Set<number>>();
  const reported = new Set<string>();
  const report = (b: Block, msg: string) => {
    const key = `${b.id}:${msg}`;
    if (reported.has(key)) return;
    reported.add(key);
    add(tr(`bloco "${b.name}": ${msg}`, `block "${b.name}": ${msg}`), b.id);
  };
  /** Entidade (atual/retirada) que o bloco usa para planear, inserir ou eliminar; e se lê os atributos dela. */
  const uses = (b: Block): { ref: EntityRef; strong: boolean } | null => {
    switch (b.type) {
      case 'evSchedule': return b.entity === 'new' ? null : { ref: b.entity, strong: true };
      case 'evInsert': return { ref: b.entity, strong: true };
      case 'evDispose': return { ref: b.entity, strong: true };
      case 'assign': case 'record': return { ref: b.entity ?? 'current', strong: false };
      case 'decide': return b.mode === 'chance' ? null : { ref: b.entity ?? 'current', strong: false };
      default: return null;
    }
  };
  const heads = model.blocks.filter((b) => b.type === 'evStart' || b.type === 'evEvent');
  for (const h of heads) {
    const work: [string, number][] = [[h.id, 0]];
    while (work.length) {
      const [id, st0] = work.pop()!;
      const b = blocks.get(id);
      if (!b) continue;
      const s = seen.get(id) ?? new Set<number>();
      if (s.has(st0)) continue;
      s.add(st0);
      seen.set(id, s);
      let st = st0;
      const u = uses(b);
      if (u?.ref === 'removed' && !(st & HAS_R)) {
        report(b, tr('usa a entidade retirada, mas neste caminho ainda nenhum Remover do ficheiro ("a primeira") retirou uma entidade', 'uses the removed entity, but on this path no Remove from file ("first") has removed an entity yet'));
      } else if (u?.strong && (u.ref === 'current' ? st & CUR_GONE : st & REM_GONE)) {
        report(b, tr(`a entidade ${u.ref === 'current' ? 'atual' : 'retirada'} já foi eliminada neste caminho e não pode voltar a ser ${b.type === 'evSchedule' ? 'planeada' : b.type === 'evInsert' ? 'inserida num ficheiro' : 'eliminada'}`, `the ${u.ref === 'current' ? 'current' : 'removed'} entity has already been disposed on this path and cannot be ${b.type === 'evSchedule' ? 'scheduled' : b.type === 'evInsert' ? 'inserted into a file' : 'disposed'} again`));
      }
      if (b.type === 'evRemove' && b.which === 'first') st = (st | HAS_R) & ~REM_GONE;
      if (b.type === 'evDispose') st |= b.entity === 'current' ? CUR_GONE : REM_GONE;
      for (const n of next.get(id) ?? []) work.push([n, st]);
    }
  }
}
