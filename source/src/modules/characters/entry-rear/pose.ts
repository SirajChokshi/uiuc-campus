import { Quaternion, Vector3 } from 'three/webgpu';
import type { Anim } from '../api.ts';
import type { Animator } from '../motion.ts';
import { addBend, arm, body, clamp, damp, ease, feet, hang, mix, once, TAU } from '../motionfx/pose.ts';
import type { PoseFrame } from '../motionfx/registry.ts';
import { CHEST, HEAD, HIPS, NECK, SPINE, foot, shin, sx, thigh, toe, type Rig } from '../rig.ts';
import { bodyAt, footAt, under, type Climb, type Footing, type Hold } from './steps.ts';

export const STEP = 'rear_step' as Anim;
export type Hurt = 'leg' | 'side' | 'tired';

export interface Carriage {
  hurt: Hurt;
  side: number;
  amount: number;
  climb: Climb | null;
  u: number;
  grip: { x: number; y: number; z: number; hand: number } | null;
  room?: number;
}

interface Entry { c: Carriage; ch: object; w: number; go: number; k: number }
const worn = new Map<Animator, Entry>();
const animOf = (ch: object) => (ch as { m?: { anim?: Animator } }).m?.anim ?? null;
const gone = (ch: object) => (ch as { object?: { parent: unknown } }).object?.parent === null;

export function carry(ch: object, c: Carriage) {
  const a = animOf(ch);
  if (!a) return;
  const e = worn.get(a);
  if (e) { e.c = c; return; }
  for (const [o, q] of worn) if (q.c === c || gone(q.ch)) worn.delete(o);
  worn.set(a, { c, ch, w: 0, go: 0, k: 0 });
}
export function uncarry(c: Carriage) { for (const [o, q] of worn) if (q.c === c) worn.delete(o); }

export function beginClimb(ch: object, c: Carriage) {
  const a = animOf(ch), climb = c.climb;
  if (!a || !climb || !a.clip(STEP)) return false;
  carry(ch, c);
  if (!a.oneShot(STEP, { seconds: climb.seconds, upper: false })) return false;
  a.track(() => (c.climb === climb ? c.u : null));
  return true;
}
export function bearing(ch: object, c: Carriage) {
  const a = animOf(ch), C = a?.cur.feet;
  return a && C && c.hurt === 'leg' && a.moving ? load(a.phase, C.start[c.side], C.len[c.side]) : 0.5;
}
export function endClimb(ch: object, c: Carriage) {
  c.climb = null; c.grip = null;
  const a = animOf(ch);
  if (a?.cur.clip.name === STEP) a.oneShot(null);
}

export const stepClip = once(STEP, 1.2, (r, t) => {
  const k = Math.sin(Math.PI * t);
  body(r, 0, 0.06 * k, 0, 0.25 * k);
  for (const s of [0, 1]) hang(r, s, 0.3 * k, 0.18, 0.5);
  r.fk(); feet(r);
}, { planted: false, fade: 0.18, frames: 12 });

const V = () => new Vector3();
const ankle = [V(), V()], sole = [new Quaternion(), new Quaternion()];
const at = V(), elbow = V(), palm = V(), point = V(), goal = V();
const F: Footing = { f: 0, y: 0, air: 0 }, B: Hold = { f: 0, y: 0 };

function load(phase: number, start: number, len: number) {
  const d = (((phase - start - len / 2) % 1) + 1.5) % 1 - 0.5;
  return 0.5 + 0.5 * Math.cos(TAU * clamp(d / 0.36, -1, 1) * 0.5);
}
const inChest = (r: Rig, out: Vector3, x: number, y: number, z: number) => out.set(x, y, z).applyQuaternion(r.world[CHEST]);
function lean(r: Rig, fwd: number, turn: number, tilt: number, down: number) {
  addBend(r, SPINE, fwd * 0.5, turn * 0.5, tilt * 0.5);
  addBend(r, CHEST, fwd * 0.5, turn * 0.5, tilt * 0.5);
  addBend(r, NECK, down * 0.4, -turn * 0.3, -tilt * 0.3);
  addBend(r, HEAD, down * 0.6, -turn * 0.3, -tilt * 0.3);
}

function hobble(r: Rig, f: PoseFrame, e: Entry) {
  const a = f.animator, c = e.c, dt = clamp(f.dt, 0, 0.1), moving = a.moving && !!a.gaits;
  const plain = (moving || a.shown === 'idle') && !a.clock && !a.held;
  e.w += ((plain ? c.amount : 0) - e.w) * damp(plain ? 5 : 10, dt);
  e.go += ((moving ? 1 : 0) - e.go) * damp(8, dt);
  const w = e.w;
  if (w < 0.01) return;
  const s = c.side, X = sx(s), C = a.cur.feet, still = 1 - e.go;
  const step = C && moving ? load(a.phase, C.start[s], C.len[s]) * e.go * w : 0;
  const leg = c.hurt === 'leg' ? w : 0, side = c.hurt === 'side' ? w : 0, tired = c.hurt === 'tired' ? w : 0;
  const dip = step * (c.hurt === 'leg' ? 1 : 0.3);
  for (let i = 0; i < 2; i++) { ankle[i].copy(r.at[foot(i)]); sole[i].copy(r.world[foot(i)]); }
  r.root.y -= 0.1 * dip + 0.03 * leg * still + 0.025 * (side + tired);
  r.root.x += X * 0.045 * dip - X * 0.06 * leg * still;
  r.fk();
  for (let i = 0; i < 2; i++) { r.reach(thigh(i), ankle[i], 0.03); r.turnTo(foot(i), sole[i]); }
  const fwd = 0.14 * leg + 0.16 * dip + 0.26 * side + 0.3 * tired;
  lean(r, fwd, -X * 0.16 * side, X * (0.28 * dip + 0.16 * side + 0.08 * leg * still), 0.12 * w + 0.12 * tired - fwd * 0.4);
  r.fk(SPINE);
  if (a.layer) return;
  if (side > 0.05) {
    r.carry(CHEST, X * 0.17, 1.13, -0.15, at);
    arm(r, s, side, at, elbow.set(X, -0.4, 0.5), inChest(r, palm, -X * 0.5, 0, 1), inChest(r, point, -X, -0.1, -0.2), 0.2);
  } else if (leg > 0.05) {
    at.lerpVectors(r.at[thigh(s)], r.at[shin(s)], 0.5);
    at.x += X * 0.03; at.z -= 0.12;
    arm(r, s, leg * 0.85, at, elbow.set(X, 0, 0.7), palm.set(-X * 0.5, -0.2, 0.8), point.set(-X * 0.2, -1, -0.2), 0.2);
  }
}

function climb(r: Rig, f: PoseFrame, c: Carriage, k: Climb, w: number) {
  const S = f.scale > 0 ? f.scale : 1, u = c.u, rest = r.rest[foot(0)].y;
  bodyAt(k, u, B);
  const roof = under(k, B.f), mid = Math.sin(Math.PI * clamp(u));
  const tall = r.rest[HEAD].y + 0.2, short = Math.max(0, tall - k.room / S + 0.06) * roof;
  const crouch = Math.min(0.16, short * 0.4) + 0.03 * mid, stoop = Math.min(0.6, short * 1.4) + (k.inward ? 0.2 : 0.05) * mid;
  for (let i = 0; i < 2; i++) {
    footAt(k, i, u, F);
    ankle[i].set(sx(i) * 0.11, (F.y - B.y) / S + rest, -(F.f - B.f) / S);
    sole[i].copy(r.world[foot(i)]);
  }
  r.root.y -= crouch * w;
  const L = (r.len(thigh(0), shin(0)) + r.len(shin(0), foot(0))) * 0.97;
  r.fk();
  let drop = 0;
  for (let i = 0; i < 2; i++) {
    const h = r.at[thigh(i)], dz = h.z - ankle[i].z, most = Math.sqrt(Math.max(0.05, L * L - dz * dz));
    drop = Math.max(drop, h.y - ankle[i].y - most);
  }
  r.root.y -= Math.min(0.14, drop) * w;
  addBend(r, HIPS, stoop * 0.35 * w);
  lean(r, stoop * 0.65 * w, 0, 0, ((k.inward ? 0.1 : 0.3) * mid - stoop * 0.5) * w);
  r.fk();
  for (let i = 0; i < 2; i++) {
    goal.lerpVectors(r.at[foot(i)], ankle[i], w);
    r.reach(thigh(i), goal, 0.12);
    r.turnTo(foot(i), sole[i]);
    r.fk1(toe(i));
  }
  const g = c.grip;
  if (g) {
    const dx = g.x - f.x, dz = g.z - f.z, cs = Math.cos(f.yaw), sn = Math.sin(f.yaw);
    at.set((dx * cs - dz * sn) / S, (g.y - f.y) / S, (dx * sn + dz * cs) / S);
    const hold = (k.inward ? ease(0.05, 0.3, u) * (1 - ease(0.6, 0.85, u)) : 1 - ease(0.2, 0.45, u)) * w;
    arm(r, g.hand, hold, at, elbow.set(sx(g.hand), -1, 0.3), palm.set(sx(g.hand), 0, 0), point.set(0, 0.3, -1), 0.8);
    const o = 1 - g.hand;
    at.lerpVectors(r.at[thigh(o)], r.at[shin(o)], 0.8); at.y += 0.08; at.z -= 0.05;
    arm(r, o, mix(0, 0.7, mid) * w * (k.inward ? 1 : 0), at, elbow.set(sx(o), 0, 0.6), undefined, undefined, 0.2);
  }
}

export function rearPose(r: Rig, f: PoseFrame) {
  if (!worn.size) return;
  const e = worn.get(f.animator);
  if (!e) return;
  const c = e.c, dt = clamp(f.dt, 0, 0.1);
  if (c.climb) {
    if (f.animator.cur.clip.name === STEP) e.k = c.climb.inward ? Math.min(1, e.k + Math.max(dt, 1 / 60) / 0.15) : 1;
    e.w = Math.max(0, e.w - dt * 6);
    const w = e.k * (c.climb.inward ? 1 : 1 - ease(0.85, 1, c.u));
    if (w > 0.01) climb(r, f, c, c.climb, w);
    return;
  }
  e.k = 0;
  if (c.room) { stoop(r, f, c.room); return; }
  hobble(r, f, e);
}

function stoop(r: Rig, f: PoseFrame, room: number) {
  const S = f.scale > 0 ? f.scale : 1, short = Math.max(0, r.rest[HEAD].y + 0.2 - room / S + 0.06);
  if (short <= 0) return;
  for (let i = 0; i < 2; i++) { ankle[i].copy(r.at[foot(i)]); sole[i].copy(r.world[foot(i)]); }
  const bendBy = Math.min(0.6, short * 1.4);
  r.root.y -= Math.min(0.16, short * 0.4);
  addBend(r, HIPS, bendBy * 0.35);
  lean(r, bendBy * 0.65, 0, 0, -bendBy * 0.5);
  r.fk();
  for (let i = 0; i < 2; i++) { r.reach(thigh(i), ankle[i], 0.12); r.turnTo(foot(i), sole[i]); }
}
