// Walls are chosen before the parts that hang on them in the opening load. The later fill order is unchanged.

const WALL = { far: -0.3, mid: -0.3, near: -0.2, full: -0.1 };

/** Shift of a cell's rank, lower first. */
export function wallShift(layer, tier) {
  if (/^(u-)?facade$|^u-shops-hero$/.test(layer ?? '')) return WALL[tier] ?? (tier === 'roof' ? 0.3 : 0);
  return /^u-(r-dayfront|shops-signs)$/.test(layer ?? '') ? 0.3 : 0;
}

/** Marks each cell of `cells`, numbered as the coordinator numbers them. */
export function markWalls(layers, cells) {
  let i = 0;
  const of = new Map();
  for (const L of layers ?? []) for (const c of L.cells ?? []) {
    if (!(c.len > 0)) continue;
    const s = wallShift(L.name, c.tier), C = cells[i++];
    if (!s || !C) continue;
    C.wallShift = s;
    if (s > 0) continue;
    const hero = L.name === 'u-shops-hero' ? /^(.+)\.(\d+)$/.exec(c.id ?? '') : null;
    if (L.name === 'u-shops-hero' && !hero) continue;
    const keys = hero ? [hero[1]] : [...new Set((c.objects ?? []).map((o) => o[0]))], tier = hero ? hero[2] : c.tier;
    C.wallOf = [];
    for (const k of keys) {
      let b = of.get(k);
      if (!b) of.set(k, (b = new Map()));
      let l = b.get(tier);
      if (!l) b.set(tier, (l = []));
      l.push(C);
      C.wallOf.push({ k, b, l });
    }
  }
}

/** Whether every building whose walls cell `c` holds has a whole wall level in state `live`. */
export function wallsWhole(c, live, keys) {
  for (const w of c.wallOf ?? []) {
    if (keys && !w.b.has('0') && !keys.has(w.k)) continue;
    let any = false;
    for (const l of w.b.values()) if (l.every((o) => o.state === live)) { any = true; break; }
    if (!any) return false;
  }
  return true;
}

