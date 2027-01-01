import { MARK } from '../dooranim/mark.ts';
import { bufOf, idxOf, S } from '../dooranim/scan.ts';
import { pace, type Steps } from '../dooranim/steps.ts';
import { RIG } from '../mesh.ts';
import type { Model, Part } from '../model.ts';
import type { RearWay } from './api.ts';

export interface Outline { half: number; floor: number; top: number }

const KNOWN: Record<string, Outline> = {
  veh_svc_ambulance_arrow: { half: 0.625, floor: 0.75, top: 2.22 },
  veh_svc_ambulance_arrow_white: { half: 0.68, floor: 0.69, top: 2.45 },
  ambulance: { half: 0.71, floor: 0.66, top: 2.45 },
};

export const fixed = (b: Float32Array, o: number) => b[o + 18] === RIG.fixed && b[o + 16] < MARK;
const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export class Back {
  readonly c = 0.04; readonly x0 = -1.6; readonly nx = 80; readonly ny: number;
  readonly d: Float32Array; readonly lamp: Uint8Array;
  readonly near: number[][] = [];
  constructor(h: number) { this.ny = Math.ceil((h + 0.4) / this.c); this.d = new Float32Array(this.nx * this.ny).fill(-99); this.lamp = new Uint8Array(this.nx * this.ny); }

  static *of(parts: Part[], from: number, h: number): Steps<Back> {
    const k = new Back(h);
    for (const p of parts) {
      const list: number[] = [], N = idxOf(p.geo).length;
      k.near.push(list);
      for (let t = 0; t < N;) { t = k.scan(p, list, t, pace(3000), from); yield; }
    }
    return k;
  }

  private scan(p: Part, list: number[], t: number, budget: number, from: number) {
    const b = bufOf(p.geo), I = idxOf(p.geo), { c, x0, nx, ny } = this;
    for (let work = 0; t < I.length && work < budget; t += 3, work++) {
      const A = I[t] * S, B = I[t + 1] * S, C = I[t + 2] * S;
      if ((b[A + 2] < from && b[B + 2] < from && b[C + 2] < from) || !fixed(b, A)) continue;
      list.push(t);
      const ax = b[A], ay = b[A + 1], bx = b[B], by = b[B + 1], cx = b[C], cy = b[C + 1];
      const lit = Math.round(b[A + 12] % 16) > 0;
      const i0 = Math.max(0, Math.floor((Math.min(ax, bx, cx) - x0) / c)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / c));
      const j0 = Math.max(0, Math.floor(Math.min(ay, by, cy) / c)), j1 = Math.min(ny - 1, Math.floor(Math.max(ay, by, cy) / c));
      if (lit) for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.lamp[j * nx + i] = 1;
      const det = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(det) < 1e-10) continue;
      work += (i1 - i0 + 1) * (j1 - j0 + 1);
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const px = x0 + (i + 0.5) * c - ax, py = (j + 0.5) * c - ay;
        const u = (px * (cy - ay) - (cx - ax) * py) / det, w = ((bx - ax) * py - px * (by - ay)) / det;
        if (u < -0.02 || w < -0.02 || u + w > 1.02) continue;
        const z = b[A + 2] + (b[B + 2] - b[A + 2]) * u + (b[C + 2] - b[A + 2]) * w, q = j * nx + i;
        if (z > this.d[q]) this.d[q] = z;
      }
    }
    return t;
  }

  private q(x: number, y: number) {
    const i = clamp(Math.floor((x - this.x0) / this.c), 0, this.nx - 1), j = clamp(Math.floor(y / this.c), 0, this.ny - 1);
    return j * this.nx + i;
  }
  at(x: number, y: number) { return this.d[this.q(x, y)]; }
  lit(x: number, y: number) { return this.lamp[this.q(x, y)] === 1; }
  depth(xa: number, xb: number, ya: number, yb: number, s = 0.5) {
    const out: number[] = []; let n = 0;
    for (let y = ya; y <= yb + 1e-6; y += this.c) for (let x = xa; x <= xb + 1e-6; x += this.c, n++) { const z = this.at(x, y); if (z > -99) out.push(z); }
    if (out.length < n / 2 || !out.length) return -99;
    out.sort((a, b) => a - b);
    return out[Math.min(out.length - 1, Math.floor(out.length * s))];
  }
  flat(xa: number, xb: number, ya: number, yb: number, z: number, tol = 0.1) {
    let k = 0, n = 0;
    for (let y = ya; y <= yb; y += this.c) for (let x = xa; x <= xb; x += this.c, n++) if (Math.abs(this.at(x, y) - z) < tol) k++;
    return k / Math.max(1, n);
  }
  lamps(xa: number, xb: number, ya: number, yb: number) {
    let k = 0, n = 0;
    for (let y = ya; y <= yb + 1e-6; y += this.c) for (let x = xa; x <= xb + 1e-6; x += this.c, n++) if (this.lit(x, y)) k++;
    return k / Math.max(1, n);
  }
}

function guess(k: Back, z: number, m: Model): Outline {
  const c = k.c, mid = clamp(m.spec.h * 0.55, 1.1, 1.6);
  const on = (y: number) => Math.abs(k.depth(-0.4, 0.4, y, y) - z) < 0.1;
  let lo = mid, hi = mid;
  while (lo > 0.3 && on(lo - c)) lo -= c;
  while (hi < m.spec.h + 0.2 && on(hi + c)) hi += c;
  let half = clamp(m.spec.w * 0.27, 0.55, 0.75);
  for (let x = 0.5; x < half; x += c) if (k.lamps(x, x, lo + 0.3, hi - 0.5) > 0.04 || k.lamps(-x, -x, lo + 0.3, hi - 0.5) > 0.04) { half = x - 0.06; break; }
  let floor = clamp(lo + 0.12, 0.55, 0.9), top = Math.min(hi - 0.15, floor + 1.75);
  for (let y = mid; y > floor; y -= c) if (k.lamps(-half, half, y, y) > 0.15) { floor = y + 0.06; break; }
  for (let y = mid; y < top; y += c) if (k.lamps(-half, half, y, y) > 0.15) { top = y - 0.06; break; }
  return { half, floor, top };
}

export function fitBack(k: Back, m: Model): RearWay | null {
  const mid = clamp(m.spec.h * 0.55, 1.1, 1.6), z = k.depth(-0.5, 0.5, mid - 0.4, mid + 0.4);
  if (z < m.spec.l / 2 - 0.9) return null;
  const o = KNOWN[m.key] ?? guess(k, z, m);
  if (o.half < 0.45 || o.top - o.floor < 1.15 || k.flat(-o.half, o.half, o.floor, o.top, z) < 0.85) return null;
  const face = k.depth(-o.half + 0.05, o.half - 0.05, o.floor + 0.05, o.top - 0.05);
  let step: RearWay['step'] = null;
  for (let y = o.floor - 0.06; y > 0.2; y -= k.c / 2) {
    const s = k.depth(-0.3, 0.3, y, y);
    if (s > face + 0.1) { step = { y: y + k.c / 2, z: Math.max(s, k.depth(-0.3, 0.3, y - 0.08, y, 0.8)) }; break; }
  }
  const front = Math.max(face - 2.7, m.seat[2] + 0.9);
  if (face - front < 1.4) return null;
  return { half: o.half, floor: o.floor, top: o.top, z: face, front, step, bench: { x: o.half - 0.02, y: o.floor + 0.42, z: face - 1.15, yaw: Math.PI * 0.72 } };
}
