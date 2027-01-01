
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import { FloorPath } from './floorpath.ts';
import { Probe } from './feel.ts';
import { Mesh, type Point } from './mesh.ts';
import { crewFor, finds, type Entry } from './rules.ts';
import type { Hunt } from '../nstairs/hunt.ts';

export interface Arrival { at: Point; i: number }
interface Guest { position: Point & { set(x: number, y: number, z: number): unknown }; i: number; way: Point | null; down: boolean; sees: boolean; direct: boolean; n: number }
interface Stall { at: Point; t: number; n: number; force: number; best: number; idle: number }

export interface Pursuit {
  squad: Guest[];
  trail: Point[];
  floor: FloorPath | null;
  inView(s: Point): boolean;
  borrowed(r: never): boolean;
}

export const LAST = 3;

const gap = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z);
const copy = (p: Point): Point => ({ x: p.x, y: p.y, z: p.z });

export class Halls {
  how: Entry;
  crew: number;
  mesh: Mesh | null = null;
  over: 'turned' | 'lost' | null = null;
  shown = 0;
  hunt: Hunt | null = null;
  private ctx: Ctx;
  private probe: Probe | null = null;
  private plan: FloorPath | null = null;
  private surveyed: FloorPath | null = null;
  private next: Mesh | null = null;
  private grown = 0;
  private rebuild = 0;
  private budget: number;
  private alone = 0;
  private moves = -1;
  private age = 0;
  private check = 0;
  private stalls = new WeakMap<Guest, Stall>();

  constructor(ctx: Ctx, level: number, how: Entry = 'follow') {
    this.ctx = ctx; this.how = how; this.crew = crewFor(level, how);
    this.budget = ctx.config.quality === 'low' ? 45 : 80;
  }

  search(level: number) { this.how = 'check'; this.crew = crewFor(level, 'check'); }

  private get P(): Point { return this.ctx.services.player.position; }
  private get landed() { return this.ctx.services.player.grounded !== false; }
  private feel() { return (this.probe ??= new Probe(this.ctx.physics, this.P)); }
  private held(I: Pursuit, r: Guest) { return r.down || I.borrowed(r as never) || !!this.hunt?.busy(r); }

  restart(I: Pursuit) {
    if (this.moves < 0 || this.age > 1) this.moves++;
    this.mesh = this.next = this.probe = this.plan = null;
    this.surveyed = I.floor; this.check = 0;
  }

  stays(I: Pursuit) {
    const last = I.trail[I.trail.length - 1], p = this.P;
    if (this.surveyed || this.ctx.services.interiors?.floor?.survey) return false;
    return gap(last, p) <= 4 && Math.abs(p.y - last.y) <= 1.5;
  }

  admits(I: Pursuit) {
    if (this.how !== 'check' || I.squad.length) return true;
    if (finds(gap(I.trail[0], this.P), this.moves > 0)) return true;
    this.over = 'turned';
    return false;
  }

  private chart() {
    const p = this.P, f = this.feel(), y = f.floor(p.x, p.y + 0.5, p.z, 3);
    return new Mesh(f, { x: p.x, y: Number.isNaN(y) ? p.y : y, z: p.z });
  }

  private adopt(M: Mesh, I: Pursuit) {
    this.mesh = M; this.next = null;
    this.plan = new FloorPath(M.grid()); this.grown = 0; this.rebuild = 0;
    this.redraw(I);
  }

  private redraw(I: Pursuit) {
    const M = this.mesh!, F = this.plan!, p = this.P;
    this.rebuild = 0.4; this.grown = M.count; F.goal = -1;
    if (M.area > 2.5 && F.aim(p.x, p.z)) I.floor = F;
  }

  update(dt: number, I: Pursuit) {
    const p = this.P;
    this.age += dt;
    if (!this.surveyed && !this.mesh && this.landed) this.adopt(this.chart(), I);
    if (this.next) {
      this.next.grow(this.budget);
      if (this.next.done || this.next.area > 250) this.adopt(this.next, I);
    } else if (this.mesh) {
      if (!this.mesh.done) this.mesh.grow(this.budget);
      if (this.grown < this.mesh.count && ((this.rebuild -= dt) <= 0 || this.mesh.done)) this.redraw(I);
    }
    if ((this.check -= dt) <= 0) { this.check = 0.5; this.tend(I); }
    this.watch(dt, I);
    this.alone = I.squad.some((r) => gap(r.position, p) < 6 && Math.abs(r.position.y - p.y) < 2.5) ? 0 : this.alone + dt;
    if (this.alone > 100) this.over = 'lost';
  }

  private tend(I: Pursuit) {
    const p = this.P, M = this.mesh;
    if (!this.landed) return;
    if (!M) { if (this.surveyed && this.surveyed.near(p.x, p.z) < 0 && !I.squad.length) this.adopt(this.chart(), I); return; }
    if (this.surveyed && !I.squad.length && this.surveyed.near(p.x, p.z) >= 0) {
      I.floor = this.surveyed; I.floor.goal = -1; this.mesh = this.next = this.plan = null; return;
    }
    if (this.next) return;
    const off = gap(p, { x: M.ox, y: 0, z: M.oz }) > 20 || Math.abs(p.y - M.y0) > 3;
    if (off || (M.done && M.near(p, 1.5, 1.2) < 0)) this.next = this.chart();
  }

  under(at: XZ, y: number): Point { return { x: at[0], y: this.mesh!.height(at[0], at[1], y), z: at[1] }; }

  entry(I: Pursuit, waited: number, stock: () => Arrival | null): Arrival | null {
    const p = this.P;
    let M = this.mesh;
    if (M && !M.done && waited < 2) M.grow(this.budget * 4);
    if (M && this.grown < M.count) this.redraw(I);
    if (!M) {
      const e = stock();
      if (e) {
        const y = this.feel().floor(e.at.x, p.y + 0.5, e.at.z, 1.2);
        return Math.abs(e.at.y - p.y) > 0.5 && !Number.isNaN(y) ? { at: { x: e.at.x, y, z: e.at.z }, i: e.i } : e;
      }
      if (waited < 1.5) return null;
      const F = this.surveyed;
      if (F && F.aim(p.x, p.z)) {
        const y = this.ctx.services.interiors.floor?.floorY ?? p.y;
        for (const a of F.ring(2.5, 70, 60)) {
          const s = this.spot(a, y);
          if (gap(s, p) >= 2.5 && !I.inView(s)) return { at: s, i: -1 };
        }
        if (waited < LAST) return null;
        const far = F.ring(4, 14, 30).map((a) => this.spot(a, y)).sort((a, b) => gap(b, p) - gap(a, p))[0];
        if (far && !I.squad.length) return this.reveal(far);
      }
      if (waited >= LAST && !I.squad.length) return this.reveal(this.beside(I));
      return null;
    }
    M = this.mesh!;
    const least = waited >= 2 ? 2.5 : waited >= 1 ? 4 : 6;
    const first = I.trail[0], c = M.near(first, 1.2);
    if (c >= 0 && gap(first, p) >= least && gap(first, p) < 32 && !I.inView(first)) return { at: M.at(c), i: -1 };
    const [fx, fz] = yawForward(this.ctx.services.player.cameraYaw ?? 0);
    const rank = (s: Point) => { const d = gap(s, p) || 1; return Math.abs(d - 11) + (((s.x - p.x) * fx + (s.z - p.z) * fz) / d) * 3; };
    for (const s of M.spots(p, least, waited >= 2 ? 40 : 26, 40, rank)) {
      if ((this.plan?.left(s.x, s.z) ?? 0) < 50 && !I.inView(s) && this.feel().stands(s)) return { at: s, i: -1 };
    }
    if (waited < LAST || I.squad.length) return null;
    if (c >= 0 && gap(first, p) >= 5 && gap(first, p) < 30) return this.reveal(M.at(c));
    const across = M.spots(p, 1.5, 40, 1, (s) => Math.abs(gap(s, p) - 10) - (this.feel().stands(s) ? 2 : 0))[0];
    return this.reveal(across ?? this.beside(I));
  }

  private spot(a: XZ, y: number): Point {
    const f = this.feel().floor(a[0], y + 0.5, a[1], 1.5);
    return { x: a[0], y: Number.isNaN(f) ? y : f, z: a[1] };
  }

  private reveal(at: Point): Arrival {
    this.shown++;
    this.ctx.services.audio?.play('door_open', { at, volume: 0.9 });
    return { at, i: -1 };
  }

  private beside(I: Pursuit): Point {
    const p = this.P, f = this.feel(), [fx, fz] = yawForward(this.ctx.services.player.cameraYaw ?? 0), a0 = Math.atan2(-fz, -fx);
    for (const r of [2.4, 1.7, 1.1]) for (let k = 0; k < 12; k++) {
      const a = a0 + (k % 2 ? 1 : -1) * Math.ceil(k / 2) * (Math.PI / 6);
      const s = this.spot([p.x + Math.cos(a) * r, p.z + Math.sin(a) * r], p.y);
      if (Math.abs(s.y - p.y) < 0.6 && f.passes(p, s) && f.stands(s)) return s;
    }
    const t = I.trail[Math.max(0, I.trail.length - 2)];
    return gap(t, p) < 3 ? copy(t) : { x: p.x - fx * 0.9, y: p.y, z: p.z - fz * 0.9 };
  }

  forcing(r: Guest) { return (this.stalls.get(r)?.force ?? 0) > 0; }

  steer(I: Pursuit, r: Guest, d: number) {
    const p = this.P, o = r.position;
    if (this.forcing(r)) { r.way = null; r.direct = true; r.sees = true; r.i = I.trail.length; return true; }
    if (!this.mesh || I.floor !== this.plan) return false;
    const level = Math.abs(o.y - p.y);
    if (d < 9 && level < 0.5 && this.feel().passes(o, p) && this.grounded(o, p)) { r.sees = true; r.direct = true; r.way = null; r.i = I.trail.length; return true; }
    const next = this.plan!.next(o.x, o.z);
    if (next && (this.plan!.left(o.x, o.z) > 0.7 || d > 2)) { r.direct = false; r.way = this.under(next, o.y); r.i = I.trail.length; return true; }
    return false;
  }

  private grounded(a: Point, b: Point) {
    const M = this.mesh!, n = Math.ceil(gap(a, b) / 0.9);
    for (let i = 1; i < n; i++) {
      const t = i / n, k = M.idx(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t);
      if (k < 0 || !M.reach[k] || Math.abs(M.ys[k] - a.y) > 0.5) return false;
    }
    return true;
  }

  extra(r: Guest) { return this.forcing(r) ? 1 : 0; }

  private watch(dt: number, I: Pursuit) {
    const p = this.P;
    for (const r of I.squad) {
      let s = this.stalls.get(r);
      if (!s) this.stalls.set(r, (s = { at: copy(r.position), t: 0, n: 0, force: 0, best: Infinity, idle: 0 }));
      const d = Math.hypot(r.position.x - p.x, r.position.y - p.y, r.position.z - p.z);
      if (this.held(I, r) || d < 2.2 + r.n * 0.6) {
        s.at = copy(r.position); s.t = 0; s.idle = 0; s.best = Infinity;
        if (this.held(I, r) || d < 1.6) { s.n = 0; s.force = 0; }
        continue;
      }
      s.force = Math.max(0, s.force - dt);
      const left = I.floor?.left(r.position.x, r.position.z) ?? d, todo = left < Infinity ? left : d;
      if (todo < s.best - 1.5 || this.hunt?.fair(d)) { s.best = todo; s.idle = 0; }
      else if ((s.idle += dt) > (d > 45 ? 4 : 9) && !I.inView(r.position)) { this.reroute(I, r, s); continue; }
      else if (s.idle > 16) { if (d < 8) { s.force = 4; s.idle = 0; } else this.reroute(I, r, s, true); continue; }
      if ((s.t += dt) < 1.5) continue;
      const moved = Math.hypot(r.position.x - s.at.x, r.position.y - s.at.y, r.position.z - s.at.z);
      s.at = copy(r.position); s.t = 0;
      if (moved > 0.8) { s.n = 0; continue; }
      s.n++;
      if (d < 6) s.force = 3;
      else if (s.n >= 2 && (!I.inView(r.position) || s.n >= 4)) { if (s.n >= 4 && d < 12) s.force = 5; else this.reroute(I, r, s); }
    }
  }

  private reroute(I: Pursuit, r: Guest, s: Stall, anyway = false) {
    s.idle = 0; s.best = Infinity; s.n = 0;
    const p = this.P, F = I.floor;
    F?.aim(p.x, p.z);
    const y = this.ctx.services.interiors?.floor?.floorY ?? p.y;
    const list = (F?.ring(5, 16, 24) ?? []).map((a) => (this.mesh ? this.under(a, p.y) : this.spot(a, y)));
    const to = list.find((q) => gap(q, p) > 4 && !I.inView(q)) ?? (anyway ? list[list.length - 1] ?? this.beside(I) : null);
    if (!to) { s.force = 4; return; }
    r.position.set(to.x, to.y, to.z); r.way = null; r.i = I.trail.length; r.direct = false;
    s.at = copy(to); s.t = 0;
  }

  rouse(I: Pursuit) {
    const pl = this.ctx.services.player, p = this.P;
    if (pl.mode !== 'locked') return false;
    const up = this.ctx.interactions.active.find((a) => !a.item.at && /^(Stand|Get) up/.test(a.label));
    if (!up) return false;
    if (I.squad.some((r) => !r.down && gap(r.position, p) < 2.6 && Math.abs(r.position.y - p.y) < 2)) up.item.run();
    return true;
  }
}
