// Which cells of every layer replace which, read from the data. Pure: the planner and the main thread share it.
//
// Optional fields of the bake:
//   layer.cover = { chain: [[tier, ...]], part: { tier: owner tier }, owner: layer name, kind }
//   cell.covers = [cell id, ...]   finer cells this one replaces
//   cell.chain, cell.level         replacements named outright, the higher level coarser
//   cell.root = true
//   model.chain                    models of one object share it
// Without them, tiers, reach, footprints and object keys decide.

const WORDS = { full: 0, close: 1, near: 2, mid: 3, middle: 3, far: 4, distant: 5, impostor: 6, imp: 6, coarse: 7, root: 8 };
const PART = /^(shadows?|shade|cast|contact|glow|glowing|decals?|roof|detail|trim|mulch|overlay)$/;
const SHADE = /^(shadows?|shade|cast|contact)$/;
const NONE = Object.freeze([]);

const wordRank = (w) => {
  if (w in WORDS) return WORDS[w];
  const m = /^(?:lod|l)(\d+)$/.exec(w);
  return m ? +m[1] : -1;
};

/** { stem, rank } of a tier name, or null when the name says nothing about a level. */
function readTier(t) {
  const r = wordRank(t);
  if (r >= 0) return { stem: '', rank: r };
  const w = t.split(/[-_.]/);
  for (let i = 0; i < w.length; i++) {
    const k = wordRank(w[i]);
    if (k >= 0) return { stem: [...w.slice(0, i), ...w.slice(i + 1)].join('-'), rank: k };
  }
  return null;
}

/** What the levels of one instanced object share. */
export function stemOf(m) {
  if (m?.chain !== undefined) return String(m.chain);
  const k = String(m?.key ?? m?.name ?? '');
  return k.replace(/#.*$/, '').replace(/:impostor$/, '').replace(/[.:]\d+$/, '').replace(/([a-z])\d+$/, '$1');
}

/** The object that casts or carries a dependent model, or null. */
export function ownerStem(m) {
  const k = stemOf(m);
  const s = k.replace(/:(cast|shadow|shade|glow|halo|contact|decal)$/, '').replace(/^(shadow|glow|halo|contact|decal):/, '');
  return s === k ? null : s;
}

/** Tiers of one layer: tier -> { chain, rank, part, shade }. */
export function tiersOf(L) {
  const names = new Set(), out = new Map();
  for (const c of L.cells ?? []) if (c.len > 0) names.add(String(c.tier ?? ''));
  const told = L.cover;
  if (told?.chain) {
    const joined = [];
    for (const chain of told.chain) {
      const j = joined.find((l) => l.some((t) => chain.includes(t)));
      if (!j) { joined.push(chain.slice()); continue; }
      let at = 0;
      for (const t of chain) { const k = j.indexOf(t); if (k >= 0) at = k + 1; else j.splice(at++, 0, t); }
    }
    for (const chain of joined) chain.forEach((t, i) => out.set(t, { chain: String(chain[0]), rank: i, part: false, shade: false }));
    for (const [t, o] of Object.entries(told.part ?? {})) {
      const was = out.get(t);
      out.set(t, { chain: was?.chain ?? null, rank: was?.rank ?? 0, part: true, shade: SHADE.test(t), owner: o });
    }
  }
  const stems = new Map();
  for (const t of names) {
    if (out.has(t)) continue;
    const r = readTier(t);
    if (r) stems.set(r.stem, [...(stems.get(r.stem) ?? []), [t, r.rank]]);
  }
  for (const t of names) if (!out.has(t) && !readTier(t) && stems.has(t)) stems.get(t).unshift([t, -1]);
  for (const [stem, list] of stems) {
    list.sort((a, b) => a[1] - b[1]);
    list.forEach(([t], i) => out.set(t, { chain: stem, rank: i, part: false, shade: false, chains: [stem] }));
  }
  for (const t of names) {
    if (out.has(t)) continue;
    const part = PART.test(t);
    out.set(t, { chain: null, rank: 0, part, shade: SHADE.test(t), chains: [] });
  }
  return out;
}

const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
const GRID = 128;
const gkey = (i, j) => (i + 4096) * 8192 + j + 4096;

function grid(list) {
  const g = new Map(), wide = [];
  for (const c of list) {
    if (c.h > 512) { wide.push(c); continue; }
    for (let i = Math.floor((c.x - c.h) / GRID); i <= Math.floor((c.x + c.h) / GRID); i++) for (let j = Math.floor((c.z - c.h) / GRID); j <= Math.floor((c.z + c.h) / GRID); j++) {
      const k = gkey(i, j), l = g.get(k);
      if (l) l.push(c); else g.set(k, [c]);
    }
  }
  const at = (x, z) => {
    const out = [];
    for (const c of g.get(gkey(Math.floor(x / GRID), Math.floor(z / GRID))) ?? []) if (Math.abs(c.x - x) <= c.h && Math.abs(c.z - z) <= c.h) out.push(c);
    for (const c of wide) if (Math.abs(c.x - x) <= c.h && Math.abs(c.z - z) <= c.h) out.push(c);
    return out;
  };
  const over = (c) => {
    const out = new Set();
    const hit = (o) => Math.abs(o.x - c.x) < o.h + c.h - 0.5 && Math.abs(o.z - c.z) < o.h + c.h - 0.5;
    if (c.h > 512) { for (const o of list) if (hit(o)) out.add(o); }
    else {
      for (let i = Math.floor((c.x - c.h) / GRID); i <= Math.floor((c.x + c.h) / GRID); i++) for (let j = Math.floor((c.z - c.h) / GRID); j <= Math.floor((c.z + c.h) / GRID); j++) {
        for (const o of g.get(gkey(i, j)) ?? []) if (hit(o)) out.add(o);
      }
      for (const o of wide) if (hit(o)) out.add(o);
    }
    return [...out];
  };
  return { at, over };
}

const isGround = (L) => !!L.ground || L.cover?.kind === 'ground' || (L.materials ?? []).filter((m) => m?.family === 'ground').length * 5 > (L.materials?.length ?? 0) && !L.bldg;

/** The kind of scenery a layer holds, for those who ask by kind. */
function kindOf(L) {
  if (L.cover?.kind) return L.cover.kind;
  if (isGround(L)) return 'ground';
  if (L.trees || L.plants) return 'trees';
  if (L.bldg) return 'buildings';
  const n = String(L.name ?? '');
  if (/tree|veg|plant/.test(n)) return 'trees';
  if (/sign/.test(n)) return 'signs';
  if (/furn|prop/.test(n)) return 'props';
  return '';
}

export function coverIndex(layers) {
  const cells = [], L2 = [], owners = new Map(), bare = [];
  let base = 0, model = 0;
  for (const L of layers ?? []) {
    const tiers = tiersOf(L), list = [];
    const info = { name: L.name, L, tiers, cells: list, base, model, ground: isGround(L), kind: kindOf(L), keyed: false, named: false, chains: new Map() };
    for (const e of L.cells ?? []) {
      if (!(e.len > 0)) continue;
      const t = tiers.get(String(e.tier ?? ''));
      const named = /^(.+)\.(\d+)$/.exec(e.id ?? '');
      const c = {
        id: cells.length, e, layer: info, tier: String(e.tier ?? ''), x: e.x, z: e.cz ?? e.z, h: (e.size ?? 128) / 2, reach: e.reach ?? 400,
        chain: e.chain !== undefined ? `=${e.chain}` : t.chain, rank: e.chain !== undefined && Number.isFinite(e.level) ? e.level : t.rank,
        part: t.part, shade: t.shade, role: 'alone', coarse: [], fine: [], owners: [], keys: null, name: named ? named[1] : null, level: named ? +named[2] : -1,
        side: false,
      };
      cells.push(c); list.push(c);
    }
    // Emptied on purpose: nothing waits for it and nothing brings it back.
    info.empty = !list.length;
    base += L.materials?.length ?? 0;
    model += L.models?.length ?? 0;
    L2.push(info);
  }

  for (const I of L2) {
    let statics = 0, keyed = 0, named = 0, levels = 0, insts = 0, clus = 0;
    for (const c of I.cells) {
      if (c.chain === null || c.part) continue;
      levels++;
      insts += c.e.insts ?? 0; clus += c.e.clusters ?? 0;
      if (c.e.clusters > 0) { statics++; if (c.e.objects?.length) keyed++; }
      if (c.name !== null) named++;
    }
    I.keyed = statics > 0 && keyed * 2 > statics && clus > insts && (!I.L.cover?.owner || !!I.L.bldg);
    I.named = levels > 0 && named * 2 > levels;
    if (I.named) {
      I.kind ||= 'buildings';
      for (const c of I.cells) {
        const m = /^(.+)\.([^.]+)$/.exec(c.e.id ?? '');
        c.name = m ? m[1] : c.e.objects?.[0]?.[0] ?? String(c.e.id);
        if (c.level >= 0) c.rank = c.level;
      }
    }
    for (const c of I.cells) {
      if (c.chain === null) continue;
      let ch = I.chains.get(c.chain);
      if (!ch) I.chains.set(c.chain, (ch = new Map()));
      const l = ch.get(c.rank);
      if (l) l.push(c); else ch.set(c.rank, [c]);
    }
    for (const [name, ch] of I.chains) {
      const ranks = [...ch.keys()].sort((a, b) => a - b);
      ranks.forEach((r, i) => { for (const c of ch.get(r)) { c.rank = i; if (ranks.length > 1 && !c.part) c.role = 'level'; } });
      I.chains.set(name, ranks.map((r) => ch.get(r)));
    }
    if (I.ground) markSides(I);
    link(I);
    for (const c of I.cells) {
      if (c.part) c.role = 'part';
      if (c.role === 'level' && !c.coarse.length && !c.fine.length && !c.e.covers) c.role = 'alone';
    }
  }

  // Objects that other layers hang parts on.
  const weight = new Map();
  for (const I of L2) {
    if (!I.keyed) continue;
    for (const c of I.cells) {
      if (c.part || c.chain === null) continue;
      for (const [k, , n] of c.e.objects ?? []) {
        const w = weight.get(k) ?? weight.set(k, new Map()).get(k);
        w.set(I, (w.get(I) ?? 0) + n);
      }
    }
  }
  const named = new Map();
  for (const I of L2) {
    if (!I.keyed) continue;
    if (I.named) {
      for (const c of I.cells) {
        if (c.part || c.chain === null) continue;
        const key = `L:${c.name}`;
        let o = owners.get(key);
        if (!o) owners.set(key, (o = { key, layer: I, cells: [], alias: new Set() }));
        o.cells.push(c.id);
        for (const [k] of c.e.objects ?? []) { o.alias.add(k); if (!named.has(k)) named.set(k, key); }
      }
      continue;
    }
    for (const c of I.cells) {
      if (c.part || c.chain === null) continue;
      for (const [k] of c.e.objects ?? []) {
        const w = weight.get(k);
        let best = null, top = -1;
        for (const [J, n] of w) { const v = n + (J.L.bldg ? 1e9 : 0); if (v > top) { top = v; best = J; } }
        if (best !== I) continue;
        let o = owners.get(k);
        if (!o) owners.set(k, (o = { key: k, layer: I, cells: [], alias: new Set() }));
        if (o.cells.at(-1) !== c.id) o.cells.push(c.id);
      }
    }
  }
  const alias = new Map();
  for (const [k, key] of named) {
    if (!owners.has(k)) alias.set(k, key);
    const s = k.startsWith('o:') ? k.slice(2) : k;
    if (!owners.has(s) && !alias.has(s)) alias.set(s, key);
  }
  const replaced = new Set(), spots = [];
  for (const I of L2) for (const k of I.L.bldg?.replaced ?? []) replaced.add(`b:${k}`);
  for (const o of owners.values()) if (o.layer.named) spots.push([o.key, cells[o.cells[0]].x, cells[o.cells[0]].z]);
  /** The owner of a part keyed `k`, or null. */
  const ownerOf = (k, x, z) => {
    if (owners.has(k)) return k;
    const a = alias.get(k) ?? alias.get(k.startsWith('o:') ? k.slice(2) : k);
    if (a) return a;
    if (!replaced.has(k) || x === undefined) return null;
    let best = null, d = 150;
    for (const [key, u, v] of spots) { const e = Math.hypot(u - x, v - z); if (e < d) { d = e; best = key; } }
    return best;
  };

  const ground = L2.find((I) => I.ground && !I.empty) ?? null;
  for (const I of L2) {
    I.grid = grid(I.cells.filter((c) => !c.part && !c.side));
    I.owns = I.keyed;
    if (I.owns) I.kind ||= 'buildings';
  }
  for (const I of L2) {
    const told = [I.L.cover?.owner ?? []].flat().map((n) => L2.find((J) => J.name === n && !J.empty)).filter(Boolean);
    I.follows = told.includes(ground) || (!told.length && I.L.detail && ground !== I) ? ground : null;
    for (const c of I.cells) {
      const set = new Set();
      for (const list of [c.e.objects, c.e.iobjects]) for (const [k] of list ?? []) {
        const o = ownerOf(k, c.x, c.z);
        if (!o) continue;
        const w = owners.get(o);
        if (w.layer === I && !c.part && c.chain !== null) continue;
        for (const id of w.cells) set.add(id);
      }
      if (I.named && c.part) for (const id of owners.get(`L:${c.name}`)?.cells ?? []) set.add(id);
      const tier = I.tiers.get(c.tier)?.owner;
      if (!set.size && (c.part || I.follows)) {
        const J = tier !== undefined && I.tiers.has(tier) ? I : I.follows ?? (I.chains.size ? I : ground);
        const ch = J === I && tier !== undefined ? I.tiers.get(tier)?.chain : undefined;
        if (J) for (const o of J.grid.at(c.x, c.z)) if (o.id !== c.id && (ch !== undefined ? o.chain === ch : o.chain !== null || !J.chains.size)) set.add(o.id);
      }
      if (set.size) c.owners = [...set];
      if (!I.owns && set.size && c.role === 'alone') c.role = 'part';
      if (c.part) c.role = 'part';
    }
    const count = new Map();
    for (const c of I.cells) {
      if (c.role === 'level' || c.shade || (c.part && I.owns)) continue;
      if (c.fine.length) continue;
      count.set(c.tier, (count.get(c.tier) ?? 0) + 1);
    }
    for (const [tier, n] of count) bare.push({ layer: I.name, tier, cells: n });
  }

  const roots = new Map();
  const root = (id) => {
    if (roots.has(id)) return roots.get(id);
    const out = new Set(), seen = new Set([id]), todo = [id];
    while (todo.length) {
      const c = cells[todo.pop()];
      if (!c.coarse.length || c.e.root) out.add(c.id);
      if (c.e.root) continue;
      for (const k of c.coarse) if (!seen.has(k)) { seen.add(k); todo.push(k); }
    }
    const r = [...out];
    roots.set(id, r);
    return r;
  };

  /** The finest cells under `id`, as rects to cut it along. */
  const leaves = (id) => {
    const c = cells[id], out = [], seen = new Set();
    const todo = [...c.fine];
    while (todo.length) {
      const k = todo.pop();
      if (seen.has(k)) continue;
      seen.add(k);
      const f = cells[k];
      if (f.fine.length && f.h > 0 && f.fine.some((j) => cells[j].h < f.h)) todo.push(...f.fine);
      else out.push(k);
    }
    return out.filter((k) => cells[k].h < c.h);
  };

  const byName = new Map(L2.map((I) => [I.name, I]));
  return {
    cells, layers: L2, bare, ownerOf, ground, byName,
    ownerNear: (k) => replaced.has(k),
    role: (id) => cells[id]?.role ?? 'alone',
    rank: (id) => cells[id]?.rank ?? 0,
    coarse: (id) => cells[id]?.coarse ?? NONE,
    fine: (id) => cells[id]?.fine ?? NONE,
    root,
    owners: (id) => cells[id]?.owners ?? NONE,
    ownerKeys: owners,
    leaves,
    /** How to cut a coarse cell so that each finer cell under it can be covered alone. */
    split(id) {
      const c = cells[id];
      if (!c || !c.layer.ground || c.side || c.part || !c.fine.length) return null;
      const ids = [], rects = [], seen = new Set();
      for (const k of leaves(id)) {
        const f = cells[k], q = `${f.x},${f.z},${f.h}`;
        if (seen.has(q)) continue;
        seen.add(q);
        ids.push(k);
        rects.push([f.x - f.h, f.z - f.h, f.x + f.h, f.z + f.h]);
      }
      if (ids.length < 2) return null;
      return { rects, ids, anchor: [c.x, c.z], spill: 16 };
    },
  };
}

/** Cells of a ground tier that hold no ground, such as wires alone, and the horizon. */
function markSides(I) {
  for (const ch of I.chains.values()) {
    ch.forEach((list, r) => {
      const reach = median(list.map((c) => c.reach)), size = median(list.map((c) => c.h));
      const at = new Map();
      for (const c of list) {
        if (c.h > size * 2 && r === ch.length - 1) { c.side = true; continue; }
        const k = `${c.x},${c.z},${c.h}`, o = at.get(k);
        if (!o) { at.set(k, c); continue; }
        const a = Math.abs(c.reach - reach), b = Math.abs(o.reach - reach);
        const win = a < b || (a === b && (c.e.tris ?? 0) > (o.e.tris ?? 0));
        if (win) { o.side = true; at.set(k, c); } else c.side = true;
      }
    });
  }
}

function link(I) {
  const ids = new Map();
  for (const c of I.cells) if (c.e.id !== undefined) ids.set(c.e.id, c);
  const joins = new Set();
  const join = (f, c) => {
    const k = f.id * 1e6 + c.id;
    if (f === c || joins.has(k)) return;
    joins.add(k);
    f.coarse.push(c.id); c.fine.push(f.id);
  };
  for (const c of I.cells) for (const k of c.e.covers ?? []) { const f = ids.get(k); if (f) join(f, c); }
  for (const ch of I.chains.values()) {
    if (ch.length < 2) continue;
    const grids = ch.map((l) => grid(l.filter((c) => !c.side)));
    const keyed = ch.map((l) => {
      const m = new Map();
      for (const c of l) {
        const ks = I.named ? [c.name] : [...(c.e.objects ?? []), ...(c.e.iobjects ?? [])].map((o) => o[0]);
        for (const k of ks) { const q = m.get(k); if (!q) m.set(k, [c]); else if (q.at(-1) !== c) q.push(c); }
      }
      return m;
    });
    for (let r = 0; r < ch.length - 1; r++) {
      for (const c of ch[r]) {
        if (c.side) continue;
        const ks = I.named ? [c.name] : [...(c.e.objects ?? []), ...(c.e.iobjects ?? [])].map((o) => o[0]);
        let found = false;
        const left = new Set(ks);
        for (let s = r + 1; s < ch.length && (left.size || !found); s++) {
          let here = false;
          for (const k of left) {
            const l = keyed[s].get(k);
            if (!l) continue;
            for (const o of l) { if (o.e.covers) continue; join(c, o); here = true; }
            left.delete(k);
          }
          if (here) found = true;
          if (I.keyed) continue;
          if (found) break;
          for (const o of grids[s].at(c.x, c.z)) {
            if (o.e.covers) continue;
            join(c, o); found = true;
          }
          if (!found) for (const o of grids[s].over(c)) {
            if (o.e.covers) continue;
            join(c, o); found = true;
          }
        }
      }
    }
  }
}

/** Whether `id` is the last ready level of a place in reach. `is` tells whether a cell is ready. */
export function lastReady(I, id, is, inReach) {
  const c = I.cells[id];
  if (!c || c.role !== 'level' || !is(id)) return false;
  const ok = (k) => k !== id && is(k);
  if (c.layer.keyed) {
    const keys = c.layer.named ? [`L:${c.name}`] : (c.e.objects ?? []).map((o) => o[0]);
    for (const key of keys) {
      const o = I.ownerKeys.get(key);
      if (!o) continue;
      const ranks = new Map();
      for (const k of o.cells) {
        const r = I.cells[k].rank;
        if (r === c.rank) continue;
        ranks.set(r, (ranks.get(r) ?? true) && ok(k));
      }
      if ([...ranks.values()].some(Boolean)) continue;
      if (o.cells.some(inReach)) return true;
    }
    return false;
  }
  const up = (k) => {
    const todo = [...I.coarse(k)], seen = new Set(todo);
    while (todo.length) {
      const j = todo.pop();
      if (ok(j)) return true;
      for (const n of I.coarse(j)) if (!seen.has(n)) { seen.add(n); todo.push(n); }
    }
    return false;
  };
  if (up(id)) return false;
  const down = (k) => {
    const f = I.fine(k);
    if (!f.length) return false;
    for (const j of f) if (!ok(j) && inReach(j) && !down(j)) return false;
    return true;
  };
  let needed = inReach(id);
  if (!needed) {
    const todo = [...I.coarse(id)], seen = new Set(todo);
    while (todo.length && !needed) {
      const j = todo.pop();
      if (inReach(j)) needed = true;
      for (const n of I.coarse(j)) if (!seen.has(n)) { seen.add(n); todo.push(n); }
    }
  }
  if (!needed) return false;
  if (I.fine(id).length && down(id)) return false;
  return true;
}

