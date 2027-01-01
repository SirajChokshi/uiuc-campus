import type { Prop, Road } from '../../../core/data.ts';
import { isDrivable, SpatialHash } from '../../../core/geo.ts';
import { giveWay } from '../bugtraffic/giveway.ts';
import { BUS, CAR } from '../graph.ts';
import { clamp, sample, type Sample } from '../path.ts';
import type { Agent, Body, Sim, Wait } from '../sim.ts';
import type { Course, Room } from './api.ts';
import { Cells, Regions } from './cells.ts';
import { Crosswalks } from './crosswalks.ts';
import { walkLeft } from '../ntraffic2/crossers.ts';

const STEP = 1.5, MOST = 40;
const HORIZON = 5;
const NEAR = 110, RANGE = 215, WALK = 135;
const ALARM_V = 3, ALARM_T = 0.9, ALARM_SIDE = 0.6;

export interface Hinge { back: number; reach: number; dx: number; dz: number }

const F = sample(), G = sample();
const DEPTH_NONE = -9;

export class Mover {
  id: number;
  a: Agent | null = null;
  b: Body | null = null;
  course: Course | null = null;
  known = false;
  x = 0; z = 0; y = 0; dx = 0; dz = -1; v = 0;
  hl = 2; hw = 1; r = 2.3;
  two = false;
  parts = 1; len0 = 2; len1 = 0;
  hinge: Hinge | null = null;
  now = new Float64Array(8);
  way = new Float64Array(MOST * 8);
  n = 0;
  gone = 0;
  x0 = 0; z0 = 0; x1 = 0; z1 = 0;
  traced = -9; due = -9; seen = -9; stamp = 0;
  off = 0;
  idle = -9; wide = false;
  reachR = 3;
  limit = Infinity;
  still = 0;
  line = Infinity;
  told = Infinity; read = Infinity; readAt = -9; odo = 0; readOdo = 0;
  loose: Mover | null = null; looseTo = -9;
  bar = Infinity;
  walks: number[] = []; walkAt = -1e9; walkTo = -1e9;
  balk = -1; balking = false; push = -9;
  astride = false;
  queue = Infinity;
  aside = 0;
  bend = 0;

  gap = Infinity; lead = 0; wall = Infinity; cap = Infinity;
  by: Mover | Body | null = null;
  give = false;
  held = 0; given = 0; foot = 0;
  tight = -9;
  room: Room<unknown> = { gap: Infinity, speed: 0, wall: Infinity, cap: Infinity, by: null, yielding: false };
  constructor(id: number) { this.id = id; }
}

interface Meet { until: number; m0: number; m1: number; o0: number; o1: number; dot: number; lm: number; lo: number }

interface Pact { first: Mover; second: Mover; since: number; seen: number; swaps: number }

function depth(P: Float64Array, i: number, pl: number, pw: number, Q: Float64Array, j: number, ql: number, qw: number) {
  const rx = Q[j] - P[i], rz = Q[j + 1] - P[i + 1], ax = P[i + 2], az = P[i + 3], bx = Q[j + 2], bz = Q[j + 3];
  const c = Math.abs(ax * bx + az * bz), s = Math.abs(ax * bz - az * bx);
  const d1 = pl + ql * c + qw * s - Math.abs(rx * ax + rz * az), d2 = pw + ql * s + qw * c - Math.abs(rz * ax - rx * az);
  const d3 = ql + pl * c + pw * s - Math.abs(rx * bx + rz * bz), d4 = qw + pl * s + pw * c - Math.abs(rz * bx - rx * bz);
  return Math.min(Math.min(d1, d2), Math.min(d3, d4));
}

function meet(m: Mover, P: Float64Array, i: number, o: Mover, Q: Float64Array, j: number) {
  const rx = Q[j] - P[i], rz = Q[j + 1] - P[i + 1], r = m.reachR + o.reachR;
  if (rx * rx + rz * rz > r * r) return DEPTH_NONE;
  if (m.parts === 1 && o.parts === 1) return depth(P, i, m.len0, m.hw, Q, j, o.len0, o.hw);
  let d = depth(P, i, m.len0, m.hw, Q, j, o.len0, o.hw);
  if (m.parts > 1) d = Math.max(d, depth(P, i + 4, m.len1, m.hw, Q, j, o.len0, o.hw));
  if (o.parts > 1) {
    d = Math.max(d, depth(P, i, m.len0, m.hw, Q, j + 4, o.len1, o.hw));
    if (m.parts > 1) d = Math.max(d, depth(P, i + 4, m.len1, m.hw, Q, j + 4, o.len1, o.hw));
  }
  return d;
}

function near(m: Mover, P: Float64Array, i: number, x: number, z: number) {
  if (m.parts === 1) {
    const rx = x - P[i], rz = z - P[i + 1], u = Math.abs(rx * P[i + 2] + rz * P[i + 3]) - m.len0, w = Math.abs(rz * P[i + 2] - rx * P[i + 3]) - m.hw;
    return u <= 0 ? (w > 0 ? w : 0) : w <= 0 ? u : Math.sqrt(u * u + w * w);
  }
  let best = 1e9;
  for (let k = 0; k < m.parts; k++) {
    const q = i + k * 4, rx = x - P[q], rz = z - P[q + 1], dx = P[q + 2], dz = P[q + 3];
    const u = Math.max(0, Math.abs(rx * dx + rz * dz) - (k ? m.len1 : m.len0)), w = Math.max(0, Math.abs(rz * dx - rx * dz) - m.hw), e = u * u + w * w;
    if (e < best) best = e;
  }
  return Math.sqrt(best);
}

function eta(v: number, d: number, acc: number) {
  if (d <= 0) return 0;
  v = Math.max(v, 0);
  const top = Math.max(v, 7), t1 = (top - v) / acc, d1 = ((v + top) / 2) * t1;
  return d <= d1 ? (Math.sqrt(v * v + 2 * acc * d) - v) / acc : t1 + (d - d1) / top;
}

const accOf = (m: Mover) => (m.hl > 3.5 ? 1.2 : m.two ? 1 : 2);

interface Seg { ax: number; az: number; ex: number; ez: number; l2: number; hw: number }
const WIDTH: Record<string, number> = { primary: 14, secondary: 12, tertiary: 10, residential: 8, service: 4.5, busway: 7 };

const halfOf = (r: Road) => clamp((r.width || WIDTH[r.kind] || 8) / 2, 1.25, 20);

export interface ShareOps {
  ahead(a: Agent, d: number, out: Sample): Sample;
  despawn(a: Agent): void;
}

export class Clearance {
  private sim: Sim;
  private ops: ShareOps;
  private list: Mover[] = [];
  private guests: Mover[] = [];
  private strays: Mover[] = [];
  private grid = new Cells<Mover>(24);
  private indexed = -1;
  private feet = new Cells<Body>(12);
  private feetAt = -9;
  private pacts = new Map<number, Pact>();
  private meets = new Map<number, Meet>();
  private stamp = 1;
  private tidy = 0;
  private roads: readonly Road[];
  private segs = new SpatialHash<Seg>(16);
  private regions: Regions<Road> | null = null;
  hinge: (b: Body) => Hinge | null = () => null;
  stats = { checks: 0, yields: 0, swaps: 0, cleared: 0 };

  private walks: Crosswalks;

  constructor(sim: Sim, ops: ShareOps, roads: readonly Road[] = [], props: readonly Prop[] = []) { this.sim = sim; this.ops = ops; this.roads = roads; this.walks = new Crosswalks(roads, props); }


  owns(b: Body) { return !!b.mover?.course; }

  share(b: Body, course: Course): Room<unknown> | null {
    const f = this.sim.focus, d2 = (b.x - f.x) ** 2 + (b.z - f.z) ** 2;
    let m = b.mover;
    if (d2 > RANGE * RANGE) return null;
    if (!m) b.mover = m = this.make(null, b);
    m.off = d2;
    m.course = course; m.known = true;
    this.pull(m);
    m.limit = course.limit; m.told = course.line ?? Infinity; m.queue = course.queue ?? Infinity;
    if (this.sim.time >= m.due || m.n === 0) this.check(m);
    const r = m.room;
    r.gap = Math.max(0, m.gap - m.gone); r.speed = m.lead; r.wall = Math.max(0, Math.min(m.wall, m.bar) - m.gone); r.cap = m.cap; r.yielding = m.give; r.stand = this.standOf(m); r.hasten = m.astride || m.foot > 8;
    r.by = !m.by ? null : m.by instanceof Mover ? (m.by.a ? (m.by.a.body as { v?: unknown } | null)?.v ?? m.by.a : m.by.b!.ref) : 'person';
    return r;
  }

  private behind(x: number, z: number, by: number) {
    const c = this.sim.host.facing?.(), f = this.sim.focus;
    return !!c && (x - f.x) * c.x + (z - f.z) * c.z < -by;
  }

  private make(a: Agent | null, b: Body | null) {
    const m = new Mover(++this.serial);
    m.a = a; m.b = b;
    const o = a ?? b!;
    m.x = o.x; m.z = o.z; m.hl = -1;
    m.due = this.sim.time;
    return m;
  }
  private serial = 0;

  private pull(m: Mover) {
    if (m.stamp === this.stamp) return;
    m.stamp = this.stamp;
    const a = m.a, b = m.b, o = a ?? b!;
    const mx = o.x - m.x, mz = o.z - m.z, h = b && b.hl > 6 ? this.hinge(b) : null;
    m.v = a ? a.v : b!.vx * b!.dx + b!.vz * b!.dz;
    m.y = o.y ?? 0;
    if (o.hl !== m.hl || o.hw !== m.hw) {
      m.hl = o.hl; m.hw = o.hw;
      m.two = m.hw < 0.6; m.r = Math.sqrt(m.hl * m.hl + m.hw * m.hw);
    } else if (!h && !m.hinge && mx === 0 && mz === 0 && o.dx === m.dx && o.dz === m.dz) return;
    const moved = Math.sqrt(mx * mx + mz * mz);
    m.gone += moved; m.odo += moved;
    m.x = o.x; m.z = o.z; m.dx = o.dx; m.dz = o.dz;
    m.hinge = h;
    if (h) {
      m.len0 = (m.hl + h.back) / 2; m.len1 = (m.hl - h.back) / 2; m.parts = 2;
      m.reachR = m.len0 + 2 * m.len1 + 2 * m.hw + 0.5;
    } else { m.len0 = m.hl; m.len1 = 0; m.parts = 1; m.reachR = m.r + 0.5; }
    this.put(m, m.now, 0, m.x, m.z, m.dx, m.dz, h ? h.dx : 0, h ? h.dz : 0);
  }

  private put(m: Mover, P: Float64Array, i: number, x: number, z: number, dx: number, dz: number, rx: number, rz: number) {
    const h = m.hinge;
    if (!h) { P[i] = x; P[i + 1] = z; P[i + 2] = dx; P[i + 3] = dz; return; }
    const f = m.hl - m.len0;
    P[i] = x + dx * f; P[i + 1] = z + dz * f; P[i + 2] = dx; P[i + 3] = dz;
    P[i + 4] = x - dx * h.back - rx * m.len1; P[i + 5] = z - dz * h.back - rz * m.len1; P[i + 6] = rx; P[i + 7] = rz;
  }


  private rouse(a: Agent) {
    const W = this.watchers;
    for (let k = 0; k < W.length; k += 2) if (Math.abs(W[k] - a.x) < 115 && Math.abs(W[k + 1] - a.z) < 115) return true;
    return false;
  }
  private watchers: number[] = [];
  private cx = 0; private cz = 0;

  update(dt: number) {
    const sim = this.sim, fx = sim.focus.x, fz = sim.focus.z, now = sim.time, R2 = (RANGE + 40) ** 2;
    this.stamp++;
    const c = sim.host.facing?.();
    this.cx = c ? c.x : 0; this.cz = c ? c.z : 0;
    this.list.length = this.guests.length = this.strays.length = 0;
    const all = sim.agents;
    for (let i = 0; i < all.length; i++) {
      const a = all[i], ex = a.x - fx, ez = a.z - fz, d2 = ex * ex + ez * ez;
      if (a.dead || d2 > R2) continue;
      if (d2 > WALK * WALK && (ex * this.cx + ez * this.cz < -90 || d2 > RANGE * RANGE) && !this.rouse(a)) continue;
      const m = a.mover ?? (a.mover = this.make(a, null));
      m.off = d2;
      this.pull(m);
      this.enter(m, dt);
    }
    const fresh = now - this.feetAt >= 0.2 || now < this.feetAt;
    if (fresh) { this.feetAt = now; this.feet.clear(); }
    const bodies = sim.bodies;
    for (let i = 0; i < bodies.length; i++) {
      const b = bodies[i];
      if (b.kind === 'ped') {
        if (fresh && (b.x - fx) ** 2 + (b.z - fz) ** 2 < (WALK + 30) ** 2) this.feet.push(b.x, b.z, b);
        continue;
      }
      let m = b.mover;
      if (b.kind !== 'vehicle' || !b.ai || b.player) { if (m) m.course = null; continue; }
      const d2 = (b.x - fx) ** 2 + (b.z - fz) ** 2;
      if (d2 > R2) continue;
      if (!m && !b.dwelling && b.hl < 4) continue;
      if (!m) b.mover = m = this.make(null, b);
      if (m.course && (b.dwelling || now - m.traced > 1)) { m.course = null; m.n = 0; }
      if (!m.course && !m.known && !b.dwelling && b.hl < 4) continue;
      m.off = d2;
      this.pull(m);
      this.enter(m, dt);
      (m.course ? this.guests : this.strays).push(m);
    }
    this.watchers.length = 0;
    for (const o of this.guests) this.watchers.push(o.x, o.z);
    for (const o of this.strays) this.watchers.push(o.x, o.z);
    for (let i = 0; i < this.list.length; i++) {
      const m = this.list[i], a = m.a;
      if (!a || now < m.due) continue;
      if (a.parked || a.mood?.resting || m.off > RANGE * RANGE) { m.n = 0; m.gap = m.wall = m.bar = m.cap = Infinity; m.by = null; m.due = now + 0.5; continue; }
      this.check(m);
      if (m.held > 14 && a.ambient && !m.give && ((m.held > 60 && m.off > 110 * 110) || !sim.host.visible(a.x, a.z, m.two))) { this.stats.cleared++; this.ops.despawn(a); }
    }
    if ((this.tidy += dt) > 3) {
      this.tidy = 0;
      for (const [k, p] of this.pacts) if (now - p.seen > 3) this.pacts.delete(k);
      for (const [k, p] of this.meets) if (now > p.until) this.meets.delete(k);
    }
  }

  private enter(m: Mover, dt: number) {
    const now = this.sim.time;
    if (now - m.seen > 1) { m.n = 0; m.bar = Infinity; m.walkAt = -1e9; m.walkTo = -1e9; m.idle = -9; m.balk = -1; m.balking = false; m.held = m.given = m.foot = m.still = 0; m.gap = m.wall = m.cap = Infinity; m.by = null; }
    m.seen = now;
    this.list.push(m);
    if (m.v > 4 && m.still === 0 && m.foot === 0 && m.given === 0 && m.held === 0 && !m.aside) return;
    m.still = Math.abs(m.v) < 0.6 ? m.still + dt : 0;
    const stuck = m.still > 0 && m.gap - m.gone < 8 && m.by !== null;
    const person = !(m.by instanceof Mover) && m.by !== null;
    if (stuck && person) m.foot += dt; else if (m.v > 1.5 && m.foot > 0) m.foot = Math.max(0, m.foot - dt * 2);
    if (stuck && m.give) m.given += dt; else if (m.v > 4 && m.given > 0) m.given = Math.max(0, m.given - dt * 3);
    if (stuck && !person && !m.give && (m.by as Mover).still > 6 && this.tied(m)) m.held += dt;
    else if (m.v > 1.5 && m.held > 0) m.held = Math.max(0, m.held - dt * 2);
    if (!stuck && m.held === 0 && !m.aside && m.still < 5) return;
    if (stuck && !person && !m.give && m.still > 3) m.tight = now + 8;
    if (m.two) this.stepAside(m, now);
    if (m.held <= 12) return;
    if (m.held > (m.course ? 15 : 12) && m.by instanceof Mover && !m.two && !m.by.two && m.dx * m.by.dx + m.dz * m.by.dz < -0.5) { m.loose = m.by; m.looseTo = now + 8; m.held = 0; }
    else if (m.by instanceof Mover && m.held > (m.two || m.by.two ? 45 : 25)) { m.loose = m.by; m.looseTo = now + 10; m.held = 0; }
  }

  private stepAside(m: Mover, now: number) {
    const a = m.a;
    if (!a || a.passing) return;
    if (m.aside && now < a.pull - 0.5) return;
    m.aside = 0;
    const o = m.by;
    if (!(o instanceof Mover) || o.two || m.give || m.still < 5 || o.still < 3 || (m.held < 2 && !(m.still > 8 && m.dx * o.dx + m.dz * o.dz < 0.5))) return;
    if (o.a && (o.a.atLight || o.a.wait === 'red' || o.a.wait === 'ped')) return;
    this.ops.ahead(a, 0, G);
    const rx = o.x - G.x, rz = o.z - G.z, lat = rz * G.dx - rx * G.dz, c = Math.abs(G.dx * o.dx + G.dz * o.dz), s = Math.abs(G.dx * o.dz - G.dz * o.dx);
    const room = s * o.hl + c * o.hw + m.hw + 0.6, here = (m.z - G.z) * G.dx - (m.x - G.x) * G.dz;
    const left = lat - room, right = lat + room;
    const to = Math.abs(left - here) < Math.abs(right - here) ? left : right, shift = a.shift + to - here;
    if (Math.abs(shift) > 6) return;
    m.aside = shift || 0.01; a.shiftGoal = m.aside; a.brisk = true; a.crawl = 3; a.pull = now + 9;
  }

  private tied(m: Mover) {
    let o = m.by;
    for (let k = 0; o instanceof Mover && k < 10; k++) {
      if (o === m) return true;
      if (o.a?.wait === 'red' || o.a?.atLight || (o.course && o.limit < 6 && o.gap > o.limit)) return false;
      if (!o.by) {
        if (o.a?.leader) { const l = o.a.leader.mover; if (!l) return false; o = l; continue; }
        if (o.a?.blocker) { const l = o.a.blocker.mover; if (!l) return false; o = l; continue; }
        return m.still > 20;
      }
      o = o.by;
    }
    return false;
  }


  private trace(m: Mover, reach: number) {
    const a = m.a, h = m.hinge, W = m.way;
    m.n = Math.min(MOST, Math.ceil(Math.max(0, reach) / STEP) + 1);
    m.gone = 0; m.traced = this.sim.time;
    for (let k = 0; k < 8; k++) W[k] = m.now[k];
    m.x0 = m.x1 = m.x; m.z0 = m.z1 = m.z;
    let ax = 0, az = 0;
    if (h) { ax = m.x - m.dx * h.back - h.dx * h.reach; az = m.z - m.dz * h.back - h.dz * h.reach; }
    let ex = 0, ez = 0, ec = 0, es = 0;
    if (a) {
      this.poseOf(a, 0, F);
      ex = a.x - F.x; ez = a.z - F.z; ec = F.dx * a.dx + F.dz * a.dz - 1; es = F.dx * a.dz - F.dz * a.dx;
    }
    const rest = !!a && !a.ox && !a.oz && !a.glide && a.shift === a.shiftGoal && a.shift === 0 && !a.mood?.nudge;
    for (let i = 1; i < m.n; i++) {
      const d = i * STEP;
      if (rest && d >= 6) {
        const wb = Math.max(0.7, a!.hl * 0.75);
        this.ops.ahead(a!, d + wb, F); this.ops.ahead(a!, d - wb, G);
        const qx = F.x - G.x, qz = F.z - G.z, l = Math.sqrt(qx * qx + qz * qz);
        if (l >= 0.4) { F.x = (F.x + G.x) / 2; F.z = (F.z + G.z) / 2; F.dx = qx / l; F.dz = qz / l; }
        else this.poseOf(a!, d, F);
      } else if (a) {
        this.poseOf(a, d, F);
        const k = Math.max(0, 1 - d / 6);
        if (k > 0) {
          const c = 1 + ec * k, s = es * k, l = Math.sqrt(c * c + s * s) || 1, nx = (F.dx * c - F.dz * s) / l;
          F.dz = (F.dx * s + F.dz * c) / l; F.dx = nx; F.x += ex * k; F.z += ez * k;
        }
      } else m.course!.ahead(d, F);
      let rx = 0, rz = 0;
      if (h) {
        const jx = F.x - F.dx * h.back, jz = F.z - F.dz * h.back, l = Math.sqrt((jx - ax) * (jx - ax) + (jz - az) * (jz - az)) || 1;
        rx = (jx - ax) / l; rz = (jz - az) / l; ax = jx - rx * h.reach; az = jz - rz * h.reach;
      }
      this.put(m, W, i * 8, F.x, F.z, F.dx, F.dz, rx, rz);
      if (F.x < m.x0) m.x0 = F.x; else if (F.x > m.x1) m.x1 = F.x;
      if (F.z < m.z0) m.z0 = F.z; else if (F.z > m.z1) m.z1 = F.z;
    }
    const e = (m.n - 1) * 8, g = m.r + 0.5;
    m.bend = Math.atan2(m.dz * W[e + 2] - m.dx * W[e + 3], m.dx * W[e + 2] + m.dz * W[e + 3]);
    m.x0 -= g; m.z0 -= g; m.x1 += g; m.z1 += g;
  }

  private poseOf(a: Agent, d: number, out: Sample) {
    const wb = Math.max(0.7, a.hl * 0.75);
    this.ops.ahead(a, d + wb, out); this.ops.ahead(a, d - wb, G);
    let fx = out.x - G.x, fz = out.z - G.z;
    const l = Math.sqrt(fx * fx + fz * fz);
    if (l < 0.4) { fx = out.dx; fz = out.dz; G.x = out.x - fx * 2 * wb; G.z = out.z - fz * 2 * wb; } else { fx /= l; fz /= l; }
    const md = a.mood;
    let side = a.shift + (md ? md.nudge : 0);
    if (a.shift !== a.shiftGoal && d > 0) {
      if (md && md.sweepLen > 0 && md.sweepTo === a.shiftGoal) { const u = Math.min(1, md.sweepAt + d / md.sweepLen); side += md.sweepFrom + (md.sweepTo - md.sweepFrom) * u * u * (3 - 2 * u) - a.shift; }
      else { const most = d * (a.passing ? 0.6 : 1 / Math.max(1, Math.max(a.v, 2.5))); side += clamp(a.shiftGoal - a.shift, -most, most); }
    }
    if (a.glide) { const u = Math.min(1, a.glideAt + d / a.glideLen); side += a.glideFrom * (1 - u * u * (3 - 2 * u)); }
    let keep = 1;
    if (a.ox || a.oz) { const off = Math.hypot(a.ox, a.oz); keep = Math.max(0, 1 - (d * clamp(off * 0.15, 0.1, 0.7)) / off); }
    out.x = (out.x + G.x) / 2 - fz * side + a.ox * keep; out.z = (out.z + G.z) / 2 + fx * side + a.oz * keep;
    out.dx = fx; out.dz = fz;
  }


  private plan(m: Mover) {
    const a = m.a!;
    m.limit = this.ownLimit(a);
    m.line = (a.held.length || a.lane.group) && !(a.held[0] ?? a.lane).src?.edge.to.minor ? -1 : Infinity;
    for (let k = 0, d = a.lane.len - a.s - a.hl; m.line === Infinity && k < a.plan.length && d < 60; d += a.plan[k++].len) if (a.plan[k].group && a.plan[k].src && !a.plan[k].src!.edge.to.minor) m.line = Math.max(0, d);
  }

  private ownLimit(a: Agent) {
    if (a.halt > this.sim.time) return 0;
    const l = a.leader;
    if (l && l !== a.seen && l.v < 2) return Math.max(0, Math.sqrt((l.x - a.x) ** 2 + (l.z - a.z) ** 2) - l.hl - a.hl - 1);
    const m = a.mover!;
    if (!a.held.length && a.room < 60 && a.roomV === 0 && m.gap - m.gone > a.room + 2 && (a.wait === 'red' || a.wait === 'stop' || a.acc < -0.5 || (a.v < 1 && a.room < 6 && a.wait !== 'none'))) return Math.max(0, a.room);
    return Infinity;
  }

    private guess(m: Mover) {
    const base = clamp(m.v * 3.2 + 10, m.course ? 28 : 20, m.course ? 55 : 45);
    return Math.min(base, m.limit + 3);
  }

  private driver: Mover | null = null;
  private beside: Mover[] = [];
  private around(x0: number, z0: number, x1: number, z1: number) {
    if (this.indexed !== this.stamp) {
      this.indexed = this.stamp; this.grid.clear();
      for (let i = 0; i < this.list.length; i++) { const m = this.list[i]; this.grid.push(m.x, m.z, m); }
    }
    this.beside.length = 0;
    return this.grid.into(this.beside, x0, z0, x1, z1);
  }

  private take(m: Mover, gap: number, lead: number, by: Mover | Body, give: boolean) {
    gap = Math.max(0, gap);
    if (gap >= m.gap) return;
    m.gap = gap; m.lead = lead; m.by = by; m.give = give;
  }

  private check(m: Mover) {
    const now = this.sim.time, a = m.a;
    this.stats.checks++;
    let guest = !!m.course, odd = guest, others = this.guests;
    if (a) {
      for (let k = 0; k < others.length; k++) { const o = others[k]; if (Math.abs(o.x - m.x) < 75 && Math.abs(o.z - m.z) < 75) { guest = true; break; } }
      odd = guest; others = this.strays;
      for (let k = 0; !odd && k < others.length; k++) { const o = others[k]; if (Math.abs(o.x - m.x) < 50 && Math.abs(o.z - m.z) < 50) odd = true; }
    }
    const far = m.off > NEAR * NEAR, walking = m.off < WALK * WALK;
    if (a && far && !odd) {
      if (m.off > 125 * 125 && this.behind(m.x, m.z, 60)) {
        m.n = 0; m.gap = m.wall = m.bar = m.cap = Infinity; m.by = null; m.give = false; m.idle = -9;
        m.due = now + 0.4 + (m.id % 4) * 0.03; return;
      }
    }
    if (a) this.plan(m);
    const short = clamp((m.v * m.v) / 8 + 7 + m.v * 0.5, 9, 30);
    const reach = guest ? this.guess(m) : Math.min(short, Math.max(6, m.limit + 3));
    const waited = m.still > 2, busy = m.gap < Infinity || m.cap < Infinity;
    m.due = now + (waited && m.gap > 0 ? (busy ? 0.25 : 0.4) : !far ? (busy ? 0.1 : guest ? 0.13 : 0.16) : walking ? (busy ? 0.14 : 0.2) : busy ? 0.18 : 0.25) + (m.id % 4) * 0.008;
    const span = Math.max(reach, a ? 0 : 12, Math.min(m.v * 0.4 + 4, 9));
    const walkers = walking && !a?.trip?.urgent ? this.gather(m, span) : 0;
    if (a && !odd) {
      this.gatherPeers(m, a, span);
      if (!this.seen.length && !walkers) {
        m.gap = m.wall = m.bar = m.cap = Infinity; m.lead = 0; m.by = null; m.give = false; m.astride = m.line < 0 && !m.two;
        m.gone = 0; m.traced = -9; m.n = 0; m.idle = now;
        m.due += 0.05;
        return;
      }
    }
    m.idle = -9; m.wide = guest;
    this.trace(m, span);
    if (!a) m.line = m.told < Infinity ? m.told : this.junction(m);
    m.gap = m.wall = m.cap = Infinity; m.lead = 0; m.by = null; m.give = false;
    const ease = now < m.tight;

    const cand = a && !odd ? this.seen : this.around(m.x0 - 11, m.z0 - 11, m.x1 + 11, m.z1 + 11);
    for (let c = 0; c < cand.length; c++) {
      const o = cand[c];
      if (o === m || Math.abs(o.y - m.y) > 3 || (o.a && o.a.dead)) continue;
      if (o.x < m.x0 - o.r || o.x > m.x1 + o.r || o.z < m.z0 - o.r || o.z > m.z1 + o.r) continue;
      const peers = !!a && !!o.a;
      const free = !!o.b && !o.course;
      if (free && (o.b!.siren || (a && (a.trip?.urgent || a.passing === o.b)))) continue;
      if (free && a && !o.known && !o.b!.dwelling && o.hl < 4) continue;
      if ((m.loose === o && now < m.looseTo) || (o.loose === m && now < o.looseTo)) continue;
      const dot = m.dx * o.dx + m.dz * o.dz, lon = (o.x - m.x) * m.dx + (o.z - m.z) * m.dz;
      if (lon < 0 && dot > 0.5 && (peers || lon < -(m.hl + o.hl) || Math.abs((o.z - m.z) * m.dx - (o.x - m.x) * m.dz) < 1)) continue;
      if (peers && (o.a === a!.leader && a!.seen !== o.a && !a!.off && !o.a!.off && dot > 0.9)) continue;
      if (peers && (a!.trip?.urgent || o.a!.trip?.urgent)) continue;
      if (peers && m.two && o.two && (dot < 0.3 || ease)) continue;
      const slim = m.two || o.two;
      let ask = peers ? (slim ? 0 : -0.15) : free ? (slim ? -0.05 : -0.1) : 0.05;
      if (ease) ask = slim ? -0.15 : peers ? -0.3 : -0.25;
      const facing = !slim && dot < -0.8 && Math.abs(m.bend) < 0.5 && Math.abs(o.bend) < 0.5;
      if (facing) ask = Math.min(ask, ease ? -0.32 : -0.2);
      const upTo = peers || (free && a) ? Math.min(m.n - 1, Math.ceil(short / STEP)) : m.n - 1;
      let d0 = meet(m, m.now, 0, o, o.now, 0), bar = -ask;
      const most = peers || free ? 9 : slim ? 0.25 : 0.35;
      if (d0 > bar) bar = d0 + 0.04 < most ? d0 + 0.04 : Math.max(most, d0 + 0.005, bar);
      const W = m.way, O = o.now, rr = m.reachR + o.reachR;
      for (let i = 1; i <= upTo; i++) {
        const qx = O[0] - W[i * 8], qz = O[1] - W[i * 8 + 1], q2 = qx * qx + qz * qz;
        if (q2 > rr * rr && d0 <= -ask) { const k = Math.floor((Math.sqrt(q2) - rr) / (STEP * 3)) - 1; if (k > 0) i += k; continue; }
        const d = meet(m, W, i * 8, o, O, 0);
        if (d <= bar) { if (d0 > -ask && d < d0) { d0 = d; bar = Math.max(-ask, Math.min(d + 0.04, most)); } continue; }
        const at = (i - 1) * STEP;
        let fine = at;
        for (let s = 0.5; s < STEP; s += 0.5) {
          if (this.between(m, i, s / STEP, o) > bar) break;
          fine = at + s;
        }
        const along = m.way[i * 8 + 2] * o.dx + m.way[i * 8 + 3] * o.dz, follow = along > 0.7, lead = follow ? Math.max(0, o.v * along) : 0;
        this.take(m, fine - (follow ? (peers ? 0.6 : 0) : peers ? 0.6 : 1.5), lead, o, false);
        const wall = fine + (follow ? lead * 0.1 : 0);
        if (wall < m.wall) m.wall = wall;
        break;
      }
    }

    if (a) { if (odd) this.flank(m, a, now); m.astride = m.line < 0 && !m.two; }
    else { if (m.off < WALK * WALK) this.survey(m); else if (m.walks.length) { m.walks.length = 0; m.walkAt = m.walkTo = -1e9; } m.astride = m.line < 0 || this.covers(m, 0.5); }
    m.bar = Infinity;
    if (guest) {
      if (m.course) {
        for (let k = 0; k < this.list.length; k++) { const o = this.list[k];
 if (o.x < m.x0 - 60 || o.x > m.x1 + 60 || o.z < m.z0 - 60 || o.z > m.z1 + 60) continue;
          if (o !== m && (o.a || o.course)) this.settle(m, o);
        }
      } else for (let k = 0; k < this.guests.length; k++) this.settle(m, this.guests[k]);
      const w = m.course ? giveWay(this.sim, m) : null;
      if (w?.by) { (this.driver ??= this.make(null, w.by)).b = w.by; this.take(m, w.gap, 0, this.driver, true); m.bar = Math.min(m.bar, w.bar); }
    }
    for (let k = 0; k < walkers; k++) this.person(m, this.walkers[k]);
    this.atLine(m);
    if (!a) this.offWalk(m, now);
  }

  private seen: Mover[] = [];
  private gatherPeers(m: Mover, a: Agent, span: number) {
    const L = this.seen, r = span + m.r + 6;
    L.length = 0;
    const them = this.around(m.x - r, m.z - r, m.x + r, m.z + r);
    for (let k = 0; k < them.length; k++) {
      const o = them[k], rx = o.x - m.x, rz = o.z - m.z, R = span + m.r + o.r + 2;
      if (o === m || !o.a || rx * rx + rz * rz > R * R) continue;
      const lon = rx * m.dx + rz * m.dz, dot = m.dx * o.dx + m.dz * o.dz;
      if (lon < 0 && dot > 0.5) continue;
      if (dot > 0.9 && o.a === a.leader && a.seen !== o.a && !a.off && !o.a.off) continue;
      const across = Math.abs(rz * m.dx - rx * m.dz);
      if (Math.abs(dot) > 0.98 && across > m.hw + o.hw + 0.6 && !a.lane.src && !a.held.length && a.lane.len - a.s > span + m.hl && !a.lane.edge.roundabout && !a.off && !o.a.off && a.shiftGoal === a.shift && this.straight(a, span)) continue;
      if (across > Math.max(10, span * 0.75) + o.r) continue;
      L.push(o);
    }
  }

  private straight(a: Agent, span: number) {
    this.ops.ahead(a, span, G);
    return Math.abs((G.z - a.z) * a.dx - (G.x - a.x) * a.dz) < 0.15 && G.dx * a.dx + G.dz * a.dz > 0.995;
  }

  private flank(m: Mover, a: Agent, now: number) {
    if (a.shift === a.shiftGoal || m.aside) return;
    for (const o of this.around(m.x - 20, m.z - 20, m.x + 20, m.z + 20)) {
      if (!o.b || !o.known || Math.abs(o.y - m.y) > 3) continue;
      const rx = o.x - m.x, rz = o.z - m.z, lon = rx * m.dx + rz * m.dz, lat = rz * m.dx - rx * m.dz;
      if (lon > m.hl + o.hl + 1 || lon < -(m.hl + o.hl + 3 + Math.max(0, o.v - m.v) * 1.5)) continue;
      const side = Math.sign(lat) || 1;
      if (m.dx * o.dx + m.dz * o.dz < 0.7 || Math.abs(lat) > m.hw + o.hw + 1.2 || (a.shiftGoal - a.shift) * side <= 0) continue;
      a.flank = side; a.flanked = now + 0.5; a.shiftV = 0;
      if (a.mood) a.mood.sweepLen = 0;
      return;
    }
  }

  private standOf(m: Mover) {
    if (m.give || m.balking) return 0.5;
    if (m.by && !(m.by instanceof Mover)) return m.astride || m.foot > 8 ? 0.4 : 2.5;
    return 2.5;
  }

  private survey(m: Mover) {
    if (m.odo - m.walkAt < 20) return;
    const L = m.walks;
    let d = -2 * m.hl - 1, from = NaN;
    if (m.walkTo > m.odo) {
      let n = 0;
      for (let k = 0; k < L.length; k += 2) if (L[k + 1] > m.odo - 2 * m.hl - 1) { L[n++] = L[k]; L[n++] = L[k + 1]; }
      L.length = n;
      d = Math.round(m.walkTo - m.odo) + 1;
      if (n && L[n - 1] > m.walkTo) { n -= 2; from = L[n]; L.length = n; }
    } else L.length = 0;
    m.walkAt = m.odo; m.walkTo = m.odo + 80;
    for (; d <= m.walkTo - m.odo + 0.01; d += 1) {
      m.course!.ahead(d, G);
      const on = this.walks.on(G.x + G.dx * m.hl, G.z + G.dz * m.hl, G.dx, G.dz), at = m.odo + d;
      if (on && Number.isNaN(from)) from = at;
      else if (!on && !Number.isNaN(from)) { L.push(from, at); from = NaN; }
    }
    if (!Number.isNaN(from)) L.push(from, m.walkTo + 1);
  }

  private under(m: Mover, d: number, slack = 0.6) {
    const L = m.walks, nose = m.odo + d - slack, tail = m.odo + d - 2 * m.hl + slack;
    for (let k = 0; k < L.length; k += 2) if (L[k] < nose && L[k + 1] > tail) return k;
    return -1;
  }
  private covers(m: Mover, d: number) { return this.under(m, d) >= 0; }

  private offWalk(m: Mover, now: number) {
    const was = m.balking;
    m.balking = false;
    const rest = Math.min(m.gap < Infinity && m.lead < 1 ? m.gap - this.standOf(m) : Infinity, m.queue);
    const k = rest < 60 && now > m.push && !this.covers(m, 0) ? this.under(m, Math.max(0, rest)) : -1;
    if (k >= 0) {
      let i = k, stop = m.walks[k] - m.odo - 1;
      for (let n = 0; n < 3 && stop > 0 && (i = this.under(m, stop)) >= 0; n++) stop = m.walks[i] - m.odo - 1;
      const room = stop >= -0.5 || (was && stop > -1.5);
      if (room && ((was && m.v < 3) || (m.v * m.v) / 7 < stop + 0.8) && stop < rest) {
        if (m.balk < 0 && m.still > 0.5) m.balk = now;
        if (m.balk >= 0 && now - m.balk > 8) { m.push = now + 15; m.balk = -1; return; }
        if (!m.by || m.gap >= Infinity || m.lead >= 1) { m.by = null; m.give = false; }
        m.balking = true; m.gap = Math.max(0, stop) + 0.5; m.lead = 0;
        return;
      }
    }
    if (m.v > 2.5) m.balk = -1;
  }

  private junction(m: Mover) {
    const now = this.sim.time;
    if (now - m.readAt > 1.5 && (m.readAt < 0 || m.odo - m.readOdo > 2 || now - m.readAt > 6)) {
      m.readAt = now; m.readOdo = m.odo; m.read = Infinity;
      const W = m.way;
      for (const e of this.sim.g.edgesNear(m.x, m.z, 70)) {
        const n = e.to;
        if (!n.group || n.minor || e.internal || !(e.cls & (CAR | BUS)) || !e.lanes.length) continue;
        const l = e.lanes[0];
        l.path.at(l.len, G);
        const along = G.dx * m.dx + G.dz * m.dz, d = (G.x - m.x) * m.dx + (G.z - m.z) * m.dz;
        const inside = Math.hypot(n.group.x - m.x, n.group.z - m.z) < Math.hypot(n.group.x - G.x, n.group.z - G.z) + m.hl * 0.6;
        if (inside) { m.read = -1; break; }
        if (along < 0.7 || d < m.hl) continue;
        const i = Math.min(m.n - 1, Math.round((d - m.hl) / STEP)) * 8, rx = W[i] + W[i + 2] * m.len0 - G.x, rz = W[i + 1] + W[i + 3] * m.len0 - G.z;
        if (Math.abs(rx * G.dx + rz * G.dz) < 4 && Math.abs(rz * G.dx - rx * G.dz) < e.width / 2 + 2) m.read = Math.min(m.read, d - m.hl - 1);
      }
    }
    return m.read === Infinity ? Infinity : Math.max(-1, m.read - (m.odo - m.readOdo));
  }

  private atLine(m: Mover) {
    if (m.course && m.gap < Infinity && !m.give && m.lead < 1 && m.line >= 0 && m.gap > m.line + 1 && m.gap < m.line + (m.by instanceof Mover ? 28 : 20) && (m.v * m.v) / 8 < m.line + 1 && m.still < (m.by instanceof Mover ? 20 : 12)) m.gap = Math.max(0, m.line) + (m.by instanceof Mover ? 2.5 : m.foot > 8 ? 0.4 : 2.5);
  }

  private mid = new Float64Array(8);
  private between(m: Mover, i: number, t: number, o: Mover) {
    const W = m.way, M = this.mid, p = (i - 1) * 8, q = i * 8;
    for (let k = 0; k < m.parts * 4; k += 4) {
      M[k] = W[p + k] + (W[q + k] - W[p + k]) * t; M[k + 1] = W[p + k + 1] + (W[q + k + 1] - W[p + k + 1]) * t;
      const x = W[p + k + 2] + (W[q + k + 2] - W[p + k + 2]) * t, z = W[p + k + 3] + (W[q + k + 3] - W[p + k + 3]) * t, l = Math.hypot(x, z) || 1;
      M[k + 2] = x / l; M[k + 3] = z / l;
    }
    return meet(m, M, 0, o, o.now, 0);
  }


  private zone = { i0: 0, i1: 0, j0: 0, j1: 0, dot: 0 };

  private cross(m: Mover, o: Mover, slack: number) {
    const S = this.zone, W = m.way, V = o.way, j0 = Math.floor(o.gone / STEP);
    const lastI = Math.min(m.n - 1, Math.ceil(m.limit / STEP)), lastJ = Math.min(o.n - 1, j0 + Math.ceil(o.limit / STEP));
    S.i0 = S.j0 = 1e9; S.i1 = S.j1 = -1;
    for (let i = 0; i <= lastI; i++) {
      const x = W[i * 8], z = W[i * 8 + 1];
      if (x < o.x0 - m.r || x > o.x1 + m.r || z < o.z0 - m.r || z > o.z1 + m.r) { if (S.i1 >= 0) break; continue; }
      const rr = m.reachR + o.reachR, hop = STEP * 3;
      for (let j = j0; j <= lastJ; j++) {
        const qx = V[j * 8] - x, qz = V[j * 8 + 1] - z, q2 = qx * qx + qz * qz;
        if (q2 > rr * rr) { const k = Math.floor((Math.sqrt(q2) - rr) / hop) - 1; if (k > 0) j += k; continue; }
        const d = meet(m, W, i * 8, o, V, j * 8);
        if (d < -slack) continue;
        if (d < 0.35 && !m.two && !o.two && W[i * 8 + 2] * V[j * 8 + 2] + W[i * 8 + 3] * V[j * 8 + 3] < -0.85) continue;
        if (i < S.i0) { S.i0 = i; S.dot = W[i * 8 + 2] * V[j * 8 + 2] + W[i * 8 + 3] * V[j * 8 + 3]; }
        if (j < S.j0) S.j0 = j;
        if (j > S.j1) S.j1 = j;
        S.i1 = i;
      }
      if (S.i1 >= 0 && (S.i1 < i || i - S.i0 > 16)) break;
    }
    return S.i1 >= 0;
  }

  private rank(m: Mover, o: Mover, d: number, t: number, waited: number) {
    let s = -t;
    if (m.v > 2 && d < (m.v * m.v) / (m.course ? 9 : 12)) s += 10;
    const facing = m.dx * o.dx + m.dz * o.dz < -0.5;
    if (facing && m.bend > 0.5 && Math.abs(o.bend) < 0.4) s -= 2.5;
    else if (Math.abs(m.bend) > 0.6 && Math.abs(o.bend) < 0.4) s -= 0.8;
    if (m.line < 0 && o.line >= 0) s += 4;
    if (m.two) s -= 1;
    if (m.course) s += 0.3;
    return s + Math.min(waited, 20) * 0.2;
  }

  private balked(m: Mover, o: Mover, d: number) {
    if (m.limit < d) return true;
    return m.still > 1 && m.by !== null && m.by !== o && m.gap - m.gone < d + 1;
  }

  private settle(m: Mover, o: Mover) {
    const now = this.sim.time;
    if (Math.abs(o.x - m.x) > 110 || Math.abs(o.z - m.z) > 110 || Math.abs(o.y - m.y) > 3) return;
    if (o.a && (o.a.dead || o.a.parked || o.a.mood?.resting)) return;
    const dot = m.dx * o.dx + m.dz * o.dz, lon = (o.x - m.x) * m.dx + (o.z - m.z) * m.dz, lat = (o.z - m.z) * m.dx - (o.x - m.x) * m.dz;
    if (dot > 0.9 && Math.abs(lat) < 1.3) return;
    if (dot < -0.5 && lon < -m.hl - o.hl) return;
    if (o.x + 60 < m.x0 || o.x - 60 > m.x1 || o.z + 60 < m.z0 || o.z - 60 > m.z1) return;
    const low = m.id < o.id, key = low ? m.id * 1e6 + o.id : o.id * 1e6 + m.id;
    let p = this.pacts.size ? this.pacts.get(key) : undefined;
    if (p && now - p.seen > 1) { this.pacts.delete(key); p = undefined; }
    let M = this.meets.get(key);
    const lm = Math.min(m.limit, 60) + m.odo, lo = Math.min(o.limit, 60) + o.odo, here = m.odo - m.gone;
    let dm: number, em: number, dO: number, eO: number, along: number;
    if (M && now < M.until && Math.abs((low ? M.lm - lm : M.lo - lm)) < 4 && Math.abs((low ? M.lo : M.lm) - lo) < 4 && (M.m0 === Infinity || (M.m0 > (low ? m.odo : o.odo) + 2 && M.o0 > (low ? o.odo : m.odo) + 2))) {
      if (M.m0 === Infinity) return;
      dm = (low ? M.m0 : M.o0) - here; em = (low ? M.m1 : M.o1) - here; dO = (low ? M.o0 : M.m0) - o.odo; eO = (low ? M.o1 : M.m1) - o.odo; along = M.dot;
    } else {
      if (o.a && (now - o.traced > (o.still > 1 ? 0.8 : 0.4) || (!o.wide && now - o.traced > 0.2))) {
        const R = (m.n * STEP) + clamp(o.v * 3.2 + 10, 20, 45) + m.r + o.r + 4;
        if ((o.x - m.x) ** 2 + (o.z - m.z) ** 2 > R * R) return;
        this.plan(o); this.retrace(o, this.guess(o)); o.wide = true;
      }
      if (o.n < 2 || m.x1 < o.x0 || m.x0 > o.x1 || m.z1 < o.z0 || m.z0 > o.z1) return;
      if (!M) this.meets.set(key, (M = { until: 0, m0: 0, m1: 0, o0: 0, o1: 0, dot: 0, lm: 0, lo: 0 }));
      const l2 = Math.min(o.limit, 60) + o.odo;
      M.lm = low ? lm : l2; M.lo = low ? l2 : lm;
      M.until = now + (p ? 0.3 : m.off > NEAR * NEAR || o.v < 0.5 ? 0.6 : 0.4);
      if (!this.cross(m, o, p ? 0.3 : 0.15)) { M.m0 = Infinity; return; }
      const S = this.zone;
      dm = Math.max(0, (S.i0 - 0.5) * STEP); em = (S.i1 + 0.5) * STEP;
      dO = Math.max(0, (S.j0 - 0.5) * STEP - o.gone); eO = (S.j1 + 0.5) * STEP - o.gone; along = M.dot = S.dot;
      if (low) { M.m0 = here + dm; M.m1 = here + em; M.o0 = o.odo + dO; M.o1 = o.odo + eO; }
      else { M.o0 = here + dm; M.o1 = here + em; M.m0 = o.odo + dO; M.m1 = o.odo + eO; }
    }
    if (dm <= 0 || dO <= 0) { if (p) this.pacts.delete(key); return; }
    const joining = along > 0.8;
    if (!p) {
      const tm = eta(m.v, dm, accOf(m)), to = eta(o.v, dO, accOf(o));
      if (Math.max(tm, to) > HORIZON + 1 || Math.min(tm, to) > HORIZON - 1) return;
      const cm = eta(m.v, em, accOf(m)), co = eta(o.v, eO, accOf(o));
      if (cm + 1.2 < to || co + 1.2 < tm) return;
      const sm = this.balked(m, o, dm), so = this.balked(o, m, dO);
      if (sm && so) return;
      let mine = sm !== so ? so : joining && dot > 0.5 && Math.abs(lon) > (m.hl + o.hl) * 0.6 ? lon < 0 : this.rank(m, o, dm, tm, m.given) > this.rank(o, m, dO, to, o.given);
      const stuckOn = (w: Mover, d: number) => w.v > 4 && d < (w.v * w.v) / 12;
      if (mine ? stuckOn(o, dO) : stuckOn(m, dm)) { mine = !mine; if (mine ? stuckOn(o, dO) : stuckOn(m, dm)) return; }
      p = { first: mine ? m : o, second: mine ? o : m, since: now, seen: now, swaps: 0 };
      this.pacts.set(key, p);
      this.stats.yields++;
    }
    p.seen = now;
    if (p.first === m) return;

    if ((now - p.since > 1.2 + p.swaps * 3 && ((this.balked(o, m, dO) && !this.balked(m, o, dm)) || (p.swaps < 2 && o.still > 3.5 && m.still > 3.5))) || (now - p.since > 10 + p.swaps * 4 && m.still > 8)) {
      p.swaps++;
      p.first = m; p.second = o; p.since = now; this.stats.swaps++;
      return;
    }
    let stop = dm - (joining ? 1.5 : m.two ? 1.2 : 2);
    if (m.line >= 0 && m.line < stop && dm < m.line + 30 && (m.v * m.v) / 9 < m.line + 1) stop = m.line;
    this.take(m, stop, joining ? Math.max(0, o.v * 0.8) : 0, o, true);
    const edge = dm + 0.3;
    if (!joining && (m.v * m.v) / 14 < edge + 0.5 && eta(o.v, dO, accOf(o)) < 3.5 && !this.balked(o, m, dO)) m.bar = Math.min(m.bar, Math.max(edge, (m.v * m.v) / 16));
  }

  private retrace(o: Mover, reach: number) {
    const gone = o.gone;
    this.trace(o, reach);
    if (o.gap < Infinity) o.gap = Math.max(0, o.gap - gone);
    if (o.wall < Infinity) o.wall = Math.max(0, o.wall - gone);
    if (o.bar < Infinity) o.bar = Math.max(0, o.bar - gone);
  }


  private onRoad(x: number, z: number) {
    if (!this.roads.length) return true;
    if (!this.regions) {
      const R = (this.regions = new Regions<Road>((r) => {
        const hw = halfOf(r);
        for (let i = 1; i < r.points.length; i++) {
          const [ax, az] = r.points[i - 1], [bx, bz] = r.points[i];
          if ((bx - ax) ** 2 + (bz - az) ** 2 < 0.0025) continue;
          this.segs.insert({ ax, az, ex: bx - ax, ez: bz - az, l2: (bx - ax) ** 2 + (bz - az) ** 2, hw }, { minX: Math.min(ax, bx) - hw - 1, maxX: Math.max(ax, bx) + hw + 1, minZ: Math.min(az, bz) - hw - 1, maxZ: Math.max(az, bz) + hw + 1 });
        }
      }));
      for (const r of this.roads) if (isDrivable(r) && !r.tunnel && r.points.length > 1) {
        let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
        for (const p of r.points) { x0 = Math.min(x0, p[0]); x1 = Math.max(x1, p[0]); z0 = Math.min(z0, p[1]); z1 = Math.max(z1, p[1]); }
        const g = halfOf(r) + 1;
        R.add(r, x0 - g, z0 - g, x1 + g, z1 + g);
      }
    }
    this.regions.need(x, z);
    const c = this.segs.at(x, z);
    if (c) for (const s of c) {
      const t = clamp(((x - s.ax) * s.ex + (z - s.az) * s.ez) / s.l2, 0, 1), dx = s.ax + s.ex * t - x, dz = s.az + s.ez * t - z;
      if (dx * dx + dz * dz < s.hw * s.hw) return true;
    }
    return false;
  }

  private inRoad(b: Body) {
    if (b.crossing) return true;
    const c = (b.road ??= { x: 1e9, z: 0, on: false });
    if (Math.abs(c.x - b.x) + Math.abs(c.z - b.z) > 0.6) { c.x = b.x; c.z = b.z; c.on = this.onRoad(b.x, b.z); }
    return c.on;
  }

  private walkers: Body[] = [];

  startles(a: Agent) {
    const all = this.sim.bodies;
    for (let k = 0; k < all.length; k++) {
      const b = all[k], rx = b.x - a.x, rz = b.z - a.z;
      if (rx > 27 || rx < -27 || rz > 27 || rz < -27 || b.kind !== 'ped') continue;
      if (rx * a.dx + rz * a.dz > -0.5 && Math.abs(rz * a.dx - rx * a.dz) < 3.6 && rx * rx + rz * rz < 27 * 27 && this.inRoad(b)) return true;
    }
    return false;
  }

  private gather(m: Mover, span: number) {
    const L = this.walkers;
    L.length = 0;
    if (!this.feet.count) return 0;
    const far = Math.min(MOST * STEP, Math.max(span + 5, Math.max(m.v, 6) * 1.8 + 4)) + m.r + 1;
    if (m.a) this.ops.ahead(m.a, far, G); else m.course!.ahead(far, G);
    const turning = Math.abs((G.z - m.z) * m.dx - (G.x - m.x) * m.dz) > 2 || (G.x - m.x) * m.dx + (G.z - m.z) * m.dz < far - 2;
    const g = m.hw + (turning ? far + 5 : 10), fx = turning ? m.x : m.x + m.dx * far, fz = turning ? m.z : m.z + m.dz * far;
    this.feet.into(L, Math.min(m.x, fx) - g, Math.min(m.z, fz) - g, Math.max(m.x, fx) + g, Math.max(m.z, fz) + g);
    let n = 0;
    for (let k = 0; k < L.length; k++) {
      const b = L[k], rx = b.x - m.x, rz = b.z - m.z, lf = rx * m.dx + rz * m.dz;
      if (rx * rx + rz * rz > (far + 5) ** 2 || lf < -m.hl - (turning ? 10 : 2)) continue;
      if (!turning && Math.abs(rz * m.dx - rx * m.dz) > m.hw + 9) continue;
      L[n++] = b;
    }
    return n;
  }

  private person(m: Mover, b: Body) {
    if (Math.abs((b.y ?? m.y) - m.y) > 3) return;
    const rx = b.x - m.x, rz = b.z - m.z, lf = rx * m.dx + rz * m.dz, lr = rz * m.dx - rx * m.dz;
    const sp = b.vx === 0 && b.vz === 0 ? 0 : Math.sqrt(b.vx * b.vx + b.vz * b.vz), moving = sp > 0.3, impatient = m.foot > 8, car = !m.two;

    const edge = m.hw + ALARM_SIDE + 0.15, ahead = lf - m.hl;
    if (car && lf > 0 && Math.abs(lr) < edge + 4 && ahead < Math.max(m.v, 5) * 1.6 + 3) {
      const vl = m.dx * b.vz - m.dz * b.vx, t = clamp(ahead / Math.max(m.v, 4) + 0.2, 0.4, 1.3);
      const end = lr + vl * t, lo = Math.min(lr, end), hi = Math.max(lr, end), off = lo > 0 ? lo : hi < 0 ? -hi : 0;
      const safe = Math.max(ALARM_V - 0.25, ahead / (ALARM_T + 0.2));
      if (off < edge && safe < m.cap && (b.crossing || this.inRoad(b) || !this.onRoad(m.x, m.z))) m.cap = safe;
    }

    if (b.x < m.x0 - 5 || b.x > m.x1 + 5 || b.z < m.z0 - 5 || b.z > m.z1 + 5) return;
    const worn = m.foot > 15 && !b.crossing;
    const side = worn ? 0.05 : b.ai ? 0.15 : m.two || (impatient && !moving) ? 0.25 : 0.35;
    if (car && lf < 0) return;
    const W = m.way, here = near(m, m.now, 0, b.x, b.z), beside = lf < m.hl + 0.3 && Math.abs(lr) > m.hw;
    const flank = car ? lf < m.hl - (impatient || m.astride ? 1 : 2.5) && (lf < 0 || here < 1.2) : beside;
    if (flank) return;
    const brief = impatient || m.astride;
    const keen = m.foot > (m.astride ? 5 : 10);
    const look = !moving || beside || worn ? 0 : b.crossing ? (keen ? 0.7 : brief ? 1.1 : m.a ? 2 : 3) : brief ? (keen ? 0 : 0.4) : b.ai ? 0.4 : m.a ? 0.8 : 1.4;
    const span = m.reachR + (look > 0 ? 5.5 : side), hop = STEP * 3;
    for (let i = 1; i < m.n; i++) {
      const d = i * STEP, q = i * 8;
      if (d - STEP > m.gap) return;
      const qx = b.x - W[q], qz = b.z - W[q + 1], q2 = qx * qx + qz * qz;
      if (q2 > span * span) { const k = Math.floor((Math.sqrt(q2) - span) / hop) - 1; if (k > 0) i += k; continue; }
      const g = near(m, W, q, b.x, b.z);
      let hit = g < side && g < here - 0.03 && !((beside || keen) && g > 0.1);
      const solid = hit && g < Math.min(0.25, here);
      if (!hit && look > 0 && g < Math.min(5.5, 0.3 + sp * look) && (b.crossing || Math.abs(W[q + 2] * b.vx + W[q + 3] * b.vz) < 0.7 * sp)) {
        const t = eta(m.v, d, accOf(m)), until = Math.min(look, t + (m.v < 1 ? 1.4 : 1.6), m.a && b.far ? walkLeft(b, sp) : Infinity);
        if (!(keen && d > 12)) for (let u = Math.min(until, Math.max(0.3, t - 0.3)); u <= until + 0.01 && !hit; u += 0.6) hit = near(m, W, q, b.x + b.vx * u, b.z + b.vz * u) < 0.3;
      }
      if (!hit) continue;
      const at = d - STEP;
      this.take(m, m.course && (m.astride || impatient) ? at : at - 0.3, 0, b, false);
      if (solid && at < m.wall && (m.v < 5 || at > (m.v * m.v) / 20)) m.wall = at;
      return;
    }
  }


  wait: Wait = 'none';
  lead = 0;

  gap(a: Agent): number {
    const m = a.mover;
    if (!m || m.gap === Infinity || !m.by || this.sim.time - m.traced > 1) return Infinity;
    const g = Math.max(0, m.gap - m.gone), peers = m.by instanceof Mover && !!m.by.a;
    this.lead = m.lead;
    if (m.give) this.wait = 'yield';
    else if (!(m.by instanceof Mover)) this.wait = 'ped';
    else this.wait = peers ? 'queue' : 'blocked';
    return g;
  }

  blame(a: Agent) {
    const by = a.mover!.by!;
    if (by instanceof Mover) {
      if (by.a) { a.leader ??= by.a; if (this.wait !== 'yield') { a.seen = by.a; } }
      else if (this.wait !== 'yield') a.blocker = by.b;
    } else a.blocker = by;
  }

  stand(a: Agent) {
    const m = a.mover!;
    if (m.give) return 0.5;
    if (this.wait === 'ped') return m.two ? 1.2 : m.foot > 8 || m.astride ? 1.2 : 2.5;
    return m.by instanceof Mover && m.by.a ? 1 : a.h.gap + 0.5;
  }

  eager(a: Agent) { const m = a.mover; return !!m && (m.n > 0 || this.sim.time - m.idle < 1) && !a.trip?.urgent && (m.foot > 10 || (m.astride && m.foot > 5) || a.stuck > 14); }
  queued(b: Body) { const m = b.mover; return !!m?.course && m.still < 40; }

  yielding(a: Agent) { return a.mover?.give ?? false; }

  bound(a: Agent, ds: number, dt: number) {
    const m = a.mover;
    if (!m || (m.cap === Infinity && m.wall === Infinity && m.bar === Infinity) || this.sim.time - m.traced > 1) return ds;
    if (m.cap < a.v) {
      const goal = m.cap, was = a.v;
      a.v = Math.max(goal, a.v - (a.v > goal * 1.15 ? 14 : 8) * dt);
      a.acc = Math.min(a.acc, -2);
      ds *= a.v / was;
    }
    const wall = Math.min(m.wall, m.bar) - m.gone;
    if (ds > wall) { ds = Math.max(0, wall); a.v = Math.min(a.v, m.lead); a.acc = Math.min(a.acc, 0); }
    return ds;
  }

  ease(a: Agent, ac: number) {
    const m = a.mover;
    if (!m || a.v < 1 || (m.cap === Infinity && m.wall === Infinity && m.bar === Infinity)) return ac;
    if (m.cap < a.v - 0.2) ac = Math.min(ac, -clamp(2 + (a.v - m.cap) * 3, 2, 8));
    const wall = Math.min(m.wall, m.bar) - m.gone;
    if (wall < Infinity && a.v > m.lead) { const need = (a.v * a.v - m.lead * m.lead) / (2 * Math.max(0.5, wall - 0.5)); if (need > 3.5) ac = Math.min(ac, -Math.min(9, need * 1.2)); }
    return ac;
  }

  cap(a: Agent) { const m = a.mover; return m && this.sim.time - m.traced <= 1 ? m.cap : Infinity; }
}
