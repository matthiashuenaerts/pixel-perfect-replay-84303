import Decimal from "decimal.js";

/**
 * Sandboxed formula engine (no eval). Grammar:
 *   expr := or ; or := and ("OR" and)* ; and := cmp ("AND" cmp)*
 *   cmp := add (("<"|"<="|">"|">="|"="|"=="|"!="|"<>") add)?
 *   add := mul (("+"|"-") mul)* ; mul := unary (("*"|"/"|"%") unary)*
 *   unary := ("-"|"+"|"NOT") unary | pow ; pow := atom ("^" unary)?
 *   atom := number | ident | ident "(" args ")" | "(" expr ")"
 * Booleans are 1/0. Limits: 500 chars, 200 tokens, depth 32, 10k eval steps.
 */
export type Vars = Record<string, Decimal.Value>;
export class FormulaError extends Error {}

type Tok = { t: "num" | "id" | "op" | "(" | ")" | ","; v: string; pos: number };
type Node =
  | { k: "num"; v: Decimal }
  | { k: "var"; name: string }
  | { k: "call"; fn: string; args: Node[] }
  | { k: "un"; op: string; a: Node }
  | { k: "bin"; op: string; a: Node; b: Node };

const MAX_LEN = 500, MAX_TOKENS = 200, MAX_DEPTH = 32, MAX_STEPS = 10_000;
export const FUNCTIONS = ["IF", "MIN", "MAX", "ROUND", "CEIL", "FLOOR", "ABS", "SQRT"] as const;

function tokenize(src: string): Tok[] {
  if (src.length > MAX_LEN) throw new FormulaError("Formula is too long");
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const c = src[i]!;
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9.]/.test(c)) {
      const m = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(src.slice(i));
      if (!m) throw new FormulaError(`Invalid number at ${i + 1}`);
      out.push({ t: "num", v: m[0], pos: i }); i += m[0].length; continue;
    }
    if (/[A-Za-z_]/.test(c)) {
      const m = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i))!;
      out.push({ t: "id", v: m[0], pos: i }); i += m[0].length; continue;
    }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "==", "!=", "<>"].includes(two)) { out.push({ t: "op", v: two, pos: i }); i += 2; continue; }
    if ("+-*/%^<>=".includes(c)) { out.push({ t: "op", v: c, pos: i }); i++; continue; }
    if (c === "(" || c === ")" || c === ",") { out.push({ t: c, v: c, pos: i }); i++; continue; }
    throw new FormulaError(`Unexpected character "${c}" at ${i + 1}`);
  }
  if (out.length > MAX_TOKENS) throw new FormulaError("Formula is too complex");
  return out;
}

export function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const isOp = (...ops: string[]) => { const t = peek(); return !!t && (t.t === "op" || t.t === "id") && ops.includes(t.t === "id" ? t.v.toUpperCase() : t.v); };
  const depthGuard = (d: number) => { if (d > MAX_DEPTH) throw new FormulaError("Formula is nested too deeply"); };
  const expr = (d: number): Node => or(d + 1);
  const or = (d: number): Node => { depthGuard(d); let a = and(d); while (isOp("OR")) { p++; a = { k: "bin", op: "OR", a, b: and(d) }; } return a; };
  const and = (d: number): Node => { let a = cmp(d); while (isOp("AND")) { p++; a = { k: "bin", op: "AND", a, b: cmp(d) }; } return a; };
  const cmp = (d: number): Node => {
    const a = add(d);
    if (isOp("<", "<=", ">", ">=", "=", "==", "!=", "<>")) { const op = toks[p++]!.v; return { k: "bin", op, a, b: add(d) }; }
    return a;
  };
  const add = (d: number): Node => { let a = mul(d); while (isOp("+", "-")) { const op = toks[p++]!.v; a = { k: "bin", op, a, b: mul(d) }; } return a; };
  const mul = (d: number): Node => { let a = unary(d); while (isOp("*", "/", "%")) { const op = toks[p++]!.v; a = { k: "bin", op, a, b: unary(d) }; } return a; };
  const unary = (d: number): Node => {
    depthGuard(d);
    if (isOp("-", "+", "NOT")) { const op = toks[p++]!.v.toUpperCase(); return { k: "un", op, a: unary(d + 1) }; }
    return pow(d);
  };
  const pow = (d: number): Node => { const a = atom(d); if (isOp("^")) { p++; return { k: "bin", op: "^", a, b: unary(d + 1) }; } return a; };
  const atom = (d: number): Node => {
    const t = peek();
    if (!t) throw new FormulaError("Formula ends unexpectedly");
    if (t.t === "num") { p++; return { k: "num", v: new Decimal(t.v) }; }
    if (t.t === "(") { p++; const e = expr(d + 1); if (peek()?.t !== ")") throw new FormulaError("Missing closing parenthesis"); p++; return e; }
    if (t.t === "id") {
      p++;
      if (peek()?.t === "(") {
        const fn = t.v.toUpperCase();
        if (!(FUNCTIONS as readonly string[]).includes(fn)) throw new FormulaError(`Unknown function ${t.v}`);
        p++;
        const args: Node[] = [];
        if (peek()?.t !== ")") {
          args.push(expr(d + 1));
          while (peek()?.t === ",") { p++; args.push(expr(d + 1)); }
        }
        if (peek()?.t !== ")") throw new FormulaError(`Missing ")" after ${fn} arguments`);
        p++;
        return { k: "call", fn, args };
      }
      return { k: "var", name: t.v };
    }
    throw new FormulaError(`Unexpected "${t.v}" at ${t.pos + 1}`);
  };
  const root = expr(0);
  if (p < toks.length) throw new FormulaError(`Unexpected "${toks[p]!.v}" at ${toks[p]!.pos + 1}`);
  return root;
}

export function variablesOf(node: Node, acc = new Set<string>()): Set<string> {
  if (node.k === "var") acc.add(node.name);
  else if (node.k === "call") node.args.forEach((a) => variablesOf(a, acc));
  else if (node.k === "un") variablesOf(node.a, acc);
  else if (node.k === "bin") { variablesOf(node.a, acc); variablesOf(node.b, acc); }
  return acc;
}

const B = (x: boolean) => new Decimal(x ? 1 : 0);

export function evaluate(src: string | Node, vars: Vars): Decimal {
  const node = typeof src === "string" ? parse(src) : src;
  let steps = 0;
  const lookup = new Map(Object.entries(vars).map(([k, v]) => [k.toLowerCase(), new Decimal(v)]));
  const ev = (n: Node): Decimal => {
    if (++steps > MAX_STEPS) throw new FormulaError("Formula took too long");
    switch (n.k) {
      case "num": return n.v;
      case "var": {
        const v = lookup.get(n.name.toLowerCase());
        if (v === undefined) throw new FormulaError(`Unknown variable ${n.name}`);
        return v;
      }
      case "un": {
        const a = ev(n.a);
        return n.op === "-" ? a.neg() : n.op === "NOT" ? B(a.isZero()) : a;
      }
      case "bin": {
        if (n.op === "AND") return B(!ev(n.a).isZero() && !ev(n.b).isZero());
        if (n.op === "OR") return B(!ev(n.a).isZero() || !ev(n.b).isZero());
        const a = ev(n.a), b = ev(n.b);
        switch (n.op) {
          case "+": return a.plus(b);
          case "-": return a.minus(b);
          case "*": return a.times(b);
          case "/": if (b.isZero()) throw new FormulaError("Division by zero"); return a.div(b);
          case "%": if (b.isZero()) throw new FormulaError("Division by zero"); return a.mod(b);
          case "^": if (b.abs().gt(64)) throw new FormulaError("Exponent too large"); return a.pow(b);
          case "<": return B(a.lt(b));
          case "<=": return B(a.lte(b));
          case ">": return B(a.gt(b));
          case ">=": return B(a.gte(b));
          case "=": case "==": return B(a.eq(b));
          default: return B(!a.eq(b));
        }
      }
      case "call": {
        const need = (min: number, max = min) => { if (n.args.length < min || n.args.length > max) throw new FormulaError(`${n.fn} expects ${min === max ? min : `${min}-${max}`} arguments`); };
        switch (n.fn) {
          case "IF": need(3); return ev(n.args[0]!).isZero() ? ev(n.args[2]!) : ev(n.args[1]!);
          case "MIN": if (!n.args.length) throw new FormulaError("MIN needs arguments"); return Decimal.min(...n.args.map(ev));
          case "MAX": if (!n.args.length) throw new FormulaError("MAX needs arguments"); return Decimal.max(...n.args.map(ev));
          case "ROUND": { need(1, 2); const dp = n.args[1] ? ev(n.args[1]).toNumber() : 0; return ev(n.args[0]!).toDecimalPlaces(Math.max(0, Math.min(10, dp)), Decimal.ROUND_HALF_UP); }
          case "CEIL": need(1); return ev(n.args[0]!).ceil();
          case "FLOOR": need(1); return ev(n.args[0]!).floor();
          case "ABS": need(1); return ev(n.args[0]!).abs();
          default: need(1); { const a = ev(n.args[0]!); if (a.isNeg()) throw new FormulaError("SQRT of negative number"); return a.sqrt(); }
        }
      }
    }
  };
  return ev(node);
}

/** Returns null when the formula is valid for the given variable names, else a message. */
export function validate(src: string, allowedVars: string[]): string | null {
  try {
    const node = parse(src);
    const allowed = new Set(allowedVars.map((v) => v.toLowerCase()));
    for (const v of variablesOf(node)) if (!allowed.has(v.toLowerCase())) return `Unknown variable ${v}`;
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : "Invalid formula";
  }
}
