import type { V3 } from '../../../core/physics.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp, Spring } from '../camrig/math.ts';
import { boomDir } from '../camrig/orbit.ts';

const AHEAD = [0.12, 0.25, 0.4];
const TOP = 1.2, STEPS = [0.15, 0.3, 0.45, 0.6, 0.8, 1];
const G = 9.8;

export class LedgeLift {
  up = 0;
  private s = new Spring();
  private want = 0;
  private wait = 0;
  private hold = 0;
  private at = { x: 0, y: 0, z: 0 };
  private d = { x: 0, y: 0, z: 0 };
  private to = { x: 0, y: 0, z: 0 };

  reset() { this.up = this.want = this.wait = this.hold = 0; this.s.set(0); }

  update(dt: number, root: V3, vel: V3, falling: boolean, yaw: number, pitch: number, len: number, clear: Clear, snap: boolean) {
    if (snap) { this.reset(); return 0; }
    if (!falling && !this.up && !this.want) return 0;
    if ((this.wait -= dt) <= 0) {
      this.wait = 0.05;
      let need = 0;
      if (falling) for (const t of AHEAD) need = Math.max(need, this.over(root, vel, t, yaw, pitch, len, clear, need));
      else if (this.up > 0) need = this.over(root, vel, 0, yaw, pitch, len, clear, 0);
      if (need >= this.want) { this.want = need; this.hold = 0.35; }
      else if ((this.hold -= 0.05) <= 0) this.want = need;
    }
    const goal = clamp(this.want, 0, Math.max(0, TOP - pitch));
    this.up = this.s.to(goal, goal > this.up ? 0.12 : 0.6, dt, goal > this.up ? 4 : 1.2);
    if (!goal && this.up < 2e-3) this.up = this.s.set(0);
    return this.up;
  }

  private over(root: V3, vel: V3, t: number, yaw: number, pitch: number, len: number, clear: Clear, least: number) {
    const a = this.at, d = this.d, to = this.to;
    a.x = root.x; a.y = root.y; a.z = root.z;
    if (t > 0) {
      to.x = vel.x * t; to.z = vel.z * t; to.y = vel.y * t - 0.5 * G * t * t;
      const l = Math.hypot(to.x, to.y, to.z);
      if (l > 0.05) {
        d.x = to.x / l; d.y = to.y / l; d.z = to.z / l;
        const m = Math.max(0, Math.min(l, clear(root, d, l + 1.2) - 1.2));
        a.x += d.x * m; a.y += d.y * m; a.z += d.z * m;
      }
    }
    const full = len * 0.97, now = clear(a, boomDir(d, yaw, pitch + least), len);
    if (now >= full) return least;
    for (const k of STEPS) {
      if (k <= least || pitch + k > TOP + 0.1) continue;
      if (clear(a, boomDir(d, yaw, pitch + k), len) >= full) return k + 0.06;
    }
    return least;
  }
}
