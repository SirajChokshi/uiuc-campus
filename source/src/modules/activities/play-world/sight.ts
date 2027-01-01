import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Areas } from './api.ts';

export interface Reach { load: number; unload: number; far: number; sets: number; things: number }

export const REACH: Record<string, Reach> = {
  low: { load: 200, unload: 250, far: 170, sets: 8, things: 80 },
  medium: { load: 220, unload: 270, far: 190, sets: 10, things: 100 },
  high: { load: 240, unload: 290, far: 210, sets: 12, things: 140 },
  ultra: { load: 250, unload: 300, far: 220, sets: 16, things: 200 },
};
export const reachOf = (ctx: Ctx): Reach => REACH[ctx.config?.quality ?? 'high'] ?? REACH.high;

export const indoors = (ctx: Ctx) => !!(ctx.services.interiors?.inside || ctx.services.homes?.current);

export interface Lines { clearLine?(a: XZ, b: XZ): boolean; solidAt?(x: number, z: number): unknown }

export function inView(ctx: Ctx, p: XZ, r: number, far: number, lines?: Lines) {
  const cam = ctx.camera;
  const e = cam.matrixWorldInverse.elements, y = (ctx.geo?.height(p[0], p[1]) ?? 0) + 1;
  const cx = e[0] * p[0] + e[4] * y + e[8] * p[1] + e[12], cy = e[1] * p[0] + e[5] * y + e[9] * p[1] + e[13], cz = -(e[2] * p[0] + e[6] * y + e[10] * p[1] + e[14]);
  const d = Math.hypot(cx, cz);
  if (d - r > far) return false;
  if (d < r + 6) return true;
  if (cz < -r) return false;
  const m = cam.projectionMatrix.elements, k = m[0] || 1, depth = Math.max(cz, 0);
  if (Math.abs(cx) - r * 1.5 >= depth * (1.2 / k) + 1) return false;
  if (m[5] && Math.abs(cy) - Math.max(r, 4) * 1.5 >= depth * (1.3 / m[5]) + 1) return false;
  if (!lines?.clearLine || d < 25 || r > 20 || indoors(ctx)) return true;
  const eye: XZ = [cam.position.x, cam.position.z];
  if (lines.solidAt?.(eye[0], eye[1]) || lines.solidAt?.(p[0], p[1])) return true;
  const sx = (-(p[1] - eye[1]) / d) * r, sz = ((p[0] - eye[0]) / d) * r;
  return lines.clearLine(eye, p) || lines.clearLine(eye, [p[0] + sx, p[1] + sz]) || lines.clearLine(eye, [p[0] - sx, p[1] - sz]);
}

export function byDistance(reach: Reach, me: () => XZ): Areas {
  return { loaded(at, was) { const p = me(); return Math.hypot(at[0] - p[0], at[1] - p[1]) < (was ? reach.unload : reach.load); } };
}

export function inLane(hit: { dist: number; dx: number; dz: number; road: { width: number } } | undefined, yaw: number) {
  if (!hit) return false;
  const half = hit.road.width / 2;
  if (half < 4 || hit.dist < half - 2.8) return true;
  return Math.abs(-Math.sin(yaw) * hit.dx - Math.cos(yaw) * hit.dz) < 0.85;
}
