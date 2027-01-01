import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Stair } from '../furnish.ts';
import { inPoly } from '../geom.ts';
import { shade, type Mat, type Mesher } from '../mesher.ts';
import type { PRoom } from '../plan.ts';

type V = [number, number, number];
export interface Span { x0: number; x1: number; f0: number; f1: number }

const place = (s: Stair, x: number, f: number): XZ => { const [fx, fz] = yawForward(s.yaw); return [s.o[0] - fz * x + fx * f, s.o[1] + fx * x + fz * f]; };

export function landingDepth(s: Stair, r: PRoom, q: Span) {
  const inside = (d: number) => [q.x0 + 0.05, (q.x0 + q.x1) / 2, q.x1 - 0.05].every((x) => inPoly(r.poly, ...place(s, x, q.f0 - d - 0.1)));
  let d = 0;
  while (d < 1.6 && inside(d + 0.1)) d += 0.1;
  return d < 0.6 ? 0 : d;
}

export const soffit = (M: Mesher, m: Mat, col: number, x0: number, x1: number, f0: number, f1: number, y: number, k = 1) =>
  M.quad(m, col, [x0, y, -f1], [x1 - x0, 0, 0], [0, 0, f1 - f0], undefined, k);

export function walls(M: Mesher, wall: Mat, wc: number, q: Span, y0: number, y1: number, k0: number, k1: number, front = true) {
  const w = q.x1 - q.x0, d = q.f1 - q.f0, up: V = [0, y1 - y0, 0];
  M.quad(wall, wc, [q.x0, y0, -q.f0], [0, 0, -d], up, undefined, k0, k1);
  M.quad(wall, wc, [q.x1, y0, -q.f1], [0, 0, d], up, undefined, k0, k1);
  M.quad(wall, wc, [q.x0, y0, -q.f1], [w, 0, 0], up, undefined, k0, k1);
  if (front) M.quad(wall, wc, [q.x1, y0, -q.f0], [-w, 0, 0], up, undefined, k0, k1);
}

export function upperStorey(M: Mesher, s: Stair, r: PRoom, q: Span, storey: number, top: number, wall: Mat, wc: number, roof: number, floor: number) {
  const H = r.h, back = landingDepth(s, r, q), all = { ...q, f0: q.f0 - back };
  if (back) {
    walls(M, wall, wc, q, H, storey, 0.95, 0.95, false);
    walls(M, wall, wc, all, storey, top, 0.95, 0.8);
    M.quad('wall_paint', shade(roof, 0.92), [q.x1, H, -q.f0], [q.x0 - q.x1, 0, 0], [0, storey - H, 0]);
    M.quad('paint', floor, [q.x0, storey, -all.f0], [q.x1 - q.x0, 0, 0], [0, 0, -back]);
    const x = s.back, z = -all.f0 - 0.01, h = Math.min(2.05, top - storey - 0.2), w = Math.min(1, s.w - 0.1);
    M.box('paint', 0x5a6068, x, storey, z, w + 0.1, h + 0.05, 0.04, 'b');
    M.box('paint', 0x7d838a, x, storey, z - 0.02, w, h, 0.04, 'b');
    M.box('metal', 0xb0b0b0, x, storey + 0.95, z - 0.06, w * 0.75, 0.05, 0.05);
  } else walls(M, wall, wc, q, H, top, 0.95, 0.8);
  soffit(M, 'wall_paint', roof, all.x0, all.x1, all.f0, all.f1, top);
  const cx = (q.x0 + q.x1) / 2, cf = (q.f0 + q.f1) / 2;
  soffit(M, 'glow', 0xfff0dc, cx - 0.4, cx + 0.4, cf - 0.15, cf + 0.15, top - 0.02);
}
