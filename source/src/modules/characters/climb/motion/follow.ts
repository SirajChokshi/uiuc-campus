import { Quaternion } from 'three/webgpu';
import { CHEST, HEAD, NECK, SPINE, type Rig, fore, hand, upper } from '../../rig.ts';

const BONES = [SPINE, CHEST, NECK, HEAD, upper(0), fore(0), hand(0), upper(1), fore(1), hand(1)];
const N = BONES.length;
const q = new Quaternion(), r = new Quaternion();

export class Follow {
  private at = BONES.map(() => new Quaternion());
  private vel = new Float32Array(N * 3);
  private known = false;

  reset() { this.known = false; this.vel.fill(0); }

  apply(R: Rig, dt: number, k: number, w: number) {
    if (!this.known) { BONES.forEach((b, i) => this.at[i].copy(R.local[b])); this.known = true; return; }
    for (let i = 0; i < N; i++) {
      const b = BONES[i], goal = R.local[b], cur = this.at[i];
      q.copy(cur).invert().premultiply(goal);
      const s = q.w < 0 ? -1 : 1, x = q.x * s, y = q.y * s, z = q.z * s, n = Math.hypot(x, y, z);
      const f = n < 1e-7 ? 2 : (2 * Math.atan2(n, Math.abs(q.w))) / n;
      const o = i * 3, V = this.vel;
      const stiff = w * (b >= upper(0) ? 0.85 : 1.1);
      if (dt > 0) {
        const steps = Math.min(8, Math.ceil(dt * 240)), h = dt / steps;
        let ex = x * f, ey = y * f, ez = z * f;
        for (let j = 0; j < steps; j++) {
          V[o] += (ex * stiff * stiff - 1.5 * stiff * V[o]) * h;
          V[o + 1] += (ey * stiff * stiff - 1.5 * stiff * V[o + 1]) * h;
          V[o + 2] += (ez * stiff * stiff - 1.5 * stiff * V[o + 2]) * h;
          ex -= V[o] * h; ey -= V[o + 1] * h; ez -= V[o + 2] * h;
        }
        const m = Math.hypot(ex, ey, ez);
        const most = 0.35;
        if (m > most) { const c = most / m; ex *= c; ey *= c; ez *= c; }
        const mm = Math.min(m, most);
        if (mm < 1e-7) cur.copy(goal);
        else {
          const g = Math.sin(mm / 2) / mm;
          r.set(-ex * g, -ey * g, -ez * g, Math.cos(mm / 2));
          cur.multiplyQuaternions(r, goal).normalize();
        }
      }
      goal.slerp(cur, k);
    }
    R.fk();
  }
}
