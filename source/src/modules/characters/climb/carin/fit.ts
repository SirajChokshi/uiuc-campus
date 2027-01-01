import { Euler, Matrix4, Quaternion, Vector3 } from 'three/webgpu';
import { doorless, idleArmsOf } from '../../entry-cover/arms.ts';
import { turnedGround } from '../../../player/entry-turnback/smooth.ts';
import { wetGround } from '../../../player/entry-awkward/wetfit.ts';
import { worksDoor, worksLeaf } from '../../../vehicles/entry-hands/mine.ts';
import { handsOwned } from '../../../vehicles/entry-hands/grip.ts';
import type { CarCabin } from '../../../vehicles/cabinfit/cabin.ts';
import type { DoorPlan } from '../../../vehicles/dooranim/layout.ts';
import type { Car } from '../../../vehicles/vehicle.ts';
import { SEATS, type Baked } from '../../anims.ts';
import { depth, reflect, restore, type Seated } from '../../cabinfit/fit.ts';
import type { CabinHold } from '../../cabinfit/types.ts';
import type { Animator } from '../../motion.ts';
import { bump, clamp, ease, mix } from '../../motionfx/pose.ts';
import { CHEST, HEAD, HIPS, NB, NECK, Rig, SPINE, foot, fore, hand, mixRow, shin, thigh, toe, upper } from '../../rig.ts';
import { reaching } from './handle.ts';
import { handsOf, markFitted } from './hands.ts';

export const CARS = new Set(['sedan', 'hatchback', 'suv', 'sports', 'taxi', 'police']);
const TALLEST = 1.05, CROWN = 0.17, SEAT = SEATS.drive;
const SETTLE = 0.7;

type Hold = CabinHold & { cabin?: CarCabin; index?: number; how?: string };
type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;

interface Climb {
  cut: number; clip: Baked; entering: boolean; last: number;
  ground: number;
  leaf: Leaf; open: number;
}
interface Settle { t: number; leaf: Leaf; side: number; from: Animator }

const climbs = new WeakMap<Animator, Climb>();
const settles = new WeakMap<Car, Settle>();
const clocks = new WeakMap<Animator, number>();
let settling = false;
export const tickCar = (a: Animator, dt: number) => { if (settling) clocks.set(a, dt); };

const V = () => new Vector3();
const pos = V(), sc = V(), tmp = V(), at = V(), goal = V(), hd = V(), shift = V(), mid = V();
const feet = [V(), V()], soles = [new Quaternion(), new Quaternion()];
const rot = new Quaternion(), inv = new Quaternion(), q = new Quaternion(), hq = new Quaternion(), M = new Matrix4(), e = new Euler(), UP = new Vector3(0, 1, 0);
const mixed = new Float32Array(NB * 16);
let R: Rig, S: Rig, T: Rig;

function rigs(like: Rig) {
  if (R) return;
  const j = like.rest.flatMap((p) => p.toArray());
  R = new Rig(j); S = new Rig(j); T = new Rig(j);
}

const F = { size: 1, ox: 0, oz: 0, out: -1, skin: 0, ground: 0, floor: 0, open: 0, plan: null as unknown as DoorPlan };
const into = (v: Vector3, x: number, y: number, z: number) => v.set((x - F.ox) / F.size, y / F.size, (z - F.oz) / F.size);

export function swung(p: DoorPlan, open: number, x: number, z: number, o: { x: number; z: number }) {
  const a = p.side * Math.abs(p.angle) * open, c = Math.cos(a), n = Math.sin(a), dx = x - p.hx, dz = z - p.hz;
  o.x = p.hx + c * dx + n * dz; o.z = p.hz - n * dx + c * dz;
  return o;
}
const sw = { x: 0, z: 0 };
function onDoor(v: Vector3, x: number, y: number, z: number) { swung(F.plan, F.open, x, z, sw); return into(v, sw.x, y, sw.z); }

function add(r: Rig, i: number, lean: number, turn = 0, tilt = 0) { r.local[i].multiply(q.setFromEuler(e.set(-lean, turn, -tilt, 'YXZ'))); }

function reachOf(r: Rig, s: number, v: Vector3, most = 0.92) {
  const sh = r.at[upper(s)], L = (r.len(upper(s), fore(s)) + r.len(fore(s), hand(s))) * most;
  tmp.subVectors(v, sh);
  const d = tmp.length();
  if (d > L) v.copy(sh).addScaledVector(tmp, L / d);
  return d / L;
}
export function holdHand(r: Rig, s: number, v: Vector3, w: number) {
  if (w < 0.01) return;
  const h = hand(s);
  hq.copy(r.world[h]);
  at.lerpVectors(r.at[h], v, w);
  r.reach(upper(s), at, -0.05);
  r.turnTo(h, hq);
}

function legTo(r: Rig, s: number, v: Vector3, sole: Quaternion) {
  r.reach(thigh(s), v, 0.03);
  r.turnTo(foot(s), sole);
  r.fk1(toe(s));
}

const inside = (x: number) => 1 - ease(F.skin - 0.2 / F.size, F.skin + 0.2 / F.size, x * F.out);

export function fitCar(a: Animator, poses: Float32Array, out: Float32Array, row: number, live: Rig | null, yaw: number,
  hold: CabinHold | null, fit: Seated, like: Rig): boolean {
  const h = hold as Hold | null, cur = a.cur, name = cur.clip.name;
  if (!h?.cabin || !h.space) return false;
  const v = h.cabin.car;
  if (name === 'drive') return settleIn(a, out, row, h, v, fit, like);
  const hands = handsOf(cur.clip);
  if (!hands || (name !== 'car_enter' && name !== 'car_exit')) return false;
  const seat = h.cabin.seats[h.index ?? -1], c = h.space;
  if (!seat || seat.yaw || !CARS.has(v.kind) || seat.at.y > TALLEST || Math.abs(seat.at.x) < 0.2 || Math.abs(v.speed) > 1.5) return false;
  const door = cur.clip.door!, side = Math.sign(door[0]) * (h.mirror ? -1 : 1);
  if (side !== Math.sign(seat.at.x)) return false;

  M.copy(h.toBody).decompose(pos, rot, sc);
  inv.copy(rot).invert();
  tmp.copy(pos).negate().applyQuaternion(inv);
  const bx = seat.at.x + tmp.x, by = seat.at.y + tmp.y, bz = seat.at.z + tmp.z;
  const u = clamp(a.time / cur.clip.dur), entering = name === 'car_enter';
  let st = climbs.get(a);
  if (!st || st.cut !== a.cut || st.clip !== cur || u < st.last) {
    const turned = turnedGround(a);
    if (u > 0.3 && turned === undefined) return false;
    const leaf = v.doors.of(seat.at), p = leaf?.plan;
    if (!leaf || !p || p.slide || p.side !== side || Math.abs(p.seat[2] - seat.at.z) > 0.6) return false;
    st = { cut: a.cut, clip: cur, entering, last: u, ground: turned !== undefined ? clamp(turned, -0.3, 0.3) : entering ? clamp(by, -0.3, 0.3) : 0, leaf, open: leaf.open };
    climbs.set(a, st); markFitted(a);
    if (settles.delete(v)) settling = false;
  }
  const du = u - st.last;
  st.last = u;
  st.open += (st.leaf.open - st.open) * (1 - Math.exp(-du * 30));
  if (!entering && u > 0.7) st.ground = mix(st.ground, clamp(by, -0.3, 0.3), ease(0.7, 0.9, u));
  st.ground = wetGround(a, entering, by) ?? st.ground;

  const k = entering ? ease(0.56, 0.76, u) : 1 - ease(0.03, 0.24, u);
  const p = st.leaf.plan;
  if (entering && k >= 0.999) {
    if (a.hero && !doorless(a, h)) { settles.set(v, { t: 0, leaf: st.leaf, side, from: a }); settling = true; }
    return settleIn(a, out, row, h, v, fit, like, true);
  }
  if (!entering && k >= 0.999) return false;

  rigs(like);
  const s0 = a.scale > 0 ? a.scale : a.size || 1, s1 = fit.k * sc.y, size = mix(s0, s1, k);
  F.size = size; F.ox = seat.at.x; F.oz = seat.at.z; F.out = side; F.plan = p; F.open = st.open;
  F.skin = (p.side * p.x - seat.at.x) * side / size;
  F.ground = st.ground / size;
  F.floor = seat.at.y / size - SEAT;

  const src = h.mirror ? T : R;
  if (live) src.copy(live); else { mixRow(poses, a.rowA, a.rowB, a.mix, mixed, 0); src.read(mixed, 0); }
  if (h.mirror) reflect(T, R);
  const bare = doorless(a, h);
  if (bare) idleArmsOf(a, R, h, !!h.mirror);
  R.root.add(R.rest[0]);
  if (yaw) { q.setFromAxisAngle(UP, h.mirror ? -yaw : yaw); R.root.applyQuaternion(q); R.local[HIPS].premultiply(q); }
  R.root.applyQuaternion(inv); R.local[HIPS].premultiply(inv);
  R.root.x += (bx - seat.at.x) / size; R.root.z += (bz - seat.at.z) / size;
  R.root.sub(R.rest[0]);
  R.fk();

  let sum = 0;
  for (let s = 0; s < 2; s++) {
    const f = feet[s].copy(R.at[foot(s)]), inn = inside(f.x);
    soles[s].copy(R.world[foot(s)]);
    f.y += mix(F.ground, F.floor, inn);
    sum += inn;
  }
  mid.lerpVectors(R.at[thigh(0)], R.at[thigh(1)], 0.5);
  const across = clamp(1 - (mid.x * side) / Math.abs(door[0]));
  const hipIn = clamp(0.5 * ease(0.1, 0.8, across) + 0.5 * (sum / 2));
  R.root.y += mix(F.ground, F.floor, hipIn);
  R.fk();

  if (!c.open) {
    const top = depth(c.top, 0, 0.1);
    if (Number.isFinite(top)) {
      const roof = (seat.at.y + top) / size - 0.02;
      const crown = () => R.at[HEAD].y + CROWN;
      hd.copy(R.at[HEAD]);
      const under = 1 - ease(F.skin - 0.1 / size, F.skin + 0.25 / size, hd.x * side);
      const over = (crown() - roof) * under;
      if (over > 0) {
        const bend = clamp(over * 1.8, 0, 0.4);
        add(R, SPINE, bend * 0.5); add(R, CHEST, bend * 0.5); add(R, NECK, bend * 0.3);
        R.fk();
        const more = (crown() - roof) * under;
        if (more > 0) { R.root.y -= Math.min(more, 0.15); R.fk(); }
      }
    }
  }

  let sink = 0;
  for (let s = 0; s < 2; s++) {
    const hip = R.at[thigh(s)], f = feet[s], L = (R.len(thigh(s), shin(s)) + R.len(shin(s), foot(s))) * 0.97;
    const flat = Math.hypot(f.x - hip.x, f.z - hip.z), room = Math.sqrt(Math.max(0.04, L * L - flat * flat));
    sink = Math.max(sink, hip.y - f.y - room);
  }
  if (sink > 0) { R.root.y -= Math.min(sink, 0.25); R.fk(); }
  for (let s = 0; s < 2; s++) {
    feet[s].y = Math.min(feet[s].y, R.at[thigh(s)].y - 0.22);
    legTo(R, s, feet[s], soles[s]);
  }

  for (const t of bare || (a.hero && worksDoor(v)) ? [] : hands) {
    const s = h.mirror ? 1 - t.side : t.side;
    if (t.on === 'handle' && (a.hero ? reaching(v) : handsOwned(a))) continue;

    const wt = entering && t.on === 'handle' ? (a.hero ? 1 - ease(0.22, 0.4, u) : ease(t.a, t.a + 0.14, u) * (1 - ease(0.16, 0.46, u)) * (1 - ease(0.1, 0.9, st.open))) : bump(t.a, t.b, t.c, t.d, u);
    if (wt < 0.01) continue;
    if (t.on === 'handle') {
      const H = st.leaf.handle;
      onDoor(goal, H.x + side * 0.06, H.y + 0.02, H.z);
    } else {
      const sh = R.at[upper(s)], ang = p.side * Math.abs(p.angle) * F.open;
      const dx = sh.x * size + F.ox - p.hx, dz = sh.z * size + F.oz - p.hz;
      const along = p.hz + Math.sin(ang) * dx + Math.cos(ang) * dz;
      onDoor(goal, p.side * (p.x - 0.14), seat.at.y + c.belt - 0.1, clamp(along, p.z0 + 0.3, p.z1 - 0.12));
    }
    const far = reachOf(R, s, goal);
    holdHand(R, s, goal, wt * (t.on === 'handle' ? 1 - ease(2, 3.4, far) : 1 - ease(1.05, 1.4, far)));
  }

  if (k > 0) {
    restore(S, fit);
    S.root.add(S.rest[0]); S.root.y -= SEAT; S.root.multiplyScalar(s1 / size); S.root.y += seat.at.y / size; S.root.sub(S.rest[0]);
    if (entering && a.hero && !bare) { S.fk(); settlePose(S, side, 1, st.leaf, seat.at, size, c.belt); }
    R.blend(S, k).fk();
  }
  emit(a, out, row, seat.at.y, size);
  return true;
}

function emit(a: Animator, out: Float32Array, row: number, seatY: number, size: number) {
  shift.set(0, -seatY, 0).applyQuaternion(rot).add(pos).divideScalar(size);
  R.root.add(R.rest[0]).applyQuaternion(rot).add(shift).sub(R.rest[0]);
  R.local[HIPS].premultiply(rot);
  R.fk().write(out, row * NB * 8);
  a.size = size; a.pivot = 0;
}

const keep = [V(), V()], turn = [new Quaternion(), new Quaternion()];
function settlePose(r: Rig, side: number, w: number, leaf: Leaf, seat: { x: number; y: number; z: number }, size: number, belt: number) {
  if (w < 0.01 || worksLeaf(leaf)) return;
  const o = side < 0 ? 0 : 1, i = 1 - o;
  for (let s = 0; s < 2; s++) { keep[s].copy(r.at[hand(s)]); turn[s].copy(r.world[hand(s)]); }
  add(r, SPINE, 0.05 * w, -side * 0.18 * w); add(r, CHEST, 0.04 * w, -side * 0.2 * w); add(r, NECK, 0.03 * w, -side * 0.2 * w);
  r.fk();
  r.reach(upper(i), keep[i], -0.05); r.turnTo(hand(i), turn[i]);
  r.reach(upper(o), keep[o], -0.05); r.turnTo(hand(o), turn[o]);
  const p = leaf.plan;
  if (leaf.open > 0.02) {
    swung(p, leaf.open, p.side * (p.x - 0.14), p.z0 + (p.z1 - p.z0) * 0.55, sw);
    goal.set((sw.x - seat.x) / size, (seat.y + belt - 0.12) / size, (sw.z - seat.z) / size);
    reachOf(r, o, goal, 0.95);
    holdHand(r, o, goal, w * ease(0.02, 0.3, leaf.open));
  }
}

function settleIn(a: Animator, out: Float32Array, row: number, h: Hold, v: Car, fit: Seated, like: Rig, climbing = false): boolean {
  const st = settles.get(v);
  if (!st || (h.index ?? 0) !== 0) return false;
  if (!climbing) {
    st.t += Math.min(clocks.get(a) ?? 0, 0.1);
    clocks.set(a, 0);
  }
  const w = 1 - ease(0, SETTLE, st.t);
  if (w <= 0.001 || Math.abs(v.speed) > 3) { settles.delete(v); settling = false; return false; }
  const seat = h.cabin!.seats[0];
  rigs(like);
  M.copy(h.toBody).decompose(pos, rot, sc);
  const size = fit.k * sc.y;
  restore(R, fit);
  R.root.y += seat.at.y / size - SEAT;
  R.fk();
  settlePose(R, st.side, w, st.leaf, seat.at, size, h.space!.belt);
  emit(a, out, row, seat.at.y, size);
  return true;
}
