// Working traffic lights. Baked signal lamps are switched per instance.
//
// A lamp material is a standard material whose `param` is TAG + state, or in older bakes one named
// `<model>/signal_<state>`. Each keeps its lit look in its own row and gets a dark twin past the end of the table.
// The top byte of an instance's tint says which states are lit, and the vertex shader picks the row. Its highest bit
// stays clear on lamp instances and is set on all others.
//
//   app.signals.bind((head) => ...)   called for every resident head now and as heads arrive
//   head: { x, y, z, yaw, lamps (mask of states), key, gone, alive, show(mask) }
import { NO_TEX, readPiece } from './format.js';

export const STATES = ['red', 'yellow', 'green', 'walk', 'stop', 'rrfb_l', 'rrfb_r'];
export const TAG = 0x5160;
/** Both lamps of a beacon share one material in some older bakes; opposite corners alternate. */
export const SPLIT = 7, BEACON = (1 << 5) | (1 << 6);
const MARK = 0xa5;
const POWER = 4;
/** Gain over the colour texture that stands in for a missing emissive one. */
const OVER = [[10, 3, 2], [10, 8, 2], [2.5, 10, 8], [16, 16, 16], [16, 6, 1], [16, 12, 0.5], [16, 12, 0.5]];
const HUE = [[1, 0.02, 0.01], [1, 0.4, 0.01], [0.01, 0.9, 0.45], [1, 1, 1], [1, 0.15, 0.01], [1, 0.4, 0.01], [1, 0.4, 0.01]];
const NAMED = /(?:^|\/)signal_(red|yellow|green|walk|stop|rrfb_[lr])$/;

const plain = (m) => m && (m.family === undefined || m.family === 'standard' || m.family === 0) && !((m.flags ?? 0) & 4);
const slot = (m, k) => { const t = m.tex?.[k]; return t === undefined || t === null || t < 0 ? -1 : t; };
const peak = (m) => (m.emissive ? Math.max(m.emissive[0], m.emissive[1], m.emissive[2]) : 0);
const q8 = (x) => Math.max(0, Math.min(255, Math.round(Math.sqrt(Math.max(0, x) / 16) * 255)));
const packGlow = (e) => (q8(e[0]) | (q8(e[1]) << 8) | (q8(e[2]) << 16)) >>> 0;

/** State of a lamp material, or -1. */
export function stateOf(m) {
  if (!plain(m)) return -1;
  const t = (m.param ?? 0) - TAG;
  if (t >= 0 && t < STATES.length) return t;
  const n = typeof m.name === 'string' && m.name.includes('signal_') ? NAMED.exec(m.name) : null;
  return n ? STATES.indexOf(n[1]) : -1;
}

/** Gives every lamp material of layer L its lit look. Returns [{ i, state, glow, masked, was }]. */
export function light(L) {
  const M = L.materials ?? [], T = L.textures ?? [], found = [];
  for (let i = 0; i < M.length; i++) { const s = stateOf(M[i]); if (s >= 0) found.push({ i, state: s, m: M[i], old: (M[i].param ?? 0) !== TAG + s }); }
  if (!found.length) return [];
  const lit = found.filter((f) => peak(f.m) > 0 && slot(f.m, 'emissive') >= 0);
  const byColor = new Map(), byLen = new Map();
  for (const f of lit) {
    const c = slot(f.m, 'color');
    byColor.set(c, f);
    if (T[c]) byLen.set(`${f.state}:${T[c].len}`, f);
  }
  const power = lit.length ? peak(lit[0].m) : POWER;
  const states = new Set(found.map((f) => f.state));
  const merged = found.some((f) => f.old && f.state >= 5) && !(states.has(5) && states.has(6));

  const widen = (t, c) => {
    const a = T[t], b = T[c];
    if (t === c || !a?.where || !b?.where || !Array.isArray(a.where[0]) || !Array.isArray(b.where[0])) return;
    const had = new Set(a.where.map((w) => w.join()));
    const more = b.where.filter((w) => !had.has(w.join()));
    if (more.length) T[t] = { ...a, where: [...a.where, ...more] };
  };
  return found.map((f) => {
    const m = f.m, c = slot(m, 'color');
    let t = slot(m, 'emissive'), glow = peak(m) > 0 ? m.emissive.slice(0, 3) : null;
    if (!glow || (t < 0 && c >= 0)) {
      const same = byColor.get(c);
      if (same) { t = slot(same.m, 'emissive'); glow = same.m.emissive.slice(0, 3); }
      else if (c < 0) glow = HUE[f.state].map((v) => v * power * 0.5);
      else {
        // Only images the layer already holds: shipped data may refuse any other.
        // A beacon's own colour is too dim to glow with, so an amber lamp's image stands in.
        const like = byLen.get(`${f.state}:${T[c]?.len}`) ?? (f.state >= 5 ? lit.find((q) => q.state >= 5) ?? lit.find((q) => q.state === 1) : null);
        t = like ? slot(like.m, 'emissive') : -1;
        if (t >= 0) glow = [power, power, power];
        else { t = c; glow = OVER[f.state].map((v) => Math.min(16, v * power)); }
      }
    }
    if (t >= 0 && c >= 0) widen(t, c);
    const rest = { ...m };
    delete rest.param;
    M[f.i] = { ...rest, emissive: glow, ...(t >= 0 && { tex: { ...m.tex, emissive: t } }) };
    const was = f.old ? peak(m) > 0 : f.state === 2 || f.state === 4;
    return { i: f.i, state: merged && f.old && f.state >= 5 ? SPLIT : f.state, glow, masked: t >= 0, was };
  });
}

/** Before shaders are planned. Returns the plan, or null when no layer has signal lamps. */
export function planSignals(app) {
  if (!app.embedded || !app.hideable || app.Q?.get('signals') === '0') return null;
  const layers = [];
  for (const L of app.layers ?? []) {
    if (!L.models?.length) continue;
    const lamps = light(L);
    if (lamps.length) layers.push({ L, lamps });
  }
  return layers.length ? { app, layers } : null;
}

const ENTRY = '@vertex fn slVs(', FETCH = '  let e = slEnt[vi >> 10u];\n';

/**
 * The draw shader with lamps switched. The entry's material base is shifted for the vertex, so that every line
 * other rewriters look for in `slVs` stays as it was.
 */
export function signalsWGSL(src, lo, hi, split) {
  const at = src.indexOf(ENTRY), k = at < 0 ? -1 : src.indexOf(FETCH, at);
  if (k < 0 || k > src.indexOf('}', at)) return null;
  const state = split ? `var st = (w >> 20u) & 7u;
  if (st == ${SPLIT}u) { let q = bitcast<vec3f>(v.a.xyz); st = select(5u, 6u, q.x * q.z > 0.0); }` : 'let st = (w >> 20u) & 7u;';
  const fn = /* wgsl */`fn sigEntry(e: SlE, vi: u32) -> SlE {
  if (e.a.y == SL_NONE || e.a.z > ${hi}u) { return e; }
  let on = slTab[SL_INST + e.a.y * 4u + 3u].y >> 24u;
  if (on > 127u) { return e; }
  let v = slVerts[e.a.x + (vi & 1023u)];
  let l = v.b.w & 0xffffu; let m = e.a.z + l;
  if (m - ${lo}u > ${hi - lo}u) { return e; }
  let w = slTab[SL_MAT + m * 4u + 3u].w;
  if ((w >> 24u) != ${MARK}u) { return e; }
  ${state}
  var r = e;
  r.a.z = select((w & 0xfffffu) - l, e.a.z, ((on >> st) & 1u) != 0u);
  return r;
}
`;
  return src.slice(0, at) + fn + src.slice(at, k) + '  let e = sigEntry(slEnt[vi >> 10u], vi);\n' + src.slice(k + FETCH.length);
}

const CROSSING = 'p:crossing:', TRAFFIC = 7;
/** Metres within which two instances are parts of one copy. */
const SAME = 0.05;

/**
 * Only short crossing posts give way. Bakers that key whatever stands near such a post can take in a vehicle signal
 * beside it. `hold(key, x, z, lamps)` frees that signal's parts, which share its position, from the post's key now
 * and as more arrive. Returns the key the head keeps.
 */
export function anchor(H, stats) {
  const held = new Map(); // key -> [[x, z], ...]
  if (!H?.unkey) return (key) => key;
  const at = (spots) => (f, o) => spots.some(([x, z]) => Math.abs(f[o + 3] - x) < SAME && Math.abs(f[o + 11] - z) < SAME);
  const free = (key) => { stats.freed = (stats.freed ?? 0) + H.unkey(key, at(held.get(key))); };
  const add = H.add;
  H.add = function (id, o) {
    const r = add.call(this, id, o);
    if (held.size) for (const row of o?.tagged?.iobjects ?? []) if (held.has(row?.[0])) free(row[0]);
    return r;
  };
  return (key, x, z, lamps) => {
    if (!(lamps & TRAFFIC) || !key.startsWith(CROSSING)) return key;
    let spots = held.get(key);
    if (!spots) held.set(key, (spots = []));
    if (!spots.some(([a, b]) => Math.abs(a - x) < SAME && Math.abs(b - z) < SAME)) spots.push([x, z]);
    free(key);
    return '';
  };
}

/** Once the layers are final. `rows`: capacity of the material table. `write(at, words)` fills the shared table from 16-byte row `at`. */
export function createSignals(plan, capacity, write, T) {
  if (!plan) return null;
  const { app } = plan, rows = new Map(), bases = new Map();
  let total = 0;
  for (const L of app.layers) total += L.materials?.length ?? 0;
  let base = 0, spare = total, lo = Infinity, hi = -1, split = false;
  for (const L of app.layers) {
    const P = plan.layers.find((p) => p.L === L);
    if (P) {
      const own = new Map();
      for (const l of P.lamps) {
        if (spare >= capacity) break;
        const r = { ...l, row: base + l.i, twin: spare++ };
        rows.set(r.row, r); own.set(l.i, r);
        lo = Math.min(lo, r.row); hi = Math.max(hi, r.row);
        if (l.state === SPLIT) split = true;
      }
      bases.set(base, own);
    }
    base += L.materials?.length ?? 0;
  }
  if (!rows.size) return null;
  const list = [...rows.values()].sort((a, b) => a.row - b.row);
  const models = new Map(); // global model -> { lamps, was }
  const waiting = new Map(); // model -> instances of it that arrived first
  const pieces = new Map();
  const heads = new Set();
  let bound = null, off = false, H = null, hold = null;
  const stats = { materials: rows.size, models: 0, heads: 0, writes: 0 };

  function materials(row, bytes) {
    const b = ArrayBuffer.isView(bytes) ? new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength) : new Uint8Array(bytes), n = b.byteLength >> 6;
    if (row + n <= lo || row > hi) return;
    for (const r of list) {
      if (r.row < row || r.row >= row + n) continue;
      const o = (r.row - row) * 64, u = new Uint32Array(b.buffer.slice(b.byteOffset + o, b.byteOffset + o + 64)), d = u.slice();
      u[14] = r.masked && u[11] === NO_TEX ? 0 : packGlow(r.glow);
      u[15] = ((MARK << 24) | (r.state << 20) | r.twin) >>> 0;
      d[11] = NO_TEX; d[14] = 0; d[15] = 0;
      write(T.mat + r.row * 4, u); write(T.mat + r.twin * 4, d);
    }
  }

  const show = (h, K, k, rgb) => {
    const mask = (bound ? h.mask : h.was) & 0x7f;
    if (mask === h.shown) return;
    h.shown = mask; stats.writes++;
    const w = ((rgb & 0xffffff) | (mask << 24)) >>> 0;
    K.iu[k * 16 + 13] = K.iout[k * 16 + 13] = w;
    write(T.inst + (K.ia + k) * 4 + 3, K.iout.subarray(k * 16 + 12, k * 16 + 16));
  };

  const keyAt = (K, k) => {
    for (const [key, e] of K.keys) for (let j = 0; j < e.i.length; j += 2) if (k >= e.i[j] && k < e.i[j] + e.i[j + 1]) return key;
    return '';
  };

  const take = (P, k, M) => {
    const K = P.K, f = K.if_, o = k * 16, key = hold(keyAt(K, k), f[o + 3], f[o + 11], M.lamps), rgb = K.iu[o + 13];
    const h = {
      x: f[o + 3], y: f[o + 7], z: f[o + 11], yaw: Math.atan2(f[o + 2], f[o]), lamps: M.lamps, key,
      was: M.was, mask: 0, shown: -1, alive: true,
      get gone() { return !!key && H.gone(key); },
      show(mask) { if (!h.alive) return; h.mask = mask; show(h, K, k, rgb); },
    };
    P.heads.push(h); heads.add(h); stats.heads = heads.size;
    bound?.(h);
    show(h, K, k, rgb);
  };

  function model(piece, matBase, id) {
    const own = bases.get(matBase);
    if (!own) return;
    if (piece instanceof ArrayBuffer) piece = readPiece(piece);
    const u = new Uint32Array(piece.buf, piece.vert.off, piece.vert.count * 8);
    let lamps = 0, was = 0, last = -1;
    for (let i = 7; i < u.length; i += 8) {
      const m = u[i] & 0xffff;
      if (m === last) continue;
      last = m;
      const r = own.get(m);
      if (!r) continue;
      const bit = r.state === SPLIT ? BEACON : 1 << r.state;
      lamps |= bit;
      if (r.was) was |= bit;
    }
    let M = models.get(id);
    if (lamps) {
      if (!M) models.set(id, (M = { lamps: 0, was: 0 }));
      M.lamps |= lamps; M.was |= was; stats.models = models.size;
    }
    const w = waiting.get(id);
    if (!w) return;
    waiting.delete(id);
    if (M) for (const [P, k] of w) if (pieces.get(P.id) === P) take(P, k, M);
  }

  function piece(id, matBase, known) {
    const K = bases.has(matBase) && H.kept(id);
    if (!K?.ni) return;
    const P = { id, K, heads: [] };
    pieces.set(id, P);
    for (let k = 0; k < K.ni; k++) {
      const m = K.iu[k * 16 + 12], M = models.get(m);
      if (M) take(P, k, M);
      else if (app.lateModels && !known(m)) { let w = waiting.get(m); if (!w) waiting.set(m, (w = [])); w.push([P, k]); }
    }
  }

  function drop(id) {
    const P = pieces.get(id);
    if (!P) return;
    pieces.delete(id);
    for (const h of P.heads) { h.alive = false; heads.delete(h); }
    stats.heads = heads.size;
  }

  const api = {
    stats,
    /** Calls `f(head)` for each resident head and each that arrives. `head.alive` turns false when it leaves. */
    bind(f) { bound = f; for (const h of heads) { f?.(h); h.show(h.mask); } },
    heads: () => [...heads],
  };

  return {
    api,
    draw(src) {
      const s = signalsWGSL(src, lo, hi, split);
      if (!s) { off = true; console.warn('signals: the draw shader has another shape'); return src; }
      return s;
    },
    /** Follows what the loader hands renderer R. `known(model)` says whether a model is resident. */
    attach(R, known) {
      if (off || !R.hide) return;
      H = R.hide;
      hold = anchor(H, stats);
      app.signals = api;
      const { addPiece, addModel, dropPiece, setMaterials } = R;
      R.setMaterials = (row, bytes) => { setMaterials(row, bytes); materials(row, bytes); };
      R.addModel = (p, o = {}) => { const h = addModel(p, o); if (h != null) model(p, o.matBase ?? 0, o.model ?? 0); return h; };
      R.addPiece = (p, o = {}) => { const h = addPiece(p, o); if (h != null) piece(h, o.matBase ?? 0, known); return h; };
      R.dropPiece = (h) => { drop(h); dropPiece(h); };
    },
  };
}
