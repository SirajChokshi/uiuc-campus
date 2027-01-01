import { Quaternion, Vector3 } from 'three';
import type { RAPIER } from '../../../core/physics.ts';

const SPAN = 0.1;

export interface Railed { body: RAPIER.RigidBody | null; position: Vector3; object: { quaternion: Quaternion }; snap: boolean }

class Stretch {
  a = new Vector3(); b = new Vector3(); qa = new Quaternion(); qb = new Quaternion(); at = new Vector3();
  t0 = 0; t1 = 0;
}

const q = new Quaternion(), here = { x: 0, y: 0, z: 0 };

export class Rails {
  private of = new WeakMap<Railed, Stretch>();
  private now = 0; private behind = 0;

  frame(dt: number, carry: number, step: number) { this.now += dt; this.behind = Math.max(0, carry) * step + dt; }
  tick(dt: number) { this.behind -= dt; }

  move(v: Railed) {
    const body = v.body!, P = v.position, Q = v.object.quaternion;
    let s = this.of.get(v), jump = v.snap || !s;
    if (!s) this.of.set(v, (s = new Stretch()));
    if (!jump) {
      const c = body.translation(here), at = s.at;
      jump = Math.abs(c.x - at.x) + Math.abs(c.y - at.y) + Math.abs(c.z - at.z) > 0.02;
    }
    if (jump) {
      v.snap = false; s.t0 = s.t1 = this.now;
      s.a.copy(P); s.b.copy(P); s.at.copy(P); s.qa.copy(Q); s.qb.copy(Q);
      body.setTranslation(P, false); body.setRotation(Q, false);
      body.setNextKinematicTranslation(P); body.setNextKinematicRotation(Q);
      return;
    }
    if (this.now > s.t1) { s.a.copy(s.b); s.qa.copy(s.qb); s.t0 = Math.max(s.t1, this.now - SPAN); s.t1 = this.now; }
    s.b.copy(P); s.qb.copy(Q);
    const k = s.t1 > s.t0 ? Math.min(1, Math.max(0, (this.now - this.behind - s.t0) / (s.t1 - s.t0))) : 1;
    body.setNextKinematicTranslation(k >= 1 ? s.at.copy(P) : s.at.lerpVectors(s.a, P, k));
    body.setNextKinematicRotation(k >= 1 || s.qa.equals(Q) ? Q : q.slerpQuaternions(s.qa, Q, k));
  }
}
