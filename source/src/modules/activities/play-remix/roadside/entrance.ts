import type { XZ } from '../../../../core/data.ts';
import { dist } from '../../graph.ts';
import type { PackHost } from '../../packs.ts';
import type { Env } from '../../packs/encounters/common.ts';
import { fwd } from '../../packs/encounters/layout.ts';
import type { Person } from '../../packs/encounters/stage.ts';
import { entryTo, hidden, SIGHT, type Entry, type Eye, type Spot } from './approach.ts';
import { eyeOf, lives, stepOut, type Climb } from './doors.ts';
import type { Chart } from './routes.ts';
import type { Car } from './runner.ts';

const MOST = 26;

export class Scout {
  readonly eye: Eye;
  private c: Chart; private e: Env;
  private memo = new Map<string, Entry | null>();
  constructor(host: PackHost, c: Chart, e: Env) { this.eye = eyeOf(host); this.c = c; this.e = e; }
  entry(s: Spot, walk: boolean): Entry | null {
    const k = `${Math.round(s.at[0])},${Math.round(s.at[1])},${walk}`;
    if (!this.memo.has(k)) this.memo.set(k, entryTo(this.c, this.e.sites, this.eye, s, walk, this.e.taken));
    return this.memo.get(k)!;
  }
  best<T extends Spot>(spots: T[], walk: boolean, aside = spots.length): T | null {
    let top: T | null = null, low = Infinity;
    spots.forEach((s, i) => {
      const q = this.entry(s, walk), cost = q ? q.cost + (i >= aside ? 12 : 0) : Infinity;
      if (cost < low) { low = cost; top = s; }
    });
    return top;
  }
}

const scouts = new WeakMap<Env, Scout>();
export const scoutOf = (e: Env) => scouts.get(e) ?? null;
export function scouted(e: Env, host: PackHost, c: Chart): Env {
  const out = { ...e };
  scouts.set(out, new Scout(host, c, e));
  return out;
}

interface Comer { p: Person; to: XZ; pose: Person['pose']; state: 'walk' | 'ride' | 'out' | 'here'; t: number; climb: Climb | null; tries: number }

export class Entrance {
  ready = false;
  failed = false;
  readonly spot: Spot;
  private host: PackHost; private entry: Entry;
  private car: Car | null = null;
  private then: (() => void) | null = null;
  private parked = false;
  private folk: Comer[] = [];
  private t = 0; private still = 0;

  constructor(host: PackHost, spot: Spot, entry: Entry) { this.host = host; this.spot = spot; this.entry = entry; }

  get start() { return this.entry.drive ?? { at: this.spot.at, yaw: this.spot.yaw }; }
  get busy() { return !this.ready; }
  private set = false;

  drive(car: Car) {
    this.car = car;
    const d = this.entry.drive;
    if (!d) { this.parked = true; return; }
    const v = car.v;
    v.place(v.position.x, v.position.y, v.position.z, v.yaw, Math.min(d.pace, 12));
    car.d.speed = d.pace;
    car.d.go(d.path, { final: true });
  }
  waiting(car: Car) { return car === this.car && !this.parked; }
  defer(then: () => void, rolling = false) { this.then = then; this.rolling = rolling; }
  private rolling = false;

  origin(to: XZ): { at: XZ; yaw: number } | null | undefined {
    const eye = eyeOf(this.host);
    if (hidden(this.host.sites, eye, to, 1, SIGHT.person)) return undefined;
    if (this.entry.walk) return this.entry.walk;
    return null;
  }

  bring(p: Person, to: XZ, rides: boolean) {
    const f: Comer = { p, to, pose: p.pose, state: rides ? 'ride' : 'walk', t: 0, climb: null, tries: 0 };
    this.folk.push(f);
    if (rides) {
      const v = this.car!.v;
      if (p.actor?.enter) void p.actor.enter(v, { seat: 'passenger', role: 'companion', instant: true }).catch(() => false);
      else p.show(false);
      return;
    }
    this.walk(f);
  }

  private walk(f: Comer) {
    const { p } = f, w = this.entry.walk, pace = w?.pace ?? 4;
    f.state = 'walk'; f.t = 0;
    p.play('idle');
    const here = () => { if (!p.actor || dist(p.pos, f.to) < 4) this.settle(f); };
    if (!p.actor && w && f.tries === 0 && dist(p.pos, w.at) < 1) p.follow(w.path, pace, 0, Infinity, here);
    else p.goTo(f.to, pace, here);
  }
  private settle(f: Comer) {
    if (f.state === 'here') return;
    f.state = 'here';
    f.p.play(f.pose);
  }

  get at(): XZ { return this.spot.walk ?? this.spot.at; }

  tick(dt: number) {
    if (this.ready || this.failed) return;
    const car = this.car, d = this.entry.drive;
    this.t += dt;
    if (this.set) { const far = dist(this.host.here, this.at); if (far < 230) this.ready = true; else if (this.t > MOST || far > 400) this.failed = true; return; }
    if (!car || !lives(this.host, car.v)) { this.failed = true; return; }
    const me = this.host.here, F = fwd(this.spot.yaw), gap = dist(me, this.spot.at);
    const past = (me[0] - this.spot.at[0]) * F[0] + (me[1] - this.spot.at[1]) * F[1];
    if (!this.parked && d) {
      const w = car.d, mine = Math.max(0, this.host.car?.speed ?? 0), left = w.left;
      const due = mine > 3 ? gap / mine : 30;
      w.speed = Math.min(28, Math.max(d.pace, d.passes ? mine + 10 : 0, Math.min(24, left / Math.max(1, due - 1.5))));
      if (d.passes) { w.chased = this.ahead(car) < 10; w.since = 0; }
      this.still = Math.abs(car.v.speed) < 1 ? this.still + dt : 0;
      const near = dist(car.at, this.spot.at);
      if (w.arrived || (this.rolling && near < 25) || (near < 9 && Math.abs(car.v.speed) < 1.5) || (near < 30 && this.still > 2.5)) this.arrive();
    }
    for (const f of this.folk) this.tend(f, dt);
    if (this.parked && this.folk.every((f) => f.state === 'here')) { this.set = true; this.ready = gap < 230; return; }
    if (this.t > MOST || this.still > 8 || (past > 35 && gap > 35 && !this.parked) || (past > 60 && gap > 60) || gap > 400) this.failed = true;
  }

  private ahead(car: Car) { const F = fwd(this.spot.yaw), me = this.host.here, a = car.at; return (a[0] - me[0]) * F[0] + (a[1] - me[1]) * F[1]; }

  private arrive() {
    const car = this.car!;
    this.parked = true; this.still = 0;
    car.d.chased = false;
    if (!this.rolling) { car.d.speed = 0; car.settle(); }
    this.then?.(); this.then = null;
  }

  private tend(f: Comer, dt: number) {
    const { p } = f, v = this.car!.v;
    f.t += dt;
    if (f.state === 'here') return;
    if (f.state === 'ride') {
      if (!p.actor) { p.pos[0] = v.position.x; p.pos[1] = v.position.z; p.position.set(v.position.x, v.position.y, v.position.z); }
      if (!this.parked || Math.abs(v.speed) > 1) return;
      f.state = 'out'; f.t = 0;
      if (p.actor) void p.actor.exit?.({ toward: f.to }).catch(() => false);
      else f.climb = stepOut(this.host, p, v);
      return;
    }
    if (f.state === 'out') {
      if (f.climb) { if (!f.climb.tick(dt)) return; f.climb = null; }
      if (p.actor?.vehicle) { if (f.t > 5) void p.actor.exit?.({ instant: true }); return; }
      p.update(0);
      f.tries = 1; f.state = 'walk'; f.t = 0;
      if (dist(p.pos, f.to) > 25) { this.settle(f); return; }
      p.play('idle'); p.goTo(f.to, 3.2, () => this.settle(f));
      return;
    }
    const left = dist(p.pos, f.to);
    if (left < 1.5 && !p.moving) { this.settle(f); return; }
    if (p.actor && !p.moving && f.t > 1) {
      if (left < 8 || f.tries++ > 1) this.settle(f); else this.walk(f);
    } else if (f.t > 14 && left < 30) { p.stop(); this.settle(f); }
  }

  finish() {
    for (const f of this.folk) {
      f.climb?.end(); f.climb = null;
      if (f.state === 'here') continue;
      if (f.state === 'ride') this.reveal(f);
      (f.climb as Climb | null)?.end(); f.climb = null;
      f.p.stop(); this.settle(f);
    }
    if (!this.parked && this.car) this.arrive();
    this.ready = true;
  }
  private reveal(f: Comer) {
    const v = this.car!.v;
    if (f.p.actor) void f.p.actor.exit?.({ instant: true }).catch(() => false);
    else f.climb = stepOut(this.host, f.p, v);
  }

  cancel() {
    for (const f of this.folk) {
      f.climb?.end(); f.climb = null; f.p.face = null;
      if (f.state === 'ride') f.p.hidden = true; else f.p.stop();
    }
    this.then = null;
  }
}
