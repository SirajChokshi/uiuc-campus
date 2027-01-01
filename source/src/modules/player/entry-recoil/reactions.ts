import { Vector3 } from 'three/webgpu';
import type { Take } from '../../characters/melee/clips.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, type Rig, hand, sx } from '../../characters/rig.ts';
import { bend, bump, carry, clamp, ease, flare, hold, jaw, nudge, out3, plant, reachArm, shrug, steady, torso } from './body.ts';

export type Kind = 'head' | 'body' | 'guard' | 'parry' | 'break';
export interface Hit {
  kind: Kind;
  x: number; z: number;
  lift: number;
  force: number;
  hard: boolean;
  vary: number;
  I: number; D: number;
}

export function jolt(t: number, peak: number, end: number, ring = 0.18) {
  if (t <= 0 || t >= end) return 0;
  if (t < peak) return out3(t / peak);
  const u = (t - peak) / (end - peak);
  const m = 1 - u;
  return Math.cos(u * Math.PI * (0.5 + ring * 2.5)) * m * Math.sqrt(m);
}

const WAYS = [
  { tw: 0.25, tilt: 0.05, dip: 0.02, nod: -0.1, a: 1, b: 0.6, cover: 0 },
  { tw: -0.35, tilt: -0.08, dip: 0.05, nod: 0.05, a: 0.5, b: 1, cover: 1 },
  { tw: 0.05, tilt: 0.12, dip: 0.08, nod: -0.22, a: 1.1, b: 1, cover: 0 },
  { tw: 0.45, tilt: -0.04, dip: 0.03, nod: 0.12, a: 0.8, b: 0.4, cover: 1 },
];

const T = torso(), A = new Vector3(), E = new Vector3(), P = new Vector3();

export function recoil(r: Rig, h: Hit, t: number, k = 1, legs = true) {
  const { x, z, D } = h, W = WAYS[h.vary % WAYS.length];
  const v = k < 0.5 ? 2.2 : 1;
  const f = h.force * k * (h.hard ? 1.3 : 1);
  const I = Math.max(0.05, h.I), end = D;
  const snap = jolt(t, I * 0.7, end * (h.hard ? 0.6 : 0.8), 0.12) * f;
  const mid = jolt(t - 0.015, I * 1.15, end * 0.95, 0.2) * f;
  const low = jolt(t - 0.04, I * 1.8, end, 0.1) * f;
  const sag = bump(I * 0.5, I * 2.2, D * 0.45, end, t) * f;
  const side = Math.abs(x) > 0.3 ? Math.sign(x) : h.vary % 2 ? 1 : -1;
  const struck = side > 0 ? 0 : 1;
  hold(r);
  T.x = T.y = T.z = T.hip = T.chest = T.lean = T.tilt = 0;

  if (h.kind === 'guard' || h.kind === 'parry') {
    const g = jolt(t, I, end, 0.15) * f;
    T.x = x * 0.05 * g; T.z = z * 0.04 * g; T.y = -0.03 * Math.abs(g);
    T.chest = -x * 0.35 * g - side * W.tw * 0.3 * g; T.hip = T.chest * 0.4;
    T.tilt = x * 0.16 * g; T.lean = -z * 0.08 * g;
    carry(r, T); steady(r, 0.6, 0.12 * g, -x * 0.2 * g, x * 0.1 * g);
    if (legs) for (let s = 0; s < 2; s++) plant(r, s);
    for (let s = 0; s < 2; s++) nudge(r, s, x * 0.07 * g, -0.02 * g, z * 0.04 * g);
    if (h.kind === 'parry') {
      const sw = bump(0, I, I + 0.06, Math.min(end, 0.4), t), s = x > 0.3 ? 0 : 1;
      A.set(r.at[HEAD].x - sx(s) * 0.06, r.at[HEAD].y - 0.12, r.at[HEAD].z - 0.3);
      reachArm(r, s, sw, A, E.set(sx(s) * 0.8, -0.7, 0.2), P.set(-sx(s), 0, -0.5));
    }
    r.fk(); return;
  }

  if (h.kind === 'break') {
    const o = jolt(t, I * 1.2, end, 0.05) * Math.max(0.8, h.force), held = bump(0, I * 1.3, D * 0.4, end, t);
    const bx = clamp(x, -0.8, 0.8), bz = Math.max(0.5, z);
    T.x = bx * 0.06 * held; T.z = bz * 0.06 * held; T.y = -0.05 * sag; T.lean = -0.28 * bz * held; T.tilt = bx * 0.22 * held;
    T.chest = (side * 0.15 - bx * 0.3) * held; T.hip = T.chest * 0.4;
    carry(r, T); steady(r, 0.5, -0.25 * o, -bx * 0.3 * o);
    if (legs) for (let s = 0; s < 2; s++) plant(r, s);
    for (let s = 0; s < 2; s++) {
      const high = s === struck ? 0.06 : -0.04;
      A.set(r.at[CHEST].x + sx(s) * 0.4, r.at[CHEST].y + 0.3 + high - 0.22 * sag, r.at[CHEST].z - 0.2);
      reachArm(r, s, held, A, E.set(sx(s) * 0.6, -1, 0.2), P.set(-sx(s) * 0.5, 0, -1));
    }
    jaw(r, 0.2 * o); r.fk(); return;
  }

  if (h.kind === 'body') {
    const fold = jolt(t, I * 1.1, end, 0.05) * f, held = Math.max(fold, bump(0, I * 1.5, D * 0.4, end, t) * f * 0.8);
    T.z = 0.07 * fold; T.x = x * 0.04 * fold; T.y = -(0.08 + W.dip) * held;
    T.lean = 0.5 * held; T.tilt = -side * (0.14 + Math.abs(W.tilt)) * held;
    T.chest = -side * (0.2 + Math.abs(W.tw) * 0.6) * held; T.hip = T.chest * 0.4;
    carry(r, T);
    steady(r, 0.35, 0.15 * snap - 0.1 * sag, 0, -side * 0.1 * held);
    if (legs) {
      for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, 0, 0, T.hip);
    }
    for (let s = 0; s < 2; s++) {
      shrug(r, s, 0.15 * held, 0.2 * held);
      r.carry(CHEST, sx(s) * 0.06, r.rest[CHEST].y - 0.1 + (s === struck ? 0 : 0.08), r.rest[CHEST].z - 0.24, A);
      A.sub(r.at[hand(s)]).multiplyScalar(clamp(held) * ease(0, I * 1.8, t) * (s === struck ? 0.9 : 0.65));
      nudge(r, s, A.x, A.y, A.z);
    }
    jaw(r, 0.25 * clamp(snap)); r.fk(); return;
  }

  const up = h.lift;
  const tw = (-x * 0.55 - (Math.abs(x) > 0.3 ? side * Math.abs(W.tw) * 0.5 : W.tw * v));
  T.x = x * 0.07 * Math.min(low, 1.1); T.z = z * 0.07 * Math.min(low, 1.1);
  T.y = -(0.02 + W.dip * v) * sag + Math.max(0, up) * 0.03 * Math.max(0, snap) - 0.02 * Math.max(0, mid);
  T.lean = -z * 0.42 * mid - up * 0.1 * mid + 0.08 * sag * (W.cover ? 1 : 0.3);
  T.tilt = x * 0.36 * mid + W.tilt * v * mid;
  T.chest = tw * mid; T.hip = tw * 0.45 * low;
  carry(r, T);
  const nod = (-z * 0.4 + W.nod * 0.6 * v - up * 0.35 * v) * snap + (W.cover ? 0.15 : 0.05) * sag;
  const gaze = (-x * 0.85 - (Math.abs(x) > 0.3 ? 0 : W.tw * 1.6 * v)) * snap;
  const cock = (x * 0.35 + W.tilt * 1.5 * v) * snap;
  steady(r, 0.45, nod * 0.5, gaze * 0.5, cock * 0.5);
  bend(r, NECK, nod * 0.3, gaze * 0.3, cock * 0.3); bend(r, HEAD, nod * 0.4, gaze * 0.4, cock * 0.4);
  r.fk(NECK);
  jaw(r, 0.22 * clamp(snap));

  if (legs) for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, 0, 0, T.hip * 0.7);
  const loose = Math.max(0, jolt(t - 0.02, I * 2.2, end, 0.05)) * Math.min(f, 1.1);
  for (let s = 0; s < 2; s++) {
    const a = (s === struck ? W.a : W.b) * loose;
    flare(r, s, 0.22 * a, 0.12 * z * a, 0.3 * a);
    nudge(r, s, -x * 0.06 * a, -0.1 * a, -z * 0.06 * a);
  }
  if (W.cover && k > 0.6) {
    const c = bump(D * 0.3, D * 0.55, D * 0.7, end, t) * 0.7, s = struck;
    A.set(r.at[HEAD].x + sx(s) * 0.13, r.at[HEAD].y - 0.12, r.at[HEAD].z - 0.12).sub(r.at[hand(s)]).multiplyScalar(c);
    nudge(r, s, A.x, A.y, A.z);
  }
  r.fk();
}

export function redirect(r: Rig, rest: Rig, x: number) {
  const share = clamp(Math.abs(x) * 1.1, 0, 0.9);
  const dz = r.at[HEAD].z - rest.at[HEAD].z;
  hold(r);
  for (let b = HIPS; b < 16; b++) r.local[b].slerp(rest.local[b], b < 6 ? share : share * 0.6);
  r.root.z -= (r.root.z - rest.root.z) * share;
  r.fk();
  T.x = x * dz * 0.15; T.y = 0; T.z = 0; T.lean = 0; T.tilt = x * dz * 0.7; T.chest = -x * dz * 0.6; T.hip = T.chest * 0.4;
  carry(r, T);
  for (let s = 0; s < 2; s++) plant(r, s);
  r.fk();
}

export type Gesture = 'slip_left' | 'slip_right' | 'duck';

export function gesture(r: Rig, g: Gesture, u: number, k = 1, legs = true) {
  const a = out3(u / 0.3) * (1 - ease(0.5, 1, u)) * k;
  if (a <= 0.001) return;
  hold(r);
  T.x = T.y = T.z = T.hip = T.chest = T.lean = T.tilt = 0;
  if (g === 'duck') {
    T.y = -0.2 * a; T.lean = 0.36 * a; T.z = 0.02 * a;
  } else {
    const d = g === 'slip_left' ? -1 : 1;
    T.x = d * 0.07 * a; T.y = -0.1 * a; T.tilt = d * 0.36 * a; T.lean = 0.14 * a; T.chest = -d * 0.3 * a; T.hip = T.chest * 0.5;
  }
  carry(r, T); steady(r, 0.7, g === 'duck' ? 0.1 * a : 0);
  if (legs) for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, 0, 0, T.hip);
  r.fk();
}

export function whiff(r: Rig, s: number, t: number, left: number, swing: number, size = 1) {
  const a = size * out3(t / 0.12) * (1 - ease(left * 0.35, left, t));
  if (a <= 0.001) return;
  const k = sx(s);
  hold(r);
  T.x = -k * 0.04 * a; T.y = -0.05 * a; T.z = -0.06 * a; T.lean = 0.28 * a; T.tilt = -k * 0.12 * a;
  T.chest = k * (0.35 + 0.4 * swing) * a; T.hip = T.chest * 0.6;
  carry(r, T); steady(r, 0.5, 0.1 * a);
  plant(r, 0, 0, 0, 0, 0, 0, T.hip * 0.7);
  plant(r, 1, 0, 0, 0, k * 0.3 * a, 0.25 * a, T.hip * 0.7);
  nudge(r, s, -k * 0.15 * swing * a, -0.12 * a, -0.1 * a);
  flare(r, 1 - s, 0.3 * a, -0.2 * a, 0.3 * a);
  r.fk();
}

export function spinFall(r: Rig, fall: Take, u: number, dir: number) {
  fall.pose(r, u);
  const a = dir * 1.4 * Math.sin(Math.PI * clamp(u / 0.7));
  if (Math.abs(a) < 1e-3) return;
  bend(r, HIPS, 0, a * 0.7); bend(r, CHEST, 0, a * 0.4);
  r.fk();
}

export function lean(r: Rig, x: number) {
  if (Math.abs(x) < 0.01) return;
  bend(r, SPINE, 0, -x * 0.15, x * 0.12); bend(r, CHEST, 0, -x * 0.15, x * 0.12);
  r.fk(NECK);
}
