

import { SIGN_TIES } from './steady-shops-ties.js';
import { furnTies } from './steady-shops-furn.js';

export const hangOn = (search = globalThis.location?.search ?? '') => new URLSearchParams(search).get('steadyshops') !== '0';

export function readTies(layers, ties = { 'u-shops-signs': SIGN_TIES }) {
  const cells = new Map();
  let id = 0, stale = 0;
  for (const L of layers ?? []) {
    const mine = ties[L.name];
    for (const e of L.cells ?? []) {
      if (!(e.len > 0)) continue;
      const t = mine?.[e.id];
      if (t) {
        if (t.n[0] === (e.clusters ?? 0) && t.n[1] === (e.insts ?? 0)) cells.set(id, { objects: t.c, iobjects: t.i });
        else stale++;
      }
      id++;
    }
  }
  return { cells, stale };
}

export function hungTies(layers, ties) {
  if (!hangOn()) return () => null;
  const { cells } = readTies(layers, ties), furn = furnTies(layers, ties?.furn);
  const mine = new Set();
  let models = 0, base = -1;
  if (furn) {
    let id = 0, m = 0;
    layers.forEach((L, j) => {
      if (j === furn.layer) { models = m; base = j; }
      for (const e of L.cells ?? []) { if (!(e.len > 0)) continue; if (j === furn.layer && e.insts > 0) mine.add(id); id++; }
      m += L.models?.length ?? 0;
    });
  }
  return (cell, inst, layer) => {
    const t = cells.get(cell);
    if (t) return t;
    if (!furn || !inst || !(cell === undefined ? layer === base : mine.has(cell))) return null;
    const rows = furn.of(inst, models, cell === undefined);
    return rows.length ? { objects: [], iobjects: rows } : null;
  };
}
