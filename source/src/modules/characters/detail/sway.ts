import { Quaternion, Vector3 } from 'three/webgpu';
import type { Chain } from './bind.ts';
import { LINKS, SWAY_MOST } from './joints.ts';

export interface Stance { x: number; y: number; z: number; yaw: number; size: number; flip: number }

const UP = new Vector3(0, 1, 0), pos = new Vector3(), vel = new Vector3(), acc = new Vector3(), local = new Vector3(), lateral = new Vector3(), axO = new Vector3(), axL = new Vector3(), rest = new Vector3();
const inv = new Quaternion(), turn = new Quaternion(), qb = new Quaternion();
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);
const soft = (x: number, lo: number, hi: number) => { const m = Math.max(1e-3, x < 0 ? lo : hi); return m * Math.tanh(x / m); };
export const JUMP = 2.5;

export class Swing {
  readonly turn = Array.from({ length: LINKS }, () => new Quaternion());
  private o = new Float64Array(LINKS); private ov = new Float64Array(LINKS);
  private l = new Float64Array(LINKS); private lv = new Float64Array(LINKS);
  private last = new Vector3(); private v = new Vector3(); private a = new Vector3();
  private seen = 0;

  reset() { this.seen = 0; this.o.fill(0); this.ov.fill(0); this.l.fill(0); this.lv.fill(0); this.v.set(0, 0, 0); this.a.set(0, 0, 0); for (const q of this.turn) q.identity(); }
  get bend() { let o = 0, l = 0; for (let i = 0; i < LINKS; i++) { o += this.o[i]; l += this.l[i]; } return Math.hypot(o, l); }

  step(c: Chain, q: Quaternion, t: Vector3, s: Stance, dt: number) {
    const n = c.at.length - 1;
    if (!dt && !this.seen) return;
    turn.setFromAxisAngle(UP, s.yaw).multiply(q);
    pos.copy(c.at[0]).applyQuaternion(q).add(t).multiplyScalar(s.size);
    pos.x *= s.flip;
    pos.applyAxisAngle(UP, s.yaw); pos.x += s.x; pos.y += s.y; pos.z += s.z;
    if (!this.seen || (dt > 0 && (pos.distanceTo(this.last) > JUMP || dt > 0.5))) { this.reset(); this.last.copy(pos); this.seen = 1; return; }
    rest.subVectors(c.at[n], c.at[0]);
    const len = Math.max(0.1, rest.length());
    rest.normalize();
    axO.crossVectors(rest, c.away);
    if (axO.lengthSq() < 1e-4) axO.set(-1, 0, 0);
    axO.normalize(); axL.crossVectors(axO, rest).normalize(); lateral.crossVectors(axL, rest);

    if (dt > 0) {
      vel.subVectors(pos, this.last).divideScalar(dt);
      this.last.copy(pos);
      if (s.flip < 0) { const cs = Math.cos(s.yaw), sn = Math.sin(s.yaw), x = -(vel.x * cs - vel.z * sn), z = vel.x * sn + vel.z * cs; vel.x = x * cs + z * sn; vel.z = z * cs - x * sn; }
      if (this.seen === 1) { this.v.copy(vel); this.seen = 2; }
      local.copy(this.v);
      this.v.lerp(vel, 1 - Math.exp(-18 * dt));
      acc.subVectors(this.v, local).divideScalar(dt).clampLength(0, 30);
      this.a.lerp(acc, 1 - Math.exp(-14 * dt));
      inv.copy(turn).invert();
      local.copy(this.a).applyQuaternion(inv); vel.copy(this.v).applyQuaternion(inv);
      const om = 10 * c.stiff * clamp(0.25 / len, 0.8, 1.25) ** 0.5, K = om * om, C = 2 * 0.3 * om;
      const total = 1 + 0.7 * (n - 1), fO = -local.dot(c.away), fL = -local.dot(lateral), drag = c.drag ?? 1, dO = -vel.dot(c.away) * drag, dL = -vel.dot(lateral) * drag;
      const steps = Math.ceil(dt / 0.012), h = dt / steps;
      for (let i = 0; i < n; i++) {
        const share = (i ? 0.7 : 1) / total, hi = c.most * share, lo = c.inward * share, side = hi * 0.9;
        const lagO = i ? -this.ov[i - 1] * 0.035 : 0, lagL = i ? -this.lv[i - 1] * 0.035 : 0;
        const goalO = soft((fO * 0.09 + dO * 0.05) * share * 1.6 + lagO, lo, hi), goalL = soft((fL * 0.09 + dL * 0.03) * share * 1.6 + lagL, side, side);
        for (let k = 0; k < steps; k++) {
          this.ov[i] += (K * (goalO - this.o[i]) - C * this.ov[i]) * h; this.o[i] += this.ov[i] * h;
          this.lv[i] += (K * (goalL - this.l[i]) - C * this.lv[i]) * h; this.l[i] += this.lv[i] * h;
        }
        if (this.o[i] < -lo) { this.o[i] = -lo; this.ov[i] = Math.abs(this.ov[i]) * 0.3; }
        if (this.o[i] > hi * 1.25) { this.o[i] = hi * 1.25; this.ov[i] = Math.min(0, this.ov[i]); }
        if (Math.abs(this.l[i]) > side * 1.25) { this.l[i] = clamp(this.l[i], -side * 1.25, side * 1.25); this.lv[i] = 0; }
        const all = Math.hypot(this.o[i], this.l[i]);
        if (all > SWAY_MOST) { this.o[i] *= SWAY_MOST / all; this.l[i] *= SWAY_MOST / all; }
      }
    }
    for (let i = 0; i < n; i++) this.turn[i].setFromAxisAngle(axO, this.o[i]).multiply(qb.setFromAxisAngle(axL, this.l[i]));
  }
}
