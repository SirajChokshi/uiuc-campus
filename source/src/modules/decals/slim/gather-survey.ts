import type { BuildingShell, Cladding, ShellWindows } from '../../buildings/api.ts';
import type { Wall } from '../walls.ts';

const MASONRY = 1, OTHER = 2, OPENING = 3, BLOCKED = 4;
const CODES: Record<Cladding, number> = { brick: MASONRY, stone: MASONRY, concrete: MASONRY, render: MASONRY, boards: OTHER, panels: OTHER, trim: BLOCKED, none: BLOCKED };
const REACH = 14, CELL = 0.2;
const SLACK = 0.01;
const BATCH = 4500;

type MakeWall = new (x: number, z: number, nx: number, nz: number, s0: number, s1: number, y0: number, y1: number) => Wall;
interface Plane { x: number; z: number; nx: number; nz: number; area: number; a: number; b: number; c: number; d: number; faces: Faces }

const FS = 6;
class Faces {
  n = 0;
  k = new Int32Array(64);
  skin = new Uint8Array(64);
  g = new Float64Array(64 * FS);
  add(k: number, a: number, b: number, c: number, d: number, out: number, area: number, skin: boolean) {
    if (this.n === this.k.length) {
      const m = this.n * 2, K = new Int32Array(m), S = new Uint8Array(m), G = new Float64Array(m * FS);
      K.set(this.k); S.set(this.skin); G.set(this.g); this.k = K; this.skin = S; this.g = G;
    }
    const i = this.n++, o = i * FS, g = this.g;
    this.k[i] = k; this.skin[i] = skin ? 1 : 0;
    g[o] = a; g[o + 1] = b; g[o + 2] = c; g[o + 3] = d; g[o + 4] = out; g[o + 5] = area;
  }
}

const min3 = (a: number, b: number, c: number) => (a < b ? (a < c ? a : c) : b < c ? b : c);
const max3 = (a: number, b: number, c: number) => (a > b ? (a > c ? a : c) : b > c ? b : c);
const bin = (a: number) => Math.floor(((a + Math.PI) / (2 * Math.PI)) * 126) % 126;
const NONE: Plane[] = [];
const NO_FACES = new Faces();

function gather(sh: BuildingShell, from: number, to: number, top: number, planes: Map<number, Plane>) {
  const f = sh.vertices, n = sh.stride, idx = sh.index;
  let lastX = NaN, lastZ = NaN, h = 0, nx = 0, nz = 0, turn = NaN;
  for (let k = from; k < to; k += 3) {
    const v = idx[k], A = v * n, ny = f[A + 4];
    if (ny > 0.02 || ny < -0.02) continue;
    const B = idx[k + 1] * n, C = idx[k + 2] * n, ay = f[A + 1], by = f[B + 1], cy = f[C + 1];
    if (ay > top && by > top && cy > top) continue;
    const mx = f[A + 3], mz = f[A + 5];
    if (!Object.is(mx, lastX) || !Object.is(mz, lastZ)) { lastX = mx; lastZ = mz; h = Math.hypot(mx, mz); nx = mx / h; nz = mz / h; turn = NaN; }
    if (!(h >= 1e-3)) continue;
    const pa = f[A] * nz - f[A + 2] * nx, pb = f[B] * nz - f[B + 2] * nx, pc = f[C] * nz - f[C + 2] * nx;
    const area = Math.abs((pb - pa) * (cy - ay) - (pc - pa) * (by - ay)) / 2;
    if (area < 0.12 || CODES[sh.cladding(v)] === BLOCKED || sh.windows(v) === null) continue;
    if (turn !== turn) turn = Math.round(Math.atan2(nx, nz) * 300);
    const key = turn * 16777216 + Math.round((f[A] * nx + f[A + 2] * nz) * 30);
    const p = planes.get(key);
    if (p) p.area += area;
    else planes.set(key, { x: f[A], z: f[A + 2], nx, nz, area, a: Infinity, b: -Infinity, c: Infinity, d: -Infinity, faces: NO_FACES });
  }
}

interface Facing { big: Plane[]; offs: Float64Array; lists: (Plane[] | undefined)[]; buckets: Plane[][] }
function facing(F: Facing, k: number) {
  let l = F.lists[k];
  if (!l) { l = [...F.buckets[(k + 125) % 126], ...F.buckets[k], ...F.buckets[(k + 1) % 126]]; F.lists[k] = l = l.length ? l : NONE; }
  return l;
}

function collect(sh: BuildingShell, from: number, to: number, top: number, F: Facing) {
  const f = sh.vertices, n = sh.stride, idx = sh.index, offs = F.offs, big = F.big;
  let lastX = NaN, lastY = NaN, lastZ = NaN, h = 0, upright = false, list = NONE;
  for (let k = from; k < to; k += 3) {
    const v = idx[k], w = idx[k + 1], t = idx[k + 2], A = v * n, B = w * n, C = t * n;
    const ay = f[A + 1], by = f[B + 1], cy = f[C + 1];
    if ((ay > top && by > top && cy > top) || v === w) continue;
    const mx = f[A + 3], my = f[A + 4], mz = f[A + 5];
    if (!Object.is(mx, lastX) || my !== lastY || !Object.is(mz, lastZ)) {
      lastX = mx; lastY = my; lastZ = mz;
      h = Math.sqrt(mx * mx + mz * mz);
      const r = h - 0.7 * Math.sqrt(h * h + my * my);
      if (r < 1e-9 && r > -1e-9) { h = Math.hypot(mx, mz); upright = h > 0.7 * Math.hypot(h, my); } else upright = r > 0;
      list = upright ? facing(F, bin(Math.atan2(mx, mz))) : big;
    }
    if (list === NONE) continue;
    const ax = f[A], az = f[A + 2], bx = f[B], bz = f[B + 2], cx = f[C], cz = f[C + 2];
    const eb = Math.abs(bx - ax) + Math.abs(bz - az), ec = Math.abs(cx - ax) + Math.abs(cz - az), reach = (eb > ec ? eb : ec) + SLACK;
    if (!upright) {
      if (eb + ec < 0.3 - SLACK) continue;
      for (let j = 0, o = 0; j < big.length; j++, o += 3) {
        const q = ax * offs[o] + az * offs[o + 1] - offs[o + 2];
        if (q < 0.03 - reach || q > 0.6 + reach) continue;
        const p = big[j];
        const oa = (ax - p.x) * p.nx + (az - p.z) * p.nz, ob = (bx - p.x) * p.nx + (bz - p.z) * p.nz, oc = (cx - p.x) * p.nx + (cz - p.z) * p.nz;
        const far = max3(oa, ob, oc), deep = min3(oa, ob, oc);
        if (far < 0.03 || deep > 0.6) continue;
        const sa = (ax - p.x) * p.nz - (az - p.z) * p.nx, sb = (bx - p.x) * p.nz - (bz - p.z) * p.nx, sc = (cx - p.x) * p.nz - (cz - p.z) * p.nx;
        const a = min3(sa, sb, sc), b = max3(sa, sb, sc);
        if (b - a < 0.3) continue;
        p.faces.add(k, a, b, min3(ay, by, cy), max3(ay, by, cy), far, 0, false);
      }
      continue;
    }
    for (let j = 0; j < list.length; j++) {
      const p = list[j];
      const oa = (ax - p.x) * p.nx + (az - p.z) * p.nz;
      if (oa < -0.03 - reach || oa > 0.6 + reach) continue;
      const ob = (bx - p.x) * p.nx + (bz - p.z) * p.nz, oc = (cx - p.x) * p.nx + (cz - p.z) * p.nz;
      const far = max3(oa, ob, oc), deep = min3(oa, ob, oc);
      if (far < -0.03 || deep > 0.6 || far > 0.7) continue;
      const d = (mx * p.nx + mz * p.nz) / h;
      if (d < 0.99 - 1e-9 || (d < 0.99 + 1e-9 && (mx * p.nx + mz * p.nz) / Math.hypot(mx, mz) < 0.99)) continue;
      const sa = (ax - p.x) * p.nz - (az - p.z) * p.nx, sb = (bx - p.x) * p.nz - (bz - p.z) * p.nx, sc = (cx - p.x) * p.nz - (cz - p.z) * p.nx;
      const a = min3(sa, sb, sc), b = max3(sa, sb, sc), out = (oa + ob + oc) / 3, lo = min3(ay, by, cy), hi = max3(ay, by, cy);
      const area = Math.abs((sb - sa) * (cy - ay) - (sc - sa) * (by - ay)) / 2;
      const skin = Math.abs(out) < 0.025 && area > 0 && CODES[sh.cladding(v)] !== BLOCKED && sh.windows(v) !== null;
      p.faces.add(k, a, b, lo, hi, out, area, skin);
      if (skin) { p.a = Math.min(p.a, a); p.b = Math.max(p.b, b); p.c = Math.min(p.c, lo); p.d = Math.max(p.d, hi); }
    }
  }
}

export function* surveyWalls(Make: MakeWall, sh: BuildingShell, groundY: (x: number, z: number) => number, baseY: number): Generator<void, Wall[]> {
  const top = baseY + REACH + 3, planes = new Map<number, Plane>();
  for (let k = sh.start; k < sh.end; k += BATCH) { gather(sh, k, Math.min(sh.end, k + BATCH), top, planes); yield; }
  const big: Plane[] = [];
  for (const p of [...planes.values()].sort((u, v) => v.area - u.area)) {
    let twin: Plane | undefined;
    for (const q of big) if (q.nx * p.nx + q.nz * p.nz > 0.9995 && Math.abs((p.x - q.x) * q.nx + (p.z - q.z) * q.nz) < 0.025) { twin = q; break; }
    if (twin) twin.area += p.area; else if (p.area > 6 && big.length < 28) { p.faces = new Faces(); big.push(p); }
  }
  if (!big.length) return [];
  yield;
  const near: Facing = { big, offs: Float64Array.from(big.flatMap((p) => [p.nx, p.nz, p.x * p.nx + p.z * p.nz])), lists: [], buckets: Array.from({ length: 126 }, () => []) };
  for (const p of big) near.buckets[bin(Math.atan2(p.nx, p.nz))].push(p);
  for (let k = sh.start; k < sh.end; k += BATCH) { collect(sh, k, Math.min(sh.end, k + BATCH), top, near); yield; }
  const walls: Wall[] = [];
  for (const p of big) {
    if (p.b - p.a < 1.2) continue;
    const F = p.faces, g = F.g, on: number[] = [];
    for (let i = 0; i < F.n; i++) if (F.skin[i]) on.push(i * FS);
    on.sort((u, v) => g[u] - g[v]);
    const pick = new Int32Array(F.n);
    let i = 0;
    while (i < on.length) {
      let o = on[i];
      const a0 = g[o]; let b0 = g[o + 1], lo = g[o + 2], hi = g[o + 3], sum = g[o + 5];
      while (++i < on.length && g[(o = on[i])] < b0 + 0.3) { b0 = Math.max(b0, g[o + 1]); lo = Math.min(lo, g[o + 2]); hi = Math.max(hi, g[o + 3]); sum += g[o + 5]; }
      if (b0 - a0 < 1.2 || b0 - a0 > 240 || sum < 4 || hi - lo < 0.9) continue;
      const gy = groundY(p.x + p.nz * (a0 + b0) / 2 + p.nx * 0.8, p.z - p.nx * (a0 + b0) / 2 + p.nz * 0.8);
      const y1 = Math.min(hi, gy + REACH), y0 = Math.max(lo, gy - 2.5);
      if (y1 - y0 < 0.8) continue;
      const W = new Make(p.x, p.z, p.nx, p.nz, a0, b0, y0, y1);
      for (let c = 0; c < W.cols; c += 5) {
        const s = a0 + (c + 2.5) * CELL, y = groundY(W.x + W.nz * s + W.nx * 0.8, W.z - W.nx * s + W.nz * 0.8);
        W.ground.fill(y, c, Math.min(W.cols, c + 5));
      }
      const l = a0 + 0.01, r = b0 - 0.01, under = Math.max(y0, lo) - 0.01, over = Math.min(y1, hi);
      let m = 0;
      for (let q = 0, e = 0; q < F.n; q++, e += FS) if (g[e + 1] > l && g[e] < r && g[e + 3] > under && (F.skin[q] || g[e + 2] < over)) pick[m++] = q;
      paint(W, sh, F, pick, m);
      for (const s of sh.signs) for (let k = s.start; k < s.end; k += 6) {
        const u = s.index[k] * 3, v = s.index[k + 2] * 3, ux = s.vertices[u] - W.x, uz = s.vertices[u + 2] - W.z, vx = s.vertices[v] - W.x, vz = s.vertices[v + 2] - W.z;
        const uo = ux * W.nx + uz * W.nz, vo = vx * W.nx + vz * W.nz;
        if (uo > -0.1 && uo < 0.8 && Math.abs(uo - vo) < 0.05) {
          const us = ux * W.nz - uz * W.nx, vs = vx * W.nz - vz * W.nx, uy = s.vertices[u + 1], vy = s.vertices[v + 1];
          W.mark(Math.min(us, vs) - 0.4, Math.max(us, vs) + 0.4, Math.min(uy, vy) - 0.4, Math.max(uy, vy) + 0.3, BLOCKED);
        }
      }
      walls.push(W);
      yield;
    }
  }
  return walls;
}

interface Grid { w: ShellWindows; bay: number; us: number; uc: number; vc: number; a: number; b: number; c: number; d: number; mask: Uint8Array;   i0: number; i1: number; j0: number; j1: number }
const spare: Uint8Array[] = [];
const AROUND = [0, 0, 1, 0, -1, 0, 0, 1, 0, -1];

function paint(W: Wall, sh: BuildingShell, F: Faces, pick: Int32Array, count: number) {
  const f = sh.vertices, n = sh.stride, idx = sh.index, G = F.g, weight = new Map<Cladding, number>();
  const grids = new Map<string, Grid>();
  const cols = W.cols, rows = W.rows, cells = W.cells, s0 = W.s0, base0 = W.y0, top = base0 + rows * CELL;
  const wx = W.x, wz = W.z, nx = W.nx, nz = W.nz;
  for (let e = 0; e < count; e++) {
    const q = pick[e], o = q * FS, area = G[o + 5];
    if (area === 0 || G[o + 4] > 0.025) continue;
    const k = F.k[q], v = idx[k], clad = sh.cladding(v), win = sh.windows(v);
    const code = win === null ? BLOCKED : win?.glazed || clad === 'none' ? OPENING : CODES[clad];
    if (code === MASONRY || code === OTHER) weight.set(clad, (weight.get(clad) ?? 0) + area);
    const A = v * n, B = idx[k + 1] * n, C = idx[k + 2] * n, qa = G[o], qb = G[o + 1], qc = G[o + 2], qd = G[o + 3];
    const x0 = (f[A] - wx) * nz - (f[A + 2] - wz) * nx, x1 = (f[B] - wx) * nz - (f[B + 2] - wz) * nx, x2 = (f[C] - wx) * nz - (f[C + 2] - wz) * nx;
    const y0 = f[A + 1], y1 = f[B + 1], y2 = f[C + 1];
    const i0 = Math.max(0, Math.ceil((qa - s0) / CELL - 0.5)), i1 = Math.min(cols - 1, Math.ceil((qb - s0) / CELL - 0.5) - 1);
    const j0 = Math.max(0, Math.ceil((qc - base0) / CELL - 0.5)), j1 = Math.min(rows - 1, Math.ceil((qd - base0) / CELL - 0.5) - 1);
    let mask: Uint8Array | undefined;
    const bay = f[A + 8];
    if (win && !win.glazed && bay > 0.3) {
      const det = (x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0);
      const pu = f[A + 6], u1 = f[B + 6] - pu, u2 = f[C + 6] - pu, us = (u1 * (y2 - y0) - u2 * (y1 - y0)) / det, uc = pu - us * x0 - ((u2 * (x1 - x0) - u1 * (x2 - x0)) / det) * y0;
      const pv = f[A + 7], v1 = f[B + 7] - pv, v2 = f[C + 7] - pv, vy = (v2 * (x1 - x0) - v1 * (x2 - x0)) / det, vc = pv - ((v1 * (y2 - y0) - v2 * (y1 - y0)) / det) * x0 - vy * y0;
      if (Math.abs(Math.abs(us) - 1) > 0.02 || Math.abs(vy - 1) > 0.02) { if (area > 0.3) W.mark(qa, qb, qc, qd, OPENING); continue; }
      const key = `${f[A + 9]}:${bay.toFixed(2)}:${Math.round(us)}:${Math.round(uc * 20)}:${Math.round(vc * 20)}`;
      let g = grids.get(key);
      if (!g) {
        let m = spare[grids.size];
        if (!m || m.length < cells.length) spare[grids.size] = m = new Uint8Array(Math.max(cells.length, 16384));
        grids.set(key, (g = { w: win, bay, us, uc, vc, a: qa, b: qb, c: qc, d: qd, mask: m, i0: cols, i1: -1, j0: rows, j1: -1 }));
      }
      g.a = Math.min(g.a, qa); g.b = Math.max(g.b, qb); g.c = Math.min(g.c, qc); g.d = Math.max(g.d, qd);
      if (i0 <= i1 && j0 <= j1) { g.i0 = Math.min(g.i0, i0); g.i1 = Math.max(g.i1, i1); g.j0 = Math.min(g.j0, j0); g.j1 = Math.max(g.j1, j1); }
      mask = g.mask;
    }
    const ax = x1 - x0, ay = y1 - y0, bx = x2 - x1, by = y2 - y1, cx = x0 - x2, cy = y0 - y2;
    for (let j = j0; j <= j1; j++) {
      const y = base0 + (j + 0.5) * CELL, ea = ax * (y - y0), eb = bx * (y - y1), ec = cx * (y - y2), row = j * cols;
      for (let i = i0; i <= i1; i++) {
        const x = s0 + (i + 0.5) * CELL, e0 = ea - ay * (x - x0), e1 = eb - by * (x - x1), e2 = ec - cy * (x - x2);
        if ((e0 < -1e-6 || e1 < -1e-6 || e2 < -1e-6) && (e0 > 1e-6 || e1 > 1e-6 || e2 > 1e-6)) continue;
        cells[row + i] = code;
        if (mask) mask[row + i] = 1;
      }
    }
  }
  let most = 0;
  for (const [c, w] of weight) if (w > most) { most = w; W.cladding = c; }
  for (const { w, bay, us, uc, vc, a, b, c, d, mask, i0, i1, j0, j1 } of grids.values()) {
    const held = (s: number, y: number) => {
      const ci = Math.floor((s - s0) / CELL), cj = Math.floor((y - base0) / CELL);
      for (let r = 0; r < 10; r += 2) { const I = ci + AROUND[r], J = cj + AROUND[r + 1]; if (I >= 0 && J >= 0 && I < cols && J < rows && mask[J * cols + I]) return true; }
      return false;
    };
    const clip = (l: number, r: number, lo: number, hi: number, code: number) => W.mark(Math.max(l, a), Math.min(r, b), Math.max(lo, c), Math.min(hi, d), code);
    const u0 = Math.min(a * us, b * us) + uc, u1 = Math.max(a * us, b * us) + uc;
    for (let k = Math.floor((Math.max(c, base0) + vc) / w.floorH); k * w.floorH - vc < Math.min(d, top + 0.3); k++) {
      const base = k * w.floorH - vc, lo = base + w.sill, hi = lo + w.height, half = w.continuous ? bay / 2 : w.width / 2;
      if (w.band > 0.01) clip(a, b, base, base + w.band + 0.05, BLOCKED);
      if (hi < c || lo > d) continue;
      for (let m = Math.floor(u0 / bay); m * bay < u1; m++) {
        const mid = ((m + 0.5) * bay - uc) * us;
        if (Math.min(b, mid + half) - Math.max(a, mid - half) < 0.1) continue;
        const cy = Math.min(top - 0.1, Math.max((lo + hi) / 2, base0 + 0.1));
        if (!(held(mid, cy) || held(mid, lo - 0.1) || held(mid, hi + 0.1) || held(mid - half - 0.1, cy) || held(mid + half + 0.1, cy))) continue;
        clip(mid - half - w.side, mid + half + w.side, lo - w.below, hi + w.above, OPENING);
        const foot = Math.max(c, lo - w.below);
        if (foot > base0 + 0.4 && foot < top + 0.3) W.openings.push({ s0: Math.max(a, mid - half), s1: Math.min(b, mid + half), y0: foot, y1: hi + w.above, garage: w.garage, continuous: w.continuous });
      }
    }
    for (let j = j0; j <= j1; j++) mask.fill(0, j * cols + i0, j * cols + i1 + 1);
  }
  for (let e = 0; e < count; e++) {
    const o = pick[e] * FS;
    if (G[o + 4] > 0.025) { const pad = G[o + 5] ? 0 : 0.05; W.mark(G[o], G[o + 1], G[o + 2] - pad, G[o + 3] + pad, BLOCKED); }
  }
}
