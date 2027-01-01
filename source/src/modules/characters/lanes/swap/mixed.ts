
import { Carry, carryIn } from '../../animcarry/carry.ts';
import { coverOf } from '../../animcrowd/rainpose.ts';
import { gestureOver } from '../../animcrowd/handover.ts';
import { gesturesOf } from '../../animcrowd/mask.ts';
import type { Animator } from '../../motion.ts';
import { NB, Rig } from '../../rig.ts';
import { swapStats } from './pose.ts';

const W = NB * 8;
const rigs = new WeakMap<object, { r: Rig; n: Rig }>();
const holders = new WeakMap<Animator, { at: number }>();

type Baked = { lay(r: Rig): void; handOn(a: Animator): Carry; bends: boolean; idle: number; owed: number };
export const bakedCarry = 'lay' in Carry.prototype;
export function handedOn(c: Carry, a: Animator, live: boolean) {
  if (!bakedCarry) { const n = c.copy(live); n.owner = a; return n; }
  const b = c as unknown as Baked, n = b.handOn(a), o = n as unknown as Baked;
  if (live) o.idle = 0;
  o.owed = b.owed;
  return n;
}
const seatedHold = (a: Animator) => a.anim === 'sit' && !!a.layer?.clip.clip.held && a.layer.w > 0;
export const busyHands = (a: Animator) => !a.hero && (bakedCarry ? !!a.layer && !seatedHold(a) : !!a.layer || !!a.carry?.item) && !coverOf(a);

export function handsOn(R: { joints: ArrayLike<number>; poses: Float32Array }, a: Animator, table: Float32Array, row: number, x: number, z: number, now: number) {
  if (!busyHands(a)) return false;
  let k = rigs.get(R);
  if (!k) rigs.set(R, (k = { r: new Rig(R.joints), n: new Rig(R.joints) }));
  let h = holders.get(a);
  const fresh = !h || now - h.at > 0.5;
  if (!h) holders.set(a, (h = { at: now }));
  const dt = fresh ? 1 / 60 : Math.min(0.1, Math.max(0, now - h.at));
  h.at = now;
  const r = k.r.read(table, row);
  if (a.layer) {
    gesturesOf(r, a, R.poses, dt);
    gestureOver(a, a, r, k.n, R.poses, dt, fresh);
  }
  if (a.carry && !bakedCarry) { carryIn(a, r, dt, x, z); swapStats.held++; }
  else if (a.carry?.live && (a.carry as unknown as Baked).bends) (a.carry as unknown as Baked).lay(r);
  r.write(table, row * W);
  return true;
}
