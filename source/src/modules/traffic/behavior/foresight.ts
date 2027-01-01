import type { Bus } from '../../transit/api.ts';
import { BUS, CAR, type Edge, type Lane, type Move } from '../graph.ts';
import { clamp, Path, sample, type Sample } from '../path.ts';
import type { Agent, Body, Sim } from '../sim.ts';

export interface Guide { of?: object; shapes: readonly (readonly (readonly [number, number])[])[]; sign?: string; stop?: readonly [number, number] | null }

export function guideOf(bus: Bus, was?: Guide | null): Guide | null {
  const pats = bus.route?.patterns;
  if (!pats) return null;
  if (!was || was.of !== bus || was.sign !== bus.headsign) {
    const own = pats.filter((p) => p.headsign === bus.headsign);
    was = { of: bus, sign: bus.headsign, shapes: (own.length ? own : pats).map((p) => p.points) };
  }
  was.stop = bus.nextStop?.at ?? null;
  return was;
}

const P = sample(), Q = sample(), R = sample();
const STEP = 2.5, MOST = 44;
const HORIZON = 5;
const drivable = (e: Edge) => (e.cls & (CAR | BUS)) !== 0 && e.lanes.length > 0;

const shapes = new WeakMap<object, Path>();
const pathOf = (s: readonly (readonly [number, number])[]) => { let p = shapes.get(s); if (!p) shapes.set(s, (p = new Path(s.flatMap((q) => [q[0], q[1]])))); return p; };

class Mover {
  b: Body;
  seen = 0;
  dx: number; dz: number;
  bend = 0;
  v = 0; acc = 0;
  still = 0;
  lane: Lane | null = null; s = 0;
  turn: Lane | null = null; called = 0; call = 0; due = 0;
  spent = 0;
  route: Path | null = null; at = 0; routeTry = -9; seek = 0;
  pts = new Float64Array(MOST * 5);
  n = 0;
  x0 = 0; z0 = 0; x1 = 0; z1 = 0;
  kind = 0;
  planned = -9;
  whole = false;
  constructor(b: Body) { this.b = b; this.dx = b.dx; this.dz = b.dz; }
}

export class Hold {
  gap = Infinity;
  to: Mover | null = null;
  from = 0;
  ignore: Mover | null = null; ignoreTo = 0;
  until = 0;
  spent = 0;
  eased: number;
  constructor(now: number) { this.eased = now; }
}

export class Foresight {
  private sim: Sim;
  private ahead: (a: Agent, d: number, out: Sample) => Sample;
  private known = new Map<object, Mover>();
  private live: Mover[] = [];
  private x0 = 0; private z0 = 0; private x1 = 0; private z1 = 0;
  private clock = 0; private until = 0;
  given = 0;
  holding = false;

  constructor(sim: Sim, ahead: (a: Agent, d: number, out: Sample) => Sample) { this.sim = sim; this.ahead = ahead; }

  update(dt: number) {
    const sim = this.sim, now = sim.time, f = sim.focus;
    this.live.length = 0;
    this.x0 = this.z0 = Infinity; this.x1 = this.z1 = -Infinity;
    for (const b of sim.bodies) {
      if (!b.ai || b.crew || b.kind !== 'vehicle' || b.hl < 1.5) continue;
      if ((b.x - f.x) ** 2 + (b.z - f.z) ** 2 > 230 * 230) continue;
      const key = (b.ref as object | undefined) ?? b;
      let m = this.known.get(key);
      if (!m || m.b !== b) this.known.set(key, (m = new Mover(b)));
      const v = b.vx * b.dx + b.vz * b.dz, cr = m.dx * b.dz - m.dz * b.dx;
      if (dt > 0) {
        const k = Math.min(1, dt * 6);
        m.bend += ((v > 0.8 ? clamp(cr / (v * dt), -0.25, 0.25) : 0) - m.bend) * k;
        m.acc += (clamp((v - m.v) / dt, -8, 6) - m.acc) * Math.min(1, dt * 4);
      }
      m.dx = b.dx; m.dz = b.dz; m.v = v; m.seen = now;
      m.still = Math.abs(v) < 0.4 ? m.still + dt : 0;
      if (now >= m.due) { m.planned = now; m.due = now + (m.still > 2.5 ? 0.6 : 0.15); this.foresee(m); }
      if (m.n) {
        this.live.push(m); this.until = now + 1;
        this.x0 = Math.min(this.x0, m.x0 - 66); this.z0 = Math.min(this.z0, m.z0 - 66); this.x1 = Math.max(this.x1, m.x1 + 66); this.z1 = Math.max(this.z1, m.z1 + 66);
      }
    }
    this.holding = now < this.until;
    if ((this.clock += dt) > 5) {
      this.clock = 0;
      for (const [k, m] of this.known) if (now - m.seen > 5) this.known.delete(k);
    }
  }

  private put(m: Mover, x: number, z: number, dx: number, dz: number, t: number) {
    const i = m.n++ * 5, p = m.pts;
    p[i] = x; p[i + 1] = z; p[i + 2] = dx; p[i + 3] = dz; p[i + 4] = t;
    if (x < m.x0) m.x0 = x; if (x > m.x1) m.x1 = x; if (z < m.z0) m.z0 = z; if (z > m.z1) m.z1 = z;
  }

  private foresee(m: Mover) {
    const b = m.b, v = m.v;
    m.n = 0; m.whole = false; m.x0 = m.x1 = b.x; m.z0 = m.z1 = b.z;
    if (v < -0.8) {
      m.kind = 2; m.lane = m.turn = null;
      const reach = Math.min(10, -v * 2.5);
      for (let d = 0; d <= reach; d += STEP) this.put(m, b.x - b.dx * d, b.z - b.dz * d, b.dx, b.dz, d / -v);
      return this.bound(m);
    }
    if (b.dwelling || m.still > 2.5 || (v < 0.3 && !m.lane) || (b.siren && v < 2)) return;
    this.track(m);
    this.follow(m);
    const call = (m.call = b.turn === 'right' ? 1 : b.turn === 'left' ? -1 : 0);
    if (!call) m.spent = 0;
    if (!m.lane) {
      if (v < 1 || (Math.abs(m.bend) < 0.015 && !b.siren)) return;
      m.kind = 0;
      let x = b.x, z = b.z, dx = b.dx, dz = b.dz;
      const reach = clamp(v * 2.5, 6, 40);
      for (let d = 0; d <= reach && m.n < MOST; d += STEP) {
        this.put(m, x, z, dx, dz, d / v);
        const w = d < v * 1.5 ? m.bend * STEP : 0, c = Math.cos(w), s = Math.sin(w), nx = dx * c - dz * s;
        dz = dz * c + dx * s; dx = nx; x += dx * STEP; z += dz * STEP;
      }
      return this.bound(m);
    }
    m.kind = 1;
    let lane = m.lane, s = m.s;
    lane.path.at(s, P);
    const ox = b.x - P.x, oz = b.z - P.z, called = call !== m.spent ? call : 0;
    let t = 0, sp = Math.max(v, 1.5), guard = 0, turned = !!lane.src && lane.move!.turn !== 'straight';
    const parking = m.acc < -2.5 && v < 5 && !lane.src && !called && lane.len - s > b.hl + 15;
    const top = b.siren ? Math.max(v, 6) : Math.max(v, b.hl > 3 ? 6 : 7), acc = b.hl > 3 ? 1.2 : 2.5;
    const reach = parking ? (v * v) / -m.acc / 2 + 3 : clamp(Math.max(v, 5) * HORIZON + b.hl, 15, b.siren ? 90 : 55);
    m.whole = !parking;
    for (let d = 0; d <= reach && m.n < MOST; d += STEP) {
      while (s > lane.len) {
        s -= lane.len;
        const next = lane.dst ?? this.choose(m, lane, d - s, turned ? 0 : called);
        if (!next || guard++ > 8) { m.whole = m.whole && d > 20; return this.bound(m); }
        if (next.src && next.move!.turn !== 'straight') turned = true;
        lane = next;
      }
      lane.path.at(s, P);
      const fade = Math.max(0, 1 - d / 25);
      this.put(m, P.x + ox * fade, P.z + oz * fade, P.dx, P.dz, t);
      const cap = lane.src ? Math.max(4.5, lane.vmax * 1.3) : top;
      sp = sp < cap ? Math.min(cap, sp + (acc * STEP) / Math.max(sp, 2)) : Math.max(cap, sp - (2.5 * STEP) / sp);
      t += STEP / sp; s += STEP;
      if (t > HORIZON + 1) break;
    }
    this.bound(m);
  }

  private bound(m: Mover) { const r = m.b.hl + 4; m.x0 -= r; m.x1 += r; m.z0 -= r; m.z1 += r; }

  private track(m: Mover) {
    const b = m.b, g = this.sim.g;
    if (m.lane) {
      let l: Lane | null = m.lane;
      for (let k = 0; l && k < 3; k++) {
        const h = l.path.project(b.x, b.z);
        l.path.at(h.s, P);
        const dot = P.dx * b.dx + P.dz * b.dz;
        if (h.s < l.len - 0.05 && h.dist < (l.src ? 4.5 : 2.6) && dot > (l.src ? 0.6 : 0.85)) { m.lane = l; m.s = h.s; return; }
        if (l.src && l.move!.turn !== 'straight' && h.s >= l.len - 0.05) m.spent = b.turn === 'right' ? 1 : b.turn === 'left' ? -1 : 0;
        if (!l.src) l = m.turn?.src === l ? m.turn : null;
        else { l = l.dst; m.turn = null; }
      }
      m.lane = m.turn = null;
    }
    if (this.sim.time < m.seek) return;
    let best: Lane | null = null, bs = 0, low = Infinity;
    for (const e of g.edgesNear(b.x, b.z, 20)) {
      if (!drivable(e)) continue;
      const c = e.center.project(b.x, b.z);
      if (c.dist > e.width / 2 + 14) continue;
      e.center.at(c.s, P);
      if (P.dx * b.dx + P.dz * b.dz < -0.3) continue;
      for (const l of e.lanes) {
        const h = l.path.project(b.x, b.z);
        l.path.at(h.s, P);
        const dot = P.dx * b.dx + P.dz * b.dz;
        if (h.dist < 2.8 && dot > 0.88 && h.s < l.len - 0.3 && h.s > 0.05) { const sc = h.dist + (1 - dot) * 10; if (sc < low) { low = sc; best = l; bs = h.s; } }
      }
      if (e.center.len - c.s > 30 || Math.hypot(e.to.x - b.x, e.to.z - b.z) > 28) continue;
      if (e.inX * b.dx + e.inZ * b.dz < -0.2) continue;
      const call = b.turn;
      for (const mv of e.moves) {
        if (mv.turn === 'uturn' || !drivable(mv.to)) continue;
        for (const l of mv.turn === 'straight' ? e.lanes : [e.lanes[mv.turn === 'right' ? e.lanes.length - 1 : 0]]) {
          const k = g.link(l, mv), h = k.path.project(b.x, b.z);
          if (h.dist > 4.5 || h.s > k.len - 0.5) continue;
          k.path.at(Math.min(k.len, h.s + 3), P);
          const dot = P.dx * b.dx + P.dz * b.dz;
          if (dot < 0.75) continue;
          const side = mv.turn === 'right' ? 1 : mv.turn === 'left' ? -1 : 0;
          let sc = h.dist + (1 - dot) * 14 + 0.5;
          if (call && call !== mv.turn) sc += 1.5;
          if (Math.abs(m.bend) > 0.025 && Math.sign(m.bend) !== side) sc += 2;
          if (sc < low) { low = sc; best = k; bs = h.s; }
        }
      }
    }
    m.lane = best; m.s = bs;
    if (!best) m.seek = this.sim.time + 0.4;
  }

  private follow(m: Mover) {
    const b = m.b, gd = b.guide, now = this.sim.time;
    if (!gd) { m.route = null; return; }
    if (m.route && this.near(m, m.route, m.at - 10, m.at + 40) < 12) return;
    m.route = null;
    if (now < m.routeTry) return;
    m.routeTry = now + 3;
    let low = 12;
    for (const sh of gd.shapes) {
      if (sh.length < 2) continue;
      const p = pathOf(sh), d = this.near(m, p, 0, p.len);
      if (d < low) { low = d; m.route = p; }
    }
    if (m.route) this.near(m, m.route, 0, m.route.len);
  }

  private near(m: Mover, p: Path, s0: number, s1: number) {
    const b = m.b, q = p.pts;
    let best = Infinity;
    for (let i = p.seg(Math.max(0, s0)); i < p.cum.length - 1 && p.cum[i] <= s1; i++) {
      const ax = q[2 * i], az = q[2 * i + 1], l = p.cum[i + 1] - p.cum[i] || 1e-6, dx = (q[2 * i + 2] - ax) / l, dz = (q[2 * i + 3] - az) / l;
      if (dx * b.dx + dz * b.dz < 0.5 || Math.abs(ax - b.x) > l + 15) continue;
      const t = clamp((b.x - ax) * dx + (b.z - az) * dz, 0, l), d = Math.hypot(b.x - ax - dx * t, b.z - az - dz * t);
      if (d < best) { best = d; m.at = p.cum[i] + t; }
    }
    return best;
  }

  private choose(m: Mover, lane: Lane, d: number, called: number): Lane | null {
    const sim = this.sim, e = lane.edge, b = m.b, front = d - b.hl;
    if (!e.internal && e.to.group && !b.siren && front > -4) {
      const sig = sim.signalFor(e);
      if (sig === 'red' && front > (m.v * m.v) / 8 && !(front < 15 && m.acc > 0.3)) return null;
      if (m.still > 0.3 && !(called && front < 15)) return null;
    }
    if (m.still > 1 && !called) return null;
    const quiet = !!m.route && !m.call && !m.spent && d < 20;
    if (m.turn?.src === lane && m.called === called && !(quiet && Math.abs(m.turn.move!.angle) > 0.9)) return m.turn;
    const opts = e.moves.filter((q) => q.turn !== 'uturn' && drivable(q.to));
    const stop = b.guide?.stop;
    const curbing = !!stop && called > 0 && Math.hypot(stop[0] - b.x, stop[1] - b.z) < 42 + b.hl;
    const want = d > 42 || curbing ? '' : called > 0 ? 'right' : called < 0 ? 'left' : '';
    const real = e.rank >= 2 && opts.some((q) => q.to.rank >= 2 || q.to.internal);
    let pick: Move | null = null, top = -Infinity;
    if (m.route) m.route.at(m.at + d + 30, Q);
    const fits = (to: Edge) => {
      to.center.at(Math.min(to.center.len, 22), R);
      return (Q.dx * R.dx + Q.dz * R.dz) * 4 - Math.hypot(Q.x - R.x, Q.z - R.z) * 0.12;
    };
    for (const q of opts) {
      const minor = real && q.to.rank < 2 && !q.to.internal;
      const via = q.to.internal ? q.to.moves.filter((o) => o.turn !== 'uturn' && drivable(o.to)) : [];
      let sc = (q.turn === 'straight' ? 3 : 0) + Math.min(q.to.rank, 6) * 0.4 - Math.abs(q.angle) - (minor ? 20 : 0);
      if (want) sc += q.turn === want ? 10 : q.turn === 'straight' && via.some((o) => o.turn === want && o.to.rank >= 2) ? 9 : 0;
      if (m.route) sc = sc * 0.3 + (quiet && Math.abs(q.angle) > 0.9 ? -6 : 0) + 2 * (q.to.internal && via.length ? Math.max(...via.map((o) => fits(o.to))) : fits(q.to));
      if (sc > top) { top = sc; pick = q; }
    }
    if (!pick) return null;
    const link = sim.g.link(lane, pick);
    if (link.dst!.isBike) return null;
    if (lane === m.lane) { m.turn = link; m.called = called; }
    return link;
  }

  private of(b: Body) {
    const m = this.known.get((b.ref as object | undefined) ?? b);
    return m && m.n > 2 && m.kind === 1 && m.whole && !b.siren && Math.abs(m.v) > 1 ? m : null;
  }

  clears(a: Agent, b: Body, d: number) {
    const m = this.of(b);
    if (!m) return false;
    const p = m.pts, w = b.hw + a.hw + 0.2;
    for (let e = Math.max(a.hl, d - 6); e <= d + 8; e += 2.5) {
      this.ahead(a, e, Q);
      for (let i = 0; i < m.n * 5; i += 5) {
        if (p[i + 4] > 3) break;
        const ox = Q.x - p[i], oz = Q.z - p[i + 1], u = ox * p[i + 2] + oz * p[i + 3], l = Math.abs(oz * p[i + 2] - ox * p[i + 3]);
        if (l > w || Math.abs(u) > b.hl) continue;
        if (p[i + 2] * Q.dx + p[i + 3] * Q.dz < -0.85 && l > 1.3) continue;
        return false;
      }
    }
    return true;
  }

  keepsOff(b: Body, link: Lane) {
    const m = this.of(b);
    if (!m) return false;
    const p = m.pts, w = b.hw + 1.6;
    for (let s = 0; s <= link.len; s += 2.5) {
      link.path.at(s, Q);
      for (let i = 0; i < m.n * 5; i += 5) {
        if (p[i + 4] > 4) break;
        const ox = Q.x - p[i], oz = Q.z - p[i + 1], l = Math.abs(oz * p[i + 2] - ox * p[i + 3]);
        if (l > w || Math.abs(ox * p[i + 2] + oz * p[i + 3]) > b.hl + 1) continue;
        if (p[i + 2] * Q.dx + p[i + 3] * Q.dz < -0.85 && l > 1.3) continue;
        return false;
      }
    }
    return true;
  }

  give(a: Agent, span: number, look: number, raw: number, gate: number, line: number): number {
    let h = a.yielding;
    const now = this.sim.time;
    if (h?.to) { h.gap = Math.max(0, h.gap - a.v * span); h.spent += span; if (now < a.yieldAt) return h.gap; }
    else if (h && h.spent > 0) h.spent -= now - h.eased;
    if (h) h.eased = now;
    a.yieldAt = now + (h?.to ? 0.1 : 0.12 + (a.id % 5) * 0.02);
    if (!h?.to && (a.x < this.x0 || a.x > this.x1 || a.z < this.z0 || a.z > this.z1)) return Infinity;
    h ??= a.yielding = new Hold(now);
    const was = h.to;
    if ((!a.mood || a.mood.act === 'none' || a.mood.act === 'gawk') && !a.passing && a.push <= 0) {
      const reach = Math.min(look, 60, Math.max(14, raw + a.hl * 2 + 4), (a.v * a.v) / 5 + 22), r = reach / 2 + 6;
      if (was) {
        const holds = was.n > 0 && was.seen === now && this.meet(a, was, reach, true) < Infinity;
        if (now - h.from > 8 || (was.still > 1.2 && a.still > 1)) { h.ignore = was; h.ignoreTo = now + 6; }
        else if (holds) { h.until = now + 0.6; return h.gap; }
        else if (now < h.until) return h.gap;
        else { h.ignore = was; h.ignoreTo = now + 0.8; }
        h.to = null; h.gap = Infinity;
      }
      if (h.spent > 8) return Infinity;
      const mx = a.x + (a.dx * reach) / 2, mz = a.z + (a.dz * reach) / 2;
      let best = Infinity, who: Mover | null = null;
      for (const m of this.live) {
        if (mx + r < m.x0 || mx - r > m.x1 || mz + r < m.z0 || mz - r > m.z1) continue;
        if (this.sim.clearance?.owns(m.b)) continue;
        if ((h.ignore === m && now < h.ignoreTo) || Math.abs((m.b.y ?? 0) - a.y) > 4) continue;
        const g = this.meet(a, m, reach, false);
        if (g < best) { best = g; who = m; }
      }
      if (!who) return Infinity;
      const need = (g: number) => (a.v * a.v) / (2 * Math.max(0.5, g)), inside = !!a.lane.src || a.held.length > 0;
      let stop = Math.max(0, best - 3);
      if (gate >= 0 && line > -0.5 && best > line - 1 && (a.v < 2 || need(line) < 4)) {
        let through = 0;
        for (let k = gate; k < a.plan.length && (k === gate || a.plan[k].group); k++) through += a.plan[k].len;
        if (best < line + through + 4) stop = Math.max(0, line);
      }
      if ((a.v > 3 && need(stop) > (inside ? 3.6 : 4.2)) || (inside && best < 3)) return Infinity;
      h.to = who; h.from = now; h.until = now + 0.6; this.given++;
      return (h.gap = stop);
    }
    h.to = null;
    return (h.gap = Infinity);
  }

  private meet(a: Agent, m: Mover, reach: number, holding: boolean): number {
    const b = m.b, p = m.pts, lag = this.sim.time - m.planned;
    const rel = a.dx * b.dx + a.dz * b.dz, rx = b.x - a.x, rz = b.z - a.z, lon = rx * a.dx + rz * a.dz;
    if (rel > 0.8) {
      const i = (m.n - 1) * 5, side = rz * a.dx - rx * a.dz, bendTo = a.dx * p[i + 3] - a.dz * p[i + 2];
      this.ahead(a, Math.min(reach, 40), P);
      const myBend = a.dx * P.dz - a.dz * P.dx;
      if (m.kind === 2 || lon < -a.hl - b.hl || Math.abs(side) < a.hw + b.hw || (bendTo - myBend) * side > -0.5 * Math.abs(side)) return Infinity;
    } else if (lon < -b.hl && m.kind !== 2 && rel < -0.5) return Infinity;
    const wide = b.hw + a.hw + (m.kind === 1 ? 0.3 : 0.1);
    let at = -1, enter = Infinity, leave = 0, endDot = 0, last = -1, mine = 0;
    for (let d = a.hl; d <= reach + a.hl; d += 2) {
      this.ahead(a, d, P);
      if (P.x < m.x0 || P.x > m.x1 || P.z < m.z0 || P.z > m.z1) { if (at >= 0) break; d += 2; continue; }
      let hit = false;
      for (let k = 0; k < m.n; k++) {
        const i = k * 5, ox = P.x - p[i], oz = P.z - p[i + 1], dx = p[i + 2], dz = p[i + 3];
        if (Math.abs(ox) > b.hl + 3 || Math.abs(oz) > b.hl + 3) continue;
        const u = ox * dx + oz * dz;
        if (u > b.hl || u < -b.hl || Math.abs(oz * dx - ox * dz) > wide) continue;
        const dot = dx * P.dx + dz * P.dz;
        if (Math.abs(dot) > 0.85 && Math.abs(oz * dx - ox * dz) > (dot < 0 ? 1.3 : 1.6)) continue;
        hit = true;
        enter = Math.min(enter, p[i + 4] - lag); leave = Math.max(leave, p[i + 4] - lag);
        if (at < 0) { at = d; mine = dot; }
        if (k > last) { last = k; endDot = dot; }
      }
      if (at >= 0 && (!hit || d - at > (mine > 0.8 ? 4 : 16))) break;
    }
    if (at < 0) return Infinity;
    const gap = at - a.hl, merging = Math.max(mine, endDot) > 0.8;
    if (merging && enter <= 0.05) return Infinity;
    const eta = (x: number) => (a.v < 6 ? Math.sqrt((a.v / 2) ** 2 + x) - a.v / 2 : x / a.v);
    const arrive = eta(gap), clear = eta(gap + a.hl * 2 + b.hw * 2 + 3), slack = holding ? 1.2 : 0;
    enter = Math.max(0, enter);
    if (merging ? !holding && enter + 1 < arrive : last < m.n - 1 && leave + 0.4 + slack < arrive) return Infinity;
    if (enter > clear + (a.v < 4 ? 1.6 : 1) + (b.siren ? 1.5 : 0) + (holding ? 2 : 0)) return Infinity;
    if (!holding && gap < 3 && enter > clear) return Infinity;
    return gap;
  }
}

export function easeTo(ac: number, v: number, gap: number) {
  return v < 1.5 ? ac : Math.max(ac, -clamp((v * v) / (2 * Math.max(1, gap - 0.5)) * 1.2 + 0.5, 2.5, 4.5));
}
