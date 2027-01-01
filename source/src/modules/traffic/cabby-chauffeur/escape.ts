import { clamp, wrap, yawOf } from '../path.ts';
import { legTime, PAUSE, type Clear, type Manoeuvre, type Pose } from './turn.ts';

const STEP = 0.15;

export function escape(x: number, z: number, yaw: number, tx: number, tz: number, fx: number, fz: number, hl: number, clear: Clear, most = 9): Manoeuvre | null {
  const arm = hl * 0.6, goal = yawOf(fx, fz), k = 1 / (3.6 * clamp(hl / 2.4, 0.85, 1.3));
  const lat = (px: number, pz: number) => (pz - tz) * fx - (px - tx) * fz;
  const side = Math.sign(lat(x, z)) || 1;

  for (let back = 0; back <= most; back += 1) {
    for (const lean of back ? [0, 0.6] : [0]) {
      let th = yaw, rx = x + Math.sin(th) * arm, rz = z + Math.cos(th) * arm, d = 0;
      const poses: Pose[] = [{ x, z, yaw, dir: back ? -1 : 1, d: 0 }];
      const roll = (curv: number, way: 1 | -1) => {
        const nth = th + curv * STEP * way, mid = (th + nth) / 2;
        const nx = rx - Math.sin(mid) * STEP * way, nz = rz - Math.cos(mid) * STEP * way;
        const dx = -Math.sin(nth), dz = -Math.cos(nth), cx = nx + dx * arm, cz = nz + dz * arm;
        if (!clear(cx, cz, dx, dz)) return false;
        th = nth; rx = nx; rz = nz; d += STEP;
        poses.push({ x: cx, z: cz, yaw: wrap(th), dir: way, d });
        return true;
      };
      let ok = true;
      while (d < back - 1e-6) if (!roll(-lean * k * side * (d < 2.5 ? 1 : 0), -1)) { ok = false; break; }
      if (!ok) { if (!lean) return null; continue; }
      const from = d;
      let done = false;
      while (d - from < 24) {
        const c = lat(rx, rz), r = wrap(goal - th);
        if (Math.abs(c) < 0.15 && Math.abs(r) < 0.04 && d - from > 2) { done = true; break; }
        const want = clamp(c * 0.45, -0.75, 0.75);
        if (!roll(clamp((want + r) * 0.9, -k, k), 1)) break;
      }
      if (!done && !(d - from > 8 && Math.abs(lat(rx, rz)) < 0.6 && Math.abs(wrap(goal - th)) < 0.15)) continue;
      const secs = (back ? legTime(from, -1) + PAUSE : 0) + legTime(d - from, 1);
      return { poses, legs: back ? 2 : 1, secs, lo: -back, hi: d - from };
    }
  }
  return null;
}
