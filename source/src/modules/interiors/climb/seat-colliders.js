
import { inPoly } from '../geom.ts';
import { roomIn } from '../hero-spec.ts';
import { isWalkable } from '../int-interiors/hall-audience.ts';
import { flatRoom, showcase } from './seat-rooms.js';
import { Collision } from './seat-walk.js';

export const STEP = 0.42;
export const RADIUS = 0.27, HEIGHT = 1.76;
export const CLIMB = STEP + 0.03;
export const HEAD = HEIGHT - 0.06, CLEAR = RADIUS - 0.03;
export const CELL = 0.1, FLOOD = 0.15;
export const GAP = 0.5;
export const MARGIN = 4;
const SEAT = 0.47;
export const LOWEST = 0.25, HIGHEST = 2.5;
 
const ROW_JOIN = 0.05;
const push = (m, k, v) => { const l = m.get(k); if (l) l.push(v); else m.set(k, [v]); };
class Heights {
  m = new Map();
  get size() { return this.m.size; }
  add(k, y, tol = 0.03) {
    const l = this.m.get(k);
    if (l === undefined) this.m.set(k, y);
    else if (typeof l === 'number') { if (Math.abs(l - y) >= tol) this.m.set(k, [l, y]); }
    else if (!l.some((h) => Math.abs(h - y) < tol)) l.push(y);
  }
  has(k, y, tol) {
    const l = this.m.get(k);
    if (l === undefined) return false;
    return typeof l === 'number' ? Math.abs(l - y) < tol : l.some((h) => Math.abs(h - y) < tol);
  }
}

export const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
export const key = (i, j) => (i + 20000) * 40000 + (j + 20000);
const median = (a) => { const s = [...a].sort((p, q) => p - q); return s[s.length >> 1]; };

const SEATED = /^(sit|seat|typing|study|laptop)/i;
const SEATING = /(chair|seat|bench|sofa|couch|stool|ottoman|pew|loung|booth|recliner|armchair|pouf)/i;
const TIER = /\b(steps?|stairs?|stair|tiers?|terraces?|amphitheat(er|re)|bleachers?|risers?|ledge|lawn|floor)\b/i;
const WALKABLE = /(^|_)(rugs?|mats?|ramps?|stairs?|steps?|platforms?|stage|risers?|floor|deck|bridge|carpet|tiles?|doors?|rails?|tiers?|bleachers?)(_|$)/i;
const HALL = /auditor|theat|lecture|hall|arena|balcony|cinema|concert|recital|chapel|bowl|gym|seating|bleacher|grandstand|orchestra|court|amphi|nave|sanctuary|class/i;

const STAGE = /^(stage|platform|podium)$/i;
const ROWS = /auditor|theat|lecture|recital|concert|balcony|cinema|chapel|sanctuary|nave|grandstand|orchestra|seating/i;

export function declaredSeats(spec) {
  const [ox, oy, oz] = spec.origin, out = [], seen = new Map();
  const add = (p, floor, cushion, from, label = '', walkable = false) => {
    const x = p.at[0] - ox, z = p.at[1] - oz, k = key(Math.floor(x * 4), Math.floor(z * 4));
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++)
      for (const q of seen.get(key(Math.floor(x * 4) + a, Math.floor(z * 4) + b)) ?? [])
        if (Math.hypot(q.x - x, q.z - z) < 0.25 && Math.abs(q.floor - floor) < 0.6) { if (walkable) q.walkable = true; return; }
    const s = { x, z, floor, cushion, yaw: p.yaw ?? 0, level: p.level, from, label, walkable };
    out.push(s);
    if (seen.has(k)) seen.get(k).push(s); else seen.set(k, [s]);
  };
  for (const p of spec.seats ?? []) add(p, p.floor - oy, p.y - oy, 'seat', p.label, isWalkable(p));
  for (const g of spec.audience ?? []) for (const p of g.seats) add(p, p.y - oy, p.y - oy + SEAT, 'audience', '', !!g.walkable);
  for (const p of spec.people ?? []) if (SEATED.test(p.anim ?? '')) add(p, p.y - oy, p.y - oy + SEAT, 'people');
  for (const f of spec.furniture ?? []) {
    if (!SEATING.test(f.asset) || WALKABLE.test(f.asset)) continue;
    add(f, f.y - oy, f.y - oy + SEAT, 'furniture', f.asset, isWalkable(f));
  }
  return out;
}

const DESKS = /walkway|corridor|hallway|aisle|passage|gallery|mezzanine|reading|librar|study|carrel|stacks|classroom|computer|office|lab\b|lounge|lobby|commons|seminar|maker|desk|tutor|atrium|foyer|concourse|dorm|bedroom|living|apartment|kitchen|dining|cafe|shop|store|retail/i;
const NO_DESKS = /stage|platform|podium|stair|steps|ramp|amphi|tier|terrace|bleacher|grandstand|auditor|theat|recital|concert|cinema|chapel|sanctuary|nave|gym|arena|court|pool|rink|ice_|elevator|lift|seating|balcony|bowl|pit|track/i;
const NO_TABLES = /stage|platform|podium|stair|steps|ramp|amphi|tier|terrace|bleacher|grandstand|elevator/i;
const NO_BLOCKS = /stage|platform|podium|stair|steps|ramp|amphi|tier|terrace|bleacher|grandstand|elevator|deck|court|pool/i;
const NO_DESK_USE = /auditor|theat|recital|concert|cinema|chapel|sanctuary|nave|gym|arena|court|pool|rink|ice_|lift|seating|balcony|bowl|pit|track/i;
const NO_BLOCK_USE = /deck|court|pool/i;
const deskRoom = (r) => DESKS.test(`${r.room.name} ${r.room.kind}`) && !NO_DESKS.test(`${r.room.name} ${r.room.kind}`);
const flatDesks = (r) => DESKS.test(`${r.room.name} ${r.room.kind}`) && !NO_DESK_USE.test(`${r.room.name} ${r.room.kind}`) && flatRoom(r.room.name, r.room.kind);
const flatTables = (r) => flatRoom(r.room.name, r.room.kind);
const flatBlocks = (r) => !NO_BLOCK_USE.test(`${r.room.name} ${r.room.kind}`) && flatRoom(r.room.name, r.room.kind);

export const hasSeats = (spec) => declaredSeats(spec).length > 0 || (spec.furniture ?? []).some((f) => f.solid && !WALKABLE.test(f.asset)) || spec.levels.some((l) => l.rooms.some((r) => deskRoom(r) || (!showcase(spec) && flatDesks(r))));

class Walls {
  constructor() { this.list = []; this.cells = new Map(); this.mark = new Int32Array(64); this.stamp = 0; }
  add(T, o, ny, box) {
    const y0 = Math.min(T[o + 1], T[o + 4], T[o + 7]), y1 = Math.max(T[o + 1], T[o + 4], T[o + 7]);
    if (ny >= 0.5 || y1 - y0 < 0.05) return;
    let a = 0, b = 3, l = 0;
    for (let u = 0; u < 9; u += 3) { const v = (u + 3) % 9, d = Math.hypot(T[o + u] - T[o + v], T[o + u + 2] - T[o + v + 2]); if (d > l) { l = d; a = u; b = v; } }
    if (l < 0.02) return;
    const ax = T[o + a], az = T[o + a + 2], bx = T[o + b], bz = T[o + b + 2], ux = (bx - ax) / l, uz = (bz - az) / l;
    const q = [0, 3, 6].map((k) => [(T[o + k] - ax) * ux + (T[o + k + 2] - az) * uz, T[o + k + 1]]);
    const id = this.list.push({ ax, az, ux, uz, l, q, lo: y0, hi: y1 }) - 1;
    for (let i = Math.floor(Math.min(ax, bx)); i <= Math.floor(Math.max(ax, bx)); i++) for (let j = Math.floor(Math.min(az, bz)); j <= Math.floor(Math.max(az, bz)); j++) {
      const k = key(i, j);
      if (box && !box(i, j)) continue;
      push(this.cells, k, id);
    }
  }
  *all(C) {
    for (let t = 0; t < C.N.length; t++) { this.add(C.T, t * 9, C.N[t], null); if (t % 200 === 199) yield; }
  }
  span(w, s) {
    let lo = Infinity, hi = -Infinity;
    for (let k = 0; k < 3; k++) {
      const u = w.q[k], v = w.q[(k + 1) % 3], a = u[0], ya = u[1], b = v[0], yb = v[1];
      if (Math.abs(a - b) < 1e-6) { if (Math.abs(a - s) < 0.02) { lo = Math.min(lo, ya, yb); hi = Math.max(hi, ya, yb); } continue; }
      const t = (s - a) / (b - a);
      if (t < -1e-6 || t > 1 + 1e-6) continue;
      const y = ya + (yb - ya) * t;
      if (y < lo) lo = y; if (y > hi) hi = y;
    }
    return [lo, hi];
  }
  near(x0, z0, x1, z1, fn) {
    if (this.mark.length < this.list.length) this.mark = new Int32Array(this.list.length * 2);
    const st = ++this.stamp;
    for (let i = Math.floor(x0); i <= Math.floor(x1); i++) for (let j = Math.floor(z0); j <= Math.floor(z1); j++)
      { const l = this.cells.get(key(i, j)); if (!l) continue; for (let n = 0; n < l.length; n++) { const id = l[n]; if (this.mark[id] === st) continue; this.mark[id] = st; if (fn(this.list[id], id)) return true; } }
    return false;
  }
  across(ax, az, bx, bz, y0, y1, first) {
    const dx = bx - ax, dz = bz - az, out = [];
    const hit = this.near(Math.min(ax, bx), Math.min(az, bz), Math.max(ax, bx), Math.max(az, bz), (w) => {
      if (w.hi < y0 || w.lo > y1) return false;
      const ex = w.ux * w.l, ez = w.uz * w.l, d = dx * ez - dz * ex;
      if (Math.abs(d) < 1e-9) return false;
      const t = ((w.ax - ax) * ez - (w.az - az) * ex) / d, s = ((w.ax - ax) * dz - (w.az - az) * dx) / d;
      if (t < -1e-6 || t > 1 + 1e-6 || s < -1e-6 || s > 1 + 1e-6) return false;
      const sp = this.span(w, Math.min(1, Math.max(0, s)) * w.l), lo = sp[0], hi = sp[1];
      if (hi < y0 || lo > y1) return false;
      if (!first) { out.push({ t, lo, hi }); return false; }
      return first(lo, hi);
    });
    return first ? hit : out;
  }
}

export class Space {
  constructor(C, W = C.W) {
    this.C = C; this.W = W ?? new Walls(); this.cols = new Map(); this.failed = new Heights(); this.failedWide = new Heights(); this.wide = new Heights(); this.wideRows = new Heights(); this.noBlock = new Heights(); this.broad = new Heights(); this.walked = new Map();
    if (!W) done(this.W.all(C));
    C.use(0);
  }
  column(x, z) { return this.col(x, z); }
  release() { this.cols = new Map(); this.C.view = null; }
  clear() { for (const h of [this.failed, this.failedWide, this.wide, this.wideRows, this.noBlock, this.broad]) h.m = new Map(); this.cols = new Map(); }
  col(x, z) {
    const k = Math.round(x * 1000) * 1e6 + Math.round(z * 1000);
    let c = this.cols.get(k);
    if (!c) {
      if (this.cols.size > 30000) this.cols = new Map();
      c = this.C.column(x, z);
      this.cols.set(k, c);
    }
    return c;
  }
  *forget([x0, z0, x1, z1]) {
    let n = 0;
    for (const k of this.cols.keys()) {
      const x = Math.round(k / 1e6) / 1000, z = (k - Math.round(k / 1e6) * 1e6) / 1000;
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) this.cols.delete(k);
      if (++n % 500 === 0) yield;
    }
    for (const { m } of [this.failed, this.failedWide, this.wide, this.wideRows, this.broad, this.noBlock]) for (const k of m.keys()) {
      const x = gx(Math.floor(k / 40000) - 20000), z = gz((k % 40000) - 20000);
      if (x >= x0 && x <= x1 && z >= z0 && z <= z1) m.delete(k);
      if (++n % 500 === 0) yield;
    }
  }
  walled(ax, az, bx, bz, y) {
    const f = (lo, hi) => hi > y + CLIMB && lo < y + 1.3;
    return this.W.across(ax, az, bx, bz, y + CLIMB, y + 1.3, f);
  }
  lip(ax, az, bx, bz, y) {
    let h = -Infinity;
    for (const q of this.W.across(ax, az, bx, bz, y + 0.05, y + 1.3)) if (q.lo < y + 1.3 && q.hi > h) h = q.hi;
    return h;
  }
}

export const gx = (i) => (i + 0.5) * CELL + 0.0137, gz = (j) => (j + 0.5) * CELL + 0.0113;
export const gi = (x) => Math.floor((x - 0.0137) / CELL), gj = (z) => Math.floor((z - 0.0113) / CELL);
export const fx = (i) => (i + 0.5) * FLOOD + 0.0137, fz = (j) => (j + 0.5) * FLOOD + 0.0113;
export const fi = (x) => Math.floor((x - 0.0137) / FLOOD), fj = (z) => Math.floor((z - 0.0113) / FLOOD);

function capAt(S, x, z, lo, hi) {
  const c = S.col(x, z);
  let top = null;
  for (const [y, f] of c) if (f && y >= lo && y <= hi) top = y;
  return top;
}

export function under(S, x, z, y, depth = 2) {
  let top = null;
  for (const [h, f] of S.col(x, z)) if (f && h <= y && h >= y - depth) top = h;
  return top;
}

function* capped(S, x, z, top, lim = 0, join = 0.08) {
  const i0 = gi(x), j0 = gj(z), cells = new Map([[key(i0, j0), { i: i0, j: j0, y: top }]]), todo = [[i0, j0, top]];
  const wides = join < 0.08 ? S.wideRows : S.wide, edge = [], wide = (k) => !lim && wides.has(k, top, 0.05);
  const fail = () => { for (const [k, c] of cells) wides.add(k, c.y); return null; };
  if (wide(key(i0, j0))) return null;
  let m = 0, h0 = 0;
  while (h0 < todo.length) {
    const [i, j, y] = todo[h0++];
    if (h0 % 4 === 0) yield;
    for (let d = 0; d < 4; d++) {
      const a = i + DIRS[d][0], b = j + DIRS[d][1], k = key(a, b);
      if (cells.has(k) || (lim && Math.max(Math.abs(a - i0), Math.abs(b - j0)) > lim)) continue;
      const c = S.col(gx(a), gz(b));
      let n = null;
      for (const [h, f] of c) if (f && Math.abs(h - y) <= join && (n === null || Math.abs(h - y) < Math.abs(n - y))) n = h;
      if (n !== null && c.some(([h, f]) => f && h > n + join && h < n + 0.6)) n = null;
      if (n === null || Math.abs(n - top) > (join < 0.08 ? 0.12 : 0.5) || S.walled(gx(i), gz(j), gx(a), gz(b), y - 0.2)) { edge.push([i, j, y, a, b]); continue; }
      cells.set(k, { i: a, j: b, y: n });
      todo.push([a, b, n]);
    }
    if (!lim && (cells.size > 2500 || (++m % 150 === 0 && cells.size > 200 && (yield* shaping(cells)).depth > 2))) return fail();
  }
  return { cells, edge, kind: 'capped', top };
}

function* strip(S, x, z, top) {
  const i0 = gi(x), j0 = gj(z), R = 12, W = 60;
  const broad = (k, y) => S.broad.has(k, y, 0.05);
  if (broad(key(i0, j0), top)) return null;
  const level = (a, b) => {
    const c = S.col(gx(a), gz(b));
    return c.some(([h, f]) => f && Math.abs(h - top) <= 0.08) && !c.some(([h, f]) => f && h > top + 0.08 && h < top + 0.6);
  };
  const run = (u, v) => { let d = 1; while (d < R && level(i0 + u * d, j0 + v * d)) d++; return d; };
  if (run(1, 0) + run(-1, 0) > R && run(0, 1) + run(0, -1) > R) return null;
  const p = yield* capped(S, x, z, top, W), N = 2 * W + 1, sum = new Int32Array((N + 1) * (N + 1)), at = (a, b) => (a + 1) * (N + 1) + b + 1;
  for (const c of p.cells.values()) sum[at(c.i - i0 + W, c.j - j0 + W)] = 1;
  for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) sum[at(a, b)] += sum[at(a - 1, b)] + sum[at(a, b - 1)] - sum[at(a - 1, b - 1)];
  yield;
  const wide = new Set();
  const mark = new Int32Array((N + 3) * (N + 3)), mk = (a, b) => (a + 1) * (N + 3) + b + 1;
  for (let a = 0; a + R <= N; a++) for (let b = 0; b + R <= N; b++) {
    if (sum[at(a + R - 1, b + R - 1)] - sum[at(a - 1, b + R - 1)] - sum[at(a + R - 1, b - 1)] + sum[at(a - 1, b - 1)] < R * R) continue;
    mark[mk(a - 1, b - 1)]++; mark[mk(a + R + 1, b - 1)]--; mark[mk(a - 1, b + R + 1)]--; mark[mk(a + R + 1, b + R + 1)]++;
  }
  for (let a = 0; a < N + 3; a++) for (let b = 0; b < N + 3; b++) mark[a * (N + 3) + b] += (a ? mark[(a - 1) * (N + 3) + b] : 0) + (b ? mark[a * (N + 3) + b - 1] : 0) - (a && b ? mark[(a - 1) * (N + 3) + b - 1] : 0);
  yield;
  let m = 0;
  for (const [k, c] of p.cells) { if (mark[mk(c.i - i0 + W, c.j - j0 + W)] > 0) { wide.add(k); S.broad.add(k, c.y); } if (++m % 200 === 0) yield; }
  if (!wide.size || wide.has(key(i0, j0))) return null;
  const cells = new Map([[key(i0, j0), p.cells.get(key(i0, j0))]]), todo = [cells.get(key(i0, j0))], edge = [];
  let flush = 0;
  for (let n = 0; n < todo.length; n++) for (let d = 0; d < 4; d++) {
    if (!d && n % 50 === 0) yield;
    const c = todo[n], a = c.i + DIRS[d][0], b = c.j + DIRS[d][1], k = key(a, b);
    if (cells.has(k)) continue;
    if (wide.has(k) && p.cells.has(k)) { flush++; continue; }
    if (!p.cells.has(k)) { if (Math.max(Math.abs(a - i0), Math.abs(b - j0)) <= W) edge.push([c.i, c.j, c.y, a, b]); continue; }
    cells.set(k, p.cells.get(k)); todo.push(cells.get(k));
  }
  return flush && edge.length ? { cells, edge, kind: 'capped', top, flush: true } : null;
}

function* outline(S, x, z, floor, held) {
  const y0 = floor + 0.2, y1 = floor + 0.35, i0 = gi(x), j0 = gj(z), most = held ? 12 : 1.8, fails = held ? S.failedWide : S.failed;
  const failed = (k) => fails.has(k, floor, 0.1);
  if (failed(key(i0, j0))) return null;
  let narrow = false;
  for (let k = 0; k < 6 && !narrow; k++) {
    const dx = Math.cos((k * Math.PI) / 6) * most, dz = Math.sin((k * Math.PI) / 6) * most;
    narrow = [1, -1].every((g) => S.W.across(x, z, x + dx * g, z + dz * g, y0, y1 + 1.2, (lo) => lo <= y1));
    if (held) yield;
  }
  if (!narrow) return null;
  const cells = new Map([[key(i0, j0), { i: i0, j: j0, y: floor }]]), todo = [[i0, j0]], edge = [], tops = [];
  const fail = function* () { let m = 0; for (const k of cells.keys()) { fails.add(k, floor, 0.05); if (++m % 200 === 0) yield; } return null; };
  let n = 0, risers = 0, walls = 0, q0 = 0;
  while (todo.length) {
    const [i, j] = todo.pop();
    if (++q0 % 4 === 0) yield;
    for (let d = 0; d < 4; d++) {
      const a = i + DIRS[d][0], b = j + DIRS[d][1], k = key(a, b);
      if (cells.has(k)) continue;
      const w = S.W.across(gx(i), gz(j), gx(a), gz(b), y0, floor + 3.5);
      if (w.length > 1) w.sort((p, q) => p.lo - q.lo);
      let top = -Infinity;
      for (const q of w) if (q.lo <= Math.max(y1, top + 0.05)) top = Math.max(top, q.hi);
      if (top > y0) {
        edge.push([i, j, top, a, b]);
        if (top > floor + 1.8) { walls++; continue; }
        const beyond = under(S, gx(a) + (a - i) * 0.05, gz(b) + (b - j) * 0.05, top + 0.1, 2);
        if (beyond !== null && beyond > top - 0.2) { edge[edge.length - 1][2] = -Infinity; risers++; } else tops.push(top);
        continue;
      }
      const f = under(S, gx(a), gz(b), floor + (held ? 0.8 : 0.3), 1.8);
      if (f === null || capAt(S, gx(a), gz(b), f + 0.3, f + 1.2) !== null) { edge.push([i, j, -Infinity, a, b]); continue; }
      if (failed(k)) return yield* fail();
      cells.set(k, { i: a, j: b, y: f });
      todo.push([a, b]);
    }
    if (held && cells.size > 1500 && cells.size % 300 < 4 && tops.length + walls < edge.length * 0.3) return yield* fail();
    if (held ? cells.size > 12000 : cells.size > 1500 || (++n % 150 === 0 && cells.size > 200 && (yield* shaping(cells)).depth > 1.7)) return yield* fail();
  }
  if (tops.length + walls < edge.length * (held ? 0.7 : 0.6) || risers > edge.length * 0.25 || tops.length < Math.max(4, edge.length * 0.15) || (held && held(cells) < 1)) return yield* fail();
  const top = median(tops), set = new Set(), next = [];
  for (const [i, j, h] of edge) { const k = key(i, j); if (h > floor + 1.8 || h < y0 || set.has(k)) continue; set.add(k); cells.get(k).t = h; next.push(cells.get(k)); }
  for (let m = 0; m < next.length; m++) for (let d = 0; d < 4; d++) {
    if (!d && m % 100 === 0) yield;
    const c = next[m], k = key(c.i + DIRS[d][0], c.j + DIRS[d][1]);
    if (cells.has(k) && !set.has(k)) { set.add(k); cells.get(k).t = c.t; next.push(cells.get(k)); }
  }
  for (const c of cells.values()) { c.base = c.y; c.y = c.t ?? top; }
  return { cells, edge, kind: 'outline', top };
}

function* shaping(cells) {
  let mx = 0, mz = 0, m = 0;
  for (const c of cells.values()) { mx += c.i; mz += c.j; }
  mx /= cells.size; mz /= cells.size;
  let xx = 0, zz = 0, xz = 0;
  for (const c of cells.values()) { xx += (c.i - mx) ** 2; zz += (c.j - mz) ** 2; xz += (c.i - mx) * (c.j - mz); }
  const a = 0.5 * Math.atan2(2 * xz, xx - zz);
  const dist = new Map(), todo = [];
  for (const c of cells.values()) { if (++m % 100 === 0) yield; for (let d = 0; d < 4; d++) if (!cells.has(key(c.i + DIRS[d][0], c.j + DIRS[d][1]))) { dist.set(key(c.i, c.j), 1); todo.push(c); break; } }
  let deep = 1;
  for (let n = 0; n < todo.length; n++) {
    if (n % 100 === 0) yield;
    const c = todo[n], v = dist.get(key(c.i, c.j));
    deep = Math.max(deep, v);
    for (let d = 0; d < 4; d++) { const k = key(c.i + DIRS[d][0], c.j + DIRS[d][1]); if (cells.has(k) && !dist.has(k)) { dist.set(k, v + 1); todo.push(cells.get(k)); } }
  }
  const depth = (2 * deep - 1) * CELL;
  return { depth, length: Math.max(depth, (cells.size * CELL * CELL) / depth), ux: Math.cos(a), uz: Math.sin(a), area: cells.size * CELL * CELL };
}

export function sides(S, p) {
  let drop = 0, rise = 0, n = 0;
  const below = [];
  for (const [, , y, a, b] of p.edge) {
    const c = S.col(gx(a), gz(b));
    n++;
    if (c.some(([h, f]) => f && h > y + 0.08 && h <= y + 0.6)) { rise++; continue; }
    const f = under(S, gx(a), gz(b), y - 0.08, 2);
    if (f !== null) { drop++; below.push(y - f); }
  }
  return { drop: n ? drop / n : 0, rise: n ? rise / n : 0, height: below.length ? median(below) : 0 };
}

const NO_BENCH = /stage|platform|podium|stair|steps|ramp|amphi|tier|terrace|bleacher|grandstand|elevator|riser|seating/i;
const benchRoom = (room) => !NO_BENCH.test(room);

function alone(S, p, top) {
  const side = sides(S, p), n = p.edge.length;
  if (!n || side.drop < 0.4 || side.rise > 0.1 || side.height < LOWEST || side.height > 0.7 || p.shape.depth > 1.6) return false;
  const floor = top - side.height;
  let steps = 0, flat = 0, drops = 0;
  for (const [i, j, y, a, b] of p.edge) {
    const u = a - i, v = b - j, x = gx(a), z = gz(b);
    if (S.col(x, z).some(([h, f]) => f && Math.abs(h - y) <= 0.08) && !S.walled(gx(i), gz(j), x, z, y)) { steps++; continue; }
    const h = under(S, x, z, y - 0.08, 2);
    if (h === null) continue;
    if (Math.abs(h - floor) > 0.1) { steps++; continue; }
    drops++;
    let level = true;
    for (let d = 0.2; d <= 1.5; d += 0.2) {
      const k = under(S, x + u * d, z + v * d, h + 0.3, 1.5);
      if (S.walled(x, z, x + u * d, z + v * d, h)) break;
      if (k === null || Math.abs(k - floor) > 0.12) { level = false; break; }
    }
    if (level) flat++;
  }
  return steps <= n * 0.1 && flat >= drops * 0.6;
}

function onFlat(S, p, top) {
  const side = sides(S, p), n = p.edge.length, floor = top - side.height;
  if (!n || side.rise > 0.1 || side.drop < 0.4) return false;
  let steps = 0, drops = 0, flat = 0;
  for (const [i, j, y, a, b] of p.edge) {
    const u = a - i, v = b - j, x = gx(a), z = gz(b);
    if (S.walled(gx(i), gz(j), x, z, y)) continue;
    if (S.col(x, z).some(([h, f]) => f && Math.abs(h - y) <= 0.08)) { steps++; continue; }
    const h = under(S, x, z, y - 0.08, 2);
    if (h === null) continue;
    if ((h > floor + 0.1 && h < floor + 0.5) || h < floor - 0.1) { steps++; continue; }
    drops++;
    let level = true;
    for (let d = 0.2; d <= 1.2; d += 0.2) {
      const X = x + u * d, Z = z + v * d;
      if (S.walled(x, z, X, Z, floor)) break;
      const k = under(S, X, Z, floor + 0.45, 1.5);
      if (k === null || Math.abs(k - floor) > 0.12) { level = false; break; }
    }
    if (level) flat++;
  }
  return steps <= n * 0.1 && flat >= drops * 0.5;
}

function tier(S, p, s, top, declared = false) {
  if (p.kind !== 'capped' || top > s.cushion + 0.15) return false;
  const fx0 = -Math.sin(s.yaw), fz0 = -Math.cos(s.yaw);
  const look = (sign) => {
    let d = 0;
    for (; d < 3; d += 0.05) if (!p.cells.has(key(gi(s.x + fx0 * d * sign), gj(s.z + fz0 * d * sign)))) break;
    const x = s.x + fx0 * (d + 0.1) * sign, z = s.z + fz0 * (d + 0.1) * sign;
    const c = S.col(x, z);
    const up = c.find(([h, f]) => f && h > top + 0.08 && h <= top + 0.65);
    const back = c.some(([h]) => h > top + 0.08 && h < top + 0.8) || S.lip(s.x + fx0 * (d - 0.05) * sign, s.z + fz0 * (d - 0.05) * sign, x, z, top) > top + 0.08;
    return { d, up, back, down: under(S, x, z, top - 0.08, 2) };
  };
  const front = look(1), rear = look(-1), depth = front.d + rear.d;
  if (TIER.test(s.label ?? '') && depth >= 0.5) return true;
  if (depth < 0.6 || p.shape.area < 1.5) return false;
  if (rear.up) {
    const x = s.x - fx0 * (rear.d + 0.6), z = s.z - fz0 * (rear.d + 0.6);
    if (S.col(x, z).some(([h, f]) => f && h >= rear.up[0] - 0.05 && h <= rear.up[0] + 0.65)) return true;
  }
  if (declared && top - s.floor >= LOWEST && alone(S, p, top) && !S.loose?.(p, top) && !S.needed?.(p, top)) return false;
  if (!rear.back && rear.down === null && depth >= 0.7) return true;
  if (rear.back && rear.down === null && depth >= 0.7 && S.walled(s.x - fx0 * (rear.d - 0.05), s.z - fz0 * (rear.d - 0.05), s.x - fx0 * (rear.d + 0.15), s.z - fz0 * (rear.d + 0.15), top + 0.6)) return true;
  return depth >= 1.2 && front.down !== null && top - front.down <= CLIMB && p.shape.length > 2;
}

function* wideBlock(S, s, held) {
  const t = capAt(S, s.x, s.z, s.floor + 0.25, s.floor + HIGHEST);
  if (t === null || t - s.floor < 0.55 || S.upstairs?.(s.x, s.z, t)) return null;
  const i0 = gi(s.x), j0 = gj(s.z), k0 = key(i0, j0);
  if (S.noBlock.has(k0, t, 0.05)) return null;
  const cells = new Map([[k0, { i: i0, j: j0, y: t }]]), todo = [cells.get(k0)], edge = [];
  const fail = function* () { let m = 0; for (const [k, c] of cells) { S.noBlock.add(k, c.y); if (++m % 200 === 0) yield; } return null; };
  const below = (x, z, y) => under(S, x, z, y - 0.25, 3);
  for (let n = 0; n < todo.length; n++) {
    if (n % 4 === 0) yield;
    if (cells.size > 15000) return yield* fail();
    const { i, j, y } = todo[n];
    for (let d = 0; d < 4; d++) {
      const a = i + DIRS[d][0], b = j + DIRS[d][1], k = key(a, b);
      if (cells.has(k)) continue;
      const c = S.col(gx(a), gz(b));
      let h = null;
      for (const [v, f] of c) if (f && Math.abs(v - y) <= 0.2 && (h === null || Math.abs(v - y) < Math.abs(h - y))) h = v;
      if (h === null || c.some(([v, f]) => f && v > h + 0.2 && v < h + 0.6) || S.walled(gx(i), gz(j), gx(a), gz(b), y - 0.2)) { edge.push([i, j, y, a, b]); continue; }
      if (below(gx(a), gz(b), h) === null && below(gx(i), gz(j), y) !== null) { edge.push([i, j, y, a, b]); continue; }
      const q = { i: a, j: b, y: h, base: below(gx(a), gz(b), h) ?? s.floor };
      cells.set(k, q); todo.push(q);
    }
  }
  cells.get(k0).base = below(gx(i0), gz(j0), t) ?? s.floor;
  const p = { cells, edge, kind: 'capped', top: t, shape: yield* shaping(cells) };
  if (p.shape.depth < 1.1 || S.loose?.(p, t) || S.needed?.(p, t) || S.stageAt?.(p, t)) return yield* fail();
  let drop = 0, flush = 0, shut = 0;
  const heights = [];
  for (const [i, j, y, a, b] of edge) {
    const x = gx(a), z = gz(b);
    if (S.walled(gx(i), gz(j), x, z, y) && S.walled(gx(i), gz(j), x, z, y + 0.3)) { shut++; continue; }
    if (capAt(S, x, z, y - 0.2, y + 0.2) !== null) { flush++; continue; }
    const f = under(S, x, z, y - 0.2, 3);
    if (f === null) continue;
    drop++;
    heights.push(y - f);
  }
  const open = edge.length - shut;
  if (!heights.length || drop < open * 0.3 || drop < edge.length * 0.15 || flush > open * 0.3) return yield* fail();
  const height = median(heights);
  if (height < 0.5) return yield* fail();
  const seats = held(p);
  const inside = seats.filter((q) => cells.get(key(gi(q.x), gj(q.z))).y - q.floor >= 0.55).length;
  if (inside < seats.length * 0.6) return yield* fail();
  return Object.assign(p, { height, floor: t - height, block: true, wide: true });
}

function* seatAt(S, s, held, stage, room = '', flat = null) {
  let top = capAt(S, s.x, s.z, s.floor + LOWEST, s.floor + 1.5), x = s.x, z = s.z;
  if (top === null) {
    const t = capAt(S, s.x, s.z, s.floor + 1.5, s.floor + HIGHEST);
    if (t !== null && [0.8, -0.8].some((d) => [capAt(S, s.x + d, s.z, t - 0.2, t + 0.2), capAt(S, s.x, s.z + d, t - 0.2, t + 0.2)].includes(null)) && !S.upstairs?.(s.x, s.z, t)) top = t;
  }
  if (top === null) for (const [u, v] of DIRS) {
    const t = capAt(S, s.x + u * 0.12, s.z + v * 0.12, s.floor + LOWEST, s.floor + 1.5);
    if (t !== null && t > s.cushion + 0.15) { top = t; x = s.x + u * 0.12; z = s.z + v * 0.12; break; }
  }
  if (s.walkable) {
    const t = top ?? under(S, s.x, s.z, s.floor + LOWEST, 1);
    if (t === null) return { tier: true };
    const w = yield* capped(S, s.x, s.z, t, 120);
    if (w) for (const c of w.cells.values()) push(S.walked, key(c.i, c.j), c.y);
    return { tier: true, p: w };
  }
  if (top !== null) {
    const high = top - s.floor;
    let p = yield* capped(S, x, z, top);
    if (p) p.shape = yield* shaping(p.cells);
    if (s.walkable || (stage && (!p || p.shape.area > 2))) return { tier: true, p };
    if ((!p || p.shape.depth > 1.1) && top <= s.floor + 1.5) {
      const q = yield* strip(S, x, z, top);
      if (q) {
        q.shape = yield* shaping(q.cells);
        const side = sides(S, q);
        if (q.shape.area >= 0.15 && q.shape.depth <= 1.1 && side.drop >= 0.6 && side.height >= LOWEST && !tier(S, q, s, top, !stage && (benchRoom(room) || !!flat?.bench)))
          return { p: Object.assign(q, { height: side.height, floor: top - side.height }) };
      }
    }
    if (!stage && !TIER.test(s.label ?? '') && high >= 0.7 && high <= 1.5 && (!p || p.shape.depth > 1.8 || tier(S, p, s, top, benchRoom(room) || !!flat?.bench) || (sides(S, p).drop < 0.4 && p.shape.area >= 1.5))) {
      const r = yield* capped(S, x, z, top, 0, ROW_JOIN);
      if (r) {
        r.shape = yield* shaping(r.cells);
        if (r.shape.area >= 0.08 && r.shape.depth <= 1.3) {
          const side = sides(S, r);
          if (side.drop > 0.1 && !S.needed?.(r, top) && !S.loose?.(r, top))
            return { p: Object.assign(r, { height: high, floor: s.floor, raked: true }) };
        }
      }
    }
    if (!stage && !TIER.test(s.label ?? '') && !NO_BLOCKS.test(room) && (!p || p.shape.depth > 1.1)) {
      const b = yield* wideBlock(S, s, S.holding);
      if (b) return { p: b };
    }
    const flatBlock = function* () {
      if (stage || !flat?.block || !p || TIER.test(s.label ?? '') || !NO_BLOCKS.test(room) || !onFlat(S, p, top)) return null;
      return yield* wideBlock(S, s, S.holding);
    };
    if (!p && top <= s.floor + 1.5) return { tier: true };
    if (!p || (top > s.floor + 1.5 && p.shape.depth > 1.1)) top = null;
    else {
      if (tier(S, p, s, top, benchRoom(room) || !!flat?.bench)) {
        const b = yield* flatBlock();
        return b ? { p: b } : { tier: true, p };
      }
      const side = sides(S, p);
      if (p.shape.depth > 1.8 || (side.drop < 0.4 && p.shape.area >= 1.5)) {
        const b = yield* flatBlock();
        return b ? { p: b } : { tier: true, p };
      }
      if (p.shape.area < 0.08 || side.height < LOWEST) return { why: 'the top under it is too small or too low' };
      return { p: Object.assign(p, { height: side.height, floor: top - side.height }) };
    }
  }
  if (!s.walkable && !stage && !TIER.test(s.label ?? '') && !NO_BLOCKS.test(room)) {
    const b = yield* wideBlock(S, s, S.holding);
    if (b) return { p: b };
  }
  const f = under(S, s.x, s.z, s.floor + LOWEST, 1);
  if (f === null) return { why: 'no floor under it' };
  if (s.walkable) return { tier: true };
  const p = yield* outline(S, s.x, s.z, f);
  if (p) p.shape = yield* shaping(p.cells);
  if (!p || p.shape.depth > 1.6) {
    const b = stage ? null : yield* outline(S, s.x, s.z, f, held);
    if (b && b.top - f >= 0.6 && b.top - f <= 1.8 && !S.needed?.(b, f) && !S.loose?.(b, b.top)) {
      b.shape = yield* shaping(b.cells);
      return { p: Object.assign(b, { height: b.top - f, floor: f, block: true }) };
    }
    const ahead = under(S, s.x - Math.sin(s.yaw) * 0.8, s.z - Math.cos(s.yaw) * 0.8, f + 0.6, 1.2);
    const behind = under(S, s.x + Math.sin(s.yaw) * 1.2, s.z + Math.cos(s.yaw) * 1.2, f + 0.6, 1.2);
    if (stage || TIER.test(s.label ?? '') || (!p && ((ahead !== null && f - ahead > 0.15) || (behind !== null && behind - f > 0.15)))) return { tier: true };
    return { why: b ? 'the outline around it holds a stair end, an exit or a room spot, or is lower than 0.6 m' : p ? 'the outline around it is wider than a seat' : 'no seat collider under it and no closed outline around it' };
  }
  if (p.shape.area < 0.08 || p.top - f < LOWEST) return { why: 'the outline around it is too small or too low' };
  return { p: Object.assign(p, { height: p.top - f, floor: f }) };
}

export function roomAt(spec, x, z, y, level) {
  const [ox, oy, oz] = spec.origin, X = x + ox, Z = z + oz, Y = y + oy;
  let best = null, bd = Infinity;
  for (const l of spec.levels) {
    const first = roomIn(l, X, Z);
    if (!first) continue;
    for (const r of l.rooms) {
      if (r !== first && (X < r.box.x0 || X > r.box.x1 || Z < r.box.z0 || Z > r.box.z1 || Math.abs(r.y - first.y) < 1.5 || !inPoly(r.room.polygon, X, Z))) continue;
      const d = Math.max(0, Math.min(r.y, r === first ? l.low ?? r.y : r.y) - Y - 0.3, Y - (r.y + r.h)) * 10 + Math.abs(Y - r.y) * 0.2 + (l.level === level ? 0 : 0.1);
      if (d < bd) { bd = d; best = r; }
    }
  }
  return best;
}

function upstairs(spec, x, z, y) {
  const [ox, oy, oz] = spec.origin;
  for (const l of spec.levels) {
    if (Math.abs(l.y - oy - y) > 0.3) continue;
    const r = roomAt(spec, x, z, y, l.level);
    if (r && r.level === l.level && Math.abs(r.y - oy - y) < 0.3) return true;
  }
  return false;
}

const overlaps = (a, b, m = 0) => a[0] - m <= b[3] && a[3] + m >= b[0] && a[1] - m <= b[4] && a[4] + m >= b[1] && a[2] - m <= b[5] && a[5] + m >= b[2];
function boxOf(p) {
  const b = [Infinity, p.floor, Infinity, -Infinity, p.top, -Infinity];
  for (const c of p.cells.values()) {
    const x = gx(c.i), z = gz(c.j);
    if (x < b[0]) b[0] = x; if (x > b[3]) b[3] = x; if (z < b[2]) b[2] = z; if (z > b[5]) b[5] = z;
    if (c.y > b[4]) b[4] = c.y;
  }
  return b;
}

export class SeatFinder {
  constructor(S, spec, lib, seats, found = null, gone = null) {
    this.S = S; this.spec = spec; this.lib = lib; this.seats = seats; this.found = found; this.gone = gone;
    this.pieces = []; this.tiers = []; this.owned = new Map(); this.tiered = new Map(); this.tried = new Heights(); this.grid = new Map(); this.metre = new Map();
    this.owner = (i, j, y) => (this.owned.get(key(i, j)) ?? []).find((o) => Math.abs(o.y - y) < 0.6 || (y >= o.base - 0.3 && y <= o.y));
    this.held = (cells) => { let n = 0; for (const [k, l] of this.grid) { const c = cells.get(k); if (c) for (const s of l) if (Math.abs(s.floor - c.y) < 0.6) n++; } return n; };
    this.stray = (q) => this.claim(q, { level: q.level });
    this.alive = 0; this.missed = new Map();
    S.upstairs = (x, z, y) => upstairs(spec, x, z, y);
    S.holding = (p) => seats.filter((s) => { const c = p.cells.get(key(gi(s.x), gj(s.z))); return c && s.floor <= c.y + 0.2 && s.floor >= c.y - HIGHEST; });
    const own = !showcase(spec);
    this.flat = own;
    S.stageAt = (p, y) => {
      let n = 0, level = null;
      for (const c of p.cells.values()) {
        if (n++ % 20) continue;
        const r = roomAt(spec, gx(c.i), gz(c.j), y, undefined);
        if (r && NO_BLOCKS.test(`${r.room.name} ${r.room.kind}`) && !(own && flatBlocks(r) && (level ??= onFlat(S, p, y)))) return true;
      }
      return false;
    };
    S.loose = (p, y) => [...p.cells.values()].some((c) => S.walked.get(key(c.i, c.j))?.some((h) => Math.abs(h - c.y) < 0.2)) || seats.some((s) => (s.walkable || TIER.test(s.label ?? '')) && Math.abs(s.cushion - y) < 1 && p.cells.has(key(gi(s.x), gj(s.z))));
    const [ox, oy, oz] = spec.origin;
    this.jobs = [];
    this.loose = seats.some((s) => s.walkable);
    for (const s of seats) {
      push(this.grid, key(gi(s.x), gj(s.z)), s);
      push(this.metre, key(Math.floor(s.x), Math.floor(s.z)), s);
      this.jobs.push({ kind: 'seat', s, x: s.x, y: s.floor, z: s.z, rank: s.walkable ? 0 : 1, done: false });
      this.jobs.push({ kind: 'desk', s, x: s.x, y: s.floor, z: s.z, rank: 2, done: false });
    }
    for (const f of spec.furniture ?? []) {
      const s = f.solid && lib?.entries?.get(f.asset)?.scale?.size_m;
      if (!Array.isArray(s) || s.length !== 3 || WALKABLE.test(f.asset) || isWalkable(f)) continue;
      const h = s[1] * f.scale;
      if (h < LOWEST || h > HIGHEST) continue;
      this.jobs.push({ kind: 'furniture', f, h, x: f.at[0] - ox, y: f.y - oy, z: f.at[1] - oz, rank: 4, done: false });
    }
    for (const l of spec.levels) for (const r of l.rooms) {
      if (!deskRoom(r) && !(own && flatDesks(r))) continue;
      const x0 = r.box.x0 - ox, x1 = r.box.x1 - ox, z0 = r.box.z0 - oz, z1 = r.box.z1 - oz, lo = Math.min(r.y, l.low ?? r.y) - oy - 0.5, hi = r.y - oy + Math.min(r.h, 2);
      for (let x = x0; x < x1; x += 4) for (let z = z0; z < z1; z += 4) {
        const box = [x, lo, z, Math.min(x1, x + 4), hi, Math.min(z1, z + 4)];
        this.jobs.push({ kind: 'desks', l, r, box, x: (box[0] + box[3]) / 2, y: r.y - oy, z: (box[2] + box[5]) / 2, rank: 4, done: false });
      }
    }
    for (const l of spec.levels) for (const r of l.rooms) {
      if (!ROWS.test(`${r.room.name} ${r.room.kind}`) || STAGE.test(r.room.kind ?? '') || /lobby|foyer|stair|corridor|passage|stage|amphi|tier/i.test(`${r.room.name} ${r.room.kind}`)) continue;
      const box = [r.box.x0 - ox, Math.min(r.y, l.low ?? r.y) - oy - 1, r.box.z0 - oz, r.box.x1 - ox, r.y + Math.min(r.h, 8) - oy, r.box.z1 - oz];
      this.jobs.push({ kind: 'rows', l, r, box, x: (box[0] + box[3]) / 2, y: r.y - oy, z: (box[2] + box[5]) / 2, rank: 5, done: false });
    }
    this.jobs.sort((a, b) => a.rank - b.rank);
    this.todo = [...this.jobs]; this.order = null; this.at = null; this.running = null; this.cursor = 0; this.reach = Infinity; this.resting = false;
  }
  get busy() { return !!this.running || this.todo.length > this.cursor; }
  look(x, y, z) { this.at = [x, y, z]; }
  get far() {
    if (!this.resting) return false;
    if (Math.hypot(this.at[0] - this.rested[0], this.at[1] - this.rested[1], this.at[2] - this.rested[2]) < 1) return true;
    this.resting = false;
    return false;
  }
  away(j) {
    const [x, y, z] = this.at;
    const d = j.box ? Math.hypot(Math.max(0, j.box[0] - x, x - j.box[3]), Math.max(0, j.box[2] - z, z - j.box[5])) : Math.hypot(j.x - x, j.z - z);
    const up = j.box ? Math.max(0, j.box[1] - y, y - j.box[4]) : Math.abs(j.y - y);
    return d + up * 4;
  }
  next() {
    if (!this.at) return this.todo[this.cursor++] ?? null;
    const at = this.at;
    if (!this.order || Math.hypot(at[0] - this.sorted[0], at[1] - this.sorted[1], at[2] - this.sorted[2]) > 1.5) {
      this.sorted = at;
      for (const j of this.todo) j.d = this.away(j);
      this.order = this.todo.filter((j) => !j.done).sort((a, b) => Math.floor(a.d / 3) - Math.floor(b.d / 3) || a.rank - b.rank || a.d - b.d);
      this.todo = this.order; this.cursor = 0;
    }
    let k = this.cursor;
    while (k < this.todo.length && this.todo[k].done) k++;
    if (k >= this.todo.length) { this.cursor = k; return null; }
    const first = this.todo[k];
    if (first.rank > (this.loose ? 0 : 1)) {
      for (let m = k + 1; m < this.todo.length && this.todo[m].d < first.d + (first.box ? 20 : 8); m++) {
        const j = this.todo[m];
        if (!j.done && j.rank < first.rank && (first.box ? overlaps(first.box, [j.x, j.y, j.z, j.x, j.y + 1, j.z]) : Math.hypot(j.x - first.x, j.z - first.z) < 6 && Math.abs(j.y - first.y) < 2)) return j;
      }
    }
    this.cursor = k + 1;
    return first;
  }
  ahead() {
    let best = Infinity;
    for (let k = this.cursor; k < this.todo.length; k++) {
      const j = this.todo[k];
      if (j.done) continue;
      best = Math.min(best, this.away(j));
      if (best <= this.reach) break;
    }
    return best === Infinity ? -1 : best;
  }
  *run() {
    for (;;) {
      if (this.running && this.at && this.away(this.job) > Math.min(15, this.reach + 4) && Math.hypot(this.at[0] - this.began[0], this.at[1] - this.began[1], this.at[2] - this.began[2]) > 5) {
        this.job.done = false; this.running = null; this.order = null;
      }
      if (!this.running) {
        if (this.reach < Infinity && this.at && this.ahead() > this.reach) { this.resting = true; this.rested = this.at; yield; continue; }
        const j = this.next();
        if (!j) { this.todo = []; this.cursor = 0; this.order = null; return; }
        j.done = true;
        this.job = j; this.began = this.at;
        this.running = this.work(j);
      }
      const r = this.running.next();
      if (r.done) this.running = null;
      yield;
    }
  }
  pending(x, y, z, reach) {
    if (!this.busy || !this.metre.size) return false;
    for (let a = Math.floor(x - reach); a <= Math.floor(x + reach); a++) for (let b = Math.floor(z - reach); b <= Math.floor(z + reach); b++) for (const s of this.metre.get(key(a, b)) ?? []) {
      if (s.seen || s.walkable || TIER.test(s.label ?? '') || Math.hypot(s.x - x, s.z - z) > reach || y < s.floor + LOWEST || y > s.floor + 1.5) continue;
      if (this.owner(gi(s.x), gj(s.z), s.cushion) || this.tiered.has(key(gi(s.x), gj(s.z)))) continue;
      if (s.raised === undefined) s.raised = this.raised(s);
      if (s.raised) return true;
    }
    return false;
  }
  raised(s) {
    const t = capAt(this.S, s.x, s.z, s.floor + LOWEST, s.floor + 1.5);
    if (t === null) return false;
    const ux = -Math.sin(s.yaw) * 0.4, uz = -Math.cos(s.yaw) * 0.4;
    return [1, -1].every((g) => capAt(this.S, s.x + ux * g, s.z + uz * g, t - 0.1, t + 0.8) === null) && !STAGE.test(roomAt(this.spec, s.x, s.z, s.floor, s.level)?.room.kind ?? '');
  }
  work(j) {
    if (j.kind === 'seat') return this.seat(j.s);
    if (j.kind === 'desk') return this.desk(j.s);
    if (j.kind === 'table') return this.owner(gi(j.x), gj(j.z), j.s.cushion) ? this.desk(j.s) : this.table(j.s);
    if (j.kind === 'row') return this.row(j.p);
    if (j.kind === 'furniture') return this.furniture(j);
    if (j.kind === 'desks') return this.desks(j);
    return this.rows(j);
  }
  claim(p, s) {
    p.id = this.pieces.length; p.seats = []; p.level = s.level;
    const c = p.cells.values().next().value, r = roomAt(this.spec, gx(c.i), gz(c.j), p.floor, s.level);
    p.room = r?.room.name || r?.room.kind || ''; p.roomId = r?.room.id ?? ''; p.hall = !!r && HALL.test(`${r.room.name} ${r.room.kind}`);
    for (const q of p.cells.values()) push(this.owned, key(q.i, q.j), { y: q.y, base: q.base ?? p.floor, id: p.id });
    p.box = boxOf(p);
    this.pieces.push(p);
    this.alive++;
    this.found?.(p);
    return p;
  }
  spread(p) {
    if (p.block || p.hops > 20 || this.alive >= 4000) return;
    this.queue({ kind: 'row', p, box: p.box, x: (p.box[0] + p.box[3]) / 2, y: p.floor, z: (p.box[2] + p.box[5]) / 2, rank: 3, done: false });
  }
  queue(j) {
    this.jobs.push(j);
    let k = this.cursor;
    if (!this.at) {
      while (k < this.todo.length && this.todo[k].rank <= j.rank) k++;
      this.todo.splice(k, 0, j);
      return;
    }
    j.d = this.away(j);
    while (k < this.todo.length && (Math.floor(this.todo[k].d / 3) < Math.floor(j.d / 3) || (Math.floor(this.todo[k].d / 3) === Math.floor(j.d / 3) && this.todo[k].rank <= j.rank))) k++;
    this.todo.splice(k, 0, j);
  }
  *seat(s) {
    const { S, owner, pieces, tiered, tiers } = this;
    const o = owner(gi(s.x), gj(s.z), s.cushion);
    this.missed.delete(s);
    if (o) { pieces[o.id].seats.push(s); s.seen = true; return; }
    if ((tiered.get(key(gi(s.x), gj(s.z))) ?? []).some((y) => Math.abs(y - s.cushion) < 0.6 && (Math.abs(y - s.cushion) < 0.15 || capAt(S, s.x, s.z, y + 0.15, s.cushion + 0.6) === null))) { tiers.push(s); s.seen = true; return; }
    const at = roomAt(this.spec, s.x, s.z, s.floor, s.level)?.room;
    const r = yield* seatAt(S, s, this.held, STAGE.test(at?.kind ?? ''), `${at?.name ?? ''} ${at?.kind ?? ''}`, this.flat && at ? { bench: flatRoom(at.name, at.kind), block: flatBlocks({ room: at }) } : null);
    s.seen = true;
    if (!r.tier && r.p && S.walked.get(key(gi(s.x), gj(s.z)))?.some((y) => Math.abs(y - r.p.top) < 0.15)) r.tier = true;
    if (r.tier) {
      tiers.push(s);
      if (!r.p && !s.walkable) s.bare = true;
      if (r.p) for (const q of r.p.cells.values()) push(tiered, key(q.i, q.j), q.y);
      return;
    }
    if (!r.p) { this.missed.set(s, r.why); return; }
    const same = yield* this.taken(r.p);
    if (same) {
      const rest = r.p.kind === 'capped' && pieces[same.id].raked ? yield* this.rest(r.p, s) : null;
      if (!rest) { pieces[same.id].seats.push(s); return; }
      r.p = rest;
    }
    this.claim(r.p, s).seats.push(s);
    this.spread(r.p);
  }
  *rest(p, s) {
    const k0 = key(gi(s.x), gj(s.z));
    if (!p.cells.has(k0) || this.owner(gi(s.x), gj(s.z), p.cells.get(k0).y)) return null;
    const cells = new Map([[k0, p.cells.get(k0)]]), todo = [cells.get(k0)], edge = [];
    for (let n = 0; n < todo.length; n++) {
      if (n % 8 === 0) yield;
      const { i, j, y } = todo[n];
      for (let d = 0; d < 4; d++) {
        const a = i + DIRS[d][0], b = j + DIRS[d][1], k = key(a, b), c = p.cells.get(k);
        if (cells.has(k)) continue;
        if (!c || this.owner(a, b, c.y)) { edge.push([i, j, y, a, b]); continue; }
        cells.set(k, c); todo.push(c);
      }
    }
    if (cells.size < 8) return null;
    return { ...p, cells, edge, shape: yield* shaping(cells), raked: true };
  }
  *taken(p) {
    let n = 0;
    for (const c of p.cells.values()) { const o = this.owner(c.i, c.j, c.y); if (o) return o; if (++n % 200 === 0) yield; }
    return null;
  }
  *desk(s) {
    const { S, owner } = this, o = owner(gi(s.x), gj(s.z), s.cushion);
    if (!o) { if (!s.walkable && !TIER.test(s.label ?? '')) this.queue({ kind: 'table', s, x: s.x, y: s.floor, z: s.z, rank: 3.5, done: false }); return; }
    const p = this.pieces[o.id];
    if (!p.furniture && !p.block && p.shape.area <= 0.6) yield* this.chairs(s, p);
    if (p.kind !== 'capped') return;
    const ux = -Math.sin(s.yaw), uz = -Math.cos(s.yaw);
    for (const d of [0.3, 0.45, 0.6, 0.75, -0.2, -0.3, -0.4]) {
      const x = s.x + ux * d, z = s.z + uz * d;
      if (owner(gi(x), gj(z), s.cushion + 0.2)) continue;
      const t = capAt(S, gx(gi(x)), gz(gj(z)), s.floor + 0.55, s.floor + 1.5);
      if (t === null) continue;
      const q = yield* capped(S, gx(gi(x)), gz(gj(z)), t);
      if (!q || (yield* this.taken(q))) continue;
      q.shape = yield* shaping(q.cells);
      if (q.shape.depth > 1.2 || q.shape.area < 0.04) continue;
      const side = sides(S, q);
      if (side.drop < 0.4 || side.height < 0.5) continue;
      this.spread(this.claim(Object.assign(q, { height: side.height, floor: t - side.height, furniture: d > 0 ? 'desk' : undefined }), s));
    }
  }
  *chairs(s, p) {
    const { S, owner, spec } = this, ux = -Math.sin(s.yaw), uz = -Math.cos(s.yaw), f = s.floor, seen = (this.circled ??= new Set());
    const at = roomAt(spec, s.x, s.z, f, s.level), named = NO_BLOCKS.test(p.room) || NO_BLOCKS.test(at?.room.kind ?? '');
    if (named && !(this.flat && at && flatBlocks(at))) return;
    let table = null;
    const look = [[ux, uz], [uz, -ux], [-uz, ux], [-ux, -uz]];
    for (const [dx, dz] of look) {
      for (const d of [0.4, 0.55, 0.7, 0.9]) {
        const a = gi(s.x + dx * d), b = gj(s.z + dz * d), k = key(a, b);
        if (p.cells.has(k)) continue;
        const t = capAt(S, gx(a), gz(b), f + 0.55, f + 1.25);
        if (t === null) continue;
        if (seen.has(k * 1000 + Math.round(t * 5))) return;
        const q = yield* capped(S, gx(a), gz(b), t);
        if (!q) continue;
        q.shape = yield* shaping(q.cells);
        if (q.shape.area < 0.4 || q.shape.area > 12 || q.shape.depth < 0.45 || q.shape.depth > 2.2) continue;
        const side = sides(S, q);
        if (side.drop < 0.5 || side.rise > 0.25 || Math.abs(t - side.height - f) > 0.2) continue;
        if (named && !onFlat(S, q, t)) continue;
        table = q;
        break;
      }
      if (table) break;
    }
    if (!table) return;
    const tried = new Set();
    for (const c of table.cells.values()) seen.add(key(c.i, c.j) * 1000 + Math.round(c.y * 5));
    const ring = [], R = 9;
    for (let e = 0; e < table.edge.length; e += 2) {
      yield;
      const [i, j] = table.edge[e];
      for (let u = -R; u <= R; u++) for (let v = -R; v <= R; v++) {
        const k = key(i + u, j + v);
        if (tried.has(k) || table.cells.has(k) || u * u + v * v > R * R) continue;
        tried.add(k);
        ring.push([i + u, j + v, k]);
      }
    }
    tried.clear();
    for (let e = 0; e < ring.length; e++) {
      const [m, n, k] = ring[e], x = gx(m), z = gz(n);
      if (e % 8 === 0) yield;
      if (tried.has(k) || owner(m, n, p.top)) continue;
      tried.add(k);
      let q = null;
      if (p.kind === 'capped') {
        const t = capAt(S, gx(m), gz(n), p.top - 0.15, p.top + 0.15);
        if (t === null) continue;
        q = yield* capped(S, gx(m), gz(n), t);
        if (!q) continue;
        for (const c of q.cells.keys()) tried.add(c);
        if (q.cells.size > 70) continue;
        const side = sides(S, q);
        if (side.drop < 0.4 || Math.abs(t - side.height - f) > 0.15) continue;
        q.height = t - f; q.floor = f;
      } else {
        if (capAt(S, gx(m), gz(n), f + 0.3, f + 1.2) !== null) continue;
        q = yield* outline(S, gx(m), gz(n), f);
        if (!q) continue;
        for (const c of q.cells.keys()) tried.add(c);
        if (q.cells.size > 70) continue;
        q.height = q.top - f; q.floor = f;
      }
      q.shape = yield* shaping(q.cells);
      if (q.shape.area < 0.06 || q.shape.area > 0.6 || q.shape.depth > 0.8 || Math.abs(q.shape.area - p.shape.area) > Math.max(0.12, p.shape.area * 0.7)) continue;
      if (Math.abs(q.top - p.top) > 0.15 || (yield* this.taken(q)) || S.loose?.(q, q.top) || S.needed?.(q, q.top)) continue;
      if (S.walled(x, z, gx(table.edge[0][0]), gz(table.edge[0][1]), Math.max(p.top, table.top) + 0.2)) continue;
      if (this.tiered.get(k)?.some((y) => Math.abs(y - q.top) < 0.5)) continue;
      const r = roomAt(spec, x, z, f, p.level);
      if ((r?.room.id ?? '') !== p.roomId || (!named && NO_BLOCKS.test(`${r?.room.name ?? ''} ${r?.room.kind ?? ''}`))) continue;
      q.chair = true;
      this.claim(q, { level: p.level });
    }
  }
  *table(s) {
    const { S, owner } = this, ux = -Math.sin(s.yaw), uz = -Math.cos(s.yaw);
    const f = under(S, s.x, s.z, s.floor + LOWEST, 0.8) ?? s.floor;
    if (STAGE.test(roomAt(this.spec, s.x, s.z, f, s.level)?.room.kind ?? '')) return;
    const look = [0.3, 0.45, 0.6, 0.75, 0.9, 1.05].map((d) => [ux * d, uz * d]);
    for (const d of [0.5, 0.7, 0.9]) for (let k = 1; k < 8; k++) {
      const a = (k * Math.PI) / 4, co = Math.cos(a), si = Math.sin(a);
      look.push([(ux * co - uz * si) * d, (ux * si + uz * co) * d]);
    }
    const seen = new Set();
    for (const [dx, dz] of look) {
      yield;
      const a = gi(s.x + dx), b = gj(s.z + dz), x = gx(a), z = gz(b);
      const o = owner(a, b, f + 0.8);
      if (o) { if (this.pieces[o.id].table) { s.table = o.id; return; } continue; }
      const t = capAt(S, x, z, f + 0.55, f + 1.4);
      if (t === null || seen.has(key(a, b)) || S.walled(s.x, s.z, x, z, t)) continue;
      const q = yield* capped(S, x, z, t);
      if (!q) continue;
      for (const k of q.cells.keys()) seen.add(k);
      if (!(yield* this.tableLike(q, t, s.level))) continue;
      s.table = this.claim(q, s).id;
      this.spread(q);
      return;
    }
  }
  *tableLike(q, t, level) {
    if (yield* this.taken(q)) return false;
    q.shape = yield* shaping(q.cells);
    if (q.shape.depth < 0.25 || q.shape.depth > 1.5 || q.shape.area < 0.15 || q.shape.area > 12) return false;
    const side = sides(this.S, q);
    if (side.drop < 0.5 || side.rise > 0.25 || side.height < 0.55 || side.height > 1.4) return false;
    if (!(yield* this.deskLike(q, t - side.height, { level }, true))) return false;
    Object.assign(q, { height: side.height, floor: t - side.height, furniture: 'table', table: true });
    return true;
  }
  *row(p) {
    const { S, owner, tried, tiered, spec } = this, nx = -p.shape.uz, nz = p.shape.ux;
    const dirs = [[nx, nz], [-nx, -nz], [p.shape.ux, p.shape.uz], [-p.shape.ux, -p.shape.uz]];
    for (let e = 0; e < p.edge.length; e += p.edge.length < 30 ? 1 : 3) {
      const [i, j] = p.edge[e];
      yield;
      for (const [dx, dz] of dirs) for (const d of [0.25, 0.5, 0.75, 1, 1.3, 1.7, 2.1]) {
        if (d === 0.25) yield;
        if (d > 1.3 && p.shape.area > 0.6 && !p.table) break;
        if (d > 0.75 && p.furniture && !p.table) break;
        if (p.table) {
          const x = gx(i) + dx * d, z = gz(j) + dz * d, a = gi(x), b = gj(z), k = key(a, b);
          if (p.cells.has(k) || owner(a, b, p.top) || tried.has(k, p.top, 0.6)) continue;
          const t = capAt(S, gx(a), gz(b), p.top - 0.6, p.top + 0.6);
          if (t === null || S.walled(gx(i), gz(j), x, z, Math.max(t, p.top) + 0.2)) continue;
          tried.add(k, p.top, 0.2);
          const q = yield* capped(S, gx(a), gz(b), t);
          if (!q) continue;
          for (const c of q.cells.values()) tried.add(key(c.i, c.j), q.top, 0.2);
          if (!(yield* this.tableLike(q, t, p.level))) continue;
          if (Math.abs(q.height - p.height) > 0.2 || Math.abs(q.shape.depth - p.shape.depth) > 0.4) continue;
          const r = roomAt(spec, x, z, q.floor, p.level);
          if ((r?.room.id ?? '') !== p.roomId) continue;
          q.hops = (p.hops ?? 0) + 1;
          this.spread(this.claim(q, { level: p.level }));
          continue;
        }
        const x = gx(i) + dx * d, z = gz(j) + dz * d, a = gi(x), b = gj(z), k = key(a, b);
        if (p.cells.has(k) || owner(a, b, p.top) || tried.has(k, p.top, 0.6)) continue;
        if ((tiered.get(k) ?? []).some((y) => Math.abs(y - p.top) < 0.8)) continue;
        if (S.walked.get(k)?.some((y) => Math.abs(y - p.top) < 0.8)) continue;
        if (p.kind === 'capped' && capAt(S, gx(a), gz(b), p.top - 0.6, p.top + 0.6) === null) continue;
        if (S.walled(gx(i), gz(j), x, z, p.top + 0.2)) continue;
        tried.add(k, p.top, 0.2);
        let q = null;
        if (p.kind === 'capped') {
          const t = capAt(S, gx(a), gz(b), p.top - 0.6, p.top + 0.6);
          if (t === null) continue;
          q = yield* capped(S, gx(a), gz(b), t);
          if (q) q.shape = yield* shaping(q.cells);
          if (p.raked && (!q || q.shape.depth > 1.1)) { q = yield* capped(S, gx(a), gz(b), t, 0, ROW_JOIN); if (q) q.shape = yield* shaping(q.cells); }
          if ((!q || q.shape.depth > 1.3) && p.shape.length > 1.2 && d <= 1) { const w = yield* strip(S, gx(a), gz(b), t); if (w) { q = w; q.shape = yield* shaping(w.cells); } }
          if (!q) continue;
          const side = sides(S, q);
          if (p.raked && !q.flush) {
            if (side.drop < 0.1 || S.needed?.(q, t) || S.loose?.(q, t) || Math.abs(t - p.top) > 0.6) continue;
            q.raked = true; q.height = p.height; q.floor = t - p.height;
          } else {
            if (side.drop < (q.shape.area < 1.5 ? 0.3 : 0.5) || (q.flush && (q.shape.depth > 1.1 || side.drop < 0.6))) continue;
            q.height = side.height; q.floor = t - side.height;
          }
        } else {
          const f = under(S, gx(a), gz(b), p.floor + 0.6, 1.2);
          if (f === null || capAt(S, gx(a), gz(b), f + 0.3, f + 1.2) !== null) continue;
          q = yield* outline(S, gx(a), gz(b), f);
          if (!q) continue;
          q.shape = yield* shaping(q.cells);
          q.height = q.top - f; q.floor = f;
        }
        if ((yield* this.taken(q)) || (this.loose && S.loose(q, q.top))) continue;
        for (const c of q.cells.values()) tried.add(key(c.i, c.j), q.top, 0.2);
        if (q.kind === 'capped' && q.shape.area >= 0.06 && q.shape.area < 0.4 && q.height >= 0.3 && q.height <= 1.2) {
          const r = roomAt(spec, x, z, q.floor, p.level);
          if ((r?.room.id ?? '') === p.roomId && Math.abs(q.floor - p.floor) < 0.5) { q.hops = (p.hops ?? 0) + 1; this.spread(this.claim(q, { level: p.level })); }
          continue;
        }
        if (p.furniture || Math.abs(q.height - p.height) > 0.2 || Math.abs(q.shape.depth - p.shape.depth) > 0.3 || q.shape.length < 0.3 || q.shape.area < 0.08) continue;
        if (Math.abs(q.shape.ux * p.shape.ux + q.shape.uz * p.shape.uz) < 0.7 && q.shape.length > 1.2) continue;
        if (Math.abs(q.shape.area - p.shape.area) > Math.max(p.shape.area * 0.6, 0.08) && (q.shape.area < 1.5 || p.shape.area < 1.5) && !(q.raked && q.shape.area < 12 && q.shape.depth <= 1.3)) continue;
        q.hops = (p.hops ?? 0) + 1;
        const r = roomAt(spec, x, z, q.floor, p.level);
        if ((r?.room.id ?? '') !== p.roomId || (STAGE.test(r?.room.kind ?? '') && q.shape.area > 2)) continue;
        this.spread(this.claim(q, { level: p.level }));
      }
    }
  }
  *furniture({ f, h, x, y, z }) {
    if (this.owner(gi(x), gj(z), y + h)) return;
    let p = yield* capped(this.S, x, z, y + h);
    if (p) p.shape = yield* shaping(p.cells);
    if (!p || p.shape.depth > 1.3) { const w = yield* strip(this.S, x, z, y + h); if (w) { p = w; p.shape = yield* shaping(w.cells); } }
    if (!p || p.shape.depth > 1.8 || p.shape.area < 0.08 || (yield* this.taken(p))) return;
    this.claim(Object.assign(p, { height: h, floor: y, furniture: f.asset }), f);
  }
  *rows(j) {
    if (!this.pieces.some((p) => !p.gone && !p.desk && p.roomId === j.r.room.id)) return;
    for (const q of yield* strayRows(this.S, this.spec, this, this.seats, false, j.r)) if (!(yield* this.taken(q))) this.stray(q);
  }
  *desks({ l, r, box }) {
    const { S, spec } = this, [ox, oy, oz] = spec.origin, tried = (this.desked ??= new Set());
    let n0 = 0;
    for (let x = box[0] + 0.1; x < box[3]; x += 0.25) for (let z = box[2] + 0.1; z < box[5]; z += 0.25) {
      if (++n0 % 3 === 0) yield;
      const a = gi(x), b = gj(z), c = S.col(gx(a), gz(b));
      for (let n = 0; n < c.length; n++) {
        const [t, ok] = c[n];
        if (!ok || t < box[1] + 0.6 || t > box[4] + 1.4) continue;
        const k = key(a, b) * 1000 + Math.round(t * 10);
        if (tried.has(k) || this.owner(a, b, t) || c.some(([h, f]) => f && h > t + 0.08 && h < t + 1.5)) continue;
        if (!inPoly(r.room.polygon, x + ox, z + oz)) break;
        if (this.tiered.get(key(a, b))?.some((y) => Math.abs(y - t) < 0.3)) continue;
        if (S.wide.has(key(a, b), t, 0.05)) continue;
        if (t < box[1] + 1.1 && capAt(S, gx(a), gz(b), t - 1.45, t - 0.55) === null && capAt(S, gx(a) + 0.8, gz(b), t - 1.45, t - 0.55) === null && capAt(S, gx(a) - 0.8, gz(b), t - 1.45, t - 0.55) === null && capAt(S, gx(a), gz(b) + 0.8, t - 1.45, t - 0.55) === null && capAt(S, gx(a), gz(b) - 0.8, t - 1.45, t - 0.55) === null) continue;
        const flat = (u, v) => capAt(S, x + u, z + v, t - 0.08, t + 0.08) !== null;
        if (flat(0.9, 0) && flat(-0.9, 0) && flat(0, 0.9) && flat(0, -0.9) && flat(0.6, 0.6) && flat(-0.6, -0.6)) continue;
        const q = yield* capped(S, gx(a), gz(b), t);
        if (!q) continue;
        for (const e of q.cells.values()) tried.add(key(e.i, e.j) * 1000 + Math.round(e.y * 10));
        q.shape = yield* shaping(q.cells);
        if (q.shape.depth < 0.35 || q.shape.depth > 1.5 || q.shape.area < 0.25 || q.shape.area > 10) continue;
        const side = sides(S, q);
        if (side.height < 0.6 || side.height > 1.4 || side.drop < 0.35 || side.rise > 0.25) continue;
        if (yield* this.taken(q)) continue;
        if (!(yield* this.deskLike(q, t - side.height, l))) continue;
        Object.assign(q, { height: side.height, floor: t - side.height, furniture: 'desk', desk: true });
        this.claim(q, { level: l.level });
        yield;
      }
    }
  }
  *besideDesk(i, j, h, f, seen) {
    const S = this.S, k = key(i, j), had = seen.get(k)?.find((q) => Math.abs(q.h - h) < 0.08);
    if (had) return had.yes;
    if (h - f < 0.55 || this.tiered.get(k)?.some((y) => Math.abs(y - h) < 0.5) || S.walked.get(k)?.some((y) => Math.abs(y - h) < 0.5)) return false;
    const q = yield* capped(S, gx(i), gz(j), h);
    if (!q) { push(seen, k, { h, yes: false }); return false; }
    q.shape = yield* shaping(q.cells);
    const side = sides(S, q);
    let low = 0;
    for (const [, , y, a, b] of q.edge) {
      const g = under(S, gx(a), gz(b), y - 0.08, 1.5);
      if (g !== null && g > f + 0.1 && g < f + 0.5) low++;
    }
    const yes = q.shape.depth <= 1.5 && q.shape.area <= 10 && side.drop >= 0.35 && h - side.height >= f - 0.15 && side.height >= 0.55 && low <= q.edge.length * 0.1 && !S.loose?.(q, h) && !S.needed?.(q, h);
    for (const c of q.cells.values()) push(seen, key(c.i, c.j), { h: c.y, yes });
    return yes;
  }
  *deskLike(q, f, l, table = false) {
    const { S, spec } = this, [ox, oy, oz] = spec.origin, t = q.top;
    let n = 0, walk = 0, step = 0, edge = 0, level = null;
    const stepped = [];
    for (const [i, j, , a, b] of q.edge) {
      const x = gx(a), z = gz(b), u = a - i, v = b - j;
      edge++;
      if (edge % 8 === 0) yield;
      for (let d = 0; d < 4; d++) {
        const h = under(S, x + u * d * 0.15, z + v * d * 0.15, t - 0.08, 1);
        if (h !== null && h > t - CLIMB && !this.owner(gi(x + u * d * 0.15), gj(z + v * d * 0.15), h)) { step++; stepped.push([x, z, u, v]); break; }
      }
      const w = under(S, x + u * 0.4, z + v * 0.4, f + 0.15, 0.3);
      if (w !== null && !S.walled(x, z, x + u * 0.6, z + v * 0.6, w) && capAt(S, x + u * 0.4, z + v * 0.4, w + 0.1, w + 1.7) === null) walk++;
    }
    if (!edge || walk < edge * 0.1) return false;
    if (step > edge * 0.2) {
      const seen = new Map();
      for (const [x, z, u, v] of stepped) {
        let real = false, furniture = false;
        for (let d = 0; d < 4 && !real; d++) {
          const a = gi(x + u * d * 0.15), b = gj(z + v * d * 0.15), h = under(S, x + u * d * 0.15, z + v * d * 0.15, t - 0.08, 1);
          if (h === null || h <= t - CLIMB || this.owner(a, b, h)) continue;
          const k = capAt(S, gx(a), gz(b), h - 0.08, h + 0.08);
          if (k === null) continue;
          real = !(yield* this.besideDesk(a, b, k, f, seen));
          furniture ||= !real;
        }
        if (furniture && !real) step--;
      }
      if (step > edge * 0.2) return false;
    }
    const b = boxOf(q);
    for (const s of this.seats) if (s.x >= b[0] - 0.1 && s.x <= b[3] + 0.1 && s.z >= b[2] - 0.1 && s.z <= b[5] + 0.1 && (s.walkable || TIER.test(s.label ?? '')) && q.cells.has(key(gi(s.x), gj(s.z))) && Math.abs(s.cushion - t) < 1) return false;
    for (const g of spec.furniture ?? []) if ((WALKABLE.test(g.asset) || isWalkable(g)) && q.cells.has(key(gi(g.at[0] - ox), gj(g.at[1] - oz))) && Math.abs(g.y - oy - f) < 1.5 && !/rug|carpet|mat/i.test(g.asset)) return false;
    for (const c of q.cells.values()) {
      if (n++ % 8) continue;
      const x = gx(c.i), z = gz(c.j), r = roomAt(spec, x, z, f, l.level);
      if (table ? r && NO_TABLES.test(`${r.room.name} ${r.room.kind}`) : !r || !deskRoom(r)) {
        if (!this.flat || !r || !(table ? flatTables(r) : flatDesks(r)) || !(level ??= onFlat(S, q, t))) return false;
      }
      if (this.tiered.get(key(c.i, c.j))?.some((y) => Math.abs(y - c.y) < 0.5)) return false;
    }
    for (const s of [...spec.stairs, ...(spec.steps ?? [])]) {
      if (s.well && t > Math.min(s.at.y, s.to.y) - oy + 0.2 && t < Math.max(s.at.y, s.to.y) - oy + 0.5) {
        for (const c of q.cells.values()) if (inPoly(s.well, gx(c.i) + ox, gz(c.j) + oz)) return false;
      }
      for (const e of [s.at, s.to]) if (Math.abs(e.y - oy - t) < 0.5 && Math.hypot(e.at[0] - ox - gx(q.edge[0][0]), e.at[1] - oz - gz(q.edge[0][1])) < 1) return false;
    }
    return true;
  }
  *arrived(box) {
    const reach = 3, hit = (b) => overlaps(b, box, 0.6);
    if (this.running) { this.job.done = false; this.running = null; }
    this.resting = false;
    yield* this.S.forget([box[0] - reach, box[2] - reach, box[3] + reach, box[5] + reach]);
    if (this.desked) this.desked = new Set();
    if (this.circled) this.circled = new Set();
    for (const m of [this.tried.m, this.tiered, this.S.walked]) {
      let n = 0;
      for (const [k, l] of m) {
        const x = gx(Math.floor(k / 40000) - 20000), z = gz((k % 40000) - 20000);
        if (x >= box[0] - reach && x <= box[3] + reach && z >= box[2] - reach && z <= box[5] + reach) {
          const left = (typeof l === 'number' ? [l] : l).filter((y) => y < box[1] - reach || y > box[4] + reach);
          if (left.length) m.set(k, left); else m.delete(k);
        }
        if (++n % 500 === 0) yield;
      }
    }
    const lost = new Set();
    for (const p of this.pieces) {
      if (p.gone || !hit(p.box)) continue;
      p.gone = true; this.alive--;
      for (const s of p.seats) lost.add(s);
      let n = 0;
      for (const k of p.cells.keys()) {
        const left = this.owned.get(k).filter((o) => o.id !== p.id);
        if (left.length) this.owned.set(k, left); else this.owned.delete(k);
        if (++n % 200 === 0) yield;
      }
      this.gone?.(p);
      yield;
    }
    const again = (j) => overlaps(j.box ?? [j.x, j.y, j.z, j.x, j.y + HIGHEST, j.z], box, reach);
    this.tiers = this.tiers.filter((s) => !again({ x: s.x, y: s.floor, z: s.z }));
    this.jobs = this.jobs.filter((j) => j.kind !== 'table' && (j.kind !== 'row' || !j.p.gone));
    for (const j of this.jobs) {
      if (!again(j) && !lost.has(j.s)) continue;
      if (j.kind === 'seat') {
        const o = this.owner(gi(j.x), gj(j.z), j.s.cushion);
        if (o) continue;
        j.s.seen = false; j.s.raised = undefined; j.s.bare = false; j.s.table = undefined;
      }
      j.done = false;
    }
    this.todo = this.jobs.filter((j) => !j.done);
    this.cursor = 0; this.order = null;
  }
}

export function* findingSeats(S, spec, lib, seats, found) {
  const K = new SeatFinder(S, spec, lib, seats, found);
  yield* K.run();
  return K;
}

export function done(g) { for (;;) { const r = g.next(); if (r.done) return r.value; } }

function rowLike(S, p) {
  if (p.shape.length < 2 || p.shape.depth < 0.3 || p.shape.depth > 0.8) return false;
  if (p.kind === 'outline') return p.height >= 0.6 && p.height <= 1.3;
  const side = sides(S, p);
  if (side.drop < 0.75 || side.height < 0.4 || side.height > 1.3) return false;
  p.height = side.height; p.floor = p.top - side.height;
  return true;
}

export function* strayRows(S, spec, K, seats, alone = false, only = null) {
  const [ox, oy, oz] = spec.origin, out = [], tried = new Set();
  const declared = seats.filter((s) => s.walkable);
  const halls = new Set(K.pieces.filter((p) => !p.gone && !p.desk).map((p) => p.roomId));
  for (const l of spec.levels) for (const r of l.rooms) {
    if (only && r !== only) continue;
    if (!ROWS.test(`${r.room.name} ${r.room.kind}`) || STAGE.test(r.room.kind ?? '') || /lobby|foyer|stair|corridor|passage|stage|amphi|tier/i.test(`${r.room.name} ${r.room.kind}`)) continue;
    if (!alone && !halls.has(r.room.id)) continue;
    const x0 = r.box.x0 - ox, x1 = r.box.x1 - ox, z0 = r.box.z0 - oz, z1 = r.box.z1 - oz, lo = Math.min(r.y, l.low ?? r.y) - oy - 1, hi = r.y + Math.min(r.h, 8) - oy;
    const rows = [];
    let n0 = 0;
    for (let x = x0 + 0.2; x < x1; x += 0.4) {
      for (let z = z0 + 0.2; z < z1; z += 0.4) {
        if (++n0 % 3 === 0) yield;
        const a = gi(x), b = gj(z), u = Math.floor(x / 0.4), v = Math.floor(z / 0.4), g = key(u, v) * 1000;
        if (!inPoly(r.room.polygon, x + ox, z + oz)) continue;
        const c = S.col(gx(a), gz(b));
        for (let n = 0; n < c.length; n++) {
          const [f, ok] = c[n];
          if (!ok || f < lo || f > hi) continue;
          const k = g + Math.round(f * 3);
          if (tried.has(k) || K.owner(a, b, f)) continue;
          let q = null;
          const t = capAt(S, gx(a), gz(b), f + 0.4, f + 1.3);
          if (t !== null) {
            if (K.owner(a, b, t)) continue;
            q = yield* capped(S, gx(a), gz(b), t);
            if (q) q.shape = yield* shaping(q.cells);
            if (!q || q.shape.depth > 0.8) continue;
          } else {
            q = yield* outline(S, gx(a), gz(b), f);
            if (!q) continue;
            q.shape = yield* shaping(q.cells);
            q.height = q.top - f; q.floor = f;
          }
          const h = Math.round(f * 3);
          for (const e of q.cells.values()) {
            const w = key(Math.floor(gx(e.i) / 0.4), Math.floor(gz(e.j) / 0.4)) * 1000 + h;
            if (tried.has(w)) continue;
            for (let m = -2; m <= 4; m++) tried.add(w + m);
          }
          if (!rowLike(S, q) || [...q.cells.values()].some((e) => K.owner(e.i, e.j, e.y))) continue;
          if (declared.some((s) => q.cells.has(key(gi(s.x), gj(s.z))) && Math.abs(s.cushion - q.top) < 0.8)) continue;
          if (K.tiered.get(key(a, b))?.some((y) => Math.abs(y - q.top) < 0.3) || S.walked.get(key(a, b))?.some((y) => Math.abs(y - q.top) < 0.3)) continue;
          const mid = [...q.cells.values()][q.cells.size >> 1];
          if (q.kind === 'capped' && tier(S, q, { x: gx(mid.i), z: gz(mid.j), cushion: q.top, yaw: Math.atan2(q.shape.uz, -q.shape.ux), label: '' }, q.top)) continue;
          q.level = l.level; q.room = r.room.name || r.room.kind; q.roomId = r.room.id; q.seats = [];
          rows.push(q);
        }
      }
    }
    const rim = (p) => {
      if (p.rim) return p.rim;
      p.rim = new Set();
      for (let e = 0; e < p.edge.length; e += 3) p.rim.add(key(Math.floor(p.edge[e][0] / 5), Math.floor(p.edge[e][1] / 5)));
      return p.rim;
    };
    const near = (p, q) => {
      if (p === q || p.kind !== q.kind || Math.abs(p.height - q.height) > 0.25 || Math.abs(p.shape.ux * q.shape.ux + p.shape.uz * q.shape.uz) < 0.85) return false;
      if (!overlaps(p.box ??= boxOf(p), q.box ??= boxOf(q), 1.6)) return false;
      const o = rim(q);
      for (const k of rim(p)) for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) if (o.has(k + a * 40000 + b)) return true;
      return false;
    };
    const known = K.pieces.filter((p) => !p.gone && !p.desk && p.roomId === r.room.id && p.shape.length >= 1.5);
    for (const p of rows) {
      let n = 0;
      for (const q of rows) if (near(p, q) && ++n >= 2) break;
      for (const q of known) if (n < 2 && near(p, q)) n++;
      if (n >= 2) out.push(p);
      yield;
    }
  }
  return out;
}

const NO_LONE = /stage|platform|podium|stair|steps|ramp|amphi|tier|terrace|bleacher|grandstand|kitchen|bath|restroom|toilet|shower|storage|closet|mechanical|loading|pool|rink|bedroom|\bbar\b|servery|serving/i;
const LONE_ROOMS = /lobby|foyer|corridor|hall|lounge|gallery|atrium|vestibule|waiting|commons|reading|librar|study|class|lecture|auditor|theat|museum|exhibit|living|office|seminar|meeting|conference|chapel|sanctuary|nave|walkway|aisle|passage|concourse|rotunda|mezzanine|reception|entry|entrance|seating|balcony|cinema|recital/i;
export const loneRoom = (r) => LONE_ROOMS.test(`${r.room.name} ${r.room.kind}`) && !NO_LONE.test(`${r.room.name} ${r.room.kind}`) && !/^(elevator|lift)$/i.test(r.room.kind ?? '');
const NO_LONE_USE = /kitchen|bath|restroom|toilet|shower|storage|closet|mechanical|loading|pool|rink|bedroom|\bbar\b|servery|serving/i;
const flatLone = (r) => LONE_ROOMS.test(`${r.room.name} ${r.room.kind}`) && !NO_LONE_USE.test(`${r.room.name} ${r.room.kind}`) && flatRoom(r.room.name, r.room.kind);

function loneLike(S, q, f) {
  if (q.shape.length < 0.9 || q.shape.length > 4 || q.shape.depth < 0.3 || q.shape.depth > 0.85 || q.shape.length < q.shape.depth * 1.6) return false;
  if (q.kind === 'outline') return q.height >= 0.35 && q.height <= 0.6;
  const side = sides(S, q);
  if (side.height < 0.35 || side.height > 0.55 || side.drop < 0.45 || side.rise > 0.1) return false;
  q.height = side.height; q.floor = q.top - side.height;
  return Math.abs(q.floor - f) < 0.15;
}

export function* loneSeats(S, spec, K, seats) {
  const [ox, oy, oz] = spec.origin, out = [], tried = new Set();
  const declared = seats.filter((s) => s.walkable || TIER.test(s.label ?? ''));
  for (const l of spec.levels) for (const r of l.rooms) {
    const level = !loneRoom(r);
    if (level && (showcase(spec) || !flatLone(r))) continue;
    const x0 = r.box.x0 - ox, x1 = r.box.x1 - ox, z0 = r.box.z0 - oz, z1 = r.box.z1 - oz, lo = Math.min(r.y, l.low ?? r.y) - oy - 0.5, hi = r.y + Math.min(r.h, 3) - oy;
    for (let x = x0 + 0.1; x < x1; x += 0.25) for (let z = z0 + 0.1; z < z1; z += 0.25) {
      const a = gi(x), b = gj(z), c = S.col(gx(a), gz(b));
      if (!inPoly(r.room.polygon, x + ox, z + oz)) continue;
      for (let n = 0; n < c.length; n++) {
        const [f, ok] = c[n];
        if (!ok || f < lo || f > hi) continue;
        const k = key(a, b) * 1000 + Math.round(f * 3);
        if (tried.has(k) || K.owner(a, b, f)) continue;
        const t = capAt(S, gx(a), gz(b), f + 0.35, f + 0.6);
        let q = null;
        if (t !== null) {
          if (K.owner(a, b, t) || c.some(([h, g]) => g && h > t + 0.08 && h < t + 1.2)) continue;
          q = yield* capped(S, gx(a), gz(b), t);
          if (!q) continue;
        } else {
          if (capAt(S, gx(a), gz(b), f + 0.1, f + 1.5) !== null) continue;
          q = yield* outline(S, gx(a), gz(b), f);
          if (!q) continue;
          q.height = q.top - f; q.floor = f;
        }
        for (const e of q.cells.values()) for (let m = -1; m <= 3; m++) tried.add(key(e.i, e.j) * 1000 + Math.round(f * 3) + m);
        q.shape = yield* shaping(q.cells);
        if (!loneLike(S, q, f)) continue;
        if ([...q.cells.values()].some((e) => K.owner(e.i, e.j, e.y) || K.tiered.get(key(e.i, e.j))?.some((y) => Math.abs(y - e.y) < 0.6) || S.walked.get(key(e.i, e.j))?.some((y) => Math.abs(y - e.y) < 0.6))) continue;
        if (declared.some((s) => q.cells.has(key(gi(s.x), gj(s.z))) && Math.abs(s.cushion - q.top) < 1)) continue;
        const l2 = [...q.cells.values()], mid = l2[l2.length >> 1], x2 = gx(mid.i), z2 = gz(mid.j), at = roomAt(spec, x2, z2, q.floor, l.level);
        if (!at || (!loneRoom(at) && !(level && flatLone(at))) || (level && q.kind === 'capped' && !onFlat(S, q, q.top))) continue;
        if ((spec.furniture ?? []).some((g) => !SEATING.test(g.asset) && q.cells.has(key(gi(g.at[0] - ox), gj(g.at[1] - oz))) && Math.abs(g.y - oy - q.floor) < 1)) continue;
        if (S.needed?.(q, q.top) || !loneEdge(S, q, spec)) continue;
        if (q.kind === 'capped' && [1, -1].some((g) => tier(S, q, { x: x2, z: z2, cushion: q.top, yaw: Math.atan2(q.shape.uz * g, -q.shape.ux * g), label: '' }, q.top) && stepped(S, q, g))) continue;
        Object.assign(q, { level: l.level, room: at.room.name || at.room.kind, roomId: at.room.id, seats: [], lone: true, at: [x2, q.top, z2] });
        out.push(q);
      }
    }
  }
  return out;
}

function stepped(S, q, g) {
  const nx = -q.shape.uz * g, nz = q.shape.ux * g;
  let n = 0;
  for (const [i, j, y] of q.edge) if (capAt(S, gx(i) + nx * 0.4, gz(j) + nz * 0.4, y + 0.1, y + 0.6) !== null && capAt(S, gx(i) + nx * 0.9, gz(j) + nz * 0.9, y + 0.05, y + 0.7) !== null) n++;
  return n > q.edge.length * 0.15;
}

function loneEdge(S, q, spec) {
  const [ox, oy, oz] = spec.origin;
  let steps = 0, tables = 0;
  for (const [i, j, , a, b] of q.edge) {
    const u = a - i, v = b - j;
    for (const d of [0.1, 0.3, 0.5]) {
      const h = under(S, gx(a) + u * d, gz(b) + v * d, q.top - 0.08, 1);
      if (h !== null && h > q.floor + 0.1 && h < q.top - 0.08) { steps++; break; }
    }
    if (capAt(S, gx(a) + u * 0.3, gz(b) + v * 0.3, q.floor + 0.65, q.floor + 1.2) !== null && !S.walled(gx(i), gz(j), gx(a) + u * 0.3, gz(b) + v * 0.3, q.floor + 1)) tables++;
  }
  if (steps > q.edge.length * 0.2 || tables > q.edge.length * 0.2) return false;
  for (const s of [...spec.stairs, ...(spec.steps ?? [])]) {
    if (s.well && q.top > Math.min(s.at.y, s.to.y) - oy && q.floor < Math.max(s.at.y, s.to.y) - oy + 0.3) for (const c of q.cells.values()) if (inPoly(s.well, gx(c.i) + ox, gz(c.j) + oz)) return false;
  }
  return true;
}

export function seatColliders(S, spec, lib, seats) {
  const g = findingSeats(S, spec, lib, seats);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

const byY = (a, b) => a[0] - b[0] || a[1] - b[1];

export class Soup extends Collision {
  constructor(v, idx) {
    super([], []);
    this.use(0); this.view = null;
    this.T = new Float32Array(Math.max(900, (idx?.length ?? 0) * 3)); this.N = new Float32Array(this.T.length / 9);
    this.n = 0; this.W = new Walls();
    if (v) done(this.add(v, idx, [0, 0, 0]));
  }
  *add(v, idx, o0) {
    const n = (idx.length / 3) | 0, box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
    if ((this.n + n) * 9 > this.T.length) {
      const T = new Float32Array(Math.max((this.n + n) * 9, this.T.length * 2)), N = new Float32Array(Math.ceil(T.length / 9));
      T.set(this.T.subarray(0, this.n * 9)); N.set(this.N.subarray(0, this.n));
      this.T = T; this.N = N;
      yield;
    }
    const T = this.T, N = this.N;
    for (let k0 = 0; k0 < n; k0++) {
      const t = this.n++, o = t * 9;
      if (k0 % 50 === 49) yield;
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) {
        const q = (T[o + k * 3 + c] = v[idx[k0 * 3 + k] * 3 + c] - o0[c]);
        if (q < box[c]) box[c] = q; if (q > box[c + 3]) box[c + 3] = q;
      }
      const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], wx = T[o + 6] - T[o], wy = T[o + 7] - T[o + 1], wz = T[o + 8] - T[o + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) continue;
      N[t] = Math.abs(ny) / l;
      const x0 = Math.floor(Math.min(T[o], T[o + 3], T[o + 6])), x1 = Math.floor(Math.max(T[o], T[o + 3], T[o + 6])), z0 = Math.floor(Math.min(T[o + 2], T[o + 5], T[o + 8])), z1 = Math.floor(Math.max(T[o + 2], T[o + 5], T[o + 8]));
      if (N[t] < 0.5) this.W.add(T, o, N[t], null);
      for (let a = x0; a <= x1; a++) {
        for (let b = z0; b <= z1; b++) push(this.cells, key(a, b), t);
        if ((a - x0) % 4 === 3 && z1 - z0 > 10) yield;
      }
    }
    this.view = null;
    return box;
  }
  walks() {
    if (!this.view) this.view = Object.assign(new Collision([], []), { T: this.T, N: this.N, cells: this.cells });
    return this.view;
  }
  walksApart() { return Object.assign(new Collision([], []), { T: this.T, N: this.N, cells: this.cells }); }
  column(x, z) {
    const list = this.cells.get(key(Math.floor(x), Math.floor(z))) ?? [], T = this.T, out = [];
    for (const t of list) {
      const o = t * 9, ax = T[o], az = T[o + 2], bx = T[o + 3] - ax, bz = T[o + 5] - az, cx = T[o + 6] - ax, cz = T[o + 8] - az;
      const d = bx * cz - bz * cx;
      if (Math.abs(d) < 1e-9) continue;
      const px = x - ax, pz = z - az, u = (px * cz - pz * cx) / d, w = (bx * pz - bz * px) / d;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      out.push([T[o + 1] + u * (T[o + 4] - T[o + 1]) + w * (T[o + 7] - T[o + 1]), this.N[t] >= this.t.ny]);
    }
    return out.length > 1 ? out.sort(byY) : out;
  }
}

export function* closedAround(S, x, z, f) {
  const i0 = gi(x), j0 = gj(z), cells = new Set([key(i0, j0)]), todo = [[i0, j0]];
  let low = 0, risers = 0, edge = 0;
  for (let n = 0; n < todo.length; n++) {
    if (n % 16 === 0) yield;
    if (cells.size > 3000) return null;
    const [i, j] = todo[n];
    for (let d = 0; d < 4; d++) {
      const a = i + DIRS[d][0], b = j + DIRS[d][1], k = key(a, b);
      if (cells.has(k)) continue;
      const w = S.W.across(gx(i), gz(j), gx(a), gz(b), f + 0.2, f + 3.5).sort((p, q) => p.lo - q.lo);
      let top = -Infinity;
      for (const q of w) if (q.lo <= Math.max(f + 0.35, top + 0.05)) top = Math.max(top, q.hi);
      if (top > f + 0.2) {
        edge++;
        if (top > f + 1.8) continue;
        const beyond = under(S, gx(a) + (a - i) * 0.05, gz(b) + (b - j) * 0.05, top + 0.1, 2);
        if (beyond !== null && beyond > top - 0.2) risers++; else low++;
        continue;
      }
      const h = under(S, gx(a), gz(b), f + 0.8, 1.8);
      if (h === null || capAt(S, gx(a), gz(b), h + 0.3, h + 1.2) !== null) { edge++; continue; }
      cells.add(k); todo.push([a, b]);
    }
  }
  return low >= Math.max(4, edge * 0.15) && risers <= edge * 0.25 ? cells : null;
}

export function openBench(S, spec, K, s) {
  if (s.walkable || TIER.test(s.label ?? '')) return null;
  const t = capAt(S, s.x, s.z, s.floor + LOWEST, s.floor + 0.8);
  if (t === null || t > s.cushion + 0.15) return null;
  const r = roomAt(spec, s.x, s.z, s.floor, s.level)?.room, name = `${r?.name ?? ''} ${r?.kind ?? ''}`;
  if (STAGE.test(r?.kind ?? '') || (!benchRoom(name) && (showcase(spec) || !flatRoom(r?.name, r?.kind)))) return null;
  const p = done(capped(S, s.x, s.z, t));
  if (!p) return null;
  p.shape = done(shaping(p.cells));
  if (p.shape.area < 0.08 || !alone(S, p, t) || S.loose?.(p, t) || S.needed?.(p, t)) return null;
  for (const c of p.cells.values()) if (K.owner(c.i, c.j, c.y)) return null;
  const side = sides(S, p);
  return Object.assign(p, { height: side.height, floor: t - side.height, level: s.level, bench: true });
}
export const capOf = (S, x, z, top, lim = 0, join = 0.08) => done(capped(S, x, z, top, lim, join));
export const outlineOf = (S, x, z, f, held) => done(outline(S, x, z, f, held));
export const shapeOf = (cells) => done(shaping(cells));
export const capBetween = capAt;
export const tierLike = tier;
export const steppedLike = stepped;
export const loneLikeTop = loneLike;
export { NO_LONE, STAGE, TIER, WALKABLE, SEATING };
