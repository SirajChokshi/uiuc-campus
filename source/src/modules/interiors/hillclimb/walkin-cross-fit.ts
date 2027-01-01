import type { V3 } from '../../../core/physics.ts';
import type { Load } from '../hero.ts';
import { along, aside, point, type Doorway } from './walkin-api.ts';

type Soup = Pick<Load, 'v' | 'i' | 'boxes'>;
type Frame = Pick<Doorway, 'at' | 'nx' | 'nz'>;

export function soupFloor(v: Float32Array, i: Uint32Array, x: number, z: number, top: number, depth: number): number | undefined {
  let best: number | undefined;
  for (let k = 0; k + 2 < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    const ax = v[a], az = v[a + 2], bx = v[b] - ax, bz = v[b + 2] - az, cx = v[c] - ax, cz = v[c + 2] - az;
    const det = bx * cz - cx * bz;
    if (Math.abs(det) < 1e-9) continue;
    const px = x - ax, pz = z - az, u = (px * cz - cx * pz) / det, w = (bx * pz - px * bz) / det;
    if (u < 0 || w < 0 || u + w > 1) continue;
    const y = v[a + 1] + u * (v[b + 1] - v[a + 1]) + w * (v[c + 1] - v[a + 1]);
    if (y <= top && y >= top - depth && (best === undefined || y > best)) best = y;
  }
  return best;
}

export function soupHit(v: Float32Array, i: Uint32Array, o: V3, dx: number, dz: number, max: number): number {
  let best = max;
  for (let k = 0; k + 2 < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    const e1x = v[b] - v[a], e1y = v[b + 1] - v[a + 1], e1z = v[b + 2] - v[a + 2], e2x = v[c] - v[a], e2y = v[c + 1] - v[a + 1], e2z = v[c + 2] - v[a + 2];
    const px = -dz * e2y, py = dz * e2x - dx * e2z, pz = dx * e2y, det = e1x * px + e1y * py + e1z * pz;
    if (Math.abs(det) < 1e-10) continue;
    const tx = o.x - v[a], ty = o.y - v[a + 1], tz = o.z - v[a + 2], u = (tx * px + ty * py + tz * pz) / det;
    if (u < 0 || u > 1) continue;
    const qx = ty * e1z - tz * e1y, qy = tz * e1x - tx * e1z, qz = tx * e1y - ty * e1x, w = (dx * qx + dz * qz) / det;
    if (w < 0 || u + w > 1) continue;
    const t = (e2x * qx + e2y * qy + e2z * qz) / det;
    if (t >= 0 && t < best) best = t;
  }
  return best;
}

export function soupNear(v: Float32Array, i: Uint32Array, p: V3, r: number): Uint32Array {
  if (i.length < 30000) return i;
  const out: number[] = [];
  for (let k = 0; k + 2 < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    if (Math.max(v[a], v[b], v[c]) < p.x - r || Math.min(v[a], v[b], v[c]) > p.x + r || Math.max(v[a + 2], v[b + 2], v[c + 2]) < p.z - r || Math.min(v[a + 2], v[b + 2], v[c + 2]) > p.z + r) continue;
    out.push(i[k], i[k + 1], i[k + 2]);
  }
  return Uint32Array.from(out);
}

const CELL = 0.1;
const KNEE = 0.4, HEAD = 1.7;
const PASS = 0.26, STAND = 0.32;
const FAR = 0.6;

export class Plan {
  readonly a0: number; readonly s0: number; readonly na: number; readonly ns: number;
  readonly floor: Float32Array;
  readonly gap: Float32Array;

  constructor(f: Frame, load: Soup, y: number, a0: number, a1: number, s0: number, s1: number) {
    this.a0 = a0; this.s0 = s0;
    const na = (this.na = Math.ceil((a1 - a0) / CELL) + 1), ns = (this.ns = Math.ceil((s1 - s0) / CELL) + 1), n = na * ns;
    const floor = (this.floor = new Float32Array(n).fill(NaN)), gap = (this.gap = new Float32Array(n).fill(FAR));
    const { v, i } = load, { x: ox, z: oz } = f.at, nx = f.nx, nz = f.nz;
    const R = Math.hypot(Math.max(-a0, a1), Math.max(-s0, s1));
    const lo = y - 0.6, hi = y + 0.6;
    const walls: number[] = [];
    const A = (x: number, z: number) => (x - ox) * nx + (z - oz) * nz, S = (x: number, z: number) => (z - oz) * nx - (x - ox) * nz;
    for (let k = 0; k + 2 < i.length; k += 3) {
      const p = i[k] * 3, q = i[k + 1] * 3, r = i[k + 2] * 3;
      const y0 = Math.min(v[p + 1], v[q + 1], v[r + 1]), y1 = Math.max(v[p + 1], v[q + 1], v[r + 1]);
      if (y1 < lo || y0 > hi + HEAD) continue;
      if (Math.max(v[p], v[q], v[r]) < ox - R || Math.min(v[p], v[q], v[r]) > ox + R || Math.max(v[p + 2], v[q + 2], v[r + 2]) < oz - R || Math.min(v[p + 2], v[q + 2], v[r + 2]) > oz + R) continue;
      const pa = A(v[p], v[p + 2]), ps = S(v[p], v[p + 2]), qa = A(v[q], v[q + 2]), qs = S(v[q], v[q + 2]), ra = A(v[r], v[r + 2]), rs = S(v[r], v[r + 2]);
      const amin = Math.min(pa, qa, ra), amax = Math.max(pa, qa, ra), smin = Math.min(ps, qs, rs), smax = Math.max(ps, qs, rs);
      if (amax < a0 - FAR || amin > a1 + FAR || smax < s0 - FAR || smin > s1 + FAR) continue;
      const ua = qa - pa, us = qs - ps, uy = v[q + 1] - v[p + 1], wa = ra - pa, ws = rs - ps, wy = v[r + 1] - v[p + 1];
      const det = ua * ws - wa * us, gx = us * wy - uy * ws, gz = uy * wa - ua * wy, len = Math.hypot(det, gx, gz);
      if (len < 1e-10) continue;
      if (Math.abs(det) / len > 0.64) {
        if (y0 <= hi && y1 >= lo) {
          const i0 = Math.max(0, Math.ceil((amin - a0) / CELL - 1e-6)), i1 = Math.min(na - 1, Math.floor((amax - a0) / CELL + 1e-6));
          const j0 = Math.max(0, Math.ceil((smin - s0) / CELL - 1e-6)), j1 = Math.min(ns - 1, Math.floor((smax - s0) / CELL + 1e-6));
          for (let ia = i0; ia <= i1; ia++) for (let js = j0; js <= j1; js++) {
            const da = a0 + ia * CELL - pa, ds = s0 + js * CELL - ps, u = (da * ws - wa * ds) / det, w = (ua * ds - da * us) / det;
            if (u < -1e-4 || w < -1e-4 || u + w > 1 + 1e-4) continue;
            const h = v[p + 1] + u * uy + w * wy, c = ia * ns + js;
            if (h >= lo && h <= hi && !(floor[c] >= h)) floor[c] = h;
          }
        }
        if (y1 < y + KNEE) continue;
      }
      walls.push(pa, v[p + 1], ps, qa, v[q + 1], qs, ra, v[r + 1], rs);
    }
    const mark = (a: number, s: number) => {
      const i0 = Math.max(0, Math.ceil((a - FAR - a0) / CELL)), i1 = Math.min(na - 1, Math.floor((a + FAR - a0) / CELL));
      const j0 = Math.max(0, Math.ceil((s - FAR - s0) / CELL)), j1 = Math.min(ns - 1, Math.floor((s + FAR - s0) / CELL));
      for (let ia = i0; ia <= i1; ia++) {
        const da = a0 + ia * CELL - a;
        for (let js = j0; js <= j1; js++) { const ds = s0 + js * CELL - s, d = Math.sqrt(da * da + ds * ds), c = ia * ns + js; if (d < gap[c]) gap[c] = d; }
      }
    };
    const seen = new Set<number>();
    const dot = (a: number, s: number) => {
      if (a < a0 - FAR || a > a1 + FAR || s < s0 - FAR || s > s1 + FAR) return;
      const key = Math.round(a * 20) * 4096 + Math.round(s * 20);
      if (seen.has(key)) return;
      seen.add(key); mark(a, s);
    };
    const line = (a: number, s: number, b: number, t: number) => {
      let t0 = 0, t1 = 1;
      for (const [o, d, mn, mx] of [[a, b - a, a0 - FAR, a1 + FAR], [s, t - s, s0 - FAR, s1 + FAR]]) {
        if (Math.abs(d) < 1e-9) { if (o < mn || o > mx) return; continue; }
        let u = (mn - o) / d, w = (mx - o) / d;
        if (u > w) [u, w] = [w, u];
        t0 = Math.max(t0, u); t1 = Math.min(t1, w);
      }
      if (t0 > t1) return;
      const steps = Math.max(1, Math.ceil((Math.hypot(b - a, t - s) * (t1 - t0)) / 0.05));
      for (let k = 0; k <= steps; k++) { const u = t0 + ((t1 - t0) * k) / steps; dot(a + (b - a) * u, s + (t - s) * u); }
    };
    const under = (a: number, s: number) => { const h = this.floorAt(a, s); return Number.isNaN(h) ? y : h; };
    for (let k = 0; k < walls.length; k += 9) {
      const T = walls.slice(k, k + 9), base = under((T[0] + T[3] + T[6]) / 3, (T[2] + T[5] + T[8]) / 3);
      const cut = clip(clip(T, base + KNEE, 1), base + HEAD, -1);
      const m = cut.length / 3;
      if (m < 2) continue;
      for (let e = 0; e < m; e++) { const g = (e + 1) % m; line(cut[e * 3], cut[e * 3 + 2], cut[g * 3], cut[g * 3 + 2]); }
    }
    for (const b of load.boxes) {
      const ba = A(b.c.x, b.c.z), bs = S(b.c.x, b.c.z), rad = Math.hypot(b.s.x, b.s.z) / 2;
      if (ba + rad < a0 - FAR || ba - rad > a1 + FAR || bs + rad < s0 - FAR || bs - rad > s1 + FAR) continue;
      const base = under(ba, bs);
      if (b.c.y + b.s.y / 2 < base + KNEE || b.c.y - b.s.y / 2 > base + HEAD) continue;
      const c = Math.cos(b.yaw), sn = Math.sin(b.yaw);
      const i0 = Math.max(0, Math.floor((ba - rad - FAR - a0) / CELL)), i1 = Math.min(na - 1, Math.ceil((ba + rad + FAR - a0) / CELL));
      const j0 = Math.max(0, Math.floor((bs - rad - FAR - s0) / CELL)), j1 = Math.min(ns - 1, Math.ceil((bs + rad + FAR - s0) / CELL));
      for (let ia = i0; ia <= i1; ia++) for (let js = j0; js <= j1; js++) {
        const p = point(f, a0 + ia * CELL, s0 + js * CELL), dx = p.x - b.c.x, dz = p.z - b.c.z;
        const d = Math.hypot(Math.max(0, Math.abs(dx * c - dz * sn) - b.s.x / 2), Math.max(0, Math.abs(dx * sn + dz * c) - b.s.z / 2)), q = ia * ns + js;
        if (d < gap[q]) gap[q] = d;
      }
    }
  }

  cell(a: number, s: number) {
    const i = Math.round((a - this.a0) / CELL), j = Math.round((s - this.s0) / CELL);
    return i < 0 || j < 0 || i >= this.na || j >= this.ns ? -1 : i * this.ns + j;
  }
  floorAt(a: number, s: number) { const c = this.cell(a, s); return c < 0 ? NaN : this.floor[c]; }
  gapAt(a: number, s: number) { const c = this.cell(a, s); return c < 0 ? 0 : this.gap[c]; }
  open(c: number, need = PASS) { return c >= 0 && this.gap[c] >= need && !Number.isNaN(this.floor[c]); }

  nearest(a: number, s: number, r: number, need = PASS) {
    let best = -1, bd = r;
    for (let da = -r; da <= r + 1e-6; da += CELL) for (let ds = -r; ds <= r + 1e-6; ds += CELL) {
      const d = Math.hypot(da, ds), c = this.cell(a + da, s + ds);
      if (d <= bd && this.open(c, need)) { bd = d; best = c; }
    }
    return best;
  }

  joined(from: number) {
    const seen = new Uint8Array(this.gap.length), todo = [from], ns = this.ns;
    seen[from] = 1;
    const go = (c: number, k: number) => { if (!seen[k] && this.open(k) && Math.abs(this.floor[k] - this.floor[c]) < 0.45) { seen[k] = 1; todo.push(k); } };
    while (todo.length) {
      const c = todo.pop()!, j = c % ns;
      if (j > 0) go(c, c - 1);
      if (j < ns - 1) go(c, c + 1);
      if (c >= ns) go(c, c - ns);
      if (c + ns < seen.length) go(c, c + ns);
    }
    return seen;
  }

  room(a: number, s: number, most: number) {
    let r = 0;
    while (r + CELL <= most + 1e-6 && this.open(this.cell(a, s + r + CELL), 0.3) && this.open(this.cell(a, s - r - CELL), 0.3)) r += CELL;
    return r;
  }
}

function clip(P: number[], h: number, sign: number) {
  const out: number[] = [], n = P.length / 3;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, p = i * 3, q = j * 3, dp = (P[p + 1] - h) * sign, dq = (P[q + 1] - h) * sign;
    if (dp >= 0) out.push(P[p], P[p + 1], P[p + 2]);
    if ((dp >= 0) !== (dq >= 0)) { const k = dp / (dp - dq); out.push(P[p] + (P[q] - P[p]) * k, h, P[p + 2] + (P[q + 2] - P[p + 2]) * k); }
  }
  return out;
}

export interface Inside {
  inner: number; side: number; floor: number;
  half: number;
  shut: boolean;
  joined: boolean;
}

const DEEPEST = 4.8, WIDEST = 1.6;
const RISE = 1.1, STAIRS = 1.25;

export function landInside(d: Doorway, load: Soup): Inside | null {
  const y = d.in.y, ha = along(d, d.in.x, d.in.z), hs = aside(d, d.in.x, d.in.z);
  const deep = Math.min(7, Math.max(3.2, -ha) + 0.8), wide = Math.min(4, Math.max(WIDEST, Math.abs(hs), d.width / 2) + 0.8);
  const P = new Plan(d, load, y, -deep, 0.6, -wide, wide);
  const from = P.nearest(Math.max(ha, -deep), Math.max(-wide, Math.min(wide, hs)), 0.6);
  const joined = from >= 0 ? P.joined(from) : null;
  const half = Math.max(0.05, d.width / 2 - 0.4);
  let shut = false;
  for (let a = 0.5; a >= -0.8 && !shut; a -= CELL) shut = P.gapAt(a, 0) < 0.12;

  const pick = (strict: boolean) => {
    let best: Inside | null = null, low = Infinity;
    const most = Math.min(DEEPEST, Math.max(2.4, -ha + 0.3));
    for (let r = 0.6; r <= most + 1e-6; r += CELL) for (let k = 0; k <= 2 * WIDEST / CELL; k++) {
      const s = (k % 2 ? 1 : -1) * Math.ceil(k / 2) * CELL * (hs > 0 ? 1 : -1);
      if (Math.abs(s) > r * 1.3 + 0.1) continue;
      const cost = Math.abs(r - 0.9) + Math.abs(s) * 2.2 + (r < 0.8 ? 0.3 : 0);
      if (cost >= low) continue;
      const c = P.cell(-r, s);
      if (!P.open(c, STAND) || (strict && joined && !joined[c])) continue;
      const f = P.floor[c];
      if (Math.abs(f - d.at.y) > STAIRS) continue;
      if (!P.open(P.cell(-r - 0.1, s)) && !P.open(P.cell(-r, s + 0.2)) && !P.open(P.cell(-r, s - 0.2))) continue;
      let through = 0, was = false;
      for (let t = 0.5; t < r; t += CELL) { const o = P.open(P.cell(-t, (s * t) / r), 0.15); if (o) was = true; else if (was) through += CELL; }
      const total = cost + through * 3 + (P.gap[c] < 0.4 ? 0.15 : 0);
      if (total >= low) continue;
      low = total;
      best = { inner: Math.round(r * 10) / 10, side: Math.round(s * 10) / 10, floor: Math.abs(f - y) < 0.005 ? y : f, half: 0, shut, joined: !!joined?.[c] };
    }
    return best;
  };
  const got = pick(true) ?? (joined ? pick(false) : null);
  if (got) {
    const r = got.inner + 0.2, c = P.cell(-r, got.side);
    if (P.gapAt(-(got.inner - 0.2), got.side) < STAND && P.open(c, STAND) && (!joined || !got.joined || joined[c])) { got.inner = Math.round(r * 10) / 10; got.floor = Math.abs(P.floor[c] - y) < 0.005 ? y : P.floor[c]; }
    got.half = Math.min(half, P.room(-got.inner, got.side, half));
  }
  return got;
}

export interface Probe {
  floor(x: number, top: number, z: number, depth: number): number | undefined;
  free(x: number, y: number, z: number): boolean;
  clear(a: V3, b: V3): boolean;
  shutIn?(p: V3): boolean;
  walled?(a: V3, b: V3): boolean;
}

export interface Outside { out: number; side: number; floor: number; half: number }

const CLIMB = 0.4, DROP = 0.6, STRIDE = 0.25, ONWARD = 1.5;
const GAP = 0.45;
const DEAD = 16;
const AHEAD_WAYS = [0, 0.6, -0.6], ASIDE_WAYS = [1.2, -1.2, 1.57, -1.57];

function stride(probe: Probe, p: V3, ux: number, uz: number): V3 | undefined {
  const x = p.x + ux * STRIDE, z = p.z + uz * STRIDE;
  const y = probe.floor(x, p.y + 1.2, z, 1.2 + DROP);
  if (y === undefined || y - p.y > CLIMB || p.y - y > DROP) return undefined;
  return { x, y, z };
}

export function walksOn(d: Frame, probe: Probe, p: V3, aside = false): boolean {
  if (aside && probe.walled && [1, 1.6].every((h) => probe.walled!({ x: p.x, y: p.y + h, z: p.z }, { x: p.x + d.nx * 3, y: p.y + h, z: p.z + d.nz * 3 }))) return false;
  const far = p.y < d.at.y - GAP ? ONWARD * 2 : ONWARD;
  for (const turn of aside ? ASIDE_WAYS : AHEAD_WAYS) {
    const c = Math.cos(turn), n = Math.sin(turn), ux = d.nx * c - d.nz * n, uz = d.nz * c + d.nx * n;
    let q: V3 | undefined = p, k = 0;
    const most = Math.round((aside ? far + 0.5 : far) / STRIDE);
    for (; k < most; k++) {
      const next = stride(probe, q, ux, uz);
      if (!next || !probe.clear({ x: q.x, y: q.y + 1, z: q.z }, { x: next.x, y: next.y + 1, z: next.z })) break;
      if (k % 2 === 1 && !probe.free(next.x, next.y, next.z) && !probe.free(next.x, next.y + 0.25, next.z)) break;
      q = next;
    }
    if (k === most) return true;
  }
  return false;
}

function railed(d: Frame, probe: Probe, p: V3) {
  const open = (h: number) => probe.clear({ x: p.x, y: p.y + h, z: p.z }, { x: p.x + d.nx * 2, y: p.y + h, z: p.z + d.nz * 2 });
  return open(1.6) && [0.6, 0.75, 0.9].some((h) => !open(h));
}

export function landOutside(d: Doorway, probe: Probe, lean = 0, least = 0): Outside | null {
  const half = Math.max(0.05, d.width / 2 - 0.4), far = Math.max(3.6, least + 2);
  const stand = (r: number, s: number) => {
    const p = point(d, r, s), y = probe.floor(p.x, d.at.y + RISE, p.z, 2 * RISE);
    if (y === undefined || Math.abs(y - d.at.y) > RISE || !probe.free(p.x, y, p.z)) return null;
    const q = { x: p.x, y, z: p.z };
    return probe.shutIn?.(q) ? null : q;
  };
  const level = (s: number) => {
    for (let t = far; t > 0.7; t -= 0.3) {
      const p = point(d, t, s), h = probe.floor(p.x, d.at.y + RISE, p.z, 2 * RISE);
      if (h !== undefined && Math.abs(h - d.at.y) <= GAP && stand(t, s)) return { t, h };
    }
    return null;
  };
  const sides = lean ? [lean, lean * 0.6, 0] : [0];
  for (const s of [0.3, -0.3, 0.6, -0.6, 1, -1]) sides.push(s);
  let dead = 0;
  for (const aside of [false, true]) for (const s of sides) for (let r = Math.max(0.7, least, lean && s ? Math.min(2, Math.abs(s)) : 0), L: ReturnType<typeof level> | undefined; r <= far; r += 0.15) {
    if (Math.abs(s) > r * 1.2 + 0.2 && !(lean && s * lean > 0)) continue;
    const p = stand(r, s);
    if (!p) continue;
    if (d.at.y - p.y > GAP) {
      if (L === undefined) L = level(s);
      if (L && L.t > r && L.h - p.y > CLIMB) continue;
    }
    if (!walksOn(d, probe, p, aside) && !(!aside && railed(d, probe, p) && walksOn(d, probe, p, true))) { if (++dead > DEAD * (aside ? 2 : 1)) break; r += 0.45; continue; }
    const r2 = r + 0.15, e = stand(r2, s), q = e && e.y - p.y <= CLIMB && p.y - e.y <= CLIMB ? e : p, at = q === p ? r : r2;
    const beside = (o: number) => { const b = stand(at, s + o); return !!b && Math.abs(b.y - q.y) <= 0.3; };
    let w = 0;
    while (w + 0.15 <= half + 1e-6 && beside(w + 0.15) && beside(-w - 0.15)) w += 0.15;
    return { out: at, side: s, floor: q.y, half: w };
  }
  return null;
}

export interface Shells {
  within(x: number, z: number): boolean;
  walled(a: V3, b: V3): boolean;
}

const BEYOND = 6;
const WAYS = [0, 0.6, -0.6, 1.2, -1.2];

export function shutIn(d: Frame, p: V3, S: Shells): boolean {
  if (!S.within(p.x, p.z)) return false;
  let cut = false;
  for (const turn of WAYS) {
    const c = Math.cos(turn), n = Math.sin(turn), ux = d.nx * c - d.nz * n, uz = d.nz * c + d.nx * n;
    for (let r = 0.4; r <= BEYOND; r += 0.4) {
      const x = p.x + ux * r, z = p.z + uz * r;
      if (S.within(x, z)) continue;
      const ex = x + ux * 0.6, ez = z + uz * 0.6;
      const blocked = [1, 1.6].every((h) => S.walled({ x: p.x, y: p.y + h, z: p.z }, { x: ex, y: p.y + h, z: ez }));
      if (!blocked) return false;
      cut = true;
      break;
    }
  }
  return cut;
}
