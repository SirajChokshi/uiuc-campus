// Keeps the resident finest level of a building drawn while one of its walls is close and memory pressure has drawn
// the level distances in.
//
// Every building measures its distance from one anchor. The baker adds the building's own radius to the finest band,
// and pressure divides that radius too, so a long building gave up its finest level beside its far end. Here that
// band is stretched while the finest level is ready and a wall is close. Nothing is loaded or kept resident for it.
// Without pressure the baked bands stay.

import * as landing from './mqlod-cover.js';
import { switchDraws } from './steady-near-draw.js';

/** Metres from a wall within which the finest level is kept, and beyond which it is given up again. */
export const CLOSE = 30, LEAVE = 38;
/** Metres the stretched edge stays ahead of the eye, and the step it grows by. */
const AHEAD = 12, STEP = 16;
const TILE = 6;
/** Metres from the anchor beyond which triangles count as stray, and within which the building itself must lie. */
const STRAY = 600, HOME = 300;

const reach = (f, t) => Math.hypot(f[t] - f[t + 10], f[t + 2] - f[t + 11]) + f[t + 3];
const halfX = (w, r) => (w & 0xffffff ? ((w & 255) / 255) * r : r);
const halfZ = (w, r) => (w & 0xffffff ? (((w >> 16) & 255) / 255) * r : r);

/** Boxes [x0, z0, x1, z1] of the clusters k of an ordinary building, merged on a grid. Stray triangles are ignored here and stay drawn. */
export function footprint(rec, k) {
  const f = new Float32Array(rec.buffer, rec.byteOffset, rec.length), tiles = new Map();
  let home = false, stray = false;
  for (const i of k) { const d = reach(f, i * 16); if (d < HOME) home = true; else if (d > STRAY) stray = true; }
  const rest = [Infinity, Infinity, -Infinity, -Infinity];
  if (home && stray) for (const i of k) {
    const t = i * 16, r = f[t + 3];
    if ((rec[t + 13] & 3) === 3 || !(r > 0) || reach(f, t) > STRAY) continue;
    const ex = halfX(rec[t + 14], r), ez = halfZ(rec[t + 14], r);
    rest[0] = Math.min(rest[0], f[t] - ex); rest[1] = Math.min(rest[1], f[t + 2] - ez);
    rest[2] = Math.max(rest[2], f[t] + ex); rest[3] = Math.max(rest[3], f[t + 2] + ez);
  }
  for (const i of k) {
    const t = i * 16, r = f[t + 3], w = rec[t + 14];
    if ((rec[t + 13] & 3) === 3 || !(r > 0)) continue;
    const ex = halfX(w, r), ez = halfZ(w, r);
    let x0 = f[t] - ex, z0 = f[t + 2] - ez, x1 = f[t] + ex, z1 = f[t + 2] + ez;
    if (home && stray && reach(f, t) > STRAY) {
      // What is left of the cluster is counted only within the rest of the building.
      x0 = Math.max(x0, rest[0]); z0 = Math.max(z0, rest[1]); x1 = Math.min(x1, rest[2]); z1 = Math.min(z1, rest[3]);
      if (!(x1 > x0) || !(z1 > z0)) continue;
    }
    const key = `${Math.floor((x0 + x1) / 2 / TILE)},${Math.floor((z0 + z1) / 2 / TILE)}`, b = tiles.get(key);
    if (!b) tiles.set(key, [x0, z0, x1, z1]);
    else { b[0] = Math.min(b[0], x0); b[1] = Math.min(b[1], z0); b[2] = Math.max(b[2], x1); b[3] = Math.max(b[3], z1); }
  }
  return Float32Array.from([...tiles.values()].flat());
}

/** The footprint of clusters k, worked out when it is first needed. */
export const laterFootprint = (rec, k) => ({ rec, k, of: null });

/** Footprints joined, with the box around them. */
export function outline(list) {
  list = list.map((l) => (l.k ? (l.of ??= footprint(l.rec, l.k)) : l));
  const box = [Infinity, Infinity, -Infinity, -Infinity], all = new Float32Array(list.reduce((n, l) => n + l.length, 0));
  let at = 0;
  for (const l of list) { all.set(l, at); at += l.length; }
  for (let i = 0; i < all.length; i += 4) {
    box[0] = Math.min(box[0], all[i]); box[1] = Math.min(box[1], all[i + 1]);
    box[2] = Math.max(box[2], all[i + 2]); box[3] = Math.max(box[3], all[i + 3]);
  }
  return { box, all };
}

const gap = (b, i, x, z) => Math.hypot(Math.max(b[i] - x, 0, x - b[i + 2]), Math.max(b[i + 1] - z, 0, z - b[i + 3]));

/** Metres from (x, z) to the outline, or Infinity beyond `most`. */
export function buildingGap(o, x, z, most = Infinity) {
  if (!o.all.length || gap(o.box, 0, x, z) > most) return Infinity;
  let d = Infinity;
  for (let i = 0; i < o.all.length; i += 4) { const g = gap(o.all, i, x, z); if (g < d) { d = g; if (d === 0) break; } }
  return d > most ? Infinity : d;
}

/** The shared wall distance where the landing code has it. */
const SHARED = landing.nearGap ? { markLandmarkWalls: (layers, cells) => landing.landingIndex(layers, cells), wallGap: landing.nearGap } : null;

/** The walls of each landmark, by the id of its cells in the cover index. */
export function landmarkWalls(layers, shared = SHARED) {
  if (!shared) return () => null;
  const cells = [];
  for (const L of layers ?? []) for (const e of L.cells ?? []) if (e.len > 0) cells.push({ x: e.x, z0: e.cz ?? e.z, half: (e.size ?? 128) / 2, gap: shared.wallGap });
  shared.markLandmarkWalls(layers, cells);
  return (id) => (cells[id]?.walls ? cells[id] : null);
}

/** Metres to the walls of a landmark, or Infinity beyond `most`. */
export const landmarkGap = (c, x, z, most = Infinity) => { const d = c.gap(c, x, z); return d > most ? Infinity : d; };

/**
 * Where the player stands when the camera follows them, else the eye.
 */
export function standing(app, x, z) {
  const c = app.roam?.anchored ? app.frame?.car : null;
  return c && Math.hypot(c[0] - x, c[2] - z) < 160 ? [c[0], c[2]] : [x, z];
}

/**
 * The far edge the finest band needs, or 0 for its baked one.
 * d: metres to the anchor. wall: metres to the wall. lod: scale in force. base: scale without pressure.
 * was: the edge kept so far. far: baked far edge.
 */
export function keptEdge(d, wall, lod, base, far, was) {
  if (!(lod > base) || wall > (was ? LEAVE : CLOSE)) return 0;
  // What would be coarse without pressure stays coarse.
  if (d * base >= far) return 0;
  const s = d * lod;
  if (s + AHEAD * lod < far) return 0;
  if (was && s + 4 * lod < was && s + (AHEAD + 2 * STEP) * lod > was) return was;
  return Math.ceil((s + AHEAD * lod) / STEP) * STEP;
}

/** Stretches the band of level `i` to `edge` and moves the coarser bands out of its way. */
export function keepStretch(levels, bands, i, edge) {
  const from = bands[i][1];
  if (!(edge > from)) return bands;
  let last = i;
  bands.forEach((b, k) => { if (b && b[1] > bands[last][1]) last = k; });
  return bands.map((b, k) => {
    if (!b) return b;
    if (k === i) return [b[0], edge];
    if (b[0] < from - 0.5 || b[0] >= edge) return b;
    if (b[1] > edge) return [edge, b[1]];
    return k === last ? [edge, edge + (b[1] - b[0])] : null;
  });
}

/** Keeps the stretched edge on a switch that puts its baked edge back whenever it settles. */
function holdEdge(s) {
  if (s.heldEdge) return s.heldEdge;
  const h = { baked: s.edge, kept: 0, check: false };
  s.heldEdge = h;
  Object.defineProperty(s, 'edge', {
    configurable: true, enumerable: true,
    get() {
      // The first read of a settle compares the edge with the baked one.
      if (h.check) { h.check = false; return h.baked; }
      return Math.max(h.baked, h.kept);
    },
    set(v) { h.baked = v; h.check = false; },
  });
  Object.defineProperty(s, 'bakedEdge', {
    configurable: true, enumerable: true,
    get() { h.check = false; return h.baked; },
    set(v) { h.baked = v; h.check = false; },
  });
  return h;
}

/**
 * Has the switch of landmarks follow the stretched edge. Returns a call that connects once the switch exists and
 * restores an edge that a later load put back.
 */
export function followEdge(app, kept, at, draws = () => true, lost = () => false) {
  const moved = new Set();
  let done = null;
  return () => {
    const X = app.steadyExit;
    if (!X?.around || !X.state) return;
    if (done === X) {
      for (const [n, edge] of kept) {
        const s = X.state(n);
        if (s && s.edge < edge) { X.around(() => {}); break; }
      }
      return;
    }
    done = X;
    moved.clear();
    const around = X.around;
    const paint = (go, rest) => {
      if (!X.tick) return around(go, ...rest);
      const held = [];
      for (const n of moved) { const s = X.state(n); if (s?.heldEdge) { s.heldEdge.check = true; held.push(s.heldEdge); } }
      try { return around(go, ...rest); } finally { for (const h of held) h.check = false; }
    };
    X.around = (go, ...rest) => {
      const out = paint(go, rest), names = new Set([...moved, ...kept.keys()]);
      const again = [];
      for (const n of names) {
        const s = X.state(n), edge = kept.get(n) ?? 0;
        if (!s) { moved.delete(n); continue; }
        if (!edge && !moved.has(n)) continue;
        const was = s.edge;
        if (X.tick) { const h = holdEdge(s); h.kept = edge; h.lost = !edge && lost(n); }
        else {
          const baked = s.bakedEdge ?? was;
          s.bakedEdge = baked;
          s.edge = Math.max(baked, edge);
        }
        if (edge) moved.add(n); else moved.delete(n);
        if (s.edge === was) continue;
        again.push(n);
        if (edge && !s.fine && at(n) < s.edge && draws(n) && switchDraws(app, s)) {
          s.fine = true;
          // The stepping switch climbs on only from a started step.
          if (!X.drawn && !(s.p > 0)) s.p = 0.01;
        }
      }
      if (again.length) paint(() => {}, X.joining ? [again] : rest);
      return out;
    };
  };
}
