import { yawForward } from '../../../core/geo.ts';
import type { P3, PeekWindow } from './peek-api.ts';

const DEPTH = 0.4;
const CLEAR = 0.35;

export interface Opening {
  c: P3;   n: [number, number]; hw: number; hh: number; depth: number;   floors?: number[];
    lean?: [number, number];
    deck?: true;
}
export const TILT_MOST = 1.5;
export const openingOf = (w: PeekWindow): Opening => ({ c: w.at, n: yawForward(w.yaw), hw: w.width / 2, hh: w.height / 2, depth: w.depth ?? DEPTH, ...(w.tilt ? { lean: [Math.cos(w.tilt), Math.sin(w.tilt)] as [number, number] } : {}) });
export const ahead = (o: Opening, x: number, z: number) => (x - o.c[0]) * o.n[0] + (z - o.c[2]) * o.n[1];
export const front = (o: Opening, x: number, y: number, z: number) => (o.lean ? ahead(o, x, z) * o.lean[0] + (y - o.c[1]) * o.lean[1] : ahead(o, x, z));
export const rise = (o: Opening, x: number, y: number, z: number) => (o.lean ? (y - o.c[1]) * o.lean[0] - ahead(o, x, z) * o.lean[1] : y - o.c[1]);
export const facing = (o: Opening, x: number, y: number, z: number) => (o.lean ? (x * o.n[0] + z * o.n[1]) * o.lean[0] + y * o.lean[1] : x * o.n[0] + z * o.n[1]);
export const rising = (o: Opening, x: number, y: number, z: number) => (o.lean ? y * o.lean[0] - (x * o.n[0] + z * o.n[1]) * o.lean[1] : y);
export const offset = (o: Opening, u: number, v: number, d: number): P3 => {
  if (!o.lean) return [-o.n[1] * u + o.n[0] * d, v, o.n[0] * u + o.n[1] * d];
  const h = d * o.lean[0] - v * o.lean[1];
  return [-o.n[1] * u + o.n[0] * h, v * o.lean[0] + d * o.lean[1], o.n[0] * u + o.n[1] * h];
};
export const pointOf = (o: Opening, u: number, v: number, d = 0): P3 => { const r = offset(o, u, v, d); return [o.c[0] + r[0], o.c[1] + r[1], o.c[2] + r[2]]; };
export const sameLean = (a: Opening, b: Opening) => Math.abs((a.lean?.[1] ?? 0) - (b.lean?.[1] ?? 0)) <= 0.03;
export const upright = (o: Opening) => (o.lean ? o.hh * o.lean[0] : o.hh);
export const spread = (o: Opening) => (o.lean ? o.hh * Math.abs(o.lean[1]) : 0);
export const along = (o: Opening, x: number, z: number) => (z - o.c[2]) * o.n[0] - (x - o.c[0]) * o.n[1];
export const outside = (o: Opening, x: number, y: number, z: number) => ahead(o, x, z) > -0.5 || (!!o.lean && front(o, x, y, z) > -0.5);
export function reach(o: Opening, x: number, y: number, z: number) {
  const a = Math.max(0, Math.abs(along(o, x, z)) - o.hw), b = Math.max(0, Math.abs(rise(o, x, y, z)) - o.hh);
  return Math.hypot(a, b, front(o, x, y, z));
}

const EDGE = 0.25, LEVEL = 0.05, SQUARE = 0.95, RUN = 0.45, AREA = 0.15, PROUD = 0.15;

export function withFloors(O: Opening[], heights: number[]) {
  for (const o of O) o.floors = heights.filter((y) => Math.abs(y - o.c[1]) < upright(o) + 0.1);
  return O;
}

const HEAD = 0.4;

export function withDecks(O: Opening[]) {
  for (const o of O) if (o.lean) o.deck = true;
  return O;
}

function normalOf(p: Float32Array): P3 {
  const ux = p[3] - p[0], uy = p[4] - p[1], uz = p[5] - p[2], vx = p[6] - p[0], vy = p[7] - p[1], vz = p[8] - p[2];
  return [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
}

function reachesBack(o: Opening, p: Float32Array) {
  const d0 = front(o, p[0], p[1], p[2]), d1 = front(o, p[3], p[4], p[5]), d2 = front(o, p[6], p[7], p[8]), lo = Math.min(d0, d1, d2), hi = Math.max(d0, d1, d2);
  return lo < -CLEAR - o.depth * 0.5 && hi <= PROUD && hi - lo >= RUN;
}

function deckOf(o: Opening, p: Float32Array) {
  if (!o.deck || Math.min(p[1], p[4], p[7]) < o.c[1] + upright(o) - HEAD) return false;
  const n = normalOf(p), l = Math.hypot(...n);
  return l >= 2 * AREA && Math.abs(n[1]) >= SQUARE * l && reachesBack(o, p);
}

function runsBack(o: Opening, p: Float32Array, a: number, y: number) {
  if (deckOf(o, p)) return true;
  const side = o.hw - Math.abs(a) <= EDGE, low = !!o.floors?.some((f) => Math.abs(y - f) <= LEVEL);
  if (!side && !low) return false;
  const [nx, ny, nz] = normalOf(p), l = Math.hypot(nx, ny, nz);
  if (l < 2 * AREA) return false;
  if (!((side && Math.abs(nz * o.n[0] - nx * o.n[1]) >= SQUARE * l) || (low && Math.abs(ny) >= SQUARE * l))) return false;
  return reachesBack(o, p);
}

export function blocks(O: Opening[], x: number, y: number, z: number, p?: Float32Array) {
  for (const o of O) {
    const d = front(o, x, y, z);
    if (d < -CLEAR - o.depth * 0.5 || d > 1.5) continue;
    const a = along(o, x, z);
    if (Math.abs(a) < o.hw + 0.1 && Math.abs(rise(o, x, y, z)) < o.hh + 0.1 && !(p && runsBack(o, p, a, y))) return true;
  }
  return false;
}

export function covers(O: Opening[], p: Float32Array) {
  for (const o of O) {
    let lo = Infinity, hi = -Infinity, a0 = Infinity, a1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (let k = 0; k < 9; k += 3) {
      const d = front(o, p[k], p[k + 1], p[k + 2]), a = along(o, p[k], p[k + 2]), y = rise(o, p[k], p[k + 1], p[k + 2]);
      lo = Math.min(lo, d); hi = Math.max(hi, d); a0 = Math.min(a0, a); a1 = Math.max(a1, a); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    if (lo < -CLEAR - o.depth * 0.5 || hi > 1.5 || deckOf(o, p)) continue;
    if (Math.min(a1, o.hw) - Math.max(a0, -o.hw) > 0.08 && Math.min(y1, o.hh) - Math.max(y0, -o.hh) > 0.08) return true;
  }
  return false;
}

export const clears = (O: Opening[], p: Float32Array) => blocks(O, (p[0] + p[3] + p[6]) / 3, (p[1] + p[4] + p[7]) / 3, (p[2] + p[5] + p[8]) / 3, p) || covers(O, p);
