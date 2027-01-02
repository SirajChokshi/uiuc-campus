import { Quaternion, Vector3 } from 'three/webgpu';
import type { Locomotion } from '../locoroot/locomotion.ts';
import type { Stance } from '../locoroot/stance.ts';
import { clamp, ease, wrap } from '../motionfx/pose.ts';
import { type Rig, foot, shin, thigh, toe } from '../rig.ts';

export interface Stand { x: number; z: number; yaw: number }
export interface Shuffle { u: number; far: number; at(u: number): Stand }

interface Carrier { heft: number; most: number; push: number }

let left = 0, shuffle: Shuffle | null = null;

export function lead(s: Shuffle | null) { left = 0.1; shuffle = s; }
export function letGo() { left = 0; shuffle = null; }

const UP = new Vector3(0, 1, 0), q = new Quaternion(), v = new Vector3();
const headingOf = (r: Quaternion) => { v.set(1, 0, 0).applyQuaternion(r); return Math.atan2(-v.z, v.x); };

interface Foot { x: number; z: number; yaw: number; y: number; home: Vector3; off: Vector3; rel: Quaternion; relYaw: number }
interface Step { s: number; a: number; b: number; from: Stand; to: Stand }

export class LedFeet {
  private now: Shuffle | null = null;
  private F: Foot[] = [0, 1].map(() => ({ x: 0, z: 0, yaw: 0, y: 0, home: new Vector3(), off: new Vector3(), rel: new Quaternion(), relYaw: 0 }));
  private plan: Step[] = [];
  private spots = [new Vector3(), new Vector3()];
  private down = [true, true];
  private floor: number; private leg: number;
  private drop = 0;
  private rest = [new Vector3(), new Vector3()]; private nudged = [new Vector3(), new Vector3()]; private twist = [0, 0];
  private x = 0; private z = 0; private cs = 1; private sn = 0; private S = 1; private face = 0;

  constructor(R: Rig) {
    this.floor = R.rest[toe(0)].y; this.leg = R.len(thigh(0), shin(0)) + R.len(shin(0), foot(0));
    for (let s = 0; s < 2; s++) { this.F[s].home.copy(R.rest[toe(s)]); this.F[s].off.subVectors(R.rest[foot(s)], R.rest[toe(s)]); this.rest[s].copy(this.F[s].off); }
  }

  get on() { return left > 0; }


  carry(C: Carrier, dt: number, on: boolean) {
    if (left <= 0) return;
    left -= Math.max(dt, 0);
    if (!on) return;
    C.heft = 1; C.most = 14; C.push = 220;
  }

  private place(s: number, B: Stand): Stand {
    const h = this.F[s].home, c = Math.cos(B.yaw), n = Math.sin(B.yaw);
    return { x: B.x + (h.x * c + h.z * n) * this.S, z: B.z + (h.z * c - h.x * n) * this.S, yaw: B.yaw + this.F[s].relYaw };
  }

  private begin(sh: Shuffle, stance: Stance, ball: Vector3[]) {
    this.now = sh; this.plan = []; this.drop = 0;
    for (let s = 0; s < 2; s++) {
      const F = this.F[s], m = v.copy(stance.lost ? ball[s] : stance.at(s)).add(this.nudged[s]);
      F.x = this.x + (m.x * this.cs + m.z * this.sn) * this.S; F.z = this.z + (m.z * this.cs - m.x * this.sn) * this.S;
      F.yaw = this.face + F.relYaw + this.twist[s]; F.y = Math.max(0, m.y - ball[s].y);
    }
    const A = sh.at(0), B = sh.at(1), dx = B.x - A.x, dz = B.z - A.z;
    const across = (dx * Math.cos(A.yaw) - dz * Math.sin(A.yaw)) / (Math.hypot(dx, dz) || 1);
    const gap = (s: number) => { const g = this.place(s, B); return Math.hypot(g.x - this.F[s].x, g.z - this.F[s].z); };
    const air = this.F[1].y - this.F[0].y;
    const first = Math.abs(air) > 0.05 ? (air > 0 ? 1 : 0) : Math.abs(across) > 0.4 ? (across > 0 ? 1 : 0) : gap(1) > gap(0) ? 1 : 0;
    const n = sh.far < 0.5 ? 2 : sh.far < 0.85 ? 3 : 4, len = 1 / (n * 0.8 + 0.2);
    const cur: Stand[] = this.F.map((F) => ({ x: F.x, z: F.z, yaw: F.yaw }));
    for (let i = 0; i < n; i++) {
      const s = (first + i) % 2, a = i * len * 0.8, b = a + len;
      const to = this.place(s, i >= n - 2 ? B : sh.at(Math.min(1, b + len * 0.7)));
      this.plan.push({ s, a, b, from: cur[s], to });
      cur[s] = to;
    }
  }

  see(ankle: Vector3[], ball: Vector3[], sole: Quaternion[]) {
    if (left > 0 || Math.abs(ball[0].z - ball[1].z) > 0.2 || ball[0].y > this.floor + 0.03 || ball[1].y > this.floor + 0.03) return;
    for (let s = 0; s < 2; s++) { const F = this.F[s]; F.home.copy(ball[s]); F.off.subVectors(ankle[s], ball[s]); F.rel.copy(sole[s]); F.relYaw = headingOf(sole[s]); }
  }

  idle(feet: ((R: Rig, ankle: Vector3[], sole: Quaternion[], loco: Locomotion) => void) | null | undefined, R: Rig, ankle: Vector3[], sole: Quaternion[], loco: Locomotion) {
    if (left <= 0 || !shuffle) { feet?.(R, ankle, sole, loco); return; }
    for (let s = 0; s < 2; s++) { this.nudged[s].copy(this.rest[s]).applyQuaternion(sole[s]).sub(ankle[s]); this.twist[s] = headingOf(sole[s]); }
    feet?.(R, ankle, sole, loco);
    for (let s = 0; s < 2; s++) {
      this.nudged[s].sub(v.copy(this.rest[s]).applyQuaternion(sole[s]).sub(ankle[s])).setY(0);
      this.twist[s] = wrap(headingOf(sole[s]) - this.twist[s]);
    }
  }

  step(R: Rig, stance: Stance, ankle: Vector3[], ball: Vector3[], sole: Quaternion[], x: number, z: number, face: number, S: number, dt: number, on: boolean) {
    const sh = on && left > 0 ? shuffle : null;
    if (!sh) { this.now = null; return; }
    this.x = x; this.z = z; this.face = face; this.cs = Math.cos(face); this.sn = Math.sin(face); this.S = S;
    if (sh !== this.now) this.begin(sh, stance, ball);
    let need = 0;
    for (let s = 0; s < 2; s++) {
      const F = this.F[s];
      let P: Stand = F, lift = F.y, down = true;
      for (const k of this.plan) {
        if (k.s !== s || sh.u < k.a) continue;
        if (sh.u >= k.b) { P = k.to; lift = 0; continue; }
        const u = (sh.u - k.a) / (k.b - k.a), e = ease(0, 1, u), far = Math.hypot(k.to.x - k.from.x, k.to.z - k.from.z);
        lift = lift * (1 - e) + Math.sin(Math.PI * u) * clamp(0.05 + far * 0.08, 0.05, 0.1);
        P = { x: k.from.x + (k.to.x - k.from.x) * e, z: k.from.z + (k.to.z - k.from.z) * e, yaw: k.from.yaw + wrap(k.to.yaw - k.from.yaw) * e };
        down = false;
      }
      const dx = (P.x - x) / S, dz = (P.z - z) / S, turn = wrap(P.yaw - face - F.relYaw);
      this.spots[s].set(dx * this.cs - dz * this.sn, Math.max(F.home.y, this.floor * 0.75) + lift, dx * this.sn + dz * this.cs);
      this.down[s] = down;
      q.setFromAxisAngle(UP, turn);
      sole[s].copy(F.rel).premultiply(q);
      ball[s].copy(this.spots[s]);
      ankle[s].copy(F.off).applyQuaternion(q).add(ball[s]);
      const h = R.at[thigh(s)], hd = Math.hypot(ankle[s].x - h.x, ankle[s].z - h.z), L = this.leg * 0.98;
      need = Math.max(need, h.y - (ankle[s].y + Math.sqrt(Math.max(0.04, L * L - hd * hd))));
    }
    this.drop += (clamp(need, 0, 0.08) - this.drop) * (1 - Math.exp(-18 * Math.max(dt, 0)));
    if (this.drop > 1e-3) { R.root.y -= this.drop; R.fk(); }
    stance.see(this.spots, sole, this.down[0], this.down[1], x, z, face, S, dt);
  }
}
