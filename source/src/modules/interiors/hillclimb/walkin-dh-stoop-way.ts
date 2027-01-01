
import { floorOn, middle, pointOn, type Way } from '../../../core/hillclimb/walkin-way.ts';
import { surfaceAt, type Stoop } from './walkin-dh-stoop.ts';

const CELL = 0.1;
const RISE = 0.08, STRAY = 0.09;
const STEP = 0.3, JOIN = 0.25;
const SLACK = 0.04;
const EASE = 2, JUMP = 0.07;
const PAST = 0.8;

export type Under = (x: number, z: number, top: number, depth: number) => number | undefined;

export interface Before {
  under: Under;
  agrees(t: number, y: number): boolean;
  from: number;
  over?: number;
}

const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v);

export function followFloor(w: Way, inner: Under, before: Before | null): NonNullable<Way['floor']> | null {
  if (w.nx === undefined || w.nz === undefined) return null;
  const m = w.m.y, riseIn = Math.abs(w.b.y - m) >= RISE, riseOut = !!before && (Math.abs(w.a.y - m) >= RISE || (before.over ?? 0) > 0);
  if (!riseIn && !riseOut) return null;
  const plain: Way = { a: w.a, m: w.m, b: w.b, half: w.half, out: w.out, in: w.in, open: true, nx: w.nx, nz: w.nz, straight: w.straight };
  const k0 = Math.ceil(w.in / CELL - 1e-6), k1 = Math.ceil(w.out / CELL - 1e-6), n = k0 + k1 + 1;
  const T = (k: number) => (k - k0) * CELL;
  const ramp = Array.from({ length: n }, (_, k) => floorOn(plain, T(k)));
  const p = { x: 0, y: 0, z: 0 };
  const read = (under: Under, k: number, y: number) => { pointOn(plain, T(k), middle(plain, T(k)), p); return under(p.x, p.z, y + STEP, 2 * STEP); };

  const y = new Array<number>(n).fill(NaN);
  const walk = (under: Under, k: number, dir: number, stop: number, start: number, lo: number, hi: number, ok?: (t: number, y: number) => boolean) => {
    let at = start, last = -1;
    for (; dir * (stop - k) >= 0; k += dir) {
      const g = read(under, k, at);
      if (g === undefined || g < lo || g > hi || (last < 0 && Math.abs(g - start) > 0.06) || (ok && !ok(T(k), g))) break;
      y[k] = at = g; last = k;
    }
    return last;
  };

  const reach = Math.round(PAST / CELL);
  const i0 = 0, o0 = n - 1;
  const inStop = !riseOut || !before ? k0 : before.over ? clamp(k0 + Math.floor(before.from / CELL), 1, o0 - 3) : Math.min(o0 - 3, k0 + reach);
  const iEnd = walk(inner, i0, 1, inStop, w.b.y, Math.min(m, w.b.y) - SLACK, Math.max(m, w.b.y) + SLACK);
  if (iEnd < 0) return null;

  let oEnd = -1;
  if (riseOut && before) {
    const stop = Math.max(iEnd + 1, k0 - reach, k0 + Math.ceil(before.from / CELL - 1e-6));
    oEnd = walk(before.under, o0, -1, stop, w.a.y, Math.min(m, w.a.y, y[iEnd]) - SLACK, Math.max(m, w.a.y) + SLACK + (before.over ?? 0), before.agrees);
    if (before.over && oEnd > 0) for (let k = oEnd; k < oEnd + 3 && k < o0 && y[k] < y[iEnd]; k++) y[k] = y[iEnd];
  }

  const out = ramp.slice();
  if (oEnd > 0 && Math.abs(y[oEnd] - y[iEnd]) <= JOIN) {
    const near = oEnd - iEnd <= 6;
    for (let k = 0; k < n; k++) {
      if (k <= iEnd || k >= oEnd) { out[k] = y[k]; continue; }
      let f = (k - iEnd) / (oEnd - iEnd);
      if (near) f = f < 0.5 ? 0 : 1;
      out[k] = y[iEnd] + (y[oEnd] - y[iEnd]) * f;
    }
  } else {
    if (!riseIn || Math.abs(y[iEnd] - m) > SLACK + 0.02) return null;
    for (let k = 0; k < k0; k++) out[k] = k <= iEnd ? y[k] : y[iEnd] + ((m - y[iEnd]) * (k - iEnd)) / (k0 - iEnd);
  }

  let stray = 0;
  for (let k = 0; k < n; k++) stray = Math.max(stray, Math.abs(out[k] - ramp[k]));
  if (stray < (before?.over ? STRAY / 2 : STRAY)) return null;

  const ys = out.slice();
  for (let k = 1; k < n; k++) {
    const d = out[k] - out[k - 1];
    if (Math.abs(d) < JUMP) continue;
    const r = Math.min(EASE, k - 1, n - 1 - k);
    for (let j = -r; j < r; j++) ys[k + j] += d * ((j + r + 0.5) / (2 * r) - (j >= 0 ? 1 : 0));
  }
  const tie = (k: number, dir: number, want: number) => { const d = want - ys[k]; for (let j = 0; j < 4; j++) ys[clamp(k + dir * j, 0, n - 1)] += d * (1 - j / 4); };
  tie(i0, 1, w.b.y); tie(o0, -1, w.a.y);
  return { from: T(0), step: CELL, y: ys };
}

export function soupUnder(v: Float32Array, i: Uint32Array, x: number, z: number, r: number, lo: number, hi: number): Under {
  const t: number[] = [];
  for (let k = 0; k + 2 < i.length; k += 3) {
    const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3;
    const ax = v[a], ay = v[a + 1], az = v[a + 2];
    if (Math.max(ax, v[b], v[c]) < x - r || Math.min(ax, v[b], v[c]) > x + r || Math.max(az, v[b + 2], v[c + 2]) < z - r || Math.min(az, v[b + 2], v[c + 2]) > z + r) continue;
    if (Math.max(ay, v[b + 1], v[c + 1]) < lo || Math.min(ay, v[b + 1], v[c + 1]) > hi) continue;
    const bx = v[b] - ax, by = v[b + 1] - ay, bz = v[b + 2] - az, cx = v[c] - ax, cy = v[c + 1] - ay, cz = v[c + 2] - az;
    const det = bx * cz - cx * bz;
    if (Math.abs(det) / (Math.hypot(det, by * cz - bz * cy, bz * cx - bx * cz) || 1) <= 0.64) continue;
    t.push(ax, ay, az, bx, by, bz, cx, cy, cz, det);
  }
  return (px, pz, top, depth) => {
    let best: number | undefined;
    for (let k = 0; k < t.length; k += 10) {
      const dx = px - t[k], dz = pz - t[k + 2], det = t[k + 9];
      const u = (dx * t[k + 8] - t[k + 6] * dz) / det, w = (t[k + 3] * dz - dx * t[k + 5]) / det;
      if (u < -1e-4 || w < -1e-4 || u + w > 1 + 1e-4) continue;
      const y = t[k + 1] + u * t[k + 4] + w * t[k + 7];
      if (y <= top && y >= top - depth && (best === undefined || y > best)) best = y;
    }
    return best;
  };
}

const UNDER = 0.1, ABOVE = 0.2;

export function beforeOf(w: Way, s: Stoop | null, under: Under): Before | null {
  if (!s || w.nx === undefined || w.nz === undefined || s.solid !== 'full' || s.sure === 'surface' || s.way === 'aside') return null;
  if (s.nx * w.nx + s.nz * w.nz < 0.95) return null;
  const dx = s.x - w.m.x, dz = s.z - w.m.z, off = dx * w.nx + dz * w.nz, side = dz * w.nx - dx * w.nz;
  if (Math.abs(side) > Math.max(0.5, s.width / 2) || off > 0.3 || off < -1.5 || Math.abs(middle(w, w.out)) > 0.3) return null;
  const over = s.mended ? Math.max(0, s.walkY - Math.max(w.m.y, w.a.y)) : 0;
  return {
    under, from: off, over: over > 0.04 ? over : 0,
    agrees(t, y) {
      const q = t - off;
      let lo = Infinity, hi = -Infinity;
      for (const d of [-0.2, 0, 0.2]) { const v = surfaceAt(s, Math.max(0, q + d)); lo = Math.min(lo, v); hi = Math.max(hi, v); }
      if (s.mended) hi = Math.max(hi, s.walkY);
      if (q > Math.max(s.run, 1) + 0.5) return y > lo - 0.3 && y < hi + 0.3;
      return y > lo - UNDER && y < hi + (s.risers.length ? ABOVE : UNDER);
    },
  };
}

export interface Floors {
  inner(load: object): { v: Float32Array; i: Uint32Array } | null;
  outer(): Under | null;
  stoop(door: object): Stoop | null;
}

export const floors: { by: Floors | null } = { by: null };

interface Kept { a: Way['a']; b: Way['b']; m: Way['m']; floor: Way['floor']; seen: boolean }
const kept = new WeakMap<Way, Kept>();

export function settleWay(door: object, w: Way, load?: object) {
  const F = floors.by;
  if (!F || !load) return;
  const K = kept.get(w);
  if (w.floor && w.floor !== K?.floor) return;
  const same = !!K && K.a === w.a && K.b === w.b && K.m === w.m;
  if (same && K.seen) { if (K.floor) w.floor = K.floor; return; }
  if (K?.floor && w.floor === K.floor) delete w.floor;
  const outer = F.outer();
  let floor: Way['floor'];
  try {
    const s = outer ? F.stoop(door) : null, before = outer ? beforeOf(w, s, outer) : null;
    const worth = Math.abs(w.b.y - w.m.y) >= RISE || (!!before && (Math.abs(w.a.y - w.m.y) >= RISE || (before.over ?? 0) > 0));
    const soup = worth ? F.inner(load) : null;
    if (soup?.i?.length) {
      const r = Math.max(w.in, w.out) + 2, lo = Math.min(w.a.y, w.b.y, w.m.y) - 0.5, hi = Math.max(w.a.y, w.b.y, w.m.y) + 0.5;
      floor = followFloor(w, soupUnder(soup.v, soup.i, w.m.x, w.m.z, r, lo, hi), before) ?? undefined;
    }
  } catch (e) { console.warn('[walkin] floor', e); }
  kept.set(w, { a: w.a, b: w.b, m: w.m, floor, seen: !!outer });
  if (floor) w.floor = floor;
}
