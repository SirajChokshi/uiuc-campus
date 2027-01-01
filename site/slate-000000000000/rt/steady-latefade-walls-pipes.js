// Tells which opaque lists of the scenery have no pipeline yet, so that a building level drawn through one of them
// counts as missing. It asks the scenery draws what they would issue and draws nothing.

import { FAMILY } from './format.js';
import { MAXG, argWords } from './ultra/ufast-plan.js';
import { offset } from './gc/lean-route.js';

/** Seconds after which a missing pipeline is given up on. */
const PATIENCE = 12;
const famOf = (f) => (typeof f === 'number' ? f & 255 : FAMILY[f ?? 'standard'] ?? 0);

export function wallPipes(app, E, banks) {
  const fams = [];
  for (const L of app.layers ?? []) for (const m of L.materials ?? []) fams.push(famOf(m?.family));
  const group = new Int8Array(256).fill(-1), drawn = new Set(), wanted = new Set(), leanAt = argWords(banks) * 4;
  let mapped = false, key = '', since = 0, tick = 0, out = null;
  // Only the opaque draw without an offset covers every list. The fade and cutout draws say nothing about walls.
  const take = (pipe, x, off) => { if (off !== undefined) drawn.add(off); else if (x === 0) drawn.add(-1); };
  const map = () => {
    const g = app.ufast?.info?.groups;
    if (!g?.length) return false;
    g.forEach((x, i) => { for (const f of String(x.fams).split(',')) group[+f] = i; });
    return (mapped = true);
  };
  const api = {
    /** The opaque list a cluster is drawn from, or -1. */
    listOf(info, mat) {
      if ((info & 3) !== 0 || (!mapped && !map())) return -1;
      const ln = info >>> 24, l = ln ? ln - 1 : group[fams[mat]];
      if (l >= 0 && !wanted.has(l)) { wanted.add(l); tick = 0; }
      return l;
    },
    /** Lists that cannot draw now, or null. `changed` says whether they differ from the last look. */
    look(pipes, dt) {
      api.changed = false;
      if (!E?.fast?.on || !wanted.size) {
        if (out) { out = null; key = ''; api.changed = true; }
        return out;
      }
      if (out) since += dt;
      if (tick++ % (out ? 3 : 15)) return out;
      drawn.clear();
      E.fast.draw(0, 0, take, pipes[0], pipes[1], pipes[2]);
      const miss = new Set();
      if (!drawn.has(-1)) for (const l of wanted) if (!drawn.has(l < MAXG ? l * 32 : leanAt + offset(0, 0, l))) miss.add(l);
      if (!miss.size) since = 0; else if (since >= PATIENCE) miss.clear();
      const k = [...miss].sort().join();
      if (k !== key) { if (k) api.misses++; key = k; out = miss.size ? miss : null; api.changed = true; }
      return out;
    },
    changed: false,
    misses: 0,
  };
  return api;
}
