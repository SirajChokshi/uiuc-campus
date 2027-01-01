import type { Model } from '../model.ts';
import type { Solid } from '../realism/trails-fields.ts';
import type { Kit } from '../realism/trails-mesh.ts';

interface Survey { M: Model; kit: Kit; solids?: Solid[] }

function wall(o: Survey, x0: number, z0: number, x1: number, z1: number, h: number) {
  const a = o.kit.P(x0, 0, z0), b = o.kit.P(x1, 0, z1), x = (a[0] + b[0]) / 2, z = (a[2] + b[2]) / 2;
  const y = Math.min(a[1], b[1], o.M.t.at(a[0], a[2]), o.M.t.at(b[0], b[2])) - 0.3;
  o.solids!.push({ x, y, z, r: 0.05, h: a[1] + h - y, len: Math.hypot(b[0] - a[0], b[2] - a[2]), yaw: Math.atan2(a[2] - b[2], b[0] - a[0]) });
}

export function benchSolid(o: Survey, len: number) {
  if (o.solids) wall(o, -len / 2, 0, len / 2, 0, 0.5);
}

export function cageSolid(o: Survey) {
  if (!o.solids) return;
  const n = 9, R = 3.6, post = (i: number) => { const a = -Math.PI / 2 + 0.9 + (i / (n - 1)) * (Math.PI * 2 - 1.8); return [Math.cos(a) * R, Math.sin(a) * R * 1.1]; };
  for (let i = 0; i < n - 1; i++) {
    const [x0, z0] = post(i), [x1, z1] = post(i + 1);
    wall(o, x0, z0, x1, z1, 4);
  }
}
