import { Vector3 } from 'three/webgpu';
import type { BrawlMove } from '../../characters/melee/api.ts';
import type { Library } from '../../characters/melee/library.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, hand, sx, upper } from '../../characters/rig.ts';
import type { Frame } from '../brawl/layers.ts';
import type { Foe } from '../melee/foe.ts';
import { bump, carry, clamp, ease, flare, hold, jaw, nudge, out3, plant, reachArm, steady, torso } from './body.ts';

interface Crash { a: Foe; b: Foe; fall: boolean; hard: boolean; met: boolean }
interface Side {
  c: Crash; thrown: boolean;
  t: number; since: number;
  fade: number; move?: BrawlMove | null;
  shift: number;
}

const sides = new WeakMap<object, Side>();
const crashes = new WeakMap<Foe, Crash>();
export const crashOf = (who: object) => sides.get(who);

function side(c: Crash, thrown: boolean) {
  const f = thrown ? c.a : c.b, p = f.doll.pose;
  if (!p) return;
  const s: Side = { c, thrown, t: 0, since: c.met ? 0 : -1, fade: 1, shift: 0 };
  sides.set(p, s);
}

export function thrownAt(a: Foe, b: Foe, fall: boolean, hard: boolean) {
  const c: Crash = { a, b, fall, hard, met: false };
  crashes.set(a, c);
  side(c, true); side(c, false);
}

export function crashed(a: Foe, b: Foe) {
  let c = crashes.get(a);
  if (!c || c.b !== b || c.met) { thrownAt(a, b, !a.up, true); c = crashes.get(a)!; }
  c.met = true;
  for (const f of [a, b]) { const s = f.doll.pose && sides.get(f.doll.pose); if (s && s.c === c) { s.since = 0; s.move = undefined; } }
}

const CORE = [HIPS, SPINE, CHEST, NECK, HEAD, upper(0), upper(1)];
const DEEP = 0.13, THIN = 0.08;
const T = torso(), at = new Vector3(), elbow = new Vector3(), palm = new Vector3();

const guards = new WeakMap<object, Rig>();
function guardOf(who: object): Rig | null {
  const lib = (who as { lib?: Library }).lib;
  if (!lib) return null;
  let g = guards.get(lib);
  if (!g) { const k = lib.get('guard'); if (!k) return null; g = new Rig(lib.joints); k.pose(g, 0); guards.set(lib, g); }
  return g;
}

function tick(s: Side, who: object, dt: number, m: BrawlMove | null | undefined) {
  const c = s.c, me = s.thrown ? c.a : c.b, them = s.thrown ? c.b : c.a;
  if (me.freeze <= 0) s.t += dt;
  if (s.since >= 0) {
    if (me.freeze <= 0 || s.since > 0) s.since += dt; else s.since += dt * 0.4;
    if (m !== undefined) {
      if (s.move === undefined) s.move = m;
      else if (m && m !== s.move) s.fade -= dt * 7;
    }
  } else if (s.t > 1 || (!c.fall && c.a.state !== 'stagger') || !c.b.up) s.fade -= dt * 5;
  const end = c.fall && s.thrown ? 1.6 : 1.0, out = end > 1 ? 0.6 : 0.3;
  if (s.since > end - out) s.fade = Math.min(s.fade, (end - s.since) / out);
  if (them.closed || s.fade <= 0) { sides.delete(who); return false; }
  return true;
}

const rel = { x: 0, z: 1, d: 1 };
function relate(s: Side) {
  const c = s.c, me = s.thrown ? c.a : c.b, them = s.thrown ? c.b : c.a;
  let dx = them.position.x - me.position.x, dz = them.position.z - me.position.z;
  const d = Math.hypot(dx, dz) || 1e-3; dx /= d; dz /= d;
  const yaw = me.body.yaw, cs = Math.cos(yaw), sn = Math.sin(yaw);
  rel.x = dx * cs - dz * sn; rel.z = dx * sn + dz * cs; rel.d = d / (me.doll.pose?.scale || 1);
  return rel;
}

function reach(r: Rig, x: number, z: number) {
  let m = -9;
  for (const i of CORE) { const p = r.at[i]; m = Math.max(m, p.x * x + p.z * z); }
  return m;
}

function apart(s: Side, r: Rig, x: number, z: number, d: number, dt: number, close: number) {
  const room = d / 2 - DEEP - reach(r, x, z);
  const want = clamp(room < 0 ? room : Math.min(room, close), -0.35, 0.3) * s.fade;
  s.shift += (want - s.shift) * (1 - Math.exp(-(want < s.shift ? 25 : 12) * (dt || 1 / 60)));
  if (Math.abs(s.shift) > 1e-4) { r.root.x += x * s.shift; r.root.z += z * s.shift; r.fk(); }
}

function hands(r: Rig, x: number, z: number, d: number, k: number) {
  const lim = d / 2 - THIN * 0.5;
  for (let i = 0; i < 2; i++) {
    const p = r.at[hand(i)], o = p.x * x + p.z * z - lim;
    if (o > 0) nudge(r, i, -x * o * k, 0, -z * o * k);
  }
}

export function jostle(r: Rig, f: Frame) {
  const s = sides.get(f.who);
  if (!s || !tick(s, f.who, f.dt, f.move)) return;
  const { x, z, d } = relate(s), c = s.c, K = s.fade, t = s.since, big = c.hard ? 1 : 0.75;
  const near = 1 - ease(0.8, 1.5, d);
  const turnTo = clamp(Math.atan2(-x, -z), -1.2, 1.2);
  if (s.thrown) {
    const go = (t < 0 ? ease(0, 0.12, s.t) : 1 - ease(0, 0.25, t)) * K;
    const hit = t < 0 ? 0 : ease(0, 0.14, t) * (1 - ease(0.12, 0.6, t)) * K * big;
    const wob = Math.sin(s.t * 16);
    hold(r);
    T.x = -x * 0.05 * hit; T.z = -z * 0.05 * hit; T.y = -0.05 * go - 0.04 * hit;
    T.lean = -z * (0.12 * go - 0.22 * hit); T.tilt = x * (0.12 * go - 0.16 * hit);
    T.chest = 0.2 * wob * go + turnTo * 0.35 * hit; T.hip = T.chest * 0.4;
    carry(r, T);
    steady(r, 0.5, 0.22 * z * hit - 0.1 * go, turnTo * 0.5 * hit, -x * 0.2 * hit);
    for (let i = 0; i < 2; i++) {
      const ph = Math.max(0, Math.sin(s.t * 18 + i * Math.PI)) * go;
      plant(r, i, x * 0.08 * ph, 0.08 * ph, z * 0.08 * ph);
    }
    for (let i = 0; i < 2; i++) { flare(r, i, (0.3 + 0.15 * wob * sx(i)) * go + 0.2 * hit, 0, 0.3 * go); nudge(r, i, 0, -0.15 * hit, -z * 0.1 * hit); }
    r.fk();
    apart(s, r, x, z, d, f.dt, t < 0 ? 0.3 * near : 0.3 * (1 - ease(0.1, 0.5, t)));
    hands(r, x, z, d, K);
    return;
  }

  if (t < 0) {
    const k = near * ease(0, 0.1, s.t) * K;
    if (k > 0.01 && !f.move?.aim) {
      hold(r);
      T.x = T.z = T.hip = T.tilt = 0; T.y = -0.03 * k; T.lean = 0.06 * k; T.chest = turnTo * 0.25 * k;
      carry(r, T); steady(r, 0.6, 0, turnTo * 0.4 * k);
      for (let i = 0; i < 2; i++) plant(r, i);
      brace(r, x, z, d, 0.6 * k, c.fall ? 1 : 0);
    }
    apart(s, r, x, z, d, f.dt, 0);
    hands(r, x, z, d, K);
    return;
  }

  const g = guardOf(f.who), own = (1 - ease(0.55, 0.95, t)) * K;
  if (g && own > 0.001) r.blend(g, own).fk();
  const shove = out3(t / 0.1) * (1 - ease(0.15, 0.7, t)) * K * big;
  const lag = bump(0, 0.07, 0.1, 0.3, t) * K * big, after = bump(0.12, 0.3, 0.35, 0.75, t) * K * big;
  const low = c.fall ? 1 : 0;
  hold(r);
  T.x = -x * 0.12 * shove; T.z = -z * 0.12 * shove; T.y = -(0.08 + 0.06 * low) * shove;
  const tip = low ? 0.4 * shove : 0.22 * lag - 0.32 * after;
  T.lean = -z * tip; T.tilt = x * tip;
  T.chest = (x >= 0 ? -0.4 : 0.4) * shove + turnTo * 0.3 * own; T.hip = T.chest * 0.5;
  carry(r, T);
  steady(r, 0.6, (low ? 0.35 * shove : 0.15 * lag * z), turnTo * 0.6 * own, x * 0.12 * lag);
  const step = x > 0.2 ? 0 : 1, lift = bump(0.02, 0.12, 0.16, 0.3, t) * K, back = bump(0.02, 0.25, 0.5, 0.85, t) * K;
  plant(r, step, -x * 0.2 * back, 0.07 * lift, -z * 0.2 * back); plant(r, 1 - step);
  brace(r, x, z, d, (0.6 + 0.4 * ease(0, 0.1, t)) * (1 - ease(0.2, 0.5, t)) * K, low);
  for (let i = 0; i < 2; i++) flare(r, i, 0.4 * after, 0, 0.4 * after);
  jaw(r, 0.2 * shove);
  r.fk();
  apart(s, r, x, z, d, f.dt, c.fall ? 0 : 0.2 * (1 - ease(0.05, 0.35, t)));
  hands(r, x, z, d, K);
}

function brace(r: Rig, x: number, z: number, d: number, k: number, low: number) {
  if (k <= 0.01) return;
  const ch = r.at[CHEST], out = clamp(d / 2 - 0.08 - (ch.x * x + ch.z * z), 0.3, 0.5);
  for (let i = 0; i < 2; i++) {
    const o = sx(i) * 0.2;
    const sgn = z > 0 ? -1 : 1;
    at.set(ch.x + x * out - z * o * sgn, ch.y + (low ? -0.35 : -0.05), ch.z + z * out + x * o * sgn);
    elbow.set(sx(i) * 0.7, -1, 0.2); palm.set(x, 0, z);
    reachArm(r, i, k * (z > 0.5 ? 0.4 : 1), at, elbow, palm);
  }
}

export function topple(who: object, r: Rig, dt: number) {
  const s = sides.get(who);
  if (!s || !s.thrown || !tick(s, who, dt, undefined)) return;
  const { x, z, d } = relate(s);
  let over = 0;
  for (const i of CORE) { const p = r.at[i]; over = Math.max(over, (p.x * x + p.z * z - (d - 0.4)) * ease(0.1, 0.4, p.y)); }
  const want = -Math.min(0.5, over) * s.fade;
  s.shift += (want - s.shift) * (1 - Math.exp(-(want < s.shift ? 30 : 4) * (dt || 1 / 60)));
  if (s.shift < -1e-4) { r.root.x += x * s.shift; r.root.z += z * s.shift; r.fk(); }
}
