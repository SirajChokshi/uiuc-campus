import type { Area, Bounds } from '../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import { wheelDepth } from './nwater/depth.ts';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

export const EDGE = 2;
const BRAKE = 30;
export const NEAR_EDGE = 40;

export const extentX = (fx: number, fz: number, hw: number, hl: number) => Math.abs(fx) * hl + Math.abs(fz) * hw;
export const extentZ = (fx: number, fz: number, hw: number, hl: number) => Math.abs(fz) * hl + Math.abs(fx) * hw;

export const inset = (b: Bounds, x: number, z: number) => Math.min(x - b.minX, b.maxX - x, z - b.minZ, b.maxZ - z);

export const clampIn = (b: Bounds, x: number, z: number, m: number): [number, number] =>
  [clamp(x, b.minX + m, Math.max(b.minX + m, b.maxX - m)), clamp(z, b.minZ + m, Math.max(b.minZ + m, b.maxZ - m))];

export function hold(p: number, v: number, lo: number, hi: number) {
  const room = v > 0 ? hi - p : p - lo;
  if (v === 0 || room * 2 * BRAKE > v * v) return v;
  return Math.sign(v) * Math.sqrt(2 * BRAKE * Math.max(0, room));
}

export const TURN_BACK = 60;
export function inward(b: Bounds, x: number, z: number, yaw: number) {
  const [fx, fz] = yawForward(yaw), R = TURN_BACK;
  const dx = x - b.minX < R ? 1 : b.maxX - x < R ? -1 : 0, dz = z - b.minZ < R ? 1 : b.maxZ - z < R ? -1 : 0;
  if ((!dx || fx * dx > -0.2) && (!dz || fz * dz > -0.2)) return yaw;
  return wrapAngle(yawFromDir(-fx, -fz));
}

const SHORE = [[3, 0.2], [6, 0.45], [9, 0.7]] as const;

export function waterDepth(wet: (x: number, z: number) => boolean, x: number, z: number, areas?: readonly Area[]) {
  if (!wet(x, z)) return 0;
  const still = areas && wheelDepth(areas, wet, x, z);
  if (still !== undefined) return still;
  for (const [r, depth] of SHORE) for (let i = 0; i < 12; i++) {
    const a = i * (Math.PI / 6);
    if (!wet(x + Math.cos(a) * r, z + Math.sin(a) * r)) return depth;
  }
  return 1;
}
