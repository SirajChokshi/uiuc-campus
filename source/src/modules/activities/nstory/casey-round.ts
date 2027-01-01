import type { XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { legAt, type Route } from '../../pedestrians/actors/router.ts';
import { dist, type Path } from '../graph.ts';
import type { Escort } from '../packs/story/escort.ts';
import type { Crowd, Person } from '../packs/story/person.ts';
import { toPath } from '../packs/story/rules.ts';
import { bendRound, clearOf, crosses, hulls, inCar, roundCars, stepClear, type Ground, type Hull } from './casey-cars.ts';

type Fn = (...a: any[]) => any;
interface Inner { w: Crowd; path: Path | null; s: number; trail: XZ[]; native: boolean; sync(): void; draw(dt: number): void }
interface Walker {
  position: { x: number; y: number; z: number }; path?: Route | null; s: number; inside?: string | null; ride?: unknown; loan?: unknown; passage?: unknown; hurtKind?: unknown;
  order?: { kind: string; to?: { x: number; z: number }; rest?: boolean }; cast?: { router: { straight(p: number[]): Route; splice(r: Route, u: number, p: number[]): Route } };
  setPath?(r: Route | null): void; clear?(ax: number, az: number, bx: number, bz: number): boolean;
}

const LOOK = 25;

export function offCars(ctx: Ctx, p: XZ, g?: Ground): XZ { return clearOf(hulls(ctx, p, 12), p, g); }

export class Round {
  private c: Person;
  private cars: Hull[] = [];
  private age = 0;
  private again = 0;
  private detour: XZ[] = [];
  private aim: XZ | null = null;
  private glide: XZ | null = null;
  private bent = new WeakSet<object>();
  private of: Escort | null = null;
  private ground: Ground;

  constructor(c: Person) {
    this.c = c;
    const s = this.inner.w.sites;
    this.ground = { blocked: (p, m) => !!s?.blocked?.(p, m), clearLine: (a, b) => s?.clearLine?.(a, b) !== false };
  }
  private get inner() { return this.c as unknown as Inner; }
  get near() { return this.cars; }
  refresh() { this.cars = hulls(this.inner.w.ctx, this.c.at, LOOK + 8, this.c.y); this.age = 0.25; }

  free(p: XZ) { return !inCar(this.cars, p, 0.35); }
  open(a: XZ, b: XZ) { return !crosses(this.cars, a, b); }
  spot(p: XZ) { return clearOf(hulls(this.inner.w.ctx, p, 12, this.c.y), p, this.ground); }

  route(a: Walker, r: Route | null) {
    if (!r || !a.cast || a.inside || r.slip) return r;
    this.refresh();
    if (!this.cars.length) return r;
    const pts: XZ[] = [], end = Math.min(r.line.len, LOOK), at = { x: 0, z: 0 };
    for (let i = 0; i < r.line.c.length && r.line.c[i] < end; i++) pts.push([r.line.p[i * 2], r.line.p[i * 2 + 1]]);
    r.line.sample(end, at as never);
    pts.push([at.x, at.z]);
    if (!pts.some((q, i) => i > 0 && (crosses(this.cars, pts[i - 1], q) || !!inCar(this.cars, q)))) return r;
    const g: Ground = { blocked: this.ground.blocked, clearLine: (p, q) => a.clear?.(p[0], p[1], q[0], q[1]) ?? true };
    const bent = bendRound(this.cars, pts, g).flat();
    const out = end >= r.line.len ? a.cast.router.straight(bent) : a.cast.router.splice(r, end, bent);
    if (end >= r.line.len && a.order?.kind === 'walk' && a.order.to) { a.order.to.x = out.x; a.order.to.z = out.z; }
    if (r.trod) out.trod = true;
    this.bent.add(out);
    return out;
  }
  mark(to: XZ): XZ {
    if (!this.cars.length) return to;
    return this.detour[0] ?? clearOf(this.cars, to, this.ground);
  }
  walked(a: Walker, from: XZ, dt: number) {
    if (a.inside || a.ride || a.loan || a.passage || a.hurtKind || !this.cars.length) return;
    const to: XZ = [a.position.x, a.position.z], q = stepClear(this.cars, from, to, dt, this.ground);
    a.position.x = q[0]; a.position.z = q[1];
    const r = a.path;
    if (!r || r.slip || this.bent.has(r) || this.again > 0 || !a.cast || a.s >= r.line.len) return;
    const at = { x: 0, z: 0 };
    r.line.sample(Math.min(r.line.len, a.s + 4), at as never);
    if (!crosses(this.cars, q, [at.x, at.z]) || legAt(r, a.s).edge?.deck) return;
    this.again = 1;
    const rest = a.cast.router.splice(r, a.s, [q[0], q[1]]);
    const bent = this.route(a, rest);
    if (bent && bent !== rest) a.setPath?.(bent);
  }

   
  escort(e: Escort, dt: number, me: XZ) {
    if (this.of !== e) { this.of = e; this.aim = this.glide = null; this.detour = []; }
    if (this.aim) { e.aim[0] = this.aim[0]; e.aim[1] = this.aim[1]; this.aim = null; }
    if (this.glide) { e.glide[0] = this.glide[0]; e.glide[1] = this.glide[1]; this.glide = null; }
    e.update(dt, me, this.c.at);
    if (!this.cars.length) { this.detour = []; return; }
    this.aim = [e.aim[0], e.aim[1]];
    this.glide = [e.glide[0], e.glide[1]];
    let to = clearOf(this.cars, e.aim, this.ground);
    if (crosses(this.cars, me, to) && !inCar(this.cars, me)) {
      const l = dist(me, to);
      for (let k = 1; k <= 4; k++) {
        const q: XZ = [to[0] + ((me[0] - to[0]) * k) / 5, to[1] + ((me[1] - to[1]) * k) / 5];
        if (l * (1 - k / 5) < 0.9) break;
        if (this.free(q) && !crosses(this.cars, me, q)) { to = q; break; }
      }
    }
    e.aim[0] = to[0]; e.aim[1] = to[1];
    const g = clearOf(this.cars, e.glide, this.ground);
    e.glide[0] = g[0]; e.glide[1] = g[1];
    if (!crosses(this.cars, this.c.at, to)) { this.detour = []; return; }
    const reach = this.c.walker ? 1.1 : 0.5;
    while (this.detour.length && dist(this.detour[0], this.c.at) < reach && (this.detour.length < 2 || !crosses(this.cars, this.c.at, this.detour[1], 0.25))) this.detour.shift();
    if (this.again <= 0 || !this.detour.length || crosses(this.cars, this.c.at, this.detour[0], 0.25)) {
      this.detour = roundCars(this.cars, this.c.at, to, this.ground);
      this.again = 0.5;
    }
    const next = this.detour[0];
    if (!next) return;
    e.aim[0] = e.glide[0] = next[0]; e.aim[1] = e.glide[1] = next[1];
    if (this.inner.native) { this.inner.native = false; (this.c as unknown as { orderEscort(): void }).orderEscort(); }
  }
  get next(): XZ | null { return this.detour[0] ?? null; }

  walk(path: Path) {
    const pts = path.points.map((q) => q.at), end = pts[pts.length - 1];
    const cars = hulls(this.inner.w.ctx, this.c.at, Math.min(60, path.length + 8), this.c.y);
    if (!cars.length) return path;
    const bent = bendRound(cars, [this.c.at, ...pts.filter((q, i) => i > 0 || dist(q, this.c.at) > 0.5)], this.ground);
    if (bent.length === pts.length && bent.every((q, i) => q === pts[i]) && bent[bent.length - 1] === end) return path;
    return toPath(bent, 2);
  }
  before(dt: number) {
    this.again -= dt;
    if ((this.age -= dt) <= 0) this.refresh();
    const p = this.inner, c = this.c;
    if (c.walker || !p.path || c.mode !== 'walk' || !this.cars.length || this.again > 0) return;
    const ahead = p.path.sample(Math.min(p.path.length, p.s + 4)).at;
    if (!crosses(this.cars, c.at, ahead, 0.25)) return;
    this.again = 1;
    const rest = p.path.points.filter((_, i) => p.path!.s[i] > p.s).map((q) => q.at);
    p.path = this.walk(toPath([c.at, ...rest], 2));
    p.s = 0;
  }
  steer(to: XZ) { return this.c.escort && this.detour[0] ? this.detour[0] : to; }
  shift(q: XZ) {
    const p = this.inner;
    if (!p.path) return false;
    if (p.path.length - p.s < 1) return false;
    const rest = p.path.points.filter((_, i) => p.path!.s[i] > p.s + 0.6).map((r) => r.at);
    if (!rest.length) rest.push(p.path.points[p.path.points.length - 1].at);
    p.path = toPath([q, ...rest], 2);
    p.s = 0;
    return true;
  }
  moved(from: XZ, dt: number) {
    const c = this.c, p = this.inner;
    if (c.walker || !this.cars.length || c.seat) return;
    const to: XZ = [c.at[0], c.at[1]], q = stepClear(this.cars, from, to, dt, this.ground);
    if (q === to) return;
    if (p.path && c.mode === 'walk') {
      const rest = p.path.points.filter((_, i) => p.path!.s[i] > p.s).map((r) => r.at);
      c.at[0] = q[0]; c.at[1] = q[1];
      p.path = this.walk(toPath([q, ...rest], 2));
      p.s = 0;
    } else { c.at[0] = q[0]; c.at[1] = q[1]; }
    p.sync();
    p.draw(0);
  }
}

