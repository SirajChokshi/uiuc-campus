import { BASE, CANOPY, CANOPY_DEEP, EAVE, FLIGHTS, FLOORS, LEVELS, MID, NORTH, RUN, SOUTH, WELL } from './band-tower-walk.ts';

type Box = readonly [number, number, number, number, number, number];
const AIR = 0.15, T = 0.08;
const BOXES: Box[] = [
  ...FLOORS.map((f): Box => [f.x0, f.x1, f.y - f.t, f.y, f.z0, f.z1]),
  [-CANOPY, CANOPY, EAVE, LEVELS.top, -CANOPY_DEEP, CANOPY_DEEP],
  [-WELL - T, -WELL, 0, BASE, NORTH - T, SOUTH + T],
  [WELL, WELL + T, 0, BASE, NORTH - T, SOUTH + T],
  [-WELL, WELL, 0, BASE, SOUTH, SOUTH + T],
  [0, WELL, 0, BASE, NORTH - T, NORTH],
];
const FLIGHT_BOXES = FLIGHTS.map((f): Box => [f.x0, f.x1, -0.2, 0, MID - RUN, MID + RUN]);
const SLOPES = FLIGHTS.map((f) => (f.dir * (f.y1 - f.y0)) / (2 * RUN));
const o = [0, 0, 0], d = [0, 0, 0], e = [0, 0, 0];

function level(i: number, from: readonly number[], dir: readonly number[], to: number[]) {
  const f = FLIGHTS[i], k = SLOPES[i];
  o[0] = from[0]; o[1] = from[1] - (f.y0 + f.y1) / 2 - k * (from[2] - MID); o[2] = from[2];
  to[0] = dir[0]; to[1] = dir[1] - k * dir[2]; to[2] = dir[2];
}

function enters(b: Box, from: readonly number[], dir: readonly number[], air: number) {
  let t0 = -Infinity, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    const lo = b[i * 2] - air, hi = b[i * 2 + 1] + air;
    if (Math.abs(dir[i]) < 1e-6) { if (from[i] < lo || from[i] > hi) return Infinity; continue; }
    const u = (lo - from[i]) / dir[i], v = (hi - from[i]) / dir[i];
    t0 = Math.max(t0, Math.min(u, v)); t1 = Math.min(t1, Math.max(u, v));
  }
  return t0 <= t1 && t1 > 0 ? t0 : Infinity;
}

function stop(b: Box, from: readonly number[], dir: readonly number[]) {
  const t = enters(b, from, dir, AIR);
  if (t >= 0) return t;
  const bare = enters(b, from, dir, 0);
  return bare >= 0 ? bare : Infinity;
}

export function towerView(from: readonly number[], dir: readonly number[], dist: number) {
  if (Math.abs(from[0]) > dist + 4 || Math.abs(from[2]) > dist + 4 || from[1] + dist < 0) return dist;
  let best = dist;
  for (const b of BOXES) best = Math.min(best, stop(b, from, dir));
  for (let i = 0; i < FLIGHTS.length; i++) {
    level(i, from, dir, d);
    best = Math.min(best, stop(FLIGHT_BOXES[i], o, d));
  }
  return best;
}

const EASE = 4;
const cuts = [0, 0, 0, 0, 0, 0, 0, 0];

function near(b: Box, from: readonly number[], dir: readonly number[], dist: number) {
  const reach = dist / EASE;
  if (enters(b, from, dir, AIR + reach) > dist) return dist;
  let start = 0;
  for (let i = 0; i < 3; i++) start = Math.max(start, b[i * 2] - from[i], from[i] - b[i * 2 + 1]);
  const air = Math.min(AIR, start);
  if (air <= 0) return dist;
  let n = 0;
  cuts[n++] = 0;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(dir[i]) < 1e-6) continue;
    for (let j = 0; j < 2; j++) {
      const t = ((j ? b[i * 2 + 1] + air : b[i * 2] - air) - from[i]) / dir[i];
      if (t > 0 && t < dist) cuts[n++] = t;
    }
  }
  cuts[n++] = dist;
  for (let i = 1; i < n; i++) for (let j = i; j > 0 && cuts[j] < cuts[j - 1]; j--) { const c = cuts[j]; cuts[j] = cuts[j - 1]; cuts[j - 1] = c; }
  let best = dist;
  for (let k = 0; k + 1 < n; k++) {
    const a = cuts[k], z = cuts[k + 1];
    if (a >= best) break;
    if (z - a < 1e-9) continue;
    const mid = (a + z) / 2;
    let A = 0, B = 0, C = 0;
    for (let i = 0; i < 3; i++) {
      const lo = b[i * 2] - air, hi = b[i * 2 + 1] + air, p = from[i] + dir[i] * mid;
      if (p >= lo && p <= hi) continue;
      const e = p < lo ? from[i] - lo : from[i] - hi;
      A += dir[i] * dir[i]; B += dir[i] * e; C += e * e;
    }
    const gap = (t: number) => Math.sqrt(Math.max(0, (A * t + 2 * B) * t + C));
    let t = a;
    if (A * a + B < 0 && EASE * EASE * A > 1) {
      const m = Math.max(0, C - (B * B) / A), s = -Math.sqrt(m / (EASE * EASE - 1 / A));
      t = Math.min(z, Math.max(a, (s - B) / A));
    }
    best = Math.min(best, t + EASE * gap(t));
  }
  return best;
}

export function towerEase(from: readonly number[], dir: readonly number[], dist: number) {
  const pad = dist + 4 + dist / EASE;
  if (Math.abs(from[0]) > pad || Math.abs(from[2]) > pad || from[1] + dist < 0) return dist;
  let best = dist;
  for (const b of BOXES) best = Math.min(best, near(b, from, dir, best));
  for (let i = 0; i < FLIGHTS.length; i++) {
    level(i, from, dir, d);
    best = Math.min(best, near(FLIGHT_BOXES[i], o, d, best));
  }
  return best;
}

export function towerCrosses(a: readonly number[], b: readonly number[]) {
  const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  if (l < 1e-5) return false;
  d[0] = (b[0] - a[0]) / l; d[1] = (b[1] - a[1]) / l; d[2] = (b[2] - a[2]) / l;
  for (const x of BOXES) if (enters(x, a, d, 0) <= l) return true;
  for (let i = 0; i < FLIGHTS.length; i++) {
    level(i, a, d, e);
    if (enters(FLIGHT_BOXES[i], o, e, 0) <= l) return true;
  }
  return false;
}
