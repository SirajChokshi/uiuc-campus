import { Quaternion, Vector3 } from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { CHEST, type Rig, fore, hand, sx, upper } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import { carry, clamp, ease, flare, hold, mix, plant, shrug, steady, torso, yawOf } from '../entry-recoil/body.ts';
import { holdOn, type Hold } from './moves.ts';

const T = torso(), to = new Vector3(), from = new Vector3(), elbow = new Vector3(), palm = new Vector3(), point = new Vector3(), mid = new Vector3();
const aim = [new Vector3(), new Vector3()];
const kept = [0, 1, 2, 3].map(() => new Quaternion());

function toRig(o: Vector3, w: V3, at: V3, yaw: number, S: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw), dx = (w.x - at.x) / S, dz = (w.z - at.z) / S;
  return o.set(dx * c - dz * s, (w.y - at.y) / S, dx * s + dz * c);
}
function toWorld(o: V3, p: Vector3, at: V3, yaw: number, S: number) {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  o.x = at.x + (p.x * c + p.z * s) * S; o.y = at.y + p.y * S; o.z = at.z + (p.z * c - p.x * s) * S;
}

function reach(r: Rig, s: number, k: number, at: Vector3, grip: number) {
  if (k <= 0.002) return;
  const a = upper(s);
  for (let i = 0; i < 4; i++) kept[i].copy(r.local[a + i]);
  r.arm(s, at, elbow, palm, point);
  r.grip(s, grip);
  if (k < 0.998) for (let i = 0; i < 4; i++) r.local[a + i].copy(kept[i].slerp(r.local[a + i], k));
  for (let i = 0; i < 4; i++) r.fk1(a + i);
}

function body(r: Rig, x: number, y: number, z: number, lean: number, turn: number, tilt = 0) {
  T.x = x; T.y = y; T.z = z; T.lean = lean; T.chest = turn; T.hip = turn * 0.55; T.tilt = tilt;
  carry(r, T);
  steady(r, 0.75);
  for (let s = 0; s < 2; s++) plant(r, s, 0, 0, 0, T.hip * 0.5, 0, T.hip);
  r.fk();
}

const armOf = (r: Rig, s: number) => r.len(upper(s), fore(s)) + r.len(fore(s), hand(s));

function short(r: Rig) {
  let n = -1;
  for (let s = 0; s < 2; s++) n = Math.max(n, r.at[upper(s)].distanceTo(aim[s]) - armOf(r, s) * 0.9);
  return clamp(n, 0, 0.25);
}

function chest(h: Hold, o: Vector3) {
  h.theirs.point('body', spot);
  return toRig(o, spot, h.me, h.myYaw, h.mine.scale || 1);
}
const spot: V3 = { x: 0, y: 0, z: 0 };

function shove(r: Rig, h: Hold, t: number) {
  const I = h.impact, D = h.total;
  const load = ease(0, I * 0.55, t), go = ease(I * 0.5, I, t), home = ease(I + 0.12, D, t), live = 1 - home;
  const on = ease(I * 0.45, I, t) * (1 - ease(I + 0.06, I + 0.24, t));
  chest(h, mid);
  for (let s = 0; s < 2; s++) aim[s].set(mid.x + sx(s) * 0.12, mid.y + 0.04, mid.z + 0.07);
  const square = -yawOf(r, CHEST) * 0.85 * load * live;
  hold(r);
  const drive = go * live;
  body(r, 0, -0.05 * load * live, (0.04 * load * (1 - go) - 0.08 * go) * live, (0.05 * load + 0.22 * go) * live, square);
  const more = short(r) * on;
  if (more > 0.005) body(r, 0, -more * 0.2, -more * 0.6, more * 1.6, 0);
  const w = load * (1 - ease(0.2, 1, home));
  for (let s = 0; s < 2; s++) {
    const k = sx(s), sh = r.at[upper(s)];
    shrug(r, s, 0.05 * drive, 0.2 * drive);
    from.set(sh.x - k * 0.02, sh.y - 0.16, sh.z - 0.2);
    to.subVectors(aim[s], sh);
    const L = armOf(r, s) * 0.97;
    if (to.length() > L) to.setLength(L);
    to.add(sh);
    from.lerp(to, go);
    elbow.set(k * 0.6, -1, 0.4);
    palm.set(-k * 0.2, 0.1, -1);
    point.set(-k * 0.15, 1, -0.5);
    reach(r, s, w, from, -0.2);
  }
}

function grab(r: Rig, h: Hold, t: number) {
  const G = h.grab, I = h.impact, D = h.total, side = h.side;
  const u = clamp((t - G) / (I - G), 0, 1), haul = ease(0, 1, u);
  const into = ease(0, G, t), home = ease(I + 0.1, D, t), live = 1 - home;
  const on = ease(G * 0.2, G, t) * (1 - ease(I - 0.04, I + 0.12, t));
  const S = h.mine.scale || 1;
  if (h.read) for (let s = 0; s < 2; s++) toRig(aim[s], h.grips[s], h.me, h.myYaw, S);
  else { chest(h, mid); for (let s = 0; s < 2; s++) aim[s].set(mid.x + sx(s) * 0.17, mid.y + 0.12, mid.z + 0.06); }
  const square = -yawOf(r, CHEST) * 0.8 * into * live;
  const fling = ease(I - 0.06, I + 0.14, t);
  const twist = -side * (mix(-0.2, 0.2, haul) + 0.5 * fling) * into * live;
  hold(r);
  body(r, 0, -(0.05 * into + 0.04 * haul) * live, (-0.04 * into + 0.06 * fling) * live, (0.12 * into - 0.06 * haul) * live, square + twist, -side * 0.1 * haul * live);
  const more = short(r) * on;
  if (more > 0.005) body(r, 0, -more * 0.3, -more * 0.7, more * 1.2, 0);
  const w = ease(0, G * 0.8, t) * (1 - ease(0.1, 0.9, home));
  for (let s = 0; s < 2; s++) {
    const k = sx(s), sh = r.at[upper(s)];
    shrug(r, s, 0.04 * into * live, 0.15 * on);
    to.subVectors(aim[s], sh);
    const L = armOf(r, s) * 0.97;
    if (to.length() > L) to.setLength(L);
    to.setLength(Math.max(0.1, to.length() - 0.06)).add(sh);
    from.set(sh.x + side * 0.25, sh.y - 0.3, sh.z - 0.35);
    to.lerp(from, fling);
    elbow.set(k * 0.8, -0.8, 0.2);
    palm.set(-k, -0.3, -0.3);
    point.set(-k * 0.3, 0.3, -1);
    reach(r, s, w, to, 0.9 * (1 - fling));
  }
}

function hauled(r: Rig, h: Hold, t: number) {
  const span = h.impact - h.grab, u = clamp(t / span, 0, 1), k = ease(0, 0.1, t), haul = ease(0, 1, u);
  hold(r);
  body(r, -h.side * 0.06 * haul, -0.07 * haul * k, 0, 0.06 * k, -h.side * 0.25 * haul, -h.side * 0.3 * haul);
  for (let s = 0; s < 2; s++) flare(r, s, 0.45 * k, -0.35 * k, 0.3 * k);
  r.fk();
  const S = h.theirs.scale || 1, c = r.rest[CHEST];
  for (let s = 0; s < 2; s++) {
    const o = sx(1 - s);
    toWorld(h.grips[s], r.carry(CHEST, o * 0.12, c.y + 0.12, c.z - 0.14, to), h.them, h.theirYaw, S);
  }
  h.read = true;
}

export function poseClinch(r: Rig, f: Frame) {
  const on = holdOn(f.move);
  if (!on) return;
  if (!on.mine) hauled(r, on.hold, f.t);
  else if (on.hold.kind === 'shove') shove(r, on.hold, f.t);
  else grab(r, on.hold, f.t);
  r.fk();
}
