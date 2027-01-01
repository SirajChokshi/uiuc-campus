import type { V3 } from '../../../core/physics.ts';
import type { Ground } from '../melee/footing.ts';
import { clamp } from '../melee/rules.ts';

const SOLID = 2 | 8 | 32;
const LOW = 0.5, HIGH = 1.15;
const HEIGHTS = [0.5, 0.8, 1.15];
const STRIDE = 0.3, STEP = 0.34;
const LOOK = 1.6;

const a = { x: 0, y: 0, z: 0 }, b = { x: 0, y: 0, z: 0 };
function line(G: Ground, ax: number, ay: number, az: number, bx: number, by: number, bz: number) {
  a.x = ax; a.y = ay; a.z = az; b.x = bx; b.y = by; b.z = bz;
  return G.clearLine(a, b, SOLID);
}
const under = (G: Ground, x: number, y: number, z: number, up = STEP) => G.floorAt!(x, y + up, z, up + STEP + 0.05)?.y;

export function air(G: Ground, p: V3, dx: number, dz: number, len = LOOK) {
  let best = len;
  for (const up of HEIGHTS) {
    const y = p.y + up, clear = (s: number) => line(G, p.x, y, p.z, p.x + dx * s, y, p.z + dz * s);
    if (clear(best)) continue;
    let lo = 0, hi = best;
    for (let i = 0; i < 4; i++) { const m = (lo + hi) / 2; if (clear(m)) lo = m; else hi = m; }
    best = lo;
    if (best < 0.05) break;
  }
  return best;
}

export interface Run {   far: number;   rise: number }

export function run(G: Ground, p: V3, dx: number, dz: number, len: number, half = 0.25): Run {
  const n = Math.max(1, Math.ceil(len / STRIDE)), ox = -dz * half, oz = dx * half;
  let x = p.x, z = p.z, y = under(G, x, p.y, z) ?? p.y, far = 0;
  const y0 = y, l = line(G, x, y + LOW, z, x + ox, y + LOW, z + oz), r = line(G, x, y + LOW, z, x - ox, y + LOW, z - oz);
  for (let i = 1; i <= n; i++) {
    const s = (len * i) / n, nx = p.x + dx * s, nz = p.z + dz * s, ny = under(G, nx, y, nz);
    if (ny === undefined || Math.abs(ny - y) > STEP) break;
    if (!line(G, x, y + LOW, z, nx, ny + LOW, nz) || !line(G, x, y + HIGH, z, nx, ny + HIGH, nz)) break;
    if ((l && !line(G, x + ox, y + LOW, z + oz, nx + ox, ny + LOW, nz + oz)) || (r && !line(G, x - ox, y + LOW, z - oz, nx - ox, ny + LOW, nz - oz))) break;
    x = nx; y = ny; z = nz; far = s;
  }
  return { far, rise: y - y0 };
}

export function safe(G: Ground | undefined, p: V3, dx: number, dz: number, len: number, keep = 0.4) {
  if (!G?.floorAt || len <= 0) return len;
  const r = run(G, p, dx, dz, len + keep).far;
  return r >= len + keep - 0.01 ? len : Math.max(0, r - keep);
}

export interface Space {
  left: number; right: number;
  behind: number; back: number;
  slope: number;
  tight: number;
}
export const OPEN: Space = { left: LOOK, right: LOOK, behind: LOOK, back: LOOK, slope: 0, tight: 0 };

export function survey(G: Ground | undefined, from: V3, to: V3): Space {
  if (!G?.floorAt) return OPEN;
  const d = Math.hypot(to.x - from.x, to.z - from.z) || 1, dx = (to.x - from.x) / d, dz = (to.z - from.z) / d;
  const k = Math.max(0, d - 0.9), at = { x: from.x + dx * k, y: from.y + ((to.y - from.y) * k) / d, z: from.z + dz * k };
  at.y = under(G, at.x, at.y, at.z, 0.5) ?? at.y;
  const mid = { x: (at.x + to.x) / 2, y: (at.y + to.y) / 2, z: (at.z + to.z) / 2 };
  const on = run(G, to, dx, dz, LOOK + 0.4), off = run(G, from, -dx, -dz, 1);
  const go = Math.min(0.8, Math.max(0, on.far - 0.4)), past = { x: to.x + dx * go, y: to.y + (on.far > 0 ? (on.rise * go) / on.far : 0), z: to.z + dz * go };
  const side = (s: number) => Math.min(k > 0.2 ? air(G, from, -dz * s, dx * s) + 0.2 : LOOK, air(G, at, -dz * s, dx * s), air(G, mid, -dz * s, dx * s), air(G, to, -dz * s, dx * s) + 0.2, go > 0.3 ? air(G, past, -dz * s, dx * s) + 0.3 : LOOK);
  const left = Math.min(LOOK, side(-1)), right = Math.min(LOOK, side(1));
  const grade = Math.max(Math.abs(to.y - from.y) / Math.max(d, 1), on.far > 0.5 ? Math.abs(on.rise) / on.far : 0, off.far > 0.5 ? Math.abs(off.rise) / off.far : 0);
  const slope = clamp((grade - 0.14) / 0.12, 0, 1);
  const narrow = clamp((2.6 - (left + right)) / 0.8, 0, 1), close = clamp((0.8 - Math.min(left, right)) / 0.3, 0, 1);
  return { left, right, behind: Math.max(0, on.far - 0.4), back: Math.max(0, off.far - 0.4), slope, tight: Math.max(narrow, close, slope) };
}
