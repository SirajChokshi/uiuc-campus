import type { XZ } from '../../../../core/data.ts';
import type { SurveyGrid } from '../../../interiors/api.ts';
import { toLocal2 } from '../../fit.ts';

export const APART = 0.9;
const EASY = 2;
const SIDE = 0.8;
const SIGHT = 12;

const gap = (a: XZ, b: XZ) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function sees(g: SurveyGrid, a: XZ, b: XZ) {
  const f = { x: g.origin[0], z: g.origin[1], yaw: g.yaw, w: 0, d: 0 };
  const [u0, v0] = toLocal2(f, a[0], a[1]), [u1, v1] = toLocal2(f, b[0], b[1]);
  const n = Math.ceil(Math.hypot(u1 - u0, v1 - v0) / (g.cell / 2));
  for (let i = 1; i < n; i++) {
    const c = Math.floor((u0 + ((u1 - u0) * i) / n) / g.cell), r = Math.floor((v0 + ((v1 - v0) * i) / n) / g.cell);
    if (c < 0 || r < 0 || c >= g.w || r >= g.h || g.block[r * g.w + c] === 1) return false;
  }
  return true;
}

export function aside(eye: XZ, a: XZ, b: XZ) {
  const ax = a[0] - eye[0], az = a[1] - eye[1], bx = b[0] - eye[0], bz = b[1] - eye[1];
  if (ax * bx + az * bz <= 0) return Infinity;
  const da = Math.hypot(ax, az), db = Math.hypot(bx, bz);
  return Math.abs(ax * bz - az * bx) / Math.max(da, db, 1e-6);
}

export interface Eye { at: XZ; weight: number }

export function crowding(g: SurveyGrid, eyes: Eye[], p: XZ, others: XZ[]) {
  let cost = 0;
  const near = others.filter((o) => gap(o, p) < SIGHT);
  if (!near.length) return 0;
  for (const o of near) cost += 3 * Math.max(0, EASY - gap(o, p));
  for (const { at, weight } of eyes) {
    if (gap(at, p) > SIGHT) continue;
    let hides = 0;
    for (const o of near) {
      const off = aside(at, o, p);
      if (off < SIDE && gap(at, o) < SIGHT && sees(g, at, o)) hides += 1 - off / SIDE;
    }
    if (hides && sees(g, at, p)) cost += 6 * weight * hides;
  }
  return cost;
}
