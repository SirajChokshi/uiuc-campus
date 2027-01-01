import { Vector3 } from 'three/webgpu';
import { damp, ease } from '../motionfx/pose.ts';

export class Steady {
  private grip = [0, 0];
  private off = [new Vector3(), new Vector3()];

  reset() { this.grip[0] = this.grip[1] = 0; for (const o of this.off) o.set(0, 0, 0); }

  hold(s: number, want: number, dt: number) {
    if (dt <= 0) return want;
    const g = (this.grip[s] += (want - this.grip[s]) * damp(want > this.grip[s] ? 22 : 16, dt));
    return g < 0.005 && want <= 0 ? (this.grip[s] = 0) : g;
  }

  foot(s: number, p: Vector3, aim: Vector3, dt: number) {
    if (dt <= 0) return aim;
    const o = this.off[s];
    aim.sub(p);
    o.lerp(aim, damp(aim.lengthSq() > o.lengthSq() ? 30 : 18, dt));
    return aim.addVectors(p, o);
  }
}

export const overBarrier = (d: number, back: number, deep: number) => ease(-0.25, 0.05, d) * (1 - ease(deep - 0.05, deep + 0.3, back));
