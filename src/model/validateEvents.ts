/**
 * Validação dos modelos do modo Planeamento de Acontecimentos.
 */
import type { Block, EntityRef, Model } from './types';
import { blockAllowedInMode, hasInput, outputPorts, routineOf } from './types';
import { ExprError, collectRefs, parseExpr } from './expr';
import { eventKey } from './events';
import { BLOCK_TYPE_LABEL, IDENTIFIER_RE, RESERVED_NAMES, validateDistribution, type ValidationIssue } from './validate';

export function validateEventsModel(model: Model, issues: ValidationIssue[]): ValidationIssue[] {
  const add = (message: string, ref?: string) => issues.push({ message, ref });

  // --- Nomes
  const seenBlocks = new Map<string, string>();
  for (const b of model.blocks) {
    const key = b.name.trim().toLowerCase();
    if (!key) add('há um bloco sem nome', b.id);
    else if (seenBlocks.has(key)) add(`nome de bloco repetido: "${b.name}"`, b.id);
    seenBlocks.set(key, b.id);
  }
  const unique = (items: string[], what: string) => {
    const seen = new Set<string>();
    for (const it of items) {
      if (seen.has(it)) add(`${what} repetido: "${it}"`);
      seen.add(it);
    }
    return seen;
  };
  const variables = unique(model.variables.map((v) => v.name), 'variável');
  const attributes = unique(model.attributes.map((a) => a.name), 'atributo');
  for (const n of [...variables, ...attributes]) {
    if (RESERVED_NAMES.includes(n)) add(`"${n}" é um nome reservado`);
    if (variables.has(n) && attributes.has(n)) add(`"${n}" está declarado como variável e como atributo`);
    if (!IDENTIFIER_RE.test(n)) add(`"${n}" não é um nome válido (use letras, números e _, sem espaços)`);
  }

  // --- Ficheiros
  const files = new Map((model.files ?? []).map((f) => [f.name, f]));
  unique((model.files ?? []).map((f) => f.name), 'ficheiro');
  for (const f of model.files ?? []) {
    if (!IDENTIFIER_RE.test(f.name)) add(`ficheiro "${f.name}": o nome tem de ter só letras, números e _`);
    if ((f.discipline === 'lowestAttribute' || f.discipline === 'highestAttribute') && !(f.priorityAttribute && attributes.has(f.priorityAttribute)))
      add(`ficheiro "${f.name}": a disciplina por atributo exige um atributo declarado`);
    if (f.capacity && !variables.has(f.capacity)) add(`ficheiro "${f.name}": a capacidade "${f.capacity}" não é uma variável declarada`);
  }

  // --- Acontecimentos e rotinas
  const blocks = new Map(model.blocks.map((b) => [b.id, b]));
  const starts = model.blocks.filter((b) => b.type === 'evStart');
  if (starts.length === 0) add('o modelo precisa de um bloco Início');
  if (starts.length > 1) for (const b of starts.slice(1)) add('só pode haver um bloco Início', b.id);
  const events = new Map<string, string>();
  for (const b of model.blocks) {
    if (b.type !== 'evEvent') continue;
    const k = eventKey(b.name);
    if (events.has(k)) add(`dois acontecimentos com o mesmo identificador "${k}": dê nomes diferentes`, b.id);
    events.set(k, b.id);
  }

  // --- Expressões
  const knownNames = new Set([...variables, ...attributes, ...RESERVED_NAMES]);
  const checkExpr = (src: string | undefined, where: string, ref: string) => {
    if (!src?.trim()) return;
    try {
      const refs = collectRefs(parseExpr(src));
      for (const n of refs.names) if (!knownNames.has(n)) add(`${where}: "${n}" não é uma variável nem um atributo declarado`, ref);
      for (const q of refs.queues) if (!files.has(q)) add(`${where}: o ficheiro "${q}" não existe`, ref);
      for (const r of refs.resources) add(`${where}: "${r}": neste modo não há recursos; use NEF(ficheiro de ativos) e a variável da capacidade`, ref);
      for (const e of refs.events ?? []) if (!events.has(e)) add(`${where}: o acontecimento "${e}" não existe`, ref);
    } catch (e) {
      if (e instanceof ExprError) add(`${where}: erro na expressão "${src}" (${e.message})`, ref);
      else throw e;
    }
  };

  for (const b of model.blocks) {
    const where = `bloco "${b.name}"`;
    if (!blockAllowedInMode(b.type, 'events')) {
      add(`${where}: o bloco ${BLOCK_TYPE_LABEL(b.type)} não existe no modo Planeamento de Acontecimentos`, b.id);
      continue;
    }
    const r = routineOf(b);
    const rb = r ? blocks.get(r) : undefined;
    if (!rb || (rb.type !== 'evStart' && rb.type !== 'evEvent')) add(`${where}: não pertence a nenhuma rotina (Início ou Acontecimento)`, b.id);
    const fileRef = (name: string) => {
      if (!name) add(`${where}: escolha o ficheiro`, b.id);
      else if (!files.has(name)) add(`${where}: o ficheiro "${name}" não existe`, b.id);
    };
    switch (b.type) {
      case 'evSchedule': {
        const target = blocks.get(b.eventId);
        if (!target || target.type !== 'evEvent') add(`${where}: escolha o acontecimento a planear`, b.id);
        for (const e of validateDistribution(b.delay)) add(`${where}, atraso: ${e}`, b.id);
        if (b.delay.type === 'expression') checkExpr(b.delay.expr, `${where}, atraso`, b.id);
        if (b.entity !== 'new' && r && blocks.get(r)?.type === 'evStart' && b.entity === 'current')
          add(`${where}: a rotina Início não tem entidade atual; use uma entidade nova`, b.id);
        break;
      }
      case 'evInsert':
        fileRef(b.file);
        break;
      case 'evRemove':
        fileRef(b.file);
        break;
      case 'assign':
        if (b.assignments.length === 0) add(`${where}: sem atribuições`, b.id);
        for (const a of b.assignments) {
          const declared = a.target === 'variable' ? variables : attributes;
          if (!declared.has(a.name)) add(`${where}: ${a.target === 'variable' ? 'variável' : 'atributo'} "${a.name}" não está declarado`, b.id);
          if (!a.expression.trim()) add(`${where}: expressão vazia para "${a.name}"`, b.id);
          else checkExpr(a.expression, where, b.id);
        }
        break;
      case 'decide':
        if (b.mode === 'queue' || b.mode === 'active') {
          const f = model.files?.find((x) => x.name === b.file);
          if (!b.file) add(`${where}: escolha o ${b.mode === 'queue' ? 'ficheiro' : 'ficheiro de ativos'}`, b.id);
          else if (!f) add(`${where}: o ficheiro "${b.file}" não existe`, b.id);
          else if (b.mode === 'active' && !f.capacity) add(`${where}: "${b.file}" não é um ficheiro de ativos (não tem capacidade)`, b.id);
        }
        if (b.branches.length === 0) add(`${where}: precisa de pelo menos um ramo além do "senão"`, b.id);
        if (b.mode === 'chance') {
          const total = b.branches.reduce((acc, br) => acc + (br.probability ?? NaN), 0);
          if (!(total >= 0 && total <= 1 + 1e-9)) add(`${where}: as probabilidades têm de somar no máximo 1`, b.id);
        } else if (b.branches.some((br) => !br.condition?.trim())) add(`${where}: todos os ramos precisam de uma condição`, b.id);
        else for (const br of b.branches) checkExpr(br.condition, `${where}, ramo "${br.label}"`, b.id);
        break;
      case 'record':
        if (!b.statistic.trim()) add(`${where}: falta o nome da estatística`, b.id);
        if (b.kind === 'interval' && !(b.since === 'createTime' || (b.since && (attributes.has(b.since) || variables.has(b.since)))))
          add(`${where}: escolha o atributo ou variável com o instante de referência`, b.id);
        if (b.kind === 'expression') {
          if (!b.expression?.trim()) add(`${where}: falta a expressão`, b.id);
          else checkExpr(b.expression, where, b.id);
        }
        break;
    }
  }

  for (const t of model.timeStatistics ?? []) {
    if (!t.expression.trim()) add(`estatística contínua "${t.name}": falta a expressão`);
    else checkExpr(t.expression, `estatística contínua "${t.name}"`, `ts:${t.name}`);
  }

  // --- Ligações: só dentro da mesma rotina; todas as saídas ligadas (a rotina termina num Terminar acontecimento).
  const used = new Set<string>();
  for (const c of model.connections) {
    const from = blocks.get(c.from);
    const to = blocks.get(c.to);
    if (!from || !to) { add(`ligação "${c.id}" refere um bloco inexistente`, c.id); continue; }
    if (!outputPorts(from).includes(c.fromPort)) add(`ligação "${c.id}": "${from.name}" não tem a saída "${c.fromPort}"`, c.id);
    if (!hasInput(to)) add(`ligação "${c.id}": "${to.name}" é o início de uma rotina e não pode receber ligações; use Planear acontecimento`, c.id);
    if (routineOf(from) !== routineOf(to)) add(`ligação "${c.id}": "${from.name}" e "${to.name}" estão em rotinas diferentes`, c.id);
    const key = `${c.from}:${c.fromPort}`;
    if (used.has(key)) add(`"${from.name}": a saída "${c.fromPort}" tem mais de uma ligação`, c.from);
    used.add(key);
  }
  const hasIn = new Set(model.connections.map((c) => c.to));
  for (const b of model.blocks) {
    if (hasInput(b) && !hasIn.has(b.id)) add(`"${b.name}" não tem nenhuma ligação de entrada`, b.id);
    if (!blockAllowedInMode(b.type, 'events')) continue;
    for (const port of outputPorts(b)) {
      if (used.has(`${b.id}:${port}`)) continue;
      const label = b.type === 'decide' ? (port === b.elsePort ? 'Senão' : b.branches.find((br) => br.port === port)?.label ?? port) : '';
      add(`"${b.name}": a saída${label ? ` "${label}"` : ''} não está ligada; termine a rotina com um bloco Terminar acontecimento`, b.id);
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
    add(`bloco "${b.name}": ${msg}`, b.id);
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
        report(b, 'usa a entidade retirada, mas neste caminho ainda nenhum Remover do ficheiro ("a primeira") retirou uma entidade');
      } else if (u?.strong && (u.ref === 'current' ? st & CUR_GONE : st & REM_GONE)) {
        report(b, `a entidade ${u.ref === 'current' ? 'atual' : 'retirada'} já foi eliminada neste caminho e não pode voltar a ser ${b.type === 'evSchedule' ? 'planeada' : b.type === 'evInsert' ? 'inserida num ficheiro' : 'eliminada'}`);
      }
      if (b.type === 'evRemove' && b.which === 'first') st = (st | HAS_R) & ~REM_GONE;
      if (b.type === 'evDispose') st |= b.entity === 'current' ? CUR_GONE : REM_GONE;
      for (const n of next.get(id) ?? []) work.push([n, st]);
    }
  }
}
