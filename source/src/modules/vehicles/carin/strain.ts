import { Quaternion, Vector3 } from 'three/webgpu';
import { SEATS, type Baked } from '../../characters/anims.ts';
import { reflect } from '../../characters/cabinfit/fit.ts';
import type { SteeringWheel } from '../../characters/cabinfit/types.ts';
import { UP, arm, bend, bump, clamp, ease, facing, hipsAt, look, mix, place, spin, torso, toward, turned, wrap } from '../../characters/climb/jack/stage.ts';
import { CHEST, HEAD, HIPS, NECK, PARENT, Rig, SPINE, clav, foot, fore, hand, sx, thigh, upper } from '../../characters/rig.ts';
import type { VehicleKind } from '../api.ts';
import { builtInLayout } from '../cabinfit/layout.ts';
import { flank } from '../entry-cover/reach.ts';
import { SPECS } from '../specs.ts';
import { alsoHauls } from './cover.ts';
import type { JackView } from './api.ts';
import type { Posed, Touch } from './pose.ts';

const RISE = 0.16, FALL = 0.2;
const FULL = 0.6;
const BEAT = 0.6, TUG = 0.2;
const FOLLOW = 14;
const CROWN = 0.18, PALM = 0.07;
const REACH = 0.93;

const V = () => new Vector3();
const q = new Quaternion(), q2 = new Quaternion(), level = new Quaternion();
const RIGHT = new Vector3(1, 0, 0);
const a0 = V(), a1 = V(), a2 = V(), aim = V(), pole = V(), palm = V(), point = V(), dir = V(), axis = V(), radial = V(), up = V();
const feet = [V(), V()], soles = [new Quaternion(), new Quaternion()], holds = [V(), V()], off = [V(), V()];
const was = V(), knee = V(), mid = V();

interface Bout {
  j: JackView; at: number; w: number; sway: number; t: number; held: number;
  front: Vector3; seen: boolean;
  wheel: SteeringWheel;
  roof: number;
  play: number; raw: number; rising: boolean;
  seat: Vector3 | null; shift: Vector3 | null; lift: number; lean: number;
  stand: Vector3[]; soles: Quaternion[]; rest: Vector3[]; restQ: Quaternion[];
  bones: number[]; moved: Vector3; scale: number; marked: boolean;
  high: number; flank: number;
}
let bout: Bout | null = null;
let B: Rig, C: Rig, E: Rig, F: Rig;

const stock = new Map<string, SteeringWheel | undefined>();
function wheelOf(p: Posed): SteeringWheel {
  const m = p.j.v.model;
  let w = m?.cabin?.wheel;
  if (!w && m && !m.cabin && Object.hasOwn(SPECS, m.key)) {
    if (!stock.has(m.key)) stock.set(m.key, builtInLayout(m.key as VehicleKind).wheel);
    w = stock.get(m.key);
  }
  return w ?? { at: [p.seat.x, p.seat.y + 0.4, p.seat.z - 0.45], axis: [0, 0.39, 0.92], r: 0.185 };
}

function begin(p: Posed): Bout {
  const cut = p.door.cut, top = p.j.v.size.y - 0.07;
  return {
    j: p.j, at: p.j.ctx.time, w: 0, sway: 0, t: Math.max(0, p.j.held || 0), held: p.j.held || 0, front: V(), seen: false,
    wheel: wheelOf(p), roof: cut?.open ? Infinity : cut ? Math.min(cut.y1, top) : top,
    play: 0, raw: 0, rising: true, seat: null, shift: null, lift: 0, lean: 0, marked: false, bones: [CHEST, CHEST], moved: V(), scale: 1, high: ease(0.22, 0.45, p.seat.y - SEATS.drive - p.ground), flank: alsoHauls(p.j.v) ? flank(p.j.v, p.door) : 0,
    stand: [V(), V()], soles: [new Quaternion(), new Quaternion()], rest: [V(), V()], restQ: [new Quaternion(), new Quaternion()],
  };
}

const num = (x: number, a: number, b: number) => (Number.isFinite(x) ? clamp(x, a, b) : 0);

function follow(k: Bout, j: JackView) {
  const dt = clamp(j.ctx.time - k.at, 0, 0.1);
  k.at = j.ctx.time;
  const want = clamp(num(j.struggle, 0, 1) / FULL) * bump(0.25, 0.4, 0.62, 0.85, j.t);
  k.w = want > k.w ? Math.min(want, k.w + dt / RISE) : Math.max(want, k.w - dt / FALL);
  if (want > 0) {
    k.sway += (num(j.sway, -1, 1) - k.sway) * (1 - Math.exp(-FOLLOW * dt));
    const held = num(j.held, 0, 60);
    const by = held > k.held ? Math.min(held - k.held, 0.1) : dt;
    k.t += by;
    k.held = held;
    if (dt > 0) pace(k, num(j.sway, -1, 1), by, j.rate > 0);
  } else { k.t += dt; k.play += dt; }
}

function pace(k: Bout, sw: number, dt: number, freed: boolean) {
  const d = sw - k.raw;
  k.raw = sw;
  if (freed || Math.abs(d) < 1e-4) { k.play += dt; return; }
  if (Math.abs(d) > 0.2 * dt) k.rising = d > 0;
  const half = Math.acos(clamp(sw / 0.6, -1, 1)) / Math.PI / 2, at = k.rising ? 1 - half : half;
  const now = (k.play - TUG) / BEAT;
  let err = at - now; err -= Math.round(err);
  k.play += dt * clamp(1 + (err * BEAT) / 0.12, 0.4, 2.2);
}

const armLen = (r: Rig, s: number) => r.len(upper(s), fore(s)) + r.len(fore(s), hand(s));
const legLen = (r: Rig, s: number) => r.len(thigh(s), thigh(s) + 1) + r.len(thigh(s) + 1, foot(s));
const toRig = (o: Vector3, p: Posed, x: number, y: number, z: number) => o.set(x / p.s, y / p.s, z / p.s);
const put = (o: { x: number; y: number; z: number }, v: Vector3, s: number) => { o.x = v.x * s; o.y = v.y * s; o.z = v.z * s; };

function turnBy(r: Rig, i: number, ax: Vector3, ang: number) {
  if (!ang) return;
  q.setFromAxisAngle(ax, ang);
  if (PARENT[i] < 0) r.local[i].premultiply(q); else r.setWorld(i, q2.copy(r.world[i]).premultiply(q));
  r.fk1(i);
}
function tip(r: Rig, d: Vector3, ang: number) {
  a2.crossVectors(UP, d).normalize();
  turnBy(r, SPINE, a2, ang * 0.5); turnBy(r, CHEST, a2, ang * 0.5);
}
function twist(r: Rig, ang: number) { turnBy(r, SPINE, UP, ang * 0.5); turnBy(r, CHEST, UP, ang * 0.5); }

function face(r: Rig, d: Vector3, most: number, nod: number) {
  r.fk();
  const chest = facing(r, CHEST);
  const want = chest + clamp(wrap(toward(d.x, d.z) - chest), -most, most);
  q.setFromAxisAngle(UP, want).multiply(q2.setFromAxisAngle(RIGHT, -nod));
  level.copy(r.world[HEAD]).slerp(q, 0.8);
  r.setWorld(NECK, q2.copy(r.world[NECK]).slerp(level, 0.5));
  r.setWorld(HEAD, level);
  r.fk();
}

function keepFeet(r: Rig) { for (let s = 0; s < 2; s++) { feet[s].copy(r.at[foot(s)]); soles[s].copy(r.world[foot(s)]); } }
function plant(r: Rig) {
  for (let s = 0; s < 2; s++) {
    if (r.at[foot(s)].distanceToSquared(feet[s]) > 1e-10) r.reach(thigh(s), feet[s], 0);
    r.turnTo(foot(s), soles[s]);
  }
}
function inStride(r: Rig) {
  for (let n = 0; n < 3; n++) for (let s = 0; s < 2; s++) {
    a0.subVectors(feet[s], r.at[thigh(s)]);
    const d = a0.length(), most = legLen(r, s) * 0.985;
    if (d > most) { r.root.addScaledVector(a0, (d - most) / d); r.fk(); }
  }
}

const crown = (r: Rig) => { const h = r.rest[HEAD]; return r.carry(HEAD, h.x, h.y + CROWN, h.z, a1).y; };
function under(r: Rig, top: number, most: number) {
  const by = clamp(crown(r) - top, 0, most);
  if (by > 0) { r.root.y -= by; r.fk(); }
}

function sample(r: Rig, c: Baked, t: number, poses: Float32Array, mirror: boolean) {
  const dur = c.clip.dur > 0 ? c.clip.dur : 1.2, row = c.start + ((((t / dur) % 1) + 1) % 1) * c.frames;
  return mirror ? reflect(E.read(poses, row), r) : r.read(poses, row).fk();
}

function pullLine(p: Posed, o: Vector3) {
  o.set(p.j.side * (p.door.x + 0.3) - p.seat.x, 0, p.door.z1 + 0.2 - p.seat.z);
  const wide = clamp((o.length() - 0.95) / 0.25);
  o.normalize();
  return wide;
}

function rim(k: Bout, p: Posed, s: number, o: Vector3, lift = 1.25) {
  const w = k.wheel;
  axis.set(w.axis[0], w.axis[1], w.axis[2]).normalize();
  radial.set(sx(s), 0, 0).addScaledVector(axis, -sx(s) * axis.x).normalize();
  up.crossVectors(axis, radial).normalize();
  if (up.y < 0) up.negate();
  radial.multiplyScalar(Math.cos(lift)).addScaledVector(up, Math.sin(lift)).normalize();
  return toRig(o, p, w.at[0] + radial.x * w.r, w.at[1] + radial.y * w.r, w.at[2] + radial.z * w.r);
}

function cling(r: Rig, s: number, at: Vector3) {
  palm.copy(radial).negate().addScaledVector(axis, -0.25).normalize();
  point.copy(axis).negate().addScaledVector(up, 0.45).addScaledVector(radial, -0.15).normalize();
  aim.copy(at).addScaledVector(point, -PALM).addScaledVector(palm, -0.03);
  pole.set(sx(s) * 0.9, -0.8, 0.2);
  r.arm(s, aim, pole, palm, point);
  r.grip(s, 1); r.fk1(hand(s) + 1);
}

function mark(r: Rig, p: Posed, near: number, w: number, wide: number) {
  const sd = p.j.side;
  a0.copy(r.at[fore(near)]).lerp(r.at[hand(near)], 0.55);
  a1.copy(r.at[upper(near)]).lerp(r.at[fore(near)], 0.6).lerp(a0, w);
  put(p.shoulder, a1, p.s);
  a0.copy(r.at[upper(near)]).lerp(r.at[fore(near)], 0.7 + 0.3 * wide).lerp(r.at[hand(near)], 0.15 * wide); a0.y += 0.04;
  a0.x -= (sd * 0.12) / p.s; a0.y -= 0.18 / p.s; a0.z += 0.08 / p.s;
  a1.copy(r.at[CHEST]).lerp(a0, w);
  put(p.chest, a1, p.s);
}

function driver(r: Rig, p: Posed, k: Bout, w: number) {
  const sd = p.j.side, near = sd < 0 ? 0 : 1, far = 1 - near, sw = k.sway, t = k.t;
  const wide = pullLine(p, dir);
  keepFeet(r);
  const lid = crown(r) + 0.005 / p.s;
  const grip = rim(k, p, far, holds[far], 0.9);
  const raised = Math.max(0, feet[near].y - feet[far].y - 0.02);
  feet[near].y -= raised * 0.8 * w;
  feet[near].x -= sd * raised * 0.4 * w;
  const shove = 0.5 + 0.5 * Math.sin(t * 11), wring = Math.sin(t * 7.3 + 1), shake = Math.sin(t * 31) * 0.012;
  const b = B.copy(r).fk();
  const slide = (0.08 + 0.06 * wide + 0.07 * sw) / p.s;
  b.root.x += dir.x * slide; b.root.z += dir.z * slide * 0.4;
  b.root.y -= 0.02;
  spin(b, -sd * 0.1); b.fk();
  twist(b, -sd * (0.5 + 0.15 * sw + 0.15 * wring));
  tip(b, dir, 0.08 + 0.1 * wide + 0.24 * sw + shake);
  bend(b, SPINE, 0.04 - 0.06 * sw);
  b.fk();
  a0.subVectors(grip, b.at[upper(far)]);
  const d = a0.length(), most = armLen(b, far) * 0.86 + PALM;
  if (d > most) { b.root.addScaledVector(a0, (d - most) / d); b.fk(); }
  under(b, lid, 0.2);
  inStride(b);
  face(b, dir, 1.25, 0.1);
  bend(b, HEAD, 0, 0.08 * wring);
  b.fk();
  plant(b);
  knee.subVectors(feet[near], b.at[thigh(near)]).normalize();
  b.setWorld(thigh(near), q.setFromAxisAngle(knee, sd * (0.3 + 0.12 * sw)).multiply(b.world[thigh(near)]));
  b.fk1(thigh(near) + 1); b.fk1(foot(near));
  b.turnTo(foot(near), soles[near]);
  cling(b, far, grip);

  const sh = b.at[upper(near)];
  if (k.seen) toRig(aim, p, k.front.x, k.front.y, k.front.z);
  else toRig(aim, p, sd * (p.door.x + 0.3), p.ground + 1.15, p.door.z1 + 0.2);
  a0.subVectors(aim, sh);
  a0.y = clamp(a0.y, -0.15 - 0.3 * k.high, 0.12) - 0.05;
  const L = armLen(b, near), ext = L * mix(0.66, 0.88, clamp(0.35 + 0.65 * shove - 0.25 * sw + 0.5 * wide + 0.4 * k.high));
  a0.normalize();
  aim.copy(sh).addScaledVector(a0, ext);
  palm.copy(a0); palm.y -= 0.4;
  point.set(0, 0.6, 0).addScaledVector(a0, 1);
  pole.set(-dir.z * sd * 0.8, -1, dir.x * sd * 0.8);
  b.arm(near, aim, pole, palm, point);
  b.grip(near, -0.1); b.fk1(hand(near) + 1);

  r.blend(b, w).fk();
  plant(r);
  mark(r, p, near, w, wide);
}

const PAIR = ['jack_resist', 'jack_struggle'] as const;
const paired = (p: Posed) => !!p.a.clip(PAIR[0]) && !!p.a.clip(PAIR[1]);

function nearest(d: Rig, at: Vector3, near: number) {
  let best = CHEST, gap = Infinity;
  for (const i of [CHEST, upper(near), fore(near), hand(near)]) {
    const g = d.at[i].distanceTo(at);
    if (g < gap) { gap = g; best = i; }
  }
  return best;
}

function holdsOn(b: Rig, k: Bout) {
  for (let s = 0; s < 2; s++) holds[s].copy(off[s]).applyQuaternion(b.world[k.bones[s]]).add(b.at[k.bones[s]]);
  if (k.high <= 0) return;
  const near = k.j.side < 0 ? 0 : 1;
  holds[1 - near].lerp(a2.lerpVectors(b.at[fore(near)], b.at[hand(near)], 0.1), k.high);
  holds[near].lerp(a2.lerpVectors(b.at[fore(near)], b.at[hand(near)], 0.8), k.high);
}

function markPair(r: Rig, p: Posed, near: number, w: number) {
  const sd = p.j.side, inner = 1 - near;
  a1.copy(r.at[upper(near)]).lerp(r.at[fore(near)], 0.6).lerp(holds[inner], w);
  put(p.shoulder, a1, p.s);
  a0.copy(holds[near]);
  a0.x -= (sd * 0.12) / p.s; a0.y -= 0.18 / p.s; a0.z += 0.08 / p.s;
  a1.copy(r.at[CHEST]).lerp(a0, w);
  put(p.chest, a1, p.s);
}

function hold(r: Rig, s: number, at: Vector3) {
  level.copy(r.world[hand(s)]);
  r.reach(upper(s), at, 0);
  r.turnTo(hand(s), level);
}

function resist(r: Rig, p: Posed, k: Bout, w: number) {
  const sd = p.j.side, near = sd < 0 ? 0 : 1, far = 1 - near, mirror = sd > 0;
  const dc = p.a.clip(PAIR[0])!, tc = p.a.clip(PAIR[1])!;
  keepFeet(r);
  const ox = p.seat.x / p.s, oy = (p.seat.y - SEATS.drive) / p.s, oz = p.seat.z / p.s;
  const grip = rim(k, p, far, mid, 0.45);
  if (!k.seat) {
    place(sample(B, dc, 0, p.poses, mirror), ox, oy, oz);
    k.seat = V().set(0, clamp(r.at[HIPS].y - B.at[HIPS].y, -0.12, 0.12), 0);
    const lid = crown(r) + 0.01 / p.s;
    let high = -Infinity, over = 0;
    for (let i = 0; i < 4; i++) {
      place(sample(B, dc, i * 0.3 + 0.2, p.poses, mirror), ox + k.seat.x, oy + k.seat.y, oz + k.seat.z);
      high = Math.max(high, crown(B));
      over = Math.max(over, grip.distanceTo(B.at[upper(far)]) - (armLen(B, far) * 0.95 + PALM));
    }
    k.seat.y -= clamp(high - lid, 0, 0.15);
    if (over > 0) {
      was.subVectors(grip, B.at[upper(far)]).setY(0).normalize();
      k.seat.addScaledVector(was, Math.min(over, 0.08));
    }
    sample(F, dc, 0, p.poses, mirror); sample(C, tc, 0, p.poses, mirror);
    for (let s = 0; s < 2; s++) k.bones[s] = nearest(F, C.at[hand(s)], near);
    place(B.copy(F), ox + k.seat.x, oy + k.seat.y, oz + k.seat.z);
    const floor = Math.min(feet[0].y, feet[1].y);
    for (let s = 0; s < 2; s++) { k.rest[s].copy(B.at[foot(s)]); k.rest[s].y = Math.max(k.rest[s].y, floor); k.restQ[s].copy(B.world[foot(s)]); }
  }
  sample(F, dc, k.play, p.poses, mirror);
  sample(C, tc, k.play, p.poses, mirror);
  for (let s = 0; s < 2; s++) {
    const i = k.bones[s];
    off[s].subVectors(C.at[hand(s)], F.at[i]).applyQuaternion(q.copy(F.world[i]).invert());
  }
  place(B.copy(F), ox + k.seat.x, oy + k.seat.y, oz + k.seat.z);
  for (let s = 0; s < 2; s++) { feet[s].lerp(k.rest[s], w); soles[s].slerp(k.restQ[s], w); }
  plant(B);
  const tall = clamp((p.seat.y - SEATS.drive - p.ground - 0.1) / 0.35);
  if (tall > 0) {
    pullLine(p, dir);
    tip(B, dir, 0.2 * tall); B.fk();
    aim.copy(B.at[hand(near)]); aim.y -= 0.15 * tall;
    if (k.high > 0) {
      const sh = B.at[upper(near)];
      was.copy(dir).multiplyScalar(0.85).setY(-0.5 - 0.4 * clamp((p.seat.y - p.ground - 0.9) / 0.25)).normalize();
      was.multiplyScalar(armLen(B, near) * 0.88).add(sh);
      aim.lerp(was, k.high);
      pole.set(dir.x * 0.3, -1, dir.z * 0.3);
      arm(B, near, 1, aim, pole, 0.4);
    } else hold(B, near, aim);
  }
  const h = B.rest[hand(far)], f = B.rest[hand(far) + 1];
  B.carry(hand(far), mix(h.x, f.x, 0.85) - sx(far) * 0.03, mix(h.y, f.y, 0.85), mix(h.z, f.z, 0.85), was);
  aim.copy(grip).sub(was).add(B.at[hand(far)]);
  hold(B, far, aim);
  holdsOn(B, k);
  k.moved.set(0, 0, 0);
  for (let s = 0; s < 2; s++) k.moved.add(holds[s]).sub(C.at[hand(s)]);
  k.moved.multiplyScalar(0.5 * p.s);
  k.moved.x -= p.seat.x; k.moved.y -= p.seat.y - SEATS.drive; k.moved.z -= p.seat.z;
  k.scale = p.s;
  r.blend(B, w).fk();
  plant(r);
  holdsOn(r, k);
  markPair(r, p, near, w);
  k.marked = true;
}

function short(r: Rig, share: number) {
  let m = 0;
  for (let s = 0; s < 2; s++) m = Math.max(m, r.at[upper(s)].distanceTo(holds[s]) - armLen(r, s) * share);
  return m;
}

function grab(r: Rig, yaw: number) {
  for (let s = 0; s < 2; s++) {
    turned(pole, sx(s) * 0.6, -1, 0.4, yaw);
    arm(r, s, 1, holds[s], pole, 1);
  }
}

function thief(r: Rig, p: Posed, k: Bout, w: number) {
  const sd = p.j.side, inner = sd < 0 ? 1 : 0, outer = 1 - inner, sw = k.sway, t = k.t;
  if (!p.chest.x && !p.chest.y && !p.chest.z) return false;
  toRig(holds[inner], p, p.shoulder.x, p.shoulder.y, p.shoulder.z);
  toRig(holds[outer], p, p.chest.x + sd * 0.12, p.chest.y + 0.18, p.chest.z - 0.08);
  a1.addVectors(holds[0], holds[1]).multiplyScalar(0.5);
  const mx = a1.x, my = a1.y, mz = a1.z;
  keepFeet(r);
  const H = r.at[HIPS], hx = H.x, hy = H.y, hz = H.z;
  const yaw = toward(mx - hx, mz - hz);
  dir.set(hx - mx, 0, hz - mz).normalize();
  const duckIn = (b: Rig) => {
    const inside = 1 - ease(p.door.x - 0.3, p.door.x + 0.08, Math.abs(b.at[HEAD].x * p.s));
    if (inside > 0 && Number.isFinite(k.roof)) under(b, crown(b) - Math.max(0, crown(b) - k.roof / p.s) * inside, 0.3);
  };
  const tug = Math.sin(t * 11 + 2.2), shake = Math.sin(t * 27) * 0.01;
  const b = B.copy(r);
  for (const i of [HIPS, SPINE, CHEST, NECK, HEAD, clav(0), clav(1)]) b.local[i].identity();
  const low = clamp((hy + 0.4 - my) / 0.4);
  const wide = pullLine(p, a2), back = 0.06 * sw + 0.015 * tug + 0.04 - 0.08 * wide;
  hipsAt(b, hx + dir.x * back, hy - 0.02 - 0.06 * low - 0.02 * Math.max(0, sw) + 0.1 * k.high, hz + dir.z * back);
  spin(b, yaw);
  b.fk();
  inStride(b);
  const want = -0.1 - 0.2 * sw - 0.05 * tug + 0.1 * low + shake;
  const wring = sd * (0.12 * sw + 0.08 * tug);
  C.copy(b);
  const pose = (lean: number) => {
    b.copy(C);
    bend(b, HIPS, lean * 0.4);
    torso(b, lean * 0.6, wring);
    return b.fk();
  };
  let lean = want;
  const over = short(pose(lean), REACH);
  if (over > 0) {
    const step = Math.min(over, 0.06 + 0.1 * wide);
    C.root.addScaledVector(dir, -step); C.fk(); inStride(C);
    let lo = want, hi = 0.45 + 0.25 * wide - 0.2 * k.high;
    const left = short(pose(hi), REACH);
    if (left > 0) { C.root.addScaledVector(dir, -Math.min(left, 0.1)); C.fk(); inStride(C); }
    if (short(pose(hi), REACH) > 0) lean = hi;
    else {
      for (let n = 0; n < 6; n++) { const m = (lo + hi) / 2; if (short(pose(m), REACH) > 0) lo = m; else hi = m; }
      lean = hi;
    }
    pose(lean);
  }
  look(b, 0.3 - 0.5 * k.high - lean * 0.9, -wring * 0.7);
  b.fk();
  duckIn(b);
  inStride(b);
  plant(b);
  grab(B, yaw);
  r.blend(B, w).fk();
  plant(r);
  for (let s = 0; s < 2; s++) {
    a0.lerpVectors(r.at[hand(s)], holds[s], ease(0, 0.5, w));
    r.reach(upper(s), a0, 0); r.fk1(hand(s) + 1);
  }
  const c = r.rest[CHEST];
  put(k.front, r.carry(CHEST, c.x, c.y + 0.2, c.z - 0.12, a0), p.s);
  k.seen = true;
  return true;
}

function haul(r: Rig, p: Posed, k: Bout, w: number) {
  const sd = p.j.side, inner = sd < 0 ? 1 : 0, outer = 1 - inner, mirror = sd > 0;
  if (!k.marked) return false;
  const tc = p.a.clip(PAIR[1])!;
  toRig(holds[inner], p, p.shoulder.x, p.shoulder.y, p.shoulder.z);
  toRig(holds[outer], p, p.chest.x + sd * 0.12, p.chest.y + 0.18, p.chest.z - 0.08);
  keepFeet(r);
  const ox = p.seat.x / p.s, oy = p.ground / p.s, oz = p.seat.z / p.s;
  sample(F, tc, k.play, p.poses, mirror);
  place(F, ox, oy, oz);
  dir.set(F.at[HIPS].x - ox, 0, F.at[HIPS].z - oz).normalize();
  const fit = (b: Rig) => {
    b.root.x += k.shift!.x; b.root.z += k.shift!.z; b.root.y += k.lift; b.fk();
    tip(b, dir, k.lean);
    b.fk();
    if (k.high > 0) twist(b, clamp(wrap(toward(-dir.x, -dir.z) - facing(b, CHEST)), -0.6, 0.6) * k.high);
    return b.fk();
  };
  if (!k.shift) {
    mid.addVectors(F.at[hand(0)], F.at[hand(1)]).multiplyScalar(0.5);
    was.set(mid.x - ox, mid.y - oy, mid.z - oz).multiplyScalar(k.scale - p.s).add(k.moved);
    was.y += p.seat.y - SEATS.drive - p.ground;
    was.divideScalar(p.s);
    knee.copy(mid).add(was);
    was.clampLength(0, 0.4);
    k.shift = V().set(was.x, 0, was.z);
    k.lift = clamp(was.y * 0.6, -0.14, 0.1);
    k.lean = clamp((was.y - k.lift) * 2.2, -0.3, 0.55);
    k.shift.addScaledVector(dir, -k.lean * 0.25);
    if (k.high > 0) {
      k.lift = mix(k.lift, 0.08, k.high);
      k.lean = mix(k.lean, 0.6, k.high);
      const up = clamp(knee.y - (oy + 1.28), 0, 0.35), gap = Math.sqrt(Math.max(0.04, 0.4 * 0.4 - up * up));
      was.copy(knee).addScaledVector(dir, gap + 0.14).sub(F.at[HIPS]).setY(0);
      k.shift.lerp(was, k.high);
    }
    place(sample(C, tc, 0, p.poses, mirror), ox, oy, oz);
    const edge = Math.min(C.at[foot(0)].x * sd, C.at[foot(1)].x * sd) + k.shift.x * sd, clear = (p.door.x + 0.15 + k.flank) / p.s;
    if (edge < clear) k.shift.x += sd * (clear - edge);
    for (let s = 0; s < 2; s++) { k.stand[s].copy(C.at[foot(s)]).add(k.shift); k.soles[s].copy(C.world[foot(s)]); }
  }
  fit(B.copy(F));
  const inside = 1 - ease(p.door.x - 0.3, p.door.x + 0.08, Math.abs(B.at[HEAD].x * p.s));
  if (inside > 0 && Number.isFinite(k.roof)) under(B, crown(B) - Math.max(0, crown(B) - k.roof / p.s) * inside, 0.2);
  const gap = short(B, 0.95);
  if (gap > 0) { tip(B, dir, -Math.min(gap * 2.5, 0.35) * (1 - 0.6 * k.high)); B.fk(); }
  for (let n = 0; n < 2; n++) for (let s = 0; s < 2; s++) {
    a0.subVectors(holds[s], B.at[upper(s)]);
    const d = a0.length(), m = d - armLen(B, s) * 0.96;
    if (m > 0) { B.root.addScaledVector(a0, Math.min(m, 0.1) / d); B.fk(); }
  }
  for (let s = 0; s < 2; s++) {
    const far = Math.hypot(k.stand[s].x - feet[s].x, k.stand[s].z - feet[s].z);
    const u = ease(s === outer ? 0 : 0.25, s === outer ? 0.75 : 1, w);
    feet[s].lerp(k.stand[s], u); soles[s].slerp(k.soles[s], u);
    feet[s].y += Math.sin(Math.PI * u) * Math.min(0.07, far * 0.3);
  }
  inStride(B); plant(B);
  if (k.high > 0) {
    mid.addVectors(holds[0], holds[1]).multiplyScalar(0.5);
    was.set(mid.x - B.at[HEAD].x, 0, mid.z - B.at[HEAD].z).normalize();
    face(B, was, 0.9, -0.25 * k.high);
    const yaw = facing(B, CHEST);
    for (let s = 0; s < 2; s++) {
      hold(B, s, holds[s]);
      arm(B, s, k.high, holds[s], turned(pole, sx(s) * 0.25, -1, 0.2, yaw), 1);
    }
  } else for (let s = 0; s < 2; s++) hold(B, s, holds[s]);
  r.blend(B, w).fk();
  plant(r);
  for (let s = 0; s < 2; s++) hold(r, s, a0.lerpVectors(r.at[hand(s)], holds[s], ease(0, 0.5, w)));
  return true;
}

export const strain: Touch = (r, p) => {
  const j = p.j;
  if (j.plan.style !== 'haul' || !j.haul) return false;
  if (bout?.j !== j) {
    if (!(j.struggle > 0)) return false;
    bout = begin(p);
  }
  follow(bout, j);
  const w = ease(0, 1, bout.w);
  if (w <= 0) return false;
  if (!B) { const joints = r.rest.flatMap((v) => v.toArray()); B = new Rig(joints); C = new Rig(joints); E = new Rig(joints); F = new Rig(joints); }
  if (paired(p)) {
    if (p.who === 'driver') { resist(r, p, bout, w); return true; }
    return haul(r, p, bout, w);
  }
  if (p.who === 'driver') { driver(r, p, bout, w); return true; }
  return thief(r, p, bout, w);
};
