import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { addBend, clamp, damp, ease } from '../motionfx/pose.ts';
import type { Riding } from '../motionfx/rider.ts';
import { CHEST, HEAD, NECK, SPINE, type Rig, foot, thigh, toe, upper } from '../rig.ts';

const ENDS = [upper(0), upper(1), thigh(0), thigh(1)];
const at = ENDS.map(() => new Vector3()), turn = ENDS.map(() => new Quaternion());
const ground = new Vector3(), sole = new Quaternion(), e = new Euler(0, 0, 0, 'YXZ');

export class Paddle {
  private w = 0; private phase = 0.25; private back = 0; private spin = 0; private look = 0;

  private x = 0; private z = 0;

  reset() { this.w = this.back = this.spin = this.look = 0; this.phase = 0.25; }

  apply(R: Rig, r: Riding, dt: number, turned: number, standing: boolean, lift: number) {
    if (Math.hypot(r.x - this.x, r.z - this.z) > 1.5) this.reset();
    this.x = r.x; this.z = r.z;
    if (dt > 0) {
      const rate = clamp(turned / dt, -4, 4);
      this.spin += (rate - this.spin) * damp(10, dt);
      const backing = r.speed < -0.15 && !r.hopping, pivoting = Math.abs(r.speed) < 1.2 && Math.abs(this.spin) > 0.5 && r.cadence < 0.3 && !r.hopping;
      this.w += ((backing || pivoting ? 1 : 0) - this.w) * damp(backing || pivoting ? 8 : 7, dt);
      if (backing || pivoting) {
        this.back += ((backing ? 1 : 0) - this.back) * damp(8, dt);
        this.phase = (this.phase + dt * Math.min(2.6, Math.max(Math.abs(r.speed) / 0.9, Math.abs(this.spin) / 0.8))) % 1;
      }
      const glance = backing ? (Math.abs(this.spin) > 0.3 ? -Math.sign(this.spin) : 1) * 0.9 : 0;
      this.look += (glance - this.look) * damp(5, dt);
    }
    if (this.w < 0.01) return;
    const k = ease(0, 1, this.w), sn = Math.sin(r.lean), cs = Math.cos(r.lean);
    ENDS.forEach((b, i) => { at[i].copy(R.at[b + 2]); turn[i].copy(R.world[b + 2]); });
    const sway = Math.sin(this.phase * Math.PI * 2);
    const floor = (x: number) => (R.rest[foot(0)].y - lift - x * sn) / cs;
    const hipZ = R.at[thigh(0)].z;
    if (!standing) {
      const reach = (R.len(thigh(0), thigh(0) + 1) + R.len(thigh(0) + 1, foot(0))) * 0.97;
      const drop = Math.max(0.06, R.at[thigh(0)].y - floor(0) - 0.05 - reach * 0.93);
      R.root.y -= Math.min(drop, 0.22) * k; R.root.z -= 0.07 * k; R.root.x += 0.025 * sway * k;
      addBend(R, SPINE, -0.08 * k);
    }
    addBend(R, CHEST, 0, this.look * 0.25); addBend(R, NECK, 0, this.look * 0.35); addBend(R, HEAD, 0, this.look * 0.45);
    R.fk();
    for (let s = 0; s < 2; s++) {
      const i = 2 + s, dir = s ? 1 : -1, p = (this.phase + s * 0.5) % 1;
      const down = p < 0.55, f = down ? p / 0.55 : 1 - (p - 0.55) / 0.45, up = down ? 0 : Math.sin(Math.PI * (p - 0.55) / 0.45);
      const along = (0.5 - f) * 0.4 * this.back;
      const across = (f - 0.5) * 0.16 * clamp(this.spin, -1.5, 1.5) * (1 - this.back * 0.6);
      const x = dir * (standing ? 0.24 : 0.3) + across;
      ground.set(x, floor(x) + 0.04 + 0.09 * up, hipZ - 0.1 + along);
      at[i].lerp(ground, k);
      const span = R.rest[foot(s)].z - R.rest[toe(s)].z;
      sole.setFromEuler(e.set(-Math.asin(Math.min(0.8, 0.04 / span)) - 0.25 * up, -dir * 0.15, -r.lean));
      turn[i].slerp(sole, k);
    }
    ENDS.forEach((b, i) => { R.reach(b, at[i], i < 2 ? -0.02 : 0.05); R.turnTo(b + 2, turn[i]); });
  }
}
