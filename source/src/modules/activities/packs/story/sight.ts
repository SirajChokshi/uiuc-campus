import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import { dist } from '../../graph.ts';
import type { Sites } from '../../sites.ts';

export function inSight(ctx: Ctx, p: XZ, far = 110, margin = 0.15): boolean {
  const cam = ctx.camera;
  if (!cam?.matrixWorldInverse) return false;
  const e = cam.matrixWorldInverse.elements, x = p[0], y = ctx.geo.height(p[0], p[1]) + 1, z = p[1];
  const cx = e[0] * x + e[4] * y + e[8] * z + e[12], cz = -(e[2] * x + e[6] * y + e[10] * z + e[14]);
  if (Math.hypot(cx, cz) > far) return false;
  if (cz < 0) return cz > -1.5 && Math.abs(cx) < 1.5;
  const k = cam.projectionMatrix.elements[0] || 1;
  return Math.abs(cx * k) < cz * (1 + margin) + 1;
}

const open = (s: Sites, a: XZ, b: XZ) => !s.blocked(b, 0.5) && s.clearLine(a, b) && !s.fenced(a, b);

export function offstage(ctx: Ctx, s: Sites, around: XZ, radii = [7, 11, 16, 24, 34]): XZ | null {
  const [fx, fz] = yawForward(ctx.services.player.cameraYaw), back = Math.atan2(-fz, -fx);
  for (const r of radii) for (const o of [0, 0.5, -0.5, 1, -1, 1.4, -1.4, 1.8, -1.8, 2.4, -2.4]) {
    const q: XZ = [around[0] + Math.cos(back + o) * r, around[1] + Math.sin(back + o) * r];
    if (!inSight(ctx, q, 110, 0.35) && open(s, around, q)) return q;
  }
  return null;
}

export function awayFrom(ctx: Ctx, s: Sites, from: XZ, i = 0): XZ {
  const me: XZ = [ctx.services.player.position.x, ctx.services.player.position.z], d = dist(me, from);
  const a = (d > 0.5 ? Math.atan2(from[1] - me[1], from[0] - me[0]) : 0) + ((i % 5) - 2) * 0.35;
  const hidden = offstage(ctx, s, from, [18, 26, 36]);
  for (const r of [36, 24, 14]) for (const o of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
    const q: XZ = [from[0] + Math.cos(a + o) * r, from[1] + Math.sin(a + o) * r];
    if (open(s, from, q)) return q;
  }
  return hidden ?? s.nearby(from, 20, 35, Math.atan2(-Math.cos(a), -Math.sin(a)));
}
