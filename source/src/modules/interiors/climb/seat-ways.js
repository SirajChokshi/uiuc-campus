import { CELL, CLEAR, DIRS, FLOOD, HEAD, MARGIN, STEP, done, fi, fj, fx, fz, gi, gj, gx, gz, key, under } from './seat-colliders.js';
import { flightOf, tooNarrow, walking } from './seat-walk.js';
import { gapAt } from './seat-gaps.ts';
import { walksOf } from './walkstair-spec.ts';

export const LOST = 2;
export const JOIN = 8;
const WAY = 0.5;
const NONE = { owned: new Map(), owner: () => undefined };
const EMPTY = [];
const nk = (i, j, k) => key(i, j) * 64 + k;
const yk = (i, j, y) => key(i, j) * 1000 + Math.round(y * 20);

export class Floor {
  constructor(S, K, box, near, keep = null, base = null) { this.S = S; this.K = K; this.box = box; this.near = near; this.keep = keep; this.cols = new Map(); this.base = base; this.edges = base ? base.edges : new Map(); }
  at(i, j) {
    const k = key(i, j);
    let s = this.cols.get(k);
    if (s) return s;
    if (this.base) {
      const x = fx(i), z = fz(j), held = this.K.owned.get(key(gi(x), gj(z))), all = this.base.at(i, j);
      s = all;
      for (const y of all) if (held?.some((o) => y >= o.base - 0.3 && y <= o.y + 0.1 && !this.keep?.opened(x, y, z)) || this.keep?.holds(x, y, z)) {
        s = all.filter((h) => !held?.some((o) => h >= o.base - 0.3 && h <= o.y + 0.1 && !this.keep?.opened(x, h, z)) && !this.keep?.holds(x, h, z));
        break;
      }
      this.cols.set(k, s);
      return s;
    }
    s = [];
    this.cols.set(k, s);
    const x = fx(i), z = fz(j), b = this.box;
    if (x < b[0] || z < b[1] || x > b[2] || z > b[3] || !this.near.has(key(Math.floor(x), Math.floor(z)))) { this.cols.set(k, EMPTY); return EMPTY; }
    const c = this.S.C.column(x, z), held = this.K.owned.get(key(gi(x), gj(z)));
    for (let n = 0; n < c.length; n++) {
      const [y, f] = c[n];
      if (!f || y < b[4] || y > b[5] || (s.length && y - s.at(-1) < 0.03)) continue;
      if (held?.some((o) => y >= o.base - 0.3 && y <= o.y + 0.1 && !this.keep?.opened(x, y, z)) || this.keep?.holds(x, y, z)) continue;
      let free = true;
      for (let m = n + 1; m < c.length && c[m][0] < y + HEAD; m++) {
        if (c[m][0] - y < 0.03) continue;
        if (c[m][0] - y > STEP || c[m][1]) { free = false; break; }
      }
      if (!free) continue;
      if (this.K.owned && this.S.C.blocked(x, y, z, 0.3)) {
        const g = gapAt(this.S, this.K.owner, x, z, y);
        if (g && tooNarrow(g.width)) continue;
      }
      if (this.S.C.blocked(x, y, z, CLEAR)) {
        let lift = 0;
        for (const [u, v] of DIRS) for (const [h, g] of this.S.C.column(x + u * 0.25, z + v * 0.25))
          if (g && h > y && h - y <= STEP && !this.K.owner(gi(x + u * 0.25), gj(z + v * 0.25), h)) lift = Math.max(lift, h - y);
        if (!lift || this.S.C.blocked(x, y, z, CLEAR, lift)) continue;
      }
      s.push(y);
    }
    return s;
  }
  next(i, j, y) {
    const k = yk(i, j, y), out = [];
    let e = this.edges.get(k);
    if (!e) { e = this.steps(i, j, y); this.edges.set(k, e); }
    for (let d = 0; d < 8; d++) {
      if (e[d] < 0) continue;
      const a = i + DIRS[d][0], b = j + DIRS[d][1];
      if (!this.base) { out.push([a, b, e[d]]); continue; }
      const was = this.base.at(a, b), now = this.at(a, b), m = was === now ? e[d] : now.indexOf(was[e[d]]);
      if (m >= 0) out.push([a, b, m]);
    }
    return out;
  }
  steps(i, j, y) {
    const out = new Int8Array(8).fill(-1);
    for (let d = 0; d < 8; d++) {
      const u = DIRS[d][0], v = DIRS[d][1], s = this.at(i + u, j + v);
      if (!s.length) continue;
      let best = -1;
      for (let m = 0; m < s.length; m++) if (s[m] - y <= STEP + 0.01 && y - s[m] <= STEP + 0.01 && (best < 0 || Math.abs(s[m] - y) < Math.abs(s[best] - y))) best = m;
      if (best < 0) continue;
      if (this.S.walled(fx(i), fz(j), fx(i + u), fz(j + v), Math.max(y, s[best]))) continue;
      out[d] = best;
    }
    return out;
  }
  snap(x, y, z, reach) { return done(this.snapping(x, y, z, reach)); }
  snapping(x, y, z, reach) { return snap(this, x, y, z, reach); }
}

function* snap(F, x, y, z, reach) {
  const i0 = fi(x), j0 = fj(z), R = Math.ceil(reach / FLOOD);
  let best = null, bd = Infinity;
  for (let r = 0; r <= R && (r - 1) * FLOOD < bd; r++) for (let a = -r; a <= r; a++) {
    yield;
    for (let b = -r; b <= r; b += Math.abs(a) === r ? 1 : 2 * r) {
      const i = i0 + a, j = j0 + b, d = Math.hypot(fx(i) - x, fz(j) - z);
      if (d > reach || d >= bd) continue;
      const s = F.at(i, j);
      for (let k = 0; k < s.length; k++) {
        const dy = Math.abs(s[k] - y);
        if (dy > 0.8 || d + dy >= bd || F.S.walled(x, z, fx(i), fz(j), s[k] + 0.5)) continue;
        bd = d + dy; best = [i, j, k];
      }
    }
  }
  return best;
}

export function* reach(F, spec, links, seats) {
  const [ox, oy, oz] = spec.origin, seeds = [];
  const add = (p) => { if (p) seeds.push([p.at[0] - ox, p.y - oy, p.at[1] - oz]); };
  add(spec.spawn);
  for (const e of spec.exits) add(e.inside);
  for (const s of spec.stairs) { add(s.at); add(s.to); }
  for (const s of spec.steps ?? []) { add(s.at); add(s.to); }
  for (const h of spec.hops) { add(h.at); add(h.to); }
  for (const l of links) for (const e of [l.from, l.to]) if (e?.at) seeds.push(e.at);
  for (const l of spec.levels) for (const r of l.rooms) add(r.spot);
  const seen = new Set(), todo = [], out = [];
  for (const [x, y, z] of seeds) {
    const b = F.box;
    if (x < b[0] - 2 || z < b[1] - 2 || x > b[2] + 2 || z > b[3] + 2 || y < b[4] - 1 || y > b[5] + 1) continue;
    yield;
    const s = F.snap(x, y, z, 1.5);
    if (!s) continue;
    const k = key(s[0], s[1]) * 64 + s[2];
    if (!seen.has(k)) { seen.add(k); todo.push(s); }
  }
  const flood = function* () {
    const got = [];
    for (let n = 0; n < todo.length; n++) {
      if (n % 4 === 0) yield;
      const [i, j, k] = todo[n], y = F.at(i, j)[k];
      got.push({ i, j, x: fx(i), z: fz(j), y });
      for (const o of F.next(i, j, y)) {
        const m = key(o[0], o[1]) * 64 + o[2];
        if (!seen.has(m)) { seen.add(m); todo.push(o); }
      }
    }
    todo.length = 0;
    return got;
  };
  for (const a of yield* flood()) out.push(a);
  for (const s of seats) {
    const x = s.x - Math.sin(s.yaw) * 0.5, z = s.z - Math.cos(s.yaw) * 0.5;
    yield;
    const q = F.snap(x, s.floor, z, 1.2);
    if (!q) continue;
    const k = key(q[0], q[1]) * 64 + q[2];
    if (seen.has(k) || Math.abs(F.at(q[0], q[1])[q[2]] - s.floor) > 0.4) continue;
    seen.add(k); todo.push(q);
    const got = yield* flood();
    if (got.length * FLOOD * FLOOD >= 3) for (const a of got) out.push(a);
  }
  return out;
}

export function stairsOf(spec) {
  const [ox, oy, oz] = spec.origin, at = (p) => [p.at[0] - ox, p.y - oy, p.at[1] - oz], out = [];
  for (const s of [...spec.stairs, ...(spec.steps ?? [])]) out.push({ a: at(s.at), b: at(s.to), crossing: null });
  for (const w of walksOf(spec)) out.push({ a: at(w.hop.at), b: [w.at[0] - ox, w.y - oy, w.at[1] - oz], crossing: { at: [w.at[0] - ox, w.y - oy, w.at[1] - oz], dir: w.n, width: w.width, height: Math.min(w.height, 1.8) } });
  return out;
}

export function spotsOf(spec, links = []) {
  const [ox, oy, oz] = spec.origin, out = [];
  const add = (p, what) => { if (p) out.push({ at: [p.at[0] - ox, p.y - oy, p.at[1] - oz], what }); };
  add(spec.spawn, 'spawn');
  for (const e of spec.exits) add(e.inside, 'exit');
  for (const s of stairsOf(spec)) { add({ at: [s.a[0] + ox, s.a[2] + oz], y: s.a[1] + oy }, 'stair'); add({ at: [s.b[0] + ox, s.b[2] + oz], y: s.b[1] + oy }, 'stair'); }
  for (const h of spec.hops) { add(h.at, 'link'); if (!h.leave || h.exact) add(h.to, 'link'); }
  for (const l of links) if (l.class !== 'ignored') for (const e of [l.from, l.to]) if (e?.at && !e.room?.startsWith('generated')) out.push({ at: e.at, what: l.class === 'walk' ? 'stair' : 'link' });
  for (const l of spec.levels) for (const r of l.rooms) add(r.spot, 'room');
  return out;
}

export const areaOf = (pieces, margin = MARGIN) => done(area(pieces, margin));
function* area(pieces, margin) {
  const box = [Infinity, Infinity, -Infinity, -Infinity, Infinity, -Infinity], near = new Set(), core = new Set();
  for (const p of pieces) for (const c of p.cells.values()) {
    const x = gx(c.i), z = gz(c.j), i = Math.floor(x), j = Math.floor(z);
    box[4] = Math.min(box[4], p.floor - 1.5); box[5] = Math.max(box[5], c.y + 1.5);
    if (core.has(key(i, j))) continue;
    core.add(key(i, j));
    if (core.size % 8 === 0) yield;
    box[0] = Math.min(box[0], i - margin); box[1] = Math.min(box[1], j - margin);
    box[2] = Math.max(box[2], i + margin + 1); box[3] = Math.max(box[3], j + margin + 1);
    for (let a = -margin; a <= margin; a++) for (let b = -margin; b <= margin; b++) near.add(key(i + a, j + b));
  }
  return { box, near };
}

function* carve(keep, path, what) {
  for (let n = 0; n < path.length; n += 8) { keep.carve(path.slice(n, n + 8), what); yield; }
}

export function* openSpots(S, K, keep, spots) {
  for (const s of spots) {
    const [x, y, z] = s.at;
    if (!keep.holds(x, y, z)) continue;
    yield;
    const o = K.owner(gi(x), gj(z), y), q = o && K.pieces[o.id];
    if (q?.kind === 'capped' && y < o.y - 0.2) continue;
    keep.carve([[x, y, z]], s.what);
    let to = null;
    for (let r = 0.3; r <= 4 && !to; r += 0.1) for (let k = 0; k < 16 && !to; k++) {
      if (k === 0) yield;
      const a = (k * Math.PI) / 8, u = x + Math.cos(a) * r, v = z + Math.sin(a) * r, h = under(S, u, v, y + 0.4, 1.2);
      if (h === null || keep.holds(u, h, v) || K.owner(gi(u), gj(v), h) || S.C.blocked(u, h, v, 0.27)) continue;
      if (S.walled(x, z, u, v, Math.max(y, h))) continue;
      to = [u, h, v];
    }
    if (!to) continue;
    const n = Math.ceil(Math.hypot(to[0] - x, to[2] - z) / 0.15), path = [];
    for (let k = 0; k <= n; k++) {
      const u = x + ((to[0] - x) * k) / n, v = z + ((to[2] - z) * k) / n;
      path.push([u, under(S, u, v, Math.max(y, to[1]) + 0.3, 1.5) ?? y, v]);
    }
    keep.carve(path, s.what);
  }
}

export function* openStairs(C, keep, stairs, memo = new Map()) {
  const cost = (x, y, z) => (keep.holds(x, y, z) ? 8 : 0), closed = (x, y, z) => keep.holds(x, y, z);
  const near = (p, q) => Math.hypot(p[0] - q[0], p[2] - q[2]) < 2.5 && Math.abs(p[1] - q[1]) < 1;
  const twin = (p, q) => (near(p.a, q.a) && near(p.b, q.b)) || (near(p.a, q.b) && near(p.b, q.a));
  const got = [];
  for (const s of stairs) {
    if (!keep.around(s.a, s.b)) continue;
    const id = `${s.a} ${s.b}`;
    if (!memo.has(id)) memo.set(id, yield* walking(C, s.a, s.b, [], s.crossing, false, null, () => 0));
    const r = memo.get(id);
    if (r.ok) got.push({ s, r, id });
  }
  got.sort((p, q) => p.r.length - q.r.length);
  const claimed = [];
  for (const g of got) {
    const others = claimed.filter((q) => !twin(g.s, q.s)).flatMap((q) => q.flight);
    let r = g.r;
    if (others.length && r.cells.some((p) => others.some((o) => Math.abs(p[1] - o[1]) < 0.6 && Math.hypot(p[0] - o[0], p[2] - o[2]) < 1.2))) {
      const id = `${g.id} alone`;
      if (!memo.has(id)) memo.set(id, yield* walking(C, g.s.a, g.s.b, others, g.s.crossing, false, null, () => 0));
      r = memo.get(id);
      if (!r.ok) continue;
    }
    claimed.push({ s: g.s, flight: flightOf(r.cells) });
    const start = r.cells.at(-1);
    if (start && closed(...start)) keep.carve([start], 'stair');
    if (!r.cells.some((p) => closed(...p)) && !r.path.some((p) => closed(...p))) continue;
    const way = yield* walking(C, g.s.a, g.s.b, others, g.s.crossing, false, null, cost);
    const on = way.ok ? way : r;
    if (on.cells.some((p) => closed(...p)) || on.path.some((p) => closed(...p))) yield* carve(keep, on.cells, 'stair');
    C.use(0);
    yield;
  }
  C.use(0);
}

export function* joined(F, spots) {
  const group = new Map(), list = [], of = [];
  for (const s of spots) {
    const [x, y, z] = s.at, b = F.box;
    yield;
    if (x < b[0] - 2 || z < b[1] - 2 || x > b[2] + 2 || z > b[3] + 2 || y < b[4] - 1 || y > b[5] + 1) { of.push(-1); continue; }
    const q = yield* F.snapping(x, y, z, 1.5);
    if (!q) { of.push(-1); continue; }
    const k0 = nk(...q);
    if (group.has(k0)) { of.push(group.get(k0)); continue; }
    const g = list.length, cell = ([i, j, k]) => ({ i, j, k, x: fx(i), z: fz(j), y: F.at(i, j)[k] }), cells = [cell(q)];
    group.set(k0, g);
    for (let n = 0; n < cells.length; n++) {
      if (n % 3 === 0) yield;
      const { i, j, y: y0 } = cells[n];
      for (const o of F.next(i, j, y0)) {
        const m = nk(o[0], o[1], o[2]);
        if (!group.has(m)) { group.set(m, g); cells.push(cell(o)); }
      }
    }
    list.push(cells);
    of.push(g);
  }
  return { group, list, of };
}

export function* cutOff(S, K, keep, spots, before, box, near, kept = Infinity) {
  const F = new Floor(S, K, box, near, keep, before.F), now = yield* joined(F, spots);
  const left = new Map();
  for (let g = 0; g < now.list.length; g++) for (let m = 0; m < now.list[g].length; m++) {
    const a = now.list[g][m];
    left.set(yk(a.i, a.j, a.y), g);
    if (m % 300 === 0) yield;
  }
  const at = (a) => { const k = yk(a.i, a.j, a.y); return left.get(k) ?? left.get(k - 1) ?? left.get(k + 1) ?? -1; };
  const own = (a) => { const o = K.owner(gi(a.x), gj(a.z), a.y); return o && o.id < kept && !keep.opened(a.x, a.y, a.z); };
  const cuts = [], lost = new Map();
  const main = before.list.map(() => -1), size = before.list.map(() => new Map());
  before.of.forEach((g, n) => {
    if (g < 0) return;
    const h = now.of[n];
    if (h < 0) { cuts.push({ spot: n, g }); return; }
    size[g].set(h, (size[g].get(h) ?? 0) + now.list[h].length);
  });
  size.forEach((m, g) => { let b = -1; for (const [h, n] of m) if (n > b) { b = n; main[g] = h; } });
  if (spots[0]?.what === 'spawn' && before.of[0] >= 0 && now.of[0] >= 0) main[before.of[0]] = now.of[0];
  const apart = new Set();
  before.of.forEach((g, n) => {
    if (g < 0 || now.of[n] < 0 || now.of[n] === main[g]) return;
    if (!apart.has(now.of[n])) { apart.add(now.of[n]); cuts.push({ spot: n, g, apart: now.of[n] }); }
  });
  let n = 0;
  for (const l of before.list) for (const a of l) {
    if (++n % 200 === 0) yield;
    if (own(a) || keep.holds(a.x, a.y, a.z) || at(a) >= 0) continue;
    lost.set(yk(a.i, a.j, a.y), a);
  }
  const patches = [], seen = new Set();
  for (const [k, a] of lost) {
    if (seen.has(k)) continue;
    const g = [a];
    seen.add(k);
    for (let m = 0; m < g.length; m++) for (const [u, v] of DIRS) for (let d = -9; d <= 9; d++) {
      if (d === 0 && m % 50 === 0) yield;
      const o = yk(g[m].i + u, g[m].j + v, g[m].y) + d, b = lost.get(o);
      if (b && !seen.has(o) && Math.abs(b.y - g[m].y) <= STEP + 0.01) { seen.add(o); g.push(b); }
    }
    const area = g.length * FLOOD * FLOOD;
    if (area >= LOST) patches.push({ cells: g, area });
    yield;
  }
  return { cuts, patches, now, at, main };
}

export function* unclosed(S, spots, box, near) {
  const F = new Floor(S, NONE, box, near), r = yield* joined(F, spots);
  return { ...r, F };
}

function* cheapest(F, keep, from, goal) {
  const seen = new Map(), back = new Map(), heap = [[0, from]];
  const push = (c, q) => {
    let i = heap.push([c, q]) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (heap[p][0] <= c) break; heap[i] = heap[p]; i = p; }
    heap[i] = [c, q];
  };
  const pop = () => {
    const top = heap[0], v = heap.pop();
    if (heap.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++;
        if (heap[c][0] >= v[0]) break;
        heap[i] = heap[c]; i = c;
      }
      heap[i] = v;
    }
    return top;
  };
  seen.set(nk(...from), 0);
  let n = 0;
  while (heap.length) {
    const [c, q] = pop(), id = nk(...q);
    if (c > seen.get(id)) continue;
    if (++n % 4 === 0) yield;
    const y = F.at(q[0], q[1])[q[2]];
    if (goal(q[0], q[1], y)) {
      const path = [];
      for (let o = q; o; o = back.get(nk(...o))) path.push([fx(o[0]), F.at(o[0], o[1])[o[2]], fz(o[1])]);
      return path;
    }
    for (const o of F.next(q[0], q[1], y)) {
      const m = nk(...o), d = c + 1 + (keep.holds(fx(o[0]), F.at(o[0], o[1])[o[2]], fz(o[1])) ? 20 : 0);
      if (d >= (seen.get(m) ?? Infinity)) continue;
      seen.set(m, d); back.set(m, q);
      push(d, o);
    }
  }
  return null;
}

function* ringed(S, K, keep, group) {
  const { box, near } = yield* area(group, 2), F = new Floor(S, K, box, near, keep), ring = new Map();
  let n = 0;
  for (const p of group) {
    if (p.flush || keep.ways.some((w) => w.id === p.id)) return false;
    for (let e = 0; e < p.edge.length; e++) {
      if (n++ % 3 === 0) yield;
      const [i, j, y, a, b] = p.edge[e], h = under(S, gx(a), gz(b), y + 0.3, 2);
      if (h !== null && Math.abs(h - y) <= STEP + 0.01 && !K.owner(a, b, h)) return false;
      for (const d of [0.3, 0.45, 0.6]) {
        const u = fi(gx(i) + (a - i) * d), v = fj(gz(j) + (b - j) * d), l = F.at(u, v);
        for (let k = 0; k < l.length; k++) if (Math.abs(l[k] - p.floor) < 0.6) ring.set(nk(u, v, k), [u, v, k]);
      }
    }
  }
  if (!ring.size) return false;
  const todo = [...ring.values()].slice(0, 1), seen = new Set(todo.map((q) => nk(...q)));
  let left = ring.size - 1;
  for (let m = 0; m < todo.length && left > 0; m++) {
    if (m % 4 === 0) yield;
    const [i, j, k] = todo[m];
    for (const o of F.next(i, j, F.at(i, j)[k])) {
      const w = nk(o[0], o[1], o[2]);
      if (seen.has(w)) continue;
      seen.add(w); todo.push(o);
      if (ring.has(w)) left--;
    }
  }
  return left === 0;
}

function groups(pieces) {
  const up = pieces.map((_, i) => i), root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, at = new Map();
  pieces.forEach((p, i) => {
    for (let x = Math.floor(p.box[0] - 1); x <= Math.floor(p.box[3] + 1); x++) for (let z = Math.floor(p.box[2] - 1); z <= Math.floor(p.box[5] + 1); z++) {
      const k = key(x, z), l = at.get(k) ?? [];
      for (const o of l) if (Math.abs(pieces[o].floor - p.floor) < 1.5) up[root(o)] = root(i);
      l.push(i);
      at.set(k, l);
    }
  });
  const out = new Map();
  pieces.forEach((p, i) => { const r = root(i); if (out.has(r)) out.get(r).push(p); else out.set(r, [p]); });
  return [...out.values()];
}

export function* openFloors(S, K, keep, spots) {
  const pieces = K.pieces.filter((p) => !p.gone);
  if (!pieces.length) return;
  yield;
  const apart = [];
  for (const g of groups(pieces)) if (!(yield* ringed(S, K, keep, g))) apart.push(g);
  const zones = [];
  for (const g of apart) {
    const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    for (const p of g) for (let k = 0; k < 3; k++) { b[k] = Math.min(b[k], p.box[k]); b[k + 3] = Math.max(b[k + 3], p.box[k + 3]); }
    const z = zones.find((o) => b[0] - JOIN < o.b[3] && b[3] + JOIN > o.b[0] && b[2] - JOIN < o.b[5] && b[5] + JOIN > o.b[2] && Math.max(b[3], o.b[3]) - Math.min(b[0], o.b[0]) < 20 && Math.max(b[5], o.b[5]) - Math.min(b[2], o.b[2]) < 20 && b[1] - 2 < o.b[4] && b[4] + 2 > o.b[1]);
    if (!z) { zones.push({ b, l: [...g] }); continue; }
    for (let k = 0; k < 3; k++) { z.b[k] = Math.min(z.b[k], b[k]); z.b[k + 3] = Math.max(z.b[k + 3], b[k + 3]); }
    for (const p of g) z.l.push(p);
  }
  for (const z of zones) yield* openZone(S, K, keep, spots, z.l);
}

function* openZone(S, K, keep, spots, pieces) {
  const { box, near } = yield* area(pieces, JOIN);
  const before = yield* unclosed(S, spots, box, near);
  for (let round = 0; round < 3; round++) {
    const { cuts, patches, at, main } = yield* cutOff(S, K, keep, spots, before, box, near);
    if (!cuts.length && !patches.length) return;
    let opened = 0;
    for (const c of cuts) {
      const from = yield* before.F.snapping(...spots[c.spot].at, 1.5);
      if (!from) continue;
      const path = yield* cheapest(before.F, keep, from, (i, j, y) => main[c.g] >= 0 && at({ i, j, y }) === main[c.g]);
      if (path) { yield* carve(keep, path, spots[c.spot].what); opened++; }
      else if (c.apart === undefined) { keep.carve([[fx(from[0]), before.F.at(from[0], from[1])[from[2]], fz(from[1])]], spots[c.spot].what); opened++; }
    }
    for (const p of patches) {
      const a = p.cells[0], g = before.group.get(nk(a.i, a.j, a.k));
      const path = yield* cheapest(before.F, keep, [a.i, a.j, a.k], (i, j, y) => at({ i, j, y }) >= 0 && (main[g] < 0 || at({ i, j, y }) === main[g]));
      if (path) { yield* carve(keep, path, 'floor'); opened++; }
    }
    if (!opened) return;
  }
}

export const WAY_CELLS = Math.ceil(WAY / CELL);
