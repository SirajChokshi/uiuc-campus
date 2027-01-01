
import { stepRound } from '../entry-hands/clearway.ts';
import { slid } from '../entry-hands/slider.ts';
import { idleArms } from '../../characters/entry-cover/arms.ts';
import { frontTorn } from '../entry-cover/torn.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { Quaternion, Vector3, type Object3D } from 'three/webgpu';
import { SEATS, type Baked } from '../../characters/anims.ts';
import type { Anim } from '../../characters/api.ts';
import { depth, reflect, restore, type Seated } from '../../characters/cabinfit/fit.ts';
import type { CabinSpace } from '../../characters/cabinfit/types.ts';
import { arm, bend, bump, clamp, ease, facing, hipsAt, keys, look, mix, place, spin, step, swing, torso, toward, turned, wrap } from '../../characters/climb/jack/stage.ts';
import type { Animator } from '../../characters/motion.ts';
import { CHEST, HEAD, HIPS, NECK, Rig, SPINE, clav, foot, fore, hand, sx, thigh, upper } from '../../characters/rig.ts';
import type { PlayerService } from '../../player/api.ts';
import { besideDriver } from '../bugseat/passengers.ts';
import { waits } from '../entry-cover/reach.ts';
import type { DoorGrip } from '../dooranim/api.ts';
import type { DoorPlan } from '../dooranim/layout.ts';
import { frame, spot as world } from '../roadlife/state.ts';
import type { Car } from '../vehicle.ts';
import type { JackView } from './api.ts';
import type { Posed } from './pose.ts';
import { coverTheftOff } from '../peaceful-cover/off.ts';

type P3 = { x: number; y: number; z: number };
type P2 = { x: number; z: number };
type Leaf = NonNullable<ReturnType<Car['doors']['of']>>;
type Thief = PlayerService & { boarding?: 'enter' | 'exit' | null; climbSide?: number };

export interface Lent {
  view: JackView; leaf: Leaf; from0: P2; fit: Seated | null; thiefFit: Seated | null; space: CabinSpace | null;
  pt: number; over: boolean; held: boolean;
  seat: P3; land: P2; ground: number; wait?: boolean; out?: number; k: { door: { at: P3; lx: number; lz: number } };
}

const DONE = 2.1, SEATED = 2.4;
const IN = 2.3;
const Y = { rise: 0.3, stand: 0.98, stop: 2.0, enter: 1.45 };
const S = { hit: 0.505, out: 0.98, home: 1.62 };
const END = { out: 1.6, back: 0.3 }, ACROSS = 0.75, CONTACT = 0.4;
const RATE = 1.1, SLIDE = 0.85;
const BEND = 0.5, DRAW = 0.18;
const GAP = 0.62;
const SETTLE = 0.4;
const REACH = 2.2;

interface Spot { x: number; z: number; yaw: number }
interface Show {
  k: Lent; push: boolean; body: Object3D | null;
  far: Leaf | null; farX: number; grip: DoorGrip | null;
  led: boolean | null;
  from: Spot | null; leave: Spot | null; path: Float32Array | null;
  post: P2 | null; wait: P2 | null;
  fits: boolean;
  mark: Vector3; marked: boolean; taken: boolean;
  gaze?: { turn: number; t: number };
  yaw: number | null;
}
const shows = new WeakMap<JackView, Show>();

function farDoor(v: Car, by: P3): { leaf: Leaf; x: number } | null {
  const cab = v.cabin, d = cab?.seats[0];
  if (!cab || !d || d.yaw || besideDriver(v)) return null;
  const sd = Math.sign(d.at.x), other = cab.seats.find((s) => s.index > 0 && !s.rear && !s.yaw && s.at.x * sd < -0.2 && Math.abs(s.at.z - d.at.z) < 0.4);
  if (other) {
    if (other.door?.own === false || other.side === (sd < 0 ? 'left' : 'right')) return null;
    const free = cab.pick('companion');
    if (!free || free.index > other.index) return null;
  }
  const x = other ? other.at.x : -d.at.x, leaf = v.doors.of({ x, z: d.at.z });
  if (!leaf || leaf.plan.slide || leaf.plan.side !== -sd || Math.abs(leaf.plan.seat[2] - d.at.z) > 0.6) return null;
  const [lx, lz] = frame(v, by.x, by.z), p = leaf.plan;
  if (lx * p.side < p.x - 0.2 || Math.hypot(lx - p.side * (p.x + 0.6), lz - (p.z0 + p.z1) / 2) > REACH) return null;
  return { leaf, x };
}

export const canPush = (v: Car, by: P3) => !coverTheftOff() && !!farDoor(v, by);

const SOLID = GROUP.static | GROUP.prop | GROUP.vehicle;
function blocked(ctx: Ctx, v: Car, a: P2, b: P2, y: number, more: number) {
  const A = world(v, a.x, 0, a.z), B = world(v, b.x, 0, b.z), dx = B.x - A.x, dz = B.z - A.z, n = Math.hypot(dx, dz);
  return n > 0.01 && !!ctx.physics.raycast({ x: A.x, y, z: A.z }, { x: dx / n, y: 0, z: dz / n }, n + more, SOLID, v.body ?? undefined);
}

function room(ctx: Ctx, v: Car, from: P2, at: P2, y: number) {
  const w = world(v, at.x, 0, at.z);
  if (ctx.geo.buildingAt(w.x, w.z)) return null;
  const fy = ctx.physics.raycast({ x: w.x, y: y + 1, z: w.z }, { x: 0, y: -1, z: 0 }, 2, GROUP.ground | GROUP.static)?.point.y ?? y;
  if (Math.abs(fy - y) > 0.35) return null;
  if (blocked(ctx, v, from, at, fy + 1, 0.35) || blocked(ctx, v, from, at, fy + 0.5, 0.3)) return null;
  if (blocked(ctx, v, at, { x: at.x, z: at.z + 0.3 }, fy + 1, 0) || blocked(ctx, v, at, { x: at.x, z: at.z - 0.3 }, fy + 1, 0)) return null;
  return fy;
}

function landAt(k: Lent, at: P2) {
  const { ctx, v, side } = k.view, d = k.k.door, y = room(ctx, v, { x: side * (k.leaf.plan.x + 0.15), z: k.from0.z }, at, d.at.y);
  if (y === null) return false;
  const w = world(v, at.x, 0, at.z);
  k.land.x = d.lx = at.x; k.land.z = d.lz = at.z; k.ground = y - v.position.y;
  d.at.x = w.x; d.at.y = y; d.at.z = w.z;
  return true;
}

function offWay(p: P2, a: P2, b: P2) {
  const dx = b.x - a.x, dz = b.z - a.z, k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1));
  return Math.hypot(p.x - a.x - dx * k, p.z - a.z - dz * k);
}

function waiting(k: Lent): P2 {
  const { ctx, v, side } = k.view, p = k.leaf.plan, o = p.x + 0.45 + (k.out ?? 0), y = k.k.door.at.y;
  const from = { x: side * o, z: p.z1 + 0.3 }, start = { x: side * (p.x + 0.5), z: k.seat.z + 0.2 };
  let best: P2 = { x: side * (p.x + 0.35 + (k.out ?? 0)), z: p.z1 + 0.6 }, most = offWay(best, start, k.land);
  for (const [back, out] of [[0.9, 0], [1.1, 0], [1.3, 0], [0.9, 0.3], [0.7, 0], [0.7, 0.4]]) {
    const at = { x: side * (o + out), z: Math.max(p.z1, k.seat.z + 0.3) + back }, gap = offWay(at, start, k.land);
    if (gap <= most || room(ctx, v, from, at, y) === null) continue;
    if (gap >= 0.8) return at;
    best = at; most = gap;
  }
  return best;
}

export function lend(k: Lent, by: P3) {
  if (coverTheftOff()) return;
  const style = k.view.plan.style;
  if (style !== 'yield' && style !== 'pushed') return;
  const { v, side, ctx } = k.view;
  const far = style === 'pushed' ? farDoor(v, by) : null;
  if (style === 'pushed' && !far) return;
  const s: Show = { k, yaw: null, push: !!far, body: null, far: far?.leaf ?? null, farX: far?.x ?? 0, grip: null, led: null, from: null, post: null, wait: null, fits: false, leave: null, path: null, mark: new Vector3(), marked: false, taken: false };
  shows.set(k.view, s);
  if (far && waits(ctx, v, far.leaf.plan, by)) {
    const [x, z] = frame(v, by.x, by.z), p = far.leaf.plan;
    if (Math.hypot(x - p.side * (p.x + 0.6), z - k.seat.z) > 1.3) k.wait = true;
  }
  if (far && stepRound(k.view, v, far.leaf.plan, by, far.x, k.seat.z)) k.wait = true;
  if (ctx.services.characters?.clipInfo?.((far ? 'jack_pushed' : 'jack_yield') as Anim)) {
    const at = { x: side * Math.max(k.seat.x * side + END.out, k.leaf.plan.x + 0.95), z: k.seat.z + END.back };
    s.fits = s.taken = landAt(k, at) || Math.hypot(at.x - k.land.x, at.z - k.land.z) <= BEND;
  }
  if (far) return;
  const f = k.from0;
  if (!s.fits && k.land.z - f.z > 0.6) for (const d of [1.3, 1.1]) if (landAt(k, { x: f.x + side * d, z: f.z + 0.1 })) break;
  s.wait = waiting(k);
}

export function lends(j: JackView, body: Object3D) {
  const s = shows.get(j);
  if (s) s.body = body;
  return !!s;
}

export function pushDoor(j: JackView, t: number) {
  const s = shows.get(j);
  if (!s?.push) return null;
  const a = s.led === false ? 0.1 : S.hit - 0.18, b = s.taken ? 1.95 : 1.75;
  return t < a ? -1 : t >= b ? 2 : t < a + 0.16 ? 0.25 * ((t - a) / 0.16) : t < b - 0.32 ? 0.5 : 0.7 + 0.29 * ((t - (b - 0.32)) / 0.32);
}

export const takeYaw = (j: JackView, yaw: number) => shows.get(j)?.yaw ?? yaw;

export function cue(j: JackView, driver: boolean, was: string | undefined) {
  const s = shows.get(j);
  if (!s) return was;
  if (s.push) return driver ? (j.struggle > 0.2 ? 'jack_angry' : j.t < S.hit ? 'startle' : was) : j.t < S.out + 0.2 ? 'shove' : undefined;
  return driver ? 'jack_fear' : j.t < enterAt(s) ? 'angry' : undefined;
}


const V = () => new Vector3();
const p0 = V(), p1 = V(), p2 = V(), pole = V(), palm = V(), tgt = V();
const feet = [V(), V()], soles = [new Quaternion(), new Quaternion()];
let A: Rig, B: Rig, C: Rig, D: Rig, M: Rig;
let sh: Show, q: Posed, sd: number;

const u = (m: number) => m / q.s;
const X = (o: number) => (sd * o) / q.s;
const homeYaw = () => sh.yaw ?? toward(-q.land.x, q.seat.z - q.land.z);
const enterAt = (s = sh) => (s.taken ? 1.6 : Y.enter);

function seated(r: Rig, f: Seated | null) {
  if (f) {
    restore(r, f);
    r.root.add(r.rest[0]); r.root.y -= SEATS.drive; r.root.multiplyScalar(f.k / q.s);
    r.root.add(p0.set(u(q.seat.x), u(q.seat.y), u(q.seat.z))).sub(r.rest[0]);
    return r.fk();
  }
  r.read(q.poses, q.a.clip('drive')!.start);
  return place(r, u(q.seat.x), u(q.seat.y - SEATS.drive), u(q.seat.z));
}

function clipAt(r: Rig, c: Baked, k: number, mirror = false, poses = q.poses) {
  const row = c.start + clamp(k) * c.frames;
  return mirror ? reflect(M.read(poses, row), r) : r.read(poses, row).fk();
}

function duck(r: Rig) {
  const c = sh.k.space;
  if (!c || c.open) return;
  const H = r.at[HEAD], inside = 1 - ease(q.door.x - 0.3, q.door.x + 0.05, Math.abs(H.x * q.s));
  if (inside <= 0) return;
  const roof = depth(c.top, 0, 0.1);
  if (!Number.isFinite(roof)) return;
  const by = clamp((H.y + 0.18) * q.s - (q.seat.y + roof), 0, 0.3) * inside;
  if (by > 0.002) { r.root.y -= by / q.s; r.fk(); }
}

function climbOf(a: Animator, name: 'car_enter' | 'car_exit') {
  const base = a.clip(name);
  if (!base) return base;
  const kept = name === 'car_exit' ? a.clip('car_exit_passenger') : undefined;
  if (kept?.clip.door && kept.frames === base.frames) return kept;
  const y = q.seat.y, h = q.j.v.size.y, style = y > 0.8 ? 'tall' : h < 1.4 || h - y < 0.85 ? 'low' : '';
  const v = style ? a.clip(`${name}_${style}`) : undefined;
  return v?.clip.door && v.frames === base.frames ? v : base;
}

const travel = new WeakMap<Baked, Float32Array>();
function shareAt(c: Baked, o: number, leaving: boolean) {
  let m = travel.get(c);
  if (!m) {
    m = new Float32Array(c.frames + 1);
    const d = Math.abs(c.clip.door![0]);
    for (let i = 0; i <= c.frames; i++) {
      const k = Math.abs(M.read(q.poses, c.start + i).at[HIPS].x) / d;
      m[i] = leaving ? Math.max(i ? m[i - 1] : 0, k) : Math.min(i ? m[i - 1] : 1, k);
    }
    travel.set(c, m);
  }
  const sign = leaving ? 1 : -1;
  if (sign * (o - m[0]) <= 0) return 0;
  for (let i = 1; i <= c.frames; i++) if (sign * (m[i] - o) >= 0) return (i - 1 + (o - m[i - 1]) / (m[i] - m[i - 1] || 1)) / c.frames;
  return 1;
}

function doorClip(r: Rig, c: Baked, k: number, x0: number, side: number, toX: number, toZ: number, reach = 1) {
  const d = c.clip.door!;
  clipAt(r, c, k, Math.sign(d[0]) !== side);
  if (c.clip.name === 'car_enter' && frontTorn(q.j.v, side)) idleArms(r, c, k, Math.sign(d[0]) !== side);
  const ox = u(x0), oz = u(q.seat.z), oy = u(q.seat.y - SEATS.drive);
  const out = clamp(Math.abs(r.at[HIPS].x) / Math.abs(d[0])), w = Math.min(1, out / reach);
  const cx = u(toX) - (ox + side * Math.abs(d[0]) * reach), cz = u(toZ) - (oz + d[2] * reach);
  return place(r, ox + cx * w, mix(oy, u(q.ground), ease(0.1, 0.6, out)), oz + cz * w);
}

const heights = new WeakMap<Baked, number>();
function standY() {
  const c = q.a.standing();
  let h = heights.get(c);
  if (h === undefined) heights.set(c, (h = M.read(q.poses, c.start).at[HIPS].y));
  return u(q.ground) + h;
}

function upright(r: Rig, x: number, y: number, z: number, yaw: number, lean: number, twist = 0, tilt = 0) {
  r.read(q.poses, q.a.standing().start);
  for (const i of [HIPS, SPINE, CHEST, NECK, HEAD, clav(0), clav(1)]) r.local[i].identity();
  hipsAt(r, x, y, z);
  spin(r, yaw);
  bend(r, HIPS, lean * 0.45, 0, tilt * 0.4);
  torso(r, lean * 0.55, twist, tilt * 0.6);
  look(r, -lean * 0.6);
  return r.fk();
}

function off(r: Rig, out: Vector3, x: number, y: number, z: number) {
  return turned(out, x, y, z, facing(r, CHEST)).add(r.at[CHEST]);
}

function handsUp(r: Rig, w: number, low: number, t: number) {
  if (w <= 0.002) return;
  const yaw = facing(r, CHEST), shake = Math.sin(t * 30) * 0.008;
  for (let s = 0; s < 2; s++) {
    off(r, tgt, sx(s) * mix(0.36, 0.3, low), mix(0.42, 0.24, low) + shake * sx(s), mix(-0.16, -0.24, low));
    arm(r, s, w, tgt, turned(pole, sx(s) * 1, -0.7, 0.1, yaw), -0.3, turned(palm, 0, 0, -1, yaw));
  }
}

function lookAt(r: Rig, x: number, z: number, w: number, most = 1.1) {
  if (w <= 0.002) return;
  const H = r.at[HEAD];
  look(r, 0, clamp(wrap(toward(x - H.x, z - H.z) - facing(r, HEAD)), -most, most) * w);
  r.fk();
}

function watch(r: Rig, x: number, z: number, w: number, t: number) {
  if (w <= 0.002) return;
  const H = r.at[HEAD], d = sd * wrap(toward(x - H.x, z - H.z) - facing(r, HEAD));
  const want = sd * clamp(d < -1.2 ? d + 2 * Math.PI : d, -0.9, 0.9), g = (sh.gaze ??= { turn: want, t });
  const most = 5 * Math.max(0, t - g.t);
  g.turn += clamp(want - g.turn, -most, most); g.t = t;
  look(r, 0, g.turn * w);
  r.fk();
}

function walk(r: Rig, t: number, t0: number, t1: number, n: number, at: (t: number, o: Spot) => Spot, first = 0, lift = 0.07) {
  const span = (t1 - t0) / n, g = u(q.ground) + r.rest[foot(0)].y;
  const plant = (s: number, when: number, o: Vector3) => {
    const c = at(when, spot);
    turned(o, sx(s) * 0.12, 0, 0, c.yaw); o.x += c.x; o.z += c.z; o.y = g;
    return c.yaw - sx(s) * 0.1;
  };
  for (let s = 0; s < 2; s++) {
    let i = s === first ? 0 : 1;
    while (i + 2 < n && t >= t0 + (i + 1) * span) i++;
    const land = (k: number) => (k >= n - 2 ? t1 : Math.min(t1, t0 + (k + 1.6) * span));
    const y0 = plant(s, i < 2 ? t0 : land(i - 2), p1), y1 = plant(s, land(i), p2);
    const w = ease(t0 + i * span, t0 + (i + 1) * span, t);
    feet[s].lerpVectors(p1, p2, w); feet[s].y += Math.sin(Math.PI * w) * lift;
    step(r, s, 1, feet[s], y0 + wrap(y1 - y0) * w, -0.25 * Math.sin(Math.PI * w));
  }
}
const spot: Spot = { x: 0, z: 0, yaw: 0 }, here: Spot = { x: 0, z: 0, yaw: 0 };

function finish(r: Rig, t: number) {
  const w = ease(DONE - 0.28, DONE, t);
  if (w <= 0) return;
  place(B.read(q.poses, q.a.standing().start), u(q.land.x), u(q.ground), u(q.land.z), homeYaw());
  r.blend(B, w).fk();
}

function mark(r: Rig) {
  const inner = sd < 0 ? 1 : 0, near = 1 - inner;
  sh.mark.copy(r.at[upper(inner)]).lerp(r.at[fore(inner)], 0.35).multiplyScalar(q.s);
  sh.marked = true;
  const a = r.at[upper(near)], b = r.at[fore(near)], c = r.at[CHEST];
  q.shoulder.x = mix(a.x, b.x, 0.6) * q.s; q.shoulder.y = mix(a.y, b.y, 0.6) * q.s; q.shoulder.z = mix(a.z, b.z, 0.6) * q.s;
  q.chest.x = c.x * q.s; q.chest.y = c.y * q.s; q.chest.z = c.z * q.s;
  sh.k.held = true;
}


interface Take { x0: number; y0: number; z0: number; x1: number; z1: number; gone: Float32Array }
const takes = new WeakMap<Baked, Take>();
function measure(c: Baked) {
  let m = takes.get(c);
  if (m) return m;
  const H = M.read(q.poses, c.start).at[HIPS], x0 = H.x, y0 = H.y, z0 = H.z;
  M.read(q.poses, c.start + c.frames);
  const x1 = H.x, z1 = H.z, len = Math.hypot(x1 - x0, z1 - z0) || 1, gone = new Float32Array(c.frames + 1);
  for (let i = 0; i <= c.frames; i++) {
    M.read(q.poses, c.start + i);
    gone[i] = Math.max(i ? gone[i - 1] : 0, clamp(((H.x - x0) * (x1 - x0) + (H.z - z0) * (z1 - z0)) / (len * len)));
  }
  takes.set(c, (m = { x0, y0, z0, x1, z1, gone }));
  return m;
}

function driverTake(name: string) {
  const c = sh.fits ? q.a.clip(name) : undefined;
  if (!c || c.frames < 2) return null;
  const m = measure(c);
  return m.x0 - m.x1 > 0.5 ? c : null;
}

const pairAt = (t: number) => (t < S.hit ? (CONTACT * t) / S.hit : CONTACT + (t - S.hit) / RATE);

function playTake(r: Rig, c: Baked, sec: number) {
  const m = measure(c), f = -sd;
  if (sh.yaw === null) sh.yaw = facing(clipAt(r, c, 1, sd > 0));
  clipAt(r, c, sec / c.clip.dur, sd > 0);
  const out = -r.at[HIPS].x * f, late = ease(0.7, Math.max(0.8, -m.x1), out);
  const cx = u(q.land.x - q.seat.x) - f * m.x1, cz = u(q.land.z - q.seat.z) - m.z1;
  place(r, u(q.seat.x) + cx * late, mix(u(q.seat.y - SEATS.drive), u(q.ground), ease(0.1, 0.6, out)), u(q.seat.z) + cz * late);
  duck(r);
  return r;
}

function pair() {
  const a = q.a.clip('jack_push');
  return a && a.frames > 1 && measure(a).x0 > 0.4 && driverTake('jack_pushed') ? a : null;
}


const stood = () => ({ x: sd * (q.door.x + 0.55), z: q.seat.z + 0.22 });

const yieldAt = (t: number) => keys(t, [0.04, 0, 0.95, 0.55, DONE - 0.08, 1]);

function yieldDriver(r: Rig, t: number) {
  const take = driverTake('jack_yield');
  seated(A, sh.k.fit);
  if (take) {
    sh.taken = true;
    r.copy(A).blend(playTake(C, take, yieldAt(t) * take.clip.dur), ease(0.02, 0.2, t)).fk();
    return;
  }
  const wait = sh.wait!;
  const give = ease(0.04, 0.24, t);
  torso(A, -0.05 * give, -sd * 0.2 * give);
  A.fk();
  lookAt(A, u(sd * (q.door.x + 0.5)), u(q.door.z1 + 0.4), give);
  handsUp(A, ease(0.1, 0.3, t), 1, t);
  r.copy(A).fk();
  if (t <= Y.rise) return;

  const exit = climbOf(q.a, 'car_exit')!, to = stood();
  const leave = (o: Rig, at: number) => {
    const k = clamp((at - Y.rise) / (Y.stand - Y.rise));
    doorClip(o, exit, shareAt(exit, mix(0.02, 0.8, k * k * (2.2 - 1.2 * k) * 0.5 + k * 0.5), true), q.seat.x, sd, to.x, to.z, 0.8);
    spin(o, wrap(sd * 1.25 - facing(o)) * 0.8 * ease(0.1, 0.9, k));
    o.fk();
    duck(o);
    return o;
  };
  r.blend(leave(C, t), ease(Y.rise, Y.rise + 0.22, t)).fk();

  const b0 = Y.stand - 0.12;
  if (t > b0) {
    if (!sh.leave) { const o = leave(B, b0); sh.leave = { x: o.at[HIPS].x * q.s, z: o.at[HIPS].z * q.s, yaw: facing(o) }; }
    const L = sh.leave, home = homeYaw();
    const at = (w: number, o: Spot) => {
      const k = clamp((w - b0) / (Y.stop - b0)), e = k * k * (3 - 2 * k) * 0.6 + k * 0.4;
      o.x = u(mix(L.x, q.land.x, e)); o.z = u(mix(L.z, q.land.z, e));
      o.yaw = L.yaw + wrap(home - L.yaw) * ease(0, 0.45, k);
      return o;
    };
    const k = clamp((t - b0) / (Y.stop - b0)), c = at(t, here), go = bump(0, 0.2, 0.75, 1, k);
    upright(C, c.x, standY() - 0.07 * go - 0.015 * Math.cos(k * Math.PI * 10) * go, c.z, c.yaw, -0.08 * go, 0.1 * Math.sin(k * Math.PI * 5) * go);
    walk(C, t, b0, Y.stop, Math.round(clamp(Math.hypot(q.land.x - L.x, q.land.z - L.z) / 0.35, 3, 5)), at, sd < 0 ? 0 : 1);
    r.blend(C, ease(b0, b0 + 0.24, t)).fk();
  }
  const inside = 1 - ease(q.door.x - 0.1, q.door.x + 0.35, r.at[HIPS].x * q.s * sd);
  watch(r, u(wait.x), u(wait.z), bump(Y.rise + 0.1, Y.rise + 0.5, 1.5, 1.9, t) * 0.8, t);
  handsUp(r, 1 - ease(DONE - 0.4, DONE - 0.05, t), inside, t);
  finish(r, t);
}

export function settle(r: Rig, j: JackView, a: Animator, poses: Float32Array, s: number, t: number) {
  const o = shows.get(j);
  if (!o || o.yaw === null || t >= SETTLE || !C) return false;
  const take = a.clip(o.push ? 'jack_pushed' : 'jack_yield');
  if (!take) return false;
  const m = measure(take), f = -j.side, at = o.k.k.door.at, [x, z] = frame(j.v, at.x, at.z);
  clipAt(C, take, 1, j.side > 0, poses);
  place(C, x / s - f * m.x1, (at.y - j.v.position.y) / s, z / s - m.z1);
  r.blend(C, 1 - ease(0, SETTLE, t)).fk();
  return true;
}

function swung(p: DoorPlan, open: number, x: number, z: number) {
  if (p.slide) return slid(p, open, x, z, { x, z });
  const a = p.side * Math.abs(p.angle) * open, c = Math.cos(a), n = Math.sin(a), dx = x - p.hx, dz = z - p.hz;
  return { x: p.hx + c * dx + n * dz, z: p.hz - n * dx + c * dz };
}

function yieldThief(r: Rig, t: number) {
  const p = q.door, F = sh.from!, wait = sh.wait!, enter = climbOf(q.a, 'car_enter')!, edge = p.x + (sh.k.out ?? 0);
  const into = { x: sd * (p.x + (sh.taken ? 0.32 : 0.38)), z: q.seat.z + 0.45 };
  const near = Math.hypot(F.x - sd * (edge + 0.5), F.z - p.z1 - 0.35);
  const door = (sh.post ??= near < 0.45 && Math.abs(F.x) > edge + 0.3 ? { x: F.x, z: Math.max(F.z, p.z1 + 0.2) } : { x: sd * (edge + 0.5), z: p.z1 + 0.35 });
  const aim = toward(q.seat.x - door.x, q.seat.z - door.z), watch = toward(sd * (p.x + 1.1) - wait.x, q.seat.z + 0.2 - wait.z);
  const go = toward(q.seat.x - into.x, q.seat.z - into.z) * 0.8;
  const up = clamp(0.2 + near * 0.1, 0.22, 0.32), back0 = 0.34, back1 = 0.8, on0 = enterAt() - 0.5, on1 = enterAt() + 0.04;
  const at = (w: number, o: Spot) => {
    const a = ease(0, up, w), b = ease(back0, back1, w), c = 0.5 * ease(on0, on1, w) + 0.5 * clamp((w - on0) / (on1 - on0));
    o.x = u(mix(mix(mix(F.x, door.x, a), wait.x, b), into.x, c));
    o.z = u(mix(mix(mix(F.z, door.z, a), wait.z, b), into.z, c));
    let y = F.yaw + wrap(aim - F.yaw) * a;
    y += wrap(watch - y) * b;
    o.yaw = y + wrap(go - y) * c;
    return o;
  };
  const c = at(t, here);
  const lean = keys(t, [0, 0.04, 0.2, 0.2, back0, 0.16, 0.55, -0.06, back1, 0.02, on0, 0.04, on1, 0.14]);
  const low = keys(t, [0, 0, 0.2, 0.05, 0.55, 0.06, back1, 0.03, on1, 0.05]);
  const o = upright(A, c.x, standY() - low, c.z, c.yaw, lean);
  const lead = sd < 0 ? 0 : 1;
  if (t < back0) walk(o, t, 0, up + 0.02, 2, at, 1 - lead, near < 0.1 ? 0 : 0.06);
  else if (t < on0) walk(o, t, back0, back1, 3, at, lead);
  else walk(o, t, on0, on1, 3, at, 1 - lead);

  const outer = lead, inner = 1 - lead, L = sh.k.leaf, H = swung(p, L.open, L.handle.x + sd * 0.05, L.handle.z);
  tgt.set(u(H.x), u(L.handle.y), u(H.z));
  if (!frontTorn(q.j.v, sd)) arm(o, outer, bump(-0.05, 0.05, 0.2, 0.32, t), tgt, turned(pole, sx(outer) * 0.6, -1, 0.3, c.yaw), 0.8);
  const wave = ease(0.36, 0.62, t);
  off(o, tgt, sx(outer) * mix(0.08, 0.42, wave), mix(0.14, 0.06, wave), mix(-0.46, -0.32, wave));
  arm(o, outer, bump(0.24, 0.36, 0.85, 1.1, t), tgt, turned(pole, sx(outer) * 0.7, -1, 0.2, c.yaw), 0.1);
  swing(o, inner, bump(0.4, 0.6, on0, on1, t), 0.25, 0.18, 0.5, 0.2, 0.6);
  if (sh.marked) lookAt(o, u(q.chest.x), u(q.chest.z), bump(0.1, 0.3, on0, on1, t), 0.9);
  o.fk();

  const k = clamp((t - enterAt() + 0.12) / (IN - enterAt() + 0.12));
  if (k > 0) {
    doorClip(C, enter, Math.min(0.82, shareAt(enter, 1 - 0.98 * k * (1.4 - 0.4 * k), false)), q.seat.x, sd, into.x, into.z);
    C.blend(seated(D, sh.k.thiefFit ?? sh.k.fit), ease(0.6, 1, k)).fk();
    duck(C);
    o.blend(C, ease(0, 0.3, k)).fk();
  }
  const w = ease(0, 0.1, t);
  if (w < 1) r.blend(o, w).fk(); else r.copy(o).fk();
}


const lead = () => (sh.led === false ? 0.3 : 0);

function pushLeave(o: Rig, t: number) {
  const exit = climbOf(q.a, 'car_exit')!, to = sh.k.from0;
  const k = keys(t, [S.hit, 0.02, S.hit + 0.12, 0.16, S.hit + 0.27, 0.38, S.out, 0.6, S.out + 0.2, 0.72]);
  doorClip(o, exit, shareAt(exit, k, true), q.seat.x, sd, to.x, to.z, 0.62);
  spin(o, wrap(sd * 1.2 - facing(o)) * 0.7 * ease(S.hit, S.out, t));
  return o.fk();
}

function pushDriver(r: Rig, t0: number) {
  const t = t0 + lead() * (1 - clamp(t0 / DONE));
  seated(A, sh.k.fit);
  const take = driverTake('jack_pushed');
  if (take) {
    sh.taken = true;
    r.copy(A).blend(playTake(C, take, pairAt(t)), ease(0, 0.2, t)).fk();
    brace(r);
    return;
  }
  const see = ease(0.05, 0.25, t), shy = ease(S.hit - 0.2, S.hit, t);
  torso(A, -0.05 * see, sd * 0.35 * see, sd * 0.12 * shy);
  look(A, 0, sd * 0.9 * see);
  A.fk();
  const inner = sd < 0 ? 1 : 0;
  swing(A, inner, shy * 0.8, 0.9, 0.3, 1.6, 0.4, 0.1);
  r.copy(A).fk();
  if (t <= S.hit) { brace(r); return; }

  pushLeave(C, t);
  duck(C);
  r.blend(C, ease(S.hit, S.hit + 0.18, t)).fk();
  brace(r);
  const hit = bump(S.hit, S.hit + 0.12, S.hit + 0.25, S.out + 0.1, t);
  const yaw = facing(r), out = turned(p0, sd, 0, 0, -yaw);
  torso(r, -out.z * 0.4 * hit, 0, out.x * 0.45 * hit);
  look(r, -out.z * 0.2 * hit, 0, out.x * 0.3 * hit);
  r.fk();
  swing(r, inner, hit * 0.8, 1.0, 0.5, 0.5, 0.2, 0.1);
  swing(r, 1 - inner, hit * 0.7, 0.4, 0.7, 0.4, 0.2, 0.1);
  duck(r);
  reel(r, t, S.out - 0.1, DONE - 0.05);
  finish(r, t0);
}

const rock = () => (0.05 - 0.07 * q.j.sway) * q.j.struggle;

function brace(r: Rig) {
  const w = q.j.struggle;
  if (w <= 0.002) return;
  const sway = q.j.sway * w, inner = sd < 0 ? 1 : 0, near = 1 - inner, shake = Math.sin(q.j.held * 38) * 0.012 * w;
  const wheel = p2.copy(r.at[hand(near)]);
  r.root.x += X(rock()); r.fk();
  const out = turned(p0, sd, 0, 0, -facing(r)), by = -sway * 0.22;
  torso(r, -out.z * by + 0.08 * w, sd * 0.15 * w, out.x * by);
  look(r, 0.1 * w, sd * 0.3 * w);
  r.fk();
  const yaw = facing(r, CHEST);
  arm(r, near, w, wheel, turned(pole, sx(near) * 0.8, -0.8, 0.2, yaw), 1);
  off(r, tgt, sx(inner) * (0.26 + 0.06 * sway) + shake, 0.2, -0.26);
  arm(r, inner, w, tgt, turned(pole, sx(inner) * 0.8, -0.6, 0, yaw), 0.6);
  duck(r);
}

function reel(r: Rig, t: number, s0: number, s1: number) {
  if (t <= s0) return;
  if (!sh.leave) { const o = pushLeave(B, s0); sh.leave = { x: o.at[HIPS].x * q.s, z: o.at[HIPS].z * q.s, yaw: facing(o) }; }
  const L = sh.leave, g = u(q.ground), ex = u(L.x), ez = u(L.z), lx = u(q.land.x), lz = u(q.land.z);
  const w = clamp((t - s0) / (s1 - s0)), e = 1 - (1 - w) ** 1.5, away = toward(lx - ex, lz - ez);
  const rec = q.a.clip('jack_stumble'), m = rec && measure(rec), len = m ? Math.hypot(m.x1 - m.x0, m.z1 - m.z0) : 0;
  if (rec && m && len > 0.2) {
    clipAt(A, rec, e);
    const k = Math.hypot(lx - ex, lz - ez) / len;
    A.root.x += A.at[HIPS].x * (k - 1); A.root.z += A.at[HIPS].z * (k - 1);
    place(A, ex, g, ez, away - toward(m.x1 - m.x0, m.z1 - m.z0));
  } else {
    const st = q.a.clip('stumble') ?? q.a.clip('stagger');
    if (st) clipAt(A, st, w); else A.read(q.poses, q.a.standing().start);
    A.root.x -= A.at[HIPS].x * 0.7; A.root.z -= A.at[HIPS].z * 0.7;
    place(A, mix(ex, lx, e), g, mix(ez, lz, e), away + Math.PI);
  }
  spin(A, wrap(L.yaw + wrap(homeYaw() - L.yaw) * ease(0, 0.6, w) - facing(A)));
  const off0 = bump(0, 0.15, 0.5, 0.9, w), wob = Math.sin(w * 9) * off0;
  for (let s = 0; s < 2; s++) { feet[s].copy(A.at[foot(s)]); soles[s].copy(A.world[foot(s)]); }
  A.root.y -= 0.1 * off0;
  bend(A, HIPS, -0.16 * off0);
  torso(A, -0.32 * off0 + 0.25 * bump(0.45, 0.65, 0.75, 1, w), 0.25 * wob, 0.18 * wob);
  look(A, 0.25 * off0);
  A.fk();
  for (let s = 0; s < 2; s++) { A.reach(thigh(s), feet[s], 0.03); A.turnTo(foot(s), soles[s]); }
  A.fk();
  if (!rec) for (let s = 0; s < 2; s++) swing(A, s, 0.7 * off0, 0.5 + 0.4 * Math.sin(w * 11 + s * 2.5), 0.35, 0.5, 0.2, 0.1);
  r.blend(A, ease(0, 0.3, w)).fk();
}

const N = 48;
function driverOut(t: number) {
  if (!sh.path) {
    const path = new Float32Array(N + 1), take = driverTake('jack_pushed');
    for (let i = 0; i <= N; i++) {
      const w = (i / N) * DONE;
      const o = take ? playTake(B, take, pairAt(w)) : pushLeave(B, w);
      const k = take ? 1 : ease(S.hit, S.hit + 0.18, w);
      path[i] = Math.max(i ? path[i - 1] : -9, mix(q.seat.x, o.at[HIPS].x * q.s, k) * sd);
    }
    sh.path = path;
  }
  const i = clamp(t / DONE) * N, n = Math.min(N - 1, Math.floor(i));
  return mix(sh.path[n], sh.path[n + 1], i - n);
}

function pin(o: Rig) { for (let s = 0; s < 2; s++) { feet[s].copy(o.at[foot(s)]); soles[s].copy(o.world[foot(s)]); } }
function plant(o: Rig) {
  o.fk();
  for (let s = 0; s < 2; s++) { o.reach(thigh(s), feet[s], 0.05); o.turnTo(foot(s), soles[s]); }
  o.fk();
}

function dive(enter: Baked, k: number) {
  const F = sh.from!;
  return doorClip(A, enter, Math.min(0.8, shareAt(enter, 1 - 0.98 * (k * (1.3 - 0.3 * k)), false)), sh.farX, -sd, F.x, F.z);
}

function shove(o: Rig, w: number, t: number) {
  if (w <= 0.002) return;
  const yaw = facing(o, CHEST), m = sh.marked ? sh.mark : p1.set(sd * (driverOut(t) - 0.18), q.seat.y + 0.45, q.seat.z);
  for (let s = 0; s < 2; s++) {
    turned(tgt, sx(s) * 0.1, s === (sd < 0 ? 0 : 1) ? 0.04 : -0.1, 0, yaw);
    tgt.x += u(m.x - sd * 0.1); tgt.y += u(m.y); tgt.z += u(m.z);
    arm(o, s, w, tgt, turned(pole, sx(s) * 0.8, -0.8, 0.2, yaw), -0.2, palm.set(sd, 0, 0));
  }
}

function handBack(r: Rig, t: number, home: number) {
  duck(A);
  A.blend(seated(D, sh.k.thiefFit ?? sh.k.fit), ease(home - 0.3, home, t)).fk();
  const P = q.j.ctx.services.player as Thief;
  if (t > home && P.boarding !== 'enter') A.blend(r, ease(Math.max(home, SEATED - 0.3), SEATED, t)).fk();
  const w = ease(0, 0.16, t);
  if (w < 1) r.blend(A, w).fk(); else r.copy(A).fk();
}

function pushThief(r: Rig, t: number) {
  const enter = climbOf(q.a, 'car_enter')!, take = pair();
  if (take) { pairThief(r, t, take, enter); return; }
  const home = q.seat.x * sd, far = sh.farX * sd, k = clamp((t - 0.06) / (S.hit - 0.12));
  dive(enter, k);
  const sit = seated(B, sh.k.thiefFit ?? sh.k.fit);
  sit.root.x += u(sh.farX - q.seat.x); sit.fk();
  A.blend(sit, ease(0.55, 1, k)).fk();

  const chase = Math.min(home, Math.max(far, driverOut(t) - GAP));
  const close = ease(S.hit - 0.22, S.hit, t), settle = ease(S.out - 0.05, S.home, t);
  const at = mix(mix(far, chase, close), home, settle);
  A.root.x += X(at - far + rock());
  A.root.y += Math.sin(Math.PI * clamp((at - far) / (home - far || 1))) * 0.06;
  A.fk();

  const fight = q.j.struggle, push = bump(S.hit - 0.25, S.hit, S.hit + 0.2, S.out + 0.25, t);
  const thrust = mix(bump(S.hit - 0.08, S.hit + 0.1, S.hit + 0.18, S.out + 0.1, t), 0.6 - 0.6 * q.j.sway, fight);
  pin(A);
  spin(A, -sd * 0.55 * push);
  torso(A, 0.18 * push + 0.22 * thrust, -sd * 0.5 * push, sd * 0.1 * push);
  look(A, -0.15 * thrust, -sd * 0.35 * push);
  plant(A);
  shove(A, bump(S.hit - 0.2, S.hit - 0.02, S.hit + 0.22, S.out + 0.12, t), t);
  handBack(r, t, S.home);
}

function pairThief(r: Rig, t: number, take: Baked, enter: Baked) {
  const sec = pairAt(t), made = measure(take).x0, wide = u(Math.abs(sh.farX - q.seat.x)), fight = q.j.struggle;
  const ox = u(q.seat.x), oy = u(q.seat.y - SEATS.drive), oz = u(q.seat.z);
  const near = bump(CONTACT - 0.2, CONTACT, CONTACT + 0.15, CONTACT + 0.45, sec);
  clipAt(C, take, sec / take.clip.dur, sd > 0);
  place(C, ox - sd * (wide - made - near * clamp(wide - u(ACROSS), 0, u(DRAW))), oy, oz);
  const short = clamp((wide * q.s - ACROSS - DRAW) / 0.1) * near;
  const k = clamp((t - 0.02) / (S.hit - 0.06));
  if (k < 1) dive(enter, k).blend(C, ease(0.45, 1, k)).fk(); else A.copy(C).fk();
  if (fight > 0.002) {
    pin(A);
    A.root.x += X(rock() * 0.6);
    torso(A, 0.12 * fight - 0.14 * q.j.sway * fight);
    plant(A);
    shove(A, fight, t);
  } else shove(A, short, t);
  const go = S.hit + (SLIDE - CONTACT) * RATE, home = 2.1, over = clamp((t - go) / (home - go));
  if (over > 0) {
    const slide = q.a.clip('car_slide_across'), from = slide && slide.frames > 1 ? measure(slide).x0 : 0;
    if (slide && from > 0.4) {
      clipAt(B, slide, over * 0.88, sd > 0);
      place(B, ox - B.at[HIPS].x * (1 - wide / from), oy, oz);
    } else {
      seated(B, sh.k.thiefFit ?? sh.k.fit);
      const e = ease(0, 1, over);
      B.root.x += u(sh.farX - q.seat.x) * (1 - e); B.root.y += Math.sin(Math.PI * e) * 0.06; B.fk();
    }
    A.blend(B, ease(0, 0.25, over)).fk();
  }
  handBack(r, t, home);
}

function decide() {
  if (sh.led !== null) return sh.led;
  const P = q.j.ctx.services.player as Thief;
  sh.led = P.boarding === 'enter' && (!sh.push || P.climbSide === undefined || P.climbSide === -sd);
  if (!sh.led) q.j.plan.struggle = 0;
  if (!sh.led && !sh.push) sh.k.pt = SEATED + 1;
  if (sh.led && sh.far) {
    const k = sh.k;
    sh.grip = q.j.v.doors.use(sh.far.seat, { entering: true, seconds: 1, clip: false, sound: false, progress: () => {
      const t = k.pt;
      return k.over || t >= 1.3 ? 2 : t < 0.14 ? 0.25 * (t / 0.14) : t < 0.95 ? 0.5 : 0.7 + 0.29 * ((t - 0.95) / 0.35);
    } });
  }
  return sh.led;
}

export const yieldpush = (r: Rig, p: Posed): boolean => {
  const s = shows.get(p.j);
  if (!s || !p.a.clip('drive') || !p.a.clip('car_exit')?.clip.door || !p.a.clip('car_enter')?.clip.door) return false;
  if (!A) { const j = r.rest.flatMap((v) => v.toArray()); [A, B, C, D, M] = [0, 1, 2, 3, 4].map(() => new Rig(j)); }
  sh = s; q = p; sd = p.j.side;
  const led = p.who === 'driver' && p.t <= 0 ? true : decide();
  if (p.who === 'driver') {
    if (s.push) pushDriver(r, p.t); else yieldDriver(r, p.t);
    mark(r);
    return true;
  }
  if (!led) return false;
  if (!s.from) {
    const P = p.j.ctx.services.player as Thief, H = r.at[HIPS], x = H.x * p.s, z = H.z * p.s;
    const far = s.push && (x * sd > -q.door.x + 0.3 || Math.hypot(x + sd * (q.door.x + 0.6), z - q.seat.z) > REACH + 0.6);
    if (s.body !== P.character.object || far) {
      s.led = false; s.grip?.release(); p.j.plan.struggle = 0;
      if (!s.push) s.k.pt = SEATED + 1;
      return false;
    }
    s.from = { x, z, yaw: facing(r) };
  }
  if (s.push) pushThief(r, p.t); else yieldThief(r, p.t);
  return true;
};
