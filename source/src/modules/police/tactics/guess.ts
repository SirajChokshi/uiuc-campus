import type { XZ } from '../../../core/data.ts';
import { dist, isStreet, Path, type Obstacles, type RoadGraph } from '../nav.ts';

export const GLIMPSE = 0.6;

export function onward(g: RoadGraph, o: Obstacles, x: number, z: number, vx: number, vz: number, len: number, driving: boolean): Path {
  const sp = Math.hypot(vx, vz) || 1, fx = vx / sp, fz = vz / sp;
  if (driving) {
    const s = g.snap(x, z, 14, (e) => isStreet(e.road)) ?? g.snap(x, z, 8);
    const al = s ? s.dx * fx + s.dz * fz : 0;
    if (s && Math.abs(al) > 0.5) {
      const end = g.ahead(s, al > 0, len, true);
      const pts = end ? g.route(s, end) : [];
      if (pts.length > 1) {
        const p = new Path(pts), q = p.at(25);
        return new Path(p.len > 30 ? [[x, z], [q.x, q.z], ...pts.filter((_, i) => p.cum[i] > 26)] : [[x, z], ...pts.slice(1)]);
      }
    }
  }
  let run = 0;
  while (run < len && o.free(x + fx * (run + 8), z + fz * (run + 8), 0.5, false) && o.clear(x, z, x + fx * (run + 8), z + fz * (run + 8), 0.5)) run += 8;
  return new Path([[x, z], [x + fx * Math.max(0.5, run), z + fz * Math.max(0.5, run)]]);
}

export class Guess {
  path: Path | null = null;
  at: XZ = [0, 0];
  vel: XZ = [0, 0];
  t = 0;
  private s = 0;
  private sp = 0;

  reset() { this.path = null; this.t = 0; }

  begin(g: RoadGraph, o: Obstacles, at: XZ, vel: XZ, driving: boolean) {
    const sp = Math.hypot(vel[0], vel[1]);
    this.at = [at[0], at[1]]; this.vel = [vel[0], vel[1]]; this.t = 0; this.s = 0; this.sp = sp;
    this.path = sp < 1.2 ? new Path([this.at, [at[0] + 0.01, at[1]]]) : onward(g, o, at[0], at[1], vel[0], vel[1], driving ? 260 : 40, driving);
  }

  step(dt: number) {
    const p = this.path;
    if (!p) return;
    this.t += dt;
    if (this.sp < 1.2) return;
    const v = this.sp * Math.max(0.5, 1 - this.t * 0.06);
    this.s = Math.min(p.len, this.s + v * dt);
    const q = p.at(this.s);
    this.at = [q.x, q.z];
    if (dist(p.pts[0][0], p.pts[0][1], p.end[0], p.end[1]) > 1) this.vel = [q.dx * v, q.dz * v];
  }
  get spent() { return !!this.path && this.s >= this.path.len; }
}
