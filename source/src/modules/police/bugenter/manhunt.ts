
import type { Road, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Body, DriveGoal, Driver } from '../driver.ts';
import { dist, isStreet, Path, smooth, type Edge, type Obstacles, type RoadGraph } from '../nav.ts';
import { RESPONSE, type Wanted } from '../wanted.ts';
import { headingOf, Net, type Heading, type Plan, type Role } from './comb.ts';

export interface Searcher { d: Driver; mode: string; goal: XZ; road: Road | null; check: number; fix: number }

export interface ManhuntHost {
  wanted: Wanted; cars: Searcher[]; roads: RoadGraph; obs: Obstacles;
  known: XZ; knownVel: XZ;
  readonly indoors: boolean;
  routeTo(c: Searcher, x: number, z: number, offroad: boolean): boolean;
  roadGoal(c: Searcher, speed: number, stopShort: number): DriveGoal;
  bodies(c: Searcher, chase?: boolean): Body[];
}

interface Job { role: Role; plans: Plan[]; path: Path | null; joining: boolean; wait: number; look: number; pace: number }

export const FROM = 3;
const REACH = 300;

const all = new WeakMap<object, Manhunt>();

export class Manhunt {
  net: Net | null = null;
  shared: { bias(c: Searcher, e: Edge): number; dealt(c: Searcher, p: Plan): void; has(c: Searcher): boolean } | null = null;
  private ctx: Ctx;
  private h: ManhuntHost;
  private jobs = new Map<Searcher, Job>();
  private budget = 0;
  private frame = -1;
  private centre: XZ = [0, 0];
  private none = false;

  static of(ctx: Ctx, force: object) {
    let m = all.get(force);
    if (!m) all.set(force, (m = new Manhunt(ctx, force as ManhuntHost)));
    return m;
  }

  constructor(ctx: Ctx, h: ManhuntHost) {
    this.ctx = ctx; this.h = h;
    ctx.events.on('police:search', () => this.reset());
  }

  reset() { this.net = null; this.jobs.clear(); this.none = false; }

  role(c: Searcher) { return this.jobs.get(c)?.role ?? null; }

  drive(c: Searcher, dt: number) {
    const h = this.h, w = h.wanted, p = this.ctx.services.player;
    if (!this.shared && (w.level < FROM || w.gaveUp || h.indoors || p.mode !== 'drive' || !p.vehicle || p.vehicle.size.x < 1.2)) return false;
    if ((this.net || this.none) && dist(h.known[0], h.known[1], this.centre[0], this.centre[1]) > 25) this.reset();
    if (this.none) return false;
    if (this.frame !== this.ctx.time) { this.frame = this.ctx.time; this.budget = 1; }
    if (!this.net && !this.begin()) { this.none = true; return false; }
    const net = this.net!, d = c.d;
    let job = this.jobs.get(c);
    if (!job) this.jobs.set(c, (job = this.job('flank', this.jobs.size)));
    job.wait -= dt;
    const last = job.plans[job.plans.length - 1];
    if (!d.path || d.path !== job.path) {
      if (job.wait > 0 || this.budget <= 0) return false;
      this.budget--; job.wait = 1.5;
      this.drop(job);
      if (!this.start(c, job, net, false)) return false;
    } else if (d.arrived) {
      if (last?.dead && (job.look += dt) < 2.5) { d.halt(dt); return true; }
      if (job.wait <= 0 && this.budget > 0) { this.budget--; job.wait = 1.5; this.drop(job); if (!this.start(c, job, net, true)) return false; }
    } else if (job.wait <= 0 && this.budget > 0) {
      if (d.stuck > 3) {
        this.budget--; job.wait = 4;
        const q = d.path.at(d.s + 15), jam = h.roads.snap(q.x, q.z, 10);
        if (jam) net.jam(jam.edge);
        this.drop(job);
        if (!this.start(c, job, net, true)) return false;
      } else if (!last?.dead && d.remaining < 30 + Math.max(0, d.speed) * 1.5) {
        this.budget--; job.wait = 1;
        this.extend(c, job, net);
      }
    }
    const lane = !!c.road && !isStreet(c.road);
    const far = job.joining || dist(d.x, d.z, net.at[0], net.at[1]) > net.radius * 1.4;
    const g = h.roadGoal(c, lane ? 9 : (far ? 22 : job.pace) * (w.level < FROM ? 0.75 : 1), 2);
    if (lane) g.squeeze = 1;
    d.update(dt, g, h.bodies(c));
    return true;
  }

  private job(role: Role, i: number): Job {
    return { role, plans: [], path: null, joining: false, wait: 0, look: 0, pace: role === 'lead' ? 19 : 16 - (i % 3) * 1.5 };
  }

  private begin() {
    const h = this.h, r = RESPONSE[h.wanted.level], [x, z] = h.known, [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
    this.centre = [x, z];
    const net = (this.net = Net.around(h.roads, x, z, sp > 3 ? [vx / sp, vz / sp] : [0, 0], r.radius, 3 - 2 * r.daring, (a, b) => h.obs.inBounds(a, b, 15)));
    if (!net) return false;
    const ahead = (c: Searcher) => (sp > 3 ? ((c.d.x - x) * vx + (c.d.z - z) * vz) / sp : 0) - dist(c.d.x, c.d.z, x, z);
    const crew = h.cars.filter((c) => c.mode === 'search' && (!this.shared || this.shared.has(c))).sort((a, b) => ahead(b) - ahead(a));
    crew.forEach((c, i) => {
      const job = this.job(i === 0 ? 'lead' : i === 1 && crew.length >= 3 && net.hasLanes ? 'back' : 'flank', i);
      this.jobs.set(c, job);
      this.start(c, job, net, false);
    });
    return true;
  }

  private drop(job: Job) { for (const p of job.plans) this.net?.claim(p, false); job.plans = []; job.look = 0; }

  private choose(c: Searcher, at: Heading, job: Job, net: Net, turn: boolean, onward = false) {
    const S = this.shared;
    if (!S) return this.pick(at, job, net, turn, onward);
    net.bias = (e) => S.bias(c, e);
    const p = this.pick(at, job, net, turn, onward);
    net.bias = null;
    if (p) S.dealt(c, p);
    return p;
  }

  private pick(at: Heading, job: Job, net: Net, turn: boolean, onward: boolean) {
    let p = net.plan(at, job.role, REACH, turn);
    if (job.role === 'back' && (!p || p.lanes < 25)) { job.role = 'flank'; p = null; }
    p ??= net.plan(at, job.role === 'lead' ? 'flank' : job.role, REACH, turn);
    if (!p) { net.renew(); p = net.plan(at, 'flank', REACH, !onward); }
    return p;
  }

  private start(c: Searcher, job: Job, net: Net, turn: boolean) {
    const d = c.d, [fx, fz] = yawForward(d.yaw), at = headingOf(this.h.roads, d.x, d.z, fx, fz, net.comp);
    job.joining = false; job.look = 0;
    const p = at && at.off < 5 ? this.choose(c, at, job, net, turn || d.speed < 3) : null;
    if (p) {
      net.claim(p, true); job.plans = [p];
      this.follow(c, job, smooth(p.pts, 8));
      return true;
    }
    if (!this.h.routeTo(c, net.from.x, net.from.z, false) || !d.path) { job.path = null; return false; }
    job.path = d.path; job.joining = true; c.goal = [net.from.x, net.from.z];
    return true;
  }

  private extend(c: Searcher, job: Job, net: Net) {
    const d = c.d, old = d.path!, last = job.plans[job.plans.length - 1];
    let at: Heading | null = last?.end ?? null;
    if (!at) { const e = old.at(old.len); at = headingOf(this.h.roads, e.x, e.z, e.dx, e.dz, net.comp); }
    const p = at && this.choose(c, at, job, net, false, true);
    if (!p) { if (last) last.dead = true; return; }
    net.claim(p, true);
    if (job.plans.length > 1) net.claim(job.plans.shift()!, false);
    job.plans.push(p); job.joining = false;
    const a = old.at(d.s), keep: XZ[] = [[a.x, a.z]];
    for (let i = 0; i < old.pts.length; i++) if (old.cum[i] > d.s + 1 && old.cum[i] < old.len - 12) keep.push(old.pts[i]);
    const more = new Path(p.pts), join: XZ[] = [keep[keep.length - 1], old.end];
    for (let i = 1; i < more.pts.length; i++) if (more.cum[i] > 2) join.push(more.pts[i]);
    this.follow(c, job, [...keep.slice(0, -1), ...smooth(join, 8)]);
  }

  private follow(c: Searcher, job: Job, pts: XZ[]) {
    c.d.setPath(pts);
    job.path = c.d.path;
    c.goal = pts[pts.length - 1]; c.fix = c.d.path?.len ?? 0; c.check = 0;
  }
}
