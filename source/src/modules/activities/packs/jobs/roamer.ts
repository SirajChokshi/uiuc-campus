import type { XZ } from '../../../../core/data.ts';
import { yawFromDir, wrapAngle } from '../../../../core/geo.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { TrafficService } from '../../../traffic/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, Path, type RoadGraph } from '../../graph.ts';
import type { Sites } from '../../sites.ts';
import { Cushion } from './cushion.ts';
import { at, off, type Rng } from './roads.ts';
import { clamp } from './rules.ts';

type Drivers = TrafficService & { flee?(v: Vehicle, from: () => XZ, opts?: { speed?: number; evasion?: number }): void };

function under(g: RoadGraph, p: XZ, fx: number, fz: number) {
  let best = null as { to: number; on: XZ; left: number } | null, low = Infinity;
  const comp = g.nodes[g.nearest(p)].comp;
  for (const n of g.nodes) {
    if (n.comp !== comp) continue;
    for (const e of n.edges) {
      const l = e.len || 1e-6;
      if (Math.abs(n.at[0] - p[0]) > l + 80 || Math.abs(n.at[1] - p[1]) > l + 80) continue;
      const q = g.nodes[e.to].at, dx = (q[0] - n.at[0]) / l, dz = (q[1] - n.at[1]) / l, t = clamp(((p[0] - n.at[0]) * dx + (p[1] - n.at[1]) * dz) / l);
      const on: XZ = [n.at[0] + (q[0] - n.at[0]) * t, n.at[1] + (q[1] - n.at[1]) * t];
      const score = dist(on, p) + (1 - (dx * fx + dz * fz)) * 6;
      if (score < low) { low = score; best = { to: e.to, on, left: l * (1 - t) }; }
    }
  }
  return best;
}

export function ahead(sites: Sites, p: XZ, yaw: number, near: number, far: number, rng: Rng, away?: XZ, home?: XZ, seen?: (q: XZ) => boolean): { at: XZ; yaw: number; path: Path } | null {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const search = (graph: RoadGraph) => {
    const edge = graph.empty ? null : under(graph, p, fx, fz);
    if (!edge) return null;
    const tree = graph.tree(edge.to, far + 600);
    return { graph, tree, ...edge, widest: [...tree.len.values()].reduce((m, e) => Math.max(m, e), 0) + edge.left };
  };
  let net = search(sites.graph('legal'));
  if (!net || net.widest < far) { const alt = search(sites.graph('car')); if (alt && (!net || alt.widest > net.widest)) net = alt; }
  if (!net) return null;
  const { graph, tree, to, on, left, widest } = net;
  const lo = Math.min(near, widest * 0.6), hi = Math.min(widest, Math.max(far, lo + 50)), width = graph.nodes[to].width;
  const beyond = [...tree.len].filter(([, l]) => l + left >= hi).map(([n]) => ({ n, k: rng() })).sort((x, y) => x.k - y.k).slice(0, 16).map((e) => e.n);
  if (beyond.length < 4) beyond.push(...[...tree.len].filter(([, l]) => l + left >= lo).sort((x, y) => y[1] - x[1]).slice(0, 6).map(([n]) => n));
  let best: { at: XZ; yaw: number; path: Path } | null = null, top = -Infinity;
  for (const n of beyond) {
    const path = new Path([{ at: on, width }, ...graph.toPath(tree.pathTo(n)).points]);
    const s = Math.min(path.length - 1, lo + (hi - lo) * rng()), run = Math.min(35, s);
    if (s < 25) continue;
    const b = path.sample(run).at, q = path.sample(s), end = q.at, gap = dist(end, p);
    let score = (((b[0] - on[0]) * fx + (b[1] - on[1]) * fz) / run) * 4 - Math.max(0, -((end[0] - p[0]) * fx + (end[1] - p[1]) * fz)) / 60 + (gap / s) * 2 + rng() * 0.8 - Math.max(0, lo - s) / 20;
    if (!away && gap < lo * 0.6) score -= 4;
    if (home && dist(p, home) > 450) score += (dist(p, home) - dist(end, home)) / 80;
    else if (away) score += (dist(end, away) - dist(p, away) - gap) / 60;
    if (sites.fence && !sites.within(end)) continue;
    if (!sites.inBounds(end, 60)) score -= 2;
    if (seen?.(end)) score -= 1.5;
    if (score > top) { top = score; best = { at: off(end, -q.dz, q.dx, Math.min(3, q.width / 4)), yaw: yawFromDir(q.dx, q.dz), path: new Path([...path.points.filter((_, i) => path.s[i] < s), { at: end, width: q.width }]) }; }
  }
  return best;
}

export class Roamer {
  private ctx: Ctx; private sites: Sites; v: Vehicle; private rng: Rng; private chaser: () => XZ; home: XZ;
  speed: number; legLen: number;
  private order?: { speed: number; evasion: number };
  private evasion: number;
  private goal?: XZ; private trip = 0; private active = false; private asked = 0; private since = 0; private tuned = 0; private fails = 0;
  private rail?: Path; private railS = 0; private railV = 0;
    stun = 0;
  stopped = false;
  private soft = new Cushion();

  constructor(ctx: Ctx, sites: Sites, v: Vehicle, rng: Rng, chaser: () => XZ, speed: number, evasion = 0.3) {
    this.ctx = ctx; this.sites = sites; this.v = v; this.rng = rng; this.chaser = chaser; this.speed = speed; this.evasion = evasion; this.legLen = 500 - evasion * 300; this.home = at(v.position);
  }

  hit(sec: number) {
    if (this.order) { this.v.health = Math.max(this.v.health, 60); this.stun = sec; return; }
    this.trip++; this.active = false; this.stun = sec; this.rail = undefined;
    this.v.setKinematic(false);
    this.v.control(0, 0, 0.25);
  }

  cushion(chaser: Vehicle, dt: number) {
    if (this.rail) return 0;
    return this.soft.step(chaser, this.v, dt, () => {
      if (!this.order) { if (this.stun <= 0) this.hit(0.9); return; }
      this.v.setKinematic(false); this.v.control(0, 0, 0.2);
    });
  }

  tick(dt: number) {
    if (this.stopped) {
      if (this.braking > 0) { this.braking -= dt; this.v.indicator = 'hazard'; if (this.braking <= 0 || Math.abs(this.v.speed) < 0.6) this.park(0); }
      return;
    }
    const p = at(this.v.position);
    if (this.stun > 0) {
      this.stun -= dt;
      if (this.order) { this.order.speed = 6; return; }
      if (this.stun <= 0) this.v.health = Math.max(this.v.health, 60);
      return;
    }
    const traffic = this.ctx.services.traffic as Drivers | undefined;
    if (traffic?.flee) {
      if (this.order && traffic.driver && !traffic.driver(this.v)) this.order = undefined;
      if (this.order) this.order.speed = this.speed;
      else traffic.flee(this.v, this.chaser, (this.order = { speed: this.speed, evasion: this.evasion }));
      if (this.v.health < 40) this.v.health = 60;
      return;
    }
    this.since += dt; this.tuned += dt;
    if (this.rail) { this.glide(dt); return; }
    if (!this.active || (this.goal && dist(p, this.goal) < 90 && this.since > 2)) {
      const from = this.chaser();
      const next = ahead(this.sites, p, this.v.yaw, this.legLen * 0.7, this.legLen, this.rng, from, this.home);
      if (!traffic || this.fails > 3) {
        if (next) this.onRails(next.path);
        return;
      }
      if (!next || (this.active && dist(next.at, this.goal!) < 60)) { if (this.active) this.since = 0; else this.fails++; return; }
      this.drive(next.at);
    } else if (this.goal && this.tuned > 0.5 && Math.abs(this.speed - this.asked) > 0.6) this.drive(this.goal);
  }

  private drive(goal: XZ) {
    const id = ++this.trip, fresh = goal !== this.goal;
    this.goal = goal; this.active = true; this.asked = this.speed; this.tuned = 0; if (fresh) this.since = 0;
    if (this.v.health < 60) this.v.health = 60;
    void this.ctx.services.traffic.driveTo(this.v, goal[0], goal[1], { speed: this.speed, urgent: true }).then((ok) => {
      if (id !== this.trip || this.stopped) return;
      this.active = false; this.goal = undefined;
      this.fails = ok ? 0 : this.fails + 1;
    });
  }

  private onRails(path: Path) {
    this.ctx.services.traffic?.release(this.v);
    this.rail = path; this.railS = path.project(at(this.v.position), 0, 200).s; this.railV = Math.max(0, this.v.speed);
    this.v.driver = 'ai'; this.v.setKinematic(true);
  }
  private glide(dt: number) {
    const r = this.rail!, a = r.sample(this.railS), b = r.sample(this.railS + 25);
    const bend = clamp(1 - (a.dx * b.dx + a.dz * b.dz)), want = this.speed * (1 - bend * 0.6);
    this.railV += clamp(want - this.railV, -8 * dt, 4.5 * dt);
    this.railS += this.railV * dt;
    const q = r.sample(this.railS), t = off(q.at, -q.dz, q.dx, Math.min(3, q.width / 4)), p = this.v.position, k = Math.min(1, dt * 5 + 0.02);
    const x = p.x + (t[0] - p.x) * k, z = p.z + (t[1] - p.z) * k;
    const y = this.ctx.services.world?.groundY(x, z) ?? p.y;
    this.v.place(x, Number.isFinite(y) ? y : p.y, z, this.v.yaw + wrapAngle(yawFromDir(q.dx, q.dz) - this.v.yaw) * k, this.railV);
    if (this.railS >= r.length - 5) { this.rail = undefined; this.fails = Math.min(this.fails, 2); }
  }

  halt() {
    this.stopped = true; this.trip++;
    const traffic = this.ctx.services.traffic as Drivers | undefined;
    this.rail = undefined;
    if (this.order && traffic?.driver?.(this.v)) {
      this.order.speed = 0; this.braking = 4;
      this.v.indicator = 'hazard';
      return;
    }
    this.order = undefined;
    this.park(clamp(this.v.speed, 0, 14));
  }
  private braking = 0;
  get settled() { return this.stopped && this.braking <= 0; }
  private park(sp: number) {
    this.braking = 0; this.order = undefined;
    this.ctx.services.traffic?.release(this.v);
    this.v.setKinematic(false);
    this.v.place(this.v.position.x, this.v.position.y + 0.05, this.v.position.z, this.v.yaw, sp);
    this.v.driver = 'ai';
    this.v.control(0, 0, 1);
    this.v.indicator = 'hazard';
  }
}
