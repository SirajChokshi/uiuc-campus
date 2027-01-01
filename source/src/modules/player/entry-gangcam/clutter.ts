import type { V3 } from '../../../core/physics.ts';
import type { Services } from '../../../core/types.ts';
import type { Ped } from '../../pedestrians/api.ts';
import { ramp } from '../camrig/math.ts';
import type { Mover } from '../camrig/traffic.ts';

const REACH = 10, PEOPLE = 16, CARS = 8;
const BODY = 0.4, HEAD = 1.8;

export class Clutter {
  private people = new Float32Array(PEOPLE * 4);
  private cars = new Float32Array(CARS * 7);
  private np = 0;
  private nc = 0;

  get empty() { return !this.np && !this.nc; }
  clear() { this.np = this.nc = 0; }

  gather(S: Partial<Services> | undefined, me: V3, fighting: (p: Ped) => boolean) {
    this.clear();
    const near = S?.pedestrians?.near?.(me.x, me.z, REACH);
    if (near) for (let i = 0; i < near.length && this.np < PEOPLE; i++) {
      const p = near[i], q = p.position;
      if (p.state === 'down' || Math.abs(q.y - me.y) > 2 || fighting(p)) continue;
      const vx = p.velocity?.x ?? 0, vz = p.velocity?.z ?? 0, o = this.np++ * 4, A = this.people;
      A[o] = q.x - me.x + vx * 0.4; A[o + 1] = q.z - me.z + vz * 0.4;
      A[o + 2] = q.y - me.y + (p.state === 'sit' ? 1.3 : HEAD);
      A[o + 3] = 1 - 0.5 * ramp(0.5, 2.5, Math.hypot(vx, vz));
    }
    const all = S?.vehicles?.all as readonly Mover[] | undefined;
    if (all) for (let i = 0; i < all.length && this.nc < CARS; i++) {
      const v = all[i], q = v.position, x = q.x - me.x, z = q.z - me.z;
      if (Math.abs(x) > REACH || Math.abs(z) > REACH || Math.abs(q.y - me.y) > 2 || v.size.z < 2.5 || v.size.y < 0.9 || Math.abs(v.speed) > 3) continue;
      const o = this.nc++ * 7, A = this.cars;
      A[o] = x; A[o + 1] = z; A[o + 2] = Math.cos(v.yaw); A[o + 3] = Math.sin(v.yaw);
      A[o + 4] = v.size.x / 2; A[o + 5] = v.size.z / 2; A[o + 6] = q.y - me.y + v.size.y;
    }
  }

  between(cx: number, cy: number, cz: number, x: number, z: number) {
    const dx = x - cx, dz = z - cz, l2 = dx * dx + dz * dz;
    if (l2 < 0.25) return 0;
    const l = Math.sqrt(l2);
    let sum = 0;
    for (let i = 0; i < this.np; i++) {
      const A = this.people, o = i * 4, ex = A[o] - cx, ez = A[o + 1] - cz, t = (ex * dx + ez * dz) / l2;
      if (t < -0.1 || t > 0.92) continue;
      const k = Math.max(t, 0), side = Math.abs(ex * dz - ez * dx) / l;
      const wide = BODY + 1.6 * (1 - k) + 0.2;
      if (side > wide + 0.4) continue;
      const over = cy + (1.0 - cy) * k - A[o + 2];
      sum += A[o + 3] * (1 - ramp(wide * 0.6, wide + 0.4, side)) * (1 - ramp(0.5, 1.3, over)) * (1.3 - 0.6 * k);
    }
    for (let i = 0; i < this.nc; i++) {
      const A = this.cars, o = i * 7;
      let worst = 0;
      for (let s = 0; s <= 10; s++) {
        const t = s * 0.095, px = cx + dx * t - A[o], pz = cz + dz * t - A[o + 1];
        const u = Math.abs(px * A[o + 2] - pz * A[o + 3]) - A[o + 4], w = Math.abs(px * A[o + 3] + pz * A[o + 2]) - A[o + 5];
        if (u > 0.8 || w > 0.8) continue;
        const over = cy + (0.8 - cy) * t - A[o + 6];
        worst = Math.max(worst, (1 - ramp(0.2, 0.8, Math.max(u, w))) * (1 - ramp(0.5, 1.4, over)));
      }
      sum += worst * 2;
    }
    return sum;
  }
}
