// The buildings whose walls are close to where play opens. The opening load brings their finest level whole, in
// every direction, ahead of other scenery, and holds play for it. Landmarks are measured to their outline, ordinary
// buildings to the boxes of their surveyed walls.
import { markLandmarkWalls, wallGap } from './near-walls.js';

/** Metres from the walls within which a building is detailed when play opens. */
export const CLOSE = 50;
/** Metres from the walls within which nearby road goes first. */
const STREET = 40;
/** Priority of close buildings, ahead of every read of the governor (-20.02). */
const FIRST = -20.9;
const G = 16, SEEN = 1;
const BUILDINGS = /facade|hero|landmark|bldg|build/;
const HANGS = /furn|sign|prop|detail|dayfront/;
const RANK = { full: 0, close: 1, near: 2, mid: 3, middle: 3, far: 4, distant: 5, impostor: 6 };

const square = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs((c.z0 ?? c.z) - z) - c.half, 0));
const isBuilding = (L) => !!L && !HANGS.test(L.name ?? '') && (!!L.bldg || BUILDINGS.test(L.name ?? ''));
const keysOf = (e) => [...new Set([...(e.objects ?? []), ...(e.iobjects ?? [])].map(([k]) => String(k).replace(/^o:/, '')))];

/** Boxes [x0, z0, x1, z1, ...] of what a surveyed cell shows. */
function boxesOf(s) {
  const g = s?.g ?? [], out = [];
  for (let o = 0; o < g.length; o += G) if (g[o + 12] & SEEN) out.push(g[o + 6], g[o + 8], g[o + 9], g[o + 11]);
  return out.length ? out : null;
}

/** Marks the cells of `scene` (boot-pick.js) and returns the buildings they hold. */
export function bootWalls(layers, scene) {
  const list = scene.cells.map((c) => ({ x: c.x, z0: c.z, half: c.half }));
  const marks = markLandmarkWalls(layers, list);
  const by = new Map(list.map((w, i) => [w, scene.cells[i]]));
  const units = [];
  list.forEach((w, i) => { if (w.walls) { scene.cells[i].walls = w.walls; scene.cells[i].wallsRank = w.wallsRank; } });
  for (const m of marks) {
    const levels = m.levels.map((l) => l.map((w) => by.get(w)));
    if (levels.length) units.push({ landmark: true, cell: levels[0][0], levels });
  }
  const groups = new Map();
  for (const c of scene.cells) {
    if (c.walls || !isBuilding(c.L) || !(c.e?.tier in RANK)) continue;
    const keys = keysOf(c.e);
    if (!keys.length) continue;
    c.wallBoxes = boxesOf(c.s);
    for (const k of keys) {
      const id = `${c.L.name}|${k}`;
      let u = groups.get(id);
      if (!u) groups.set(id, (u = new Map()));
      const r = RANK[c.e.tier];
      if (!u.has(r)) u.set(r, []);
      u.get(r).push(c);
    }
  }
  for (const u of groups.values()) {
    const levels = [...u.keys()].sort((a, b) => a - b).map((r) => u.get(r));
    units.push({ landmark: false, cell: levels[0][0], levels });
  }
  scene.wallUnits = units;
  return units;
}

/** Metres to the walls of the buildings in cell `c`, or to the edge of any other cell. `c` is a loader or scene cell. */
export function bootGap(c, x, z) {
  if (c.walls) return wallGap(c.z0 === undefined ? { x: c.x, z0: c.z, half: c.half, walls: c.walls } : c, x, z);
  const b = c.wallBoxes ?? c.sc?.wallBoxes;
  if (!b) return square(c, x, z);
  let d = Infinity;
  for (let i = 0; i < b.length; i += 4) {
    const e = Math.hypot(Math.max(b[i] - x, 0, x - b[i + 2]), Math.max(b[i + 1] - z, 0, z - b[i + 3]));
    if (e < d) d = e;
    if (!d) break;
  }
  return d;
}

/** Whether the baked band of cell `c` can show from (x, z). The renderer measures that band from the center. */
function shows(c, x, z, lod) {
  const g = c.s?.g;
  if (!g?.length) return true;
  for (let o = 0; o < g.length; o += G) {
    if (!(g[o + 12] & SEEN)) continue;
    const d = Math.hypot(Math.max(g[o] - x, 0, x - g[o + 2]), Math.max(g[o + 1] - z, 0, z - g[o + 3])) * lod;
    const far = Math.hypot(Math.max(Math.abs(x - g[o]), Math.abs(x - g[o + 2])), Math.max(Math.abs(z - g[o + 1]), Math.abs(z - g[o + 3]))) * lod;
    if (far >= g[o + 4] && (d < g[o + 5] || !(g[o + 5] > 0))) return true;
  }
  return false;
}

/**
 * The cells of the finest level that shows from (x, z) of every building whose walls are within `close` metres.
 * Returns Map(cell -> metres to the walls).
 */
export function closeWalls(units, x, z, lod = 1, close = CLOSE) {
  const out = new Map();
  for (const u of units) {
    const d = Math.min(...u.levels[0].map((c) => bootGap(c, x, z)));
    if (d > close) continue;
    const l = u.levels.find((q) => q.some((c) => shows(c, x, z, lod)));
    if (!l) continue;
    for (const c of l) if (!(out.get(c) <= d)) out.set(c, d);
  }
  return out;
}

/** Priority of a close building cell. */
export const closePrio = (d) => FIRST + 0.3 + (0.4 * Math.min(d, CLOSE)) / CLOSE;

/** Priority of nearby road, ahead of close buildings, or null. */
export function streetPrio(c, x, z) {
  const L = c.L ?? c.sc?.L;
  if (!L || !(L.ground || /road|ground/.test(L.name ?? ''))) return null;
  const d = square(c, x, z);
  return d <= STREET ? FIRST + (0.2 * d) / STREET : null;
}
