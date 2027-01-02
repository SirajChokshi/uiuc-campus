import { Quaternion, Vector3 } from 'three/webgpu';
import { turnBy } from '../motionfx/additive.ts';
import { addBend, clamp, ease, mix } from '../motionfx/pose.ts';
import { yawOf, type Take } from './take.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, fore, sx, upper } from '../rig.ts';

const UP = new Vector3(0, 1, 0), X = new Vector3(1, 0, 0), Z = new Vector3(0, 0, 1), ax = new Vector3(), q = new Quaternion(), q2 = new Quaternion();
const soft = (x: number, most: number) => most * Math.tanh(x / most);
const TALL = 0.8;

export function untwist(R: Rig, take: Take) {
  const c = take.clip.clip;
  if (!c.turn && !/^(pivot|cut)/.test(c.name)) return;
  const y = yawOf(R.local[HIPS]), rest = y - 0.07 * Math.tanh(y / 0.2);
  R.local[HIPS].premultiply(q.setFromAxisAngle(UP, -rest));
  addBend(R, SPINE, 0, clamp(rest * 0.35, -0.12, 0.12));
  R.fk();
  const roll = (R.at[HEAD].x - R.at[HIPS].x) / 0.66;
  tip(R, HIPS, -0.3 * roll, 0);
}

function spared(more: number, had: number, most: number) {
  if (more * had <= 0) return more;
  const m = Math.abs(more), room = Math.max(0.02, most - Math.abs(had));
  return Math.sign(more) * (m + (soft(m, room) - m) * ease(0, 0.1, Math.abs(had)));
}

function tip(R: Rig, bone: number, right: number, ahead: number) {
  const m = Math.hypot(right, ahead);
  if (m < 1e-4) return;
  q2.setFromAxisAngle(ax.set(-ahead / m, 0, -right / m), m);
  if (bone === HIPS) { R.local[HIPS].premultiply(q2); R.fk(); } else turnBy(R, bone, q2);
}
function yaw(R: Rig, bone: number, by: number) { if (Math.abs(by) > 1e-4) turnBy(R, bone, q2.setFromAxisAngle(UP, by)); }

class Ease {
  x = 0; v = 0;
  to(goal: number, w: number, dt: number) {
    if (dt <= 0) return this.x;
    const n = Math.min(6, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += ((goal - this.x) * w * w - 2 * w * this.v) * h; this.x += this.v * h; }
    return this.x;
  }
  clear() { this.x = this.v = 0; }
}

export class Poise {
  ax = 0; az = 0; dip = 0; flare = 0;
  cut = 0;
  leanK = 1; leadK = 1; dipK = 1; flareK = 1;
  hinge = 0;
  private lx = new Ease(); private lz = new Ease(); private low = new Ease(); private out = new Ease(); private side = new Ease();
  private chest = new Ease(); private head = new Ease();
  private all = [this.lx, this.lz, this.low, this.out, this.side, this.chest, this.head];

  reset() { for (const e of this.all) e.clear(); this.ask(); }
  ask() { this.ax = this.az = this.dip = this.flare = this.cut = 0; }
  lean(x: number, z: number, k: number) { this.ax += x * k; this.az += z * k; }

  get outward() { return this.side.x * 0.13; }

  apply(R: Rig, dt: number, face: number, left: number, trust: number, arms: number) {
    const share = 0.5 + 0.5 * arms;
    const wx = this.lx.to(this.ax * share * this.leanK, 17, dt), wz = this.lz.to(this.az * share * this.leanK, 17, dt);
    const low = this.low.to(this.dip * this.dipK, 18, dt), out = this.out.to(this.flare * arms * this.flareK, 14, dt);
    this.side.to(this.cut, 16, dt);
    const ahead = left * (0.35 + 0.65 * ease(0.05, 0.4, Math.abs(left)));
    const had = clamp(yawOf(R.world[HEAD]), -1, 1) * 0.8 * ease(0.1, 0.6, Math.abs(left));
    const goal = clamp(soft(ahead * 0.8, 0.95) - had, -0.7, 0.7) * trust;
    const c = this.chest.to(clamp(goal * 0.45, -0.36, 0.36) * share * this.leadK, 16, dt), h = this.head.to(goal * mix(1, this.leadK, 0.5), 22, dt);
    const m = Math.hypot(wx, wz);
    if (m + Math.abs(low) + Math.abs(out) + Math.abs(c) + Math.abs(h) < 0.003) return false;

    if (m > 0.002 || Math.abs(low) > 0.001) {
      const cs = Math.cos(face), sn = Math.sin(face), lim = m > 0.25 ? (0.25 + soft(m - 0.25, 0.12)) / m : 1;
      let right = (wx * cs - wz * sn) * lim, fwd = -(wx * sn + wz * cs) * lim;
      const hip = R.at[HIPS], top = R.at[HEAD];
      right = spared(right, (top.x - hip.x) / 0.66, 0.33 + 0.06 * Math.min(1, Math.abs(this.side.x)));
      fwd = spared(fwd, (hip.z - top.z - 0.16) / 0.66, 0.5);
      const G = this.hinge;
      R.root.x += right * TALL * 0.62 * (1 - 0.7 * G); R.root.z -= fwd * TALL * 0.4;
      R.root.y -= low + m * 0.08 * this.dipK;
      tip(R, HIPS, right * mix(0.7, 0.25, G), fwd * 0.5);
      tip(R, SPINE, right * mix(0.2, 0.5, G), fwd * 0.3);
      tip(R, CHEST, right * mix(0.12, 0.3, G), fwd * 0.2);
      tip(R, NECK, -right * 0.2, -fwd * 0.25);
      tip(R, HEAD, -right * 0.25, -fwd * 0.3);
    }
    if (Math.abs(c) + Math.abs(h) > 0.002) {
      yaw(R, SPINE, c * 0.45); yaw(R, CHEST, c * 0.55);
      const n = clamp(h - c, -0.9, 0.9);
      yaw(R, NECK, n * 0.4); yaw(R, HEAD, n * 0.6);
    }
    if (out > 0.01) for (let s = 0; s < 2; s++) {
      const inside = -sx(s) * this.side.x;
      const o = out * (1 - 0.45 * clamp(inside, -1, 1));
      q.setFromAxisAngle(X, 0.35 * out).multiply(q2.setFromAxisAngle(Z, sx(s) * o));
      turnBy(R, upper(s), q);
      addBend(R, fore(s), -0.4 * out);
    }
    R.fk();
    return true;
  }
}
