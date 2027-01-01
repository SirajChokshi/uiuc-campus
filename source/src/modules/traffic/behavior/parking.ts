import { stranded, swingClearOf } from '../njam/pullout.ts';
import { CAR, type Lane } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body } from '../sim.ts';
import type { Stay } from '../ncrowd/curbside.ts';
import type { Behavior } from './behavior.ts';
import { behind, curbOffset, follower, queueOf, straight } from './lane.ts';
import type { Mood } from './mood.ts';

export interface Curb { lane: Lane; s: number; off: number; phase: 'in' | 'rest' | 'leave' | 'out'; since: number; until: number; staged: boolean; stay?: Stay }

const P = sample();
const KINDS = ['sedan', 'hatchback', 'suv', 'pickup', 'van', 'sports', 'taxi'] as const;
const swingIn = (off: number) => Math.max(9, off * 3.4);
const swingOut = (off: number) => Math.max(7, off * 3);

export class Parking {
  life: Behavior;
  usable: ((x: number, z: number, dx: number, dz: number, hl: number, hw: number) => boolean) | null = null;
  spots = new Map<Agent, Curb>();
  limit = 3;
  private nextIn = 4; private nextStage = 2;
  private verdicts = new Map<string, boolean>();
  private list: Body[] = [];

  constructor(life: Behavior) { this.life = life; }
  private get sim() { return this.life.sim; }

  private free(l: Lane, s: number, off: number, hl: number, hw: number) {
    const into = swingIn(off), out = swingOut(off), back = s - into * 0.7 - hl, front = s + out * 0.7 + hl;
    if (s - into < 2 || s + out + 4 > l.len) return false;
    if (l.crossings?.some((c) => c > s - 12 && c < s + 12)) return false;
    if (!straight(l, s - into, s + out)) return false;
    for (const c of this.spots.values()) if (c.lane === l && Math.abs(c.s - s) < 25) return false;
    l.path.at(s, P, off);
    const { x, z, dx, dz } = P;
    for (const b of this.life.ops.bodies(x, z, 30, this.list)) {
      const rx = b.x - x, rz = b.z - z, lon = rx * dx + rz * dz, lat = rz * dx - rx * dz;
      const c = Math.abs(b.dx * dx + b.dz * dz), sn = Math.abs(b.dx * dz - b.dz * dx), el = c * b.hl + sn * b.hw, ew = sn * b.hl + c * b.hw;
      if (lat + ew < -off + 0.8 || lat - ew > hw + 0.3) continue;
      if (lon + el > back - s && lon - el < front - s && !(b.vx * b.vx + b.vz * b.vz > 1 && lat < -off + 1.3)) return false;
    }
    const key = `${l.edge.id}:${Math.round(s)}:${hw.toFixed(1)}:${hl.toFixed(1)}`;
    let ok = this.verdicts.get(key);
    if (ok === undefined) {
      ok = true;
      for (const d of [0, back - s + hl, front - s - hl]) {
        l.path.at(s + d, P, off);
        if (!this.usable!(P.x, P.z, P.dx, P.dz, hl, hw)) { ok = false; break; }
      }
      if (this.verdicts.size > 400) this.verdicts.clear();
      this.verdicts.set(key, ok);
    }
    return ok;
  }

  consider(a: Agent, m: Mood, force = false) {
    const now = this.sim.time, f = this.sim.focus;
    if (!this.usable || a.v > 16 || a.v < 2 || a.glide !== 0 || a.shift !== 0 || a.ox !== 0 || a.passing || m.act !== 'none' || m.sweepLen > 0) return false;
    if (!force && (m.settled || now < this.nextIn || this.spots.size >= this.limit || a.age < 5 || (a.x - f.x) ** 2 + (a.z - f.z) ** 2 > 110 * 110 || this.life.heat > 0.3)) return false;
    if (!(KINDS as readonly string[]).includes(a.kind)) return false;
    const off = curbOffset(a.lane, a.hw);
    if (!off) return false;
    if (!force) this.nextIn = now + 1.5;
    const first = Math.ceil(a.s + swingIn(off) + (a.v * a.v) / 5 + 2);
    for (let s = first; s < Math.min(first + 24, a.lane.len - swingOut(off) - 4); s += 6) {
      const at = Math.ceil(s / 3) * 3;
      if (!this.free(a.lane, at, off, a.hl, a.hw)) continue;
      const c: Curb = { lane: a.lane, s: at, off, phase: 'in', since: now, until: 12 + this.life.rng() * 25, staged: false };
      this.spots.set(a, c); m.curb = c; m.act = 'park'; m.until = Infinity; m.cap = Infinity;
      a.intend = null; m.nudge = 0; m.nudgeGoal = m.bias = 0;
      this.nextIn = now + 15 + this.life.rng() * 20;
      this.life.cue('park', a);
      return true;
    }
    return false;
  }

  stage() {
    const sim = this.sim, now = sim.time, f = sim.focus;
    if (!this.usable || now < this.nextStage || this.spots.size >= Math.max(1, this.limit - 1) || sim.target.cars < 4) return;
    this.nextStage = now + 6;
    if (sim.ambientCount >= sim.limits.cars) return;
    const face = sim.host.facing?.() ?? { x: 0, z: -1 }, r = this.life.rng;
    const edges = [...sim.g.edgesNear(f.x - face.x * 20, f.z - face.z * 20, 120)].filter((e) => e.roam & CAR && e.lanes.length && curbOffset(e.lanes[e.lanes.length - 1], 1));
    for (let i = 0; i < 4 && edges.length; i++) {
      const e = edges[Math.floor(r() * edges.length)], l = e.lanes[e.lanes.length - 1];
      const into = swingIn(curbOffset(l, 1)), room = l.len - into - swingOut(curbOffset(l, 1)) - 8;
      const s = Math.round(into + 3 + r() * Math.max(0, room)), kind = KINDS[Math.floor(r() * 3)];
      l.path.at(s, P, curbOffset(l, 1));
      const d = Math.hypot(P.x - f.x, P.z - f.z);
      if (d < 25 || d > 130 || this.life.ops.inView(P.x, P.z) || sim.host.visible(P.x, P.z) || !this.free(l, s, curbOffset(l, 1), 2.6, 1.05)) continue;
      const a = sim.add(kind, l, s, 0);
      if (!a) return;
      const off = curbOffset(l, a.hw);
      if (!off) { this.life.ops.despawn(a); return; }
      sim.stats.spawned++;
      const m = a.mood!, c: Curb = { lane: l, s, off, phase: 'in', since: now, until: 4 + r() * 8, staged: true };
      this.spots.set(a, c); m.curb = c; m.act = 'park'; m.until = Infinity; m.nudge = m.nudgeGoal = m.bias = 0;
      a.shift = a.shiftGoal = off;
      sim.pose(a, 0);
      this.rest(a, m, c);
      this.nextStage = now + 25 + r() * 20;
      return;
    }
  }

  private rest(a: Agent, m: Mood, c: Curb) {
    c.phase = 'rest'; c.since = this.sim.time;
    a.v = 0; a.acc = 0; a.yawRate = 0; a.wait = 'held'; a.indicator = null; a.shiftGoal = a.shift; m.sweepLen = 0;
    this.life.ops.enlist(a, false);
    m.resting = true; m.act = 'parked';
  }

  drive(a: Agent, m: Mood, c: Curb, v0: number) {
    if (c.stay) return c.stay.drive(a, m, c, v0);
    const now = this.sim.time, life = this.life;
    if (a.lane !== c.lane || a.pull > now || a.passing) { this.drop(a, m); return v0; }
    if (c.phase === 'out') {
      a.indicator = 'left';
      if (m.sweepLen === 0 || a.shift === 0 || stranded(a, m)) { this.drop(a, m); return v0; }
      return Math.min(v0, 5);
    }
    const left = c.s - a.s, into = swingIn(c.off), top = into / 2.8;
    a.indicator = 'right';
    if (m.sweepLen === 0 && a.shift >= c.off - 0.01) {
      if (a.v < 0.15) { this.rest(a, m, c); life.gap = 0; life.wait = 'held'; }
      return 0;
    }
    if (left <= into + 0.3 && c.off !== a.shiftGoal) life.sweep(a, m, c.off, Math.max(6, left - 1.5));
    if (a.still > 5) { this.cancel(a, m); return v0; }
    if (a.halt > now) return 0;
    return Math.min(v0, left < into + 2 ? (left > 5 ? top : 1.6) : Math.sqrt(top * top + 3.5 * (left - into - 2)));
  }

  accel(a: Agent, c: Curb, ac: number) {
    if (c.stay) return c.stay.accel(a, c, ac);
    const into = swingIn(c.off), top = into / 2.8, over = c.s - a.s - into - 2;
    if (over > 0 || a.shiftGoal !== c.off) {
      const need = (a.v * a.v - top * top) / (2 * Math.max(1, over));
      return need > 1 ? Math.min(ac, -need * 1.2 - 0.3) : ac;
    }
    return a.v > top + 0.4 && a.shift < c.off ? Math.min(ac, -4) : a.shift >= c.off - 0.01 ? -Math.max(1.2, Math.min(3, a.v * 2.5)) : ac;
  }

  wait(a: Agent, m: Mood) {
    const c = m.curb!, now = this.sim.time;
    if (c.stay) return c.stay.wait(a, m, c);
    if (c.phase === 'rest') {
      if (now - c.since < c.until) return false;
      if (c.staged && now - c.since < 30) return this.watched(a, m, c, now);
      c.phase = 'leave'; c.since = now; m.act = 'pullOut';
    }
    a.indicator = 'left';
    if (now - c.since < 1.8 || now < m.lookAt) return false;
    m.lookAt = now + 0.4;
    if (!this.gapOpen(a, now - c.since)) return false;
    this.life.ops.enlist(a, true);
    m.resting = false; c.phase = 'out'; c.since = now;
    a.still = 0; a.stuck = 0; a.wait = 'none'; a.scanGap = Infinity; a.blocker = null; a.changedAt = now;
    this.life.ops.extend(a);
    this.life.sweep(a, m, 0, swingClearOf(a, c.off, swingOut(c.off), this.life.ops.bodies(a.x, a.z, 25, this.list)));
    this.life.cue('pullOut', a);
    return true;
  }

  private watched(a: Agent, m: Mood, c: Curb, now: number) {
    if (now < m.lookAt) return false;
    m.lookAt = now + 1;
    const f = this.sim.focus;
    if (Math.hypot(a.x - f.x, a.z - f.z) < 75 && this.sim.host.visible(a.x, a.z)) { c.phase = 'leave'; c.since = now; m.act = 'pullOut'; }
    return false;
  }

  private gapOpen(a: Agent, waited: number) {
    const bold = waited > 15 ? 0.6 : 1;
    for (const o of queueOf(a.lane)) {
      const d = o.s - a.s;
      if (d > -(a.hl + o.hl + 6 + o.v * 3 * bold) && d < a.hl + o.hl + 5) return false;
    }
    const q = queueOf(a.lane);
    if (!q.some((o) => o.s < a.s)) {
      this.life.ops.enlist(a, true);
      const o = follower(this.sim.g, a);
      this.life.ops.enlist(a, false);
      if (o && behind.gap < 10 + o.v * 3.5 * bold) return false;
      if (!o && a.s < 60 && !a.lane.back) {
        let coming = false;
        this.sim.around(a.x - a.dx * 25, a.z - a.dz * 25, 30, (k) => {
          const d = (k.x - a.x) * a.dx + (k.z - a.z) * a.dz;
          if (k !== a && d < 0 && d > -(15 + k.v * 3 * bold) && k.plan.includes(a.lane)) coming = true;
        });
        if (coming) return false;
      }
    }
    for (const b of this.life.ops.bodies(a.x, a.z, 90, this.list)) {
      const rx = b.x - a.x, rz = b.z - a.z, d = rx * a.dx + rz * a.dz, lat = rz * a.dx - rx * a.dz, v = b.vx * a.dx + b.vz * a.dz;
      if (d > 0 && d < b.hl + a.hl + 4 && Math.abs(lat) < b.hw + a.hw + 0.3) return false;
      if (Math.abs(lat + a.shift) > b.hw + 1.5 && Math.abs(lat + a.shift * 0.5) > b.hw + 1.2) continue;
      if (d > -(b.hl + a.hl + 5 + Math.max(0, v) * 4) && d < b.hl + a.hl + 6) return false;
    }
    return true;
  }

  private cancel(a: Agent, m: Mood) {
    this.drop(a, m);
    if (a.shift > 0) this.life.sweep(a, m, 0, swingOut(Math.abs(a.shift)));
  }

  drop(a: Agent, m: Mood) {
    if (!m.curb) return;
    if (m.resting && !a.dead) this.life.ops.enlist(a, true);
    this.spots.delete(a);
    m.curb = null; m.resting = false; m.settled = true; m.act = 'none'; m.sweepLen = 0; m.until = 0;
    a.shiftGoal = 0; a.indicator = null; a.still = 0;
  }
}
