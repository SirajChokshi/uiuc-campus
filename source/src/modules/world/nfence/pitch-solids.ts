import type { Model } from '../model.ts';
import { noteGoal } from '../ncol3/goal-survey.ts';
import type { Solid } from '../realism/trails-fields.ts';
import type { Kit } from '../realism/trails-mesh.ts';

interface Survey { M: Model; kit: Kit; solids?: Solid[] }

export const NET = 'net_fence';

function crossed(M: Model, ax: number, az: number, bx: number, bz: number) {
  const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az)));
  for (let i = 0; i <= n; i++) {
    const x = ax + ((bx - ax) * i) / n, z = az + ((bz - az) * i) / n;
    if (M.g.near(x, z, 12, (e) => !e.hidden && !e.bridge).some((h) => h.d < h.e.hw + 0.3)) return true;
  }
  return false;
}

export function goalNet(o: Survey, w: number, h: number, top: number, depth: number, hockey = false) {
  if (!o.solids) return;
  const v = Math.min(1, 1.1 / h), back = top > 0.1 ? depth + (top - depth) * v ** 1.5 : depth * (1 - v);
  const hw = w / 2;
  const walls = [[-hw, -back, hw, -back], [-hw, 0, -hw, -back], [hw, 0, hw, -back]].map(([x0, z0, x1, z1]) => [o.kit.P(x0, 0, z0), o.kit.P(x1, 0, z1)]);
  if (walls.some(([a, b]) => crossed(o.M, a[0], a[2], b[0], b[2]))) return;
  for (const [a, b] of walls) {
    const x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2;
    o.solids.push({ x, y: Math.min(a[1], o.M.t.at(x, z)) - 0.3, z, r: 0.05, h: h + 0.3, len: Math.hypot(b[0] - a[0], b[2] - a[2]), yaw: Math.atan2(a[2] - b[2], b[0] - a[0]), kind: NET });
  }
  noteGoal(o.M, o.kit, w, h, top, depth, hockey, o.solids.slice(-3));
}
