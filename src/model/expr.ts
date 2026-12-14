/**
 * Expressões usadas nos blocos Atribuir, Decidir, Registar e nas distribuições
 * do tipo "expressão".
 *
 * Sintaxe:
 *   números            12, 3.5, 1e-3
 *   nomes              variáveis, atributos, TNOW, createTime, entityType
 *   aritmética         + - * / % ^ e parênteses
 *   comparações        == != < <= > >=   ("=" e "<>" também são aceites)
 *   lógica             and or not        ("&&", "||", "!" também são aceites)
 *   funções            min max abs floor ceil round sqrt exp ln log10 if(c, a, b)
 *   estado do sistema  NEF(fila)      Número de Entidades na Fila
 *                      NRO(recurso)   Número de Recursos Ocupados
 *                      NRL(recurso)   Número de Recursos Livres
 *                      CR(recurso)    Capacidade do Recurso
 *   estatísticas       TMF TXF NMF NXF NTF (filas), NMO NXO TUR (recursos)
 *   (os nomes antigos NQ, NR, livres e MR continuam a ser aceites)
 *   aleatórias         UNIF(a,b) EXPO(m) NORM(m,dp) TRIA(a,m,b)
 *
 * Valores lógicos são números: verdadeiro = 1, falso = 0.
 */

export type Expr =
  | { k: 'num'; v: number }
  | { k: 'id'; name: string }
  | { k: 'call'; fn: string; args: Expr[] }
  | { k: 'un'; op: '-' | 'not'; a: Expr }
  | { k: 'bin'; op: BinOp; a: Expr; b: Expr };

type BinOp = '+' | '-' | '*' | '/' | '%' | '^' | '==' | '!=' | '<' | '<=' | '>' | '>=' | 'and' | 'or';

export class ExprError extends Error {
  constructor(message: string, public pos: number) {
    super(message);
  }
}

type ArgKind = 'expr' | 'queue' | 'resource' | 'event';
interface FnSpec {
  min: number;
  max: number;
  arg: ArgKind;
}

export const FUNCTIONS: Record<string, FnSpec> = {
  min: { min: 1, max: Infinity, arg: 'expr' },
  max: { min: 1, max: Infinity, arg: 'expr' },
  abs: { min: 1, max: 1, arg: 'expr' },
  floor: { min: 1, max: 1, arg: 'expr' },
  ceil: { min: 1, max: 1, arg: 'expr' },
  round: { min: 1, max: 1, arg: 'expr' },
  sqrt: { min: 1, max: 1, arg: 'expr' },
  exp: { min: 1, max: 1, arg: 'expr' },
  ln: { min: 1, max: 1, arg: 'expr' },
  log10: { min: 1, max: 1, arg: 'expr' },
  if: { min: 3, max: 3, arg: 'expr' },
  NEF: { min: 1, max: 1, arg: 'queue' },
  NRO: { min: 1, max: 1, arg: 'resource' },
  NRL: { min: 1, max: 1, arg: 'resource' },
  CR: { min: 1, max: 1, arg: 'resource' },
  TMF: { min: 1, max: 1, arg: 'queue' },
  TXF: { min: 1, max: 1, arg: 'queue' },
  NMF: { min: 1, max: 1, arg: 'queue' },
  NXF: { min: 1, max: 1, arg: 'queue' },
  NTF: { min: 1, max: 1, arg: 'queue' },
  NMO: { min: 1, max: 1, arg: 'resource' },
  NXO: { min: 1, max: 1, arg: 'resource' },
  TUR: { min: 1, max: 1, arg: 'resource' },
  NAF: { min: 1, max: 1, arg: 'event' },
  UNIF: { min: 2, max: 2, arg: 'expr' },
  EXPO: { min: 1, max: 1, arg: 'expr' },
  NORM: { min: 2, max: 2, arg: 'expr' },
  TRIA: { min: 3, max: 3, arg: 'expr' },
};

/** Nomes antigos (em inglês) ainda aceites, convertidos para os atuais. */
export const FUNCTION_ALIASES: Record<string, string> = { NQ: 'NEF', NR: 'NRO', livres: 'NRL', MR: 'CR' };

/** Funções de estado do sistema, para o ajudante de expressões. */
export const STATE_FUNCTIONS = [
  { name: 'NEF', arg: 'queue', title: 'Número de Entidades na Fila', help: 'quantas entidades estão à espera na fila' },
  { name: 'NRO', arg: 'resource', title: 'Número de Recursos Ocupados', help: 'unidades do recurso ocupadas neste instante' },
  { name: 'NRL', arg: 'resource', title: 'Número de Recursos Livres', help: 'unidades do recurso livres neste instante' },
  { name: 'CR', arg: 'resource', title: 'Capacidade do Recurso', help: 'número total de unidades do recurso' },
  { name: 'TMF', arg: 'queue', title: 'Tempo Médio na Fila', help: 'média aritmética do tempo de espera das entidades que já saíram da fila (inclui esperas de 0)' },
  { name: 'TXF', arg: 'queue', title: 'Tempo Máximo na Fila', help: 'maior tempo de espera registado até agora' },
  { name: 'NMF', arg: 'queue', title: 'Número Médio na Fila', help: 'média no tempo do número de entidades na fila até agora' },
  { name: 'NXF', arg: 'queue', title: 'Número Máximo na Fila', help: 'maior número de entidades que esteve na fila até agora' },
  { name: 'NTF', arg: 'queue', title: 'Número Total que entrou na Fila', help: 'entidades que já passaram pela fila (inclui as que não esperaram)' },
  { name: 'NMO', arg: 'resource', title: 'Número Médio de recursos Ocupados', help: 'média no tempo das unidades ocupadas até agora' },
  { name: 'NXO', arg: 'resource', title: 'Número Máximo de recursos Ocupados', help: 'maior número de unidades ocupadas ao mesmo tempo até agora' },
  { name: 'TUR', arg: 'resource', title: 'Taxa de Utilização do Recurso', help: 'NMO / CR, entre 0 e 1' },
] as const;

/** Funções só do modo Planeamento de Acontecimentos. */
export const EVENT_FUNCTIONS = [
  { name: 'NAF', arg: 'event', title: 'Número de Acontecimentos Futuros', help: 'quantos acontecimentos deste tipo estão planeados na lista de acontecimentos futuros' },
] as const;

/** Funções estatísticas de filas e recursos (calculadas pelo motor; reiniciam no fim do warm-up). */
export type StatFunction = 'TMF' | 'TXF' | 'NMF' | 'NXF' | 'NTF' | 'NMO' | 'NXO' | 'TUR';

/** Converte os nomes antigos das funções de estado numa expressão (NQ( → NEF( ...). */
export function renameLegacyFunctions(src: string): string {
  return src.replace(/\b(NQ|NR|livres|MR)(\s*\()/g, (_, f: string, par: string) => FUNCTION_ALIASES[f] + par);
}

// ---------------------------------------------------------------------------
// Análise léxica
// ---------------------------------------------------------------------------

type Tok = { t: 'num'; v: number; pos: number } | { t: 'id'; v: string; pos: number } | { t: 'op'; v: string; pos: number } | { t: 'end'; pos: number };

const OPS = ['==', '!=', '<>', '<=', '>=', '&&', '||', '+', '-', '*', '/', '%', '^', '<', '>', '=', '!', '(', ')', ','];

function tokenize(src: string): Tok[] {
  const toks: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i];
    if (/\s/.test(c)) {
      i++;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(src.slice(i));
    if (num) {
      toks.push({ t: 'num', v: Number(num[0]), pos: i });
      i += num[0].length;
      continue;
    }
    const id = /^[A-Za-z_À-ɏ][A-Za-z0-9_À-ɏ]*/.exec(src.slice(i));
    if (id) {
      toks.push({ t: 'id', v: id[0], pos: i });
      i += id[0].length;
      continue;
    }
    const op = OPS.find((o) => src.startsWith(o, i));
    if (op) {
      toks.push({ t: 'op', v: op, pos: i });
      i += op.length;
      continue;
    }
    throw new ExprError(`carácter inesperado "${c}"`, i);
  }
  toks.push({ t: 'end', pos: src.length });
  return toks;
}

// ---------------------------------------------------------------------------
// Análise sintática (descida recursiva)
// ---------------------------------------------------------------------------

export function parseExpr(src: string): Expr {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (...vs: string[]) => {
    const t = toks[p];
    return t.t === 'op' && vs.includes(t.v);
  };
  const isWord = (w: string) => {
    const t = toks[p];
    return t.t === 'id' && t.v === w;
  };
  const expectOp = (v: string) => {
    if (!isOp(v)) throw new ExprError(`esperava "${v}"`, peek().pos);
    p++;
  };

  function orExpr(): Expr {
    let a = andExpr();
    while (isOp('||') || isWord('or')) {
      p++;
      a = { k: 'bin', op: 'or', a, b: andExpr() };
    }
    return a;
  }
  function andExpr(): Expr {
    let a = notExpr();
    while (isOp('&&') || isWord('and')) {
      p++;
      a = { k: 'bin', op: 'and', a, b: notExpr() };
    }
    return a;
  }
  function notExpr(): Expr {
    if (isOp('!') || isWord('not')) {
      p++;
      return { k: 'un', op: 'not', a: notExpr() };
    }
    return cmpExpr();
  }
  function cmpExpr(): Expr {
    const a = addExpr();
    if (isOp('==', '=', '!=', '<>', '<', '<=', '>', '>=')) {
      const raw = (toks[p++] as { v: string }).v;
      const op = (raw === '=' ? '==' : raw === '<>' ? '!=' : raw) as BinOp;
      return { k: 'bin', op, a, b: addExpr() };
    }
    return a;
  }
  function addExpr(): Expr {
    let a = mulExpr();
    while (isOp('+', '-')) {
      const op = (toks[p++] as { v: string }).v as BinOp;
      a = { k: 'bin', op, a, b: mulExpr() };
    }
    return a;
  }
  function mulExpr(): Expr {
    let a = unary();
    while (isOp('*', '/', '%')) {
      const op = (toks[p++] as { v: string }).v as BinOp;
      a = { k: 'bin', op, a, b: unary() };
    }
    return a;
  }
  function unary(): Expr {
    if (isOp('-')) {
      p++;
      return { k: 'un', op: '-', a: unary() };
    }
    if (isOp('+')) {
      p++;
      return unary();
    }
    return power();
  }
  function power(): Expr {
    const a = primary();
    if (isOp('^')) {
      p++;
      return { k: 'bin', op: '^', a, b: unary() };
    }
    return a;
  }
  function primary(): Expr {
    const t = peek();
    if (t.t === 'num') {
      p++;
      return { k: 'num', v: t.v };
    }
    if (t.t === 'id') {
      p++;
      if (isOp('(')) {
        p++;
        const args: Expr[] = [];
        if (!isOp(')')) {
          args.push(orExpr());
          while (isOp(',')) {
            p++;
            args.push(orExpr());
          }
        }
        expectOp(')');
        const fnName = FUNCTION_ALIASES[t.v] ?? t.v;
        const spec = FUNCTIONS[fnName];
        if (!spec) throw new ExprError(`função desconhecida "${t.v}"`, t.pos);
        if (args.length < spec.min || args.length > spec.max)
          throw new ExprError(`"${t.v}" recebe ${spec.min === spec.max ? spec.min : `${spec.min} ou mais`} argumento(s)`, t.pos);
        if (spec.arg !== 'expr' && args.some((a) => a.k !== 'id'))
          throw new ExprError(`"${fnName}" recebe o nome de ${spec.arg === 'queue' ? 'uma fila' : spec.arg === 'event' ? 'um acontecimento' : 'um recurso'}`, t.pos);
        return { k: 'call', fn: fnName, args };
      }
      return { k: 'id', name: t.v };
    }
    if (isOp('(')) {
      p++;
      const e = orExpr();
      expectOp(')');
      return e;
    }
    throw new ExprError(t.t === 'end' ? 'expressão incompleta' : 'termo inesperado', t.pos);
  }

  const e = orExpr();
  if (peek().t !== 'end') throw new ExprError('texto a mais no fim da expressão', peek().pos);
  return e;
}

// ---------------------------------------------------------------------------
// Referências (para validação no editor)
// ---------------------------------------------------------------------------

export interface ExprRefs {
  names: Set<string>;
  queues: Set<string>;
  resources: Set<string>;
  events?: Set<string>;
}

export function collectRefs(e: Expr, refs: ExprRefs = { names: new Set(), queues: new Set(), resources: new Set() }): ExprRefs {
  switch (e.k) {
    case 'id':
      refs.names.add(e.name);
      break;
    case 'call': {
      const kind = FUNCTIONS[e.fn]?.arg;
      for (const a of e.args) {
        if (kind === 'queue' && a.k === 'id') refs.queues.add(a.name);
        else if (kind === 'resource' && a.k === 'id') refs.resources.add(a.name);
        else if (kind === 'event' && a.k === 'id') (refs.events ??= new Set()).add(a.name);
        else collectRefs(a, refs);
      }
      break;
    }
    case 'un':
      collectRefs(e.a, refs);
      break;
    case 'bin':
      collectRefs(e.a, refs);
      collectRefs(e.b, refs);
      break;
  }
  return refs;
}

// ---------------------------------------------------------------------------
// Avaliação (usada pelo motor)
// ---------------------------------------------------------------------------

export interface EvalContext {
  value(name: string): number;
  nq(queue: string): number;
  nr(resource: string): number;
  mr(resource: string): number;
  random(fn: 'UNIF' | 'EXPO' | 'NORM' | 'TRIA', args: number[]): number;
  /** Estatísticas acumuladas de filas e recursos (0 se não houver). */
  stat?(fn: StatFunction, name: string): number;
  /** Planeamento de Acontecimentos: acontecimentos deste tipo na lista de acontecimentos futuros. */
  naf?(event: string): number;
}

export function evalExpr(e: Expr, ctx: EvalContext): number {
  switch (e.k) {
    case 'num':
      return e.v;
    case 'id':
      return ctx.value(e.name);
    case 'un': {
      const a = evalExpr(e.a, ctx);
      return e.op === '-' ? -a : a ? 0 : 1;
    }
    case 'bin': {
      if (e.op === 'and') return evalExpr(e.a, ctx) && evalExpr(e.b, ctx) ? 1 : 0;
      if (e.op === 'or') return evalExpr(e.a, ctx) || evalExpr(e.b, ctx) ? 1 : 0;
      const a = evalExpr(e.a, ctx);
      const b = evalExpr(e.b, ctx);
      switch (e.op) {
        case '+': return a + b;
        case '-': return a - b;
        case '*': return a * b;
        case '/': return a / b;
        case '%': return a % b;
        case '^': return a ** b;
        case '==': return a === b ? 1 : 0;
        case '!=': return a !== b ? 1 : 0;
        case '<': return a < b ? 1 : 0;
        case '<=': return a <= b ? 1 : 0;
        case '>': return a > b ? 1 : 0;
        case '>=': return a >= b ? 1 : 0;
      }
      throw new Error('operador desconhecido');
    }
    case 'call': {
      const name = (i: number) => (e.args[i] as { name: string }).name;
      switch (e.fn) {
        case 'NEF': return ctx.nq(name(0));
        case 'NAF': return ctx.naf?.(name(0)) ?? 0;
        case 'NRO': return ctx.nr(name(0));
        case 'CR': return ctx.mr(name(0));
        case 'NRL': return ctx.mr(name(0)) - ctx.nr(name(0));
        case 'TMF': case 'TXF': case 'NMF': case 'NXF': case 'NTF': case 'NMO': case 'NXO': case 'TUR':
          return ctx.stat?.(e.fn, name(0)) ?? 0;
        case 'if': return evalExpr(e.args[0], ctx) ? evalExpr(e.args[1], ctx) : evalExpr(e.args[2], ctx);
      }
      const v = e.args.map((a) => evalExpr(a, ctx));
      switch (e.fn) {
        case 'min': return Math.min(...v);
        case 'max': return Math.max(...v);
        case 'abs': return Math.abs(v[0]);
        case 'floor': return Math.floor(v[0]);
        case 'ceil': return Math.ceil(v[0]);
        case 'round': return Math.round(v[0]);
        case 'sqrt': return Math.sqrt(v[0]);
        case 'exp': return Math.exp(v[0]);
        case 'ln': return Math.log(v[0]);
        case 'log10': return Math.log10(v[0]);
        case 'UNIF':
        case 'EXPO':
        case 'NORM':
        case 'TRIA':
          return ctx.random(e.fn, v);
      }
      throw new Error(`função desconhecida ${e.fn}`);
    }
  }
}

// ---------------------------------------------------------------------------
// Explicação (usada no modo "Verificar fluxo")
// ---------------------------------------------------------------------------

const fmtNum = (v: number) => (Number.isInteger(v) ? String(v) : Number(v.toFixed(4)).toString());

/** Escreve a expressão com cada nome e função de estado substituídos pelo seu valor atual. */
export function substituteExpr(e: Expr, ctx: EvalContext): string {
  const sub = (x: Expr, parent?: Expr): string => {
    switch (x.k) {
      case 'num':
        return fmtNum(x.v);
      case 'id':
        return fmtNum(ctx.value(x.name));
      case 'un':
        return x.op === '-' ? `-${sub(x.a, x)}` : `not ${sub(x.a, x)}`;
      case 'bin': {
        const s = `${sub(x.a, x)} ${x.op} ${sub(x.b, x)}`;
        return parent && (parent.k === 'bin' || parent.k === 'un') ? `(${s})` : s;
      }
      case 'call':
        if (FUNCTIONS[x.fn]?.arg !== 'expr') return fmtNum(evalExpr(x, ctx));
        return `${x.fn}(${x.args.map((a) => sub(a)).join(', ')})`;
    }
  };
  return sub(e);
}

/** Lista "termo = valor" para os nomes e funções de estado usados na expressão. */
export function explainTerms(e: Expr, ctx: EvalContext): string[] {
  const out = new Map<string, string>();
  const walk = (x: Expr) => {
    switch (x.k) {
      case 'id':
        out.set(x.name, `${x.name} = ${fmtNum(ctx.value(x.name))}`);
        break;
      case 'un':
        walk(x.a);
        break;
      case 'bin':
        walk(x.a);
        walk(x.b);
        break;
      case 'call':
        if (FUNCTIONS[x.fn]?.arg !== 'expr') {
          const key = `${x.fn}(${x.args.map((a) => (a.k === 'id' ? a.name : '?')).join(', ')})`;
          out.set(key, `${key} = ${fmtNum(evalExpr(x, ctx))}`);
        } else x.args.forEach(walk);
        break;
    }
  };
  walk(e);
  return [...out.values()];
}
