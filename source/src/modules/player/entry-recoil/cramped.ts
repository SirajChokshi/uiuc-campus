import { Quaternion, Vector3 } from 'three/webgpu';
import type { BrawlMove } from '../../characters/melee/api.ts';
import { CHEST, HEAD, HIPS, NB, SPINE, type Rig, sx, thigh, upper } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import { bump, carry, ease, flare, hold, jaw, nudge, out3, plant, shrug, steady, torso } from './body.ts';

export interface Bump {
  kind: 'slam' | 'stumble' | 'pinned';
  dx: number; dz: number;
  top: number;
  t: number; at: number; len: number;
  yaw: number;
  side: number;
  fade: number;
  move?: BrawlMove | null;
}

 
export interface Patch { nx: number; nz: number; d: number; half?: number }
export interface Pen { x: number; z: number; planes: Patch[];   eased?: { q: Quaternion[]; root: Vector3 } }

export interface Held { bump?: Bump; pen?: Pen;   hem?: { k: number; dx: number; dz: number; yaw: number } }
const held = new WeakMap<object, Held>();
export const heldOf = (who: object) => { let h = held.get(who); if (!h) held.set(who, (h = {})); return h; };
export const peek = (who: object) => held.get(who);
export const release = (who: object) => { held.delete(who); };

const T = torso();
const local = (dx: number, dz: number, yaw: number): [number, number] => { const c = Math.cos(yaw), s = Math.sin(yaw); return [dx * c - dz * s, dx * s + dz * c]; };
const zero = () => { T.x = T.y = T.z = T.hip = T.chest = T.lean = T.tilt = 0; };

export function press(r: Rig, f: Frame) {
  const h = held.get(f.who);
  if (!h) return;
  const B = h.bump;
  if (B) {
    if (B.move === undefined) B.move = f.move;
    const t = B.t - B.at;
    if (t > 0 && B.fade > 0.001) bumpPose(r, B, t);
  }
  const H = h.hem;
  if (H && H.k > 0.01 && !f.move?.aim) {
    const [x, z] = local(H.dx, H.dz, H.yaw), k = H.k * (1 - (B ? B.fade * bump(0, 0.1, B.len - 0.3, B.len, B.t - B.at) : 0));
    if (k < 0.01) return;
    hold(r); zero();
    T.y = -0.035 * k; T.lean = 0.1 * z * k; T.tilt = -0.06 * x * k;
    carry(r, T); steady(r, 0.7, 0.08 * k);
    for (let s = 0; s < 2; s++) { plant(r, s); shrug(r, s, 0.12 * k, 0.1 * k); nudge(r, s, -sx(s) * 0.04 * k, 0.02 * k, 0.05 * k); }
    r.fk();
  }
}

function bumpPose(r: Rig, B: Bump, t: number) {
  const [x, z] = local(B.dx, B.dz, B.yaw), L = B.len, F = B.fade;
  const hit = out3(t / 0.07) * (1 - ease(0.08, 0.4, t)) * F;
  const sag = bump(0.04, 0.3, L * 0.6, L, t) * F;
  const low = B.top < 1.5;
  hold(r); zero();
  if (B.kind === 'stumble') {
    const tip = bump(0, 0.22, L * 0.4, L, t) * F, wob = Math.sin(t * 11) * tip;
    T.x = x * 0.08 * tip; T.z = z * 0.08 * tip; T.y = -(B.top < 0.6 ? 0.2 : 0.12) * tip;
    T.lean = -z * 0.3 * tip + 0.1 * wob; T.tilt = x * 0.4 * tip; T.chest = B.side * (0.35 * tip + 0.15 * wob); T.hip = T.chest * 0.4;
    carry(r, T); steady(r, 0.4, 0.15 * tip, 0, B.side * 0.15 * tip);
    const s = B.side > 0 ? 0 : 1, kick = bump(0.02, 0.2, 0.35, L * 0.8, t) * F;
    plant(r, 1 - s); plant(r, s, -x * 0.14 * kick + sx(s) * 0.06 * kick, 0.1 * kick, -z * 0.14 * kick);
    for (let i = 0; i < 2; i++) flare(r, i, (0.75 + 0.25 * Math.sin(t * 13 + i * 2)) * tip, 0.3 * tip, 0.6 * tip);
    jaw(r, 0.25 * tip);
  } else {
    const k = B.kind === 'pinned' ? 0.7 : 1, into = (0.6 * hit + 0.4 * sag) * k;
    T.x = x * 0.06 * into; T.z = z * 0.06 * into; T.y = -0.1 * sag * k - 0.02 * hit;
    const arch = low ? 0.32 : 0.14;
    T.lean = -z * arch * (hit + 0.5 * sag) * k + 0.1 * sag;
    T.tilt = x * 0.2 * into; T.chest = B.side * 0.18 * sag * k; T.hip = T.chest * 0.3;
    carry(r, T);
    steady(r, 0.5, -0.3 * z * hit + 0.25 * sag * k, B.side * 0.3 * sag * k, x * 0.25 * hit + B.side * 0.12 * sag);
    for (let s = 0; s < 2; s++) plant(r, s, -x * 0.06 * sag, 0, -z * 0.06 * sag);
    if (B.kind === 'pinned') {
      for (let s = 0; s < 2; s++) { shrug(r, s, 0.2 * (hit + 0.5 * sag), 0.15 * sag); nudge(r, s, -sx(s) * 0.06 * sag, 0.05 * sag, 0.06 * sag); }
    } else {
      for (let s = 0; s < 2; s++) {
        flare(r, s, (0.55 * hit + 0.3 * sag), -0.2 * hit, 0.5 * hit);
        nudge(r, s, sx(s) * 0.08 * sag, -(low ? 0.2 : 0.28) * sag, 0.1 * sag);
      }
    }
    jaw(r, 0.3 * hit);
  }
  r.fk();
}

const v = new Vector3(), to = new Vector3(), q = new Quaternion(), q2 = new Quaternion(), ax = new Vector3(), up = new Vector3(0, 1, 0);
const planes: Patch[] = [];

function keep(p: Vector3, pad: number) {
  const x0 = p.x, z0 = p.z;
  for (let n = 0; n < 2; n++) for (const P of planes) {
    let o = p.x * P.nx + p.z * P.nz - (P.d - pad);
    if (o <= 0) continue;
    if (P.half !== undefined) { const t = Math.abs(p.z * P.nx - p.x * P.nz) - P.half; if (t > 0) o *= 1 - ease(0, 0.25, t); }
    p.x -= P.nx * o; p.z -= P.nz * o;
  }
  return Math.hypot(p.x - x0, p.z - z0);
}

const before = Array.from({ length: NB }, () => new Quaternion()), root0 = new Vector3(), dq = new Quaternion();
export function fold(who: object, r: Rig, x: number, z: number, yaw: number, S: number, dt = 1 / 60) {
  const pen = held.get(who)?.pen;
  if (!pen) return;
  for (let i = 0; i < NB; i++) before[i].copy(r.local[i]);
  root0.copy(r.root);
  fit(pen, r, x, z, yaw, S);
  const E = (pen.eased ??= { q: before.map(() => new Quaternion()), root: new Vector3() }), k = 1 - Math.exp(-14 * dt);
  E.root.lerp(r.root.sub(root0), k);
  r.root.addVectors(root0, E.root);
  for (let i = 0; i < NB; i++) {
    dq.copy(before[i]).invert().premultiply(r.local[i]);
    E.q[i].slerp(dq, k);
    r.local[i].multiplyQuaternions(E.q[i], before[i]);
  }
  r.fk();
}

function fit(pen: Pen, r: Rig, x: number, z: number, yaw: number, S: number) {
  const k = ease(0.92, 0.6, r.at[HIPS].y / r.rest[HIPS].y);
  if (k <= 0.001) return;
  const c = Math.cos(yaw), s = Math.sin(yaw), ox = pen.x - x, oz = pen.z - z;
  planes.length = 0;
  for (const P of pen.planes) {
    const d = (P.d + ox * P.nx + oz * P.nz) / S;
    planes.push({ nx: P.nx * c - P.nz * s, nz: P.nx * s + P.nz * c, d: Math.max(0.15, d) + (1 - k) * 1.5, half: P.half === undefined ? undefined : P.half / S });
  }
  const h = r.at[HIPS];
  let mx = 0, mz = 0;
  for (const [i, w] of [[HEAD, 0.5], [HIPS, 1]] as const) {
    to.set(r.at[i].x + mx, 0, r.at[i].z + mz);
    const bx = to.x, bz = to.z;
    keep(to, 0.3); mx += (to.x - bx) * w; mz += (to.z - bz) * w;
  }
  const m = Math.hypot(mx, mz);
  if (m > 0.6) { mx *= 0.6 / m; mz *= 0.6 / m; }
  r.root.x += mx; r.root.z += mz; r.fk();

  to.copy(r.at[HEAD]);
  const over = keep(to, 0.2);
  if (over > 1e-3) {
    v.subVectors(r.at[HEAD], h);
    const len = Math.hypot(v.x, v.z);
    if (len > 0.05) {
      const a = Math.min(0.8, over * 2.2) * ease(0.15, 0.45, len);
      ax.set(v.x / len, 0, v.z / len).cross(up).normalize();
      q.setFromAxisAngle(ax, a * 0.5);
      for (const b of [SPINE, CHEST]) { r.fk1(b); r.setWorld(b, q2.multiplyQuaternions(q, r.world[b])); r.fk(b); }
    }
  }
  for (let i = 0; i < 2; i++) {
    limb(r, thigh(i), 0.16, 0.1);
    limb(r, upper(i), 0.12, 0.08);
  }
  r.fk();
}

const end = new Vector3(), mid = new Vector3(), pole = new Vector3();
function limb(r: Rig, a: number, pad: number, lift: number) {
  const b = a + 1, c = a + 2, d = a + 3, o = r.at[a];
  end.copy(r.at[c]);
  const moved = keep(end, pad);
  mid.copy(r.at[b]);
  const bent = keep(mid, 0.1);
  if (moved < 1e-4 && bent < 1e-4) return;
  q.copy(r.world[c]);
  const most = 0.6;
  if (moved > most) end.lerp(r.at[c], 1 - most / moved);
  end.y = Math.max(end.y, Math.min(0.12, moved)) + Math.min(lift, moved * 0.3);
  ax.subVectors(r.at[c], o).normalize();
  pole.subVectors(r.at[b], o); pole.addScaledVector(ax, -pole.dot(ax));
  const own = pole.length();
  pole.multiplyScalar(1 / Math.max(own, 0.08));
  mid.sub(r.at[b]).clampLength(0, 0.2);
  pole.addScaledVector(mid, 4); pole.y = Math.max(pole.y, -0.3) + Math.min(1.2, (moved + bent) * 4);
  r.at[b].addVectors(o, r.at[c]).multiplyScalar(0.5).addScaledVector(pole, 0.2);
  r.reach(a, end, 0);
  r.setWorld(c, q); r.fk1(d);
}
