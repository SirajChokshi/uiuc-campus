
import { coverIndex } from './steady-cover-index.js';
import { coverOf as shared } from './steady-cover-plan.js';

export const WIDE = 250, CLOSE = 50;
const BARE = 100;

export const gap = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));

export function landingIndex(layers) {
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
  };
}

export function landingSet(cells, index, x, z, due) {
  const coarse = new Set(), close = new Set();
  const add = (id) => { const c = cells[id]; if (c && due(c)) coarse.add(c); };
  for (const c of cells) {
    const d = gap(c, x, z);
    if (d > WIDE || !due(c)) continue;
    const role = index.role(c.id);
    if (role === 'level') {
      const roots = index.root(c.id);
      for (const id of roots) add(id);
      if (!roots.length || roots.includes(c.id) || (!index.on && d <= BARE)) coarse.add(c);
    } else if (role === 'alone' && d <= BARE) coarse.add(c);
    if (d <= CLOSE) close.add(c);
  }
  for (const c of [...close]) for (const id of index.owners(c.id)) for (const r of index.root(id)) add(r);
  for (const set of [coarse, close]) for (const c of [...set]) for (const id of index.halves(c.id)) if (due(cells[id])) set.add(cells[id]);
  for (const c of coarse) close.delete(c);
  return { coarse, close };
}
