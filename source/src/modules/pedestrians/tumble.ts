import { yawFromDir } from '../../core/geo.ts';
import { refuseBy } from '../../core/peaceful-vehicles.ts';
import type { Anim, TumbleWay } from '../characters/api.ts';
import type { Vehicle } from '../vehicles/api.ts';
import type { Agent } from './agent.ts';
import type { HitCause } from './api.ts';
import { angleDiff, clamp } from './util.ts';

type Way = TumbleWay;
const WAYS: readonly Way[] = ['forward', 'left', 'back', 'right'];
const QUARTER = Math.PI / 2;
export const FALL = 0.85, RISE = 1, WOBBLE = 0.8, HARD = 1.7;
export const HARD_FROM = 11;

export function chooseWay(yaw: number, dx: number, dz: number): { way: Way; off: number } {
  const rel = angleDiff(yaw, yawFromDir(dx, dz)), i = Math.round(rel / QUARTER);
  return { way: WAYS[(i + 4) % 4], off: angleDiff(i * QUARTER, rel) };
}
export const clipsFor = (way: Way): Record<'fall' | 'rise' | 'hard' | 'hardUp' | 'wobble', Anim> =>
  ({ fall: `tumble_${way}`, rise: `tumble_${way}_up`, hard: `tumble_${way}_hard`, hardUp: `tumble_${way}_hard_up`, wobble: `wobble_${way}` });

const CARRY_TIME = 1.53, CARRY = 0.55 * 0.925 + (0.98 * 0.75) / 2;

export function grade(speed: number, small = false) {
  const force = speed * (small ? 0.6 : 1);
  if (force < 4.5) return { knock: false, hard: false, far: clamp(0.5 + speed * 0.1, 0.6, 1), slide: 0.55, hop: 0, rest: 0, total: WOBBLE };
  if (force < HARD_FROM) {
    const k = (force - 4.5) / (HARD_FROM - 4.5), rest = 0.35 + k * 0.9;
    return { knock: true, hard: false, far: 1.2 + k * 1.3, slide: 0.62 + k * 0.08, hop: 1 + k * 0.6, rest, total: FALL + rest + RISE };
  }
  const k = clamp((force - HARD_FROM) / 9, 0, 1), rest = 1.5 + k * 2;
  return { knock: true, hard: true, far: 5.2 + k * 2.4, slide: CARRY_TIME, hop: 1, rest, total: HARD + rest + RISE };
}

const left = (u: number) => 1 - clamp(u, 0, 1) ** (0.55 / 0.45);
export function carryLeft(t: number) {
  if (t < 0.55) return 1 - (0.15 * t) / 0.55;
  return t >= CARRY_TIME ? 0 : 0.75 * (1 - (t - 0.55) / 0.98);
}

interface Tumble {
  knock: boolean; hard: boolean; t: number; clip: Anim; rise: Anim; from: number; turn: number;
  dx: number; dz: number; ox: number; oz: number; v0: number; slide: number; car?: Vehicle;
  rises: number; ends: number; x: number; z: number; held: boolean;
}
const live = new WeakMap<Agent, Tumble>();
const pace = (t: Tumble, at: number) => (t.hard ? carryLeft(at) : left(at / t.slide)) * t.v0;

function current(a: Agent) {
  const t = live.get(a);
  if (t && a.anim !== t.clip && a.anim !== t.rise) { live.delete(a); return undefined; }
  return t;
}

function path(car: Vehicle, x: number, z: number) {
  const fx = -Math.sin(car.yaw), fz = -Math.cos(car.yaw), sg = car.speed < 0 ? -1 : 1, l = car.body?.isValid?.() && car.body.isDynamic() ? car.body.linvel() : null;
  let ax = fx * sg, az = fz * sg, speed = Math.abs(car.speed || 0);
  if (l) { const m = Math.hypot(l.x, l.z); if (m > 1) { speed = m; ax = l.x / m; az = l.z / m; } }
  const hw = (car.size?.x || 1.9) / 2, hl = (car.size?.z || 4.5) / 2, ox = x - car.position.x, oz = z - car.position.z;
  const side = oz * ax - ox * az;
  return { ax, az, speed, hw, hl, side, ahead: ox * ax + oz * az - hl };
}

export function startTumble(a: Agent, facing: number, vx: number, vz: number, cause: HitCause, speed: number, car?: Vehicle) {
  if (refuseBy(cause, car, 'tumble')) return 0;
  rising.delete(a);
  if (cause !== 'vehicle') { live.delete(a); return 0; }
  let dx = vx, dz = vz, ox = 0, oz = 0;
  const g = grade(speed, car?.kind === 'bike' || car?.kind === 'scooter');
  if (car?.position) {
    const c = path(car, a.position.x, a.position.z);
    if (c.speed > 1) {
      const s = Math.sign(vz * c.ax - vx * c.az) || Math.sign(c.side) || 1, edge = Math.min(1, Math.abs(c.side) / c.hw), aside = g.knock ? 0.6 + 0.5 * edge : 0.2 + 0.75 * edge ** 2;
      ox = -c.az * s; oz = c.ax * s;
      dx = c.ax + ox * aside; dz = c.az + oz * aside;
    }
  } else car = undefined;
  const n = Math.hypot(dx, dz) || 1; dx /= n; dz /= n;
  const { way, off } = chooseWay(facing, dx, dz), clips = clipsFor(way);
  const rest = g.rest * (0.85 + ((a.id * 0.618) % 1) * 0.3), rises = g.knock ? (g.hard ? HARD : FALL) + rest : WOBBLE, ends = g.knock ? rises + RISE : WOBBLE;
  const t: Tumble = {
    knock: g.knock, hard: g.hard, t: 0, clip: g.hard ? clips.hard : g.knock ? clips.fall : clips.wobble, rise: g.hard ? clips.hardUp : clips.rise,
    from: facing, turn: off * (g.knock ? 0.9 : 0.4),
    dx, dz, ox, oz, v0: g.far / (g.hard ? CARRY : 0.55 * g.slide), slide: g.slide, car, rises, ends, x: a.position.x, z: a.position.z, held: false,
  };
  live.set(a, t);
  a.yaw = a.face = facing; a.anim = t.clip;
  a.velocity.x = dx * t.v0; a.velocity.z = dz * t.v0; a.velocity.y = g.hop;
  if (!g.knock) a.airborne = false;
  return g.knock ? ends : -ends;
}

export function carryTumble(a: Agent, dt: number, drag = 0): number | null {
  const t = current(a);
  if (!t) return null;
  const p = a.position, v = a.velocity;
  if (t.t > 0 && t.t < t.slide && !t.held) {
    const moved = Math.hypot(p.x - t.x, p.z - t.z);
    if (moved < 0.3 * pace(t, t.t) * dt) t.held = true;
  }
  t.x = p.x; t.z = p.z;
  t.t += dt;
  const u = Math.min(1, t.t / (t.hard ? 0.7 : t.knock ? 0.55 : 0.4));
  a.yaw = a.face = a.yaw + clamp(t.from + t.turn * u * u * (3 - 2 * u) - a.yaw, -4 * dt, 4 * dt);
  let s = t.held || t.t >= t.slide ? 0 : pace(t, t.t - dt / 2), vx = t.dx * s, vz = t.dz * s;
  if (t.car && !t.held && t.t < t.rises) {
    const c = path(t.car, p.x, p.z), exit = c.hw + 0.45 - (t.dz * c.ax - t.dx * c.az > 0 ? 1 : -1) * c.side;
    if (exit > 0 && c.ahead < 1 + c.speed * 0.3 && c.ahead > -2 * c.hl - 0.5 && Math.abs(c.side) < c.hw + 0.45) {
      const has = vx * t.ox + vz * t.oz, want = Math.min(t.knock ? 5.5 : 3.5, 1.5 + exit / 0.3, t.t * 30);
      if (has < want) { vx += t.ox * (want - has); vz += t.oz * (want - has); }
      s = Math.hypot(vx, vz);
    }
  }
  const k = 1 / Math.max(0.2, 1 - drag * dt);
  v.x = vx * k; v.z = vz * k;
  if (!s) v.x = v.z = 0;
  return Math.max(0, t.ends - t.t);
}

export function tumbleAnim(a: Agent, other: Anim): Anim {
  const t = current(a);
  if (!t) return other;
  return t.knock && t.t >= t.rises ? t.rise : t.clip;
}

export function stepFallen(a: Agent, dt: number) {
  const more = carryTumble(a, dt);
  if (more === null) return;
  const t = live.get(a)!;
  if (more <= 0) { a.state = 'down'; a.timer = 0; a.airborne = false; a.position.y = a.floorY; return; }
  if (!t.knock || a.state === 'down') a.timer = more;
  else a.timer = 0;
}

export const lowPose = (a: Agent) => (a.state === 'hit' ? !a.anim.startsWith('wobble') : a.anim === 'down' || (a.anim.startsWith('tumble') && !a.anim.endsWith('_up')));

export const GET_UP = 1.05;
const rising = new WeakMap<Agent, number>();

export function beginRise(a: Agent) {
  rising.set(a, GET_UP);
  a.anim = 'idle'; a.speed = 0; a.face = a.yaw;
}

export function holdRise(a: Agent, dt: number) {
  const left = rising.get(a);
  if (left === undefined) return false;
  if (left <= dt || a.anim !== 'idle') { rising.delete(a); return false; }
  rising.set(a, left - dt);
  a.velocity.x = a.velocity.z = a.speed = 0;
  return true;
}

export function layTumble(a: Agent, facing: number, way: Way, off: number, dx: number, dz: number, far: number, rest: number) {
  const clips = clipsFor(way), slide = 0.6, rises = FALL + rest, ends = rises + RISE;
  const t: Tumble = { knock: true, hard: false, t: 0, clip: clips.fall, rise: clips.rise, from: facing, turn: off * 0.9, dx, dz, ox: 0, oz: 0, v0: far / (0.55 * slide), slide, rises, ends, x: a.position.x, z: a.position.z, held: false };
  live.set(a, t);
  a.yaw = a.face = facing; a.anim = t.clip;
  a.velocity.x = dx * t.v0; a.velocity.z = dz * t.v0;
  return ends;
}

export function swayTumble(a: Agent, facing: number, way: Way, off: number, dx: number, dz: number, far: number) {
  const clips = clipsFor(way), slide = 0.5;
  const t: Tumble = { knock: false, hard: false, t: 0, clip: clips.wobble, rise: clips.rise, from: facing, turn: off * 0.4, dx, dz, ox: 0, oz: 0, v0: far / (0.55 * slide), slide, rises: WOBBLE, ends: WOBBLE, x: a.position.x, z: a.position.z, held: false };
  live.set(a, t);
  a.yaw = a.face = facing; a.anim = t.clip;
  a.velocity.x = dx * t.v0; a.velocity.z = dz * t.v0;
  return WOBBLE;
}
