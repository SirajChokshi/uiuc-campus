import { queueOf } from '../behavior/lane.ts';
import { dayFactor, pickCar } from '../fleet.ts';
import { BIKE, CAR, type Edge, type Lane, type Move } from '../graph.ts';
import { clamp, sample, type Path } from '../path.ts';
import type { Agent, Sim } from '../sim.ts';
import type { Release, WorldArea } from '../../vehicles/api.ts';
import { Area, hold } from '../../vehicles/drive-hooks/area.ts';

const MOST = 3;
const OVER = 1.1;
const STEP = 4, UPSTREAM = 500;
const SHORT = 2;

interface Zone { area: Area; share: number; closed: boolean; edges: Edge[] }
interface Mark { s0: number; s1: number; share: number; part: number; from: number; to: number }

const P = sample();
const open = (m: Move, cls: number) => (m.to.cls & cls) !== 0 && (cls === BIKE ? !!m.to.bike : m.to.lanes.length > 0);
const main = (e: Edge, cls: number) => (cls === BIKE ? e.bike : e.lanes[0]) ?? null;

function cover(p: Path, areas: Area[]) {
  const n = Math.max(1, Math.ceil(p.len / STEP));
  let s0 = Infinity, s1 = -Infinity, k = 0;
  for (let i = 0; i <= n; i++) {
    const s = (i / n) * p.len;
    p.at(s, P);
    for (const a of areas) if (a.has(P.x, P.z)) { if (s < s0) s0 = s; s1 = s; k++; break; }
  }
  return { s0, s1, part: k / (n + 1) };
}

export class Zones {
  private sim: Sim;
  private list: Zone[] = [];
  private shut: Area[] = [];
  private marks = new Map<Lane, Mark>();
  private cut = new Map<number, Set<Edge>>();
  private dead = new Map<number, Set<Edge>>();
  private out = new Map<number, Map<Edge, number>>();
  private links = new Map<Lane, number>();
  private shares = new Map<Edge, number>();
  private thick: { l: Lane; w: number }[] = [];
  private thickW = 0; private base = 0;
  private at = 0;

  constructor(sim: Sim) { this.sim = sim; }

  get any() { return this.list.length > 0; }

  add(where: WorldArea, opts: { share?: number; closed?: boolean } = {}): Release {
    const area = new Area(where ?? { at: [NaN, NaN], r: 0 });
    const share = opts.share === undefined ? 1 : Number.isFinite(opts.share) ? clamp(opts.share, 0, MOST) : 1;
    const closed = !!opts.closed;
    if (!(area.x1 >= area.x0) || !(area.z1 >= area.z0) || (!closed && share === 1)) return () => {};
    const cx = (area.x0 + area.x1) / 2, cz = (area.z0 + area.z1) / 2, r = Math.max(area.x1 - area.x0, area.z1 - area.z0) / 2;
    const edges = [...this.sim.g.edgesNear(cx, cz, Math.min(r, 6000))].filter((e) => this.lanes(e).some((l) => cover(l.path, [area]).part > 0));
    const done = hold(this.list, { area, share, closed, edges }, () => this.build());
    this.build();
    return done;
  }

  private lanes(e: Edge) { return e.bike ? [...e.lanes, e.bike] : e.lanes; }

  private shareAt(x: number, z: number) {
    let k = 1;
    for (const q of this.list) if (!q.closed && q.area.has(x, z)) k *= q.share;
    return Math.min(MOST, k);
  }

  private inside(x: number, z: number) {
    for (let i = 0; i < this.shut.length; i++) if (this.shut[i].has(x, z)) return true;
    return false;
  }

  private build() {
    this.shut = this.list.filter((q) => q.closed).map((q) => q.area);
    this.marks.clear(); this.cut.clear(); this.dead.clear(); this.out.clear(); this.links.clear(); this.shares.clear();
    this.thick = []; this.thickW = this.base = 0;
    const soft = this.list.filter((q) => !q.closed).map((q) => q.area);
    for (const e of new Set(this.list.flatMap((q) => q.edges))) {
      let sum = 0, n = 0;
      for (const l of this.lanes(e)) {
        const c = this.shut.length ? cover(l.path, this.shut) : { s0: Infinity, s1: -Infinity, part: 0 };
        const t = soft.length ? cover(l.path, soft) : c;
        let share = 1;
        if (soft.length && t.part > 0) {
          const steps = 8; let acc = 0;
          for (let i = 0; i < steps; i++) { l.path.at(t.s0 + ((i + 0.5) / steps) * (t.s1 - t.s0), P); acc += this.shareAt(P.x, P.z); }
          share = acc / steps;
        }
        if (c.part > 0 || share !== 1) this.marks.set(l, { s0: c.s0, s1: c.s1, share, part: soft.length ? t.part : 0, from: t.s0, to: t.s1 });
        if (!l.isBike || !e.lanes.length) { sum += 1 + (share - 1) * (soft.length ? t.part : 0); n++; }
        if (share > 1 && c.part === 0 && !l.isBike && (e.roam & CAR) && !e.internal && !e.portal && l.len > 12) {
          const w = (e.density * (t.s1 - t.s0)) / 1000;
          this.base += w; this.thickW += w * (share - 1);
          this.thick.push({ l, w: this.thickW });
        }
      }
      if (n && sum / n !== 1) this.shares.set(e, sum / n);
    }
    if (this.shut.length) for (const cls of [CAR, BIKE]) this.route(cls);
    this.sim.resurvey();
    for (const a of this.sim.agents) if (!a.dead && a.ambient && this.shut.length) this.replan(a);
  }

  private ahead(l: Lane, s: number) {
    const m = this.marks.get(l);
    return !!m && m.s0 < Infinity && m.s1 >= s;
  }

  private route(cls: number) {
    const cut = new Set<Edge>(), dead = new Set<Edge>(), out = new Map<Edge, number>();
    this.cut.set(cls, cut); this.dead.set(cls, dead); this.out.set(cls, out);
    for (const [l, m] of this.marks) if (m.s0 < Infinity && (cls === BIKE ? l.isBike : !l.isBike)) cut.add(l.edge);
    const gone = (e: Edge) => cut.has(e) || dead.has(e);
    const exits = (e: Edge) => { const all = e.moves.filter((m) => open(m, cls)), roam = all.filter((m) => m.to.roam & cls); return roam.length ? roam : all; };
    const reach = new Map<Edge, number>(), todo: Edge[] = [];
    for (const e of cut) { reach.set(e, 0); todo.push(e); }
    for (let i = 0; i < todo.length; i++) {
      const e = todo[i], d = reach.get(e)!;
      if (d > UPSTREAM) continue;
      for (const u of e.revMoves) {
        if (gone(u) || !main(u, cls) || u.portal > 0) continue;
        const ex = exits(u), fwd = ex.filter((m) => m.turn !== 'uturn');
        if (!fwd.length || !fwd.every((m) => gone(m.to))) continue;
        dead.add(u); reach.set(u, d + u.center.len); todo.push(u);
      }
    }
    const ends = (e: Edge) => { const l = main(e, cls)!, m = this.marks.get(l); return !!m && m.s1 >= l.len - 0.5; };
    const starts = (e: Edge) => { const l = main(e, cls)!, m = this.marks.get(l); return !!m && m.s0 <= 0.5; };
    const work: Edge[] = [];
    for (const e of cut) {
      const l = main(e, cls);
      if (!l) continue;
      if (!ends(e)) { out.set(e, 0); work.push(e); }
      else if (exits(e).some((m) => !cut.has(m.to))) { out.set(e, 0); work.push(e); }
    }
    for (let i = 0; i < work.length; i++) {
      const e = work[i], l = main(e, cls)!, m = this.marks.get(l);
      const through = out.get(e)! + (m && ends(e) ? l.len - Math.max(0, m.s0) : m ? m.s1 : 0);
      for (const u of e.revMoves) {
        if (!cut.has(u) || !main(u, cls) || !starts(e)) continue;
        if (through < (out.get(u) ?? Infinity) - 0.5) { out.set(u, through); work.push(u); }
      }
    }
  }

  private entry(k: Lane) {
    let s = this.links.get(k);
    if (s === undefined) {
      const a = k.src!.edge.to, near = this.shut.some((q) => q.near(a.x, a.z, a.x, a.z, 60));
      this.links.set(k, (s = near ? cover(k.path, this.shut).s0 : Infinity));
    }
    return s;
  }

  private barred(k: Lane, cls: number) {
    const d = k.dst!;
    return this.entry(k) < Infinity || this.ahead(d, 0) || this.dead.get(cls)!.has(d.edge);
  }

  private isIn(l: Lane, s: number) {
    if (l.src) { l.path.at(s, P); return this.inside(P.x, P.z); }
    const m = this.marks.get(l);
    if (!m || s < m.s0 - 0.5 || s > m.s1 + 0.5) return false;
    l.path.at(s, P);
    return this.inside(P.x, P.z);
  }

  moves(a: Agent, lane: Lane, opts: Move[]) {
    if (!this.shut.length || !a.ambient) return opts;
    const cls = a.cls === BIKE ? BIKE : CAR, g = this.sim.g, cut = this.cut.get(cls)!, dead = this.dead.get(cls)!, e = lane.edge;
    if (cut.has(e) && this.isIn(lane, lane.len)) {
      const out = this.out.get(cls)!;
      let best: Move | null = null, low = Infinity;
      for (const m of opts) {
        const l = main(m.to, cls)!, k = this.marks.get(l);
        const cost = (cut.has(m.to) ? (out.get(m.to) ?? Infinity) + (k ? (k.s1 >= l.len - 0.5 ? l.len : k.s1) : 0) : 0) + (m.turn === 'uturn' ? 60 : 0);
        if (cost < low) { low = cost; best = m; }
      }
      return best ? [best] : opts;
    }
    let touched = cut.has(e) || dead.has(e);
    for (let i = 0; !touched && i < opts.length; i++) touched = cut.has(opts[i].to) || dead.has(opts[i].to);
    if (!touched) {
      const n = e.to;
      for (const q of this.shut) if (q.near(n.x, n.z, n.x, n.z, 40)) { touched = true; break; }
      if (!touched) return opts;
    }
    const free = opts.filter((m) => !this.barred(g.link(lane, m), cls));
    const fwd = free.filter((m) => m.turn !== 'uturn');
    if (fwd.length) return fwd;
    return free.length && !opts.some((m) => m.turn !== 'uturn') ? free : fwd;
  }

  weigh(a: Agent, to: Edge) { return a.ambient && this.shares.size ? this.shares.get(to) ?? 1 : 1; }

  private replan(a: Agent) {
    if (a.mood?.curb) return;
    if (this.isIn(a.lane, a.s)) { if (!a.held.length && !a.lane.src) a.plan = []; return; }
    const cls = a.cls === BIKE ? BIKE : CAR;
    for (let k = 0; k < a.plan.length; k++) {
      const l = a.plan[k];
      if (!l.src || a.held.includes(l) || !this.barred(l, cls)) continue;
      a.plan.length = k;
      return;
    }
  }

  room(a: Agent) {
    if (!this.shut.length || !a.ambient || a.mood?.curb) return Infinity;
    let l: Lane | undefined = a.lane, d = -a.s, s = a.s;
    if (this.isIn(l, s)) return Infinity;
    for (let k = -1; l && d < 120; l = a.plan[++k], s = 0) {
      const at = l.src ? this.entry(l) : this.ahead(l, s) ? this.marks.get(l)!.s0 : Infinity;
      if (at < Infinity) return Math.max(0, d + Math.max(at, s) - a.hl - SHORT);
      d += l.len;
    }
    return Infinity;
  }

  stop(a: Agent, end: number, over: boolean) {
    if (!this.shut.length || !a.ambient) return Infinity;
    const d = this.room(a);
    return over && end < 60 && end < d && this.stranded(a) ? end + 1 : d;
  }

  held(a: Agent) {
    if (!this.shut.length || !a.ambient) return false;
    let o = a;
    for (let i = 0; i < 30 && o.leader && o.leader !== o && o.wait === 'queue'; i++) o = o.leader;
    return this.room(o) < 10 || (!o.plan.length && !o.lane.src && o.lane.len - o.s < 14 && this.stranded(o));
  }

  private stranded(a: Agent) {
    const cls = a.cls === BIKE ? BIKE : CAR, l = a.plan[a.plan.length - 1] ?? a.lane, e = l.edge;
    if (l.src) return false;
    if (this.dead.get(cls)!.has(e) || this.cut.get(cls)!.has(e)) return true;
    for (const m of e.moves) if (open(m, cls) && this.barred(this.sim.g.link(l, m), cls)) return true;
    return false;
  }

  admits(l: Lane, s: number) {
    const cls = l.isBike ? BIKE : CAR, m = this.marks.get(l);
    if (this.shut.length && (this.ahead(l, s - 10) || this.dead.get(cls)!.has(l.edge))) return false;
    return !m || m.share >= 1 || s < m.from || s > m.to || this.sim.rng() < m.share;
  }

  weight(e: Edge) {
    const m = this.marks.get(e.lanes[0] ?? e.bike!);
    if (!m) return this.dead.get(CAR)?.has(e) ? 0 : 1;
    const k = 1 + (m.share - 1) * m.part;
    return m.s0 < Infinity ? k * clamp(m.s0 / e.center.len, 0, 1) * 0.5 : k;
  }

  budget(want: number, most: number) { return Math.min(Math.round(most * (this.thickW > 0 ? OVER : 1)), want); }

  tend() {
    const sim = this.sim;
    if (sim.time < this.at) return;
    this.at = sim.time + 0.5;
    if (this.shut.length) for (const a of sim.agents) if (!a.dead && a.ambient && a.v < 0.5 && a.still > 1.5 && !a.mood?.curb && this.held(a)) this.turnBack(a);
    if (this.shares.size) this.balance();
  }

  private turnBack(a: Agent) {
    const sim = this.sim, l = a.lane, back = l.edge.rev;
    if (l.src || a.held.length || sim.host.visible(a.x, a.z, a.cls === BIKE)) return;
    const to = back && (a.cls === BIKE ? back.bike : back.lanes[0]);
    const s = to ? to.path.project(a.x, a.z).s : 0;
    if (to && (back!.roam & a.cls) && !this.ahead(to, s) && sim.roomOn(to, s, 10)) {
      const ops = sim.life.ops;
      ops.enlist(a, false);
      a.lane = to; a.s = s; a.prev = a.prev2 = null; a.plan = []; a.passing = null; a.intend = null; a.rounding = null;
      a.shift = a.shiftGoal = a.shiftV = a.ox = a.oz = a.oyaw = 0; a.still = a.stuck = 0; a.wait = 'none'; a.blocker = null; a.scanGap = Infinity; a.leader = null;
      ops.glide(a, 0, 1);
      ops.enlist(a, true);
      sim.pose(a, 0);
      ops.extend(a);
      const v = (a.body as { v?: { place(x: number, y: number, z: number, yaw: number, v: number): void } } | null)?.v;
      v?.place(a.x, a.y, a.z, a.yaw, 0);
    } else if (a.still > 6) sim.way.despawn(a);
  }

  private balance() {
    const sim = this.sim, f = sim.focus, R = sim.limits.radius;
    for (const a of sim.agents) {
      if (a.dead || !a.ambient || a.mood?.curb || a.lane.src) continue;
      const m = this.marks.get(a.lane);
      if (!m || m.share >= 1 || a.s < m.from || a.s > m.to) continue;
      const lot = ((Math.imul(a.id, 2654435761) >>> 0) % 1000) / 1000;
      if (lot >= m.share && Math.hypot(a.x - f.x, a.z - f.z) > 40 && !sim.host.visible(a.x, a.z, a.cls === BIKE)) { sim.way.despawn(a); break; }
    }
    if (!this.thickW) return;
    let have = 0, all = 0;
    for (const a of sim.agents) {
      if (a.dead || !a.ambient || a.cls !== CAR) continue;
      all++;
      const m = this.marks.get(a.lane);
      if (m && m.share > 1) have++;
    }
    const k = dayFactor(sim.host.hour()) * Math.max(0, sim.density);
    if (have >= (this.base + this.thickW) * k) return;
    if (all >= sim.limits.cars * OVER) {
      let far: Agent | null = null, most = 120;
      for (const a of sim.agents) {
        if (a.dead || !a.ambient || a.cls !== CAR || a.mood?.curb || this.marks.has(a.lane)) continue;
        const d = Math.hypot(a.x - f.x, a.z - f.z);
        if (d > most && !sim.host.visible(a.x, a.z)) { most = d; far = a; }
      }
      if (!far) return;
      sim.way.despawn(far);
    }
    for (let i = 0, made = 0; i < 12 && made < 2 && all + made < sim.limits.cars * OVER + 1; i++) {
      const r = sim.rng() * this.thickW, l = (this.thick.find((t) => t.w >= r) ?? this.thick[this.thick.length - 1]).l, m = this.marks.get(l)!;
      const s = clamp(m.from + sim.rng() * (m.to - m.from), 5, l.len - 5);
      l.path.at(s, P);
      const d = Math.hypot(P.x - f.x, P.z - f.z);
      if (d > R || d < 50 || !sim.roomOn(l, s, 14) || sim.host.visible(P.x, P.z) || queueOf(l).some((o) => Math.abs(o.s - s) < 14)) continue;
      if (sim.bodies.some((b) => Math.abs(b.x - P.x) < 10 && Math.abs(b.z - P.z) < 10)) continue;
      const a = sim.add(pickCar(l.edge, sim.host.hour(), sim.rng), l, s);
      if (!a) continue;
      sim.stats.spawned++; made++;
      a.v = Math.min(l.edge.speed * a.pace * 0.7, 2 + (l.len - s) * 0.3);
    }
  }
}
