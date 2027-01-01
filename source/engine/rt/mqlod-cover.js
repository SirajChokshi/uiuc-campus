
import { landMids } from './near-land-mid.js';
import { markLandmarkWalls, wallGap } from './near-walls.js';
import { coverIndex } from './steady-cover-index.js';
import { coverOf as shared } from './steady-cover-plan.js';

export const WIDE = 250, CLOSE = 50;
const BARE = 100;
const MID = 100;
const BESIDE = 25;

export const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
export const nearGap = wallGap;
export const midLevel = (c) => c.wallsRank > 0 && c.wallsRank < c.walls.levels - 1;

export function landingIndex(layers, cells = []) {
  if (cells.length) markLandmarkWalls(layers, cells);
  const I = shared() ?? coverIndex(layers);
  const halves = new Map(), of = [];
  for (const c of I.cells) {
    const key = c.e.id !== undefined ? `${c.layer.name}|${c.e.id}` : null;
    of.push(key);
    if (key) (halves.get(key) ?? halves.set(key, []).get(key)).push(c.id);
  }
  return {
    on: !!shared(),
    role: I.role,
    root: I.root,
    owners: I.owners,
    halves: (id) => halves.get(of[id]) ?? [],
    ground: (id) => !!I.cells[id]?.layer.ground,
    mids: cells.length ? landMids(I, cells) : null,
  };
}

function nearestLandmark(cells, x, z, due) {
  let best = null, far = Infinity;
  for (const c of cells) {
    if (!c.walls || c.wallsRank !== 0 || !due(c)) continue;
    const d = wallGap(c, x, z);
    if (d < far) { far = d; best = c.walls; }
  }
  return best;
}

export function landingSet(cells, index, x, z, due) {
  const coarse = new Set(), close = new Set();
  const add = (id) => { const c = cells[id]; if (c && due(c)) coarse.add(c); };
  const nearest = nearestLandmark(cells, x, z, due);
  const fine = (c, d) => gap(c, x, z) <= CLOSE || d <= BESIDE || c.walls === nearest || c.walls.levels < 3;
  for (const c of cells) {
    const d = wallGap(c, x, z);
    if (d > WIDE || !due(c)) continue;
    const role = index.role(c.id);
    if (role === 'level') {
      const roots = index.root(c.id);
      for (const id of roots) add(id);
      if (!roots.length || roots.includes(c.id) || (!index.on && d <= BARE)) coarse.add(c);
    } else if (role === 'alone' && d <= BARE) coarse.add(c);
    if (c.walls && !midLevel(c) && !fine(c, d)) continue;
    if (d <= CLOSE || (d <= MID && midLevel(c))) close.add(c);
  }
  for (const c of [...close]) for (const id of index.owners(c.id)) for (const r of index.root(id)) add(r);
  for (const set of [coarse, close]) for (const c of [...set]) for (const id of index.halves(c.id)) if (due(cells[id])) set.add(cells[id]);
  index.mids?.add(close, x, z, due, index.long, coarse);
  for (const c of coarse) close.delete(c);
  return { coarse, close };
}
