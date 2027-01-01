import { clamp, type Exchange, type Moving } from './boxes.ts';

export function shakeFor(felt: number, dv: number, share: number) {
  const floor = dv * 0.7 * clamp(share / 0.4, 0.25, 1);
  return clamp(Math.max(felt, floor) / 20, 0.1, 1);
}

export const frameMass = (mass: number) => mass * 0.4;
const THROWN = 10;
export const SCRAPE = 9;

export function knockFrame(a: Moving, b: Moving, lean: number): Exchange {
  const rx = a.vx - b.vx, rz = a.vz - b.vz, closing = Math.hypot(rx, rz), ux = rx / (closing || 1), uz = rz / (closing || 1);
  const m = frameMass(b.mass), lost = (closing * m) / (a.mass + m);
  const sx = -uz, sz = ux, off = (b.x - a.x) * sx + (b.z - a.z) * sz, side = Math.abs(off) > 0.1 ? Math.sign(off) : lean;
  const on = Math.min(THROWN, closing * 0.7), aside = Math.min(4.5, 1 + closing * 0.3) * side;
  return { closing, ax: -ux * lost, az: -uz * lost, aspin: 0, bx: ux * on + sx * aside, bz: uz * on + sz * aside, bspin: -side * Math.min(4, closing * 0.3) };
}
