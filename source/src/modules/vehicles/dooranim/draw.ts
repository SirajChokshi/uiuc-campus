import { Matrix4, type InterleavedBufferAttribute } from 'three';
import type { Part } from '../model.ts';
import { drawRear, rearOpen, releaseRear, warmRear } from '../entry-rear/doors.ts';
import { flingOnly } from '../ncarin2/fling.ts';
import { packLater, restoreAhead } from '../packed.ts';
import { grabbable } from '../roadlife/rules.ts';
import type { Car } from '../vehicle.ts';
import { glazed } from '../wipeout/pane.ts';
import { layoutFor, type Layout } from './layout.ts';
import { Carver, type Swing } from './split.ts';
import { advance, finish, type Steps } from './steps.ts';

type Lists = (parts: Part[]) => void;
interface Body { parts: Part[]; made: Part[]; used: number }
interface Level { carver: Carver; bodies: Map<number, Body>; used: number; warm: Steps | null }

const levels = new Map<Part[], Level>();
const KEEP = 6, BODIES = 6;
const BUDGET = 1.5;
const NEAR = 10, STOPPED = 1, SETTLE = 0.4;
let clock = 0, hurried = false, still = 0, forget: Lists = () => {};
const compress = (parts: Part[]) => { for (const { geo } of parts) if (!geo.userData.lent) packLater(geo); };

function free(parts: Part[], made = parts) {
  if (parts.length) forget(parts);
  for (const { geo } of made) {
    if (geo.userData.lent) for (const name in geo.attributes) geo.deleteAttribute(name);
    geo.dispose();
  }
}

function oldest<K, V extends { used: number }>(m: Map<K, V>) {
  let key = m.keys().next().value as K, t = Infinity;
  for (const [k, v] of m) if (v.used < t) { t = v.used; key = k; }
  return key;
}

function levelOf(v: Car, parts: Part[], whole: Part[]) {
  let l = levels.get(parts);
  if (!l) {
    if (levels.size >= KEEP) releaseCarved(oldest(levels));
    const L = layoutFor(v.model, v.kind);
    l = { carver: new Carver(v.model, parts, L, whole), bodies: new Map(), used: 0, warm: null };
    l.warm = warmLevel(l, L, parts);
    levels.set(parts, l);
  }
  l.used = ++clock;
  return l;
}

function* openBody(l: Level, mask: number): Steps<Body> {
  const open: number[] = [], extra: Part[] = [];
  for (let i = 0; mask >> i; i++) if (mask & (1 << i)) { open.push(i); extra.push(...l.carver.panel(i).frame); }
  return { ...(yield* l.carver.cut.opening(open, extra)), used: 0 };
}

function keepBody(l: Level, mask: number, b: Body) {
  if (l.bodies.size >= BODIES) { const k = oldest(l.bodies), o = l.bodies.get(k)!; free(o.parts, o.made); l.bodies.delete(k); }
  l.bodies.set(mask, b); compress(b.made);
}

function bodyOf(l: Level, mask: number) {
  let b = l.bodies.get(mask);
  if (!b) keepBody(l, mask, (b = finish(openBody(l, mask))));
  b.used = ++clock;
  return b.parts;
}

export function releaseCarved(parts: Part[]) {
  releaseRear(parts);
  const l = levels.get(parts);
  if (!l) return;
  levels.delete(parts);
  l.warm = null;
  for (const b of l.bodies.values()) free(b.parts, b.made);
  for (const p of l.carver.done) if (p) { free(p.frame); for (const s of p.swing) free(s.parts); }
}

const ease = (k: number) => k * k * (3 - 2 * k);
const unit = (k: number) => (k > 0 ? Math.min(1, k) : 0);

export function pose(s: Swing, k: number, out: Matrix4) {
  if (s.slide) return out.makeTranslation(s.out * ease(Math.min(1, k / 0.25)), 0, s.slide * unit((k - 0.12) / 0.88));
  const c = Math.cos(s.angle * k), n = Math.sin(s.angle * k);
  return out.makeRotationY(s.angle * k).setPosition(s.hx - c * s.hx - n * s.hz, 0, s.hz + n * s.hx - c * s.hz);
}

const moves = (v: Car, parts: Part[]) => parts !== v.model.lods[2] && !(v.model.doorNotes?.still && parts === v.model.lods[1]);

const turn = new Matrix4(), world = new Matrix4(), lift = new Matrix4(), own = new Float32Array(24), ks: number[] = [];

function* warmLevel(l: Level, L: Layout, parts: Part[]): Steps {
  for (const { geo } of parts) yield* restoreAhead((geo.attributes.position as InterleavedBufferAttribute).data);
  const first = L.bySeat.get('driver') ?? 0, order = [first, ...L.doors.keys()].filter((i, n) => !n || i !== first);
  for (const i of order) {
    if (yield* l.carver.study(i)) continue;
    yield* l.carver.prepare(i);
    const p = l.carver.panel(i);
    compress(p.frame); for (const s of p.swing) compress(s.parts);
    const mask = 1 << i;
    if (l.bodies.has(mask) || l.bodies.size >= BODIES) continue;
    const b = yield* openBody(l, mask);
    if (!l.bodies.has(mask) && l.bodies.size < BODIES) keepBody(l, mask, b);
    yield;
  }
  l.carver.rest();
}

export function readyDoors(cars: readonly Car[], riding: Car | null, at: { x: number; z: number }, dt: number, drop: Lists) {
  warmRear(drop, riding);
  const spent = hurried; hurried = false;
  if (riding && !(Math.abs(riding.speed) < STOPPED)) { still = 0; return; }
  still = riding ? still + dt : 0;
  let best: Car | null = riding;
  if (riding) { if (still < SETTLE) return; } else {
    let gap = NEAR;
    for (const v of cars) {
      const dx = v.position.x - at.x, dz = v.position.z - at.z;
      if (Math.abs(dx) > NEAR || Math.abs(dz) > NEAR || v.spec.two || !v.enterable || !grabbable(v.speed)) continue;
      const g = Math.hypot(dx, dz);
      if (g < gap) { gap = g; best = v; }
    }
  }
  if (best && !spent) warmDoors(best, glazed(best, best.model.lods[0]), drop, BUDGET, best.model.lods[0]);
}

export function warmDoors(v: Car, parts: Part[], drop: Lists, ms = BUDGET, whole = parts) {
  const m = v.model;
  if (m.doorTime || v.trailer || v.waiting || !moves(v, whole) || (m.stream && m.stream.state !== 'ready' && m.stream.state !== 'failed')) return;
  let l = levels.get(parts);
  if (!l) {
    if (!layoutFor(m, v.kind).doors.length) return;
    forget = drop;
    l = levelOf(v, parts, whole);
  }
  l.used = ++clock;
  if (l.warm && advance(l.warm, ms)) l.warm = null;
}

flingOnly((v, i) => {
  const l = levels.get(v.model.lods[0]);
  return !!l && l.carver.settled(i) && (!!l.carver.channel(i) || l.bodies.has(1 << i));
});

export function drawDoors(v: Car, parts: Part[], base: Matrix4, d: Float32Array, pivot: number, put: (parts: Part[], m: Matrix4, d: Float32Array) => void, drop: Lists, mayCut = true, whole = parts): boolean {
  if (v.kind === 'ambulance' && rearOpen(v) && drawRear(v, parts, base, d, pivot, put, drop, mayCut, whole, (q) => drawCab(v, parts, base, d, pivot, q, drop, mayCut, whole))) return true;
  return drawCab(v, parts, base, d, pivot, put, drop, mayCut, whole);
}
function drawCab(v: Car, parts: Part[], base: Matrix4, d: Float32Array, pivot: number, put: (parts: Part[], m: Matrix4, d: Float32Array) => void, drop: Lists, mayCut: boolean, whole: Part[]) {
  const leaves = v.leaves?.active ? v.leaves.leaves : null;
  const left = ease(unit(v.flap));
  if ((!leaves && !left) || !moves(v, whole)) return false;
  const L = layoutFor(v.model, v.kind);
  if (L.own || !L.doors.length) return false;
  forget = drop;
  let l: Level | undefined, mask = 0, a = 0;
  for (let i = 0; i < L.doors.length; i++) {
    const p = L.doors[i], leaf = leaves?.[i];
    let k = leaf && leaf.plan === p ? leaf.open : 0;
    if (p.id === 'fl') k = Math.max(k, left);
    if (!(k > 0.001)) continue;
    ks[i] = k;
    if (v.leaves?.flung) mayCut = false;
    l ??= mayCut ? levelOf(v, parts, whole) : levels.get(parts);
    if (!l?.carver.settled(i)) {
      if (!mayCut) { if (p.id === 'fl') a = k; continue; }
      hurried = true;
    }
    if (l!.carver.channel(i)) a = k; else mask |= 1 << i;
  }
  d[10] = Math.min(1, a);
  if (!l || !mask || (!mayCut && !l.bodies.has(mask))) return false;
  l.used = ++clock;
  put(bodyOf(l, mask), base, d);
  const pitch = d[12], roll = d[13];
  own.set(d); own[10] = own[12] = own[13] = own[14] = 0;
  lift.set(1, -roll, 0, roll * pivot, roll, 1, -pitch, d[14], 0, pitch, 1, -pitch * pivot, 0, 0, 0, 1).premultiply(base);
  for (let i = 0; mask >> i; i++) if (mask & (1 << i)) for (const s of l.carver.panel(i).swing) put(s.parts, world.multiplyMatrices(lift, pose(s, ks[i], turn)), own);
  return true;
}
