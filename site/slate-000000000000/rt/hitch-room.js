// Keeps the renderer from reallocating its large texture arrays while driving.
// Growing a texture array of 800 MB copies all of it in one submission and stalls the GPU for most of a second.
//   1. Arrays start at the size the loader will need along the recorded path. The renderer's own estimate files a
//      texture listed at several sizes under the first one, where the loader takes the largest, and leaves out lookahead.
//   2. A large array that fills up anyway gets a small neighbour in a spare binding instead of being copied.
// ?hitchroom=0 restores the old behaviour. ?hitchroom=side skips 1 and leaves only 2, for testing.

import { CLASSES, classOf } from './format.js';
import { Textures } from './render-tex.js';

const KIND = { color: 'color', colour: 'color', srgb: 'color', albedo: 'color', basecolor: 'color', emissive: 'color', normal: 'normal', orm: 'orm', data: 'orm', linear: 'orm' };
const SLOTS = ['color', 'normal', 'orm', 'emissive'], USE = ['color', 'normal', 'orm', 'color'];

/** Arrays at least this large are extended beside themselves, by a neighbour of about this size. */
const BIG = 48e6, SIDE = 48e6;
/** Spare bindings left for formats and sizes not seen yet. */
const KEEP = 2;

/**
 * Peak textures per class while driving the path, following the rules of load-plan.js:
 * cells start `lead` seconds ahead (plus up to `cost` for heavy ones) and stay `keep` or `behind` metres longer.
 */
export function along(layers, path, { lead = 8, cost = 3, rate = 6e6, margin = 16, keep = 48, behind = 8, every = 1 } = {}) {
  const ids = new Map(), cls = [], len = [], cells = [];
  for (const L of layers) {
    const guess = [], dir = L.dir ?? `http://x/${L.name}/`, pack = L.pack ?? 'pack.bin';
    for (const m of L.materials ?? []) SLOTS.forEach((k, s) => { const l = m.tex?.[k]; if (l >= 0) guess[l] ??= USE[s]; });
    const map = (L.textures ?? []).map((t, i) => {
      const key = `${new URL(t.src ?? pack, dir).href}:${t.off ?? 0}:${t.len ?? -1}:${KIND[t.kind] ?? guess[i] ?? 'color'}`;
      const e = Math.max(t.w ?? 0, t.h ?? 0);
      let g = ids.get(key);
      if (g === undefined) { ids.set(key, (g = cls.length)); cls.push(e ? classOf(e) : -1); len.push(Math.max(0, t.len ?? 0)); }
      else if (cls[g] >= 0 && e) cls[g] = Math.max(cls[g], classOf(e));
      return g;
    });
    for (const c of L.cells ?? []) if (c.len > 0) {
      const list = [...new Set((c.tex ?? []).map((l) => map[l]).filter((g) => g !== undefined))];
      cells.push({ x: c.x, z: c.cz ?? c.z, h: (c.size ?? 128) / 2, r: c.reach ?? 400, list, w: c.len + list.reduce((s, g) => s + len[g], 0), on: false });
    }
  }
  const refs = new Int32Array(cls.length), now = CLASSES.map(() => 0), peak = CLASSES.map(() => 0);
  const dist = (c, x, z) => Math.hypot(Math.max(Math.abs(x - c.x) - c.h, 0), Math.max(Math.abs(z - c.z) - c.h, 0));
  const flip = (c, s) => {
    c.on = s > 0;
    for (const g of c.list) {
      if (s > 0 ? refs[g]++ === 0 : --refs[g] === 0) if (cls[g] >= 0) now[cls[g]] += s;
    }
  };
  let px = 0, pz = 0, pt = -1, vx = 0, vz = 0;
  for (let n = 0; n < path.length; n++) {
    const [t, x, , z] = path[n];
    if (pt >= 0 && t - pt < every && n < path.length - 1) continue;
    if (pt >= 0 && t > pt) { const k = 1 - Math.exp(-(t - pt) / 0.4); vx += ((x - px) / (t - pt) - vx) * k; vz += ((z - pz) / (t - pt) - vz) * k; }
    px = x; pz = z; pt = t;
    const sp = Math.hypot(vx, vz), moving = sp > 1 && lead > 0, ahead = moving ? Math.min(sp * lead, 300) : 0, most = moving ? Math.min(sp * (lead + 8), 400) : 0;
    const ux = moving ? vx / sp : 0, uz = moving ? vz / sp : 0;
    for (let j = 0; j < cells.length; j++) {
      const c = cells[j], d = dist(c, x, z), edge = c.r + margin;
      if (!c.on && d >= edge + most) continue;
      let near = d, hit = d < edge;
      if (moving && d < edge + most && !(hit && c.on)) {
        const far = Math.min(most, ahead + sp * Math.min(cost, (2 * c.w) / rate)), steps = Math.ceil(far / 16);
        for (let s = 1; s <= steps; s++) {
          const a = (far * s) / steps, q = dist(c, x + ux * a, z + uz * a);
          if (q < near) near = q;
          if (q < edge) { hit = true; break; }
        }
      }
      if (hit) { if (!c.on) flip(c, 1); }
      else if (c.on && near >= c.r + margin + (moving && (c.x - x) * ux + (c.z - z) * uz < 0 ? behind : keep)) flip(c, -1);
    }
    for (let k = 0; k < now.length; k++) if (now[k] > peak[k]) peak[k] = now[k];
  }
  const total = CLASSES.map(() => 0);
  for (const c of cls) if (c >= 0) total[c]++;
  return { tex: peak, total, known: cls.every((c) => c >= 0) };
}

/** Null when switched off, in the baseline, or when another allocator (`Kind`) manages the arrays. Otherwise adjusts `est.texRes`. */
export function hitchRoom(app, est, Kind = Textures) {
  const Q = app.Q ?? new URLSearchParams(), mode = Q.get('hitchroom');
  if (mode === '0' || Q.get('look') !== 'ultra' || Kind !== Textures) return null;
  const layers = app.layers ?? [], path = app.world?.path ?? [];
  const info = { sized: 0, beside: 0, grown: 0, ms: 0, was: est.texRes.join('/'), now: '' };
  if (mode !== 'side' && path.length > 1) {
    const t = performance.now(), lead = Q.has('lead') && Q.get('lead') !== '' ? +Q.get('lead') : 4;
    const p = along(layers, path, { lead: lead > 0 ? Math.max(8, lead) : 0, margin: Q.has('margin') ? +Q.get('margin') : 16 });
    if (p.known) p.tex.forEach((n, c) => { est.texRes[c] = Math.min(p.total[c], Math.ceil(n * 1.02)); });
    info.sized = 1; info.ms = Math.round(performance.now() - t);
  }
  info.now = est.texRes.join('/');
  return {
    info,
    /** Replaces in-place growth of large arrays. */
    pool(T, { big = BIG, side = SIDE } = {}) {
      if (!T || T.banked || !T.arrays) return;
      const grow = T.grow.bind(T);
      T.grow = (a) => {
        const held = a.per * a.n;
        let free = 0, at = -1;
        for (let i = 0; i < T.n; i++) if (!T.arrays[i]) { free++; if (at < 0) at = i; }
        // `place` fills the first array with room, so a full one is closed at its present size.
        if (!app.loadMs) return grow(a);
        if (held < big || at < 0 || free <= KEEP) { info.grown++; return grow(a); }
        const kin = T.arrays.filter((x) => x && x.edge === a.edge && x.f === a.f).length;
        const n = Math.min(a.cap, Math.max(2, Math.floor((side * Math.min(4, kin)) / a.per)));
        const b = { id: at, edge: a.edge, f: a.f, cap: n, n, per: a.per, live: 0, next: 0, free: [], tex: T.make(a.edge, a.f, n) };
        b.view = b.tex.createView({ dimension: '2d-array' });
        T.arrays[at] = b; T.bytes += a.per * n; T.version++;
        a.cap = a.n;
        info.beside++;
        return b;
      };
      const place = T.place.bind(T);
      T.place = (c, f) => {
        const a = T.arrays.find((x) => x && x.edge === c.home && x.f === f && x.live < x.cap);
        if (a && !a.free.length && a.next === a.n) T.grow(a);
        return place(c, f);
      };
    },
  };
}

/**
 * The loader uploads its whole queue at once when no frame has run for 250 ms, taking that for a stopped loop.
 * A long frame while driving looks the same and would be followed by every waiting upload. Returns whether to hold off.
 */
export function hitchCalm(app) {
  const Q = app.Q ?? new URLSearchParams();
  if (Q.get('hitchroom') === '0' || Q.get('look') !== 'ultra') return () => false;
  return (since) => since < 2000 && !app.held && !app.paused && !app.manual && !globalThis.__rec?.hold;
}
