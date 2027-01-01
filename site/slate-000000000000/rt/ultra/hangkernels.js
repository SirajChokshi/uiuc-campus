// Specializes the blended pipeline further, for the material params drawn blended. Most of the code a family
// brings, such as water and terrain for the one ground material that is blended, is never run there.
//
// The survey records which materials are drawn blended (`bm`). For a stale or missing survey they are guessed from
// what materials declare and from the kinds seen blended before. A param met unexpectedly widens the pipeline the
// way hangqueue-blend.js widens it for a family; the pipeline in use draws meanwhile.
//
// ?hangkernels=0 (on the page or in the engine's query) turns this off. For tests, ?hangkernels=stray leaves out
// half the params and ?hangkernels=back gives the specialization up shortly after loading.
// app.boot.hangkernels reports what happened. A measuring probe that sets
// `globalThis.__hangkernelsKeep` can have the untrimmed module made as well.
import { FAMILY } from '../format.js';
import { contentKey } from '../first2-key.js';
import { forcedSurvey } from '../hangqueue.js';
import { likely } from './hangqueue-plan.js';
import { specialize, changed, reach } from './ufast-wgsl.js';
import { KNOWN, KINDS } from './hangkernels-known.js';

const ROOTS = ['surface', 'light'];
const MOST = 128; // params worth specializing for
const LATE = 2; // widenings after loading before params are left open
const WRITES = /\.\s*param\s*(?:(?:[-+*/%&|^]|<<|>>)?=(?!=)|\+\+|--)|(?<!&)&\s*\(?\*?[\w.()]*\.\s*param\b|\bSurf\s*\(|\bvar\s+\w+\s*:\s*Surf\s*;/g;

const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);
const paramOf = (m) => (m?.param ?? 0) >>> 0;
/** Tells kinds of materials apart across rebakes. */
export const kindOf = (m) => `${famOf(m.family)}/${paramOf(m)}/${(m.flags ?? 0) & 0x7f}`;

const asked = (Q) => Q?.get('hangkernels') ?? (globalThis.location ? new URLSearchParams(location.search).get('hangkernels') : null) ?? '';

/** Calls f(i) for each index in a record of runs. */
function each(text, f) {
  const p = text ? text.split('.') : [];
  for (let i = 0, next = 0; i + 1 < p.length; i += 2) {
    const a = next + parseInt(p[i], 36), b = a + parseInt(p[i + 1], 36);
    for (let k = a; k <= b; k++) f(k);
    next = b + 1;
  }
}

/** Indices of layer L's materials expected blended, and whether they are known for certain. */
export function expected(L, wide, { known = KNOWN, kinds = KINDS, how = '' } = {}) {
  const M = L.materials ?? [], key = contentKey(L), rows = [];
  const r = [L.dboot, ...(Array.isArray(wide?.layers?.[L.name]) ? wide.layers[L.name] : [])].find((x) => x?.key === key);
  const kept = how === 'blind' ? undefined : known[key];
  const text = r?.missing ? undefined : typeof r?.bm === 'string' ? r.bm : r && Array.isArray(r.b) && !r.b.length ? '' : kept;
  if (typeof text === 'string') { each(text, (k) => { if (k < M.length) rows.push(k); }); return { rows, exact: true }; }
  const seen = new Set(how === 'blind' ? [] : kinds), only = r && !r.missing && Array.isArray(r.b) ? new Set(r.b) : null;
  for (let k = 0; k < M.length; k++) {
    const m = M[k];
    if (m && (!only || only.has(famOf(m.family))) && (likely(m) & 4 || seen.has(kindOf(m)))) rows.push(k);
  }
  return { rows, exact: false };
}

/** Why the params of `M`'s surfaces can't be relied on, or ''. */
function unfit(M) {
  const ch = changed(M, ROOTS);
  if (!ch || ch.has('param')) return 'surface code changes params';
  const t = M.fns.get('slSurf')?.text ?? '';
  if (!t.includes('s.param = m.param;') || (t.replace('var s: Surf;', '').match(WRITES) ?? []).length !== 1) return 'slSurf has another shape';
  // Hooks slSurf runs beside `surface`.
  const calls = [...t.matchAll(/\b([A-Za-z_]\w*)\s*\(/g)].map((m) => m[1]).filter((n) => n !== 'surface' && M.fns.has(n));
  for (const n of reach(M, calls)) if (n !== 'surface' && new RegExp(WRITES.source).test(M.fns.get(n).text)) return `${n} changes params`;
  return '';
}

/**
 * Returns null when off, else { fit(g), see(row), materials(row, view, n), due(), drop(why), bind(again) }.
 */
export function params(app, M, fams) {
  const mode = asked(app.Q);
  if (mode === '0' || !app.layers || !fams.length) return null;
  const note = ((app.boot ??= {}).hangkernels = { from: 'exact', params: 0, before: 0, after: 0, ms: 0, widened: 0, back: 0, why: '' });
  const t0 = performance.now();
  let open = false, owed = false, late = 0, again = null;
  const drop = (why) => {
    if (open) return;
    open = true; note.back = 1; note.why = String(why?.message ?? why).slice(0, 160); note.after = note.before;
  };
  try {
    const bad = unfit(M);
    if (bad) { drop(bad); return null; }
  } catch (e) { drop(e); return null; }

  let n = 0; for (const L of app.layers) n += L.materials?.length ?? 0;
  const fam = new Uint8Array(n), par = new Uint32Array(n), drawn = new Uint8Array(n);
  const of = new Map(); // family -> params expected
  const add = (r) => {
    let s = of.get(fam[r]);
    if (!s) of.set(fam[r], (s = new Set()));
    if (s.has(par[r])) return false;
    s.add(par[r]);
    return true;
  };
  // Signal lamps get their param on the GPU.
  const lamps = new Set(), wide = app.first2?.survey?.get(), how = forcedSurvey();
  let base = 0;
  for (const L of app.layers) {
    const list = L.materials ?? [];
    for (let i = 0; i < list.length; i++) { fam[base + i] = famOf(list[i]?.family); par[base + i] = paramOf(list[i]); }
    for (const l of app.lamps?.layers.find((x) => x.L === L)?.lamps ?? []) lamps.add(base + l.i);
    if (list.length) {
      const X = expected(L, wide, { how });
      if (!X.exact) note.from = 'guessed';
      for (const i of X.rows) {
        if (lamps.has(base + i)) { drop('a signal lamp is blended'); return null; }
        add(base + i);
      }
    }
    base += list.length;
  }
  if (mode === 'stray') { let i = 0; for (const s of of.values()) for (const p of [...s]) if (p && i++ % 2 === 0) s.delete(p); }
  if (mode === 'back') setTimeout(function wait() { if (!app.loadMs) { setTimeout(wait, 200); return; } setTimeout(() => { drop('asked for by ?hangkernels=back'); owed = true; again?.(); }, 1500); }, 200);

  const memo = new Map();
  const listOf = (g) => [...new Set(g.fams.flatMap((f) => [...(of.get(f) ?? [])]))].sort((a, b) => a - b);
  const fit = (g) => {
    if (open) return g;
    const l = listOf(g);
    note.params = l.length;
    if (!l.length) return g;
    if (l.length > MOST) { drop('too many params'); return g; }
    const k = `${g.fams}|${l}`;
    let h = memo.get(k);
    if (!h) {
      const t = performance.now();
      try {
        const spec = specialize(M, ROOTS, g.fams, l);
        spec.bodies.fams = g.spec.bodies.fams;
        h = spec.size < g.spec.size ? { ...g, spec, fitted: true } : g;
      } catch (e) { drop(e); return g; }
      note.ms += Math.round(performance.now() - t);
      memo.set(k, h);
    }
    return h;
  };
  const owe = () => { owed = true; };
  note.ms = Math.round(performance.now() - t0);

  return {
    /** `g` specialized for the params expected of its families, or `g` itself. */
    fit(g) {
      const h = fit(g);
      note.before = Math.max(note.before, g.spec.size);
      note.after = open ? note.before : h.spec.size;
      return h;
    },
    get open() { return open; },
    bind(f) { again = f; },
    drop,
    /** Material row r is drawn blended. */
    see(r) {
      if (open || drawn[r]) return;
      if (r >= n || lamps.has(r)) { drop(r >= n ? 'a material outside the layers' : 'a signal lamp is blended'); owe(); return; }
      drawn[r] = 1;
      if (add(r)) owe();
    },
    /** Rows as uploaded. */
    materials(row, v, count) {
      if (open) return;
      for (let i = 0; i < count && row + i < n; i++) {
        const r = row + i, p = v.getUint32(i * 64 + 60, true), f = v.getUint8(i * 64 + 28);
        if (p === par[r] && f === fam[r]) continue;
        par[r] = p; fam[r] = f;
        if (drawn[r] && add(r)) { owe(); again?.(); }
      }
    },
    /** Whether the pipelines must be built anew; clears that. */
    due() {
      if (!owed) return false;
      owed = false;
      if (open) return true;
      if (app.loadMs && ++late > LATE) { drop('many unexpected params'); return true; }
      note.widened++;
      return true;
    },
  };
}
