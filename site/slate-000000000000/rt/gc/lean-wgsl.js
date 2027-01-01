// Small helpers over composed WGSL for the lean core.

import { read, reach, parseBody, str } from '../ultra/ufast-wgsl.js';

export const fl = (x) => { const s = String(+(+x).toPrecision(7)); return /[.e]/.test(s) ? s : s + '.0'; };
export const v3 = (a) => `vec3f(${a.map(fl).join(', ')})`;
export const squash = (t) => t.replace(/\s+/g, ' ').trim();

export function text(M, s) {
  switch (s.k) {
    case 'block': return `{\n${s.list.map((q) => text(M, q)).join('')}}\n`;
    case 'decl': return `${s.kind} ${s.name}${s.type ? ': ' + s.type : ''}${s.init ? ' = ' + str(M, s.init) : ''};\n`;
    case 'set': return `${str(M, s.lhs)}${s.rhs ? ` ${s.op} ${str(M, s.rhs)}` : s.op};\n`;
    case 'expr': return str(M, s.e) + ';\n';
    case 'ret': return `return${s.e ? ' ' + str(M, s.e) : ''};\n`;
    case 'jump': return s.s + ';\n';
    case 'if': return `if ${str(M, s.c)} ${text(M, s.yes)}${s.no ? `else ${text(M, s.no)}` : ''}`;
    case 'loop': { const h = (q) => (q ? text(M, q).trim().replace(/;$/, '') : ''); return `for (${h(s.init)}; ${s.c ? str(M, s.c) : ''}; ${h(s.step)}) ${text(M, s.body)}`; }
    case 'switch': return `switch ${str(M, s.e)} {\n${s.cases.map((c) => `${c.sel.length ? 'case ' + [...c.sel, ...(c.dflt ? ['default'] : [])].join(', ') : 'default'}: ${text(M, c.body)}`).join('')}}\n`;
  }
  throw new Error(`lean: statement ${s.k}`);
}
export const flat = (l) => l.flatMap((s) => (s.k === 'block' && !s.list.some((q) => q.k === 'decl') ? flat(s.list) : [s]));
export const body = (M, name) => { const f = M.fns.get(name); return f ? parseBody(M, f)?.list ?? null : null; };

/** Replaces whole function definitions. `map`: name -> new source ('' removes). */
export function redefine(src, map) {
  const M = read(src);
  let o = '', at = 0;
  for (const f of M.fns.values()) {
    if (!(f.name in map)) continue;
    o += src.slice(at, f.start) + map[f.name]; at = f.end + 1;
  }
  return o + src.slice(at);
}
/** Edits the body of one function; returns [src, changed]. */
export function edit(src, name, fn) {
  const f = read(src).fns.get(name);
  if (!f) return [src, false];
  const b = fn(src.slice(f.body + 1, f.end));
  return b == null || b === src.slice(f.body + 1, f.end) ? [src, false] : [src.slice(0, f.body + 1) + b + src.slice(f.end), true];
}

/** The module without functions `roots` never reach. */
export function prune(src, roots) {
  const M = read(src), keep = reach(M, roots);
  let o = '', at = 0, size = 0;
  for (const f of M.fns.values()) {
    if (keep.has(f.name)) { size += f.text.length; continue; }
    o += src.slice(at, f.start); at = f.end + 1;
  }
  return { src: o + src.slice(at), size };
}

const writes = (t, p) => new RegExp(`(?<![.\\w])${p}\\s*(?:\\.\\w+|\\[[^\\]]*\\])*\\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\\+\\+|--)`).test(t);

/** Private variables the code below `roots` writes, and reads. */
export function privs(M, roots) {
  const w = new Set(), r = new Set();
  for (const n of reach(M, roots)) {
    const f = M.fns.get(n);
    for (const p of M.privs.keys()) {
      if (!f.ids.has(p)) continue;
      if (writes(f.text, p)) w.add(p);
      if (new RegExp(`(?<![.\\w])${p}\\b`).test(f.text.replace(new RegExp(`(?<![.\\w])${p}\\s*=(?!=)`, 'g'), ''))) r.add(p);
    }
  }
  return { w, r };
}

/** Follows `return g(...)` wrappers down to the function doing the work. */
export function inner(M, name) {
  for (let i = 0; i < 6; i++) {
    const f = M.fns.get(name), m = f && /^\s*return\s+(\w+)\s*\(([\w\s,.]*)\);\s*$/.exec(f.text);
    if (!m || !M.fns.has(m[1])) return name;
    name = m[1];
  }
  return name;
}

/** Hook functions of a uHook_ chain, or null. */
export function chain(M, name) {
  const f = M.fns.get(name), m = f && /^\s*var r = (\w+);([\s\S]*)return r;\s*$/.exec(f.text);
  if (!m) return null;
  const out = [];
  for (const st of m[2].split(';').map((s) => s.trim()).filter(Boolean)) {
    const q = /^r\s*=\s*(\w+)\s*\(([^()]*)\)$/.exec(st);
    if (!q || !M.fns.has(q[1])) return null;
    out.push({ f: q[1], args: q[2].split(',').map((a) => a.trim()) });
  }
  return out;
}

/** Whether a hook hands its input back untouched. */
export function idle(M, name, depth = 0) {
  const f = M.fns.get(name);
  if (!f || depth > 5) return false;
  const last = f.params.at(-1)?.name;
  let t = f.text.replace(/[{}]/g, ' ').replace(/\blet\s+\w+\s*=\s*[\w.]+\s*&\s*255u\s*;|\blet\s+\w+\s*=\s*\w+\.family\s*;/g, '');
  t = squash(t);
  const m = /^return (.*);$/.exec(t);
  if (!m || m[1].includes(';')) return false;
  if (m[1] === last) return true;
  const c = /^(\w+)\s*\(([^()]*)\)$/.exec(m[1]);
  if (!c || !M.fns.has(c[1])) return false;
  const g = M.fns.get(c[1]), args = c[2].split(',').map((a) => a.trim());
  return args.at(-1) === last && g.params.length === args.length && idle(M, c[1], depth + 1);
}

/** Whether a predicate over the family is false for every family in `fams`. Terms on other fields count as unknown. */
export function never(M, name, fams) {
  const m = /^let (\w+) = s\.family & 255u; return ([^;]+);$/.exec(squash(M.fns.get(name)?.text ?? ''));
  if (!m) return false;
  const f = m[1];
  // Split the disjunction at top level.
  const terms = []; let d = 0, at = 0; const e = m[2];
  for (let i = 0; i < e.length; i++) {
    if (e[i] === '(') d++; else if (e[i] === ')') d--;
    else if (!d && e.startsWith('||', i)) { terms.push(e.slice(at, i).trim()); at = i + 2; i++; }
  }
  terms.push(e.slice(at).trim());
  const OPS = { '==': (a, b) => a === b, '!=': (a, b) => a !== b, '<': (a, b) => a < b, '>': (a, b) => a > b, '<=': (a, b) => a <= b, '>=': (a, b) => a >= b };
  const cmp = new RegExp(`^${f} (==|!=|<=|>=|<|>) (\\d+)u$`);
  return fams.every((v) => terms.every((t) => {
    if (t === 'false') return true;
    const body = t.startsWith('(') && t.endsWith(')') ? t.slice(1, -1) : t;
    if (/\|\||\(/.test(body)) return false;
    return body.split('&&').some((c) => { const q = cmp.exec(c.trim()); return q && !OPS[q[1]](v, +q[2]); });
  }));
}

/** Simplifies boolean logic over literals. */
export function logic(s) {
  for (let i = 0, was; i < 6 && was !== s; i++) {
    was = s;
    s = s.replace(/\(\s*(true|false)\s*\)/g, (m, v, at) => (/[\w)\]]\s*$/.test(s.slice(Math.max(0, at - 8), at)) && !/\b(return|if)\s+$/.test(s.slice(Math.max(0, at - 8), at)) ? m : v))
      .replace(/!(true|false)\b/g, (_, v) => String(v !== 'true'))
      .replace(/\b(true|false) && (true|false)\b(?!\s*[=!<>])/g, (m, a, b, at) => (/[=!<>]\s*$/.test(s.slice(Math.max(0, at - 4), at)) ? m : String(a === 'true' && b === 'true')))
      .replace(/\b(true|false) \|\| (true|false)\b(?!\s*(&&|[=!<>]))/g, (m, a, b, at) => (/(&&|[=!<>])\s*$/.test(s.slice(Math.max(0, at - 4), at)) ? m : String(a === 'true' || b === 'true')));
  }
  return s;
}
