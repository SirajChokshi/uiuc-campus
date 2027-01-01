import { Quaternion, Vector3 } from 'three/webgpu';
import { addBend, arm, bump, clamp, ease, mix } from '../motionfx/pose.ts';
import type { PoseFrame } from '../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, foot, fore, hand, thigh, toe, upper, type Rig } from '../rig.ts';
import { coverTheftOff } from '../../vehicles/peaceful-cover/off.ts';

interface P3 { x: number; y: number; z: number }
interface Lock { at: Vector3; out: Vector3; t: number; tug: number; gives: number; on: boolean; w: number; idle: number }

const TAKE = 0.14, DROP = 0.2;
const PALM = 0.08;

let now: Lock | null = null;

export function forceLock(at: P3, ox: number, oz: number, t: number, tug: number, gives: number) {
  if (coverTheftOff()) return;
  now ??= { at: new Vector3(), out: new Vector3(), t: 0, tug, gives, on: true, w: 0, idle: 0 };
  now.at.set(at.x, at.y, at.z); now.out.set(ox, 0, oz).normalize();
  now.t = t; now.tug = tug; now.gives = gives; now.on = true; now.idle = 0;
}
export function dropLock() { if (now) now.on = false; }

const H = new Vector3(), N = new Vector3(), A = new Vector3(), R = new Vector3(), L = new Vector3();
const elbowR = new Vector3(0.8, -0.7, 0.5), elbowL = new Vector3(-0.8, -0.7, 0.5);
const feet = [new Vector3(), new Vector3()], soles = [new Quaternion(), new Quaternion()];
const palmR = new Vector3(), palmL = new Vector3(), pointR = new Vector3(), pointL = new Vector3(), tmp = new Vector3();

const pull = (t: number, s: number) => bump(s - 0.05, s + 0.01, s + 0.03, s + 0.11, t);

function within(r: Rig, s: number, v: Vector3) {
  const sh = r.at[upper(s)], most = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s))) * 0.96;
  tmp.subVectors(v, sh);
  const d = tmp.length();
  if (d > most) v.copy(sh).addScaledVector(tmp, most / d);
  return v;
}

export function forcePose(r: Rig, f: PoseFrame) {
  if (coverTheftOff()) { now = null; return; }
  const k = now;
  if (!k || !f.animator.hero) return;
  const dt = clamp(f.dt, 0, 0.1);
  if ((k.idle += dt) > 0.25 || f.animator.cur.clip.door) k.on = false;
  k.w = clamp(k.w + (k.on ? dt / TAKE : -dt / DROP));
  if (!k.on && k.w <= 0) { now = null; return; }
  const w = k.w * k.w * (3 - 2 * k.w), S = f.scale > 0 ? f.scale : 1, c = Math.cos(f.yaw), n = Math.sin(f.yaw);
  const dx = k.at.x - f.x, dz = k.at.z - f.z;
  H.set((dx * c - dz * n) / S, (k.at.y - f.y) / S, (dx * n + dz * c) / S);
  N.set(k.out.x * c - k.out.z * n, 0, k.out.x * n + k.out.z * c);
  A.set(-N.z, 0, N.x);
  if (A.x < 0) A.negate();

  const t = k.t, work = ease(k.tug - 0.05, k.tug + 0.15, t), last = pull(t, k.gives - 0.06);
  const yank = Math.max(pull(t, 0.15), pull(t, 0.32), pull(t, 0.95) * 0.8, last);
  const jig = Math.sin(t * 34) * work * (1 - last), rock = Math.sin(t * 21 + 1) * work;

  const low = clamp((1.0 - H.y) / 0.3), far = clamp((Math.hypot(H.x, H.z) - 0.45) / 0.25);
  const lean = (0.18 + 0.32 * low + 0.15 * far + 0.08 * work - 0.1 * yank + 0.03 * rock) * w, turn = (mix(0.35, 0.1, work) - 0.1 * yank) * w;
  for (let s = 0; s < 2; s++) { feet[s].copy(r.at[foot(s)]); soles[s].copy(r.world[foot(s)]); }
  r.root.y -= (0.04 + 0.1 * low) * w; r.root.z += (0.03 * yank - 0.03) * w;
  addBend(r, HIPS, lean * 0.4); addBend(r, SPINE, lean * 0.35, turn * 0.5); addBend(r, CHEST, lean * 0.25, turn * 0.5, 0.05 * jig * w);
  const glance = bump(0.62, 0.74, 0.84, 0.98, t) * w;
  addBend(r, NECK, 0.1 * w - 0.1 * glance, 0.35 * glance); addBend(r, HEAD, 0.12 * w - 0.12 * glance, 0.5 * glance);
  r.fk();
  for (let s = 0; s < 2; s++) { r.reach(thigh(s), feet[s], 0.1); r.turnTo(foot(s), soles[s]); r.fk1(toe(s)); }

  R.copy(H).addScaledVector(A, 0.07 * work).addScaledVector(N, (PALM + 0.02 + 0.05 * yank + 0.012 * rock) / S);
  R.y += (0.03 - 0.03 * work + 0.015 * jig) / S;
  palmR.set(0, mix(-1, -0.2, work), 0).addScaledVector(A, -work).addScaledVector(N, -0.4);
  palmR.y += 0.6 * jig;
  pointR.copy(N).negate(); pointR.y = -0.35;
  arm(r, 1, w, within(r, 1, R), elbowR, palmR, pointR, 0.75);

  L.copy(H).addScaledVector(A, -0.2 / S).addScaledVector(N, 0.05 / S);
  L.y += 0.1 / S;
  palmL.copy(N).negate(); pointL.set(0, 1, 0).addScaledVector(A, 0.5);
  arm(r, 0, w * work, within(r, 0, L), elbowL, palmL, pointL, 0.05);
}
