// A landing waits for the middle level of the generated buildings whose walls are nearby. Those buildings were
// measured to the edge of their cell, so one that reaches out of a cell just beyond 50 m could draw its far level.
// The middle level is the one after the finest. The finest follows after the lift.
// The walls of each building are read from its coarsest level, which is in before a landing begins.

import { coverOf } from './steady-cover-plan.js';
import { coverDecoded } from './steady-cover-split-plan.js';

/** Metres from the walls within which the middle level is waited for. The camera may stand 10 m from the landing. */
export const MID = 75;
/** Middle level cells added at most to one landing, nearest walls first. */
export const MOST = 4;
const TILE = 8, STRAY = 300, GRID = 128, LIVE = 2, FAILED = 3;

const square = (c, x, z) => Math.hypot(Math.max(Math.abs(c.x - x) - c.half, 0), Math.max(Math.abs(c.z0 - z) - c.half, 0));
const boxGap = (b, x, z) => Math.hypot(Math.max(b[0] - x, 0, x - b[2]), Math.max(b[1] - z, 0, z - b[3]));
const grow = (b, x, z) => { if (x < b[0]) b[0] = x; if (z < b[1]) b[1] = z; if (x > b[2]) b[2] = x; if (z > b[3]) b[3] = z; };
const empty = () => [Infinity, Infinity, -Infinity, -Infinity];
/** Whether the landing added `c` as a middle level. */
export const isLandMid = (c) => !!c.landMid;

const ordinary = (c) => !!c && c.layer.owns && c.layer.kind === 'buildings' && !c.layer.named && !c.layer.empty && !c.part && !c.side && c.role === 'level';

/** key -> { box, tiles } of the buildings of a decoded cell. Stray triangles are left out. */
export function wallsIn(parts, objects) {
  const of = [], out = new Map();
  for (const [k, a, n] of objects ?? []) for (let i = a; i < a + n; i++) of[i] = k;
  let first = 0;
  for (const p of parts ?? []) {
    const n = p.cluster?.count ?? 0;
    if (!n || !p.buf?.byteLength) { first += n; continue; }
    const cf = new Float32Array(p.buf, p.cluster.off, n * 12), cu = new Uint32Array(p.buf, p.cluster.off, n * 12);
    const vf = new Float32Array(p.buf, p.vert.off, p.vert.count * 8), I = new Uint32Array(p.buf, p.index.off, p.index.count);
    for (let k = 0; k < n; k++) {
      const key = of[first + k], t = k * 12;
      if (key === undefined || (cu[t + 7] & 3) === 3) continue;
      let w = out.get(key);
      if (!w) out.set(key, (w = { box: empty(), tiles: new Map() }));
      const ax = cf[t + 10], az = cf[t + 11];
      for (let j = cu[t + 4], end = j + cu[t + 5]; j < end; j += 3) {
        const b = empty();
        for (let v = 0; v < 3; v++) { const a = (cu[t + 6] + I[j + v]) * 8; grow(b, vf[a], vf[a + 2]); }
        const x = (b[0] + b[2]) / 2, z = (b[1] + b[3]) / 2;
        if (!(Math.hypot(x - ax, z - az) < STRAY)) continue;
        const q = Math.floor(x / TILE) * 4096 + Math.floor(z / TILE);
        let tile = w.tiles.get(q);
        if (!tile) w.tiles.set(q, (tile = empty()));
        grow(tile, b[0], b[1]); grow(tile, b[2], b[3]);
        grow(w.box, b[0], b[1]); grow(w.box, b[2], b[3]);
      }
    }
    first += n;
  }
  return new Map([...out].filter(([, w]) => w.tiles.size).map(([k, w]) => [k, { box: w.box, tiles: [...w.tiles.values()] }]));
}

/** Metres to the walls of a building, or Infinity beyond `most`. */
export function buildingGap(w, x, z, most = Infinity) {
  if (boxGap(w.box, x, z) > most) return Infinity;
  let d = Infinity;
  for (const b of w.tiles) { const g = boxGap(b, x, z); if (g < d) d = g; }
  return d > most ? Infinity : d;
}

const seen = new WeakMap();
let learned = 0;
coverDecoded((c, parts) => {
  const k = coverOf()?.cells[c.id];
  if (!ordinary(k) || k.coarse.length) return;
  try { seen.set(c, wallsIn(parts, c.coverTagged?.objects ?? c.tagged?.objects ?? k.e.objects)); } catch { seen.set(c, new Map()); }
  learned++;
});

/** I: the cover index. cells: the loader's cells. */
export function landMids(I, cells) {
  const grid = new Map(), mids = new Set(), roots = new Set();
  for (const o of I.ownerKeys.values()) {
    const ranks = new Map();
    for (const id of o.cells) {
      const c = I.cells[id];
      if (!ordinary(c) || !cells[id]) continue;
      if (!ranks.has(c.rank)) ranks.set(c.rank, []);
      ranks.get(c.rank).push(cells[id]);
    }
    const levels = [...ranks.keys()].sort((a, b) => a - b).map((r) => ranks.get(r));
    if (levels.length < 3) continue;
    const b = { key: o.key, fine: levels[0], mid: levels[1], roots: levels.at(-1) };
    for (const c of b.mid) mids.add(c);
    for (const c of b.roots) roots.add(c);
    const seen = new Set();
    for (const c of b.fine) {
      const reach = c.half + MID + 80;
      for (let i = Math.floor((c.x - reach) / GRID); i <= Math.floor((c.x + reach) / GRID); i++) for (let j = Math.floor((c.z0 - reach) / GRID); j <= Math.floor((c.z0 + reach) / GRID); j++) {
        const k = i * 4096 + j;
        if (seen.has(k)) continue;
        seen.add(k);
        if (!grid.has(k)) grid.set(k, []);
        grid.get(k).push(b);
      }
    }
  }

  function gap(b, x, z) {
    let w = Infinity, known = false;
    for (const c of b.roots) {
      const walls = seen.get(c)?.get(b.key);
      if (!walls) continue;
      known = true;
      w = Math.min(w, buildingGap(walls, x, z, MID));
    }
    if (known) return w;
    if (b.roots.some((c) => c.state !== FAILED && c.state !== LIVE && !seen.has(c))) return Infinity;
    let d = Infinity;
    for (const c of b.fine) {
      const w = c.wallBoxes;
      if (!w?.length) { d = Math.min(d, square(c, x, z)); continue; }
      for (let i = 0; i < w.length; i += 4) d = Math.min(d, boxGap([w[i], w[i + 1], w[i + 2], w[i + 3]], x, z));
    }
    return d;
  }

  const added = new WeakMap();
  let on = null, seenAt = 0, longAt = '';
  const seenNow = () => { let n = learned; for (const c of roots) if (c.state === FAILED) n++; return n; };
  const longOf = (long, x, z) => (long ? new Set(long.landing(x, z).keys()) : new Set());

  /** Adds to `close` the middle levels of generated buildings near (x, z) that nothing waits for. */
  function add(close, x, z, due, skip, had, coarse) {
    const want = new Map();
    for (const b of grid.get(Math.floor(x / GRID) * 4096 + Math.floor(z / GRID)) ?? []) {
      if (b.fine.every((c) => close.has(c) || skip.has(c.id) || c.state === LIVE)) continue;
      if (b.mid.some((c) => c.state === FAILED || !due(c))) continue;
      const d = gap(b, x, z);
      if (d > MID) continue;
      for (const c of b.mid) if (!close.has(c) && !coarse?.has(c) && !skip.has(c.id) && !(want.get(c) <= d)) want.set(c, d);
    }
    const more = [...want.keys()].sort((a, b) => want.get(a) - want.get(b)).slice(0, Math.max(0, MOST - had.length));
    for (const c of more) close.add(c);
    return more;
  }
  const mark = (list) => { for (const c of mids) c.landMid = false; for (const c of list) c.landMid = true; };

  return {
    /** [building, metres from its walls] of the generated buildings near (x, z). */
    around: (x, z) => (grid.get(Math.floor(x / GRID) * 4096 + Math.floor(z / GRID)) ?? []).map((b) => [b, gap(b, x, z)]).filter(([, d]) => d <= MID),
    /** Adds the middle levels to the landing set `close`. `long` is the wait for long buildings, where there is one. */
    of: (close) => added.get(close)?.list ?? [],
    add(close, x, z, due, long, coarse) {
      const skip = longOf(long, x, z), list = add(close, x, z, due, skip, [], coarse);
      added.set(close, { list, due, x, z, long, coarse, seenAt: seenNow(), longAt: [...skip].join() });
      mark(on ? [...on.list, ...list] : list);
      return list;
    },
    /** The landing that waits for `close` began. */
    begin(close, st) {
      on = added.get(close) ?? null;
      if (!on) return;
      on.close = close;
      mark(on.list);
      for (const c of on.list) if (!st.ids.includes(c.id)) st.ids.push(c.id);
      seenAt = on.seenAt; longAt = on.longAt;
      st.mids = on.list.length;
    },
    /** Takes in walls learned since. Cells that long buildings took in are left to them. Returns whether it changed. */
    follow(close, set, st) {
      if (!on || on.close !== close) return false;
      const skip = longOf(on.long, on.x, on.z), key = [...skip].join();
      const now = seenNow();
      if (seenAt === now && longAt === key) return false;
      seenAt = now; longAt = key;
      // A middle level already waited for stays, also where a long building takes it in later.
      const own = on.list.filter((c) => !skip.has(c.id));
      const more = add(close, on.x, on.z, on.due, skip, own, on.coarse);
      for (const c of more) { set.push(c); st.ids.push(c.id); }
      on.list = on.list.concat(more);
      mark(on.list);
      st.close = close.size; st.mids = on.list.length;
      return more.length > 0;
    },
  };
}
