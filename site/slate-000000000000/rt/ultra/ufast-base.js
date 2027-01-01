// Skips work whose result a hook throws away. The host computes `base` before calling each hook chain; here that
// computation moves behind the hook's own tests, or goes away when no path reads it.

import { read, reach, split, effects, parseBody, str, rewrite } from './ufast-wgsl.js';

const has = (t, n) => new RegExp(`(?<![.\\w])${n}\\b`).test(t);
const DERIV = /\b(dpdx|dpdy|fwidth)\w*\s*\(|\btextureSample(Bias|Compare)?\s*\(/;

function close(t, at) {
  let d = 0;
  for (let i = at; i < t.length; i++) { if (t[i] === '(') d++; else if (t[i] === ')' && !--d) return i; }
  return -1;
}
const callsIn = (M, t) => [...t.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]).filter((n) => M.fns.has(n));
const fxOf = (M, t) => { const s = new Set(); for (const c of callsIn(M, t)) for (const e of effects(M, c)) s.add(e); return s; };
const below = (M, t) => [...reach(M, callsIn(M, t))].map((n) => M.fns.get(n));
const weight = (M, t) => below(M, t).reduce((s, f) => s + f.text.length, t.length) + (/\btexture\w+\s*\(/.test(t) ? 400 : 0);
const zero = (type) => `${type}()`;

/** Renames identifiers in an expression. */
const subst = (t, map) => t.replace(/(?<![.\w])([A-Za-z_]\w*)\b(?!\s*\()/g, (n) => (map.has(n) ? map.get(n) : n));

/** The whole call in `t`, if t is exactly one call. */
function sole(M, t) {
  const m = /^\s*([A-Za-z_]\w*)\s*\(/.exec(t);
  if (!m || !M.fns.has(m[1])) return null;
  const a = m[0].length - 1, b = close(t, a);
  return b >= 0 && !t.slice(b + 1).trim() ? { f: M.fns.get(m[1]), args: split(t.slice(a + 1, b)) } : null;
}

/** Follows `return g(...)` forwarders to the function that does the work. */
function target(M, f, args) {
  for (let i = 0; i < 6; i++) {
    const m = /^\s*return\s+([\s\S]*?);\s*$/.exec(f.text), c = m && sole(M, m[1]);
    if (!c) break;
    const map = new Map(f.params.map((p, k) => [p.name, args[k]]));
    args = c.args.map((a) => subst(a, map)); f = c.f;
  }
  return { f, args };
}

/** Statements of a chain uHook_x as [{ f, args }] over the chain's own parameters, input last. */
function chain(M, f) {
  const m = /^\s*var r = (\w+);([\s\S]*)return r;\s*$/.exec(f.text);
  if (!m) return null;
  const out = [];
  for (const st of m[2].split(';').map((s) => s.trim()).filter(Boolean)) {
    const q = /^r\s*=\s*([\s\S]*)$/.exec(st), c = q && sole(M, q[1]);
    if (!c || c.args.at(-1) !== 'r') return null;
    out.push(c);
  }
  return out;
}

const text = (M, s) => {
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
};
const flat = (list) => list.flatMap((s) => (s.k === 'block' && !s.list.some((q) => q.k === 'decl') ? flat(s.list) : [s]));
const ends = (s) => s.k === 'ret' || (s.k === 'block' && s.list.length > 0 && ends(s.list.at(-1))) || (s.k === 'if' && !!s.no && ends(s.yes) && ends(s.no));

/**
 * Body of f with parameter p supplied on demand by expression E.
 * Returns { body, saved } where saved is 'all', 'some' or null.
 */
function sink(M, f, p, E) {
  const ast = parseBody(M, f);
  if (!ast) return null;
  if (!has(f.text, p)) return { body: f.text, saved: 'all' };
  const reads = new Set(); for (const g of below(M, E)) for (const v of M.privs.keys()) if (g.ids.has(v)) reads.add(v);
  for (const v of M.privs.keys()) if (has(E, v)) reads.add(v);
  const disturbs = (t) => {
    for (const w of fxOf(M, t)) if (w === '*' || reads.has(w)) return true;
    for (const v of reads) if (new RegExp(`(?<![.\\w])${v}\\s*(\\.\\w+)*\\s*[-+*/]?=(?!=)`).test(t)) return true;
    return /\bdiscard\b/.test(t);
  };
  const list = flat(ast.list);
  let head = '', skipped = false, i = 0;
  const now = `let ${p} = ${E};\n`;
  for (; i < list.length; i++) {
    const s = list[i], t = text(M, s);
    if (!has(t, p)) {
      if (disturbs(t)) break;
      head += t;
      if (s.k === 'if' && /\breturn\b/.test(t)) skipped = true;
      if (ends(s)) return { body: head, saved: 'all' };
      continue;
    }
    // A guard that hands the input back, or that finishes without needing it on one side.
    if (s.k === 'if' && !s.no && !has(str(M, s.c), p) && ends(s.yes)) {
      const inner = s.yes.list.map((q) => text(M, q)).join('');
      head += `if ${str(M, s.c)} {\n${now}${inner}}\n`; skipped = true;
      continue;
    }
    if (s.k === 'if' && s.no && !has(str(M, s.c), p) && ends(s.yes) && ends(s.no)) {
      const a = s.yes.list.map((q) => text(M, q)).join(''), b = s.no.list.map((q) => text(M, q)).join('');
      if (has(a, p) !== has(b, p)) return { body: `${head}if ${str(M, s.c)} {\n${has(a, p) ? now : ''}${a}} else {\n${has(b, p) ? now : ''}${b}}\n`, saved: 'some' };
    }
    break;
  }
  const rest = list.slice(i).map((q) => text(M, q)).join('');
  if (!has(rest, p)) return { body: head + rest, saved: 'some' };
  return skipped ? { body: head + now + rest, saved: 'some' } : null;
}

/**
 * Rewrites hook chains in `src` so that `base` is computed only where it is read.
 * Returns { src, saved: [description] }.
 */
export function skipBase(src) {
  const M = read(src), saved = [], bodies = new Map();
  let extra = '', n = 0;
  // A private variable nobody reads may be left unwritten.
  // Reads that only feed a hook parameter nobody uses do not count.
  const idle = (f) => {
    const q = /^\s*return\s+([\s\S]*?);\s*$/.exec(f.text), c = q && sole(M, q[1]), ch = c && chain(M, c.f);
    if (!ch) return f.text;
    let t = f.text;
    c.args.forEach((a, i) => {
      if (!M.privs.has(a) || i === c.args.length - 1) return;
      const used = ch.some((h) => { const T = target(M, h.f, h.args); return T.args.some((x, j) => has(x, c.f.params[i].name) && has(T.f.text, T.f.params[j].name)); });
      if (!used) t = t.replace(new RegExp(`\\b${a}\\b`, 'g'), '_');
    });
    return t;
  };
  const unread = new Set([...M.privs.keys()].filter((v) => ![...M.fns.values()].some((f) => f.ids.has(v) && has(idle(f).replace(new RegExp(`(?<![.\\w])${v}\\s*=(?!=)`, 'g'), ''), v))));
  const quiet = (fx) => [...fx].every((w) => unread.has(w));
  const harmless = (x) => quiet(fxOf(M, x));

  // Hooks that hand their input straight back leave the chain.
  const chains = new Map();
  for (const f of M.fns.values()) {
    if (!/^uHook_/.test(f.name) || f.name === 'uHook_surface') continue;
    const c = chain(M, f);
    if (!c) continue;
    const live = c.filter((h) => {
      const T = target(M, h.f, h.args), k = T.args.lastIndexOf('r');
      if (k < 0) return true;
      const p = T.f.params[k].name;
      return !new RegExp(`^\\s*return\\s+${p}\\s*;\\s*$`).test(T.f.text);
    });
    // Everything before a hook that never reads its input is dead.
    let from = 0;
    live.forEach((h, i) => { const T = target(M, h.f, h.args), k = T.args.lastIndexOf('r'); if (k >= 0 && !has(T.f.text, T.f.params[k].name) && live.slice(0, i).every((g) => quiet(effects(M, g.f.name)))) from = i; });
    chains.set(f.name, { f, live: live.slice(from), dead: from > 0 });
  }

  // `var x = E; ... x = uHook_k(..., x);`: E is computed only when the hook's leading tests say it will be read.
  function inline(t, at, b, C, args, E, type) {
    const v = E;
    const pre = new RegExp(`(^|[;{}])\\s*${v}\\s*=\\s*$`).exec(t.slice(0, at));
    if (!pre || !/^\s*;/.test(t.slice(b + 1))) return null;
    const st = pre.index + pre[1].length;
    const dm = new RegExp(`\\bvar\\s+${v}\\s*=\\s*([^;]+);`).exec(t.slice(0, st));
    if (!dm) return null;
    const init = dm[1].trim(), between = t.slice(dm.index + dm[0].length, st);
    if (has(between, v) || has(init, v) || args.slice(0, -1).some((x) => has(x, v))) return null;
    if (weight(M, init) <= 200 || !harmless(init) || DERIV.test(init) || below(M, init).some((g) => DERIV.test(g.text))) return null;
    let d = 0; for (const ch of between) { if (ch === '{') d++; else if (ch === '}' && --d < 0) return null; }
    if (d || /\b(return|discard|break|continue)\b/.test(between)) return null;
    const ids = [...new Set(init.match(/(?<![.\w])[A-Za-z_]\w*/g) ?? [])];
    for (const id of ids) if (assigns(between, id) || new RegExp(`\\b(let|var|const)\\s+${id}\\b`).test(between)) return null;
    const reads = new Set(ids.filter((x) => M.privs.has(x)));
    for (const g of below(M, init)) for (const x of M.privs.keys()) if (g.ids.has(x)) reads.add(x);
    for (const w of fxOf(M, between)) if (w === '*' || reads.has(w)) return null;
    for (const x of reads) if (assigns(between, x)) return null;
    const map = new Map(C.f.params.map((p, k) => [p.name, args[k]]));
    const call = (h, input) => `${h.f.name}(${[...h.args.slice(0, -1).map((x) => subst(x, map)), input].join(', ')})`;
    const tail = t.slice(b + 1), lead = `${t.slice(0, dm.index)}var ${v}: ${type};${between}`;
    if (C.dead) { saved.push(`${C.f.name}: all`); return `${lead}${v} = ${C.live.reduce((acc, h) => call(h, acc), zero(type))}${tail}`; }
    const h = C.live[0], ha = h.args.slice(0, -1).map((x) => subst(x, map)), T = target(M, h.f, [...ha, '__ufE']);
    const k = T.args.indexOf('__ufE');
    if (k < 0 || T.args.filter((x) => has(x, '__ufE')).length !== 1) return null;
    const need = needs(M, T.f, T.f.params[k].name);
    if (!need) return null;
    const id = `ufNeeds${n++}`;
    extra += `fn ${id}(${T.f.params.filter((_, j) => j !== k).map((q) => `${q.name}: ${q.type}`).join(', ')}) -> bool {\n${need}}\n`;
    saved.push(`${C.f.name}: some`);
    return `${lead}if (${id}(${T.args.filter((_, j) => j !== k).join(', ')})) { ${v} = ${init}; }\n${v} = ${C.live.reduce((acc, g) => call(g, acc), v)}${tail}`;
  }

  for (const F of M.fns.values()) {
    if (/^uHook_|^u_/.test(F.name) || !/\buHook_|\buLeaf\(/.test(F.text)) continue;
    let t = F.text, changedAny = false;
    for (let guard = 0; guard < 16; guard++) {
      let done = true;
      for (const m of t.matchAll(/\b(uHook_\w+|uLeaf)\s*\(/g)) {
        const a = m.index + m[0].length - 1, b = close(t, a);
        if (b < 0) continue;
        let args = split(t.slice(a + 1, b)), name = m[1];
        if (name === 'uLeaf') {
          const w = M.fns.get('uLeaf'), q = w && /^\s*return\s+([\s\S]*?);\s*$/.exec(w.text), c = q && sole(M, q[1]);
          if (!c) continue;
          const map = new Map(w.params.map((p, k) => [p.name, `(${args[k]})`]));
          args = c.args.map((x) => (x === w.params.at(-1).name ? args.at(-1) : subst(x, map))); name = c.f.name;
        }
        const C = chains.get(name);
        if (!C) continue;
        const type = C.f.params.at(-1).type, E = args.at(-1);
        if (!/^(f32|vec[234]f|vec[234]<f32>)$/.test(type)) continue;
        const map = new Map(C.f.params.map((p, k) => [p.name, args[k]]));
        const call = (h, input) => `${h.f.name}(${[...h.args.slice(0, -1).map((x) => subst(x, map)), input].join(', ')})`;
        const costly = (x) => weight(M, x) > 200;
        const movable = (x) => harmless(x) && !DERIV.test(x) && !below(M, x).some((g) => DERIV.test(g.text));
        let rep = null;
        if (!C.live.length) { if (m[1] === 'uLeaf' || C.live.length !== chain(M, C.f).length) rep = `(${E})`; }
        else if (C.dead && movable(E) && !/^\w+$/.test(E)) { rep = C.live.reduce((acc, h) => call(h, acc), zero(type)); saved.push(`${name}: all`); }
        else if (costly(E) && movable(E)) {
          // Only inside a wrapper whose parameters are all E can read.
          const whole = new RegExp(`^\\s*return\\s+${m[1]}\\s*\\(`).test(t) && /^\s*;\s*$/.test(t.slice(b + 1));
          const h = C.live[0], T = target(M, h.f, [...h.args.slice(0, -1).map((x) => subst(x, map)), '__ufE']);
          const k = T.args.indexOf('__ufE');
          if (whole && k >= 0 && T.args.filter((x) => has(x, '__ufE')).length === 1) {
            const id = `ufLazy${n}`, p = T.f.params[k].name;
            // E is evaluated by a helper over the wrapper's parameters.
            const wp = F.params.map((q, j) => ({ ...q, as: `ufA${j}` }));
            const helper = `${id}e`;
            const r = sink(M, T.f, p, `${helper}(${wp.map((q) => q.as).join(', ')})`);
            if (r) {
              n++;
              const sig = [...T.f.params.filter((_, j) => j !== k), ...wp.map((q) => ({ name: q.as, type: q.type }))].map((q) => `${q.name}: ${q.type}`).join(', ');
              extra += `fn ${helper}(${F.args}) -> ${type} { return ${E}; }\nfn ${id}(${sig}) -> ${T.f.ret} {\n${r.body}}\n`;
              rep = C.live.slice(1).reduce((acc, g) => call(g, acc), `${id}(${[...T.args.filter((_, j) => j !== k), ...F.params.map((q) => q.name)].join(', ')})`);
              saved.push(`${name}: ${r.saved}`);
            }
          }
        }
        if (rep === null && C.live.length && /^\w+$/.test(E)) {
          const r = inline(t, m.index, b, C, args, E, type);
          if (r) { t = r; changedAny = true; done = false; break; }
        }
        if (rep !== null) { t = t.slice(0, m.index) + rep + t.slice(b + 1); changedAny = true; done = false; break; }
      }
      if (done) break;
    }
    if (changedAny) bodies.set(F.name, t);
  }
  return { src: saved.length ? rewrite(M, bodies) + '\n' + extra : src, saved };
}

const assigns = (t, id) => new RegExp(`(?<![.\\w])${id}\\s*(?:\\.\\w+|\\[[^\\]]*\\])*\\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\\+\\+|--)|(?<!&)&\\s*${id}\\b`).test(t);

/** Body of a test telling whether f will read parameter p, from the guards that open f; null when none decides. */
function needs(M, f, p) {
  const ast = parseBody(M, f);
  if (!ast) return null;
  let out = '', decides = false;
  for (const s of flat(ast.list)) {
    const t = text(M, s);
    if (fxOf(M, t).size && s.k !== 'if') break;
    if (s.k === 'decl' && !has(t, p)) { out += t; continue; }
    if (s.k === 'ret') { if (!has(t, p)) { out += 'return false;\n'; decides = true; } break; }
    if (s.k === 'if' && !s.no && ends(s.yes) && !has(str(M, s.c), p) && !fxOf(M, str(M, s.c)).size) {
      const r = has(t, p);
      if (!r) decides = true;
      out += `if ${str(M, s.c)} { return ${r}; }\n`; continue;
    }
    break;
  }
  return decides ? out + 'return true;\n' : null;
}
