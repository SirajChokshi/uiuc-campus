
import * as THREE from 'three/webgpu';
import { REST, followPitch } from '../arms/comfort.ts';
import { linked } from '../arms/link.ts';
import { Ask, Solved, solve } from '../arms/solve.ts';
import type { Frame } from '../types.ts';
import { nearness } from './bear.ts';
import { damp } from './hand.ts';
import type { Hull } from './hull.ts';

const V = () => new THREE.Vector3(), Q = () => new THREE.Quaternion();
const UP = V().setY(1), AX = V().setX(1), BEND = new THREE.Vector3(0.4, -1, 0.25).normalize();
const inv = Q(), tilt = Q(), lq = Q(), wq = Q(), lw = V(), rel = V(), rq = Q(), ri = Q(), off = V(), at = V();
const mirror = (q: THREE.Quaternion) => q.set(q.x, -q.y, -q.z, q.w);

export class Guard {
  private ask = [new Ask(), new Ask()];
  private out = [new Solved(), new Solved()];
  off = [0, 0];
  seen = [0, 0];

  reset() { for (let s = 0; s < 2; s++) { this.out[s].reset(); this.off[s] = this.seen[s] = 0; } }

  private foresee(f: Frame, s: number, wrist: THREE.Vector3, q: THREE.Quaternion, root: number) {
    const k = this.ask[s], o = this.out[s], m = s ? 1 : -1;
    inv.setFromAxisAngle(UP, -f.yaw);
    k.grip.copy(f.arms.hold(s, 'relaxed').at);
    k.at.copy(k.grip).applyQuaternion(q).add(wrist).sub(f.eye).applyQuaternion(inv);
    k.q.multiplyQuaternions(inv, q);
    k.shoulder.subVectors(f.shoulders[s], f.eye).applyQuaternion(inv);
    if (!s) { k.at.x = -k.at.x; k.grip.x = -k.grip.x; k.shoulder.x = -k.shoulder.x; mirror(k.q); }
    k.held = 1; k.rooted = root; k.tether = linked(f.arms)?.tether ?? 0;
    tilt.setFromAxisAngle(AX, followPitch(f.pitch));
    k.rest.copy(REST).applyQuaternion(tilt); k.bend.copy(BEND).applyQuaternion(tilt);
    solve(f.arms, k, o, 1 - Math.exp(-f.dt * 40));
    lw.copy(o.wrist); lw.x *= m; wq.copy(o.hand); if (!s) mirror(wq);
    lq.setFromAxisAngle(UP, f.yaw);
    lw.applyQuaternion(lq).add(f.eye); wq.premultiply(lq);
  }

  keep(f: Frame, s: number, hull: Hull, pos: THREE.Vector3, rot: THREE.Quaternion, wrist: THREE.Vector3, q: THREE.Quaternion, away: THREE.Vector3, pose: Float32Array, root: number) {
    this.foresee(f, s, wrist, q, root);
    const give = Math.max(wq.angleTo(q), this.seen[s]);
    let need = 0;
    if (give > 0.004) {
      ri.copy(rot).invert();
      rq.multiplyQuaternions(ri, wq);
      off.copy(away).applyQuaternion(ri);
      at.subVectors(lw, pos).applyQuaternion(ri);
      if (this.seen[s] > wq.angleTo(q) + 0.01) need = Math.min(0.04, this.seen[s] * 0.12);
      for (let i = 0; i < 12; i++) {
        rel.copy(at).addScaledVector(off, need);
        if (nearness(f.arms, hull, s, rq, rel, pose) > 0.0015) break;
        need += 0.004;
      }
    }
    this.off[s] = need > this.off[s] ? need : this.off[s] + (need - this.off[s]) * damp(6, f.dt);
    if (this.off[s] > 1e-4) wrist.addScaledVector(away, this.off[s]);
  }
}
