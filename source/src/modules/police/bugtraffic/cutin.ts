
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Body } from '../driver.ts';
import { clamp, dist, isStreet, Path, smooth, type RoadGraph, type Snap } from '../nav.ts';
import { junctions } from '../tactics/cutoff.ts';
import type { Meeting } from '../tactics/meetings.ts';
import type { Ground, Quarry, Unit } from '../tactics/pacer.ts';

export interface CutEvents {
  pull(u: Unit, free: number): void;
  passed(u: Unit): void;
}

type Phase = 'run' | 'merge' | 'block' | 'yield' | 'tail';
interface Cut { u: Unit; m: Meeting; phase: Phase; t: number; held: number;   at: number; way: Path;   meet: number; s: number; stray: number; half: number; lane: number; free: number; pace: number; hit: boolean; check: number;   lead: boolean; turns: number }

export const LEAD = 1.5;
export const HOLD = [0, 0, 0, 3, 3.5, 4], SLOW = [1, 1, 1, 0.78, 0.72, 0.68];
export const REST = [0, 0, 0, 20, 15, 12];
const MOUTH = 14;

const latOf = (p: { x: number; z: number; dx: number; dz: number }, x: number, z: number) => -(x - p.x) * p.dz + (z - p.z) * p.dx;

export class CutIn {
  readonly now = new Map<Unit, Cut>();
  rest = 4;
  pulls = 0; passes = 0;
  chases = true;
  private g: Ground;
  private ev: CutEvents;
  private tried = new WeakSet<Meeting>();
  constructor(g: Ground, ev: CutEvents) { this.g = g; this.ev = ev; }

  has(u: Unit) { return this.now.has(u); }
  reset() { for (const c of [...this.now.values()]) this.drop(c); this.rest = 4; }

  get warn() {
    for (const c of this.now.values()) if (c.phase === 'merge' || (c.phase === 'block' && c.held < 2.5 && c.turns >= 0)) return 'Cruiser cutting in! Go round it';
    return undefined;
  }

  private drop(c: Cut) {
    this.now.delete(c.u);
    c.u.cutting = false; c.u.repath = 0; c.u.d.nimble = 1;
    c.u.d.setPath([]);
  }

  cancel(u: Unit) { const c = this.now.get(u); if (c) this.drop(c); }

  update(dt: number, level: number, ok: boolean, posts: ReadonlyMap<Unit, { m: Meeting; led?: boolean }>, q: Quarry, speed: number, usable: (u: Unit) => boolean) {
    this.rest -= dt;
    for (const c of [...this.now.values()]) if ((!ok && c.phase === 'run') || !usable(c.u) || c.u.pulling) this.drop(c);
    if (!ok || level < 3 || speed < 9 || !posts.size) return;
    for (const [u, { m, led }] of posts) {
      if (led || this.now.has(u) || this.tried.has(m) || !m.side || !usable(u) || this.now.size >= 2) continue;
      if (dist(u.d.x, u.d.z, m.x, m.z) > 180) continue;
      this.tried.add(m);
      const c = this.plan(u, m, q, speed);
      if (c) this.now.set(u, c);
    }
  }

  get ready() { return this.rest <= 0 && ![...this.now.values()].some((c) => c.lead && c.phase !== 'tail'); }

  send(u: Unit, m: Meeting, q: Quarry, speed: number) {
    const c = this.plan(u, m, q, speed);
    if (c) { this.tried.add(m); this.now.set(u, c); }
    return !!c;
  }

  ahead(u: Unit, m: Meeting, q: Quarry, speed: number) {
    const G = this.g.roads, d = u.d, fwd = m.edge.dx * m.dx + m.edge.dz * m.dz > 0;
    const end = G.ahead(m.edge, fwd, 320, true), b = G.snap(q.x, q.z, 25, (e) => G.comp(e) === G.comp(m.edge.edge));
    if (!end || !b) return false;
    const more = G.route(m.edge, end), come = G.route(b, m.edge);
    if (more.length < 2 || come.length < 2 || new Path(more).len < 160) return false;
    const meet = new Path(come).len;
    if (meet > dist(q.x, q.z, m.x, m.z) * 1.4 + 15) return false;
    d.setPath(smooth(more, 11));
    if (!d.path) return false;
    d.bite = Math.max(d.bite, 20); d.speed = 10;
    const way = new Path([...come, ...more.slice(1)]), side = latOf(way.at(0), q.x, q.z);
    this.now.set(u, { u, m, phase: 'block', t: 0, held: 0, at: 0, way, meet, s: 0, stray: 0, half: Math.max(1.2, m.edge.edge.road.width / 2 - d.hw), lane: d.lateral(), free: side > 0 ? -1 : 1, pace: Math.max(speed, 14), hit: false, check: 0, lead: true, turns: -1 });
    return true;
  }

  private again(c: Cut, q: Quarry, speed: number) {
    const s = this.g.street(q.x, q.z);
    if (!s || !this.chases || c.turns >= 2 || speed < 8) return false;
    const al = (s.dx * q.vx + s.dz * q.vz) / speed;
    if (Math.abs(al) < 0.9) return false;
    this.now.delete(c.u);
    for (const m of junctions(this.g.roads, s, al > 0, 50, 220, 6)) {
      if (dist(c.u.d.x, c.u.d.z, m.x, m.z) > 180) continue;
      const n = this.plan(c.u, m, q, speed);
      if (n) { n.turns = c.turns + 1; this.now.set(c.u, n); return true; }
    }
    this.now.set(c.u, c);
    return false;
  }

  private plan(u: Unit, m: Meeting, q: Quarry, speed: number): Cut | null {
    const G: RoadGraph = this.g.roads, d = u.d, comp = G.comp(m.edge.edge);
    const on = (x: number, z: number) => G.snap(x, z, 25, (e) => G.comp(e) === comp);
    const a = on(d.x, d.z), b = on(q.x, q.z);
    if (!a || !b) return null;
    const fwd = m.edge.dx * m.dx + m.edge.dz * m.dz > 0, end = G.ahead(m.edge, fwd, 260, true);
    if (!end) return null;
    const more = G.route(m.edge, end), into = G.route(a, m.edge, { heading: yawForward(d.yaw) }), come = G.route(b, m.edge);
    if (more.length < 2 || into.length < 2 || come.length < 2) return null;
    const out = new Path(more), inn = new Path(into), meet = new Path(come).len, way = new Path([...come, ...more.slice(1)]);
    if (out.len < 30 || inn.len < 22 || inn.len > 220 || meet < 30 || meet > dist(q.x, q.z, m.x, m.z) * 1.4 + 15) return null;
    const k = inn.at(Math.max(0, inn.len - 15)), o = out.at(15), turn = k.dx * m.dx + k.dz * m.dz;
    if (turn < -0.6 || turn > 0.75) return null;
    const onward = o.dx * m.dx + o.dz * m.dz > 0.8 && k.dx * o.dx + k.dz * o.dz > -0.5;
    const h = inn.at(3), [ux, uz] = yawForward(d.yaw);
    if (h.dx * ux + h.dz * uz < 0.3) return null;
    if (!isStreet(end.edge.road) || m.edge.edge.road.width < 7) return null;
    const spare = meet / Math.max(8, speed) - (inn.len / 20 + 0.5);
    if (spare < -0.5) return null;
    const pts: XZ[] = [...into, ...more.slice(1)];
    d.setPath(smooth(pts, 11));
    if (!d.path) return null;
    d.bite = Math.max(d.bite, 20);
    const at = d.path.project(m.x, m.z, 0, d.path.len).s;
    const lead = onward && this.rest <= 0 && spare > 0.8 && out.len > 130 && m.edge.edge.road.width >= 8 && ![...this.now.values()].some((c) => c.lead && c.phase !== 'tail');
    return { u, m, phase: 'run', t: 0, held: 0, at, way, meet, s: 0, stray: 0, half: Math.max(1.2, m.edge.edge.road.width / 2 - d.hw), lane: 0, free: 1, pace: 0, hit: false, check: 0, lead, turns: 0 };
  }

  private launch(c: Cut, q: Quarry, speed: number, again = false) {
    const G = this.g.roads, d = c.u.d, fx = q.vx / (speed || 1), fz = q.vz / (speed || 1);
    const ox = d.x - q.x, oz = d.z - q.z, far = Math.hypot(ox, oz) || 1;
    if ((ox * fx + oz * fz) / far > 0.8 && !(again && far < 30)) return false;
    const comp = G.comp(c.m.edge.edge), on = (x: number, z: number) => G.snap(x, z, 25, (e) => G.comp(e) === comp && isStreet(e.road));
    const a = on(d.x, d.z), b = on(q.x + fx * 12, q.z + fz * 12) ?? on(q.x, q.z);
    if (!a || !b || Math.abs(b.dx * fx + b.dz * fz) < 0.7) return false;
    const end = G.ahead(b, b.dx * fx + b.dz * fz > 0, 160, true);
    const pts = end ? G.route(a, end, { heading: yawForward(d.yaw) }) : [];
    if (pts.length < 2) return false;
    const P = new Path(pts), h = P.at(4), [ux, uz] = yawForward(d.yaw);
    if (P.len > far + 220 || h.dx * ux + h.dz * uz < 0) return false;
    d.setPath(smooth(pts, 10));
    if (!again) c.held = 0;
    c.phase = 'tail'; c.lead = false; c.u.cutting = false;
    return !!d.path;
  }

  drive(u: Unit, dt: number, q: Quarry, speed: number, level: number, top: number, accel: number): boolean {
    const c = this.now.get(u);
    if (!c) return false;
    const d = u.d, path = d.path;
    c.t += dt;
        if (!path || d.shoved || d.stuck > 2 || c.t > 25 || (d.remaining < 15 && c.phase !== 'block')) { this.drop(c); return false; }
    const bodies = this.g.bodies(u);
    const goal = (want: number, lane: number, half: number, stopShort = 0, pace = 0) => d.update(dt, { speed: want, stopShort, pace, urgent: true, accel: accel + 2, grip: 18, left: -half, right: half, lane, squeeze: 1 }, bodies);
    const me: Body = { x: q.x, z: q.z, vx: q.vx, vz: q.vz, hw: q.hw, hl: q.hl, yaw: Math.atan2(-q.vx, -q.vz), stop: true, gap: 4 };

    if (c.phase === 'run') {
      const pr = c.way.project(q.x, q.z, c.s, 80);
      if (pr.d < 18) c.s = Math.max(c.s, pr.s);
      const togo = c.meet - c.s, due = togo / Math.max(8, speed), left = c.at - d.s;
      c.stray = pr.d > 22 && togo > 25 ? c.stray + dt : 0;
      if (c.stray > 0.8 && this.again(c, q, speed)) return true;
      if (c.stray > 1.6 || speed < 4) { this.drop(c); return false; }
      if (c.lead) {
        if (left > 14 && left / 20 + (d.speed < 5 ? 0.6 : 0) > due) c.lead = false;
        else if (left < 16) {
          c.phase = 'merge'; c.held = 0; this.pulls++; u.cutting = true; this.rest = REST[level] ?? 12;
          const side = latOf(c.way.at(c.s), q.x, q.z);
          c.free = side > 0 ? -1 : 1;
          c.lane = clamp(side, -c.half + (c.free < 0 ? 2.6 : 0), c.half - (c.free > 0 ? 2.6 : 0));
          this.ev.pull(u, c.free);
        } else {
          goal(left > 30 ? clamp((left - 25) / Math.max(0.4, due - LEAD - 1.8), 12, Math.min(top, 32)) : clamp(left / Math.max(0.4, due - LEAD), 6, Math.min(top, 24)), 0.8, 2.5);
          return true;
        }
      }
      if (!c.lead) {
        const ox = q.x - c.m.x, oz = q.z - c.m.z, past = ox * c.m.dx + oz * c.m.dz, off = Math.abs(-ox * c.m.dz + oz * c.m.dx);
        const along = (q.vx * c.m.dx + q.vz * c.m.dz) / speed;
        const gone = togo < 30 && ((past > -speed * 0.7 && along > 0.9) || past > 2 || (off > 9 && ox * q.vx + oz * q.vz > 0));
        if (gone) {
          if ((c.check -= dt) <= 0) { c.check = 0.2; if (this.launch(c, q, speed)) return true; }
          if ((c.held += dt) > 1.2) { this.drop(c); return false; }
        }
        const room = left - MOUTH, eta = due - 0.7;
        if (room < 1) { d.halt(dt, 10); return true; }
        goal(Math.min(top, 30, Math.sqrt(2 * 8 * room) + 2, Math.max(4, room / Math.max(0.4, eta))), 1.2, 2.5);
        return true;
      }
    }

    c.held += dt;
    if (c.phase === 'tail') {
      const pr = path.project(q.x, q.z, Math.max(0, d.s - 15), 100);
      if (pr.d > 10 && c.held > 0.6) {
        if (!this.launch(c, q, speed, true)) { this.drop(c); return false; }
        return true;
      }
      const gap = pr.s - d.s;
      if (c.held > 5 || speed < 4 || (gap < -5 && c.held > 1.5)) { this.drop(c); return false; }
      bodies.push(me);
      goal(Math.min(top, Math.max(18, speed + 12)), 0.8, 3, Math.max(0, path.len - pr.s + 7), speed);
      return true;
    }

    const pr = c.way.project(q.x, q.z, c.s, 60), here = c.way.at(pr.s);
    if (pr.d < 18) c.s = pr.s;
    const own = c.phase === 'merge' ? c.meet + d.s - c.at : c.way.project(d.x, d.z, Math.max(0, pr.s - 20), 150).s;
    const gap = own - pr.s, side = latOf(here, q.x, q.z), mine = d.lateral(path), nose = d.hl + q.hl;
    if (pr.d > 14 && c.phase !== 'yield') {
      if (gap < 25 && this.launch(c, q, speed)) return true;
      this.drop(c); return false;
    }
    u.cutting = true;
    if (c.phase === 'merge') {
      const [ux, uz] = yawForward(d.yaw), o = path.at(d.s);
      if (gap < nose + 1) { c.phase = 'tail'; c.held = 0; c.lead = false; u.cutting = false; bodies.push(me); goal(8, 0, c.half); return true; }
      goal(clamp(speed, 14, 24), c.lane, c.half);
      if ((d.s > c.at + 8 && ux * o.dx + uz * o.dz > 0.9) || c.held > 4) { c.phase = 'block'; c.held = 0; c.pace = Math.max(speed, 14); c.lane = mine; }
      return true;
    }

    const clear = gap - nose, inline = Math.abs(side - mine) < d.hw + q.hw + 0.4;
    if (c.phase === 'yield') {
      if (gap < -nose - 2 || c.held > 5 || (pr.d > 14 && c.held > 1) || (speed < 3 && c.held > 1.5)) { this.drop(c); return false; }
      if (gap > 2) c.lane = clamp(side - c.free * (d.hw + q.hw + 1.6), -c.half, c.half);
      goal(inline && gap > 0 ? Math.max(speed + 1, 9) : Math.max(6, Math.min(d.speed, speed * 0.6)), c.lane, c.half + 0.3);
      return true;
    }

    if ((c.check -= dt) <= 0) {
      c.check = 0.5;
      const s: Snap | null = this.g.street(d.x, d.z);
      if (s) c.half = Math.max(1.2, s.edge.road.width / 2 - d.hw);
    }
    if (clear < 0.3 && Math.abs(side - mine) < d.hw + q.hw) c.hit = true;
    if (gap < 1) {
      if (!c.hit) { this.passes++; this.ev.passed(u); }
      { this.drop(c); return false; }
    }
    if (c.turns < 0) {
      if (gap > 45) { c.held = 0; goal(clamp(speed - 10, 8, 14), c.lane, c.half + 0.3); return true; }
      c.turns = 0; c.t = 5; this.pulls++; this.rest = REST[level] ?? 12; this.ev.pull(u, c.free);
    }
    if (gap > 130 || c.t > 22) { this.drop(c); return false; }
    if (clear > 14 && c.held < 0.5 && c.t < 18) c.held = 0;
    if (c.held > (HOLD[level] ?? 4) || speed < 4 || d.remaining < 60) {
      c.phase = 'yield'; c.held = 0;
      c.free = side > 0 ? 1 : -1;
      return true;
    }
    if (clear > 10) {
      const lo = -c.half + (c.free < 0 ? 2.8 : 0), hi = c.half - (c.free > 0 ? 2.8 : 0);
      const want = lo > hi ? 0 : clamp(side, lo, hi);
      c.lane += clamp(want - c.lane, -1.6 * dt, 1.6 * dt);
    } else c.lane = mine;
    c.pace += (clamp(speed, 10, 40) - c.pace) * Math.min(1, dt * (speed > c.pace ? 1 : 0.5));
    let want = Math.max(9, c.pace * (SLOW[level] ?? 0.7));
    if (clear > 14) want = Math.min(want, Math.max(9, speed - 4 - (clear - 14) * 0.3));
    if (inline && clear < 6) want = Math.max(want, speed - 2 + (6 - clear) * 0.8);
    goal(Math.min(want, top), c.lane, c.half + 0.3);
    return true;
  }
}
