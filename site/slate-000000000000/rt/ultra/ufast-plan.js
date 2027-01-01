// Chooses material groups for ufast from the code each family reaches, and rewrites the culling and draw shaders.

import { FAMILY } from '../format.js';
import { splitBy } from './ufast-split.js';
import { specialize, changed, reach } from './ufast-wgsl.js';

export const MAXG = 8; // most groups; each takes an eighth of a bucket's depth bins
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);

/** Families the layers declare: Map family -> { fam, w }. Each layer weighs the same, shared among its families. */
export function census(layers) {
  const out = new Map();
  for (const L of layers ?? []) {
    const n = new Map();
    for (const m of L.materials ?? []) { const f = famOf(m.family); n.set(f, (n.get(f) ?? 0) + 1); }
    let tris = 0;
    for (const c of L.cells ?? []) tris += c.tris ?? 0;
    for (const m of L.models ?? []) tris += (m.levels?.[0]?.tris ?? 0) * 4;
    const tot = [...n.values()].reduce((x, y) => x + Math.sqrt(y), 0), lw = Math.sqrt(1 + tris / 1e5);
    for (const [f, k] of n) { const e = out.get(f) ?? out.set(f, { fam: f, w: 0 }).get(f); e.w += lw * Math.sqrt(k) / tot; }
  }
  return out;
}

const ROOTS = ['surface', 'light'];

/**
 * Groups families whose specialized code overlaps. Plugin families of one block of sixteen start together;
 * the cheapest unions follow until at most `most` groups remain. Returns [{ fams, spec, plainAlpha, discards }] or null.
 */
export function plan(M, seen, most = MAXG) {
  if (!M.fns.has('surface') || !M.fns.has('light') || !seen.size) return null;
  const ch = changed(M, ROOTS);
  if (!ch || ch.has('family')) return null;
  const make = (fams, w) => {
    const spec = specialize(M, ROOTS, fams, null);
    return { fams, w, spec, sz: new Map([...spec.bodies].map(([k, c]) => [k, c.length])) };
  };
  const seeds = new Map();
  for (const e of seen.values()) { const k = e.fam >= 16 ? 1000 + (e.fam >> 4) : e.fam; const q = seeds.get(k) ?? seeds.set(k, { fams: [], w: 0 }).get(k); q.fams.push(e.fam); q.w += e.w; }
  let G = [...seeds.values()].map((q) => make(q.fams, q.w));
  // Extra code each pixel of the two would carry, weighted by how much of the scene they likely cover.
  const cost = (a, b) => {
    let u = 0;
    for (const [k, v] of a.sz) u += Math.max(v, b.sz.get(k) ?? 0);
    for (const [k, v] of b.sz) if (!a.sz.has(k)) u += v;
    const x = (u - a.spec.size) / a.spec.size, y = (u - b.spec.size) / b.spec.size;
    return x * x * a.w + y * y * b.w;
  };
  const total = G.reduce((x, g) => x + g.w, 0);
  for (;;) {
    let best = null, bc = Infinity;
    for (let i = 0; i < G.length; i++) for (let j = i + 1; j < G.length; j++) { const c = cost(G[i], G[j]); if (c < bc) { bc = c; best = [i, j]; } }
    if (!best || (G.length <= most && bc > 0.0005 * total)) break;
    const [i, j] = best, g = make([...G[i].fams, ...G[j].fams], G[i].w + G[j].w);
    G = G.filter((_, k) => k !== i && k !== j); G.push(g);
  }
  for (const g of G) {
    g.fams.sort((a, b) => a - b);
    const c = changedIn(M, g.spec);
    g.plainAlpha = !c.alpha; g.discards = c.discard;
  }
  return G.sort((a, b) => a.fams[0] - b.fams[0]);
}

/** Whether specialized surface code may change alpha or discard. */
export function changedIn(M, s) {
  const seen = new Set(), todo = ['surface'];
  let alpha = false, discard = false;
  while (todo.length) {
    const n = todo.pop();
    if (seen.has(n)) continue;
    seen.add(n);
    const t = s ? s.bodies.get(n) : M.fns.get(n)?.text;
    if (t === undefined) continue;
    if (/\.\s*alpha\s*(?:[-+*/]?=(?!=)|\+\+|--)|(?<!&)&\s*[\w.()*]*\.\s*alpha\b|\bSurf\s*\(|\bvar\s+\w+\s*:\s*Surf\s*;/.test(t)) alpha = true;
    if (/\bdiscard\b/.test(t)) discard = true;
    for (const m of t.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)) if (M.fns.has(m[1])) todo.push(m[1]);
  }
  for (const n of s ? s.live : reach(M, ['light'])) if (/\bdiscard\b/.test(s ? s.bodies.get(n) : M.fns.get(n).text)) discard = true;
  return { alpha, discard };
}

// ---- culling
export const SLOTS = [0, 1, 3, 4]; // buckets that are split: opaque, cutout, late opaque, late cutout

/** Words of per-group draw arguments appended to the counters. */
export const argWords = (banks) => banks * SLOTS.length * MAXG * 8;

const swap = (s, a, b) => { if (!s.includes(a)) throw new Error(`ufast: anchor missing: ${a}`); return s.replace(a, () => b); };

/**
 * Orders each split bucket by group, keeping the bucket's own range whole. `table` maps family to group.
 * `at` is the first appended counter word.
 */
export function cullPatch(src, table, at, banks) {
  let s = src;
  const S = (a, b) => { s = swap(s, a, b); };
  const words = [];
  for (let i = 0; i < 32; i++) { let w = 0; for (let k = 0; k < 8; k++) w |= (table[i * 8 + k] & 15) << (k * 4); words.push(`${w >>> 0}u`); }
  const total = at + argWords(banks);
  S('fn emit(', /* wgsl */`
const UF_G = ${MAXG}u; const UF_AT = ${at}u;
var<private> ufTab: array<u32, 32> = array<u32, 32>(${words.join(', ')});
fn ufGroup(mat: u32) -> u32 { let f = tab[T_MAT + mat * 4u + 1u].w & 255u; return (ufTab[f >> 3u] >> ((f & 7u) * 4u)) & 15u; }
fn ufSlot(b: u32) -> u32 { switch b { case 0u: { return 0u; } case 1u: { return 1u; } case 3u: { return 2u; } case 4u: { return 3u; } default: { return 9u; } } }
fn emit(`);
  S('    key = u32(k * f32(n));\n', '    key = u32(k * f32(n));\n    if (ufSlot(kind) < 9u) { let per = n / UF_G; key = ufGroup(c.mat) * per + min(u32(k * f32(per)), per - 1u); }\n');
  S('      for (var i = 0u; i < binCount(b); i++) { atomicStore(&ctr[CBIN + (k0 + i) * 2u + 1u], q); q += atomicLoad(&ctr[CBIN + (k0 + i) * 2u]); }\n',
    `      let ufS = ufSlot(b); let per = max(binCount(b) / UF_G, 1u); var from_ = q;
      for (var i = 0u; i < binCount(b); i++) {
        atomicStore(&ctr[CBIN + (k0 + i) * 2u + 1u], q); q += atomicLoad(&ctr[CBIN + (k0 + i) * 2u]);
        if (ufS < 9u && (i + 1u) % per == 0u) {
          let a = UF_AT + ((bank * 4u + ufS) * UF_G + i / per) * 8u; let end = at + n;
          let lo = min(from_, end); let hi = min(q, end);
          atomicStore(&ctr[a], hi - lo); atomicStore(&ctr[a + 1u], 1u); atomicStore(&ctr[a + 2u], lo);
          from_ = q;
        }
      }\n`);
  S(`if (g.x < ${at}u) { atomicStore(&ctr[g.x], 0u); }`, `if (g.x < ${at}u) { atomicStore(&ctr[g.x], 0u); }\n  for (var ufI = ${at}u + g.x; ufI < ${total}u; ufI += ${at}u) { atomicStore(&ctr[ufI], 0u); }`);
  return s;
}

/** Splits clusters whose triangles fall in different groups. groupOf(row) -> group. See splitBy for how long the result lasts. */
export const splitPiece = (piece, matBase, groupOf) => splitBy(piece, matBase, groupOf, 0b11, MAXG);

// ---- draw entries
const CUT = /(@fragment fn slCut\(o: SlO, @builtin\(front_facing\) f: bool\) -> @location\(0\) vec4f \{\n)([\s\S]*?)  let s = slSurf\(o, f, dx, dy, px, py\);\n  if \(s\.alpha < (bitcast<f32>\(slTab\[SL_MAT \+ o\.id\.x \* 4u \+ 1u\]\.z\))\) \{ discard; \}\n  (return vec4f\(light\(s, o\.clip\.xy\), 1\.0\);)\n\}/;

/** The pieces of slCut, or null when it has another shape. */
export function cutShape(src) {
  const m = CUT.exec(src);
  if (!m || !/fn slAlpha\(id: u32, uv: vec2f, dx: vec2f, dy: vec2f\) -> bool/.test(src) || !/s\.albedo = c\.rgb \* o\.col\.rgb; s\.alpha = c\.a;/.test(src)) return null;
  if (!/if \(t0\.x != SL_NONE\) \{ let t = slTex\(t0, cl, o\.uv, dx, dy\); c \*= vec4f\(slLin\(t\.rgb\), t\.a\); \}/.test(src)) return null;
  const rest = m[2].replace(/let (dx|dy|px|py) = dpd[xy]\(o\.(uv|pos)\)( \* uE\.misc\.z)?;/g, '').replace('tkAt = vec4f(o.pos, f32(o.id.x)); ', '').replace('if (!uKeep(o.id.w, o.clip.xy)) { discard; }', '');
  if (rest.trim()) return null;
  return { head: m[2], cut: m[3], ret: m[4] };
}

/** Entries for shading cutouts once: ufPre writes depth where the alpha test passes, ufEq shades what is left. */
export function prepassWGSL(C) {
  const sig = '(o: SlO, @builtin(front_facing) f: bool) -> @location(0) vec4f';
  const head = C.head.replace(/^.*discard;.*\n/gm, '');
  return `\n@fragment fn ufPre${sig} {\n${C.head}  slBank = o.id.z;\n  if (!slAlpha(o.id.x, o.uv, dx, dy)) { discard; }\n  return vec4f(0.0);\n}\n@fragment fn ufEq${sig} {\n${head}  let s = slSurf(o, f, dx, dy, px, py);\n  ${C.ret}\n}\n`;
}
