
export const STEP = 0.42, FLOOR_NY = Math.cos((50 * Math.PI) / 180);
const CLEAR = 0.22, HEAD = 1.6;
const BUCKET = 1;
export const ROW_GAP = 0.44, ROW_ROOM = 0.66;
const TRIES = [{ cell: 0.2, clear: CLEAR, ny: FLOOR_NY - 1e-3, reach: 1 }, { cell: 0.1, clear: 0.14, ny: 0.5, reach: 2 }];
export const tooNarrow = (w) => w < ROW_GAP;

const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const key = (i, j) => (i + 20000) * 40000 + (j + 20000);

export class Collision {
  constructor(v, idx) {
    const n = (idx.length / 3) | 0, T = (this.T = new Float32Array(n * 9)), N = (this.N = new Float32Array(n));
    this.cells = new Map(); this.tries = TRIES.map(() => ({ cols: new Map(), edges: new Map() })); this.t = TRIES[0];
    this.lo = [Infinity, Infinity, Infinity]; this.hi = [-Infinity, -Infinity, -Infinity];
    for (let t = 0; t < n; t++) {
      const o = t * 9;
      for (let k = 0; k < 3; k++) for (let c = 0; c < 3; c++) T[o + k * 3 + c] = v[idx[t * 3 + k] * 3 + c];
      const ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], wx = T[o + 6] - T[o], wy = T[o + 7] - T[o + 1], wz = T[o + 8] - T[o + 2];
      const nx = uy * wz - uz * wy, ny = uz * wx - ux * wz, nz = ux * wy - uy * wx, l = Math.hypot(nx, ny, nz);
      if (l < 1e-9) continue;
      N[t] = Math.abs(ny) / l;
      const x0 = Math.min(T[o], T[o + 3], T[o + 6]), x1 = Math.max(T[o], T[o + 3], T[o + 6]), z0 = Math.min(T[o + 2], T[o + 5], T[o + 8]), z1 = Math.max(T[o + 2], T[o + 5], T[o + 8]);
      for (let c = 0; c < 3; c++) { this.lo[c] = Math.min(this.lo[c], T[o + c], T[o + 3 + c], T[o + 6 + c]); this.hi[c] = Math.max(this.hi[c], T[o + c], T[o + 3 + c], T[o + 6 + c]); }
      for (let a = Math.floor(x0 / BUCKET); a <= Math.floor(x1 / BUCKET); a++) for (let b = Math.floor(z0 / BUCKET); b <= Math.floor(z1 / BUCKET); b++) {
        const k = key(a, b), l2 = this.cells.get(k);
        if (l2) l2.push(t); else this.cells.set(k, [t]);
      }
    }
  }

  use(n) { this.t = TRIES[n]; this.cols = this.tries[n].cols; this.edges = this.tries[n].edges; }

  column(x, z) {
    const list = this.cells.get(key(Math.floor(x / BUCKET), Math.floor(z / BUCKET))) ?? [], T = this.T, out = [];
    for (const t of list) {
      const o = t * 9, ax = T[o], az = T[o + 2], bx = T[o + 3] - ax, bz = T[o + 5] - az, cx = T[o + 6] - ax, cz = T[o + 8] - az;
      const d = bx * cz - bz * cx;
      if (Math.abs(d) < 1e-9) continue;
      const px = x - ax, pz = z - az, u = (px * cz - pz * cx) / d, w = (bx * pz - bz * px) / d;
      if (u < -1e-6 || w < -1e-6 || u + w > 1 + 1e-6) continue;
      out.push([T[o + 1] + u * (T[o + 4] - T[o + 1]) + w * (T[o + 7] - T[o + 1]), this.N[t] >= this.t.ny, t]);
    }
    return out.sort((a, b) => a[0] - b[0]);
  }
  floors(x, z) { return this.column(x, z).filter((q) => q[1]).map((q) => q[0]); }

  blocked(x, y, z, r = this.t.clear, lift = 0) { return this.hitBy(x, y, z, r, lift) >= 0; }

  hitBy(x, y, z, r = this.t.clear, lift = 0, all = null) {
    const T = this.T, y0 = y + STEP + 0.01 + lift, y1 = y + HEAD;
    for (let a = Math.floor((x - r) / BUCKET); a <= Math.floor((x + r) / BUCKET); a++) for (let b = Math.floor((z - r) / BUCKET); b <= Math.floor((z + r) / BUCKET); b++) {
      for (const t of this.cells.get(key(a, b)) ?? []) {
        const o = t * 9;
        if (Math.min(T[o + 1], T[o + 4], T[o + 7]) > y1 || Math.max(T[o + 1], T[o + 4], T[o + 7]) < y0) continue;
        if (Math.min(T[o], T[o + 3], T[o + 6]) > x + r || Math.max(T[o], T[o + 3], T[o + 6]) < x - r || Math.min(T[o + 2], T[o + 5], T[o + 8]) > z + r || Math.max(T[o + 2], T[o + 5], T[o + 8]) < z - r) continue;
        if (hits(T, o, x, z, y0, y1, r)) { if (!all) return t; all.push(t); }
      }
    }
    return -1;
  }

  at(i, j) {
    const k = key(i, j);
    let s = this.cols.get(k);
    if (s) return s;
    s = [];
    const x = cx(this, i), z = cz(this, j), col = this.column(x, z);
    for (let n = 0; n < col.length; n++) {
      if (!col[n][1]) continue;
      const y = col[n][0];
      if (this.only && !this.only(col, n)) continue;
      let free = true;
      for (let m = n + 1; m < col.length && col[m][0] < y + HEAD; m++) {
        if (col[m][0] - y < 0.03) continue;
        if (col[m][0] - y <= STEP ? col[m][1] || col.slice(m).some((q) => q[1] && q[0] - y <= STEP) : true) { free = false; break; }
      }
      if (!free || (s.length && y - s[s.length - 1] < 0.03)) continue;
      if (this.rows && this.rows(x, y, z)) continue;
      if (this.blocked(x, y, z)) {
        let lift = 0;
        for (const [a, b] of DIRS) for (const v of this.floors(x + a * 0.25, z + b * 0.25)) if (v > y && v - y <= STEP) lift = Math.max(lift, v - y);
        if (!lift || this.blocked(x, y, z, this.t.clear, lift)) continue;
      }
      s.push(y);
    }
    this.cols.set(k, s);
    return s;
  }

  crosses(ax, ay, az, bx, by, bz) { return this.crossedBy(ax, ay, az, bx, by, bz) >= 0; }

  crossedBy(ax, ay, az, bx, by, bz) {
    const T = this.T, dx = bx - ax, dy = by - ay, dz = bz - az;
    for (let a = Math.floor(Math.min(ax, bx) / BUCKET); a <= Math.floor(Math.max(ax, bx) / BUCKET); a++) for (let b = Math.floor(Math.min(az, bz) / BUCKET); b <= Math.floor(Math.max(az, bz) / BUCKET); b++) {
      for (const t of this.cells.get(key(a, b)) ?? []) {
        const o = t * 9, ux = T[o + 3] - T[o], uy = T[o + 4] - T[o + 1], uz = T[o + 5] - T[o + 2], vx = T[o + 6] - T[o], vy = T[o + 7] - T[o + 1], vz = T[o + 8] - T[o + 2];
        const px = dy * vz - dz * vy, py = dz * vx - dx * vz, pz = dx * vy - dy * vx, det = ux * px + uy * py + uz * pz;
        if (Math.abs(det) < 1e-10) continue;
        const sx = ax - T[o], sy = ay - T[o + 1], sz = az - T[o + 2], u = (sx * px + sy * py + sz * pz) / det;
        if (u < 0 || u > 1) continue;
        const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, v = (dx * qx + dy * qy + dz * qz) / det;
        if (v < 0 || u + v > 1) continue;
        const d = (vx * qx + vy * qy + vz * qz) / det;
        if (d >= 0 && d <= 1) return t;
      }
    }
    return -1;
  }
}

const cx = (C, i) => (i + 0.5) * C.t.cell + 0.0137, cz = (C, j) => (j + 0.5) * C.t.cell + 0.0113;
const ci = (C, x) => Math.floor((x - 0.0137) / C.t.cell), cj = (C, z) => Math.floor((z - 0.0113) / C.t.cell);

function hits(T, o, x, z, y0, y1, r) {
  let p = [[T[o] - x, T[o + 1], T[o + 2] - z], [T[o + 3] - x, T[o + 4], T[o + 5] - z], [T[o + 6] - x, T[o + 7], T[o + 8] - z]];
  for (const [h, s] of [[y0, 1], [y1, -1]]) {
    const q = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], da = (a[1] - h) * s, db = (b[1] - h) * s;
      if (da >= 0) q.push(a);
      if ((da >= 0) !== (db >= 0)) { const t = da / (da - db); q.push([a[0] + (b[0] - a[0]) * t, h, a[2] + (b[2] - a[2]) * t]); }
    }
    if (!q.length) return false;
    p = q;
  }
  let pos = false, neg = false;
  for (let i = 0; i < p.length; i++) {
    const a = p[i], b = p[(i + 1) % p.length], ux = b[0] - a[0], uz = b[2] - a[2], l = ux * ux + uz * uz;
    const t = l > 1e-12 ? Math.max(0, Math.min(1, -(a[0] * ux + a[2] * uz) / l)) : 0;
    if ((a[0] + ux * t) ** 2 + (a[2] + uz * t) ** 2 < r * r) return true;
    const c = ux * -a[2] - uz * -a[0];
    if (c > 1e-9) pos = true; else if (c < -1e-9) neg = true;
  }
  return pos !== neg && p.length > 2;
}


function snap(C, a, reach = 1.5) {
  const g = snapping(C, a, reach);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

function* snapping(C, [x, y, z], reach = 1.5) {
  const i0 = ci(C, x), j0 = cj(C, z), R = Math.ceil(reach / C.t.cell);
  let best = null, bd = Infinity;
  for (let i = i0 - R; i <= i0 + R; i++) for (let j = j0 - R; j <= j0 + R; j++) {
    if (j === j0 - R) yield;
    const d = Math.hypot(cx(C, i) - x, cz(C, j) - z);
    if (d > reach || d >= bd) continue;
    const s = C.at(i, j);
    for (let k = 0; k < s.length; k++) {
      const dy = Math.abs(s[k] - y);
      if (dy > 0.8) continue;
      const w = d + dy;
      if (w < bd && !C.crosses(x, s[k] + 1, z, cx(C, i), s[k] + 1, cz(C, j))) { bd = w; best = [i, j, k]; }
    }
  }
  return best;
}

const nodeKey = (i, j, k) => key(i, j) * 64 + k;

function next(C, i, j, k) {
  const id = nodeKey(i, j, k);
  let out = C.edges.get(id);
  if (out) return out;
  out = [];
  const y = C.at(i, j)[k], x = cx(C, i), z = cz(C, j);
  for (const [a, b] of DIRS) for (let d = 1; d <= C.t.reach; d++) {
    const s = C.at(i + a * d, j + b * d);
    let best = -1;
    for (let m = 0; m < s.length; m++) if (Math.abs(s[m] - y) <= STEP + 0.01 && (best < 0 || Math.abs(s[m] - y) < Math.abs(s[best] - y))) best = m;
    if (best < 0) continue;
    const h = Math.max(y, s[best]), x2 = cx(C, i + a * d), z2 = cz(C, j + b * d);
    if (C.crosses(x, h + 0.6, z, x2, h + 0.6, z2) || C.crosses(x, h + 1.3, z, x2, h + 1.3, z2)) break;
    out.push([i + a * d, j + b * d, best]);
    break;
  }
  C.edges.set(id, out);
  return out;
}

class Heap {
  a = [];
  get size() { return this.a.length; }
  push(v) {
    const a = this.a;
    let i = a.push(v) - 1;
    while (i > 0) { const p = (i - 1) >> 1; if (a[p][0] <= v[0]) break; a[i] = a[p]; i = p; }
    a[i] = v;
  }
  pop() {
    const a = this.a, top = a[0], v = a.pop();
    if (a.length) {
      let i = 0;
      for (;;) {
        let c = i * 2 + 1;
        if (c >= a.length) break;
        if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++;
        if (a[c][0] >= v[0]) break;
        a[i] = a[c]; i = c;
      }
      a[i] = v;
    }
    return top;
  }
}

function* search(C, s, t, box, shut, most, exact = false, cost = null) {
  const ty = C.at(t[0], t[1])[t[2]], tx = cx(C, t[0]), tz = cz(C, t[1]), goal = nodeKey(...t);
  const h = (i, j, y) => Math.hypot(cx(C, i) - tx, cz(C, j) - tz) + Math.abs(y - ty) * 1.5;
  const Q = new Heap(), seen = new Map([[nodeKey(...s), 0]]), from = new Map();
  Q.push([h(s[0], s[1], C.at(s[0], s[1])[s[2]]), 0, s]);
  let best = s, bh = Infinity, n = 0;
  while (Q.size) {
    const [, g, q] = Q.pop(), id = nodeKey(...q), y = C.at(q[0], q[1])[q[2]];
    if (g > seen.get(id)) continue;
    if (id === goal || (!exact && Math.hypot(cx(C, q[0]) - tx, cz(C, q[1]) - tz) <= 0.5 && Math.abs(y - ty) <= STEP && !C.crosses(cx(C, q[0]), y + 1, cz(C, q[1]), tx, ty + 1, tz))) { const path = [q]; for (let k = from.get(id); k; k = from.get(nodeKey(...k))) path.push(k); return { ok: true, length: g, path }; }
    const d = h(q[0], q[1], y);
    if (d < bh) { bh = d; best = q; }
    if (++n > most) return { ok: false, best, cut: true };
    if (n % 4 === 0) yield;
    for (const o of next(C, ...q)) {
      const x = cx(C, o[0]), z = cz(C, o[1]), oy = C.at(o[0], o[1])[o[2]];
      if (x < box[0] || z < box[1] || x > box[2] || z > box[3] || (shut && shut(x, oy, z))) continue;
      const oid = nodeKey(...o), ng = g + Math.hypot(o[0] - q[0], o[1] - q[1]) * C.t.cell + (cost ? cost(x, oy, z) : 0);
      if (ng >= (seen.get(oid) ?? Infinity)) continue;
      seen.set(oid, ng); from.set(oid, q);
      Q.push([ng + h(o[0], o[1], oy), ng, o]);
    }
  }
  return { ok: false, best };
}

const spot = (C, q) => [cx(C, q[0]), C.at(q[0], q[1])[q[2]], cz(C, q[1])].map((v) => Math.round(v * 100) / 100);

export function walk(C, a, b, others = [], crossing = null, some = false, closed = null) {
  const g = walking(C, a, b, others, crossing, some, closed);
  for (;;) { const r = g.next(); if (r.done) return r.value; }
}

export function* walking(C, a, b, others = [], crossing = null, some = false, closed = null, cost = null) {
  C.use(0);
  const r = yield* attempt(C, a, b, others, crossing, 30, some, closed, cost);
  if (r.ok) return r;
  C.use(1);
  const f = yield* attempt(C, a, b, others, crossing, 15, some, closed, cost);
  C.use(0);
  return f.ok ? f : r;
}

function* attempt(C, a, b, others, crossing, wide, some, closed, cost) {
  const s = yield* snapping(C, a);
  if (!s) return { ok: false, why: 'no floor to stand on at its start', reached: a };
  let t;
  if (crossing) {
    const c = some ? passable(C, crossing) : crossable(C, crossing);
    if (c.why) return { ok: false, why: c.why, reached: b };
    t = c.at;
  } else t = yield* snapping(C, b);
  if (!t) return { ok: false, why: 'no floor to stand on at its end', reached: b };
  const lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]);
  const shut = others.length ? (x, y, z) => others.some((o) => Math.abs(y - o[1]) < 0.6 && Math.hypot(x - o[0], z - o[2]) < 1.2) : null;
  const around = (m) => [Math.min(a[0], b[0]) - m, Math.min(a[2], b[2]) - m, Math.max(a[0], b[0]) + m, Math.max(a[2], b[2]) + m];
  const limit = (x, y, z) => y < lo - 2.5 || y > hi + 2.5 || (shut ? shut(x, y, z) : false) || (closed ? closed(x, y, z) : false);
  const before = crossing ? (x, y, z) => ((x - b[0]) * crossing.dir[0] + (z - b[2]) * crossing.dir[1] > 0.05 && Math.abs(y - b[1]) < 1.5) || limit(x, y, z) : limit;
  let r = yield* search(C, s, t, around(12), before, 200000, !!crossing, cost);
  if (!r.ok) r = yield* search(C, s, t, around(wide), before, 400000, !!crossing, cost);
  if (r.ok) {
    const out = { ok: true, length: Math.round(r.length * 10) / 10, path: r.path.map((q) => spot(C, q)) };
    if (cost) out.cells = r.path.map((q) => [cx(C, q[0]), C.at(q[0], q[1])[q[2]], cz(C, q[1])]);
    return out;
  }
  const reached = spot(C, r.best), off = Math.abs(reached[1] - b[1]);
  const end = crossing ? 'the crossing' : 'its end';
  const why = off > STEP ? `the walk stops ${off.toFixed(1)} m ${reached[1] < b[1] ? 'below' : 'above'} ${end}` : `the walk stops ${Math.hypot(reached[0] - b[0], reached[2] - b[2]).toFixed(1)} m short of ${end}`;
  return { ok: false, why, reached };
}

function crossable(C, w) {
  const [x, y, z] = w.at, [dx, dz] = w.dir, p = (f, s) => [x + dx * f - dz * s, z + dz * f + dx * s];
  const floor = (f, s) => C.floors(...p(f, s)).reduce((m, v) => (Math.abs(v - y) < Math.abs(m - y) ? v : m), Infinity);
  for (const f of [-0.05, -0.15, -0.28]) {
    const v = floor(f, 0);
    if (Math.abs(v - y) > 0.1) return { why: v === Infinity ? 'no floor at the crossing' : `the floor at the crossing is ${Math.abs(v - y).toFixed(2)} m ${v < y ? 'below' : 'above'} arrive.y` };
  }
  const h = w.width / 2 - 0.1;
  for (let s = -h; s <= h + 1e-6; s += Math.max(0.1, (2 * h) / 12)) {
    const [ax, az] = p(-0.3, s), [bx, bz] = p(0.3, s);
    for (const up of [STEP + 0.05, 1, 1.6, w.height - 0.1]) if (C.crosses(ax, y + up, az, bx, y + up, bz)) return { why: 'the collision blocks the crossing' };
  }
  for (const f of [-0.15, 0.15]) {
    const [ax, az] = p(f, -h), [bx, bz] = p(f, h);
    if (C.crosses(ax, y + 1, az, bx, y + 1, bz) || C.crosses(ax, y + 1.6, az, bx, y + 1.6, bz)) return { why: 'the collision narrows the crossing' };
  }
  const [sx, sz] = p(-0.25, 0);
  let best = null, bd = Infinity;
  const R = Math.ceil(0.6 / C.t.cell);
  for (let i = ci(C, sx) - R; i <= ci(C, sx) + R; i++) for (let j = cj(C, sz) - R; j <= cj(C, sz) + R; j++) {
    const ux = cx(C, i) - x, uz = cz(C, j) - z, f = ux * dx + uz * dz, o = Math.abs(uz * dx - ux * dz), d = Math.hypot(cx(C, i) - sx, cz(C, j) - sz);
    if (f > 0 || f < -0.6 || o > h || d >= bd) continue;
    const s = C.at(i, j);
    s.forEach((v, k) => { if (Math.abs(v - y) <= 0.2 && d < bd) { bd = d; best = [i, j, k]; } });
  }
  return best ? { at: best } : { why: 'no room to stand at the crossing' };
}

function passable(C, w) {
  const [x, y, z] = w.at, [dx, dz] = w.dir, p = (f, s) => [x + dx * f - dz * s, z + dz * f + dx * s];
  const room = Math.max(0, w.width / 2 - C.t.clear), sides = [0];
  for (let s = 0.1; s <= room + 1e-6; s += 0.1) sides.push(s, -s);
  let why = 'no room to stand at the crossing';
  for (const s of sides) {
    const [ax, az] = p(-0.3, s), [bx, bz] = p(0.3, s);
    if ([STEP + 0.05, 1, 1.5].some((up) => C.crosses(ax, y + up, az, bx, y + up, bz)) || C.blocked(x - dz * s, y, z + dx * s) || C.blocked(bx, y, bz)) { why = 'the collision blocks the crossing'; continue; }
    const i = ci(C, ax), j = cj(C, az), k = C.at(i, j).findIndex((v) => Math.abs(v - y) <= 0.2);
    if (k >= 0) return { at: [i, j, k] };
  }
  return { why };
}

export function flightOf(path) {
  const a = path[0], b = path[path.length - 1], lo = Math.min(a[1], b[1]), hi = Math.max(a[1], b[1]), m = Math.min(1, (hi - lo) * 0.25);
  return path.filter((p) => p[1] > lo + m && p[1] < hi - m);
}

export function walkStart(C, a) {
  C.use(0);
  const s = snap(C, a);
  return s ? [cx(C, s[0]), C.at(s[0], s[1])[s[2]], cz(C, s[1])] : null;
}

export function walkView(C) {
  const v = Object.assign(new Collision([], []), { T: C.T, N: C.N, cells: C.cells, lo: C.lo, hi: C.hi });
  v.use(0);
  return v;
}
