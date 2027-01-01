import { Quaternion, Vector3 } from 'three/webgpu';
import { SEATS, type Clip } from '../anims.ts';
import { again, yawOf } from '../locoroot/take.ts';
import { SIDES, V, addBend, arm, body, bump, chestPt, clamp, damp, ease, feet, gesture, mix, onThigh, wrap } from '../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, foot, fore, hand, shin, thigh, upper } from '../rig.ts';

export type SeatWay = 'sit_down' | 'stand_up';
const UP = new Vector3(0, 1, 0), v = new Vector3(), q = new Quaternion();
const turned = (yaw: number) => q.setFromAxisAngle(UP, yaw);
const posed = (rig: Rig, c: Clip, t: number) => { const r = again(rig); c.pose(r, t); return r.fk(); };

export const REACHES: Clip[] = [
  { ...gesture('reach', 0.6, (r, t) => {
    const k = bump(0, 0.38, 0.5, 1, t), pull = ease(0.42, 0.7, t);
    body(r, 0, 0, -0.04 * k, 0.03 + 0.12 * k, 0.28 * k, 0, 0.18 * k, -0.22 * k);
    feet(r);
    r.shrug(1, 0, 0.2 * k);
    arm(r, 1, k, V(0.1, 1.05, -0.5 + 0.08 * pull), V(0.6, -1, 0.4), V(-0.5, -1, 0), V(-0.15, 0, -1), t < 0.4 ? -0.1 : 0.7);
    r.fk();
  }, 0.25), fade: 0.08 },
  { ...gesture('pick_up_table', 0.7, (r, t) => {
    const k = bump(0, 0.38, 0.5, 1, t), on = bump(0, 0.35, 0.68, 1, t), back = ease(0.48, 0.75, t);
    body(r, 0, 0.03 * k, -0.04 * k, 0.03 + 0.3 * k, 0.3 * k, 0, 0.25 * k, -0.22 * k);
    feet(r);
    r.shrug(1, 0, 0.18 * k);
    arm(r, 1, on, V(0.1, 0.88, -0.5).lerp(chestPt(r, 0.16, 1.08, -0.25), back), V(0.6, -1, 0.6), V(-0.3, -1, 0), V(-0.15, mix(-0.6, 0, back), -1), t < 0.42 ? -0.2 : 0.7);
    r.fk();
  }, 0.3), fade: 0.1 },
];

export function seating(rig: Rig, idle: Clip, sit: Clip, name: SeatWay, src?: Clip, ahead?: number): Clip {
  const down = name === 'sit_down', dur = down ? 0.9 : 0.8, frames = 27;
  const S = posed(rig, sit, 0), I = posed(rig, idle, 0), h = S.at[thigh(0)];
  const [y, z] = sit.seat ?? [h.y - 0.09, h.z];
  S.root.y += SEATS.sit - y; S.root.z -= z; S.fk();
  if (src) {
    const end = posed(rig, src, down ? 1 : 0), start = posed(rig, src, down ? 0 : 1), fix = new Vector3().subVectors(S.root, end.root);
    fix.y = clamp(fix.y, -0.03, 0.03); fix.x = 0;
    const off = clamp(-(ahead ?? I.root.z - start.root.z) - fix.z, 0.15, 0.6);
    const F = again(rig).copy(I); F.root.z -= off; F.fk();
    const miss = (P: Rig, Q: Rig) => Math.max(...[HEAD, hand(0), hand(1), foot(0), foot(1)].map((i) => v.copy(P.at[i]).add(fix).distanceTo(Q.at[i])));
    const into = mix(0.12, 0.4, clamp(miss(end, S) / 0.12)), onto = mix(0.12, 0.3, clamp(miss(start, F) / 0.12));
    return { name, dur: clamp(src.dur, dur * 0.8, dur * 1.15), loop: false, fade: 0.15, frames, planted: false, pose(r, t) {
      const k = down ? t : 1 - t;
      src.pose(r, t); r.root.add(fix);
      const a = ease(1 - into, 1, k), b = 1 - ease(0, onto, k);
      if (a > 0) r.blend(S, a);
      if (b > 0) r.blend(F, b);
      r.fk();
    } };
  }
  const off = clamp(-(S.at[foot(0)].z + S.at[foot(1)].z) / 2 - 0.08, 0.3, 0.4);
  const at = [new Vector3(), new Vector3()], o = [new Quaternion(), new Quaternion()];
  return { name, dur, loop: false, fade: 0.15, frames, planted: false, pose(r, t) {
    const k = down ? t : 1 - t;
    const m = ease(0.12, 0.85, k), fold = bump(0.05, 0.45, 0.55, 0.95, k);
    r.copy(I).blend(S, m);
    r.root.y = mix(I.root.y, S.root.y, ease(0.15, 0.75, k)) - 0.02 * bump(0.7, 0.82, 0.84, 1, k);
    r.root.z = mix(I.root.z - off, S.root.z, ease(0.25, 0.88, k));
    addBend(r, HIPS, 0.35 * fold); addBend(r, SPINE, 0.25 * fold); addBend(r, CHEST, 0.2 * fold);
    addBend(r, NECK, -0.25 * fold); addBend(r, HEAD, -0.3 * fold);
    for (const s of SIDES) { addBend(r, upper(s), -0.6 * fold); addBend(r, fore(s), -0.3 * fold); }
    r.fk();
    if (fold > 0 || (m > 0 && m < 1)) {
      for (const s of SIDES) {
        at[s].copy(I.at[foot(s)]); at[s].z -= off;
        const g = ease(0.05 + s * 0.2, 0.3 + s * 0.2, k);
        at[s].lerp(S.at[foot(s)], g); at[s].y += 0.04 * Math.sin(Math.PI * g);
        r.reach(thigh(s), at[s], 0.15);
        r.turnTo(foot(s), o[s].slerpQuaternions(I.world[foot(s)], S.world[foot(s)], g));
        if (fold > 0.01) onThigh(r, s, 0.6 * fold, r.at[shin(s)], r.at[thigh(s)]);
      }
    }
    r.fk();
  } };
}

export class Bridge {
  private x0 = 0; private z0 = 0; private yaw0 = 0; private k = 0; private t = 0;
  private on = false;
  private hx = 0; private hz = 0; private hyaw = 0; private twist = 0;
  get busy() { return this.on || this.k > 0; }
  clear() { this.on = false; this.k = this.twist = 0; }

  strip(snap: Rig, next: Rig) { snap.local[HIPS].premultiply(turned(-this.twist)); snap.root.copy(next.root); }

  update(R: Rig, u: number, down: boolean, dt: number, x: number, z: number, face: number, S: number, goal: Vector3 | null) {
    if (u >= 0 && !this.on) { this.on = true; this.x0 = this.hx; this.z0 = this.hz; this.yaw0 = this.hyaw; this.k = 1; }
    if (u < 0) {
      this.on = false; this.k -= this.k * damp(10, dt); this.t -= this.t * damp(10, dt);
      if (this.k < 0.005) { this.k = this.twist = 0; return; }
    } else { this.k = 1 - (down ? ease(0, 0.7, u) : ease(0, 0.85, u)); this.t = 1 - ease(0, 0.55, u); }
    const o = R.rest[HIPS], cs = Math.cos(face), sn = Math.sin(face), dx = (this.x0 - x) / S, dz = (this.z0 - z) / S;
    if (this.on && goal) { R.root.x = goal.x; R.root.z = goal.z; }
    R.root.x += (dx * cs - dz * sn - o.x - R.root.x) * this.k;
    R.root.z += (dx * sn + dz * cs - o.z - R.root.z) * this.k;
    const was = yawOf(R.local[HIPS]);
    R.local[HIPS].premultiply(turned(wrap(this.yaw0 - face) * this.t));
    this.twist = wrap(yawOf(R.local[HIPS]) - was);
  }

  seen(R: Rig, x: number, z: number, face: number, S: number) {
    const cs = Math.cos(face), sn = Math.sin(face), h = R.at[HIPS];
    this.hx = x + (h.x * cs + h.z * sn) * S; this.hz = z + (h.z * cs - h.x * sn) * S; this.hyaw = face + this.twist;
  }
}
