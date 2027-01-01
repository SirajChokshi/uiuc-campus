import { clamp, sample, turnAngle, wrap, yawOf } from '../path.ts';
import { arc, manoeuvre, type Arc } from './manoeuvre.ts';
import { OPEN, type Proj, type Track } from './track.ts';

export interface Obstacle {
  x: number; y: number; z: number;
  vx: number; vz: number;
  dx: number; dz: number;
  hl: number; hw: number;
  kind: 'car' | 'person' | 'rival' | 'target';
  hard?: boolean;
  rider?: boolean;
  ref?: unknown;
  patience?: number;
  still?: number;
}

export interface Scenery {
  solid(x: number, z: number): boolean;
  blocked(ax: number, az: number, bx: number, bz: number, hw: number, y?: number): boolean;
}
export const openGround: Scenery = { solid: () => false, blocked: () => false };

export interface Spec { accel: number; brake: number; grip: number; top: number; hl: number; hw: number }

export interface Command {
  speed: number;
  cruise: number;
  push: number;
  grip: number;
  brake: number;
  margin: number;
  stopGap: number;
  weave: boolean;
  stopAt: number;
  pace: number;
  hold: number;
  bias: number;
  ram: number;
  patience: number;
  lanes: boolean;
  grouped: boolean;
  shy: boolean;
  spill: number;
}

export const command = (): Command => ({ speed: 15, cruise: 0, push: 1, grip: 1, brake: 6, margin: 0.4, stopGap: 3, weave: true, stopAt: Infinity, pace: 0, hold: NaN, bias: 0, ram: 0, patience: 0, lanes: false, grouped: false, shy: false, spill: 1.5 });

type Wait = 'none' | 'queue' | 'ped' | 'blocked' | 'held';
const M = { x: 0, z: 0, dx: 0, dz: 0, hl: 0, hw: 0 };

interface Seen { o: Obstacle; s: number; lat: number; ext: number; len: number; v: number; vl: number; gap: number; cross: boolean }

const A = sample(), Q: Proj = { s: 0, lat: 0, dist: 0 };
const toward = (v: number, t: number, d: number) => (v < t ? Math.min(t, v + d) : Math.max(t, v - d));
export const reach = (d: number, v: number, brake: number) => (d >= 0 ? Math.sqrt(v * v + 2 * brake * d) : Math.max(0, v + d * 1.2));

export function overlap(x: number, z: number, fx: number, fz: number, hw: number, hl: number, o: { x: number; z: number; dx: number; dz: number; hw: number; hl: number }) {
  const rx = o.x - x, rz = o.z - z, r = hl + o.hl + hw;
  if (rx * rx + rz * rz > r * r) return false;
  const c = Math.abs(fx * o.dx + fz * o.dz), sn = Math.abs(fx * o.dz - fz * o.dx);
  if (Math.abs(rx * fx + rz * fz) > hl + o.hl * c + o.hw * sn) return false;
  if (Math.abs(-rx * fz + rz * fx) > hw + o.hl * sn + o.hw * c) return false;
  if (Math.abs(rx * o.dx + rz * o.dz) > o.hl + hl * c + hw * sn) return false;
  return Math.abs(-rx * o.dz + rz * o.dx) <= o.hw + hl * sn + hw * c;
}

function depthOf(x: number, z: number, fx: number, fz: number, hw: number, hl: number, o: Obstacle) {
  const rx = o.x - x, rz = o.z - z, c = Math.abs(fx * o.dx + fz * o.dz), sn = Math.abs(fx * o.dz - fz * o.dx);
  return Math.min(hl + o.hl * c + o.hw * sn - Math.abs(rx * fx + rz * fz), hw + o.hl * sn + o.hw * c - Math.abs(-rx * fz + rz * fx),
    o.hl + hl * c + hw * sn - Math.abs(rx * o.dx + rz * o.dz), o.hw + hl * sn + hw * c - Math.abs(-rx * o.dz + rz * o.dx));
}

export class Pilot {
  x: number; y: number; z: number; yaw: number; v = 0;
  spec: Spec;
  scene: Scenery;
  track: Track | null = null;
  s = 0;
  lat = 0;
  line = 0;
  private aim = 0;
  steer = 0;
  acc = 0;
  stuck = 0;
  tries = 0;
  wait: Wait = 'none';
  offRoad = false;
  blocker: Obstacle | null = null;
  moving = 0;
  touching: Obstacle | null = null;
  private ramming = false;
  private reverse = 0;
  private reverseSteer = 0;
  private stall = 0;
  private queued = 0;
  private think = 0;
  private tryX = 0; private tryZ = 0;
  private seen: Seen[] = [];
  private pool: Seen[] = [];
  private cands: number[] = [];
  private walled = false;
  private backOut = 0;
  private swerve = 0;
  private swerveT = 0;
  passes = 0;
  private passing = false;
  private linger = 0;
  private lo = 0; private hi = 0; private wide = 0;
  limit = Infinity; private why: Wait = 'none'; private gentle = false;

  constructor(x: number, y: number, z: number, yaw: number, spec: Spec, scene: Scenery = openGround) {
    this.x = x; this.y = y; this.z = z; this.yaw = yaw; this.spec = spec; this.scene = scene;
  }
  get fx() { return -Math.sin(this.yaw); }
  get fz() { return -Math.cos(this.yaw); }
  get reversing() { return this.reverse > 0 || this.plan.length > 0; }
  private plan: Arc[] = [];
  private planDone = 0;
  private planStuck = 0;

  extricate(obs: Obstacle[]) {
    const t = this.track;
    if (!t) return false;
    const s0 = this.s, q: Proj = { s: 0, lat: 0, dist: 0 }, end = Math.min(s0 + 16, t.len - 1), G = t.at(end + 4, sample(), t.home[t.idx(end)]);
    const standing = obs.filter((o) => Math.abs(o.y - this.y) < 3.5 && Math.abs(o.vx) + Math.abs(o.vz) < 6);
    const wasSolid = this.scene.solid(this.x, this.z), off = this.offRoad;
    const plan = manoeuvre(this, this.spec.hw, this.spec.hl, standing, (x, z, fx, fz) => {
      t.project(x, z, s0 - 15, end + 15, q);
      const i = t.idx(q.s), align = 1 - (fx * t.dx[i] + fz * t.dz[i]);
      const side = Math.max(0, t.lo[i] - 1 - q.lat, q.lat - t.hi[i] - 1);
      if (q.s > end && side < 1.2 && align < 0.2) return 0;
      return Math.hypot(G.x - x, G.z - z) * 0.5 + Math.max(0, end - q.s) * 0.5 + side * 1.5 + align * 6 + 0.01;
    }, (x, z) => !wasSolid && off && this.scene.solid(x, z));
    if (!plan?.length) return false;
    this.plan = plan; this.planDone = 0; this.planStuck = 0; this.reverse = 0; this.v = 0;
    return true;
  }

  private follow(dt: number, obs: Obstacle[]) {
    const a = this.plan[0], { hl, hw } = this.spec;
    const i = Math.min(this.plan.length - 1, 1), b = this.plan[i];
    if (obs.some((o) => (Math.abs(o.vx) + Math.abs(o.vz) > 1.5 || o.kind === 'person') && Math.abs(o.y - this.y) < 3.5 && overlap(b.x, b.z, -Math.sin(b.yaw), -Math.cos(b.yaw), hw + 0.4, hl + 0.6, o))) {
      this.v = 0;
      if ((this.planStuck += dt) > 4) this.abort();
      return;
    }
    this.v = toward(this.v, a.dir > 0 ? 3.6 : -2.8, 5 * dt);
    if (this.v * a.dir < 0) { this.v = 0; return; }
    const d = Math.min(Math.abs(this.v) * dt, a.len - this.planDone), px = this.x, pz = this.z, pyaw = this.yaw;
    this.steer = toward(this.steer, a.steer, dt * 3);
    arc(this, a.steer, d * a.dir, hl);
    if (this.settle(obs, px, pz, pyaw)) { this.abort(); return; }
    this.planDone += d; this.acc = 0; this.wait = 'none';
    if (this.planDone >= a.len - 1e-6) {
      this.plan.shift(); this.planDone = 0;
      if (this.plan[0] && this.plan[0].dir !== a.dir) this.v = 0;
      if (!this.plan.length) { const keep = Math.max(0, this.v); this.relocate(); this.reset(); this.v = keep; this.steer = a.steer; }
    }
  }
  private abort() { this.plan = []; this.v = 0; this.relocate(); }
  private relocate() {
    const t = this.track!;
    t.project(this.x, this.z, this.s - 30, this.s + 40, Q);
    this.s = clamp(Q.s, 0, t.len); this.lat = this.aim = this.line = Q.lat; this.passing = this.borrowed = false; this.way = 0; this.think = 0;
  }

  setTrack(t: Track | null, window = 40) {
    const old = this.track, keep = old && this.passing ? old.at(this.s + 12, sample(), this.line) : null;
    const kept = old && this.way !== 0 && !keep ? old.at(this.s + 12, sample(), this.way) : null;
    this.track = t; this.plan = [];
    if (!t) return;
    t.project(this.x, this.z, 0, window, Q);
    this.s = clamp(Q.s, 0, t.len);
    this.lat = Q.lat;
    this.aim = this.line = clamp(Q.lat, -12, 12);
    this.passing = false; this.moving = 0;
    this.way = 0;
    if (kept) { t.project(kept.x, kept.z, this.s, this.s + 30, Q); if (Q.dist < 8) this.way = this.snap(Q.lat, Q.s); }
    if (keep) {
      t.project(keep.x, keep.z, this.s, this.s + 30, Q);
      const i = t.idx(Q.s);
      if (Q.lat > Math.min(t.lo[i], t.opposed?.[i] ?? 0) - 3 && Q.lat < t.hi[i] + 3) { this.line = Q.lat; this.passing = true; }
    }
    this.think = 0;
  }

  reset() { this.stuck = 0; this.tries = 0; this.stall = 0; this.queued = 0; this.reverse = 0; this.steer = 0; this.plan = []; }

  halt(dt: number, dec = 6) {
    this.acc = this.v > 0.1 ? -dec : 0;
    this.v = toward(this.v, 0, dec * dt);
    this.reverse = 0; this.plan = [];
    this.move(dt);
  }

  bends(c: Command) {
    const t = this.track!, g = this.spec.grip * c.grip, far = 15 + (this.v * this.v) / (2 * c.brake);
    let lim = c.speed;
    const i0 = t.idx(this.s - 2), i1 = t.idx(this.s + far), every = Math.max(1, Math.round(4 / t.step));
    for (let i = i0; i <= i1; i += every) {
      const k = Math.abs(t.curv[i]);
      if (k < 0.004) continue;
      const vc = Math.max(4.5, Math.sqrt(g / k));
      if (vc < lim) lim = Math.min(lim, reach(Math.max(0, i * t.step - this.s - 3), vc, c.brake));
    }
    return lim;
  }

  private finish(c: Command, want: number) {
    if (c.stopAt === Infinity) return want;
    const d = c.stopAt - this.s;
    if (c.pace < 0.5) return d < 0.6 ? 0 : Math.min(want, Math.max(1.2, reach(d - 0.3, 0, c.brake * 0.7)));
    return Math.min(want, d > 0 ? Math.min(reach(d + 4, 0, this.spec.brake * 0.9) + 2, reach(d, c.pace, c.brake * 0.6), c.pace + d * 1.0 + 1) : Math.max(0, c.pace + d * 0.8));
  }

  glide(dt: number, c: Command) {
    const t = this.track;
    if (!t) { this.halt(dt); return; }
    this.reverse = 0; this.stuck = 0; this.plan = []; this.wait = 'none'; this.blocker = null;
    const want = this.finish(c, this.bends(c));
    this.pace(want, c, dt, false);
    this.s = Math.min(t.len, this.s + this.v * dt);
    this.line = this.aim = toward(this.aim, t.home[t.idx(this.s)] + c.bias, dt * 1.5);
    t.at(this.s, A, this.aim);
    const k = Math.min(1, dt * 3);
    const ex = (A.x - this.x) * k, ez = (A.z - this.z) * k;
    this.x += ex; this.z += ez;
    this.yaw = wrap(this.yaw + wrap(yawOf(A.dx, A.dz) - this.yaw) * Math.min(1, dt * 4));
    this.lat = this.aim; this.steer = 0; this.offRoad = t.kind[t.idx(this.s)] === OPEN;
    if (want < 0.5) this.wait = 'held';
  }

  private pace(want: number, c: Command, dt: number, hard: boolean) {
    const dv = want - this.v, sp = this.spec;
    let a: number;
    if (dv > 0) a = Math.min(dv * 2.5 + 0.5, sp.accel * c.push * clamp(1.15 - (0.75 * Math.max(0, this.v)) / sp.top, 0.3, 1));
    else a = -Math.min(hard ? sp.brake * 1.4 : sp.brake, -dv * (hard ? 6 : 2.5) + (want < 0.1 ? 2 : 0.3));
    const nv = toward(this.v, want, Math.abs(a) * dt);
    this.acc += ((nv - this.v) / dt - this.acc) * Math.min(1, dt * 8);
    this.v = nv;
  }

  private move(dt: number) {
    if (Math.abs(this.v) < 1e-3) return;
    const wb = this.spec.hl * 1.2, fx = this.fx, fz = this.fz;
    const maxRate = (this.spec.grip * 1.6) / Math.max(3, Math.abs(this.v));
    const rate = clamp((this.v * Math.tan(this.steer)) / wb, -maxRate, maxRate);
    const bx = this.x - fx * wb * 0.5, bz = this.z - fz * wb * 0.5;
    this.yaw = wrap(this.yaw + rate * dt);
    const mx = -Math.sin(this.yaw - (rate * dt) / 2), mz = -Math.cos(this.yaw - (rate * dt) / 2);
    this.x = bx + mx * this.v * dt + this.fx * wb * 0.5;
    this.z = bz + mz * this.v * dt + this.fz * wb * 0.5;
  }

  private look(obs: Obstacle[], c: Command, range: number) {
    const t = this.track!, { hl, hw } = this.spec, s0 = this.s;
    this.seen.length = 0;
    const end = Math.min(range, c.stopAt - s0 + (c.pace < 0.5 ? 4 : 30));
    for (const o of obs) {
      if (Math.abs(o.y - this.y) > 3.5) continue;
      const rx = o.x - this.x, rz = o.z - this.z, R = range + 40 + o.hl;
      if (rx * rx + rz * rz > R * R) continue;
      if (o.kind === 'target' && c.ram > 0) continue;
      t.project(o.x, o.z, s0 - 25, s0 + range + 45, Q);
      const i = t.idx(Q.s), dx = t.dx[i], dz = t.dz[i];
      if (Q.dist > 18 + o.hl) continue;
      const dot = o.dx * dx + o.dz * dz, cs = Math.abs(dot), sn = Math.abs(o.dx * dz - o.dz * dx);
      const person = o.kind === 'person', len = o.hl * cs + o.hw * sn;
      const gap = Q.s - s0 - len - hl, v = o.vx * dx + o.vz * dz, vl = -o.vx * dz + o.vz * dx;
      if (gap > end + (v < -3 ? 45 : 0) || gap < -(2 * hl + 2 * len) - 12) continue;
      if (Q.s >= t.len - 0.5 && Q.dist - Math.abs(Q.lat) > 6) continue;
      let q = this.pool[this.seen.length];
      if (!q) this.pool.push((q = { o, s: 0, lat: 0, ext: 0, len: 0, v: 0, vl: 0, gap: 0, cross: false }));
      q.o = o; q.s = Q.s; q.lat = Q.lat; q.len = len; q.v = v; q.vl = vl; q.gap = gap;
      q.ext = o.hw * cs + o.hl * sn + hw + (person ? 0.9 : o.kind === 'target' ? 0.3 : Math.abs(v) < 0.5 ? Math.min(c.margin, 0.35) : c.margin) + (c.lanes && !person ? 0.1 : 0);
      q.cross = Math.abs(vl) > (person ? 0.6 : 3) && Math.abs(vl) > Math.abs(v);
      this.seen.push(q);
    }
    return this.seen;
  }

  private first(l: number, from = -1): Seen | null {
    let best: Seen | null = null;
    for (const q of this.seen) if (q.gap > from && !q.cross && q.o.kind !== 'target' && Math.abs(q.lat - l) < q.ext && (!best || q.gap < best.gap)) best = q;
    return best;
  }

  private shiftLen(d: number) { return 1.5 + d * 2.4 + Math.max(0, this.v) * Math.min(0.6, 0.15 * d + 0.1); }

  private grazing(l: number, q: Seen) { return q.v < 3 && Math.abs(q.lat - l) < q.ext + 0.25; }

  private home(c: Command) {
    const t = this.track!, i = t.idx(this.s + clamp(this.v * 1.0, 8, 25)), i0 = t.idx(this.s + 4);
    const base = Number.isNaN(c.hold) ? clamp(t.home[i] + c.bias, Math.min(t.lo[i], t.home[i]), Math.max(t.hi[i], t.home[i])) : c.hold;
    const extra = c.weave && (this.queued > 2 || this.tries > 1) ? 2 : 0;
    this.lo = Math.min(t.lo[i], t.lo[i0], base) - extra;
    this.hi = Math.max(t.hi[i], t.hi[i0], base) + extra;
    this.wide = extra;
    return base;
  }

  private room(l: number, horizon: number, cruise: number) {
    const { hl } = this.spec, myV = Math.max(this.v, 10);
    let free = horizon;
    for (const q of this.seen) {
      if (q.cross || q.o.kind === 'target' || Math.abs(q.lat - l) >= q.ext) continue;
      const back = -(2 * hl + 2 * q.len);
      if (q.gap < back - 1.5) {
        if (q.v > this.v + 4 && q.gap > back - (q.v - this.v) * 1.5) free = Math.min(free, 4);
        continue;
      }
      if (q.v > cruise && q.gap > 2) continue;
      const g = Math.max(0, q.gap);
      const f = q.v < -2 ? Math.max(0, ((g * myV) / (myV - q.v)) * 0.8 - 4) : g + (q.v > 1 ? q.v * 2 + Math.min(25, (g * q.v) / Math.max(4, myV - q.v)) : 0);
      if (f < free) free = f;
    }
    return free;
  }

  private sideFree(l: number) {
    const here = this.lat, d = l - here;
    if (Math.abs(d) < 0.5) return true;
    for (const q of this.seen) {
      if (q.gap > 1.5 + Math.max(0, this.v - q.v) * 0.35 || q.gap < -(2 * this.spec.hl + 2 * q.len) - 0.5) continue;
      const rel = q.lat - here;
      if (Math.abs(rel) > q.ext * 0.6 && rel * d > 0 && Math.abs(rel) < Math.abs(d) + q.ext - 0.1) return false;
    }
    return true;
  }

  private lanesAt(s: number, out: number[]) {
    out.length = 0;
    const sp = this.track!.spanAt(s), l = sp?.lane;
    if (!l || l.isBike) { out.push(0); return out; }
    for (const q of l.edge.lanes) out.push(q.lat - l.lat);
    return out;
  }
  private laneList: number[] = [];
  private snap(l: number, s: number) {
    let best = 0, bd = Infinity;
    for (const q of this.lanesAt(s, this.laneList)) if (Math.abs(q - l) < bd) { bd = Math.abs(q - l); best = q; }
    return best;
  }

  private laneFree(l: number, urgent: boolean) {
    const back = urgent ? 4 : 7;
    for (const q of this.seen) {
      if (q.o.kind === 'target' || Math.abs(q.lat - l) > q.ext + 0.3 || Math.abs(q.lat - this.lat) < q.ext * 0.6) continue;
      const tail = -(2 * this.spec.hl + 2 * q.len);
      if (q.gap > tail - back - Math.max(0, q.v - this.v) * 1.8 && q.gap < 3 + Math.max(0, this.v - q.v) * 0.8) return false;
    }
    return true;
  }

  private keepLane(c: Command, dt: number) {
    const t = this.track!, here = this.lat, { hl } = this.spec;
    this.linger -= dt;
    const ahead = this.s + 6;
    const base = Number.isNaN(c.hold) ? 0 : this.snap(c.hold, ahead);
    const cur = this.passing ? this.line : this.way;
    const j = t.idx(this.s + 10), bend = Math.abs(t.curv[j]) > 0.035;
    const tg = this.seen.find((q) => q.o.kind === 'target' && q.gap > -hl);
    const at = this.first(cur, -hl);
    const near = !!at && at.gap < 18 + this.v * 1.5 && (!tg || at.gap < tg.gap);
    const standing = near && Math.abs(at!.v) < 1.5;

    if (this.passing) {
      if (t.kind[t.idx(ahead)] === 0) {
        const op = t.opposed?.[t.idx(ahead)] ?? 0;
        if (!this.borrowed) this.line = this.snap(this.line, ahead);
        else if (op) this.line = clamp(this.line, op - 0.5, t.hi[t.idx(ahead)] + c.spill + 1);
      }
      if (standing && this.v < 4) this.queued += dt;
      if (this.linger > 0) return;
      if (this.queued < 6) {
        const a = Math.min(base, here), b = Math.max(base, here);
        const clear = !this.seen.some((q) => q.o.kind !== 'target' && q.o.kind !== 'person' && q.lat > a - q.ext - 0.3 && q.lat < b + q.ext + 0.3
          && q.gap > -(2 * hl + 2 * q.len) - 2.5 && q.gap < (q.v < -3 ? 0 : 8 + Math.max(0, this.v - q.v) * 1.5));
        if (clear && (this.borrowed || !bend)) { this.passes++; this.done(cur); } else if (this.borrowed && bend && !near && this.sideFree(0)) this.done(0);
        return;
      }
    } else {
      if (Math.abs(this.way) > 0.3 && t.kind[t.idx(this.s)] === 0) this.way = this.snap(this.way, this.s);
      if (Math.abs(base - this.way) > 0.5) {
        let step = this.way, bd = Infinity;
        for (const l of this.lanesAt(ahead, this.laneList)) { const d = (l - this.way) * Math.sign(base - this.way); if (d > 0.5 && d < bd) { bd = d; step = l; } }
        if (step === this.way) this.way = base;
        else if (!bend && Math.abs(here - this.way) < 1.2 && this.laneFree(step, true) && this.room(step, 25, this.v) > 8) { this.way = step; this.moving = Math.sign(step - here) * 2.5; }
      }
    }
    this.line = this.passing ? this.line : this.way;
    this.moving = toward(this.moving, 0, dt);
    if (standing && at!.gap < 25 && (this.v < 4 || (at!.o.patience ?? 0) <= 1)) this.queued += dt; else this.queued = Math.max(0, this.queued - dt * 0.5);

    const cruise = c.cruise || c.speed, slowMover = near && !standing && !this.passing && at!.v > 2 && at!.v < Math.min(cruise * 0.6, cruise - 6) && c.patience < 5;
    if (!near || !at || (!standing && !slowMover)) return;
    const patience = at.o.patience === undefined || at.o.patience <= 1 ? 0.6 : at.o.patience + c.patience * 0.5;
    const waited = (at.o.still ?? 0) > 20 && (at.o.patience ?? 0) < 10 ? Math.max(this.queued, 8) : this.queued;
    const due = standing && waited > patience;
    const dodge = standing && c.patience < 2 && waited > 2.5 && (!tg || (tg.v > 3 && tg.gap > 25)) && !c.grouped;
    if ((slowMover && (bend || c.grouped)) || !(due || dodge || slowMover)) return;

    const lanes = this.lanesAt(at.s, this.laneList).slice(), sp = t.spanAt(at.s), ends = sp ? sp.s1 - at.s : 99;
    if (!due && sp && sp.link?.group && sp.lane?.edge.control !== 'free' && ends < 60) return;
    const turning = sp && (sp.turn === 'left' || sp.turn === 'right') && ends < 60;
    let best = NaN, score = this.room(cur, 60, cruise) + 12;
    if (!turning) for (const l of lanes) {
      if (Math.abs(l - cur) < 1 || Math.abs(l - cur) > 4.8 || !this.laneFree(l, due)) continue;
      const f = this.room(l, 60, cruise) - Math.abs(l - base);
      if (f > score && (due || dodge || this.v > 5)) { score = f; best = l; }
    }
    if (!Number.isNaN(best)) { this.go(best, false); return; }
    if (!due) return;
    const k = t.idx(at.s), op = t.opposed?.[k] ?? 0;
    const beyond = this.seen.some((q) => q !== at && q.o.kind !== 'target' && Math.abs(q.lat - cur) < q.ext && q.gap > at.gap && q.gap < at.gap + 2 * at.len + 10);
    const oncoming = this.seen.some((q) => (q.v < -1 || (Math.abs(q.lat - op) < q.ext + 0.5 && q.gap > -8 && q.gap < at.gap + 16)) && q.gap > -10 && q.gap < 110 && q.lat < cur - 1);
    if (op && !oncoming && (!beyond || waited > patience + 12) && (ends > 12 || sp?.turn === 'straight' || waited > patience + 8)) {
      if (op < at.lat - at.ext + 0.5) { this.go(Math.min(at.lat - at.ext - 0.5, Math.max(op, at.lat - 3.4)), true); return; }
    }
    const over = waited > patience + 6 ? c.spill + 1 : c.spill;
    for (const l of [at.lat - at.ext - 0.3, at.lat + at.ext + 0.3]) {
      if (l < t.lo[k] - over || l > t.hi[k] + over || !this.sideFree(l) || this.room(l, 30, cruise) < at.gap + 14) continue;
      t.at(at.s, A, l);
      if (this.scene.blocked(this.x, this.z, A.x, A.z, this.spec.hw, this.y) || this.scene.blocked(A.x, A.z, A.x + A.dx * 8, A.z + A.dz * 8, this.spec.hw, this.y)) continue;
      this.go(l, true); return;
    }
  }
  private borrowed = false;
  private done(l: number) { this.borrowed = this.passing = false; this.queued = 0; this.way = this.line = Math.abs(l - this.snap(l, this.s + 8)) < 0.5 ? this.snap(l, this.s + 8) : 0; this.moving = Math.sign(this.way - l) * 2; }
  private way = 0;
  private go(l: number, borrowed: boolean) { this.moving = Math.sign(l - this.lat) * 2.5; this.line = l; this.passing = true; this.borrowed = borrowed; this.linger = 1.5; this.queued = 0; }

  private choose(c: Command, want: number, range: number, dt: number) {
    if (c.lanes && this.track!.way && this.track!.kind[this.track!.idx(this.s)] !== OPEN) return this.keepLane(c, dt);
    this.way = 0; this.borrowed = false;
    const t = this.track!, { hl } = this.spec, base = this.home(c), here = this.lat, lo = this.lo, hi = this.hi;
    this.linger -= dt;
    if (this.passing) this.line = clamp(this.line, lo - c.spill - 0.5, hi + c.spill + 0.5);
    const cruise = clamp(c.cruise || c.speed, 6, 60);
    const slow = !c.weave ? 1.5 : c.cruise ? Math.max(2, cruise - 9) : cruise * 0.88;
    const cur = this.passing ? this.line : base;
    let horizon = Math.min(range, 12 + Math.max(this.v, 8) * 3.5);
    const tg = this.seen.find((q) => q.o.kind === 'target' && q.gap > -hl);
    if (tg) horizon = Math.max(8, Math.min(horizon, tg.gap + 2));
    const at = this.first(cur, -hl);
    const blocks = !!at && at.v < slow && at.gap < horizon && (at.o.kind !== 'rival' || at.gap < 30);

    if (!blocks || !at) {
      if (!this.passing) { this.queued = Math.max(0, this.queued - dt); this.line = base; return; }
      if (this.linger > 0) return;
      const a = Math.min(base, here), b = Math.max(base, here);
      const clear = !this.seen.some((q) => !q.cross && q.o.kind !== 'target' && q.lat > a - q.ext - 0.3 && q.lat < b + q.ext + 0.3
        && q.gap > -(2 * hl + 2 * q.len) - 3 && q.gap < (q.v < -3 ? 80 : q.v > this.v + 3 ? 0 : 20 + Math.max(0, this.v - q.v) * 2));
      const turning = Math.abs(t.curv[t.idx(this.s + 10)]) > 0.05 && this.sideFree(base);
      if (clear || turning) {
        if (clear || at === null) this.passes++;
        this.passing = false; this.line = base; this.queued = 0;
      }
      return;
    }
    if (at.v < 2.5 && at.gap < 20 && this.v < 6) this.queued += dt;
    if (!this.passing) this.line = base;
    if (!c.weave && at.o.kind !== 'person' && this.queued < c.patience) return;
    if (c.weave && !this.passing && at.v > 3 && Math.abs(t.curv[t.idx(at.s + 15 + (at.v * 1.5))]) > 0.05 && cruise - at.v < 12) return;

    const K = this.cands;
    K.length = 0;
    K.push(base, cur, lo, hi);
    for (let l = lo + 0.7; l < hi - 0.3; l += 0.7) K.push(l);
    for (const q of this.seen) if (!q.cross && q.gap > -4 && q.gap < at.gap + 30) {
      K.push(q.lat - q.ext - 0.4, q.lat + q.ext + 0.4, q.lat - q.ext - 0.05, q.lat + q.ext + 0.05);
    }
    const j = t.idx(at.s), lo2 = Math.min(t.lo[j], base) - this.wide, hi2 = Math.max(t.hi[j], base) + this.wide;
    const far = Math.max(horizon, at.gap + 30);
    let best = cur, bestFree = 0, bestScore = -Infinity;
    const lane = c.shy && this.queued < 2 ? t.spanAt(at.s)?.lane : undefined, back = lane?.edge.rev?.lanes[0];
    const across = lane && back && !lane.isBike ? (-back.lat - lane.lat + (lane.edge.lanes[0].lat - lane.lat)) / 2 : -Infinity;
    const rate = (spill: number) => {
      for (const l of K) {
        const out = Math.max(0, lo - l, l - hi, lo2 - l - 0.5, l - hi2 - 0.5);
        if (out > spill + 0.3) continue;
        const shift = Math.abs(l - here), free = this.room(l, far, cruise);
        const tight = shift > 0.8 && this.shiftLen(shift) > Math.max(0, at.gap) * 1.3 + 2 + Math.max(0, at.v) * 0.6 ? 6 : 0;
        const score = free - Math.abs(l - base) * 1.0 - shift * 1.5 + (l === cur ? 4 : 0) - out * 5 - tight + (l < base ? 0.5 : 0) - (this.grazing(l, at) ? 2.5 : 0) - (l < across ? 10 : 0);
        if (score <= bestScore || !this.sideFree(l)) continue;
        const beyond = Math.max(out, t.lo[j] - l, l - t.hi[j]);
        if ((beyond > 0.4 || (t.kind[j] === OPEN && Math.abs(l - base) > 0.5)) && l !== cur) {
          t.at(at.s, A, l);
          if (this.scene.blocked(this.x, this.z, A.x, A.z, this.spec.hw, this.y) || this.scene.blocked(A.x, A.z, A.x + A.dx * 6, A.z + A.dz * 6, this.spec.hw, this.y)) continue;
        }
        best = l; bestScore = score; bestFree = free;
      }
    };
    rate(0);
    if (bestFree < at.gap + 15 && c.spill > 0 && at.v < 5 && (this.tries > 0 || this.queued > (c.weave ? 0.3 : c.patience + 1) || (c.weave && at.gap < 25))) {
      K.push(lo - c.spill, hi + c.spill, lo - c.spill / 2, hi + c.spill / 2);
      rate(c.spill);
    }
    const now = this.room(cur, far, cruise);
    if (best !== cur && bestFree > now + 8) {
      this.passing = Math.abs(best - base) > 0.4;
      this.line = best;
      this.linger = 0.8;
    }
  }

  drive(dt: number, c: Command, obs: Obstacle[]) {
    const t = this.track;
    if (!t) { this.halt(dt); return; }
    const { hl, hw } = this.spec;
    t.project(this.x, this.z, this.s - 6, this.s + 20 + Math.abs(this.v), Q);
    this.s = clamp(Q.s, 0, t.len);
    this.lat = Q.lat;
    const i = t.idx(this.s);
    this.offRoad = t.kind[i] === OPEN || Q.dist > Math.max(8, t.hi[i] + 4, 4 - Math.min(t.lo[i], t.opposed?.[i] ?? 0));
    this.touching = null; this.ramming = c.ram > 0;
    if (this.tries && Math.hypot(this.x - this.tryX, this.z - this.tryZ) > 18) { this.tries = 0; this.stuck = 0; }

    if (this.plan.length) { if (c.speed === 0 || c.stopAt < this.s + 3) this.abort(); else { this.follow(dt, obs); return; } }

    if (this.reverse > 0) {
      this.reverse -= dt; this.stuck += dt;
      this.steer = toward(this.steer, this.reverseSteer, dt * 3);
      this.v = toward(this.v, this.reverse < 0.5 ? 0 : -3.2, 5 * dt);
      this.acc = 0; this.wait = 'none';
      if (!this.clear(obs, -1)) { this.reverse = 0; this.v = 0; }
      const px = this.x, pz = this.z, pyaw = this.yaw;
      this.move(dt);
      if (this.settle(obs, px, pz, pyaw)) this.reverse = 0;
      this.aim = this.lat;
      return;
    }

    const range = clamp(25 + this.v * 3 + (this.v * this.v) / 14, 25, 110);
    this.look(obs, c, range);
    let want = this.finish(c, this.bends(c));
    const goalWant = want;
    if ((goalWant > 0.5 || (c.lanes && this.passing)) && (this.think -= dt) <= 0) { this.choose(c, want, range, 0.1); this.think = 0.1; }

    this.limit = Infinity; this.why = 'none'; this.gentle = false; this.blocker = null;
    const dec = this.spec.brake * 0.8, here = this.lat, shift = this.line - here;

    for (const q of this.seen) {
      const person = q.o.kind === 'person';
      if (q.cross) {
        const myT = Math.max(0, q.gap) / Math.max(this.v, 3), rel = q.lat - (person ? here : 0.5 * (here + this.line));
        const tIn = (Math.abs(rel) - q.ext) / Math.abs(q.vl), tOut = (Math.abs(rel) + q.ext) / Math.abs(q.vl);
        const meet = Math.abs(rel) < q.ext || (rel * q.vl < 0 && tIn < myT + (person ? 1.2 : 0.5) && tOut > myT - 0.3);
        if (q.gap > -hl && meet && myT < (person ? 3.5 : 2.5)) {
          const need = (this.v * this.v) / (2 * this.spec.brake);
          if (person || !c.weave || need * (c.ram ? 0.6 : 0.9) < q.gap || this.v < 6) this.cap(reach(q.gap - (person ? 2.5 : 2), 0, dec), person ? 'ped' : 'queue', false, q.o);
        }
        continue;
      }
      if (q.gap < -hl) continue;
      const ov = Math.max(0, q.v), inLine = Math.abs(q.lat - this.line) < q.ext - 0.15, inHere = Math.abs(q.lat - here) < q.ext - 0.2;
      if (q.o.kind === 'target') {
        if (!inLine && !inHere) continue;
        if (q.v > -3) this.cap(reach(q.gap - Math.min(2.5, c.stopGap), ov, dec), 'held', true);
        else if (q.gap < 50) this.cap(reach(q.gap * 0.4 - 4, 0, dec), 'held', true);
        continue;
      }
      const why: Wait = person ? 'ped' : q.o.kind === 'rival' || !c.weave ? 'queue' : 'blocked';
      if (inLine) {
        const obstruction = q.o.kind === 'car' && q.v < 3 && (c.weave || (q.o.patience ?? 0) < 10);
        const margin = person ? 3 : obstruction ? Math.max(c.stopGap, c.weave ? 5.5 : 6.5) : c.stopGap;
        const gentle = q.o.kind === 'rival' && (q.v > 2 || c.lanes);
        if (q.v < -3) this.cap(Math.max(0, reach(((q.gap - 6) * Math.max(this.v, 3)) / (Math.max(this.v, 3) - q.v), 0, dec)), why, false, q.o);
        else this.cap(reach(q.gap - margin - (c.weave ? 0.3 : 0.7) * ov, ov, dec), why, gentle, q.o);
      } else if (inHere || ((q.lat - here) * shift > 0 && (q.lat - this.line) * shift < 0)) {
        const out = inHere ? q.ext - 0.3 + (q.lat - here) * Math.sign(shift) : Math.abs(q.lat - here) + q.ext;
        const need = this.shiftLen(Math.max(0, out)), closing = this.v - q.v;
        const have = q.gap + Math.max(0, q.v) * 0.5;
        if (q.gap < 0 && inHere && !person && (q.lat - here) * shift <= 0 && out < 1) { this.cap(ov + 5, why); continue; }
        if (closing > 0.5 && have < need + 2) this.cap(ov + clamp(Math.sqrt(Math.max(0, have - 1) * (this.v > 12 ? 14 : 8)), 3, 40) * clamp(have / need, 0.25, 1.2), why, false, q.o);
        else if (q.gap < 1.5 && inHere) this.cap(ov + 2.5, why, false, q.o);
      }
    }

    const wb = hl * 1.2, fx = this.fx, fz = this.fz, moving = Math.abs(shift) > 0.5;
    const look = moving && c.lanes && !this.borrowed ? clamp(4 + wb + this.v * 0.8, 5, 20) : moving ? clamp(3 + wb * 0.8 + this.v * 0.32, 4.5, 16) : clamp(3.5 + wb * 0.7 + Math.abs(this.v) * 0.45, 4, 20);
    this.aim = toward(this.aim, this.line, dt * (c.lanes && !this.borrowed && this.v > 6 ? 3 : this.v > 15 ? 5 : 9));
    const k = t.idx(this.s + look);
    let aim = this.aim;
    if (Number.isNaN(c.hold) && !this.borrowed && Math.abs(t.curv[k]) > 0.04) aim = clamp(aim, t.lo[k] - 0.8, t.hi[k] + 0.8);
    t.at(this.s + look, A, aim);
    const bx = this.x - fx * wb * 0.5, bz = this.z - fz * wb * 0.5, L = Math.max(3, Math.hypot(A.x - bx, A.z - bz));
    let err = turnAngle(fx, fz, A.x - bx, A.z - bz);
    if (Math.abs(err) > 0.4) want = Math.min(want, Math.max(6, 18 - Math.abs(err) * 8));
    if (c.lanes && (this.lat < t.lo[i] - 1 || this.lat > t.hi[i] + 1)) want = Math.min(want, 9);
    if (this.offRoad) want = Math.min(want, Math.max(t.limit[i], 8) + (c.weave ? 6 : 0));

    if (Math.abs(err) > 1.1 && this.v < 6 && goalWant > 1 && this.backOut < 3) {
      const sg = Math.sign(err), nose = !this.clear(obs, 1), cx = this.x + fz * sg * 4 + fx * 4, cz = this.z - fx * sg * 4 + fz * 4;
      const cramped = nose || (Math.abs(err) > 1.9 && (this.scene.solid(cx, cz) || obs.some((o) => o.kind !== 'person' && Math.hypot(o.x - cx, o.z - cz) < o.hl + 1)));
      if (cramped && this.clear(obs, -1)) { this.backOut++; this.back(1.5, -sg * 0.6); return; }
    }
    if (this.v > 8) this.backOut = 0;

    if ((this.swerveT -= dt) <= 0) {
      this.swerveT = 0.12; this.swerve = 0; this.walled = false;
      if (this.offRoad) {
        const probe = hl + 3 + Math.max(0, this.v) * 0.5, pref = err >= 0 ? 1 : -1;
        const open = (a: number) => !this.scene.blocked(this.x + fx * hl * 0.5, this.z + fz * hl * 0.5, this.x - Math.sin(this.yaw + a) * probe, this.z - Math.cos(this.yaw + a) * probe, hw * 0.7, this.y);
        if (!open(clamp(err, -0.6, 0.6) * 0.7)) {
          const alt = [0.45, -0.45, 0.9, -0.9, 1.3, -1.3].map((a) => a * pref).find(open);
          if (alt === undefined) this.walled = true; else this.swerve = alt;
        }
      }
    }
    if (this.offRoad && this.swerve) { err = this.swerve; want = Math.min(want, 7); }
    if (this.offRoad && this.walled) this.cap(0, 'blocked');

    const goal = Math.abs(err) > 1.3 ? Math.sign(err) * 0.62 : clamp(Math.atan((2 * Math.sin(err) * wb) / L), -0.62, 0.62);
    this.steer = toward(this.steer, goal, dt * (this.v > 14 ? 2.2 : 3.5));

    const maxCurv = (this.spec.grip * 1.6) / Math.max(9, this.v * this.v);
    const curv = clamp(Math.tan(this.steer) / wb, -maxCurv, maxCurv), sweep = clamp(3 + this.v * 0.7, 3, 20);
    for (const o of obs) {
      const rx = o.x - this.x, rz = o.z - this.z, R = sweep + hl + o.hl + 2;
      if (rx * rx + rz * rz > R * R || Math.abs(o.y - this.y) > 3.5) continue;
      const along = rx * fx + rz * fz, side = -rx * fz + rz * fx, ov = o.vx * fx + o.vz * fz;
      if (o.kind === 'target' && c.ram > 0) {
        if (overlap(this.x, this.z, fx, fz, hw + 0.35, hl + 0.5, o)) this.touching = o;
        if (along > 0 && Math.abs(side) < hw + o.hl) {
          const gap = along - hl - o.hl * Math.abs(o.dx * fx + o.dz * fz) - o.hw * Math.abs(o.dx * fz - o.dz * fx);
          this.cap(reach(Math.max(0, gap), Math.max(0, ov) + c.ram, dec), 'none');
        }
        continue;
      }
      if (along < 0.3) continue;
      if (Math.abs(side) > hw + o.hl + sweep * Math.min(1, Math.abs(curv) * sweep + 0.05)) continue;
      const person = o.kind === 'person';
      if (!person && Math.abs(side) > hw + o.hw * 0.6 && overlap(this.x, this.z, fx, fz, hw + 0.08, hl + 0.1, o) && side * curv >= -0.02) continue;
      for (let d = 0.3; d <= sweep; d += d < 6 ? 0.6 : 1.2) {
        const a = this.yaw + curv * d, m = this.yaw + (curv * d) / 2;
        const lead = person ? 0 : (0.8 * d) / Math.max(this.v, 4);
        M.x = o.x + o.vx * lead; M.z = o.z + o.vz * lead; M.dx = o.dx; M.dz = o.dz; M.hl = o.hl; M.hw = o.hw;
        if (!overlap(this.x - Math.sin(m) * d, this.z - Math.cos(m) * d, -Math.sin(a), -Math.cos(a), hw + (person ? 0.3 : 0.08), hl + 0.1, M)) continue;
        const why: Wait = person ? 'ped' : o.kind === 'target' ? 'held' : o.kind === 'rival' || !c.weave ? 'queue' : 'blocked';
        this.cap(reach(d - (person ? 2 : 1), person ? 0 : Math.max(0, ov), this.spec.brake), why, o.kind === 'target', o);
        break;
      }
    }

    const limit = this.limit, cause = this.why as Wait;
    this.wait = limit < goalWant && limit < 1.2 ? cause : goalWant < 0.5 ? 'held' : 'none';
    want = Math.min(want, limit);
    this.pace(want, c, dt, limit < this.v - 1);
    const px = this.x, pz = this.z, pyaw = this.yaw;
    this.move(dt);
    if (this.offRoad && this.scene.solid(this.x + fx * hl, this.z + fz * hl) && !this.scene.solid(px + fx * hl, pz + fz * hl)) { this.x = px; this.z = pz; this.yaw = pyaw; this.v = 0; }
    this.settle(obs, px, pz, pyaw);

    const b = this.blocker as Obstacle | null;
    const queueing = c.lanes && !this.passing && !!b && this.queued < Math.max(c.patience + 12, (b.patience ?? 0) + 12) && b.kind !== 'person';
    const willing = goalWant > 2, patient = this.gentle || queueing || (cause === 'queue' && !c.weave && this.queued < c.patience + 4);
    if (willing && this.v < 1.2 && !patient) {
      const w = cause === 'ped' ? 0.3 : 1;
      this.stall += dt * w; this.stuck += dt * w;
    } else if (willing && c.weave && this.v < 4 && limit < 4.5 && cause === 'blocked' && goalWant > 8) {
      this.stuck += dt * 0.5;
    } else {
      if (this.v > 2.5 || !willing) this.stall = Math.max(0, willing ? this.stall - dt * 2 : 0);
      if ((!this.tries && this.v > 4) || !willing) this.stuck = Math.max(0, this.stuck - dt * 2);
      if (patient && willing && this.v < 1 && cause !== 'held') this.stuck += dt * (c.lanes ? 0.04 : 0.25);
    }
    const escape = Math.abs(this.line - this.lat) > 0.8 || Math.abs(err) > 0.6 || this.offRoad;
    if (this.stall > (c.weave ? (escape ? 0.6 : 3) : 1.5) + this.tries * 0.8 && this.tries < 4) {
      const d = this.line - this.lat;
      if (!this.clear(obs, -1)) { this.note(); this.stall = 0; }
      else this.back(1.5, Math.abs(d) > 0.8 ? Math.sign(d) * 0.45 : Math.abs(err) > 0.15 ? -Math.sign(err) * 0.5 : 0);
    }
  }

  private cap(v: number, why: Wait, gentle = false, by: Obstacle | null = null) {
    if (v < this.limit) { this.limit = v; this.why = why; this.gentle = gentle; this.blocker = by; }
  }

  private settle(obs: Obstacle[], px: number, pz: number, pyaw: number) {
    const { hl, hw } = this.spec, fx = this.fx, fz = this.fz, ofx = -Math.sin(pyaw), ofz = -Math.cos(pyaw);
    for (const o of obs) {
      if (o.kind === 'person' || (o.hard === false && o.kind === 'target' && this.ramming)) continue;
      const R = hl + o.hl + hw + o.hw;
      if (Math.abs(o.x - this.x) > R || Math.abs(o.z - this.z) > R || Math.abs(o.y - this.y) > 3.5) continue;
      if (!overlap(this.x, this.z, fx, fz, hw, hl, o)) continue;
      if (overlap(px, pz, ofx, ofz, hw, hl, o)) {
        const off = (x: number, z: number) => Math.abs((o.z - z) * o.dx - (o.x - x) * o.dz);
        const was = depthOf(px, pz, ofx, ofz, hw, hl, o), now = depthOf(this.x, this.z, fx, fz, hw, hl, o);
        if (now <= was + 1e-4 || (was < 0.3 && off(this.x, this.z) >= off(px, pz) - 0.002) || off(this.x, this.z) > off(px, pz) + 1e-3) continue;
      }
      const keep = Math.max(0, o.vx * fx + o.vz * fz);
      this.x = px; this.z = pz; this.yaw = pyaw;
      this.v = this.v < 0 ? 0 : Math.min(this.v, keep);
      this.blocker = o;
      return true;
    }
    return false;
  }

  private note() { if (!this.tries) { this.tryX = this.x; this.tryZ = this.z; } this.tries++; }

  back(secs: number, steer: number) {
    this.note();
    this.reverse = secs; this.reverseSteer = steer; this.stall = 0; this.think = 0.3;
  }

  private clear(obs: Obstacle[], dir: number) {
    const fx = this.fx * dir, fz = this.fz * dir, { hl, hw } = this.spec;
    if (this.offRoad && this.scene.solid(this.x + fx * (hl + 1), this.z + fz * (hl + 1)) && !this.scene.solid(this.x, this.z)) return false;
    for (const o of obs) {
      if ((o.x - this.x) * fx + (o.z - this.z) * fz > 0.5 && overlap(this.x + fx * 1.5, this.z + fz * 1.5, fx, fz, hw, hl, o)) return false;
    }
    return true;
  }
}
