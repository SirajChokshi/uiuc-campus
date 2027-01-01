import { Quaternion, Vector3 } from 'three';
import { RAPIER, type Physics } from '../../../core/physics.ts';
import type { Chassis } from '../chassis.ts';
import { clamp } from '../impact/boxes.ts';
import { stuffOf } from '../impact/glance.ts';
import { HEAVY } from '../impact/weight.ts';
import type { Car } from '../vehicle.ts';

const DEG = Math.PI / 180;
const q = new Quaternion(), f = new Vector3(), up = new Vector3(), out = { x: 0, y: 0, z: 0 };

export const pivotAngle = (off: number, hw: number, dv: number) => 42 * DEG * clamp((off / hw - 0.18) / 0.34, 0, 1.1) * clamp((dv - 8) / 13, 0, 1.15);

export class Pivot {
  private p: Physics;
  private live: { v: Car; c: Chassis; x: number; z: number; w: number; slow: number; t: number; span: number } | null = null;
  constructor(p: Physics) { this.p = p; }
  get any() { return !!this.live; }
  drop(v: Car) { if (this.live?.v === v) this.live = null; }

  start(v: Car, k: RAPIER.Collider, dv: number) {
    const c = v.chassis;
    if (!c || v.driver !== 'player' || v.spec.two || v.trailer || v.spec.mass > HEAVY || v.owner === 'activities' || !k.isValid() || k.parent()?.isDynamic()) return false;
    const t = k.shapeType(), S = RAPIER.ShapeType;
    let r = 0;
    if (t === S.Cylinder || t === S.Capsule) { if (k.halfHeight() > 0.5) r = k.radius(); }
    else if (t === S.Cuboid) { const h = k.halfExtents()!; if (h.y > 0.8 && Math.max(h.x, h.z) < 0.4) r = Math.max(h.x, h.z); }
    if (!r || r >= 0.6) return false;
    const stuff = stuffOf(this.p.tagOf(k)?.kind, true);
    if (stuff === 'hedge' || stuff === 'hollow') return false;
    const pre = c.preVel, sp = Math.hypot(pre.x, pre.z);
    if (sp < 8 || dv < sp * 0.5) return false;
    const ux = pre.x / sp, uz = pre.z / sp;
    f.set(0, 0, -1).applyQuaternion(q.copy(v.curQ));
    if (Math.abs(f.x * ux + f.z * uz) < 0.9) return false;
    const at = k.translation(), dx = at.x - v.cur.x, dz = at.z - v.cur.z, ahead = dx * ux + dz * uz, right = -uz * dx + ux * dz;
    if (ahead < v.spec.l * 0.3) return false;
    const angle = pivotAngle(Math.abs(right), v.spec.w / 2, sp);
    if (angle < 4 * DEG) return false;
    const span = 0.45 + angle * 0.6, w = (2 * angle) / span;
    this.live = { v, c, x: at.x - ux * r, z: at.z - uz * r, w: -Math.sign(right) * w, slow: w / span, t: 0, span };
    return true;
  }

  step(v: Car, c: Chassis, dt: number) {
    const L = this.live;
    if (!L || L.v !== v) return;
    const b = c.body;
    up.set(0, 1, 0).applyQuaternion(q.copy(b.rotation()));
    L.t += dt;
    if (L.c !== c || L.t > L.span || up.y < 0.85 || v.driver !== 'player' || v.ctl.throttle < -0.2) { this.live = null; c.crashed(); return; }
    L.w -= clamp(L.w, -L.slow * dt, L.slow * dt);
    const p = b.translation(), rx = p.x - L.x, rz = p.z - L.z, post = c.preVel;
    if (rx * rx + rz * rz > v.spec.l * v.spec.l) { this.live = null; return; }
    const ease = Math.min(1, (L.span - L.t) * 6);
    post.x += (L.w * rz + rx * 0.15 - post.x) * ease; post.z += (-L.w * rx + rz * 0.15 - post.z) * ease;
    const w = b.angvel();
    out.x = w.x; out.y = w.y + (L.w - w.y) * ease; out.z = w.z;
    c.slip = Math.max(c.slip, Math.min(6, Math.abs(L.w) * 2.5));
    b.setLinvel(post, false); b.setAngvel(out, false);
    c.touch?.preSpin.set(out.x, out.y, out.z);
  }
}
