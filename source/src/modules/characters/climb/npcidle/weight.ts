import { Quaternion, Vector3 } from 'three/webgpu';
import type { Animator } from '../../motion.ts';
import { addBend, damp, ease } from '../../motionfx/pose.ts';
import { CHEST, HIPS, SPINE, foot, thigh, type Rig } from '../../rig.ts';
import { isIdleClip } from './clips.ts';

const h = (seed: number, k: number) => (seed * k) % 1;
const UP = new Vector3(0, 1, 0), turn = new Quaternion();
const ankle = [new Vector3(), new Vector3()], sole = [new Quaternion(), new Quaternion()];

export class IdleWeight {
  private k = 0; private seed = -1; private r = 1;
  private side = 0; private want = 0; private wait = 0; private v = 0; private t = 0;
  private rand() { return ((this.r = (this.r * 16807) % 2147483647) / 2147483647); }

  shift() { if (this.wait < 3) this.wait = 0; }

  apply(R: Rig, a: Animator, dt: number, jump: boolean) {
    if (a.hero) return;
    const on = isIdleClip(a.cur) && !a.moving;
    if (this.seed !== a.whim || jump) {
      this.seed = a.whim; this.r = Math.floor(this.seed * 2 ** 30) + 1; this.k = on ? 1 : 0;
      this.side = this.want = (this.rand() < 0.5 ? -1 : 1) * (0.4 + this.rand() * 0.6); this.v = 0; this.wait = 1 + this.rand() * 3; this.t = h(this.seed, 613) * 20;
    }
    if (!on && this.k < 0.01) { this.k = 0; return; }
    dt = Math.min(dt, 0.1);
    this.k += ((on ? 1 : 0) - this.k) * damp(on ? 5 : a.moving ? 14 : 8, dt);
    if ((this.wait -= dt) <= 0) {
      this.want = -Math.sign(this.want || 1) * (0.5 + this.rand() * 0.5);
      this.wait = 3 + this.rand() * 3;
    }
    const acc = (this.want - this.side) * 9 - this.v * 6;
    this.v += acc * dt; this.side += this.v * dt;
    this.t += dt;
    const w = ease(0, 1, this.k), seed = this.seed, s0 = (this.side + 0.25 * Math.sin(this.t * 0.9) + 0.12 * Math.sin(this.t * 1.7 + 1)) * w;
    const wide = (h(seed, 3301) - 0.4) * 0.04 * w, step = (h(seed, 2203) - 0.5) * 0.06 * w, splay = h(seed, 1871) * 0.12 * w;
    for (let s = 0; s < 2; s++) {
      const sg = s ? 1 : -1;
      sole[s].copy(R.world[foot(s)]).premultiply(turn.setFromAxisAngle(UP, -sg * splay));
      ankle[s].copy(R.at[foot(s)]); ankle[s].x += sg * wide; ankle[s].z += sg * step;
    }

    const x = R.root.x + 0.025 * s0;
    R.root.x += (Math.max(-0.075, Math.min(0.075, x)) - R.root.x) * w;
    R.root.z += 0.008 * Math.sin(this.t * 0.6) * w;
    addBend(R, HIPS, 0, 0.04 * s0, -0.045 * s0);
    addBend(R, SPINE, 0, -0.02 * s0, 0.035 * s0);
    addBend(R, CHEST, 0, -0.02 * s0, 0.02 * s0);
    R.fk();
    const leg = (R.len(thigh(0), thigh(0) + 1) + R.len(thigh(0) + 1, foot(0))) * 0.998;
    let need = -1;
    for (let s = 0; s < 2; s++) {
      const o = R.at[thigh(s)], f = ankle[s], flat = (o.x - f.x) ** 2 + (o.z - f.z) ** 2;
      need = Math.max(need, o.y - f.y - Math.sqrt(Math.max(leg * leg - flat, 0.01)));
    }
    R.root.y -= Math.max(-0.03, Math.min(0.03, need)) * w;
    R.fk();
    for (let s = 0; s < 2; s++) { R.reach(thigh(s), ankle[s], 0.02); R.turnTo(foot(s), sole[s]); }
  }
}
