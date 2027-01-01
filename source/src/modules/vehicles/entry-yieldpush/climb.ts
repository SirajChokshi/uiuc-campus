import type { Object3D } from 'three/webgpu';
import { GROUP, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Character } from '../../characters/api.ts';
import type { PlayerService } from '../../player/api.ts';
import { backingOut } from '../../police/entry-alarm/backing.ts';
import type { Vehicle } from '../api.ts';
import { cameWanted, urgency } from '../entry-struggle/haste.ts';
import { jacking, keepWay, keptWay } from '../carin/state.ts';
import { wayUp } from '../entry-cover/reach.ts';
import type { DoorGrip } from '../dooranim/api.ts';
import { frame, spot } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import { cabOn, climbTime, fireShift, ownCab, rescueCab, type Cab, type Leaf } from './cab.ts';
import { STEPS } from './cues.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

type P2 = { x: number; z: number };
type P3 = { x: number; y: number; z: number };
type Climber = PlayerService & { boarding?: 'enter' | 'exit' | null; climbAt?: number };

export interface Ascent {
  ctx: Ctx; cab: Cab; body: Object3D; up: boolean;
  u: number;
  stand: P2; ground: number;
  across: number;
  home: P3;
  age: number;
  seen?: unknown;
  drawn?: { x: number; z: number; yaw: number };
}

interface Seq { readonly entering: boolean; readonly phase: string; readonly progress: number; readonly seated: number; readonly side: number; readonly length: number; readonly whole: number; readonly outside: P3; readonly seat: P3; readonly at: P3; hurry: boolean; update(dt: number): boolean }
interface Way { follow?(at: P3, seated: number): void; slide?: { readonly k: number; readonly u: number } }
export interface Mine extends Ascent {
  s: Seq; way: Way | null;
  span: number;
  duty: ReturnType<typeof fireShift>;
  time: number; rush: boolean; grace: number;
  crew: Crew | null;
  waited: number; again: boolean;
  wait: P2 | null;
  called?: number;
  prior?: unknown;
}

interface Leaving { c: Character; t: number; dur: number; door: { at: V3; side: string; lx: number; lz: number }; clip: string | null; rate: number; sx: number; sy: number; sz: number; back?: { x: number; z: number } }
interface Driver { of: Car; a: unknown; climb: Leaving | null }
export interface Crew extends Ascent {
  wait: P2 | null;
  d: Driver; k: Leaving;
  land: P2;
  off: number;
  part: number;
  grip: DoorGrip | null;
  yaw: number;
  first: boolean; going: boolean; t0: number; gain: number;
  cross: number;
}

const DOWN_HIGH = 1.0, DOWN_LOW = 0.85, CLEAR = 0.45;
const GO = 0.6;
const CROSS = 0.45;
const PATIENCE = 2.2;
const BUDGET = 3.3;
const RUSH = 1.7, CHASED = 1.4, DUTY = 1.15;

const clamp = (x: number, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;

let mine: Mine | null = null;
let left: { v: Car; u: number; at: number; side: number; up: boolean; seen: unknown } | null = null;
const crews: Crew[] = [];

let easing: { m: Mine; at: number } | null = null;
export const easingNow = () => easing;
export const eased = () => { easing = null; };

export const climbing = () => !!mine || !!easing || crews.length > 0;
export const mineNow = () => mine;
export const crewsNow = (): readonly Crew[] => crews;

function footing(ctx: Ctx, v: Car, from: P2, q: P2, y: number): number | null {
  const w = spot(v, q.x, 0, q.z), f = spot(v, from.x, 0, from.z);
  if (ctx.geo?.buildingAt?.(w.x, w.z)) return null;
  const fy = ctx.physics.raycast({ x: w.x, y: y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static)?.point.y ?? y;
  if (Math.abs(fy - y) > 0.4) return null;
  const dx = w.x - f.x, dz = w.z - f.z, n = Math.hypot(dx, dz);
  if (n > 0.05) for (const up of [0.5, 1.1]) if (ctx.physics.raycast({ x: f.x, y: fy + up, z: f.z }, { x: dx / n, y: 0, z: dz / n }, n + 0.35, SOLID, v.body ?? undefined)) return null;
  return fy;
}

interface Plan { v: Car; cab: Cab; land: P2; away: P2; wait: P2; y: number; walk: number }
let plan: Plan | null = null;

const WAYS = [[1.2, -0.35], [1.25, 0.1], [1.0, -0.6], [1.0, -0.1]];
const TIGHT = [[0.85, -0.5], [0.8, -0.1], [0.7, -0.9], [0.25, -1.5], [0.1, -1.9]];

let theft: { v: Car; by: V3; side: number; walk: number; at: number } | null = null;

function arrange(ctx: Ctx, v: Car, side: number, walk: number, forced = false, ahead = false): Plan | null {
  const cab = cabOn(v, side);
  if (!cab) return null;
  const land = { x: side * (cab.flank + 0.42), z: cab.line + 0.1 };
  const wait = { x: side * (cab.flank + 0.45), z: ahead ? Math.min(cab.z0 - 0.45, land.z - 1.2) : Math.max(cab.z1 + 0.3, land.z + 1.05) };
  const edge = { x: side * (cab.flank + 0.1), z: land.z }, g = spot(v, land.x, 0, land.z);
  const y0 = ctx.physics.raycast({ x: g.x, y: v.position.y + 1, z: g.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static)?.point.y ?? v.position.y;
  if (Math.abs(y0 - v.position.y) > 0.5 || footing(ctx, v, edge, land, y0) === null || footing(ctx, v, land, wait, y0) === null) return null;
  for (const [o, b] of forced ? [...WAYS, ...TIGHT] : WAYS) {
    const away = { x: land.x + side * o, z: land.z + (ahead ? -b : b) }, y = footing(ctx, v, land, away, y0);
    if (y !== null) return { v, cab, land, away, wait, y, walk };
  }
  return null;
}

export function crewSide(ctx: Ctx, v: Car, by: V3, side: number, taken: string | undefined): number | null {
  if (coverTheftOff()) { plan = theft = null; return null; }
  plan = theft = null;
  if (!rescueCab(ctx, v)) return null;
  const P = ctx.services.player as Climber | undefined, own = Math.sign(v.cabin!.seats[0].at.x);
  if (!taken || P?.boarding === undefined || Math.abs(v.speed) > 3) return side;
  const w = wayUp(ctx, v, by);
  if (!w) return side;
  theft = { v, by: { x: by.x, y: by.y, z: by.z }, side: w.side, walk: w.walk, at: ctx.time };
  if (w.side !== own || urgency(ctx, v, false) > 1) return side;
  const cab = cabOn(v, own);
  if (!cab) return side;
  const [bx, bz] = frame(v, by.x, by.z);
  if (bx * own < cab.panel - 0.2 || bz < cab.z0 - 0.6) return side;
  plan = arrange(ctx, v, own, w.walk);
  return plan ? own : side;
}

function share(ctx: Ctx, v: Car, t: NonNullable<typeof theft>): Plan | null {
  const cab = cabOn(v, t.side);
  if (!cab) return null;
  const [bx, bz] = frame(v, t.by.x, t.by.z), ahead = bx * t.side < cab.panel - 0.2 ? bz < cab.line : bz < cab.z0 - 0.3;
  return arrange(ctx, v, t.side, t.walk, true, ahead) ?? arrange(ctx, v, t.side, t.walk, true, !ahead);
}

export function waitSpot(v: Vehicle, seat: P2, door: P2, room: Readonly<P2>, free: (q: P2) => boolean): Readonly<P2> {
  if (!crews.length) return room;
  const c = crews.find((q) => q.first && q.d.of === v && q.cab.side === Math.sign(door.x) && q.d.climb === q.k && !q.d.a);
  return c?.wait && free(c.wait) ? { x: c.wait.x - seat.x - door.x, z: c.wait.z - seat.z - door.z } : room;
}

function drop(c: Crew) {
  const i = crews.indexOf(c);
  if (i >= 0) crews.splice(i, 1);
  if (c.first) c.grip?.release();
  c.grip = null;
}

function enlist(ctx: Ctx, d: Driver, k: Leaving, cab: Cab): Crew {
  sweep();
  for (const o of [...crews]) if (o.d === d) drop(o);
  const stand = { x: k.door.lx, z: k.door.lz }, h = d.of.cabin!.seats[0].at;
  const c: Crew = { ctx, cab, body: k.c.object, up: !!k.back, u: k.back ? 0 : 1, stand, ground: k.door.at.y - d.of.position.y, across: 0, home: { x: h.x, y: h.y, z: h.z }, age: 0,
    d, k, wait: null, land: stand, off: 0, part: 1, grip: null, yaw: 0, first: false, cross: 0, going: true, t0: ctx.time ?? 0, gain: 1 };
  crews.push(c);
  return c;
}

export function crewOut(ctx: Ctx, d: Driver): boolean {
  if (coverTheftOff()) { plan = theft = null; return false; }
  let p = plan;
  const t = theft, v = d.of, k = d.climb;
  plan = theft = null;
  if (!k?.clip || k.back) return false;
  const side = Math.sign(k.door.lx);
  if (!p && t?.v === v && t.side === side) p = share(ctx, v, t);
  if (!p || p.v !== v || side !== p.cab.side) return false;
  const far = p.cab.seat.x * v.cabin!.seats[0].at.x < 0;
  if (far && !keptWay(v)?.across) keepWay(v, { side, across: true });
  const lead = far ? CROSS : 0, down = lead + (p.cab.high ? DOWN_HIGH : DOWN_LOW) * (far ? 0.8 : 1), clip = k.dur * k.rate;
  k.t = 0; k.dur = down + CLEAR; k.rate = clip / k.dur;
  k.door.lx = p.away.x; k.door.lz = p.away.z; k.door.at = { ...spot(v, p.away.x, 0, p.away.z), y: p.y };
  const c = enlist(ctx, d, k, p.cab);
  c.land = p.land; c.wait = p.wait; c.cross = lead;
  const to = Math.atan2(p.away.x - p.wait.x, p.away.z - p.wait.z);
  c.yaw = Math.abs(to) < 2 ? to * 0.75 : to; c.part = down / k.dur; c.first = true; c.going = p.walk < 0.5;
  c.gain = cameWanted(ctx) || urgency(ctx, v, false) > 0 ? CHASED : 1;
  for (const g of p.cab.leaf.grips) if (g.body === k.c.object) g.over = true;
  c.grip = v.doors.use(p.cab.leaf.seat, { entering: true, seconds: 1, clip: false, sound: false, keys: [0, 0.25, 0.7, 1], progress: () => {
    if (!c.going) return -1;
    const t = (ctx.time ?? 0) - c.t0;
    if (t > 6 || !v.alive) return 2;
    const open = 0.25 * clamp((k.t - lead * 0.5) / 0.2);
    if (mine?.crew === c) return mine.u > 0 ? (mine.u > 0.5 ? 2 : 0.5) : open;
    if (d.climb !== k || t > k.dur + 0.5) return 2;
    return open;
  } });
  return true;
}

const crewOf = (d: Driver) => (crews.length ? crews.find((q) => q.d === d && q.k === d.climb) : undefined);

export function crewPace(d: Driver, speed: number) {
  const c = crewOf(d);
  if (!c?.first) return speed;
  const P = c.ctx.services.player as Climber, age = (c.ctx.time ?? 0) - c.t0;
  if (!c.going) {
    if (age < 1.3 && (age < 0.1 || (P.boarding === 'enter' && (P.climbAt ?? 0) < -0.6))) return NaN;
    c.going = true;
  }
  return age < 0.7 && Math.abs(speed) < 3.2 ? 0 : speed;
}

export function crewRate(d: Driver, rate: number) {
  const c = crewOf(d);
  if (!c?.first) return rate;
  const P = c.ctx.services.player, age = (c.ctx.time ?? 0) - c.t0;
  if (P?.vehicle !== d.of && age > 0.2) return 2;
  return mine?.crew === c && mine.rush ? c.gain * 1.5 : c.gain;
}

export function crewMoves(ctx: Ctx, d: Driver, k: Leaving) {
  const v = d.of;
  if (v.kind !== 'firetruck' && v.kind !== 'ambulance') return;
  let c = crewOf(d);
  if (!c) {
    if ((plan?.v === v || theft?.v === v) && theft?.at === ctx.time || !k.clip || k.t < 0 || k.t > 0.2 || !rescueCab(ctx, v)) return;
    const side = Math.sign(k.door.lx), cab = cabOn(v, side);
    if (!cab || Math.abs(k.door.lx) - cab.panel > 1.3 || Math.abs(k.door.lz - cab.line) > 1.5) return;
    const far = cab.seat.x * v.cabin!.seats[0].at.x < 0;
    if (far && (k.back || k.dur <= 0)) return;
    if (far) { k.rate *= k.dur / (k.dur + 0.6); k.dur += 0.6; }
    c = enlist(ctx, d, k, cab);
    if (far && !staged(c)) for (const g of cab.leaf.grips) if (g.body === k.c.object && !g.over) {
      g.over = true;
      c.grip = v.doors.use(cab.leaf.seat, { entering: false, seconds: k.dur, clip: false, sound: false, keys: [0.12, 0.3, 0.95, 1.2], progress: () => (d.climb === k && !d.a ? Math.min(0.99, k.t / k.dur) : 1) });
    }
    if (k.back) c.stand = { x: k.door.lx + k.back.x, z: k.door.lz + k.back.z };
  }
  const t = clamp(k.t / k.dur);
  c.age = Math.max(0, k.t);
  if (c.up) c.u = t;
  else { c.u = 1 - clamp(t / c.part); c.off = c.part < 1 ? clamp((t - c.part) / (1 - c.part)) : 0;
    if (c.cross > 0) c.u = k.t < c.cross ? 1 - (1 - STEPS) * (k.t / c.cross) : STEPS * (1 - clamp((k.t - c.cross) / (c.part * k.dur - c.cross))); }
}

export function crewYaw(d: Driver, yaw: number) {
  const c = crewOf(d);
  return c?.first ? d.of.yaw + c.yaw : yaw;
}

export const staged = (c: Crew) => !c.first && jacking()?.v === c.d.of;

export function sweep() {
  for (let i = crews.length - 1; i >= 0; i--) {
    const c = crews[i];
    if (!c.d.of.alive || (c.d.climb !== c.k && mine?.crew !== c)) drop(c);
  }
}


export function beginClimb(ctx: Ctx, v: Vehicle, s: Seq, body: Object3D, way: Way | null, again: boolean, wet: boolean) {
  const prior = easing && easing.m.cab.v === v && easing.m.body === body && ctx.time - easing.at < 0.25 ? easing.m.seen : undefined;
  mine = null; easing = null;
  const was = left; left = null;
  const held = ctx.services.player?.mode === 'locked';
  if (wet || !ownCab(ctx, v) || (held && !(again && was?.v === v && backingOut(v))) || (s.entering && jacking()?.v === v)) return;
  const cab = cabOn(v, s.side);
  if (!cab) return;
  const h = v.cabin!.seats[0].at, far = cab.seat.x * h.x < 0;
  if (far !== !!way?.follow) return;
  const o = s.outside, span = clamp(s.length / s.whole, 0.3, 1);
  const crew = s.entering ? crews.find((c) => c.first && c.d.of === v && c.cab.side === s.side && c.d.climb === c.k && !c.d.a) ?? null : null;
  const p0 = Math.max(0, s.progress);
  let u = s.entering ? clamp(p0 / span) : 1 - clamp(p0 / span);
  const turned = again && was && was.v === v && was.side === s.side && was.up !== s.entering && was.at === ctx.time;
  if (turned) u = was.u;
  if (again && s.phase === 'clip') { const want = progressAt(u, s.entering, span); if (want > p0) s.update((want - p0) * s.whole); }
  const duty = fireShift(ctx, v);
  const chased = crew ? crew.gain > 1 : held || (ctx.services.police?.level ?? 0) > 0 || !!duty?.arrived;
  mine = { ctx, cab, body, up: s.entering, u, stand: { x: o.x, z: o.z }, ground: o.y, across: 0, home: { x: h.x, y: h.y, z: h.z }, age: 0,
    s, way: far ? way : null, span, duty, time: climbTime(cab, s.entering) * (crew ? 0.85 : 1) / (chased ? CHASED : duty ? DUTY : 1) + (far && !s.entering ? 0.5 : 0),
    rush: false, grace: Math.abs(ctx.input?.axis?.('back', 'forward') ?? 0) > 0.1 ? 0.4 : 0,
    crew, waited: 0, again: !!turned, wait: crew?.wait ?? null };
  if (turned) mine.seen = was.seen;
  else if (s.entering && !again && s.phase === 'clip') mine.prior = prior;
  if (crew) mine.time += 0.15;
}

const progressAt = (u: number, up: boolean, span: number) => clamp((up ? u : 1 - u) * span, 0, span - 0.01);

export function climbStep(s: Seq, dt: number) {
  const m = mine;
  if (!m || m.s !== s) return dt;
  m.age += dt;
  if (s.phase === 'walk') return dt;
  if (s.phase !== 'clip') return dt;
  if (m.grace > 0) m.grace = s.hurry ? m.grace - dt : 0;
  else if (s.hurry) m.rush = true;
  if (m.duty && m.up && (m.duty.spraying || m.ctx.input?.held?.('interact') || m.ctx.input?.held?.('attack'))) m.rush = true;
  const slide = m.way?.slide;
  if (slide && m.u >= 1) { s.hurry = m.rush; return m.crew ? dt * 1.25 : dt; }
  s.hurry = false;
  const c = m.crew;
  if (c && m.u === 0) {
    const spare = BUDGET - m.age - (slide ? 0.45 : 0);
    if (m.waited < PATIENCE && spare > 0.8 && c.d.climb === c.k && !c.d.a && c.off < GO) { m.waited += dt; return 0; }
    m.time = clamp(spare, Math.min(m.time, 0.8), m.time);
  }
  const by = (dt * (m.rush ? Math.min(RUSH, Math.max(1.2, m.time / 0.75)) : 1)) / m.time;
  m.u = clamp(m.u + (m.up ? by : -by));
  if (m.up ? m.u >= 1 : m.u <= 0) return Math.max(dt, (m.span - s.progress) * s.whole + 0.02);
  return Math.max(0, (progressAt(m.u, m.up, m.span) - s.progress) * s.whole);
}

export const leadsClimb = (v: Vehicle) => mine?.cab.v === v;

export function placed(s: Seq) {
  const m = mine;
  if (!m || m.s !== s) return;
  const leaf: Leaf = m.cab.leaf;
  if (m.way) m.across = m.way.slide ? -m.way.slide.k * (m.cab.seat.x - m.home.x) : 0;
  if (m.way?.slide && m.way.slide.u > 0) return;
  for (const g of leaf.grips) {
    if (g.over || g.body || !g.progress) continue;
    const len = Math.max(0.5, g.len), late = m.crew ? 0.01 : -0.2 / len;
    g.keys[0] = m.up ? late : m.way ? 0.1 : 0; g.keys[1] = m.up ? 0.2 : m.way ? 0.3 : 0.2; g.keys[2] = 1; g.keys[3] = 1 + 0.36 / len;
  }
}

export function waitingAt(v: Vehicle): (V3 & { yaw: number }) | undefined {
  const m = mine;
  if (!m || m.cab.v !== v || !m.up || !m.wait || m.u > 0 || m.s.phase !== 'clip') return undefined;
  const d = m.drawn ?? { ...m.wait, yaw: 0 };
  m.called = m.ctx.time;
  return { ...spot(v, d.x, m.ground, d.z), yaw: v.yaw + d.yaw };
}

export function endClimb(s: Seq) {
  const m = mine;
  if (!m || m.s !== s) return;
  mine = null;
  if (((!m.up && s.phase !== 'clip') || m.called === m.ctx.time) && m.seen) easing = { m, at: m.ctx.time };
  if (s.phase === 'clip') left = { v: m.cab.v, u: m.u, at: m.ctx.time, side: s.side, up: m.up, seen: m.seen };
  if (m.crew) { m.crew.grip?.release(); m.crew.grip = null; }
}
