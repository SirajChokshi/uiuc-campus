import { BIKE, type Edge, type Lane, type LaneGraph } from '../graph.ts';
import { sample } from '../path.ts';
import type { Agent, Body, Signal, Sim } from '../sim.ts';
import { overlap, type Obstacle } from './pilot.ts';
import type { Span, Track } from './track.ts';

const P = sample();
const B = { x: 0, z: 0, dx: 0, dz: 1, hl: 0, hw: 0 };

export interface Crossing {
  edge: Edge;
  line: number;
  exit: number;
  turn: string;
  links: Lane[];
  out: Lane;
}

const queue = (l: Lane) => (l.shared ?? l).agents;

export function crossingAhead(t: Track, s: number, reach: number, out: Crossing): boolean {
  for (let k = t.spanAt(s)?.k ?? 0; k < t.spans.length - 1; k++) {
    const sp = t.spans[k], l = sp.link;
    if (sp.s1 - s > reach) return false;
    if (sp.s1 < s - 2 || !l?.group || !sp.lane || sp.lane.edge.internal) continue;
    out.links.length = 0;
    out.links.push(l);
    let turn: string = sp.turn ?? 'straight', last: Span = sp;
    while (last.link?.dst?.group && t.spans[last.k + 1]?.link?.group) {
      last = t.spans[last.k + 1];
      out.links.push(last.lane!, last.link!);
      if (last.turn === 'left' || last.turn === 'right' || turn === 'straight') turn = last.turn ?? turn;
    }
    out.edge = sp.lane.edge; out.line = sp.s1; out.exit = t.spans[last.k + 1].s0; out.turn = turn; out.out = last.link!.dst!;
    return true;
  }
  return false;
}
export const crossing = (): Crossing => ({ edge: null as unknown as Edge, line: 0, exit: 0, turn: 'straight', links: [], out: null as unknown as Lane });

function priority(e: Edge, turn: string | undefined, sig: Signal) {
  const t = turn === 'straight' ? 4 : turn === 'right' ? 2 : turn === 'left' ? 0 : -2;
  if (sig === 'red') return -200 + t;
  if (sig !== 'none') return t;
  return (e.roundabout ? 50 : 0) - (e.control === 'stop' || e.control === 'yield' ? 100 : 0) + e.rank * 10 + t;
}

function rel(o: Agent, link: Lane) {
  if (o.lane === link) return o.s;
  let d = o.lane.len - o.s;
  for (const l of o.plan) { if (l === link) return -d; d += l.len; }
  return Infinity;
}

export class Manners {
  private sim: Sim;
  private g: LaneGraph;
  private near: Agent[] = [];
  private granted = new Map<object, { e: Edge; from: number; last: number }>();
  private flanked: { a: Agent; lane: Lane; shift: number; side: number }[] = [];
  private take = (a: Agent) => { this.near.push(a); };
  constructor(sim: Sim) { this.sim = sim; this.g = sim.g; }

  private crosses(o: Agent, k: number, c: Crossing) {
    for (let i = k; i < Math.min(o.plan.length, k + 5); i++) {
      const x = o.plan[i];
      if (i > k && !x.group) break;
      for (const m of c.links) if (x.group && x.group === m.group && (x === m || this.g.conflict(m, x))) return true;
    }
    return false;
  }

  busy(c: Crossing, dist: number, v: number, hl: number, waited: number, need: number, me: unknown): 'yield' | 'queue' | null {
    const first = c.links[0], g = first.group!, sim = this.sim;
    let d = 0, l: Lane | undefined = c.out;
    for (let i = 0; l && i < 3 && d < need; i++) {
      const q = queue(l), tail = q[q.length - 1];
      if (tail) { if (tail.v < 2.5 && d + tail.s - tail.hl < need && waited < 15) return 'queue'; break; }
      d += l.len + 2;
      l = l.edge.moves.length === 1 ? this.g.link(l, l.edge.moves[0]).dst ?? undefined : undefined;
    }
    for (const m of c.links) for (const o of m.group!.active) {
      if (o.dead || (o.still > 2.5 && o.blocker && o.blocker.ref === me) || (waited > 10 && o.still > 6)) continue;
      for (const ol of o.held) {
        if (ol.group !== m.group) continue;
        const os = rel(o, ol);
        if (os === Infinity) continue;
        const x = this.g.conflict(m, ol);
        if (!x) continue;
        const oc = ol.conflicts.get(m);
        if (!oc) continue;
        if (os - o.hl > oc.s1 + 0.5) continue;
        if (x.o0 < 0) { if (o.v < 2) return 'queue'; continue; }
        if (x.merge && os > oc.s0 + o.hl + 6 && o.v > 4) continue;
        if (!x.merge && o.v > 3 && o.acc > -2) {
          const clear = (oc.s1 - os + o.hl) / o.v, reach = Math.max(0, dist + x.s0), eta = v < 3 ? Math.sqrt((2 * reach) / 3) : reach / (v + 2);
          if (clear + 1 < eta) continue;
        }
        return 'yield';
      }
    }
    if (waited > 20) return null;
    const sig = sim.signalFor(c.edge), mine = priority(c.edge, c.turn, sig), left = c.turn !== 'straight' && c.turn !== 'right';
    const lowly = sig === 'red' || (sig === 'none' && (c.edge.control === 'yield' || c.edge.control === 'stop'));
    if (!lowly && c.turn === 'straight' && sig === 'green') return null;
    const horizon = Math.max(1.5, (lowly ? 3.6 : left ? 3 : 1.2) + hl * 0.2 - waited * 0.12);
    const yieldsTo = (o: Agent, k: number, gap: number) => {
      const ol = o.plan[k], ie = ol.src!.edge, rush = !!o.trip?.urgent;
      if (ie === c.edge) return false;
      const os = rush ? 'none' : sim.signalFor(ie);
      if (o.v < 1.5 && !rush) {
        if (!(left && os === 'green' && gap < 12 && ol.move!.turn === 'straight' && sim.time - ie.greenAt < 3 && waited < 3)) return false;
      } else {
        if (gap / Math.max(o.v, 3) > horizon) return false;
        if (!rush && ((os === 'red' && gap > 2) || (os === 'none' && ie.control === 'stop'))) return false;
      }
      return (rush || priority(ie, ol.move!.turn, os) >= mine) && this.crosses(o, k, c);
    };
    let short = false;
    for (const ie of g.entries) {
      if (ie === c.edge) continue;
      for (let q = 0; q <= ie.lanes.length; q++) {
        const il = q < ie.lanes.length ? ie.lanes[q] : ie.bike, o = il && !il.shared ? il.agents[0] : undefined;
        if (o && il && !o.held.length && !o.parked && o.plan[0]?.group === g && yieldsTo(o, 0, il.len - o.s - o.hl)) return 'yield';
      }
      if ((lowly || left) && ie.lanes[0]?.len < horizon * ie.speed) short = true;
    }
    if (short) {
      this.near.length = 0;
      sim.around(g.x, g.z, horizon * 15, this.take);
      for (const o of this.near) {
        if (o.held.length || o.v < 3 || o.cls === BIKE || o.lane.edge.to.group === g) continue;
        let gap = o.lane.len - o.s - o.hl;
        for (let k = 0; k < o.plan.length && gap < horizon * o.v; k++) {
          const ol = o.plan[k];
          if (ol.group === g && ol.src) { if (yieldsTo(o, k, gap)) return 'yield'; break; }
          gap += ol.len;
        }
      }
    }
    return null;
  }

  describe(a: Agent, y: number): Obstacle {
    const w = a.wait;
    const patience = a.parked ? 2 : a.atLight || w === 'red' ? 120 : w === 'stop' || w === 'yield' ? 40 : w === 'ped' ? 15 : w === 'queue' ? 35 : w === 'blocked' ? 12 : 14;
    return { x: a.x, y: Number.isNaN(a.y) ? y : a.y, z: a.z, vx: a.dx * a.v, vz: a.dz * a.v, dx: a.dx, dz: a.dz, hl: a.hl, hw: a.hw, kind: 'car', ref: (a.body as { v?: unknown } | null)?.v ?? a, patience, still: a.parked ? 99 : a.still };
  }

  private holdLane(a: Agent, side: number) {
    if (a.shift !== 0 && !a.glide && !a.ox && !a.oz) this.flanked.push({ a, lane: a.lane, shift: a.shift, side });
    if (a.shift !== a.shiftGoal && (a.shiftGoal - a.shift) * side > 0 && (a.passing || this.sim.time < a.pull || a.mood?.curb)) { a.shiftGoal = a.shift; a.shiftV = 0; }
    const m = a.mood;
    if (m && (m.nudgeGoal - m.nudge) * side > 0) { m.nudgeGoal = m.nudge; m.nudgeV = 0; m.nudgeUntil = this.sim.time + 0.5; }
  }

  settle() {
    for (const { a, lane, shift, side } of this.flanked) {
      const by = a.shift - shift;
      if (a.dead || a.parked || a.push > 0 || a.mood?.sweepLen || (a.lane !== lane && a.prev !== lane) || by * side <= 0 || Math.abs(by) > 0.5) continue;
      a.shift = shift; a.shiftV = 0;
      a.x += a.dz * by; a.z -= a.dx * by;
    }
    this.flanked.length = 0;
  }

  grant(c: Crossing) {
    const g = c.links[0].group!, now = this.sim.time;
    const since = this.granted.get(g);
    if (!since || now - since.last > 4) { if (this.granted.size > 50) this.granted.clear(); this.granted.set(g, { e: c.edge, from: now, last: now }); }
    const h = this.granted.get(g)!;
    if (h.e !== c.edge) return;
    h.last = now;
    if (now - h.from > 8) return;
    for (const ie of g.entries) {
      if (ie === c.edge) continue;
      for (const il of ie.lanes) {
        const o = il.agents[0], ol = o?.plan[0];
        if (!o || !(o.ambient || o.cruising) || !ol || ol.group !== g || o.held.length) continue;
        const d = il.len - o.s - o.hl;
        if (d > Math.max(5, (o.v * o.v) / 8 + 4) || d < (o.v * o.v) / 12) continue;
        if (this.crosses(o, 0, c)) o.halt = Math.max(o.halt, now + 0.3);
      }
    }
  }

  guard(b: Body, me: unknown) {
    const sim = this.sim, R = 14 + b.hl + 25;
    const v = b.vx * b.dx + b.vz * b.dz;
    sim.around(b.x, b.z, R, (a) => {
      if (a.parked || Math.abs(a.y - (b.y ?? a.y)) > 3.5) return;
      const reach = 3 + a.v * 0.6 + (a.v * a.v) / 12;
      const rx = b.x - a.x, rz = b.z - a.z, lim = reach + a.hl + b.hl;
      if (rx * rx + rz * rz > lim * lim) return;
      const lon = rx * a.dx + rz * a.dz, side = -rx * a.dz + rz * a.dx;
      if ((a.shift !== 0 || a.shiftGoal !== 0 || a.mood?.nudge !== a.mood?.nudgeGoal) && Math.abs(lon) < a.hl + b.hl + 0.6 && Math.abs(side) > 0.6 && Math.abs(side) < a.hw + b.hw + 0.8) this.holdLane(a, side);
      if (a.v < 0.05 && a.want <= 0 && a.still > 2) return;
      if (lon < a.hl * 0.5) return;
      const known = a.blocker?.ref === me && a.scanGap < reach + 2;
      if (known && a.scanGap > 1.2) return;
      let lane = a.lane, k = 0, base = a.s;
      for (let d = 0.5; d <= reach; d += 1) {
        while (base + d > lane.len && k < a.plan.length) { base -= lane.len; lane = a.plan[k++]; }
        lane.path.at(base + d, P);
        const t = (d / Math.max(a.v, 3)) * 0.5, follow = a.dx * b.dx + a.dz * b.dz > 0.7 && v > 1;
        B.x = b.x + (follow ? b.vx * t : 0); B.z = b.z + (follow ? b.vz * t : 0); B.dx = b.dx; B.dz = b.dz; B.hl = b.hl + 0.3; B.hw = b.hw;
        let sh = a.shiftGoal !== a.shift ? a.shift + (a.shiftGoal - a.shift) * Math.min(1, d / 6) : a.shift;
        if (a.glide) { const u = Math.min(1, a.glideAt + d / a.glideLen); sh += a.glideFrom * (1 - u * u * (3 - 2 * u)); }
        if (!overlap(P.x - P.dz * sh + a.ox, P.z + P.dx * sh + a.oz, P.dx, P.dz, a.hw - 0.05, a.hl, B)) continue;
        const gap = Math.max(0, d - 0.5), gv = Math.max(0, b.vx * P.dx + b.vz * P.dz);
        if (gap < a.scanGap || !known) { a.scanGap = Math.min(gap, a.scanGap); if (a.scanGap === gap) { a.scanV = gv; a.blocker = b; a.seen = null; } }
        if (a.room > gap) { a.room = gap; a.roomV = gv; }
        const cap = gv + Math.sqrt(2 * 9 * Math.max(0, gap - 0.6));
        if (a.v > cap) a.v = gap < 1.5 ? cap : Math.max(cap, a.v - 0.8);
        return;
      }
    });
  }
}
