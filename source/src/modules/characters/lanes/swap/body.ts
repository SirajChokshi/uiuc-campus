import { Quaternion, Vector3, type Matrix4 } from 'three/webgpu';
import { timeNow } from './clock.ts';
import type { Poses } from '../../crowds/poses.ts';
import type { Animator } from '../../motion.ts';
import { NB, fing } from '../../rig.ts';
import type { Member, Roster } from '../../roster.ts';
import type { Carry } from '../../animcarry/carry.ts';
import { coverOf, gripIn } from '../../animcrowd/rainpose.ts';
import { bakedCarry, busyHands, handedOn, handsOn } from './mixed.ts';
import { knuckleOf } from './rig.ts';
import { laneJoints } from './lanes.ts';
import { aboard, isAboard, noteAboard } from './aboard.ts';
import { again, over, under } from './under.ts';
import { BATCH, BATCH_FAR, FOLLOW, LIVE, MIXED, STANDIN, carryOf, gone } from './pose.ts';

const W = NB * 8, STRIDE = 48;
const scratch = new Float32Array(W);
const APART = /^(drive|ride|car_|punch|hit|down|get_up|guard|stagger|flinch|kick|shove|dodge|tumble|knock|stumble|vault|mantle|swim|roll)/;

const apart = new WeakMap<object, boolean>();
export function carries(a: Animator) {
  if (a.hero || aboard(a)) return false;
  const c = a.cur.clip;
  let v = apart.get(c);
  if (v === undefined) apart.set(c, (v = !!c.door || APART.test(c.name)));
  return !v;
}

export function carrySingle(R: Roster, m: Member, world: Matrix4, row: number, dist: number, posed: boolean, free: boolean, body: { parent: unknown }) {
  const id = m.id;
  if (!id) return false;
  const C = carryOf(R);
  if (isAboard(m)) { C.clear(id); return false; }
  if (!free || dist > FOLLOW || !carries(m.anim)) { C.forget(id, m); return false; }
  const e = world.elements, o = m.slot * STRIDE;
  return C.follow(id, m, posed ? LIVE : MIXED, R.livePoses, row * W, e[12], e[13], e[14], Math.atan2(e[8], e[10]) + R.data[o + 3], R.data[o + 1], R.data[o + 7] || 1, body, row);
}

export function mixedHands(R: Roster, m: Member, row: number, x: number, z: number) {
  return !isAboard(m) && handsOn(R, m.anim, R.livePoses, row, x, z, carryOf(R).now);
}

export const batchMode = (d: number) => (d < 45 ? BATCH : BATCH_FAR);

export function carryStandin(R: Roster, m: Member, world: Matrix4, row: number, x: number, y: number, z: number, yaw: number, done = false) {
  const e = world.elements, X = e[0] * x + e[4] * y + e[8] * z + e[12], Y = e[1] * x + e[5] * y + e[9] * z + e[13], Z = e[2] * x + e[6] * y + e[10] * z + e[14];
  const C = carryOf(R), a = m.anim;
  if (isAboard(m)) { if (m.id) C.clear(m.id); return false; }
  carryHeld(R, m, false);
  if (!done) handsOn(R, a, R.livePoses, row, X, Z, C.now);
  if (!m.id) return false;
  if (!carries(a)) { C.forget(m.id, m); return false; }
  return C.follow(m.id, m, STANDIN, R.livePoses, row * W, X, Y, Z, Math.atan2(e[8], e[10]) + yaw, a.pivot * (1 - a.size), a.size, null, row);
}

function umbrella(a: Animator, table: Float32Array, o: number, row: number) {
  const c = coverOf(a);
  if (!c || c.kind !== 'umbrella') return;
  gripIn(table, o, c.side, c.grip);
  (c as { row?: number }).row = row < 0 ? -1 : row * W;
}

export function carryBatch(R: Roster, m: Member, pose: Float32Array, x: number, y: number, z: number, yaw: number, d: number, row = -1, how = batchMode(d)) {
  const a = m.anim, id = m.id;
  if (d > FOLLOW || !id) return pose;
  const C = carryOf(R);
  if (isAboard(m)) { C.clear(id); return pose; }
  if (!carries(a)) { C.forget(id, m); return pose; }
  carryHeld(R, m, false);
  const busy = busyHands(a);
  if (!busy && C.keepOn(id, m, how, pose, x, y, z, yaw, a.pivot * (1 - a.size), a.size, row)) { if (row >= 0) umbrella(a, pose, 0, row); return pose; }
  scratch.set(pose.length === W ? pose : pose.subarray(0, W));
  if (busy) handsOn(R, a, scratch, 0, x, z, C.now);
  C.follow(id, m, how, scratch, 0, x, y, z, yaw, a.pivot * (1 - a.size), a.size, null, row);
  umbrella(a, scratch, 0, row);
  return scratch;
}

export const needsRow = (R: Roster, m: Member, d: number) => d <= FOLLOW && !!m.id && (busyHands(m.anim) || carryOf(R).busy(m.id, m, batchMode(d))) && !isAboard(m) && carries(m.anim);

const HOLD = 30;
export const holdsOn = (d: number, reach: number) => d < Math.max(HOLD, reach);

export function swapFrame(R: Roster) {
  const C = carryOf(R), D = R.detail;
  laneJoints(R.joints);
  sweepCarried();
  if (D && !D.dropped) D.dropped = (m, s, at) => {
    if (!m.id || !s.rig || isAboard(m)) return;
    const curl = [new Quaternion(), new Quaternion()];
    let any = false;
    for (let i = 0; i < 2; i++) {
      const o = fing(i) * 3;
      if (knuckleOf(s.poser, s.rig, i, pivot.set(R.joints[o], R.joints[o + 1], R.joints[o + 2]), curl[i], D.table, at)) any = true;
      else curl[i].set(0, 0, 0, 0);
    }
    const L = s.lanes;
    if (!any && !L.seen) return;
    const row = C.drawnBy(m.id);
    if (row) C.drop(m.id, curl, R.livePoses, row.at2, L.seen ? L.read().copy() : undefined);
  };
}
const pivot = new Vector3();

interface Flock { pose(m: Member, x: number, y: number, z: number, q: Quaternion, d?: number, live?: number, k?: number, ...r: unknown[]): number }
export const heldFor = { of: null as object | null, pose: null as Float32Array | null, watch: null as object | null, seen: false, copy: new Float32Array(W) };
export function forgetHeld() { heldFor.of = heldFor.watch = null; heldFor.pose = null; heldFor.seen = false; }
const followed = new WeakMap<object, ReturnType<typeof under<(...a: never[]) => unknown>>>();
let who: Member | null = null, x = 0, y = 0, z = 0, yaw = 0, d = 0;
let lastFlock: Flock | null = null;
export function followFlock(R: Roster, crowds: { flock?: Flock | null; mass?: { poses: Poses } | null }) {
  const f = crowds.flock;
  if (!f || f === lastFlock || !crowds.mass || !followed.has(crowds.mass.poses)) return;
  if (!followed.has(f)) followBatch(R, crowds);
  lastFlock = f;
}
function followPoses(R: Roster, P: Poses) {
  const hadOf = followed.get(P);
  if (hadOf) { again(P, 'of', hadOf); return; }
  const C = carryOf(R);
  type Of = (a: Animator, exact?: boolean, gait?: boolean, ...k: unknown[]) => Float32Array;
  const ofs = under<Of>(P, 'of');
  followed.set(P, ofs);
  over(P, 'of', ofs, function (a: Animator, exact?: boolean, gait?: boolean) {
    if (heldFor.of === a && heldFor.pose) { const p = heldFor.pose; heldFor.of = null; heldFor.pose = null; return p; }
    const of = ofs.get();
    let out: Float32Array;
    if (!who && !exact) out = arguments.length <= 3 ? of.call(P, a, exact, gait) : of.apply(P, arguments as unknown as Parameters<Of>);
    else if (aboard(a)) { if (who?.id) C.clear(who.id); out = arguments.length <= 3 ? of.call(P, a, exact, gait) : of.apply(P, arguments as unknown as Parameters<Of>); }
    else {
      const blend = gait || !!exact;
      if (arguments.length <= 3) out = of.call(P, a, exact, blend);
      else { const k = Array.from(arguments) as Parameters<typeof of>; k[2] = blend; out = of.apply(P, k); }
      if (who) out = carryBatch(R, who, out, x, y, z, yaw, d, -1, blend ? BATCH : BATCH_FAR);
    }
    if (heldFor.watch === a) {
      for (let i = 0; i < W; i++) heldFor.copy[i] = out[i];
      heldFor.seen = true;
    }
    return out;
  });
}

export function followBatch(R: Roster, crowds: object | null) {
  const c = crowds as { flock?: Flock | null; mass?: { poses: Poses } | null } | null;
  if (!c?.mass) return;
  if (!c.flock) { if (bakedCarry && c.mass.poses) followPoses(R, c.mass.poses); return; }
  const flock = c.flock, P = c.mass.poses, had = followed.get(flock);
  if (had) again(flock, 'pose', had);
  followPoses(R, P);
  if (had) return;
  const poses = under<Flock['pose']>(flock, 'pose'), C = carryOf(R);
  followed.set(flock, poses);
  over(flock, 'pose', poses, function (m: Member, px: number, py: number, pz: number, q: Quaternion, dist = 0, live = -1, k = 1) {
    const few = arguments.length <= 8, pose = poses.get();
    if (dist > FOLLOW) return few ? pose.call(flock, m, px, py, pz, q, dist, live, k) : pose.apply(flock, arguments as unknown as Parameters<typeof pose>);
    const turn = (live < 0 && m.id) || dist < 10 ? Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)) : 0;
    if (live < 0) { who = m; x = px; y = py; z = pz; yaw = turn; d = dist; }
    let row: number;
    try { row = few ? pose.call(flock, m, px, py, pz, q, dist, live, k) : pose.apply(flock, arguments as unknown as Parameters<typeof pose>); } finally { who = null; }
    if (dist < 10 && m.id && !isAboard(m)) C.batched(m.id, P.data, row * P.stride, px, py + m.anim.pivot * (1 - m.anim.size) * k, pz, turn, m.anim.size * k);
    return row;
  });
}

const carried = new Map<object, { by: Member; carry: Carry | null; at: number; live: boolean }>();
let swept = -1;
export function sweepCarried() {
  const now = timeNow();
  if (now >= swept && now - swept < 0.1) return;
  swept = now;
  for (const [k, c] of carried) if (now - c.at > 0.5 || now < c.at) carried.delete(k);
}
const made = new WeakMap<Member, number>(), taken = new WeakSet<Member>(), given = new WeakMap<Member, { was: Carry | null; to: Carry | null }>();
let births = 0, gave = false;

export function carryHeld(R: Roster, m: Member, away = isAboard(m)) {
  const id = m.id;
  if (!id) return;
  if (away) {
    const g = given.get(m);
    if (g && m.anim.carry === g.to) m.anim.carry = g.was;
    given.delete(m); carried.delete(id); taken.add(m);
    carryOf(R).clear(id);
    return;
  }
  const a = m.anim, k = carried.get(id), now = timeNow();
  if (!k) { carried.set(id, { by: m, carry: a.carry, at: now, live: !!a.carry?.live }); taken.add(m); return; }
  if (k.by === m) { k.carry = a.carry; k.at = now; k.live = !!a.carry?.live; return; }
  if (now - k.at > 0.5 || now < k.at) { k.by = m; k.carry = a.carry; k.at = now; k.live = !!a.carry?.live; taken.add(m); return; }
  if ((made.get(m) ?? 0) < (made.get(k.by) ?? 0) && !gone(k.by)) return;
  if (!taken.has(m) && now - k.at < 0.5) {
    const was = a.carry;
    if (k.carry) a.carry = handedOn(k.carry, a, k.live);
    else if (a.carry?.item && !bakedCarry) a.carry = null;
    given.set(m, { was, to: a.carry });
    gave = true;
  }
  taken.add(m);
  if ((made.get(m) ?? 0) < (made.get(k.by) ?? 0)) made.set(m, ++births);
  k.by = m; k.carry = a.carry; k.at = now; k.live = !!a.carry?.live;
}
export const keepHeld = (m: Member) => {
  if (gave) given.delete(m);
  if (!bakedCarry || !m.id) return;
  const k = carried.get(m.id);
  if (k?.by === m) { k.carry = m.anim.carry; k.live = !!k.carry?.live; }
};
export function carryNew(R: Roster, m: Member, was?: Member | null, recast = false) {
  if (isAboard(m) || (was && isAboard(was))) { noteAboard(m, true); made.set(m, ++births); taken.add(m); given.delete(m); if (m.id) carried.delete(m.id); return; }
  if (m.id) { const o = carried.get(m.id); if (o && (timeNow() - o.at > 0.5 || timeNow() < o.at)) carried.delete(m.id); }
  const k = m.id && carried.get(m.id);
  if (recast && k && was && was.id === m.id && k.by !== was && !gone(k.by)) { made.set(m, made.get(was) ?? 0); taken.add(m); return; }
  made.set(m, ++births);
  taken.delete(m);
  if (k && was && k.by === was && was.anim === m.anim) { k.by = m; k.carry = m.anim.carry; k.at = carryOf(R).now; k.live = !!m.anim.carry?.live; taken.add(m); return; }
  if (m.id && carried.has(m.id)) carryHeld(R, m);
}
