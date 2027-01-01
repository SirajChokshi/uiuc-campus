
import type { XZ } from '../../../../core/data.ts';
import { yawForward, yawFromDir } from '../../../../core/geo.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Runner } from '../../footcops/steps.ts';
import { dist, laneOf, Path, smooth } from '../../nav.ts';
import { Resettle } from '../../people-respond/resettle.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { RESPONSE } from '../../wanted.ts';
import { isCar, type Chase, type Layer, type MakeLayer, type Unit } from '../api.ts';
import { approaches, crossing, footStart, startFor, Ways, type Approach } from './approach.ts';

export const WINDOW = 45;
export const SETTLE = 6;
export const LINGER = 1.5;
export const STALL = 5;
export const PATIENCE = 20;
export const SWAPS = 3;
export const KERB = 10;
export const LONG_WALK = 45;
export const CROSS = 90, SHORT = 14;
export const DRIFT = 18, DRIFT_FOOT = 8;
export const DETOUR = 180;
const RANK = 5;

type Car = Cruiser & { crew: number; goal: XZ };
type Cop = Officer & { car?: Car | null; path: Path | null; s: number; goal: XZ; barred: boolean };
interface Watch { best: number; still: number }
interface Run { path: Path; stop: number; road: number }

export class Respond implements Layer {
  readonly name = 'respond';
  readonly tally = { sent: 0, walked: 0, swapped: 0, crossed: 0 };
  on = false;
  private c: Chase;
  private rnd: () => number;
  private begun = false;
  private t = 0;
  private waited = 0;
  private beat = 0;
  private held = 0;
  private swaps = 0;
  private at: XZ = [0, 0];
  private list: Approach[] = [];
  private ways: Ways | null = null;
  private off = false;
  private runs = new Map<Car, Run>();
  private watch = new Map<Unit, Watch>();
  private bad: XZ[] = [];
  private tried = false;
  private hooked = false;
  private adopted = new WeakSet<Car>();
  private helped = new WeakMap<Cop, number>();
  private resettle: Resettle;

  constructor(c: Chase) {
    this.c = c;
    this.resettle = new Resettle(c);
    this.rnd = c.ctx.rng?.('police-respond') ?? Math.random;
  }

  private hook() {
    const T = this.c.tac;
    if (this.hooked || !T?.carry) return;
    this.hooked = true;
    const carry = T.carry.bind(T);
    T.carry = (o, dt) => (this.on && this.presses(o as Cop) ? false : carry(o, dt));
  }

  reset() {
    this.release();
    this.resettle.reset();
    this.begun = this.tried = this.off = false;
    this.waited = this.t = this.beat = this.held = this.swaps = 0;
    this.list = []; this.bad = []; this.ways = null;
    this.watch.clear();
  }

  private release() {
    for (const k of [...this.runs.keys()]) this.letGo(k);
    this.on = false;
  }
  private letGo(k: Car) {
    this.runs.delete(k);
    this.c.free(k, this.name);
    k.repath = 0;
    if (k.mode === 'chase') { k.d.resume(); k.goal = [Infinity, 0]; }
  }

  private get P() { return this.c.ctx.services.player; }
  private get h() { return this.c.h; }
  private get pace() { return Math.hypot(this.h.knownVel[0], this.h.knownVel[1]); }
  private gap(x: number, z: number) { return dist(x, z, this.at[0], this.at[1]); }
  private cars() { return (this.h.cars as Car[]).filter((k) => k.v.health > 0 && (k.mode === 'chase' || k.mode === 'parked')); }
  private cops() { return (this.h.cops as Cop[]).filter((o) => o.state === 'chase'); }

  private presses(o: Cop) {
    if (this.off && this.resettle.keeps(o)) return true;
    if (!this.off || o.state !== 'chase' || !this.c.car || this.pace > 2) return false;
    const [x, z] = this.h.known;
    return dist(o.position.x, o.position.z, x, z) > 50 && !this.c.tac.feet?.busy(o);
  }

  update(dt: number) {
    const c = this.c, h = this.h, w = h.wanted;
    if (!this.begun) {
      if (!this.waited) this.at = [h.known[0], h.known[1]];
      this.waited += dt;
      if (this.P.mode === 'drive') {
        if (this.pace > 4 && this.waited < SETTLE && !h.everSeen) return;
      } else {
        if (this.pace > 2 || this.gap(h.known[0], h.known[1]) > 3) { this.begun = true; return; }
        if (this.waited < LINGER) return;
      }
      this.begun = true; this.begin();
    }
    if (!this.on) { if (this.resettle.stopped(dt)) this.resume(); return; }
    this.t += dt;
    const drive = this.P.mode === 'drive', moved = this.gap(h.known[0], h.known[1]) > (drive ? DRIFT : DRIFT_FOOT) || this.pace > (drive ? 5 : 3);
    if (c.idle || c.scripted || w.searching || this.t > WINDOW || moved || c.shaken || (this.P.mode !== 'foot' && this.P.mode !== 'drive')) { if (drive && moved && this.t <= WINDOW) this.resettle.left(); this.release(); return; }
    if (!h.seen && this.held < (this.off ? PATIENCE : PATIENCE / 2) && this.pace < 2 && this.coming()) {
      if (!h.everSeen) { if (w.grace > 0 && w.grace < 1) { w.grace = 1; this.held += 1; } }
      else if (w.unseen > w.memory - 0.5) { w.unseen = w.memory - 0.5; this.held += dt; }
    }
    if (this.off && w.standoff > 4 && this.t < 30 && this.swaps < SWAPS && this.coming()) w.standoff = 4;
    if ((this.beat -= dt) > 0) return;
    this.beat = 0.5;
    this.think(0.5);
  }

  private coming() {
    for (const [u, k] of this.watch) if (k.still < STALL && (isCar(u) ? u.mode === 'chase' : u.state === 'chase')) return true;
    return this.t < 2;
  }

  private begin() {
    const c = this.c, h = this.h, w = h.wanted, mode = this.P.mode;
    if (c.idle || c.scripted || c.tac.pinned || c.opts.at || c.opts.search || w.searching) return;
    if (mode === 'drive' ? h.everSeen || w.grace <= 0 || this.pace > 4 : mode !== 'foot' || h.lostTrail) { if (mode === 'drive') this.resettle.left(); return; }
    this.at = [h.known[0], h.known[1]];
    this.on = true;
    this.ways = new Ways(h.obs, this.at[0], this.at[1], (ax, az, bx, bz) => this.pass(ax, az, bx, bz));
    this.hook();
    const [x, z] = this.at, s = h.roads.snap(x, z, 60, (e) => h.roads.comp(e) === h.roads.main);
    if (s && s.dist < s.edge.road.width / 2 + KERB && (s.dist < 1 || h.obs.clear(s.x, s.z, x, z, 0.7))) return;
    this.off = true;
    this.list = approaches(h.roads, this.ways, (ax, az) => this.view(ax, az));
    if (!this.list.length) { if (!this.walk()) this.on = false; return; }
    if (!this.cars().length) this.send();
    if (this.list[0].walk.len > LONG_WALK && !this.cops().length) this.walk();
  }

  private resume() {
    const c = this.c, h = this.h;
    if (c.tac.pinned || c.opts.at || c.opts.search || h.lostTrail) return;
    const [x, z] = h.known, s = h.roads.snap(x, z, 60, (e) => h.roads.comp(e) === h.roads.main);
    if (s && s.dist < s.edge.road.width / 2 + KERB && (s.dist < 1 || h.obs.clear(s.x, s.z, x, z, 0.7))) return;
    const cars = this.cars(), cops = this.cops();
    if (cops.some((o) => dist(o.position.x, o.position.z, x, z) < 28) || cars.some((k) => k.mode === 'chase' && dist(k.d.x, k.d.z, x, z) < 30)) return;
    this.at = [x, z];
    this.ways = new Ways(h.obs, x, z, (ax, az, bx, bz) => this.pass(ax, az, bx, bz));
    this.list = approaches(h.roads, this.ways, (ax, az) => this.view(ax, az));
    this.t = this.beat = this.held = this.swaps = 0;
    this.bad = []; this.watch.clear(); this.tried = false; this.adopted = new WeakSet();
    this.hook();
    this.on = this.off = true;
    this.resettle.took();
    const back = this.resettle.recall(this.at, (a, b) => this.ways!.far(a, b));
    const chasing = cars.filter((k) => k.mode === 'chase' && k.crew > 0 && !k.pulling && !this.c.busy(k) && !this.c.holder(k));
    const long = chasing.find((k) => k.d.path && k.d.remaining > Math.max(DETOUR, this.gap(k.d.x, k.d.z) * 2.5) && !h.inView(k.d.x, k.d.z));
    if (long && this.list.length && !chasing.some((k) => k.d.path && k.d.remaining < DETOUR)) this.relieve(long, true);
    else if (this.list.length && cars.length < h.q.cars && !cars.some((k) => k.mode === 'chase')) this.send();
    const near = this.cops().some((o) => this.gap(o.position.x, o.position.z) < 100);
    if (!near && (!this.list.length || this.list[0].walk.len > LONG_WALK)) {
      const idle = h.cops.length >= h.q.cops ? h.cops.find((o) => o.state === 'patrol' && !this.c.tac.screen.shows(o)) : undefined;
      if (idle) h.dropCop(idle);
      if (!this.walk() && !this.list.length && !back) this.on = false;
    }
  }

  private pass(ax: number, az: number, bx: number, bz: number) {
    const ph = this.c.ctx.physics, l = dist(ax, az, bx, bz);
    if (!ph || l < 4) return true;
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    for (let s = 0; s < l - 2; s += 20) {
      const x = ax + ux * s, z = az + uz * s, n = Math.min(20, l - 2 - s);
      const hit = ph.raycast({ x, y: this.h.groundY(x, z) + 1.3, z }, { x: ux, y: 0, z: uz }, n, GROUP.static);
      if (hit && /landmark/i.test(hit.tag?.kind ?? '') && Math.abs(hit.normal.y) < 0.6) return false;
    }
    return true;
  }

  private view(x: number, z: number) {
    const h = this.h, [tx, tz] = this.at;
    if (!h.obs.sees(x, z, tx, tz)) return false;
    const ph = this.c.ctx.physics, l = dist(x, z, tx, tz);
    if (!ph || l < 3) return true;
    const y = h.groundY(x, z) + 1.6, dy = h.groundY(tx, tz) + 1.6 - y, n = Math.hypot(l, dy);
    const hit = ph.raycast({ x, y, z }, { x: (tx - x) / n, y: dy / n, z: (tz - z) / n }, n, GROUP.static);
    return !(hit && /landmark|building/i.test(hit.tag?.kind ?? '') && hit.dist < n - 1.5);
  }

  private open(ax: number, az: number, bx: number, bz: number) {
    const h = this.h, l = dist(ax, az, bx, bz), y = h.groundY(ax, az), y2 = h.groundY(bx, bz);
    if (Math.abs(y2 - y) > 1.2 || this.c.ctx.services.world?.surfaceAt?.(bx, bz) === 'water') return false;
    const ph = this.c.ctx.physics;
    if (!ph || l < 0.1) return true;
    const ux = (bx - ax) / l, uz = (bz - az) / l;
    for (const k of [-0.8, 0.8]) {
      const hit = ph.raycast({ x: ax - uz * k, y: Math.max(y, y2) + 0.9, z: az + ux * k }, { x: ux, y: 0, z: uz }, l, GROUP.static | GROUP.prop);
      if (hit && Math.abs(hit.normal.y) < 0.6) return false;
    }
    return true;
  }

  private hidden(x: number, z: number) {
    const h = this.h;
    return h.obs.inBounds(x, z, 10) && !h.inView(x, z) && !this.c.ctx.services.vehicles?.near(x, z, 12).length;
  }

  private send(): Car | null {
    const h = this.h, [x, z] = this.at;
    const ok = (a: number, b: number) => this.hidden(a, b);
    const s = startFor(h.roads, this.list, x, z, ok, this.bad) ?? (this.bad.length ? startFor(h.roads, this.list, x, z, (a, b) => ok(a, b) && !this.bad.some((q) => dist(q[0], q[1], a, b) < 30)) : null);
    if (!s) return null;
    const way = new Path(s.route), q = way.at(4), road = s.at.edge.road;
    const back = road.oneway && q.dx * s.at.dx + q.dz * s.at.dz < 0, off = laneOf(road) * (back ? -1 : 1);
    const k = h.makeCar(s.at.x - q.dz * off, s.at.z + q.dx * off, yawFromDir(q.dx, q.dz), 'chase') as Car | null;
    if (!k) return null;
    h.enlist(k);
    k.d.speed = 12;
    this.tally.sent++;
    this.lead(k, s.to, s.route);
    return k;
  }

  private lead(k: Car, to: Approach, route: XZ[]) {
    if (!this.c.claim(k, this.name, RANK)) return false;
    let pts = route, over = 0;
    const car = !!this.c.car;
    if (to.walk.len > (car ? 20 : LONG_WALK)) {
      const leg = crossing(this.h.obs, to.at.x, to.at.z, this.at[0], this.at[1], CROSS, car ? SHORT : 30, (ax, az, bx, bz) => this.open(ax, az, bx, bz));
      if (leg) { over = leg.len; pts = [...route, ...leg.pts.slice(1)]; this.tally.crossed++; }
    }
    const road = new Path(route).len;
    k.d.setPath(smooth(pts, over ? 5 : 8), over > 0);
    if (!k.d.path) { this.c.free(k, this.name); return false; }
    k.goal = [this.at[0], this.at[1]];
    this.runs.set(k, { path: k.d.path, stop: over ? 0 : Math.max(0, 8 - to.walk.len) + this.runs.size * 9, road });
    return true;
  }

  private adopt(k: Car) {
    const h = this.h, d = k.d, from = h.roads.snap(d.x, d.z, 20, (e) => h.roads.comp(e) === h.roads.main);
    if (!from) return false;
    let best: { to: Approach; route: XZ[] } | null = null, top = Infinity;
    for (const to of this.list.slice(0, 3)) {
      const route = h.roads.route(from, to.at, { heading: yawForward(d.yaw) });
      if (route.length < 2) continue;
      const way = new Path(route), q = way.at(6), [fx, fz] = yawForward(d.yaw);
      const cost = way.len / 3 + to.cost + (q.dx * fx + q.dz * fz < -0.3 ? 30 : 0);
      if (cost < top) { top = cost; best = { to, route }; }
    }
    return !!best && this.lead(k, best.to, best.route);
  }

  steer(k: Cruiser, dt: number) {
    const r = this.on && this.runs.size ? this.runs.get(k as Car) : undefined;
    if (!r) return false;
    const car = k as Car, d = car.d, h = this.h;
    if (d.path !== r.path || car.pulling || this.c.busy(car)) { this.letGo(car); return false; }
    const R = RESPONSE[this.c.level], g = h.roadGoal(car, R.speed * 1.2, r.stop);
    g.accel = Math.max(R.accel, 7); g.grip = Math.max(R.grip, 10);
    if (d.offroad && d.s > r.road - 4) { g.speed = Math.min(g.speed, 13); g.lane = 0; g.left = -3; g.right = 3; }
    d.update(dt, g, h.bodies(car, true));
    if ((d.arrived || d.remaining - r.stop < 2) && Math.abs(d.speed) < 1) {
      this.runs.delete(car);
      this.c.free(car, this.name);
      h.park(car);
    }
    return true;
  }

  private walk(): Cop | null {
    const h = this.h, [x, z] = this.at, screen = this.c.tac.screen;
    this.tried = true;
    if (h.cops.length >= h.q.cops) return null;
    const V = this.c.ctx.services.vehicles;
    const s = footStart(this.ways!, (a, b) => h.obs.free(a, b, 0.7) && screen.hides(a, b) && !V?.near(a, b, 4).length, this.rnd, this.bad);
    if (!s) return null;
    const o = h.makeCop(s.at[0], s.at[1], yawFromDir(x - s.at[0], z - s.at[1]), 'chase', null) as Cop;
    o.speed = 5;
    this.lay(o, s.walk);
    this.tally.walked++;
    return o;
  }

  private lay(o: Cop, walk: Path) {
    o.path = walk; o.s = 0; o.goal = [this.at[0], this.at[1]]; o.barred = false; o.repath = Math.max(2, walk.len / 6);
    this.c.tac.feet?.planned(o);
  }

  private think(dt: number) {
    const h = this.h, cars = this.cars(), cops = this.cops(), car = !!this.c.car;
    for (const o of cops) if (this.gap(o.position.x, o.position.z) < 7 && h.seen) { this.release(); return; }
    for (const k of cars) if (car && k.sees && this.gap(k.d.x, k.d.z) < 18) { this.release(); return; }
    for (const k of [...this.runs.keys()]) if (!h.cars.includes(k) || k.mode !== 'chase') this.letGo(k);
    for (const u of [...this.watch.keys()]) if (!(isCar(u) ? cars.includes(u as Car) && u.mode === 'chase' : cops.includes(u as Cop))) this.watch.delete(u);

    if (this.off && this.list.length && !this.runs.size) {
      const k = cars.find((q) => q.mode === 'chase' && !q.pulling && q.crew > 0 && !this.c.busy(q) && !this.c.holder(q));
      if (k && !this.adopted.has(k)) { this.adopted.add(k); this.adopt(k); }
    }
    for (const k of cars) {
      if (k.mode !== 'chase' || k.pulling) continue;
      const gap = this.gap(k.d.x, k.d.z);
      if (gap < 20) continue;
      if (car && !this.runs.has(k) && !this.adopted.has(k) && k.d.path && k.age > 1 && k.age < 4 && k.d.remaining > Math.max(DETOUR, gap * 2.5) && !h.inView(k.d.x, k.d.z) && !cars.some((q) => q !== k && q.d.path && q.d.remaining < DETOUR)) {
        if (this.relieve(k, true)) return;
      }
      if (this.stalled(k, k.d.path ? k.d.remaining + this.gap(...k.d.path.end) : gap, dt, 4)) { if (this.relieve(k)) return; }
    }
    for (const o of cops) {
      if (o.wait > 0 || this.c.busy(o)) continue;
      const d = this.gap(o.position.x, o.position.z);
      if (d < 8) continue;
      const tries = this.helped.get(o) ?? 0;
      if (o.barred && tries < 4) {
        this.helped.set(o, tries + 1);
        const walk = this.ways!.from(o.position.x, o.position.z);
        if (walk) { this.c.tac.feet?.stride?.rouse(o as Runner); this.lay(o, walk); continue; }
      }
      const left = o.path && !o.barred ? o.path.len - o.s + this.gap(...o.path.end) : d;
      if (this.stalled(o, left, dt, 3)) { if (this.relieve(o)) return; }
    }
    if (this.off && !this.tried && this.t > 6 && !cops.length && !cars.some((k) => k.mode === 'chase' && this.gap(k.d.x, k.d.z) < 60)) this.walk();
  }

  private stalled(u: Unit, left: number, dt: number, gain: number) {
    const k = this.watch.get(u);
    if (!k) { this.watch.set(u, { best: left, still: 0 }); return false; }
    if (left < k.best - gain) { k.best = left; k.still = 0; return false; }
    if (left > k.best + 60) k.best = left;
    k.still += dt;
    return k.still >= STALL;
  }

  private relieve(u: Unit, detour = false) {
    const h = this.h, k = this.watch.get(u);
    if (k) { k.still = 0; k.best = Infinity; }
    if (this.swaps >= SWAPS || this.c.busy(u)) return false;
    const by = this.c.holder(u);
    if (by && by !== this.name) return false;
    for (const [o, w] of this.watch) if (o !== u && w.still < 2 && w.best < 40) return false;
    if (isCar(u)) {
      const car = u as Car, d = car.d, gap = this.gap(d.x, d.z);
      if (!this.off && !detour && Math.abs(d.speed) > 2) return false;
      if (detour) {
        if (!this.list.length) this.list = approaches(h.roads, this.ways!, (ax, az) => this.view(ax, az));
        const s = this.list.length ? startFor(h.roads, this.list, this.at[0], this.at[1], (a, b) => this.hidden(a, b)) : null;
        this.adopted.add(car);
        if (!s || s.len > d.remaining * 0.6) return false;
      }
      this.bad.push([d.x, d.z]);
      this.swaps++;
      if (this.runs.has(car)) this.letGo(car);
      if (gap < 90 && car.crew > 0 && Math.abs(d.speed) < 3 && h.cops.length < h.q.cops) {
        const walk = this.ways!.from(d.x, d.z);
        if (walk && walk.len < 120) { this.off = true; this.tally.swapped++; h.park(car); return true; }
      }
      if (gap > 40 && !h.inView(d.x, d.z)) {
        if (!this.list.length) this.list = approaches(h.roads, this.ways!, (ax, az) => this.view(ax, az));
        if (this.list.length && this.send()) { this.tally.swapped++; h.dropCar(car, true); return true; }
      }
      return this.again();
    }
    const o = u as Cop, screen = this.c.tac.screen;
    this.bad.push([o.position.x, o.position.z]);
    this.swaps++;
    if (h.cops.length >= h.q.cops) {
      if (screen.shows(o)) return false;
      h.dropCop(o);
      return this.again();
    }
    if (!this.again()) return false;
    screen.dismiss(o);
    return true;
  }

  private again() {
    if (!this.walk()) return false;
    this.tally.swapped++;
    return true;
  }
}

export const make: MakeLayer = (c) => new Respond(c);
