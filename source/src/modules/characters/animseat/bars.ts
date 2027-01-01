import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import type { RideFit } from '../api.ts';
import type { Animator } from '../motion.ts';
import { NB, NECK, Rig, SPINE, upper } from '../rig.ts';
import { frameLean } from '../move-popin/lean.ts';

const W = NB * 8, reach = [0, 0];
const pivot = new Vector3(), axis = new Vector3(), goal = new Vector3(), d = new Vector3();
const turn = new Quaternion(), inv = new Quaternion(), hand = new Quaternion(), twist = new Quaternion();
const goals = [new Vector3(), new Vector3()], hands = [new Quaternion(), new Quaternion()];
let shared: Rig | null = null;

export class Bars {
  private turn = 0;
  private fit: RideFit | null = null;

  set(fit: RideFit | null, angle: number) { this.fit = fit; this.turn = angle; }

  apply(joints: ArrayLike<number>, body: Object3D, a: Animator, table: Float32Array, row: number) {
    const f = this.fit, s = f?.steer;
    if (!f || !s || Math.abs(this.turn) < 0.005) return;
    const name = a.cur.clip.name;
    if (!name.startsWith('ride')) return;
    const [x, y, z] = s.from;
    inv.copy(body.quaternion).invert().multiply(frameLean(body));
    pivot.set(x + s.at[0], y + s.at[1], z + s.at[2]).sub(body.position).applyQuaternion(inv);
    axis.set(0, Math.cos(s.rake), Math.sin(s.rake)).applyQuaternion(inv);
    turn.setFromAxisAngle(axis, this.turn);
    const R = (shared ??= new Rig(joints)).read(table, row);
    let short = 0, far = 0;
    for (let i = 0; i < 2; i++) {
      const u = upper(i), w = R.at[u + 2], g = goals[i];
      goal.set((i ? 1 : -1) * Math.abs(f.hand[0]) + x, f.hand[1] + y, f.hand[2] + z).sub(body.position).applyQuaternion(inv);
      d.subVectors(goal, pivot).applyQuaternion(turn).add(pivot).sub(goal);
      g.subVectors(w, goal).applyQuaternion(turn).add(goal).add(d);
      hands[i].multiplyQuaternions(turn, R.world[u + 2]);
      reach[i] = Math.max((R.len(u, u + 1) + R.len(u + 1, u + 2)) * 0.97, R.at[u].distanceTo(w));
      const over = R.at[u].distanceTo(g) - reach[i];
      if (over > short) { short = over; far = i; }
    }
    if (short > 0) {
      const u = upper(far);
      hand.copy(R.world[NECK]);
      for (let n = 0; n < 3; n++) {
        d.subVectors(R.at[u], R.at[SPINE]); goal.subVectors(goals[far], R.at[u]);
        const over = goal.length() - reach[far];
        if (over <= 0.002) break;
        goal.setLength(over).add(d);
        twist.setFromUnitVectors(d.normalize(), goal.normalize());
        R.turnTo(SPINE, twist.multiply(R.world[SPINE]));
        R.fk();
      }
      R.turnTo(NECK, hand); R.fk();
    }
    for (let i = 0; i < 2; i++) {
      const u = upper(i);
      R.reach(u, goals[i], -0.02);
      R.turnTo(u + 2, hands[i]);
    }
    R.write(table, row * W);
  }
}
