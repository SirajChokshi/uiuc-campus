import type { XZ } from '../../../core/data.ts';
import { GROUP } from '../../../core/physics.ts';
import { inPoly, inRect, inRing } from '../geom.ts';
import type { Mat, Mesher } from '../mesher.ts';
import type { Plan } from '../plan.ts';
import { keepEndLands } from './staircore-plan.ts';
import { crosses, noteWall, wallBuilt } from './tall-draw.ts';
import { hasDrum, inTall } from './tall-plan.ts';
import { laidOn, outCuts } from './walkstair-plan.ts';

type Solid = (x: number, y0: number, z: number, w: number, h: number, d: number, yaw: number, grp?: number, kind?: string) => void;
const STEP = 0.1, DEEP = 0.1, REACH = 0.4;

export function guardCuts(p: Plan, M: Mesher, fin: readonly { wall: Mat; wc: number }[], solid: Solid) {
  const cuts = keepEndLands(p, outCuts(p));
  if (!cuts.length || hasDrum(p.floor)) return;
  const cut = (x: number, z: number) => cuts.some((q) => inRect(q, x, z)), walks = laidOn(p);
  M.place();
  for (const w of p.walls) for (const sg of [1, -1]) {
    const room = sg > 0 ? w.left : w.right;
    if (room < 0) continue;
    const at = (t: number, off: number): XZ => [w.a[0] + w.dx * t - w.dz * sg * off, w.a[1] + w.dz * t + w.dx * sg * off];
    const h = p.rooms[room].h, f = fin[room] ?? fin[0], yaw = Math.atan2(-w.dz, w.dx);
    for (const [a, b] of p.solids(w)) {
      const n = Math.max(1, Math.ceil((b - a) / STEP)), d = (b - a) / n;
      let from = -1, off = 0;
      for (let k = 0; k <= n; k++) {
        let need = -1;
        if (k < n) {
          const t = a + (k + 0.5) * d, [x, z] = at(t, 0);
          if ((cut(...at(t, -0.15)) || cut(...at(t, 0.05))) && !crosses(p, x, z, w.dx, w.dz) && !wallBuilt(p, x, z, w.dx, w.dz)) {
            for (let o = 0; o <= REACH + 1e-6; o += 0.05) {
              const [u, v] = at(t, o + 0.02);
              if (cut(u, v)) continue;
              if (inPoly(p.rooms[room].poly, ...at(t, o + 0.1)) && !inTall(p, u, v, 0.05) && !walks.some((l) => !l.w.level && inRing(l.well, u, v))) need = o;
              break;
            }
          }
        }
        if (from >= 0 && (need < 0 || Math.abs(need - off) > 0.01)) {
          const t0 = a + from * d, t1 = a + k * d, [x, z] = at((t0 + t1) / 2, off + DEEP / 2), l = t1 - t0 + 0.04;
          solid(x, 0, z, l, h, DEEP, yaw, GROUP.static, 'interior');
          noteWall(p, x, 0, z, l, h, DEEP, yaw);
          if (off > 0.05) {
            const e = at(t0, off + 0.005), g = at(t1, off + 0.005);
            M.quad(f.wall, f.wc, [e[0], 0, e[1]], [g[0] - e[0], 0, g[1] - e[1]], [0, h, 0]);
            M.quad(f.wall, f.wc, [g[0], 0, g[1]], [e[0] - g[0], 0, e[1] - g[1]], [0, h, 0]);
          }
          from = -1;
        }
        if (need >= 0 && from < 0) { from = k; off = need; }
      }
    }
  }
}
