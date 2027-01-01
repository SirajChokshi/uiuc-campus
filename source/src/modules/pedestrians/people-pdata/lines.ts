import type { XZ } from '../../../core/data.ts';
import { Line, dist, type Sample } from '../util.ts';

function tight(p: number[], c: number[]): Line {
  const l = Object.create(Line.prototype);
  l.p = p; l.c = c; l.len = c[c.length - 1]; l.n = c.length;
  return l;
}

let P = new Float64Array(512), C = new Float64Array(256), n = 0;

function begin(x: number, z: number, most: number) {
  if (most > C.length) { C = new Float64Array(most * 2); P = new Float64Array(most * 4); }
  P[0] = x; P[1] = z; C[0] = 0; n = 1;
}
function put(x: number, z: number) {
  const k = n * 2, dx = x - P[k - 2], dz = z - P[k - 1], d = Math.sqrt(dx * dx + dz * dz);
  if (d > 0.05) { P[k] = x; P[k + 1] = z; C[n] = C[n - 1] + d; n++; }
}
function end(x: number, z: number): Line {
  if (n === 1) { P[2] = x; P[3] = z; C[1] = dist(x - P[0], z - P[1]); n = 2; }
  if (n === 2) return tight([P[0], P[1], P[2], P[3]], [0, C[1]]);
  if (n === 3) return tight([P[0], P[1], P[2], P[3], P[4], P[5]], [0, C[1], C[2]]);
  const p = new Array<number>(n * 2), c = new Array<number>(n);
  for (let i = 0; i < n * 2; i++) p[i] = P[i];
  for (let i = 0; i < n; i++) c[i] = C[i];
  return tight(p, c);
}

export function lineFrom(pts: ArrayLike<number>): Line {
  const m = pts.length;
  begin(pts[0], pts[1], (m >> 1) + 2);
  for (let i = 2; i < m; i += 2) put(pts[i], pts[i + 1]);
  return end(pts[m - 2], pts[m - 1]);
}

export function lineOf(pts: readonly XZ[]): Line {
  const m = pts.length, last = pts[m - 1];
  begin(pts[0][0], pts[0][1], m + 2);
  for (let i = 1; i < m; i++) put(pts[i][0], pts[i][1]);
  return end(last[0], last[1]);
}

export const segment = (ax: number, az: number, bx: number, bz: number) => { begin(ax, az, 2); put(bx, bz); return end(bx, bz); };

const A: Sample = { x: 0, z: 0, dx: 0, dz: 0 }, B: Sample = { x: 0, z: 0, dx: 0, dz: 0 };

export function piece(l: Line, s0: number, s1: number): Line {
  const a = l.sample(s0, A), b = l.sample(s1, B);
  cut(l, s0, s1, a.x, a.z);
  put(b.x, b.z);
  return end(b.x, b.z);
}

function cut(l: Line, s0: number, s1: number, x: number, z: number) {
  const c = l.c, p = l.p;
  let i = l.seg(s0) + 1, j = i;
  while (j < l.n - 1 && c[j] < s1 - 0.05) j++;
  begin(x, z, j - i + 3);
  for (; i < j; i++) if (c[i] > s0 + 0.05) put(p[i * 2], p[i * 2 + 1]);
}

const ends = [0, 0, 0, 0];
export function endsOfPiece(l: Line, s0: number, s1: number) {
  l.sample(s0, A); l.sample(s1, B);
  ends[0] = A.x; ends[1] = A.z; ends[2] = B.x; ends[3] = B.z;
  return ends;
}

export function pinned(l: Line, s0: number, s1: number, ax: number, az: number, bx: number, bz: number): Line {
  cut(l, s0, s1, ax, az);
  put(bx, bz);
  return end(bx, bz);
}
