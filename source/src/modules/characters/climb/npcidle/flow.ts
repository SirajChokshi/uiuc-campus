import { Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../../motion.ts';
import { addBend, clamp, damp, ease } from '../../motionfx/pose.ts';
import { CHEST, HEAD, JAW, NB, NECK, fore, hand, upper, type Rig } from '../../rig.ts';
import { isIdleClip } from './clips.ts';

const off = new Quaternion(), ID = new Quaternion();
const RATE = Array.from({ length: NB }, (_, i) => (i === HEAD || i === NECK || i === JAW ? 9 : i <= CHEST ? 7 : i < 16 ? [7, 6, 5.2, 4.6, 4.6][(i - 6) % 5] : 7));

export class IdleFlow {
  private gap = Array.from({ length: NB }, () => new Quaternion());
  private rootGap = new Vector3();
  private cut = -1; private t = 9; private seen = false;
  private x = 0; private vx = 0; private swing = 0; private sv = 0;

  apply(N: Rig, a: Animator, dt: number, jump: boolean, shown: Rig): boolean {
    if (a.hero) return false;
    const on = isIdleClip(a.cur) && !a.moving;
    if (jump || !this.seen) { this.seen = true; this.cut = a.cut; this.t = 9; this.x = N.root.x; this.vx = this.swing = this.sv = 0; return false; }
    dt = Math.min(dt, 0.1);
    if (a.cut !== this.cut) {
      this.cut = a.cut;
      if (on && isIdleClip(a.faded)) {
        for (let i = 0; i < NB; i++) this.gap[i].copy(N.local[i]).invert().premultiply(shown.local[i]);
        this.rootGap.subVectors(shown.root, N.root);
        this.t = 0;
      } else this.t = 9;
    }
    if (!on) { this.t = 9; this.x = N.root.x; this.vx = this.swing = this.sv = 0; return false; }
    if (this.t < 1.6) {
      this.t += dt;
      for (let i = 0; i < NB; i++) {
        const u = this.t * RATE[i], k = (1 + u) * Math.exp(-u) * (1 - ease(1.2, 1.6, this.t));
        N.local[i].premultiply(off.slerpQuaternions(ID, this.gap[i], k));
      }
      const u = this.t * 7;
      N.root.addScaledVector(this.rootGap, (1 + u) * Math.exp(-u) * (1 - ease(1.2, 1.6, this.t)));
    }
    if (dt > 0) {
      const v = clamp((N.root.x - this.x) / dt, -0.5, 0.5);
      this.vx += (v - this.vx) * damp(10, dt);
      this.sv += (-this.vx * 6 - this.swing * 40 - this.sv * 7) * dt;
      this.swing = clamp(this.swing + this.sv * dt, -0.08, 0.08);
    }
    this.x = N.root.x;
    if (!a.held && a.cur.clip.name !== 'talk' && Math.abs(this.swing) > 1e-3) {
      N.fk();
      for (let s = 0; s < 2; s++) {
        const loose = ease(0.1, -0.02, N.at[hand(s)].y - N.at[0].y);
        addBend(N, upper(s), 0, 0, this.swing * loose);
        addBend(N, fore(s), 0, 0, this.swing * 0.5 * loose);
      }
    }
    return this.t < 1.6;
  }
}
