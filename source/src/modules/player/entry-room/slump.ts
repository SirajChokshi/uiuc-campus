import { Vector3 } from 'three/webgpu';
import { HIPS, type Rig, sx, upper } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import { bump, carry, ease, footAt, hold, jaw, out3, plant, reachArm, shrug, steady, torso } from '../entry-recoil/body.ts';
import type { Met } from './street.ts';

export interface Slump {
  kind: Met;
  dx: number; dz: number;
  top: number; gap: number;
  t: number; at: number; len: number;
  yaw: number; side: number; fade: number; scale: number;
  k: number;
}

const shown = new WeakMap<object, Slump>();
export const slumpOf = (who: object) => shown.get(who);
export const show = (who: object, s: Slump) => { shown.set(who, s); };
export const hide = (who: object) => { shown.delete(who); };

const T = torso(), at = new Vector3(), elbow = new Vector3(), palm = new Vector3();
const zero = () => { T.x = T.y = T.z = T.hip = T.chest = T.lean = T.tilt = 0; };

function hand(r: Rig, i: number, k: number, x: number, z: number, side: number, up: number, into: number, down = false) {
  const o = r.at[upper(i)], h = r.at[HIPS];
  let ax = z, az = -x;
  if ((o.x - h.x) * ax + (o.z - h.z) * az < 0) { ax = -ax; az = -az; }
  at.set(h.x + ax * side + x * into, up, h.z + az * side + z * into);
  elbow.set(ax, down ? 0.2 : -0.8, az);
  if (down) palm.set(0, -1, 0); else palm.set(-x, 0, -z);
  reachArm(r, i, Math.min(1, k), at, elbow, palm);
}

function foot(r: Rig, i: number, k: number, x: number, z: number, side: number, into: number, lift: number) {
  const f = footAt(i).p, s = sx(i) * side;
  const tx = x * into + s, tz = z * into;
  plant(r, i, (tx - f.x) * k, lift * k, (tz - f.z) * k);
}

export function slump(r: Rig, f: Frame) {
  const B = shown.get(f.who);
  if (!B) return;
  const t = B.t - B.at;
  if (t <= 0 || B.fade <= 0.001) return;
  const c = Math.cos(B.yaw), s = Math.sin(B.yaw), x = B.dx * c - B.dz * s, z = B.dx * s + B.dz * c;
  const L = B.len, F = B.fade * B.k, S = B.scale || 1;
  const hit = out3(t / 0.08) * (1 - ease(0.1, 0.45, t)) * F;
  const lay = bump(0, 0.22, L * 0.62, L, t) * F;
  const back = Math.max(0, z), top = B.top / S, gap = B.gap / S;
  hold(r); zero();
  const hips = r.at[HIPS].y, h0 = r.at[HIPS].x * x + r.at[HIPS].z * z;
  const i0 = B.side > 0 ? 0 : 1;
  const onto = (over: number) => Math.min(0.7, Math.max(0, gap + over - h0));
  switch (B.kind) {
    case 'hood': {
      const go = onto(0.15) * lay, rise = Math.min(0.2, Math.max(-0.15, top + 0.06 - hips));
      T.x = x * go; T.z = z * go; T.y = rise * lay;
      T.lean = -z * (1.35 * lay + 0.15 * hit); T.tilt = x * 0.6 * lay; T.chest = B.side * 0.2 * lay; T.hip = T.chest * 0.4;
      carry(r, T);
      steady(r, 0.1, -0.3 * hit + 0.25 * lay * back, B.side * 0.35 * lay, B.side * 0.15 * lay);
      for (let i = 0; i < 2; i++) foot(r, i, lay, x, z, 0.2, gap - 0.3 - (i === i0 ? 0.15 : 0), i === i0 ? 0.3 : 0.12);
      for (let i = 0; i < 2; i++) hand(r, i, lay, x, z, 0.65, top + 0.06, 0.4, true);
      jaw(r, 0.3 * hit);
      break;
    }
    case 'door': case 'wall': {
      const sag = bump(0.08, 0.4, L * 0.65, L, t) * F, on = bump(0, 0.1, L * 0.65, L, t) * F;
      const go = Math.max(0, gap - 0.16 - h0) * on;
      T.x = x * go; T.z = z * go; T.y = -0.1 * sag - 0.03 * hit;
      T.lean = -z * (0.22 * on + 0.1 * hit); T.tilt = x * 0.22 * on; T.chest = B.side * 0.15 * sag; T.hip = T.chest * 0.3;
      carry(r, T);
      steady(r, 0.5, -0.3 * z * hit + 0.3 * sag, B.side * 0.45 * sag, B.side * 0.18 * sag);
      for (let i = 0; i < 2; i++) foot(r, i, on, x, z, 0.2, gap - 0.32, 0);
      const w = Math.min(1, on);
      for (let i = 0; i < 2; i++) {
        shrug(r, i, 0.18 * hit, 0.1 * sag);
        hand(r, i, w * 0.95, x, z, 0.48, r.at[upper(i)].y + 0.05 - 0.25 * sag, 0.1);
      }
      jaw(r, 0.3 * hit);
      break;
    }
    case 'bench': {
      const fall = bump(0, 0.25, L * 0.55, L, t) * F, wob = Math.sin(t * 10) * fall;
      const go = onto(0.28) * fall, sink = Math.min(0.45, Math.max(0.1, hips - top - 0.1));
      T.x = x * go; T.z = z * go; T.y = -sink * fall;
      T.lean = -z * 0.75 * fall + 0.08 * wob; T.tilt = x * 0.5 * fall; T.chest = B.side * (0.25 * fall + 0.12 * wob); T.hip = T.chest * 0.4;
      carry(r, T);
      steady(r, 0.5, 0.3 * fall * back, 0, B.side * 0.12 * fall);
      foot(r, 1 - i0, fall, x, z, 0.18, gap - 0.25, 0.08);
      foot(r, i0, fall, x, z, 0.18, gap - 0.4, 0.4);
      for (let i = 0; i < 2; i++) hand(r, i, fall, x, z, 0.55, r.at[HIPS].y + 0.6 + 0.15 * Math.sin(t * 12 + i * 2.5), -0.1 + 0.2 * Math.cos(t * 12 + i * 2.5));
      jaw(r, 0.35 * hit);
      break;
    }
    case 'curb': case 'bin': {
      const tip = bump(0, 0.2, L * 0.45, L, t) * F, wob = Math.sin(t * 11) * tip;
      T.x = x * 0.14 * tip; T.z = z * 0.14 * tip; T.y = -0.22 * tip;
      T.lean = -z * 0.6 * tip + 0.12 * wob; T.tilt = x * 0.5 * tip; T.chest = B.side * (0.4 * tip + 0.15 * wob); T.hip = T.chest * 0.4;
      carry(r, T);
      steady(r, 0.4, 0.25 * tip * back, 0, B.side * 0.15 * tip);
      const kick = bump(0.02, 0.2, 0.35, L * 0.8, t) * F;
      plant(r, 1 - i0);
      plant(r, i0, -x * 0.3 * kick + sx(i0) * 0.06 * kick, 0.3 * kick, -z * 0.3 * kick);
      for (let i = 0; i < 2; i++) hand(r, i, tip, x, z, 0.62, r.at[HIPS].y + 0.55 + 0.2 * Math.sin(t * 13 + i * 2.5), -0.1 + 0.2 * Math.cos(t * 13 + i * 2.5));
      jaw(r, 0.3 * tip);
      break;
    }
    default: { const never: never = B.kind; void never; }
  }
  r.fk();
}
