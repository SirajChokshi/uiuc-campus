import { layMasked } from '../animcrowd/mask.ts';
import { Quaternion, Vector3 } from 'three/webgpu';
import type { V3 } from './controls.ts';
import { CHEST, HEAD, NECK, SPINE, type Rig, upper } from '../rig.ts';
import { addBend, clamp, damp, ease, wrap } from './pose.ts';

const UP = new Vector3(0, 1, 0), fwd = new Vector3(), axis = new Vector3(), q = new Quaternion(), w = new Quaternion();
const SHARE: [number, number, number][] = [[CHEST, 0.2, 0], [NECK, 0.45, 0.45], [HEAD, 1, 1]];

export class Spring {
  x = 0; v = 0;
  step(dt: number, freq: number, zeta: number, to = 0) {
    if (dt <= 0) return this.x;
    const n = Math.min(8, Math.ceil(dt / 0.012)), h = Math.min(dt / n, 0.025);
    for (let i = 0; i < n; i++) { this.v += ((to - this.x) * freq * freq - 2 * zeta * freq * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  clear() { this.x = this.v = 0; }
}

const gaze = (R: Rig) => fwd.set(0, 0, -1).applyQuaternion(R.world[HEAD]);

export class Additive {
  private yaw = 0; private pitch = 0; private wantY = 0; private wantP = 0;
  private weight = 0;
  share = 1;
  looks = 1;
  private joltF = new Spring(); private joltR = new Spring(); private joltT = new Spring();

  reset() { this.weight = 0; this.joltF.clear(); this.joltR.clear(); this.joltT.clear(); }

  knock(bx: number, bz: number, k: number, x: number, z: number, face: number) {
    const dx = x - bx, dz = z - bz, d = Math.hypot(dx, dz), cs = Math.cos(face), sn = Math.sin(face), f = k * this.share * 14;
    const lx = d > 1e-3 ? (dx * cs - dz * sn) / d : 0, lz = d > 1e-3 ? (dx * sn + dz * cs) / d : 1;
    this.joltF.v -= lz * f; this.joltR.v += lx * f * 0.8; this.joltT.v += (lx >= 0 ? 1 : -1) * f * 0.8;
  }

  apply(R: Rig, t: V3 | null, dt: number, x: number, y: number, z: number, face: number, S: number, canLook: number, chest = 1) {
    this.react(R, dt, chest);
    canLook *= this.looks;
    let on = 0;
    if (t && canLook > 0) {
      const cs = Math.cos(face), sn = Math.sin(face), dx = (t.x - x) / S, dz = (t.z - z) / S, h = R.at[HEAD];
      const lx = dx * cs - dz * sn - h.x, lz = dx * sn + dz * cs - h.z, ly = (t.y - y) / S - h.y - 0.05, flat = Math.hypot(lx, lz);
      if (flat > 0.05) {
        const yaw = Math.atan2(-lx, -lz);
        const kept = this.weight > 0.3 && Math.abs(yaw) > 2.2 ? Math.sign(this.wantY || yaw) * Math.PI : yaw;
        this.wantY = clamp(kept, -1.3, 1.3); this.wantP = clamp(Math.atan2(ly, flat), -0.6, 0.5);
        on = canLook * (1 - ease(2.2, 2.9, Math.abs(yaw)) * 0.6);
        if (this.weight < 0.01) { gaze(R); this.yaw = Math.atan2(-fwd.x, -fwd.z); this.pitch = Math.asin(clamp(fwd.y, -1, 1)); }
      }
    }
    if (on <= 0 && this.weight <= 0.005) { this.weight = 0; return; }
    this.weight += (on - this.weight) * damp(on > this.weight ? 7 : 5, dt);
    this.yaw += (this.wantY - this.yaw) * damp(9, dt);
    this.pitch += (this.wantP - this.pitch) * damp(8, dt);
    for (const [b, sy, sp] of SHARE) {
      if (b === CHEST && chest < 0.05) continue;
      gaze(R);
      const dy = clamp(wrap(this.yaw - Math.atan2(-fwd.x, -fwd.z)), -1.5, 1.5) * sy * this.weight * (b === CHEST ? chest : 1);
      turnBy(R, b, q.setFromAxisAngle(UP, dy));
      if (sp) {
        gaze(R);
        const dp = (this.pitch - Math.asin(clamp(fwd.y, -1, 1))) * sp * this.weight;
        turnBy(R, b, q.setFromAxisAngle(axis.crossVectors(fwd, UP).normalize(), dp));
      }
    }
  }

  private react(R: Rig, dt: number, body: number) {
    if (!this.joltF.v && !this.joltR.v && !this.joltT.v) return;
    let f = clamp(this.joltF.step(dt, 13, 0.45), -0.6, 0.6), r = clamp(this.joltR.step(dt, 13, 0.45), -0.5, 0.5), t = clamp(this.joltT.step(dt, 11, 0.5), -0.6, 0.6);
    if (Math.abs(f) + Math.abs(r) + Math.abs(t) + Math.abs(this.joltF.v) + Math.abs(this.joltR.v) + Math.abs(this.joltT.v) < 0.005) { this.joltF.clear(); this.joltR.clear(); this.joltT.clear(); return; }
    addBend(R, HEAD, f * 0.6, t * 0.5, r * 0.5);
    f *= body; r *= body; t *= body;
    addBend(R, SPINE, f * 0.45, t * 0.4, r * 0.45); addBend(R, CHEST, f * 0.55, t * 0.6, r * 0.55);
    const flare = Math.min(0.5, (Math.abs(f) + Math.abs(r) + Math.abs(t)) * 0.9);
    for (let s = 0; s < 2; s++) R.local[upper(s)].premultiply(q.setFromAxisAngle(axis.set(0, 0, 1), (s ? 1 : -1) * flare));
    R.fk();
  }
}

export function turnBy(R: Rig, b: number, by: Quaternion) {
  R.setWorld(b, w.multiplyQuaternions(by, R.world[b]));
  const end = b >= 6 && b < 16 ? 6 + (Math.floor((b - 6) / 5) + 1) * 5 : b >= 16 ? 16 + (Math.floor((b - 16) / 4) + 1) * 4 : b >= NECK ? 6 : 24;
  for (let i = b + 1; i < end; i++) R.fk1(i);
}

export function layerUpper(R: Rig, o: Rig, k: number) {
  if (layMasked(R, o, k)) return;
  R.local[SPINE].slerp(o.local[SPINE], k * 0.5);
  for (let i = CHEST; i < 16; i++) R.local[i].slerp(o.local[i], k);
}
