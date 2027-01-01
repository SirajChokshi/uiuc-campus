
import type { Object3D } from 'three';
import { tornOff } from '../entry-cover/torn.ts';
import { jacking } from '../carin/state.ts';
import type { DoorUse, SeatRef } from '../dooranim/api.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import type { Car } from '../vehicle.ts';

type P3 = { x: number; y: number; z: number };
type P2 = { x: number; z: number };

export const NEAR = 22;
const MOST = 6;
const HOLD = 0.05, PATIENCE = 0.28;
const UNSEEN = 0.12;
const LATEST = 0.12, WIDEST = 0.3;
const PUSH = 0.13, PUSHED = 0.22, OUT_WIDE = 0.44;
const UNHURRIED = 1.3;
export const SHUT_FROM = 0.7;
const SHUT_BY = 0.98;
const AJAR = 0.86;
const LAPSE = 0.2;

export interface Leaf { readonly id: string; readonly plan: DoorPlan; readonly handle: P3; readonly open: number; readonly k: number; readonly want: number; readonly grips: readonly Grip[] }
export interface Grip { t: number; age: number; len: number; keys: number[]; over: boolean; body?: Object3D; progress?: () => number }

export interface Hands {
  car: Car; leaf: Leaf;
  body: Object3D | null;
  at: P2 | null;
  left: number;
  told: number;
  to: P2 | null; pace: number;
  grip: Grip | null;
  u: number; from: number; wide: number;
  w: number; held: number;
  pull: number;
  posed: boolean;
  ended: number;
  exit: boolean;
  shuts: boolean; back: number; ajar: boolean;
  touched: number;
  kept: unknown;
}

export const hands: Hands[] = [];
const owned = new WeakSet<object>();
let eye: P3 | null = null, clock = 0, poser = false;

export const poserReady = () => { poser = true; };
export const watchHands = (at: P3 | null | undefined) => { eye = at ?? null; clock = 0; hands.length = 0; };

const near = (v: Car) => !!eye && poser && Math.hypot(v.position.x - eye.x, v.position.z - eye.z) < NEAR;
const fits = (v: Car, d: Leaf | null | undefined): d is Leaf => !!d?.plan && !tornOff(v, d.id) && !d.plan.slide && !!d.plan.angle && v.kind !== 'bus' && d.plan.seat[1] < 1.4 && Math.abs(v.speed || 0) < 1.5;
const shut = (d: Leaf) => !d.k && !d.want && !d.grips.some((g) => !g.over);

const make = (car: Car, leaf: Leaf): Hands => {
  const h: Hands = { car, leaf, body: null, at: null, left: 0, told: clock, to: null, pace: 1, grip: null, u: 0, from: NaN, wide: 1, w: 0, held: 0, pull: 0, posed: false, ended: NaN, exit: false, shuts: false, back: NaN, ajar: false, touched: 0, kept: null };
  hands.push(h);
  return h;
};

export function nearDoor(car: unknown, at: P2, seat: SeatRef, left: number, body?: Object3D | null, to?: P2, pace = 1.5) {
  if (!eye || !poser || (left > 0.9 && !to)) return;
  const v = car as Car;
  for (const h of hands) if (h.car === v && !h.grip && (h.at === at || (body && h.body === body))) { h.left = left; h.told = clock + LAPSE; return; }
  if (!v.object || typeof (v.doors as { of?: unknown } | undefined)?.of !== 'function' || !near(v)) return;
  const d = v.doors.of(seat);
  if (!fits(v, d) || !shut(d)) return;
  for (let i = hands.length - 1; i >= 0; i--) if (hands[i].leaf === d) hands.splice(i, 1);
  if (hands.length >= MOST) return;
  const h = make(v, d);
  h.at = at; h.body = body ?? null; h.left = left; h.told = clock + LAPSE;
  if (to) { h.to = to; h.pace = pace; h.told = clock + 8; }
}

const travel = (o: number) => 0.5 - Math.sin(Math.asin(1 - 2 * Math.min(1, Math.max(0, o))) / 3);

export function swing(x: number) {
  x = Math.min(1, Math.max(0, x));
  const y = x ** 1.15;
  return 0.8 * y * y * (3 - 2 * y) + 0.2 * y;
}

const manners = new WeakMap<object, 'staged' | 'hasty'>();
export const leaveAlone = (body: object) => { manners.set(body, 'staged'); };
export const inHaste = (body: object) => { manners.set(body, 'hasty'); };

export function leadHands(v: Car, d: Leaf, g: Grip, o: DoorUse) {
  const manner = o.body && manners.get(o.body);
  if (manner) manners.delete(o.body!);
  if (o.entering === false) { if (manner !== 'staged') leadOut(v, d, g, o, manner === 'hasty'); return; }
  if (!eye || !poser || !o.body || !o.clip || o.keys || o.progress || o.skipped || g.len < 0.8) return;
  if (!fits(v, d) || !shut(d) || !near(v)) return;
  let h = hands.find((q) => q.car === v && q.leaf.id === d.id && !q.grip);
  if (!h) { if (hands.length >= MOST) hands.shift(); h = make(v, d); }
  const H = h, was = [...g.keys];
  H.leaf = d; H.body = o.body; H.grip = g; H.at = H.to = null; H.left = 0; H.held = Math.min(H.held, HOLD * 0.5);
  const haste = Math.min(1, Math.max(0, (1.6 - g.len) / 0.7)), most = WIDEST - 0.06 * haste;
  const latest = Math.min(LATEST - 0.04 * haste, PATIENCE / g.len), span = 0.2 - 0.04 * haste;
  g.keys[0] = 0; g.keys[1] = most;
  g.keys[2] = Math.max(g.keys[2], 0.7); g.keys[3] = Math.max(g.keys[3], g.keys[2] + 0.2);
  g.progress = () => {
    const u = (H.u = g.age / g.len);
    if (!H.posed && g.age > UNSEEN) {
      for (let i = 0; i < 4; i++) g.keys[i] = was[i];
      g.progress = undefined; g.t = g.age;
      drop(H);
      return u;
    }
    if (Number.isNaN(H.from)) {
      if (H.held < HOLD && u < latest) return -0.01;
      H.from = Math.min(u, latest);
      H.wide = Math.min(most, H.from + span);
    }
    if (u >= H.wide) return Math.max(u, most);
    return Math.max(0.0005, travel(swing((u - H.from) / (H.wide - H.from)))) * most;
  };
}

function leadOut(v: Car, d: Leaf, g: Grip, o: DoorUse, hasty: boolean) {
  if (!eye || !poser || !o.body || !o.clip || o.keys || o.progress || o.skipped || g.len < 0.55) return;
  if (!fits(v, d) || !shut(d) || !near(v) || jacking()?.v === v) return;
  for (let i = hands.length - 1; i >= 0; i--) if (hands[i].leaf === d) hands.splice(i, 1);
  if (hands.length >= MOST) hands.shift();
  const H = make(v, d), was = [...g.keys];
  H.body = o.body; H.grip = g; H.exit = true; H.shuts = H.ajar = !hasty && g.len >= UNHURRIED;
  const quick = g.len < 1, first = quick ? 0.04 : Math.min(PUSH, 0.24 / g.len), latest = quick ? 0.1 : PUSHED;
  const span = quick ? 0.25 : Math.max(0.2, 0.36 / g.len), most = quick ? 0.36 : OUT_WIDE;
  const closing = Math.max(0.24, 0.42 / g.len);
  g.keys[0] = 0; g.keys[1] = g.keys[2] = 0.5; g.keys[3] = 1;
  g.progress = () => {
    const u = (H.u = g.age / g.len);
    if (!H.posed && g.age > UNSEEN) {
      for (let i = 0; i < 4; i++) g.keys[i] = was[i];
      g.progress = undefined; g.t = g.age;
      drop(H);
      return u;
    }
    if (Number.isNaN(H.from)) {
      if ((H.held < HOLD || u < first) && u < latest) return -0.01;
      H.from = Math.min(u, latest);
      H.wide = Math.min(most, H.from + span);
    }
    const top = H.ajar ? AJAR : 1;
    if (Number.isNaN(H.back)) {
      const due = H.shuts ? (H.touched > 0.04 && u > SHUT_FROM) || u >= SHUT_BY : u >= was[2];
      if (!due) return 0.5 * Math.max(0.0005, travel(top * swing((u - H.from) / (H.wide - H.from))));
      H.back = u;
    }
    const x = (u - H.back) / (H.ajar ? closing : was[3] - was[2]);
    if (x >= 1) return 1.5;
    const left = H.ajar ? 1 - x * (0.6 + 0.4 * x) : 1 - x * x * (3 - 2 * x);
    return 0.5 + 0.5 * Math.min(0.999, 1 - travel(top * left));
  };
}

function drop(h: Hands) { const i = hands.indexOf(h); if (i >= 0) hands.splice(i, 1); }

export function stepHands(dt: number) {
  clock += dt;
  for (let i = hands.length - 1; i >= 0; i--) {
    const h = hands[i], g = h.grip, leaves = h.car.doors.leaves;
    if (!h.car.alive || Math.abs(h.car.speed || 0) > 3) { hands.splice(i, 1); continue; }
    if (!leaves.includes(h.leaf as (typeof leaves)[number])) {
      const d = leaves.find((l) => l.id === h.leaf.id);
      if (!fits(h.car, d)) { hands.splice(i, 1); continue; }
      h.leaf = d;
    }
    if (!g) { if (h.to && h.at) h.left = Math.hypot(h.to.x - h.at.x, h.to.z - h.at.z) / h.pace;
      if ((clock > h.told && h.w <= 0.01) || clock - h.told > 0.8) hands.splice(i, 1); continue; }
    if (Number.isNaN(h.ended) && (g.over || !g.progress || (!h.exit && h.u >= 1) || !h.leaf.grips.includes(g))) h.ended = clock;
    if (h.exit && jacking()?.v === h.car) { hands.splice(i, 1); continue; }
    if (clock - h.ended > 0.6 || (g.over && h.pull <= 0.01 && h.w <= 0.01 && clock - h.ended > 0.1)) hands.splice(i, 1);
  }
}
export const lapsed = (h: Hands) => !h.grip && clock > h.told;

export const ownHands = (a: object, on: boolean) => { if (on) owned.add(a); else owned.delete(a); };
export const handsOwned = (a: object) => owned.has(a);

export const handsFor = (car: unknown, seat: SeatRef) => {
  const v = car as Car;
  if (!eye || !poser || typeof (v.doors as { of?: unknown } | undefined)?.of !== 'function' || !near(v)) return false;
  const d = v.doors.of(seat);
  return fits(v, d) && shut(d);
};
