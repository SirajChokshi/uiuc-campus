import type { Vehicle } from '../../vehicles/api.ts';
import type { Behavior } from '../behavior/behavior.ts';
import { behind, follower, queueOf } from '../behavior/lane.ts';
import type { Mood } from '../behavior/mood.ts';
import type { Curb } from '../behavior/parking.ts';
import { CAR, type Lane } from '../graph.ts';
import { sample, wrap } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';
import type { CurbPlace, Curbside } from './api.ts';

const KINDS = new Set<string>(['sedan', 'hatchback', 'suv', 'pickup', 'sports']);
const P = sample(), Q = sample();
const ease = (u: number) => u * u * (3 - 2 * u);

interface Place { lane: Lane; s: number; off: number; len: number; x: number; z: number; dx: number; dz: number }

export interface CurbsideHost {
  agent(v: Vehicle): Agent | null;
  take(a: Agent, v: Vehicle): void;
  drop(v: Vehicle): void;
  busy(v: Vehicle): boolean;
  plain?(v: Vehicle): boolean;
}

export class Stay {
  private by: Curbs;
  readonly len: number;
  constructor(by: Curbs, len: number) { this.by = by; this.len = len; }
  drive(a: Agent, m: Mood, c: Curb, v0: number) { return this.by.drive(a, m, c, this.len, v0); }
  accel(a: Agent, c: Curb, ac: number) { return this.by.accel(a, c, this.len, ac); }
  wait(a: Agent, m: Mood, c: Curb) { return this.by.wait(a, m, c, this.len); }
}

export class Curbs implements Curbside {
  private sim: Sim; private life: Behavior; private host: CurbsideHost;
  private list: Body[] = [];

  constructor(sim: Sim, host: CurbsideHost) { this.sim = sim; this.life = sim.life; this.host = host; }

  private place(at: CurbPlace, hw: number, hl: number, way: 'in' | 'out', self?: unknown): Place | null {
    const fx = -Math.sin(at.yaw), fz = -Math.cos(at.yaw);
    for (const h of this.sim.g.near(at.x, at.z, 7, CAR, (e) => (e.roam & CAR) !== 0 && !e.internal && !e.roundabout && !e.portal && !e.road.bridge && !e.road.tunnel)) {
      const l = h.lane, e = l.edge;
      l.path.at(h.s, P);
      if (P.dx * fx + P.dz * fz < 0.985) continue;
      const off = l.path.project(at.x, at.z).lat, wide = Math.abs(off);
      if (wide < hw + 1.1 || wide > 6.5 || l.funnel || l.converge) return null;
      if (off > 0 ? l.index !== e.lanes.length - 1 : !e.oneway || l.index !== 0) return null;
      if (l.crossings?.some((c) => Math.abs(c - h.s) < hl + 3)) return null;
      const { dx, dz } = P, x = P.x - dz * off, z = P.z + dx * off;
      const least = Math.max(way === 'in' ? 8 : 5.5, wide * (way === 'in' ? 2.8 : 1.9));
      const on = way === 'out' ? this.onward(l) : null;
      for (const len of [least + 3, least]) {
        const s0 = way === 'in' ? h.s - len : h.s, s1 = way === 'in' ? h.s : h.s + len;
        if (s0 < 2.5) continue;
        l.path.at(s0, P);
        if (s1 > l.len - (way === 'in' ? hl + 3 : 3)) {
          if (!on) continue;
          const over = s1 - l.len - on[0].len;
          if (over > on[1].len - 3) continue;
          if (over > 0) on[1].path.at(over, Q); else on[0].path.at(Math.max(0, s1 - l.len), Q);
        } else l.path.at(s1, Q);
        if (P.dx * Q.dx + P.dz * Q.dz < 0.997 || Math.abs((Q.z - P.z) * P.dx - (Q.x - P.x) * P.dz) > 0.5) continue;
        const p = { lane: l, s: h.s, off, len, x, z, dx, dz };
        if (this.clear(p, hw, hl, way, self)) return p;
      }
      return null;
    }
    return null;
  }

  private onward(l: Lane): [Lane, Lane] | null {
    for (const m of l.edge.moves) {
      if (m.turn !== 'straight' || !(m.to.roam & CAR) || !m.to.lanes.length) continue;
      const c = this.sim.g.link(l, m);
      if (c.dst && c.legal && (!c.group || l.edge.to.minor) && c.len < 8) return [c, c.dst];
    }
    return null;
  }

  private clear(p: Place, hw: number, hl: number, way: 'in' | 'out', self?: unknown) {
    const { off, len, dx, dz } = p, sign = Math.sign(off), wide = Math.abs(off);
    for (const c of this.life.parking.spots.values()) if (c.lane === p.lane && Math.abs(c.s - p.s) < 20) return false;
    const from = way === 'in' ? -len : 0, to = way === 'in' ? 0 : len;
    for (const b of this.life.ops.bodies(p.x, p.z, len + 16, this.list)) {
      if ((self !== undefined && b.ref === self) || b.kind === 'ped') continue;
      if (b.kind !== 'player' && b.vx * b.vx + b.vz * b.vz > 1) continue;
      const rx = b.x - p.x, rz = b.z - p.z, lon = rx * dx + rz * dz, lat = (rz * dx - rx * dz) * sign;
      const c = Math.abs(b.dx * dx + b.dz * dz), sn = Math.abs(b.dx * dz - b.dz * dx), el = c * b.hl + sn * b.hw, ew = sn * b.hl + c * b.hw;
      if (lon + el < from - hl - 1 || lon - el > to + hl + 6) continue;
      const margin = way === 'in' && lon > 0 ? 3.5 : 0.8;
      if (Math.abs(lat) < hw + ew + 0.2 && Math.abs(lon) < hl + el + margin) return false;
      for (let i = 0; i <= 10; i++) {
        const u = i / 10, along = from + len * u, side = -wide * (way === 'in' ? 1 - ease(u) : ease(u));
        const turn = Math.atan(Math.min(0.42, (wide * 6 * u * (1 - u)) / len)) * (way === 'in' ? 1 : -1), ca = Math.cos(turn), sa = Math.sin(turn);
        const da = lon - along, ds = lat - side, pad = 0.35;
        if (Math.abs(da) > el + hl * ca + hw * Math.abs(sa) + pad || Math.abs(ds) > ew + hw * ca + hl * Math.abs(sa) + pad) continue;
        if (Math.abs(da * ca + ds * sa) > hl + el * ca + ew * Math.abs(sa) + pad || Math.abs(ds * ca - da * sa) > hw + ew * ca + el * Math.abs(sa) + pad) continue;
        return false;
      }
    }
    return true;
  }

  fits(at: CurbPlace, w: number, l: number, way: 'in' | 'out', self?: Vehicle) { return !!this.place(at, w / 2, l / 2, way, self); }

  private vehicle(a: Agent) { return (a.body as { v: Vehicle } | null)?.v ?? null; }

  arrive(at: CurbPlace, w: number, l: number, fetch = false): Vehicle | null {
    const p = this.place(at, w / 2, l / 2, 'in');
    if (!p) return null;
    const now = this.sim.time, need = (v: number) => (v * v) / 5 + 3;
    const able = (a: Agent) => {
      const m = a.mood;
      return !!m && !!this.vehicle(a) && this.host.plain?.(this.vehicle(a)!) !== false && a.ambient && KINDS.has(a.kind) && a.hw <= w / 2 + 0.05 && a.hl <= l / 2 + 0.1
        && a.v <= 17 && a.glide === 0 && a.shift === 0 && a.ox === 0 && a.oz === 0 && !a.passing && !a.intend && a.pull <= now && a.halt <= now && !a.siren
        && m.act === 'none' && m.sweepLen === 0 && !m.curb && !m.settled;
    };
    const room = p.s - p.len;
    for (const a of queueOf(p.lane)) {
      const lead = room - a.s;
      if (a.lane === p.lane && !a.held.length && a.v > 1 && lead >= need(a.v) && lead < 130 && able(a)) return this.begin(a, p);
    }
    for (const a of this.sim.agents) {
      if (a.dead || a.lane === p.lane || Math.abs(a.x - p.x) > 150 || Math.abs(a.z - p.z) > 150) continue;
      const k = a.plan.indexOf(p.lane);
      if (k < 0 || !able(a)) continue;
      let lead = a.lane.len - a.s + room;
      for (let i = 0; i < k; i++) lead += a.plan[i].len;
      if (lead >= need(a.v) && lead < 150) return this.begin(a, p);
    }
    return fetch ? this.summon(p) : null;
  }

  private summon(p: Place): Vehicle | null {
    const sim = this.sim, f = sim.focus;
    if (sim.target.cars < 4 || sim.ambientCount > sim.limits.cars + 2) return null;
    let lane = p.lane, s = p.s - p.len - 20, way: Lane[] = [];
    for (let gone = 0, n = 0; n < 12 && gone < 220; n++) {
      for (; s > 4; s -= 15, gone += 15) {
        lane.path.at(s, P);
        if (gone < 25 || Math.hypot(P.x - f.x, P.z - f.z) < 45 || sim.host.visible(P.x, P.z) || !sim.roomOn(lane, s, 15)) continue;
        if (this.life.ops.bodies(P.x, P.z, 12, this.list).some((b) => Math.hypot(b.x - P.x, b.z - P.z) < 10)) continue;
        const a = sim.add(this.life.rng() < 0.6 ? 'sedan' : 'hatchback', lane, s, 7);
        if (!a) return null;
        sim.stats.spawned++;
        a.plan = way.slice();
        return this.begin(a, p);
      }
      let up: Lane | null = null, link: Lane | null = null;
      for (const e of lane.edge.revMoves) {
        const m = e.moves.find((q) => q.to === lane.edge);
        if (!m || !(e.roam & CAR) || m.turn === 'uturn') continue;
        for (const u of e.lanes) { const c = sim.g.link(u, m); if (c.dst === lane && c.legal && (!up || m.turn === 'straight')) { up = u; link = c; } }
      }
      if (!up || !link) return null;
      gone += Math.max(0, s) + link.len;
      way = [link, lane, ...way];
      lane = up; s = up.len - 6;
    }
    return null;
  }

  private begin(a: Agent, p: Place) {
    const m = a.mood!, c: Curb = { lane: p.lane, s: p.s, off: p.off, phase: 'in', since: this.sim.time, until: Infinity, staged: false, stay: new Stay(this, p.len) };
    this.life.parking.spots.set(a, c); m.curb = c; m.act = 'park'; m.until = Infinity; m.cap = Infinity;
    m.nudgeGoal = m.bias = 0;
    this.life.cue('park', a);
    return this.vehicle(a);
  }

  state(v: Vehicle) {
    const c = this.host.agent(v)?.mood?.curb;
    return c?.stay && (c.phase === 'in' || c.phase === 'rest') ? c.phase : null;
  }

  leave(v: Vehicle) {
    if (this.state(v) !== 'rest') return false;
    this.host.drop(v);
    return true;
  }

  resume(v: Vehicle) { const c = this.host.agent(v)?.mood?.curb; if (c?.stay) c.until = 0; }

  depart(v: Vehicle) {
    if (v.driver !== 'none' || this.host.busy(v)) return false;
    const { x, y, z } = v.position, yaw = v.yaw, p = this.place({ x, z, yaw }, v.size.x / 2, v.size.z / 2, 'out', v);
    if (!p) return false;
    const sim = this.sim, a = sim.adopt(v.kind, x, z, yaw, 0, p.lane, p.s);
    a.ambient = true; a.y = y; a.hl = v.size.z / 2; a.hw = v.size.x / 2;
    const m = this.life.dress(a);
    m.nudge = m.nudgeGoal = m.bias = 0;
    a.ox = a.oz = a.oyaw = 0; a.shift = a.shiftGoal = p.off;
    sim.pose(a, 0);
    a.ox = x - a.x; a.oz = z - a.z; a.oyaw = wrap(yaw - a.yaw);
    if (Math.abs(a.ox) + Math.abs(a.oz) < 1e-3) a.ox = a.oz = 0;
    sim.pose(a, 0);
    const c: Curb = { lane: p.lane, s: p.s, off: p.off, phase: 'rest', since: sim.time, until: 0.8, staged: false, stay: new Stay(this, p.len) };
    this.life.parking.spots.set(a, c); m.curb = c; m.until = Infinity; m.lookAt = 0;
    this.rest(a, m, c);
    this.host.take(a, v);
    return true;
  }

  private rest(a: Agent, m: Mood, c: Curb) {
    c.phase = 'rest'; c.since = this.sim.time;
    a.v = 0; a.acc = 0; a.yawRate = 0; a.wait = 'held'; a.indicator = null; a.shiftGoal = a.shift; m.sweepLen = 0;
    this.life.ops.enlist(a, false);
    m.resting = true; m.act = 'parked';
  }

  private quit(a: Agent, m: Mood) {
    this.life.parking.drop(a, m);
    if (Math.abs(a.shift) > 0.05) this.life.sweep(a, m, 0, Math.max(7, Math.abs(a.shift) * 3));
  }

  drive(a: Agent, m: Mood, c: Curb, len: number, v0: number) {
    const now = this.sim.time, life = this.life;
    if (a.lane !== c.lane && c.phase === 'in' && a.shift === 0) {
      const k = a.plan.indexOf(c.lane);
      if (k < 0 || a.passing || now - c.since > 60) { this.quit(a, m); return v0; }
      let left = a.lane.len - a.s + c.s - len - 2;
      for (let i = 0; i < k; i++) left += a.plan[i].len;
      if (left < 30) a.indicator = c.off > 0 ? 'right' : 'left';
      return Math.min(v0, Math.sqrt(10 + 3.5 * Math.max(0, left)));
    }
    if ((a.lane !== c.lane && c.phase !== 'out') || a.pull > now || a.passing) { this.quit(a, m); return v0; }
    if (c.phase === 'out') {
      a.indicator = c.off > 0 ? 'left' : 'right';
      if (a.glide === 0) { this.quit(a, m); return v0; }
      return Math.min(v0, 4.5);
    }
    const left = c.s - a.s, top = Math.max(3, len / 3);
    a.indicator = c.off > 0 ? 'right' : 'left';
    if (a.shift === c.off && m.sweepLen === 0) {
      if (a.v < 0.15) { this.rest(a, m, c); life.gap = 0; life.wait = 'held'; }
      return 0;
    }
    if (a.still > 6 || left < -3 || now - c.since > 60) { this.quit(a, m); return v0; }
    if (a.shiftGoal !== c.off) {
      if (left <= len + 0.3) {
        c.lane.path.at(c.s, P, c.off);
        const p = { lane: c.lane, s: c.s, off: c.off, len, x: P.x, z: P.z, dx: P.dx, dz: P.dz };
        life.parking.spots.delete(a);
        const ok = this.clear(p, a.hw, a.hl, 'in');
        life.parking.spots.set(a, c);
        if (!ok) { this.quit(a, m); return v0; }
        m.nudge = 0;
        life.sweep(a, m, c.off, Math.max(5, left - 0.8));
      }
    } else if (m.sweepLen === 0) life.sweep(a, m, c.off, Math.max(3, left));
    if (a.halt > now) return 0;
    return Math.min(v0, left < len + 2 ? (left > 5 ? top : 1.6) : Math.sqrt(top * top + 3.5 * (left - len - 2)));
  }

  accel(a: Agent, c: Curb, len: number, ac: number) {
    if (a.lane !== c.lane) return ac;
    const top = Math.max(3, len / 3), over = c.s - a.s - len - 2;
    if (over > 0 || a.shiftGoal !== c.off) {
      const need = (a.v * a.v - top * top) / (2 * Math.max(1, over));
      return need > 1 ? Math.min(ac, -need * 1.2 - 0.3) : ac;
    }
    if (a.shift === c.off) return -Math.max(1.2, Math.min(3, a.v * 2.5));
    return a.v > top + 0.4 ? Math.min(ac, -4) : ac;
  }

  wait(a: Agent, m: Mood, c: Curb, len: number) {
    const now = this.sim.time;
    if (c.phase === 'rest') {
      if (now - c.since < c.until) return false;
      c.phase = 'leave'; c.since = now; m.act = 'pullOut';
    }
    a.indicator = c.off > 0 ? 'left' : 'right';
    if (now - c.since < 1.5 || now < m.lookAt) return false;
    m.lookAt = now + 0.4;
    if (!this.open(a, now - c.since)) return false;
    this.life.ops.enlist(a, true);
    m.resting = false; c.phase = 'out'; c.since = now;
    a.still = 0; a.stuck = 0; a.wait = 'none'; a.scanGap = Infinity; a.blocker = null; a.changedAt = now;
    const on = a.s + len > c.lane.len - 3 ? this.onward(c.lane) : null;
    if (on) a.plan = [on[0], on[1]];
    this.life.ops.extend(a);
    a.shift = a.shiftGoal = 0;
    this.life.ops.glide(a, c.off, len);
    this.life.cue('pullOut', a);
    return true;
  }

  private open(a: Agent, waited: number) {
    const bold = waited > 15 ? 0.6 : 1, q = queueOf(a.lane);
    for (const o of q) {
      const d = o.s - a.s;
      if (d > -(a.hl + o.hl + 6 + o.v * 3 * bold) && d < a.hl + o.hl + 6) return false;
    }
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
      const person = b.kind === 'ped' || b.kind === 'player';
      if (person) { if (d > -1 && d < b.hl + a.hl + 4 && Math.abs(lat + a.shift * 0.3) < b.hw + a.hw + Math.abs(a.shift) * 0.4) return false; continue; }
      if (d > 0 && d < b.hl + a.hl + 1.5 && Math.abs(lat) < b.hw + a.hw) return false;
      if (Math.abs(lat + a.shift) > b.hw + a.hw + 0.3 && (b.vx * b.vx + b.vz * b.vz < 1 || Math.abs(lat + a.shift * 0.5) > b.hw + 1.2)) continue;
      if (d > -(b.hl + a.hl + 5 + Math.max(0, v) * 4) && d < b.hl + a.hl + 6) return false;
    }
    return true;
  }
}
