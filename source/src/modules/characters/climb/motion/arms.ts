import { Euler, Quaternion, Vector3 } from 'three/webgpu';
import { clamp, damp, ease, mix } from '../../motionfx/pose.ts';
import { type Rig, clav, fing, fore, hand, sx, upper } from '../../rig.ts';
import { Mass } from './spring.ts';

const tmp = new Quaternion(), q = new Quaternion(), w = new Quaternion(), e = new Euler(), DOWN = new Vector3(0, -1, 0), X = new Vector3(1, 0, 0), Y = new Vector3(0, 1, 0), Z = new Vector3(0, 0, 1);
const TAU = Math.PI * 2;

export class Arms {
  private swing = [new Mass(), new Mass()]; private bend = [new Mass(), new Mass()]; private hand = [new Mass(), new Mass()];
  private size = 0; private on = 0; private fresh = true;

  reset() { for (const m of [...this.swing, ...this.bend, ...this.hand]) m.clear(); this.size = this.on = 0; this.fresh = true; }

  apply(R: Rig, dt: number, phase: number, start: number, moving: boolean, want: number, reach: number, carry: number, side: number, chest: number) {
    this.on += (want - this.on) * (this.fresh ? 1 : damp(want > this.on ? 10 : 8, dt));
    this.size += ((moving ? reach : 0) - this.size) * (this.fresh ? 1 : damp(moving ? 12 : 5, dt));
    const k = ease(0, 1, this.on);
    for (let s = 0; s < 2; s++) {
      const u = TAU * (phase - start - (s ? 0 : 0.5) + 0.03);
      const goal = moving ? Math.cos(u) * this.size : 0;
      if (this.fresh) { this.swing[s].clear(goal); this.bend[s].clear(goal); this.hand[s].clear(goal); }
      const sw = this.swing[s].step(goal, 26, 0.85, dt);
      const lag = this.bend[s].step(sw, 16, 0.6, dt);
      const tip = this.hand[s].step(lag, 12, 0.5, dt);
      if (k < 0.01) continue;
      const U = upper(s), F = fore(s), H = hand(s), G = fing(s), C = clav(s), g = sx(s);
      R.local[C].slerp(q.setFromEuler(e.set(0, g * sw * 0.06, g * 0.06, 'YXZ')), k * 0.6);
      R.fk1(C); R.fk1(U);
      const fwd = -0.08 + sw * (sw > 0 ? 0.48 : 0.46) + carry;
      const out = 0.1 - Math.max(0, sw) * 0.01 + clamp(side * g, -0.05, 0.08);
      const sl = R.at[upper(0)], sr = R.at[upper(1)], yaw = Math.atan2(-(sr.z - sl.z), sr.x - sl.x);
      w.setFromAxisAngle(Y, yaw * 0.5 + chest);
      q.setFromEuler(e.set(fwd, 0, g * out, 'ZXY')).multiply(tmp.setFromAxisAngle(DOWN, -g * (0.05 + Math.max(0, sw) * 0.08)));
      w.multiply(q);
      q.copy(R.world[C]).invert().multiply(w);
      R.local[U].slerp(q, k);
      const elbow = 0.26 + 0.36 * ease(-0.4, 1, lag) + Math.max(0, lag - sw) * 0.3;
      q.setFromAxisAngle(X, elbow).multiply(tmp.setFromAxisAngle(DOWN, -g * 0.12));
      R.local[F].slerp(q, k);
      q.setFromEuler(e.set(clamp((tip - lag) * 0.6, -0.2, 0.2) + 0.04, 0, -g * 0.08, 'YXZ'));
      R.local[H].slerp(q, k);
      q.setFromAxisAngle(Z, -g * mix(0.38, 0.45, ease(0, 1, lag)) * 1.25);
      R.local[G].slerp(q, k);
      R.fk1(U); R.fk1(F); R.fk1(H); R.fk1(G);
    }
    this.fresh = false;
  }
}
