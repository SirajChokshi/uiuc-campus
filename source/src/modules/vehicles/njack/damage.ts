import type { V3 } from '../../../core/physics.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';

type Clear = (a: V3, b: V3) => boolean;

const corner = (v: Car, side: number, end: number): V3 => spot(v, side * (v.spec.w / 2 + 0.6), 0, end * (v.spec.l / 2 - 0.2));
const open = (v: Car, side: number, end: number, clear: Clear) => clear(spot(v, side * (v.spec.w / 2 + 0.1), 0, end * (v.spec.l / 2 - 0.2)), corner(v, side, end));

function off(v: Car, p: V3) {
  const [lx, lz] = frame(v, p.x, p.z);
  return Math.hypot(Math.max(0, Math.abs(lx) - v.spec.w / 2), Math.max(0, Math.abs(lz) - v.spec.l / 2));
}

export function struckEnd(v: Car, side: number, from: V3, clear: Clear) {
  const end = frame(v, from.x, from.z)[1] < 0 ? -1 : 1;
  return !open(v, side, end, clear) && open(v, side, -end, clear) ? -end : end;
}

export function backTo(v: Car, p: V3, end: number, clear: Clear): V3 | null {
  const [lx, lz] = frame(v, p.x, p.z), side = Math.sign(lx) || -1;
  if (!v.alive || (off(v, p) < 1.3 && lz * end > 0)) return null;
  for (const s of [side, -side]) if (open(v, s, end, clear)) return corner(v, s, end);
  return null;
}

export const atCar = (v: Car, p: V3) => v.alive && off(v, p) < 1.8;
