// A small WGSL reader and partial evaluator for ufast. It folds branches that depend only on a fragment's
// material family (and param), so that each pipeline keeps the code its own families can reach.

import { scan, once, closing } from '../stall-wgsl.js';

const blank = (src) => src.replace(/\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m) => (m[1] === '/' ? ' '.repeat(m.length) : m.replace(/[^\n]/g, ' ')));

const TOK = /\s*(?:(0[xX][0-9a-fA-F]+[iu]?|(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?[fhiu]?)|([A-Za-z_]\w*)|(<<=|>>=|->|&&|\|\||==|!=|<=|>=|<<|>>|\+\+|--|[-+*/%&|^]=|[-+*/%&|^~!<>=(){}\[\],;:.@]))/y;

function tokens(t, from = 0, to = t.length) {
  const out = [];
  TOK.lastIndex = from;
  while (TOK.lastIndex < to) {
    const at = TOK.lastIndex, m = TOK.exec(t);
    if (!m) { if (!t.slice(at, to).trim()) break; throw new Error(`ufast: cannot read WGSL at ${t.slice(at, at + 20)}`); }
    const s = m[1] ?? m[2] ?? m[3], a = TOK.lastIndex - s.length;
    if (a >= to) break;
    out.push({ s, a, b: TOK.lastIndex, k: m[1] ? 'n' : m[2] ? 'i' : 'o' });
  }
  return out;
}

function match(t, at, open = '{', shut = '}') {
  const i = closing(t, at, open.charCodeAt(0), shut.charCodeAt(0));
  if (i >= 0) return i;
  throw new Error('ufast: unbalanced brackets');
}

/** Splits on commas outside brackets. */
export function split(s) {
  const out = []; let d = 0, from = 0;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if ('([{'.includes(c) || (c === '<' && /\b(array|ptr|vec[234]|mat[234]x[234]|atomic|texture_\w+)$/.test(s.slice(Math.max(0, i - 24), i)))) d++;
    else if (')]}'.includes(c) || (c === '>' && d > 0 && s[i - 1] !== '-' && /<[^()]*$/.test(s.slice(from, i)))) d--;
    else if (c === ',' && d === 0) { out.push(s.slice(from, i).trim()); from = i + 1; }
  }
  const last = s.slice(from).trim();
  if (last) out.push(last);
  return out;
}

const paramsOf = (args) => split(args).map((p) => { const q = /(\w+)\s*:\s*(.+)$/s.exec(p); return { name: q[1], type: q[2].trim() }; });

/** Functions, constants and private variables of a module. */
export function read(src) {
  const t = blank(src), fns = new Map();
  const re = /(?:@(vertex|fragment|compute)\s*(?:@\w+(?:\([^)]*\))?\s*)*)?\bfn\s+(\w+)\s*\(/g;
  let outer = '', last = 0;
  for (let m; (m = re.exec(t));) {
    const a = m.index + m[0].length - 1, b = match(t, a, '(', ')'), c = t.indexOf('{', b), e = match(t, c);
    const args = t.slice(a + 1, b), ret = t.slice(b + 1, c).trim().replace(/^->\s*/, '');
    const params = once(args, paramsOf).map((p) => ({ name: p.name, type: p.type }));
    const text = t.slice(c + 1, e);
    fns.set(m[2], { name: m[2], stage: m[1] ?? '', start: m.index, args, params, ret, retAt: b + 1, body: c, end: e, text });
    outer += t.slice(last, m.index) + '\n'; last = e + 1; re.lastIndex = e;
  }
  outer += t.slice(last);
  for (const f of fns.values()) {
    const S = scan(f.text);
    f.calls = new Set(); f.ids = new Set(S.ids);
    for (const c of S.calls) if (fns.has(c)) f.calls.add(c);
  }
  const consts = new Map(), privs = new Map();
  for (const m of outer.matchAll(/\bconst\s+(\w+)\s*(?::\s*(\w+))?\s*=\s*([^;]+);/g)) consts.set(m[1], m[3].trim());
  for (const m of outer.matchAll(/\bvar\s*<\s*private\s*>\s*(\w+)\s*(?::\s*([^=;]+?))?\s*(?:=\s*([^;]+))?;/g)) privs.set(m[1], { type: m[2]?.trim(), init: m[3]?.trim() });
  const shared = /\bvar\s*<\s*storage\s*,\s*(read_write|write)|texture_storage/.test(outer);
  return { src, t, fns, consts, privs, outer, shared };
}

export function reach(M, roots) {
  const seen = new Set(), todo = [...roots];
  while (todo.length) {
    const n = todo.pop(), f = M.fns.get(n);
    if (!f || seen.has(n)) continue;
    seen.add(n); todo.push(...f.calls);
  }
  return seen;
}

// ---- statements
const ASSIGN = new Set(['=', '+=', '-=', '*=', '/=', '%=', '&=', '|=', '^=', '<<=', '>>=']);

function parseBody(M, f) {
  if (f.ast !== undefined) return f.ast;
  try {
    const T = tokens(M.t, f.body + 1, f.end);
    let i = 0;
    const peek = () => T[i]?.s, next = () => { if (i >= T.length) throw new Error('end'); return T[i++]; };
    const want = (s) => { if (next().s !== s) throw new Error(`want ${s}`); };
    const span = (a, b) => ({ a, b, T });
    const until = (stops) => {
      const a = i; let d = 0;
      while (i < T.length) {
        const s = T[i].s;
        if (d === 0 && stops.includes(s)) break;
        if (s === '(' || s === '[') d++; else if (s === ')' || s === ']') d--;
        else if (s === '<' && /^(array|vec[234]|mat[234]x[234]|bitcast|ptr)$/.test(T[i - 1]?.s)) { let k = 0; do { const q = T[i++].s; if (q === '<') k++; else if (q === '>') k--; else if (q === '>>') k -= 2; } while (k > 0); continue; }
        i++;
      }
      return span(a, i);
    };
    const block = () => { want('{'); const out = []; while (peek() !== '}') out.push(stmt()); i++; return { k: 'block', list: out }; };
    const simple = (stops) => {
      const s0 = peek();
      if (s0 === 'let' || s0 === 'var' || s0 === 'const') {
        i++; const name = next().s; let type = null, init = null;
        if (peek() === ':') { i++; type = until(['=', ...stops]); }
        if (peek() === '=') { i++; init = until(stops); }
        return { k: 'decl', kind: s0, name, type: type && str(M, type), init };
      }
      const a = i, all = until(stops);
      let d = 0;
      for (let j = a; j < all.b; j++) {
        const s = T[j].s;
        if (s === '(' || s === '[') d++; else if (s === ')' || s === ']') d--;
        else if (!d && ASSIGN.has(s)) return { k: 'set', op: s, lhs: span(a, j), rhs: span(j + 1, all.b) };
        else if (!d && (s === '++' || s === '--')) return { k: 'set', op: s, lhs: span(a, j), rhs: null };
      }
      return { k: 'expr', e: all };
    };
    const iff = () => {
      want('if'); const c = until(['{']), yes = block(); let no = null;
      if (peek() === 'else') { i++; no = peek() === 'if' ? { k: 'block', list: [iff()] } : block(); }
      return { k: 'if', c, yes, no };
    };
    const stmt = () => {
      const s = peek();
      if (s === ';') { i++; return { k: 'block', list: [] }; }
      if (s === '{') return block();
      if (s === 'if') return iff();
      if (s === 'return') { i++; const e = until([';']); i++; return { k: 'ret', e: e.b > e.a ? e : null }; }
      if (s === 'break' || s === 'continue' || s === 'discard') { i++; want(';'); return { k: 'jump', s }; }
      if (s === 'for') {
        i++; want('(');
        const init = peek() === ';' ? null : simple([';']); want(';');
        const c = until([';']); want(';');
        const step = peek() === ')' ? null : simple([')']); want(')');
        return { k: 'loop', init, c, step, body: block() };
      }
      if (s === 'while') { i++; const c = until(['{']); return { k: 'loop', init: null, c, step: null, body: block() }; }
      if (s === 'loop') { i++; return { k: 'loop', init: null, c: null, step: null, body: block() }; }
      if (s === 'switch') {
        i++; const e = until(['{']); want('{'); const cases = [];
        while (peek() !== '}') {
          const w = next().s; let sel = null, dflt = w === 'default';
          if (w === 'case') { sel = until(['{', ':']); const parts = str(M, sel).split(',').map((x) => x.trim()).filter(Boolean); dflt = parts.includes('default'); sel = parts.filter((x) => x !== 'default'); }
          else if (w !== 'default') throw new Error('case');
          if (peek() === ':') i++;
          cases.push({ sel: sel ?? [], dflt, body: block() });
        }
        i++; return { k: 'switch', e, cases };
      }
      if (s === '@' || s === 'continuing' || s === 'const_assert') throw new Error(s);
      const r = simple([';']); want(';'); return r;
    };
    const list = [];
    while (i < T.length) list.push(stmt());
    f.ast = { k: 'block', list };
  } catch { f.ast = null; }
  return f.ast;
}
const str = (M, e) => (e.b > e.a ? M.t.slice(e.T[e.a].a, e.T[e.b - 1].b) : '');

// ---- expressions
const PREC = { '||': 1, '&&': 2, '|': 3, '^': 4, '&': 5, '==': 6, '!=': 6, '<': 7, '>': 7, '<=': 7, '>=': 7, '<<': 8, '>>': 8, '+': 9, '-': 9, '*': 10, '/': 10, '%': 10 };

function parseExpr(e) {
  if (e.x !== undefined) return e.x;
  const T = e.T; let i = e.a;
  const peek = () => (i < e.b ? T[i].s : null);
  const prim = () => {
    const t = T[i++];
    if (!t || i > e.b) throw 0;
    let x;
    if (t.k === 'n') x = { k: 'num', s: t.s };
    else if (t.s === '(') { x = bin(1); if (T[i++].s !== ')') throw 0; }
    else if (t.s === '!' || t.s === '-' || t.s === '~' || t.s === '&' || t.s === '*') return { k: 'un', op: t.s, x: prim() };
    else if (t.k === 'i') {
      let tmpl = false;
      if (peek() === '<' && /^(array|vec[234]|mat[234]x[234]|bitcast)$/.test(t.s)) { tmpl = true; let k = 0; do { const q = T[i++].s; if (q === '<') k++; else if (q === '>') k--; else if (q === '>>') k -= 2; } while (k > 0); }
      if (peek() === '(') {
        i++; const args = [];
        while (peek() !== ')') { args.push(bin(1)); if (peek() === ',') i++; else if (peek() !== ')') throw 0; }
        i++; x = { k: 'call', f: t.s, args, tmpl };
      } else x = { k: 'id', s: t.s };
    } else throw 0;
    for (;;) {
      if (peek() === '.') { i++; x = { k: 'mem', x, s: T[i++].s }; }
      else if (peek() === '[') { i++; const ix = bin(1); if (T[i++].s !== ']') throw 0; x = { k: 'idx', x, ix }; }
      else return x;
    }
  };
  const bin = (p) => {
    let l = prim();
    for (;;) {
      const op = peek(), q = PREC[op];
      if (!q || q < p) return l;
      i++; l = { k: 'bin', op, l, r: bin(q + 1) };
    }
  };
  try { const x = bin(1); e.x = i === e.b ? x : null; } catch { e.x = null; }
  return e.x;
}
const exprOf = (s) => { const T = tokens(s); return parseExpr({ a: 0, b: T.length, T }); };

// ---- abstract values: { u: sorted u32[] } | { b: bool } | { f: number } | SURF | undefined
const CAP = 512;
const SURF = { surf: true };
const U = (a) => { const s = [...new Set(a.map((v) => v >>> 0))].sort((x, y) => x - y); return s.length && s.length <= CAP ? { u: s } : undefined; };
const B = (b) => ({ b });
const join = (x, y) => {
  if (!x || !y) return undefined;
  if (x === y) return x;
  if (x.u && y.u) return U([...x.u, ...y.u]);
  if ('b' in x && x.b === y.b) return x;
  if ('f' in x && x.f === y.f) return x;
  return undefined;
};
function num(s) {
  if (/^0[xX]/.test(s)) return s.endsWith('i') ? undefined : U([parseInt(s, 16)]);
  if (/^\d+u?$/.test(s)) return U([+s.replace('u', '')]);
  if (/^\d+i$/.test(s)) return undefined;
  const v = parseFloat(s); return Number.isFinite(v) ? { f: v } : undefined;
}
const CMP = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b };
// Untyped literals may be signed, so results that wrap are not followed.
const ARI = { '+': (a, b) => a + b, '-': (a, b) => a - b, '*': (a, b) => a * b, '&': (a, b) => a & b, '|': (a, b) => a | b, '^': (a, b) => a ^ b,
  '>>': (a, b) => a >>> (b & 31), '<<': (a, b) => a * 2 ** (b & 31), '/': (a, b) => (b ? Math.floor(a / b) : a), '%': (a, b) => (b ? a % b : 0) };

const WRAP = { '+': 1, '-': 1, '*': 1, '<<': 1 };

class Eval {
  /** env: { fam, param, fixed: Map private -> value } */
  constructor(M, env) { this.M = M; this.env = env; this.memo = new Map(); this.depth = 0; this.budget = 4000; }

  global(n) {
    if (n === 'true') return B(true);
    if (n === 'false') return B(false);
    if (this.env.fixed?.has(n)) return this.env.fixed.get(n);
    const c = this.M.consts.get(n);
    if (c === undefined) return undefined;
    this.M.cv ??= new Map();
    if (!this.M.cv.has(n)) { this.M.cv.set(n, undefined); let v; try { v = new Eval(this.M, {}).ev(exprOf(c), new Map()); } catch { v = undefined; } this.M.cv.set(n, v); }
    return this.M.cv.get(n);
  }

  /** A test such as `f < 16u || f > 19u` that holds alike for every family, though neither half does. */
  each(x, sc) {
    const fam = this.env.fam;
    if (this.one || !fam || fam.u.length < 2 || fam.u.length > 64) return undefined;
    const many = [...sc].filter(([, v]) => v?.u?.length > 1);
    if (many.some(([, v]) => v.u.length !== fam.u.length || v.u.some((a, i) => a !== fam.u[i]))) return undefined;
    this.one = true;
    const s1 = new Map(sc);
    let all;
    for (const a of fam.u) {
      const v1 = { u: [a] };
      this.env.fam = v1;
      for (const [k] of many) s1.set(k, v1);
      const v = this.ev(x, s1);
      if (!v || !('b' in v) || (all !== undefined && all !== v.b)) { all = undefined; break; }
      all = v.b;
    }
    this.env.fam = fam; this.one = false;
    return all === undefined ? undefined : B(all);
  }

  ev(x, sc) {
    if (!x) return undefined;
    switch (x.k) {
      case 'num': return num(x.s);
      case 'id': return sc.has(x.s) ? sc.get(x.s) : this.global(x.s);
      case 'mem': return this.ev(x.x, sc) === SURF ? this.env[x.s === 'family' ? 'fam' : x.s === 'param' ? 'param' : ''] : undefined;
      case 'un': {
        const v = this.ev(x.x, sc);
        if (!v) return undefined;
        if (x.op === '!' && 'b' in v) return B(!v.b);
        if (x.op === '~' && v.u) return U(v.u.map((a) => ~a));
        if (x.op === '-' && 'f' in v) return { f: -v.f };
        return undefined;
      }
      case 'bin': {
        const l = this.ev(x.l, sc);
        if (x.op === '&&' || x.op === '||') {
          const stop = x.op === '||';
          if (l && l.b === stop) return l;
          const r = this.ev(x.r, sc);
          if (r && r.b === stop) return r;
          return l && r && 'b' in l && 'b' in r ? B(!stop) : this.each(x, sc);
        }
        if (!l) return undefined;
        const r = this.ev(x.r, sc);
        if (!r) return undefined;
        if (l.u && r.u) {
          if (l.u.length * r.u.length > 4096) return undefined;
          if (CMP[x.op]) { let t = 0, f = 0; for (const a of l.u) for (const b of r.u) CMP[x.op](a, b) ? t++ : f++; return t && f ? undefined : B(t > 0); }
          if (ARI[x.op]) { const o = []; for (const a of l.u) for (const b of r.u) { const v = ARI[x.op](a, b); if ((x.op in WRAP) && (v < 0 || v > 0x7fffffff)) return undefined; o.push(v); } return U(o); }
          return undefined;
        }
        if ('f' in l && 'f' in r && CMP[x.op]) { const a = Math.fround(l.f), b = Math.fround(r.f); return a === b || Math.abs(a - b) > 1e-5 * Math.max(Math.abs(a), Math.abs(b)) ? B(CMP[x.op](a, b)) : undefined; }
        if ('b' in l && 'b' in r) {
          if (x.op === '==') return B(l.b === r.b); if (x.op === '!=') return B(l.b !== r.b);
          if (x.op === '&') return B(l.b && r.b); if (x.op === '|') return B(l.b || r.b);
        }
        return undefined;
      }
      case 'call': {
        if (x.tmpl) return undefined;
        if (x.f === 'select' && x.args.length === 3) {
          const c = this.ev(x.args[2], sc);
          if (c && 'b' in c) return this.ev(x.args[c.b ? 1 : 0], sc);
          return join(this.ev(x.args[0], sc), this.ev(x.args[1], sc));
        }
        if ((x.f === 'min' || x.f === 'max') && x.args.length === 2) {
          const a = this.ev(x.args[0], sc), b = a?.u && this.ev(x.args[1], sc);
          if (!b?.u || a.u.length * b.u.length > 4096) return undefined;
          const o = []; for (const p of a.u) for (const q of b.u) o.push(Math[x.f](p, q)); return U(o);
        }
        if (x.f === 'u32' && x.args.length === 1) { const v = this.ev(x.args[0], sc); return v?.u ? v : v && 'b' in v ? U([+v.b]) : undefined; }
        const f = this.M.fns.get(x.f);
        if (!f) return undefined;
        if (f.ret === 'Surf') return this.env.fam ? SURF : undefined;
        if (f.ret !== 'bool' && f.ret !== 'u32') return undefined;
        if (f.text.length > 1500 || this.depth > 4 || this.budget <= 0) return undefined;
        const args = x.args.map((a) => this.ev(a, sc));
        if (!args.some(Boolean)) return undefined;
        const key = x.f + JSON.stringify(args) + (this.one ? '@' + this.env.fam.u[0] : '');
        if (this.memo.has(key)) return this.memo.get(key);
        this.budget--; this.depth++;
        const v = this.run(f, args, false).ret;
        this.depth--; this.memo.set(key, v);
        return v;
      }
    }
    return undefined;
  }

  /** Walks f, folding what is known. Returns { code, ret, calls, writes }. */
  run(f, args, emit = true) {
    const M = this.M, ast = parseBody(M, f);
    const out = { code: null, ret: undefined, calls: new Set(), writes: new Set(), rets: 0 };
    if (!ast) { out.code = f.text; for (const c of f.calls) out.calls.add(c); for (const p of M.privs.keys()) if (f.ids.has(p)) out.writes.add(p); return out; }
    const note = (e) => {
      if (!e) return '';
      for (let i = e.a; i < e.b; i++) { const t = e.T[i]; if (t.k === 'i' && e.T[i + 1]?.s === '(' && M.fns.has(t.s)) out.calls.add(t.s); }
      return emit ? this.fold(e, cur) : '';
    };
    let cur = new Map(f.params.map((p, i) => [p.name, args[i]]));
    const val = (e) => (e ? this.ev(parseExpr(e), cur) : undefined);
    const root = (e) => { for (let i = e.a; i < e.b; i++) if (e.T[i].k === 'i') return e.T[i].s; return ''; };
    const kill = (n) => { if (cur.has(n)) { if (cur.get(n) !== SURF) cur.set(n, undefined); } };
    // Locals a statement may change.
    const touched = (s, acc = new Set()) => {
      if (!s) return acc;
      if (s.k === 'set') acc.add(root(s.lhs));
      for (const e of [s.e, s.c, s.init?.k ? null : s.init, s.rhs]) if (e) for (let i = e.a; i < e.b - 1; i++) if (e.T[i].s === '&' && e.T[i + 1].k === 'i') acc.add(e.T[i + 1].s);
      if (s.list) for (const q of s.list) touched(q, acc);
      if (s.k === 'if') { touched(s.yes, acc); touched(s.no, acc); }
      if (s.k === 'loop') { touched(s.init, acc); touched(s.step, acc); touched(s.body, acc); }
      if (s.k === 'switch') for (const c of s.cases) touched(c.body, acc);
      return acc;
    };
    const addr = (e) => { if (e) for (let i = e.a; i < e.b - 1; i++) if (e.T[i].s === '&' && e.T[i + 1].k === 'i') { const n = e.T[i + 1].s; kill(n); if (!cur.has(n) && M.privs.has(n)) out.writes.add(n); } };
    const use = (e) => { addr(e); return note(e); };
    const merge = (a, b) => { for (const k of a.keys()) a.set(k, join(a.get(k), b.get(k))); };

    // Each returns [code, ends].
    const scoped = (blk) => {
      const inner = [];
      let code = '', ends = false;
      for (const s of blk.list) {
        if (s.k === 'decl') inner.push([s.name, cur.has(s.name), cur.get(s.name)]);
        const [c, e] = one(s);
        code += c;
        if (e) { ends = true; break; }
      }
      for (let i = inner.length - 1; i >= 0; i--) { const [n, had, v] = inner[i]; if (had) cur.set(n, v); else cur.delete(n); }
      return [code, ends];
    };
    const one = (s) => {
      switch (s.k) {
        case 'block': { const [c, e] = scoped(s); return [`{\n${c}}\n`, e]; }
        case 'decl': {
          const v = val(s.init), c = use(s.init);
          cur.set(s.name, s.type && !/^(u32|bool|f32|Surf)$/.test(s.type) ? undefined : v);
          return [`${s.kind} ${s.name}${s.type ? ': ' + s.type : ''}${s.init ? ' = ' + c : ''};\n`, false];
        }
        case 'set': {
          const n = root(s.lhs), whole = s.lhs.b - s.lhs.a === 1;
          const v = s.op === '=' && whole ? val(s.rhs) : undefined;
          const c = `${str(M, s.lhs)}${s.rhs ? ` ${s.op} ${use(s.rhs)}` : s.op};\n`;
          if (cur.has(n)) { if (whole) cur.set(n, v); else kill(n); }
          else if (M.privs.has(n) && !(whole && s.op === '=' && v && same(v, initial(M, n)))) out.writes.add(n);
          return [c, false];
        }
        case 'expr': return [use(s.e) + ';\n', false];
        case 'ret': {
          const v = val(s.e);
          out.ret = out.rets++ ? join(out.ret, v) : v;
          return [`return${s.e ? ' ' + use(s.e) : ''};\n`, true];
        }
        case 'jump': return [s.s + ';\n', s.s !== 'discard'];
        case 'if': {
          const c = val(s.c);
          if (c && 'b' in c && pure(M, s.c)) {
            const pick = c.b ? s.yes : s.no;
            if (!pick) return ['', false];
            const [code, e] = scoped(pick);
            return [`{\n${code}}\n`, e];
          }
          const cond = use(s.c), before = new Map(cur);
          const [a, ea] = scoped(s.yes), after = cur;
          cur = new Map(before);
          const [b, eb] = s.no ? scoped(s.no) : ['', false];
          if (ea && !eb) { /* keep cur */ } else if (eb && !ea) cur = after; else merge(cur, after);
          return [`if ${cond} {\n${a}}${s.no ? ` else {\n${b}}` : ''}\n`, ea && eb];
        }
        case 'loop': {
          const had = s.init?.k === 'decl' ? [s.init.name, cur.has(s.init.name), cur.get(s.init.name)] : null;
          const init = s.init ? one(s.init)[0].trim().replace(/;$/, '') : '';
          const t = touched(s); for (const n of t) kill(n);
          const c = use(s.c), [body] = scoped(s.body), step = s.step ? one(s.step)[0].trim().replace(/;$/, '') : '';
          for (const n of t) kill(n);
          if (had) { if (had[1]) cur.set(had[0], had[2]); else cur.delete(had[0]); }
          return [`for (${init}; ${c}; ${step}) {\n${body}}\n`, false];
        }
        case 'switch': {
          const v = val(s.e);
          let keep = s.cases;
          if (v?.u && pure(M, s.e)) {
            const sels = s.cases.map((c) => c.sel.map((q) => this.ev(exprOf(q), cur)));
            if (sels.every((l) => l.every((q) => q?.u?.length === 1))) {
              const hit = new Set();
              for (const a of v.u) { let k = sels.findIndex((l) => l.some((q) => q.u[0] === a)); if (k < 0) k = s.cases.findIndex((c) => c.dflt); hit.add(k); }
              if (hit.size === 1) {
                const c = s.cases[[...hit][0]];
                if (!c) return ['', false];
                if (!breaks(c.body)) { const [code, e] = scoped(c.body); return [`{\n${code}}\n`, e]; }
              }
              keep = s.cases.filter((_, k) => hit.has(k));
              if (!keep.some((c) => c.dflt)) keep[keep.length - 1] = { ...keep.at(-1), sel: [], dflt: true };
            }
          }
          const sel = use(s.e), before = new Map(cur); let acc = null, all = true, code = `switch ${sel} {\n`;
          for (const c of keep) {
            cur = new Map(before);
            const [b, e] = scoped(c.body), end = e && !breaks(c.body);
            if (!end) { all = false; if (acc) merge(acc, cur); else acc = cur; }
            const head = c.sel.length ? `case ${[...c.sel, ...(c.dflt ? ['default'] : [])].join(', ')}` : 'default';
            code += `${head}: {\n${b}}\n`;
          }
          cur = acc ?? before;
          return [code + '}\n', all];
        }
      }
      throw new Error('ufast: statement');
    };
    const [code, ends] = scoped(ast);
    if (!ends && f.ret) out.ret = undefined;
    out.code = code;
    return out;
  }

  /** Source of an expression, with select() on a known condition replaced by the chosen side. */
  fold(e, sc) {
    const M = this.M, T = e.T;
    let o = '', at = e.b > e.a ? T[e.a].a : 0;
    for (let i = e.a; i < e.b; i++) {
      if (T[i].s !== 'select' || T[i + 1]?.s !== '(') continue;
      let d = 0; const cuts = [i + 1]; let j = i + 1;
      for (; j < e.b; j++) { const s = T[j].s; if (s === '(' || s === '[') d++; else if (s === ')' || s === ']') { if (!--d) break; } else if (s === ',' && d === 1) cuts.push(j); }
      if (cuts.length !== 3 || j >= e.b) continue;
      const parts = [0, 1, 2].map((k) => ({ a: cuts[k] + 1, b: k < 2 ? cuts[k + 1] : j, T }));
      const c = this.ev(parseExpr(parts[2]), sc);
      if (!c || !('b' in c) || !parts.every((p) => pure(M, p))) continue;
      const pick = parts[c.b ? 1 : 0];
      // A bare literal could change the type of the surrounding expression.
      if (pick.b - pick.a === 1 && T[pick.a].k === 'n' && !/[uif]$/.test(T[pick.a].s)) continue;
      o += M.t.slice(at, T[i].a) + '(' + this.fold(pick, sc) + ')';
      at = T[j].b; i = j;
    }
    return e.b > e.a ? o + M.t.slice(at, T[e.b - 1].b) : '';
  }
}

const same = (a, b) => !!a && !!b && JSON.stringify(a) === JSON.stringify(b);
function initial(M, n) {
  const p = M.privs.get(n);
  if (!p) return undefined;
  if ('v0' in p) return p.v0;
  let v;
  if (p.type === 'bool' || p.type === 'u32' || p.type === 'f32') {
    if (p.init === undefined) v = p.type === 'bool' ? B(false) : p.type === 'u32' ? U([0]) : { f: 0 };
    else { try { v = new Eval(M, {}).ev(exprOf(p.init), new Map()); } catch { v = undefined; } }
    if (v && p.type === 'f32' && v.u) v = { f: v.u[0] };
  }
  return (p.v0 = v);
}
function breaks(s) {
  if (!s) return false;
  if (s.k === 'jump') return s.s === 'break';
  if (s.list) return s.list.some(breaks);
  if (s.k === 'if') return breaks(s.yes) || breaks(s.no);
  return false;
}

/** Whether evaluating the expression has no effect beyond its value. */
function pure(M, e) {
  for (let i = e.a; i < e.b; i++) { const t = e.T[i]; if (t.k === 'i' && e.T[i + 1]?.s === '(' && M.fns.has(t.s) && effects(M, t.s).size) return false; }
  return true;
}
/** Private variables f may write, directly or below; '*' for anything else observable. */
export function effects(M, name) {
  const f = M.fns.get(name);
  if (f.fx) return f.fx;
  f.fx = new Set();
  for (const n of reach(M, [name])) {
    const g = M.fns.get(n);
    if (/\bdiscard\b|\btextureStore\b|\batomic\w*\s*\(/.test(g.text) || (M.shared && storageWrite(M, g))) f.fx.add('*');
    for (const p of M.privs.keys()) if (g.ids.has(p) && writes(g.text, p)) f.fx.add(p);
  }
  return f.fx;
}
function storageWrite(M, g) {
  for (const m of M.outer.matchAll(/var\s*<\s*storage\s*,\s*read_write\s*>\s*(\w+)/g)) if (g.ids.has(m[1]) && writes(g.text, m[1])) return true;
  return false;
}
const writes = (text, p) => new RegExp(`(?<![.\\w])${p}\\s*(?:\\.\\w+|\\[[^\\]]*\\])*\\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\\+\\+|--)|(?<!&)&\\s*${p}\\b`).test(text);

/** Fields of Surf that code reachable from `roots` may change, or null when it builds surfaces of its own. */
export function changed(M, roots) {
  const out = new Set();
  for (const p of M.privs.values()) if (/\bSurf\b/.test(p.type ?? p.init ?? '')) return null;
  if ([...M.outer.matchAll(/struct\s+(\w+)\s*\{([^}]*)\}/g)].some((m) => /:\s*(array<\s*)?Surf\b/.test(m[2]))) return null;
  for (const n of reach(M, roots)) {
    const t = M.fns.get(n).text;
    if (/\bSurf\s*\(|\bvar\s+\w+\s*:\s*Surf\s*;/.test(t)) return null;
    for (const m of t.matchAll(/\.\s*(family|param|alpha)\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\+\+|--)/g)) out.add(m[1]);
    for (const m of t.matchAll(/(?<!&)&\s*\(?\*?[\w.()]*\.\s*(family|param|alpha)\b/g)) out.add(m[1]);
  }
  return out;
}

/** When on, rewritten sources name the families they were specialized for. */
export const tagFams = { on: false };

/**
 * Specializes the code below `roots` for surfaces of the given families and params.
 * Returns { bodies: Map fn -> code, live: Set, size }.
 */
export function specialize(M, roots, fams, params) {
  const env = { fam: fams && U(fams), param: params && U(params), fixed: new Map() };
  const cands = [...M.privs.keys()].filter((p) => initial(M, p));
  for (const p of cands) env.fixed.set(p, initial(M, p));
  for (let round = 0; ; round++) {
    const E = new Eval(M, env), bodies = new Map(), live = new Set(), written = new Set(), todo = [...roots];
    while (todo.length) {
      const n = todo.pop();
      if (live.has(n) || !M.fns.has(n)) continue;
      live.add(n);
      const f = M.fns.get(n), r = E.run(f, f.params.map((p) => (p.type === 'Surf' && env.fam ? SURF : undefined)));
      bodies.set(n, r.code);
      for (const w of r.writes) written.add(w);
      todo.push(...r.calls);
    }
    const drop = [...env.fixed.keys()].filter((p) => written.has(p));
    if (!drop.length || round > 6) {
      if (drop.length) { env.fixed.clear(); continue; }
      let size = 0; for (const c of bodies.values()) size += c.length;
      if (fams && !params) bodies.fams = fams;
      return { bodies, live, size };
    }
    for (const p of drop) env.fixed.delete(p);
  }
}

/** The module with the given function bodies replaced. */
export function rewrite(M, bodies) {
  let o = '', at = 0;
  for (const f of M.fns.values()) {
    const b = bodies.get(f.name);
    if (b === undefined || b === f.text) continue;
    o += M.src.slice(at, f.body + 1) + '\n' + b; at = f.end;
  }
  return o + M.src.slice(at) + (bodies.fams && tagFams.on ? `\n//fams:${bodies.fams.join(',')};\n` : '');
}

export { parseBody, str };
