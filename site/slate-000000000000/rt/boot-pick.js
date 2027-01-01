// Chooses what the opening view needs. Pure: used by the prefetch worker and by the loader's coordinator.
//
// view: { eyes: [[x, y, z, dx, dz, half], ...], sun: [x, y, z], budget, lod, fade }
//   half is half the horizontal angle in radians; half >= PI sees all around.
import { open as openParts, spotsFor } from './scale-survey.js';
import { wallShift } from './steady-latefade-walls-first.js';
import { bootWalls, closeWalls } from './near-boot.js';

export const G = 16, I = 7;
const SEEN = 1, CASTS = 2, FADES = 4, INF = 1e9;
/** Metres the eye may stray from a planned position. */
const SLACK = 4;
/** Everything this close loads whichever way the view faces. */
const AROUND = 24;
/** Extra angle either side of the view. */
const TURN = 0.2;
/** Within this distance fine levels are kept whatever the budget. */
const KEEP = 8;
/** Nearer than this a stand-in is at most one level coarser. */
const HOP = 60;
/** Unreplaceable content beyond SCRAP_FROM metres and under SCRAP bytes may wait for the fill. */
const SCRAP_FROM = 120, SCRAP = 6e3;
/** Longest shadow followed from a caster outside the view. */
const SHADE = 160;

const farOf = (v) => (v > 0 && v < 1e8 ? v : INF);
const gap = (e, x0, y0, z0, x1, y1, z1) => Math.hypot(Math.max(x0 - e.x, 0, e.x - x1), Math.max(y0 - e.y, 0, e.y - y1), Math.max(z0 - e.z, 0, e.z - z1));
const same = (a, b) => Math.abs(a - b) < 0.05;
const eyes0 = (view, i) => view.eyes[0]?.[i] ?? Infinity;

function sight(view) {
  const lod = view.lod || 1, fade = view.fade ?? 0.1, fadeAll = !!view.fadeAll;
  const eyes = view.eyes.map(([x, y, z, dx, dz, half]) => {
    const n = Math.hypot(dx, dz) || 1;
    return { x, y, z, dx: dx / n, dz: dz / n, half: half + TURN, all: half >= Math.PI };
  });
  const s = view.sun ?? [0, 1, 0], sh = Math.hypot(s[0], s[2]);
  const lean = sh > 1e-3 && s[1] > 0.05 ? sh / s[1] : 0, sx = sh > 1e-3 ? -s[0] / sh : 0, sz = sh > 1e-3 ? -s[2] / sh : 0;

  const faces = (e, x, z, r) => {
    const ox = x - e.x, oz = z - e.z, d = Math.hypot(ox, oz);
    if (e.all || d < r + AROUND) return true;
    const c = (ox * e.dx + oz * e.dz) / d;
    return Math.acos(Math.max(-1, Math.min(1, c))) < e.half + Math.asin(Math.min(1, (r + SLACK) / d));
  };
  /** Distance range from eye e to the rectangle of group points. */
  const span = (e, x0, z0, x1, z1) => {
    const nx = Math.max(x0 - e.x, 0, e.x - x1), nz = Math.max(z0 - e.z, 0, e.z - z1);
    const fx = Math.max(Math.abs(e.x - x0), Math.abs(e.x - x1)), fz = Math.max(Math.abs(e.z - z0), Math.abs(e.z - z1));
    return [Math.hypot(nx, nz) * lod, Math.hypot(fx, fz) * lod];
  };
  const inBand = (lo, hi, near, far, flags) => {
    const w = fadeAll || flags & FADES ? fade : 0;
    return hi + SLACK >= near * (1 - w) && lo - SLACK < far * (1 + w);
  };

  return {
    eyes, span, inBand,
    /** 2 seen, 1 only its shadow may be seen, 0 neither. */
    sees(e, x0, y0, z0, x1, y1, z1, flags) {
      const x = (x0 + x1) / 2, z = (z0 + z1) / 2, r = Math.hypot(x1 - x0, z1 - z0) / 2;
      if (flags & SEEN && faces(e, x, z, r)) return 2;
      if (!(flags & CASTS) || !lean) return 0;
      const len = Math.min(SHADE, Math.max(2, y1 - y0) * lean);
      for (let t = 0; t <= len + 1e-6; t += Math.max(8, len / 6)) if (faces(e, x + sx * t, z + sz * t, r)) return 1;
      return 0;
    },
  };
}

/**
 * scene: { cells: [{ len, x, z, half, reach, s }], models: [{ levels: [{ len, near, far, s }] }], base: per cell }
 * Each cell.s is a survey entry; cell.modelBase indexes scene.models.
 * Returns { cells: Map(cell -> { models: Set, stand: [] }), levels: Map(model -> Set(level)), stands, bytes }.
 */
export function pick(scene, view) {
  const V = sight(view), budget = view.budget ?? 15e6, margin = view.margin ?? 16;
  const live = [], byId = new Map();
  const near = (c) => V.eyes.some((e) => Math.hypot(Math.max(Math.abs(e.x - c.x) - c.half, 0), Math.max(Math.abs(e.z - c.z) - c.half, 0)) < c.reach + margin);
  for (const c of scene.cells) {
    for (let o = 0; c.s && o < c.s.g.length; o += G) if (c.s.g[o + 14] >= 0) byId.set(c.s.g[o + 14], { c, o });
    if (near(c)) live.push(c);
  }

  // ---- static groups
  const want = new Set(), opts = new Map(); // opts: cell -> { d, groups }
  const need = (c) => want.add(c);
  const at = view.close ?? view.near ?? [eyes0(view, 0), eyes0(view, 2)];
  const close = closeWalls(scene.wallUnits ?? [], at[0], at[1], view.lod > 1 ? view.lod : view.closeLod || 1);
  for (const c of close.keys()) need(c);
  for (const c of live) {
    if (!c.s) { need(c); continue; }
    if (close.has(c)) continue;
    const g = c.s.g;
    let scrap = 0;
    if (c.s.i) {
      // Instance lists are small; a heavy cell of mixed content is judged with its groups below.
      if (c.len < 2e5 || !g.length) need(c);
    }
    for (let o = 0; o < g.length; o += G) {
      let how = 0, d = Infinity;
      const far = farOf(g[o + 5]);
      for (const e of V.eyes) {
        const [lo, hi] = V.span(e, g[o], g[o + 1], g[o + 2], g[o + 3]);
        if (!V.inBand(lo, hi, g[o + 4], far, g[o + 12])) continue;
        const h = V.sees(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11], g[o + 12]);
        if (h) { how = Math.max(how, h); d = Math.min(d, gap(e, g[o + 6], g[o + 7], g[o + 8], g[o + 9], g[o + 10], g[o + 11])); }
      }
      if (!how) continue;
      const edge = d;
      if (g[o + 15] >= 0 && byId.has(g[o + 15]) && edge > KEEP) {
        let q = opts.get(c);
        if (!q) opts.set(c, (q = { c, cost: c.len, d: Infinity, groups: [] }));
        q.d = Math.min(q.d, how === 2 ? edge : edge + 400);
        q.groups.push(o);
      } else if (view.walls && edge < 600 && wallShift(c.L?.name, c.e?.tier) < -0.25) need(c);
      else if (edge > SCRAP_FROM) scrap += g[o + 13];
      else need(c);
    }
    // A few scraps far off don't justify a heavy cell before play.
    if (scrap > 0 && (scrap > SCRAP || scrap > c.len * 0.05)) need(c);
  }

  // ---- instances
  // Levels of one object may sit in different cells of its layer.
  const chains = []; // per object: { steps: [{ c, m, k, l, near, far, i }] }
  const open = new Set(live);
  for (const list of spotsFor(scene.cells, open)) {
    const steps = [];
    for (let j = 0; j < list.length; j += 2) {
      const c = list[j], i = list[j + 1], a = c.s.i;
      const m = scene.models[c.modelBase + a[i]];
      if (!m || a[i] >= c.nModel) continue;
      m.levels.forEach((l, k) => {
        const n0 = Math.max(a[i + 5], l.near), f0 = Math.min(farOf(a[i + 6]), farOf(l.far));
        if (f0 > n0) steps.push({ c, m, k, l, near: n0, far: f0, i, seen: (l.s?.[6] ?? 3) & SEEN });
      });
    }
    if (steps.length > 1) {
      steps.sort((p, q) => p.near - q.near);
      for (const st of steps) {
        if (st.far >= INF) continue;
        let next = null, n = 0, twins = 0;
        for (const q of steps) {
          if (q.seen !== st.seen) continue;
          if (q !== st && same(q.near, st.far)) { next = q; n++; }
          if (same(q.far, st.far)) twins++;
        }
        if (n === 1 && twins === 1 && next.l.len < st.l.len * 0.7 && st.l.s && next.l.s) st.next = next;
      }
    }
    chains.push({ steps });
  }

  const lv = new Map(); // level -> { m, k, d, must, uses: [] }
  for (const ch of chains) {
    for (const st of ch.steps) {
      if (!open.has(st.c)) continue;
      const a = st.c.s.i, i = st.i, b = st.l.s ?? [-5, 0, -5, 5, 10, 5, 3], s = a[i + 4];
      const r = Math.max(Math.abs(b[0]), Math.abs(b[2]), Math.abs(b[3]), Math.abs(b[5])) * s;
      let how = 0, d = Infinity;
      for (const e of V.eyes) {
        const q = Math.hypot(a[i + 1] - e.x, a[i + 3] - e.z) * (view.lod || 1);
        if (!V.inBand(q, q, st.near, st.far, b[6])) continue;
        const box = [a[i + 1] - r, a[i + 2] + b[1] * s, a[i + 3] - r, a[i + 1] + r, a[i + 2] + b[4] * s, a[i + 3] + r];
        const h = V.sees(e, ...box, b[6]);
        if (h) { how = Math.max(how, h); d = Math.min(d, Math.max(q * 0.5, gap(e, ...box))); }
      }
      if (!how) continue;
      let u = lv.get(st.l);
      if (!u) lv.set(st.l, (u = { st, cost: st.l.len, d: Infinity, must: false, uses: [] }));
      u.uses.push({ ch, st });
      u.d = Math.min(u.d, how === 2 ? d : d + 400);
      if (!st.next || d < KEEP || (st.l.raw ?? st.l.len * 2) < 5e4) u.must = true;
    }
  }

  // ---- spend the budget on top of what cannot be stood in for, nearest first
  let bytes = 0;
  const taken = new Set();
  const take = (u) => { if (!taken.has(u)) { taken.add(u); bytes += u.cost; } };
  for (const c of want) bytes += c.len;
  for (const u of lv.values()) if (u.must) take(u);
  const all = [...[...opts.values()].filter((q) => !want.has(q.c)), ...[...lv.values()].filter((u) => !u.must)];
  // The extra shrinks where the base alone is heavy.
  const had = view.had, cap = bytes + (view.total ? Math.max(Math.min(budget, 4e6), Math.min(budget, view.total - bytes)) : budget);
  for (const q of all) if (had && (q.c ? had.cells.has(q.c.key) : had.levels.has(q.st.l.key))) take(q);
  // Near and cheap first.
  const rank = (q) => (q.d + 10) * Math.sqrt(q.cost / 1e5 + 1) * (view.walls && q.c ? 1 + wallShift(q.c.L?.name, q.c.e?.tier) : 1);
  all.sort((p, q) => rank(p) - rank(q));
  for (const q of all) if (!taken.has(q) && bytes + q.cost <= cap) take(q);

  const cells = new Map(), levels = new Map(), stands = [];
  const cellOf = (c) => cells.get(c) ?? cells.set(c, { models: new Set() }).get(c);
  const useLevel = (c, m, k) => {
    cellOf(c).models.add(m);
    (levels.get(m) ?? levels.set(m, new Set()).get(m)).add(k);
  };
  for (const c of want) cellOf(c);
  for (const q of opts.values()) {
    if (want.has(q.c) || taken.has(q)) { cellOf(q.c); continue; }
    for (const o of q.groups) {
      const g = q.c.s.g;
      let id = g[o + 15], n = byId.get(id);
      for (let hop = 0; hop < 1 && q.d > HOP; hop++) {
        const h = opts.get(n.c), more = n.c.s.g[n.o + 15];
        if (!h || taken.has(h) || want.has(n.c) || !byId.has(more)) break;
        id = more; n = byId.get(more);
      }
      cellOf(n.c);
      stands.push({ kind: 'group', fine: q.c, coarse: n.c, id, seen: !!(g[o + 12] & SEEN), near: g[o + 4] });
    }
  }
  const extra = new Set();
  for (const u of lv.values()) {
    if (taken.has(u)) { for (const { ch, st } of u.uses) useLevel(st.c, st.m, st.k); continue; }
    for (const { ch, st } of u.uses) {
      let n = st.next;
      const held = (l) => taken.has(lv.get(l));
      if (!held(n.l) && n.next && u.d > HOP && n.l.len > 1e5 && !extra.has(n.l)) n = n.next;
      if (!held(n.l) && !extra.has(n.l)) { extra.add(n.l); bytes += n.l.len; }
      useLevel(st.c, n.m, n.k);
      stands.push({ kind: 'inst', c: st.c, i: st.i / I, fine: st, coarse: n });
    }
  }
  // A cell loaded to stand in for something finer shows its own fine groups too.
  return { cells, levels, stands: stands.filter((t) => t.kind !== 'group' || !cells.has(t.fine)), bytes, close };
}

/** Keys under which the survey may hold a coarse copy of texture entry `e`. */
export function texKeys(K, L, e) {
  const keys = [];
  if (Array.isArray(e.lib) && (e.src === undefined || e.src[0] === '/')) keys.push(`lib:${e.lib[0]}:${e.lib[1] ?? 0}:${e.len ?? -1}`);
  if (e.src !== undefined || !keys.length) keys.push(K.of(L, e).key);
  return keys;
}
export function coarseOf(index, K, L, e) {
  for (const k of texKeys(K, L, e)) if (index.tex[k]) return index.tex[k];
  return null;
}

/** Key of a range in the survey: its file relative to the data root. */
export function keyer(base, moved) {
  const root = decodeURI(new URL(base).pathname);
  const rel = (url) => { const p = decodeURI(new URL(url).pathname); return p.startsWith(root) ? p.slice(root.length) : p; };
  const S = globalThis.__shipped;
  /** Where a range is stored. Shipped scenery moves ranges; their keys stay. */
  const place = (url, off, len) => { const q = S?.place(url, off, len); return q ? { url: q[0], off: q[1] } : { url, off }; };
  return {
    rel,
    at: place,
    key(url, off, len) { const q = S?.origin(url, off); return q ? `${rel(new URL(q[0], S.table.root).href)}:${q[1]}:${len}` : `${rel(url)}:${off}:${len}`; },
    of(L, e) {
      const src = e.src ?? L.pack ?? 'pack.bin', at = moved && src[0] === '/' ? moved.at[`${src}:${e.off ?? 0}:${e.len ?? -1}`] : undefined;
      const url = at === undefined ? new URL(src, L.dir).href : moved.url, off = at ?? e.off ?? 0, key = `${rel(url)}:${off}:${e.len}`;
      if (!S) return { url, off, key };
      if (Array.isArray(e.lib) && typeof e.lib[0] === 'string' && e.lib[0]) { const q = S.lib(e.lib[0], e.lib[1] ?? 0, e.len); return { url: q[0], off: q[1], key }; }
      return { ...place(url, off, e.len), key };
    },
  };
}

/** The scene `pick` reads, from layer descriptions. */
export function sceneOf(layers, index, K) {
  openParts(index);
  const cells = [], models = [];
  for (const L of layers) {
    const modelBase = models.length, nModel = L.models?.length ?? 0;
    for (const m of L.models ?? []) models.push({ L, levels: (m.levels ?? []).filter((l) => l.len > 0).map((l) => { const k = K.of(L, l); return { ...k, len: l.len, raw: l.raw, near: l.near ?? 0, far: l.far ?? 1e9, s: index.levels[k.key] }; }) });
    for (const c of L.cells ?? []) if (c.len > 0) { const k = K.of(L, c); cells.push({ ...k, L, e: c, len: c.len, x: c.x, z: c.cz ?? c.z, half: (c.size ?? 128) / 2, reach: c.reach ?? 400, modelBase, nModel, s: index.cells[k.key] }); }
  }
  const scene = { cells, models };
  bootWalls(layers, scene);
  return scene;
}
