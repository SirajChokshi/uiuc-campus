import type { XZ } from '../../../core/data.ts';
import type { Mesher } from '../mesher.ts';
import type { Plan, Wall } from '../plan.ts';
import { coredOf, type CoreLanding } from './staircore-plan.ts';
import { wellsOn } from './walkstair-plan.ts';

export function coreWall(p: Plan, d: CoreLanding): { wall: Wall; t: number; at: XZ; n: XZ } | null {
  const a = p.frame.toLocal(...d.at), s = p.frame.toLocal(...d.stand), r = p.roomAt(...s);
  if (r < 0) return null;
  const len = Math.hypot(s[0] - a[0], s[1] - a[1]) || 1, dx = (s[0] - a[0]) / len, dz = (s[1] - a[1]) / len;
  let best: { wall: Wall; t: number; at: XZ; n: XZ } | null = null, bd = 1.2;
  for (const wall of p.rooms[r].walls) {
    const sg = wall.left === r ? 1 : -1, n: XZ = [-wall.dz * sg, wall.dx * sg];
    if ((sg > 0 ? wall.right : wall.left) >= 0 || n[0] * dx + n[1] * dz < 0.7 || wall.len < 1) continue;
    const h = Math.min(d.width / 2, wall.len / 2), t = Math.min(wall.len - h, Math.max(h, (s[0] - wall.a[0]) * wall.dx + (s[1] - wall.a[1]) * wall.dz));
    const at: XZ = [wall.a[0] + wall.dx * t, wall.a[1] + wall.dz * t], g = (s[0] - at[0]) * n[0] + (s[1] - at[1]) * n[1];
    const off = Math.hypot(at[0] - a[0], at[1] - a[1]);
    if (g < 0.3 || off >= bd) continue;
    bd = off; best = { wall, t, at, n };
  }
  return best;
}

export function drawCoreDoors(p: Plan, M: Mesher) {
  for (const d of coredOf(p.floor)?.doors ?? []) {
    if (d.walk && wellsOn(p.floor).some((w) => w.id === d.id)) continue;
    const w = coreWall(p, d);
    if (!w) continue;
    const width = Math.min(d.width, w.wall.len - 0.1), h = Math.min(2.2, p.height - 0.3);
    M.place(w.at[0], 0, w.at[1], Math.atan2(w.n[0], w.n[1]));
    M.box('metal', 0x3a3d42, 0, 0, 0.1, width + 0.14, h + 0.07, 0.06);
    M.box('paint', 0x8c3b2e, 0, 0, 0.13, width, h, 0.04);
    M.box('glass', 0x9fb4c0, width * 0.15, 1.3, 0.155, 0.16, 0.6, 0.02);
    M.box('metal', 0xb8bcc0, 0, 1, 0.18, width * 0.8, 0.05, 0.06);
    M.box('glow', 0x3fbf6a, 0, h + 0.14, 0.12, 0.36, 0.14, 0.05);
  }
  M.place();
}
