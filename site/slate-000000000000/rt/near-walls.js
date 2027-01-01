// Distance to the walls of a landmark. The bake declares every landmark cell as an 8 m square at the landmark's
// center, so a player beside a long wall counted as far away. `reach` and `half` of the cells stay as they are.

import { HULLS, WAS } from './near-walls-table.js';
import { gapTo, guess, outlineOf, widen } from './near-walls-shape.js';

const LANDMARK = /hero|landmark/;
/** Metres the baked center may move before the outline of a landmark is no longer trusted. */
const MOVED = 3;
const LEVEL = { full: 0, close: 1, near: 2, mid: 3, middle: 3, far: 4, distant: 5 };

const square = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));

/** Metres from (x, z) to a convex outline [x1, z1, x2, z2, ...], 0 inside it. */
export function outlineGap(h, x, z) {
  let best = Infinity, pos = false, neg = false;
  for (let i = 0, j = h.length - 2; i < h.length; j = i, i += 2) {
    const ax = h[j], az = h[j + 1], dx = h[i] - ax, dz = h[i + 1] - az, px = x - ax, pz = z - az;
    const side = dx * pz - dz * px;
    if (side > 0) pos = true; else if (side < 0) neg = true;
    const l = dx * dx + dz * dz, t = l > 0 ? Math.max(0, Math.min(1, (px * dx + pz * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(px - dx * t, pz - dz * t));
  }
  return pos && neg ? best : 0;
}

/** Metres from (x, z) to the walls of the landmark that cell `c` belongs to, or to the edge of any other cell. */
export function wallGap(c, x, z) {
  const w = c.walls, d = square(c, x, z);
  if (!w) return d;
  if (w.x === x && w.z === z) return Math.min(d, w.d);
  w.x = x; w.z = z;
  w.d = w.hull ? outlineGap(w.hull, x, z) : w.guess ? gapTo(w.guess, x, z) : Math.max(0, Math.hypot(w.cx - x, w.cz - z) - w.r);
  return Math.min(d, w.d);
}

const stemOf = (e) => /^(.+)\.[^.]+$/.exec(String(e.id ?? ''))?.[1] ?? String(e.id ?? '');
const rowOf = (t, id) => (t && Object.hasOwn(t, id) ? t[id] : null);

/** The outline baked with the landmark, else the one of the table widened over later growth, else null. */
function outline(g, L, users) {
  const baked = rowOf(L.outlines, g.id), own = outlineOf(baked);
  if (own && (Math.hypot(baked[0] - g.cx, baked[1] - g.cz) <= MOVED || outlineGap(own, g.cx, g.cz) <= MOVED)) return own;
  const row = rowOf(HULLS, g.id);
  if (!row || !(Math.hypot(row[0] - g.cx, row[1] - g.cz) <= MOVED)) return null;
  const h = outlineOf(row);
  return h && widen(h, rowOf(WAS, g.id), g, L, users);
}

/**
 * Gives every landmark cell `walls` and `wallsRank`, 0 for the finest level. `cells` are the loader's, in the order
 * of the layers. Returns the landmarks: { id, levels: [[cell, ...], ...] } with the finest level first.
 */
export function markLandmarkWalls(layers, cells) {
  const out = [];
  let i = 0;
  for (const L of layers ?? []) {
    const groups = new Map(), users = new Map();
    for (const e of L.cells ?? []) {
      if (!(e.len > 0)) continue;
      const c = cells[i++];
      if (!c || !LANDMARK.test(L.name ?? '') || e.id === undefined) continue;
      const id = stemOf(e);
      let g = groups.get(id);
      if (!g) groups.set(id, (g = { id, cx: c.x, cz: c.z0, list: [], cells: [], tex: new Set(), reach: Infinity, far: 0 }));
      g.list.push(e); g.cells.push(c);
      if (e.tier in LEVEL) { g.reach = Math.min(g.reach, e.reach ?? 400); g.far = Math.max(g.far, e.reach ?? 400); }
      for (const t of e.tex ?? []) if (!g.tex.has(t)) { g.tex.add(t); users.set(t, (users.get(t) ?? 0) + 1); }
    }
    for (const g of groups.values()) {
      const hull = outline(g, L, users), guess0 = hull ? null : guess(g, L, users);
      const walls = { id: g.id, cx: g.cx, cz: g.cz, hull, guess: guess0?.shape ?? null, r: guess0?.r ?? 0, x: NaN, z: NaN, d: 0 };
      const tiers = [...new Set(g.list.map((e) => LEVEL[e.tier]).filter((v) => v !== undefined))].sort((a, b) => a - b);
      const levels = tiers.map(() => []);
      walls.levels = tiers.length;
      g.cells.forEach((c, k) => {
        c.walls = walls;
        c.wallsRank = tiers.indexOf(LEVEL[g.list[k].tier]);
        if (c.wallsRank >= 0) levels[c.wallsRank].push(c);
      });
      out.push({ id: g.id, walls, levels });
    }
  }
  return out;
}
