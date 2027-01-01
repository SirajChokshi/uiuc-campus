import { kept, unjam } from '../../play-world/story/lanes.ts';
import type { XZ } from '../../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../../core/geo.ts';
import { keepCompany } from '../../../traffic/peaceful-chase/block.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist, type Path } from '../../graph.ts';
import { giveWay, type Loose } from '../../play-real/traffic/loose.ts';
import { kit } from '../../plan.ts';
import type { Sites } from '../../sites.ts';
import { attempt, drivers } from './hooks.ts';
import { clamp, toPath, turnsOf, type Turn } from './rules.ts';
import { inSight } from './sight.ts';

export const pos = (v: Vehicle): XZ => [v.position.x, v.position.z];

export class Driver {
  readonly car: Vehicle;
  path: Path;
  s: number;
  v = 0;
  want = 0;
  yieldTo: (() => XZ | null) | null = null;
  skill = 0.7;
  live: boolean;
  private ctx: Ctx;
  private prof: number[];
  private turns: Turn[];
  private y: number;
  private scanT = 0;
  private sweep = 0;
  private blockFor = 0;
  private others: Vehicle[] = [];
  private order: { speed: number; skill: number } | null = null;
  private left: number;
  private began = 0;
  private share = 0;
  private arrived = false;
  private stuck = 0;

  constructor(ctx: Ctx, car: Vehicle, path: Path, s = 0) {
    this.ctx = ctx; this.car = car; this.path = path; this.s = s; this.y = car.position.y;
    this.live = !!drivers(ctx)?.race && !!drivers(ctx)?.driver;
    this.left = path.length - s;
    this.prof = []; this.turns = [];
    this.measure();
    car.setKinematic(true); car.driver = 'ai';
    if (!this.live || dist(pos(car), path.sample(s).at) > 3) this.put(0);
    this.loose = giveWay(car, { from: 4 }, (speed) => { this.y = car.position.y; if (!this.live && !this.parked) { this.s = this.path.project(this.at, Math.max(0, this.s - 30), this.s + 60).s; this.v = speed; } });
  }
  private measure() {
    this.prof = kit.paceProfile(this.path, 28, 8);
    for (let i = 0; i < Math.min(14, this.prof.length); i++) this.prof[i] = Math.max(this.prof[i], 12);
    this.turns = turnsOf(this.path);
  }
  get at() { return pos(this.car); }
  get remaining() { return this.live ? this.left : this.path.length - this.s; }
  get done() { return this.remaining < (this.live ? 8 : 1.5) && this.v < 1.5; }
  get portion() { return this.live && this.order ? this.began + (1 - this.began) * this.share : this.s / Math.max(1, this.path.length); }

  gap(p: XZ) {
    const q = this.path.project(p, Math.max(0, this.s - 400), this.s + 120), d = dist(p, this.at), along = this.s - q.s;
    if (q.d > 40 || q.s <= 0.5) return d;
    return along >= 0 ? Math.max(d, along) : along;
  }

  private loose: Loose | null = null;
  update(dt: number) {
    if (dt <= 0 || this.parked || this.loose?.reeling()) return;
    if (this.live) { this.follow(dt); return; }
    const L = this.path.length, i = Math.min(this.prof.length - 1, Math.floor((this.s + 4) / 5));
    let want = Math.min(this.want, this.prof[i], Math.sqrt(Math.max(0, 9 * (L - this.s - 0.5))) + (L - this.s > 1.5 ? 0.8 : 0));
    const lim = this.blockers(dt);
    want = Math.min(want, lim);
    const acc = want > this.v ? 5.5 : lim < this.want ? 14 : 7;
    this.v += clamp(want - this.v, -acc * dt, acc * dt);
    this.s = Math.min(L, this.s + this.v * dt);
    if (this.s >= L - 0.6) this.v = 0;
    const t = this.turns.find((q) => q.s > this.s && q.s - this.s < 45);
    this.car.indicator = t && this.want > 0 ? (t.angle > 0 ? 'left' : 'right') : null;
    this.put(dt);
  }

  private follow(dt: number) {
    const t = drivers(this.ctx)!;
    this.v = Math.max(0, this.car.speed);
    if (!this.order && !this.arrived && this.want > 0.5) this.engage();
    if (!this.live || !this.order || this.arrived) return;
    const q = this.path.project(this.at, Math.max(0, this.s - 60), this.s + 160);
    if (q.d < 45) this.s = q.s;
    this.order.speed = Math.max(0.05, this.want);
    const st = attempt(() => t.driver!(this.car));
    if (!st) { this.takeOver(); return; }
    this.left = st.remaining; this.share = st.progress;
    this.stuck = this.want > 4 && this.v < 1 && this.left > 15 ? this.stuck + dt : 0;
    if (this.stuck > 3.5 && this.stuck - dt <= 3.5 && !inSight(this.ctx, this.at, 300)) this.sweepAt(this.at, 30);
    if (this.stuck > 8) this.takeOver();
  }
  private sweepAt(at: XZ, r: number) { if (kept.has(this.car)) unjam(this.ctx, at, r); else this.ctx.services.traffic?.clear?.(at[0], at[1], r); }
  private engage() {
    this.loose?.clear();
    const t = drivers(this.ctx)!, L = this.path.length, n = Math.max(1, Math.round((L - this.s) / 150)), pts: XZ[] = [];
    for (let i = 1; i <= n; i++) pts.push(this.path.sample(this.s + ((L - this.s) * i) / n).at);
    const o = (this.order = { speed: Math.max(0.05, this.want), skill: this.skill });
    this.began = this.s / Math.max(1, L); this.share = 0;
    const p = attempt(() => t.race!(this.car, pts, o));
    if (!p || !attempt(() => t.driver!(this.car))) { this.takeOver(); return; }
    p.then((ok) => {
      if (this.order !== o) return;
      if (ok) { this.arrived = true; this.left = 0; } else this.takeOver();
    }, () => { if (this.order === o) this.takeOver(); });
  }
  glide(path?: Path) { if (!this.live) return; if (path) this.path = path; this.takeOver(); }
  private takeOver() {
    this.loose?.settle(); this.loose?.clear();
    this.order = null; this.live = false; this.stuck = 0;
    attempt(() => this.ctx.services.traffic?.release(this.car));
    this.car.setKinematic(true); this.car.driver = 'ai';
    const from = this.at, j = Math.min(this.path.length, this.path.project(from).s + 20), p = this.path;
    this.path = toPath([from, p.sample(j).at, ...p.points.filter((_q, i) => p.s[i] > j + 3).map((q) => q.at)]);
    this.s = 0; this.y = this.car.position.y; this.measure();
  }

  private blockers(dt: number) {
    const c = this.path.sample(this.s), S = this.ctx.services;
    let lim = Infinity;
    const check = (p: XZ, w: number) => {
      const x = p[0] - c.at[0], z = p[1] - c.at[1], f = x * c.dx + z * c.dz;
      if (f > 0 && f < 30 && Math.abs(z * c.dx - x * c.dz) < w) lim = Math.min(lim, Math.max(0, (f - 7) * 0.9));
    };
    const other = this.yieldTo?.();
    if (other) check(other, 2.4);
    const mine = lim;
    if ((this.scanT -= dt) <= 0) {
      this.scanT = 0.25;
      const ahead = this.path.sample(this.s + 18).at;
      if (this.want > 3 && (this.sweep -= 0.25) <= 0) { this.sweep = 2; const q = this.path.sample(this.s + 90).at; if (!kept.has(this.car) && !inSight(this.ctx, q, 320, 0.3)) S.traffic?.clear?.(q[0], q[1], 45); }
      this.others = (S.vehicles?.near(ahead[0], ahead[1], 18) ?? []).filter((o) => o !== this.car && o !== S.player.vehicle && o.owner !== 'activities' && o.driver !== 'none');
    }
    if (this.blockFor < 3) for (const o of this.others) check(pos(o), 2.2);
    else if ((this.blockFor += dt) > 6) this.blockFor = 0;
    if (this.blockFor < 3) {
      this.blockFor = lim < 3 && mine > 3 && this.want > 3 ? this.blockFor + dt : Math.max(0, this.blockFor - dt);

      if (this.blockFor >= 3 && !inSight(this.ctx, c.at, 300)) this.sweepAt(c.at, 35);
    }
    return lim;
  }
  private put(dt: number) {
    const c = this.path.sample(this.s), a = this.path.sample(this.s - 1.8).at, b = this.path.sample(this.s + 1.8).at;
    const yaw = dist(a, b) > 0.2 ? yawFromDir(b[0] - a[0], b[1] - a[1]) : yawFromDir(c.dx, c.dz);
    const g = this.ctx.services.world?.groundY(c.at[0], c.at[1], this.y) ?? this.ctx.geo.height(c.at[0], c.at[1]);
    if (Number.isFinite(g)) this.y = dt > 0 && Math.abs(g - this.y) < 1 ? this.y + (g - this.y) * Math.min(1, dt * 12) : g;
    (this.loose ?? this.car).place(c.at[0], this.y, c.at[1], yaw, this.v);
  }

  leave(to: XZ[]) {
    const from = this.at, pts = [from, ...to.slice(1).filter((q, i) => i > 2 || dist(q, from) > 10)];
    if (pts.length < 3) return false;
    this.loose?.settle(); this.loose?.clear();
    this.path = toPath(pts); this.s = 0; this.left = this.path.length; this.y = this.car.position.y; this.measure();
    this.parked = this.arrived = false; this.yieldTo = null; this.car.unoccupied = false; this.car.indicator = null; this.car.driver = 'ai';
    this.live = !!drivers(this.ctx)?.race && !!drivers(this.ctx)?.driver;
    this.want = 20; this.leaving = true;
    return true;
  }
  leaving = false;
  get out() { return this.leaving && (this.parked ? false : this.remaining < 12); }
  private parked = false;
  park() {
    if (this.parked) return;
    this.loose?.settle();
    this.parked = true; this.want = 0; this.v = 0;
    if (this.order) { this.order = null; attempt(() => this.ctx.services.traffic?.release(this.car)); this.car.setKinematic(true); }
    this.arrived = true; this.left = 0;
    if (!this.live) this.s = this.path.length;
    const p = this.car.position;
    this.car.place(p.x, p.y, p.z, this.car.yaw, 0);
    this.car.indicator = 'hazard';
  }
}

export class Follower {
  readonly car: Vehicle;
  gap: number;
  private ctx: Ctx;
  private sites: Sites;
  private ai = false;
  private asked = 0;
  private v = 0;
  private y: number;
  private trail: XZ[];
  private target: () => XZ;

  constructor(ctx: Ctx, sites: Sites, car: Vehicle, target: () => XZ, gap = 14) {
    this.ctx = ctx; this.sites = sites; this.car = car; this.target = target; this.gap = gap; this.y = car.position.y;
    this.trail = [];
    const t = drivers(ctx);
    if (t?.pursue) { car.driver = 'ai'; this.ai = attempt(() => { return keepCompany(t, car, target, { speed: 26, gap, mode: 'follow' }); }) ?? false; }
    if (!this.ai) { car.setKinematic(true); car.driver = 'ai'; }
    this.loose = giveWay(car, { from: 4 }, (speed) => { this.loose?.clear(); this.y = car.position.y; this.v = speed; });
  }

  private loose: Loose | null;
  update(dt: number) {
    if (this.loose?.reeling()) return;
    const g = this.target(), me = pos(this.car), d = dist(me, g);
    if (this.ai) {
      this.asked = d > 150 && Math.abs(this.car.speed) < 1 ? this.asked + dt : 0;
      if (this.asked > 10) { attempt(() => this.ctx.services.traffic.release(this.car)); this.ai = false; this.car.setKinematic(true); this.car.driver = 'ai'; this.trail = [...(this.road(me, g) ?? [g])]; }
      return;
    }
    if (d > 260) { this.rejoin(g); return; }
    const last = this.trail[this.trail.length - 1] ?? me;
    if (dist(last, g) > 5) this.trail.push([g[0], g[1]]);
    while (this.trail.length && dist(me, this.trail[0]) < 4) this.trail.shift();
    let left = -this.gap, prev = me;
    for (const q of this.trail) { left += dist(prev, q); prev = q; }
    left += dist(prev, g);
    const want = left > 1 ? clamp(left * 0.9, 0, 30) : 0;
    this.v += clamp(want - this.v, -12 * dt, 7 * dt);
    const aim = this.trail[0] ?? g, yaw = dist(me, aim) > 1 ? this.car.yaw + clamp(wrapAngle(kit.yawTo(me, aim) - this.car.yaw) * Math.min(1, dt * 5), -2.2 * dt, 2.2 * dt) : this.car.yaw;
    const x = me[0] - Math.sin(yaw) * this.v * dt, z = me[1] - Math.cos(yaw) * this.v * dt;
    const h = this.ctx.services.world?.groundY(x, z, this.y) ?? this.y;
    this.y = Number.isFinite(h) ? h : this.y;
    this.car.place(x, this.y, z, yaw, this.v);
  }
  private road(a: XZ, b: XZ) { const r = this.ctx.services.world?.route(a, b, 'drive'); return r?.length ? r : this.sites.graph('legal').route(a, b)?.points.map((q) => q.at); }
  private rejoin(g: XZ) {
    const hit = this.ctx.geo.nearestRoad(g[0], g[1], 60);
    if (!hit) return;
    const pv = this.ctx.services.player;
    const sign = (-Math.sin(pv.yaw) * hit.dx - Math.cos(pv.yaw) * hit.dz) >= 0 ? 1 : -1, dx = hit.dx * sign, dz = hit.dz * sign;
    const p: XZ = [hit.x - dx * 70, hit.z - dz * 70], q = this.ctx.geo.nearestRoad(p[0], p[1], 15);
    if (!q || inSight(this.ctx, [q.x, q.z], 300)) return;
    const y = this.ctx.services.world?.groundY(q.x, q.z) ?? this.ctx.geo.height(q.x, q.z), yaw = yawFromDir(dx, dz);
    this.y = y; this.v = 8;
    this.car.place(q.x - dz * 2, y, q.z + dx * 2, yaw, this.v);
    this.trail = [];
  }
  stop() {
    this.loose?.settle();
    if (this.ai) { attempt(() => this.ctx.services.traffic.release(this.car)); this.ai = false; }
    this.car.setKinematic(true);
    const p = this.car.position; this.car.place(p.x, p.y, p.z, this.car.yaw, 0);
  }
}
