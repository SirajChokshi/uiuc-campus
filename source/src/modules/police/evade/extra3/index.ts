
import type { XZ } from '../../../../core/data.ts';
import { yawFromDir } from '../../../../core/geo.ts';
import type { SkateService } from '../../../skate/api.ts';
import { clamp, dist, isStreet, Path, type Snap } from '../../nav.ts';
import type { BikePatrol, Rider } from '../../ncol4/patrol.ts';
import { HEAT } from '../../ncol4/rules.ts';
import { opening, warned } from '../../people-rides/fair.ts';
import { SKATE, SkatePress } from '../../people-rides/skate.ts';
import { isCar, type Chase, type Layer, type MakeLayer, type Unit } from '../../pursuit/api.ts';
import { TACKLE } from '../../tactics/footwork.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { RESPONSE } from '../../wanted.ts';
import { Grounds, isCut, type Ground, type Way } from './ground.ts';
import { Ledger, MOVES, Stretch, TUNE, type Move } from './rules.ts';

export { GROUND } from './ground.ts';
export { MOVES, TUNE } from './rules.ts';

const NAME = 'ride', RANK = 4, BEAT = 0.2;

interface Post {
  c: Officer; at: XZ; way: Way; age: number; s: number;
  wind: number;
  side: number;
  away: number; beat: boolean; hx: number; hz: number; shift: number;
  keen?: boolean;
}
interface Watch { c: Cruiser; at: XZ; way: Way; age: number; there: number }

const LINES = {
  cut: ['{She} cut off the road! I cannot follow.', 'Rider went down a path. No way through for cars.', 'Lost {him} to the footpath. Somebody get ahead!'],
  foot: ['I am ahead on the path. Send {him} my way.', 'Moving up the path to meet {him}.', 'I will cut {him} off on foot.'],
  car: ['Heading round to where that path comes out.', 'I will cover the far end.', 'Going round the block to meet {him}.'],
  slip: ['Went right past me!', 'Missed! {She} slipped by.'],
  grab: ['Got a hand on {him}!', 'Clipped {him}. Keep pushing!'],
  feint: ['{She} turned off. Wrong end!', 'Not coming out here. {She} doubled back.'],
};

export class Ride implements Layer {
  readonly name = NAME;
  readonly ground: Grounds;
  readonly stretch = new Stretch();
  readonly tally = { moves: 0, posts: 0, watches: 0, arrived: 0, slips: 0, grabs: 0, feints: 0 };
  posts: Post[] = [];
  readonly press: SkatePress;
  watches: Watch[] = [];
  here: Ground = 'road';
  private c: Chase;
  private ledger = new Ledger();
  private beat = 0;
  private acc = 0;
  private next = 0;
  private plan: Way[] | null = null;
  private said = -99;
  private line = '';
  private lineFor = 0;
  private trick = false;
  private y = NaN;
  private was: Ground = 'road';
  private n = 0;

  constructor(c: Chase) {
    this.c = c;
    const h = c.h;
    this.ground = new Grounds(h.roads, h.walks, h.obs, c.ctx.data?.roads ?? []);
    this.press = new SkatePress(c, {
      post: (o, at, path, s) => {
        if (!c.claim(o, NAME, RANK)) return false;
        o.repath = 0; o.stamina = Math.max(o.stamina, 0.8); o.timer = 0;
        const q = path.at(s);
        this.posts.push({ c: o, at, way: { path, exit: null }, age: 0, s, wind: -1, side: 1, away: 0, beat: false, hx: q.dx, hz: q.dz, shift: 0, keen: true });
        this.tally.posts++;
        return true;
      },
      posted: (o) => this.posts.some((p) => p.c === o), count: () => this.posts.length, winding: () => this.posts.some((p) => p.wind >= 0),
    });
    c.ctx.events.on('skate:trick', (e) => { if (e.kind && e.kind !== 'ollie' && e.kind !== 'manual') this.trick = true; });
  }

  private get P() { return this.c.ctx.services.player; }
  private get bikes() { return (this.c.tac as unknown as { bikes?: BikePatrol }).bikes; }
  private get patrol(): BikePatrol | null { const b = this.bikes; return b?.active ? b : null; }
  private get board(): SkateService | undefined { return this.c.ctx.services.skate; }
  get riding() {
    const p = this.P;
    if (p.mode === 'drive') return p.vehicle?.kind === 'bike' || p.vehicle?.kind === 'scooter';
    return p.mode === 'foot' && !!this.board?.riding;
  }
  private get live() { return this.riding && !this.c.idle && !this.c.scripted; }
  private get down() { return this.P.mode === 'drive' ? !!this.c.ctx.services.vehicles?.ride?.fallen : this.board?.phase === 'bail'; }
  private get thrown() { const b = this.patrol; return b ? b.slip.off >= 0 : this.c.tac.footwork.off >= 0; }

  reset() {
    this.press.reset();
    this.stand();
    this.stretch.reset(); this.ledger.reset();
    this.here = this.was = 'road'; this.beat = this.acc = this.next = this.lineFor = 0; this.said = -99;
    this.trick = false; this.y = NaN;
  }
  lost() { this.press.stand(); this.stand(); }
  grip(fill: number) { return this.press.grip(fill); }

  private stand() {
    for (const p of this.posts) this.drop(p);
    for (const w of this.watches) this.drop(w);
    this.posts = []; this.watches = []; this.plan = null;
  }
  private drop(j: Post | Watch) { this.c.free(j.c, NAME); j.c.repath = 0; if (!isCar(j.c)) this.press.release(j.c); }
  private say(k: keyof typeof LINES, u?: Unit, gap = 6) {
    const now = this.c.ctx.time;
    if (now - this.said < gap) return;
    this.said = now;
    const l = LINES[k];
    this.c.radio(l[this.n++ % l.length], u);
  }
  private moment(kind: string, at: XZ, text?: string) { this.c.ctx.events.emit('police:moment', { kind, at, text }); }
  private tell(t: string, s = 3) { this.line = t; this.lineFor = s; }

  update(dt: number) {
    const c = this.c, h = c.h, w = h.wanted;
    this.press.update(dt);
    if (!this.live) { if (this.posts.length || this.watches.length || this.stretch.on) { this.stand(); this.stretch.reset(); } this.here = this.was = 'road'; this.y = NaN; this.lineFor = 0; this.trick = false; return; }
    this.acc += dt;
    if ((this.beat -= dt) <= 0) { this.beat = BEAT; this.think(this.acc); this.acc = 0; }
    if (w.searching) {
      if (this.stretch.on && c.speed > 3 && !c.status.help) c.help('Off the road, cruisers cannot follow');
      return;
    }
    for (let i = this.posts.length - 1; i >= 0; i--) this.guard(this.posts[i], dt);
    for (let i = this.watches.length - 1; i >= 0; i--) this.watch(this.watches[i], dt);
    if (this.stretch.on && h.everSeen && !h.seen && !h.lostTrail && c.speed > 3) {
      c.loosen((TUNE.loosen + (this.press.on ? SKATE.loosen : 0)) * dt);
      this.patrol?.slacken(TUNE.loosen * 2 * dt);
    }
    if ((this.lineFor -= dt) > 0 && !c.status.help) c.help(this.line);
    for (const p of this.posts) c.marks.push({ kind: 'cutoff', at: p.at, label: 'Officer ahead' });
    for (const j of this.watches) c.marks.push({ kind: 'cutoff', at: j.at, label: 'Cruiser at the exit' });
  }

  private think(dt: number) {
    const c = this.c, h = c.h, w = h.wanted, p = this.P, { x, y, z } = p.position, sp = c.speed;
    const fx = sp > 1 ? p.velocity.x / sp : -Math.sin(p.yaw), fz = sp > 1 ? p.velocity.z / sp : -Math.cos(p.yaw);
    let g = this.ground.at(x, z, fx, fz);
    if (g !== 'road' && sp > 3 && (this.y - y) / Math.max(1, sp * dt) > 0.3 && this.y - y > 0.5) g = 'stairs';
    this.y = y;
    this.here = g;
    const trick = this.trick; this.trick = false;
    const m = this.stretch.step(dt, isCut(g), g === 'road', sp);
    const fresh = g !== this.was; this.was = g;
    if (!h.everSeen || w.searching || this.down || sp < 4 || this.thrown) return;

    if (g === 'stairs' && fresh) { if (this.earn('stairs')) this.balk(1); }
    else if (g === 'gap' && fresh) { if (this.earn('gap')) this.balk(0.8); }
    if (m && this.earn(m)) {
      this.balk(0.5);
      const car = h.cars.find((o) => o.mode === 'chase' && dist(o.d.x, o.d.z, x, z) < TUNE.near);
      if (car) this.say('cut', car);
    }
    if (trick) this.earn('trick');
    if (g === 'road' && w.chased > 6 && h.seen) c.teach('ride-cut', 'Cruisers cannot follow you off the road. Cut through paths, gaps and stairs', 4);

    if (this.plan) { const ways = this.plan; this.plan = null; this.sendFeet(ways); return; }
    const L = c.level, now = c.ctx.time;
    if (now < this.next || this.stretch.t < TUNE.react || !isCut(g) || c.belief.dark > 1 || (w.fatigue > TUNE.tired[L] && !this.press.on) || !c.allows('intercept')) return;
    if (this.posts.length >= TUNE.feet[L] && this.watches.length >= TUNE.cars[L]) return;
    this.next = now + 2;
    const [kx, kz] = h.known, [vx, vz] = h.seen ? h.knownVel : c.belief.seenVel, ks = Math.hypot(vx, vz);
    if (ks < 4) return;
    const ways = this.ground.ways(kx, kz, vx / ks, vz / ks);
    if (!ways.length) return;
    if (this.sendCars(ways, ks)) this.next = now + TUNE.every[L];
    this.plan = ways;
  }


  private nearest() {
    const { x, z } = this.P.position, h = this.c.h;
    let d = Infinity;
    for (const o of h.cars) if (o.mode === 'chase' || o.mode === 'parked') d = Math.min(d, dist(o.d.x, o.d.z, x, z));
    for (const o of h.cops) if (o.state === 'chase') d = Math.min(d, dist(o.position.x, o.position.z, x, z));
    return d;
  }

  private earn(m: Move, sure = false) {
    const c = this.c, L = c.level, now = c.ctx.time, b = this.patrol;
    if (c.belief.dark > 3 || (!sure && this.nearest() > TUNE.near)) return false;
    if (this.P.mode === 'drive' && (!b || b.hot <= 2 || b.grab.holding)) return false;
    const keen = this.press.on;
    if (keen && m === 'slip') { this.press.dodged(); this.tally.moves++; return true; }
    const share = this.ledger.take(m, L, now) * (keen ? SKATE.worth[L] : 1);
    if (!share) return false;
    const name = MOVES[m].name, { x, z } = this.P.position, at: XZ = [x, z];
    if (b) {
      if (!b.award(name, share)) return false;
      c.ctx.events.emit('police:evade', { name, share, at });
    } else c.credit(name, share);
    this.tally.moves++;
    this.moment('shortcut', at, name);
    return true;
  }

  private balk(k: number) {
    const { x, z } = this.P.position, b = this.patrol;
    for (const r of b?.riders ?? []) if (r.on && r.c.state === 'chase' && b!.grab.now?.c !== r && dist(r.x, r.z, x, z) < 30) r.wobble = Math.max(r.wobble, TUNE.wobble * k);
    for (const o of this.c.h.cops) {
      if (o.state !== 'chase' || this.mounted(o) || this.c.busy(o) || this.posts.some((p) => p.c === o)) continue;
      if (dist(o.position.x, o.position.z, x, z) < 20) o.wait = Math.max(o.wait, TUNE.balk * k);
    }
  }
  private mounted(o: Officer): Rider | undefined { return this.bikes?.riders.find((r) => r.c === o); }

  cool(rate: number) { return this.live && this.stretch.on && this.c.speed > 3 ? rate * TUNE.cool : rate; }


  private sendCars(ways: Way[], ks: number) {
    const c = this.c, h = c.h, [kx, kz] = h.known;
    let sent = false;
    for (const way of ways) {
      if (this.watches.length >= TUNE.cars[c.level]) continue;
      const exit = way.exit ?? (c.level >= 3 && !this.watches.length ? this.ground.flank(way) : null);
      if (!exit) continue;
      const at: XZ = [exit.x, exit.z];
      if (this.watches.some((j) => dist(j.at[0], j.at[1], at[0], at[1]) < 40)) continue;
      const eta = way.path.len / ks;
      const free = h.cars.filter((o) => o.mode === 'chase' && !c.busy(o) && !c.holder(o) && o.v.health > 0)
        .sort((a, b) => dist(a.d.x, a.d.z, at[0], at[1]) - dist(b.d.x, b.d.z, at[0], at[1]));
      let car: Cruiser | null = null;
      for (const o of free.slice(0, 2)) {
        if (dist(o.d.x, o.d.z, at[0], at[1]) > (eta + 4) * 18) break;
        if (!h.routeTo(o, at[0], at[1], false)) continue;
        if (o.d.remaining / 16 < eta + 4) { car = o; break; }
        o.repath = 0;
      }
      if (!car) {
        const lag = free.find((o) => dist(o.d.x, o.d.z, kx, kz) > 60 && !o.sees && !h.inView(o.d.x, o.d.z));
        const room = h.cars.filter((o) => o.mode === 'chase' || o.mode === 'parked' || o.mode === 'search').length < Math.min(RESPONSE[c.level].cars, h.q.cars);
        if (lag || room) {
          car = this.call(exit, eta);
          if (car && lag && !room) h.dropCar(lag, true);
        }
      }
      if (!car) continue;
      if (!c.claim(car, NAME, RANK)) continue;
      this.watches.push({ c: car, at, way, age: 0, there: 0 });
      this.tally.watches++; sent = true;
      this.say('car', car, 3);
      this.moment('cutoff', at, 'Cruiser heading for the exit');
      this.tell('A cruiser is heading where this comes out');
      c.teach('ride-exit', 'Police are covering where this way comes out. Turn off early or ride straight past', 4);
    }
    return sent;
  }

  private call(exit: Snap, eta: number): Cruiser | null {
    const h = this.c.h, p = this.P.position;
    for (const len of [70, 100, 140]) for (const fwd of [true, false]) {
      const q = h.roads.ahead(exit, fwd, len, true);
      if (!q || q.edge.road.tunnel || q.edge.road.bridge || !isStreet(q.edge.road) || len / 16 > eta + 4) continue;
      if (dist(q.x, q.z, exit.x, exit.z) < 40 || dist(q.x, q.z, p.x, p.z) < 70 || h.inView(q.x, q.z) || !h.obs.inBounds(q.x, q.z, 10)) continue;
      if (this.c.ctx.services.vehicles.near(q.x, q.z, 12).length) continue;
      const k = q.fwd ? -1 : 1, car = h.makeCar(q.x, q.z, yawFromDir(q.dx * k, q.dz * k), 'chase');
      if (!car) return null;
      h.enlist(car); car.d.speed = 10;
      if (h.routeTo(car, exit.x, exit.z, false)) return car;
      h.dropCar(car, true);
      return null;
    }
    return null;
  }

  private end(j: Watch) { this.drop(j); this.watches.splice(this.watches.indexOf(j), 1); }

  private watch(j: Watch, dt: number) {
    const c = this.c, h = c.h, [kx, kz] = h.known, d = dist(kx, kz, j.at[0], j.at[1]);
    j.age += dt;
    if (j.c.mode !== 'chase' || c.holder(j.c) !== NAME || this.thrown || j.age > TUNE.hold || j.c.d.stuck > 5) return this.end(j);
    if (j.there > 0) j.there += dt;
    else if (j.c.d.remaining < 16 || dist(j.c.d.x, j.c.d.z, j.at[0], j.at[1]) < 14) { j.there = dt; this.tally.arrived++; }
    if (!h.seen) return;
    if (j.there > 0 && (d < 18 || (!j.way.exit && j.there > 6))) return this.end(j);
    if (j.age > TUNE.sure && this.strayed(j.way, kx, kz)) {
      if (d > 40 && j.there > 0 && j.way.exit && this.earn('feint', true)) { this.tally.feints++; this.say('feint', j.c, 3); this.moment('baited', j.at, 'Dodged the cutoff'); }
      this.end(j);
    }
  }

  private strayed(way: Way, x: number, z: number) {
    const q = way.path.project(x, z, 0, way.path.len);
    if (q.d < 22) return false;
    const [vx, vz] = this.c.h.knownVel, e = way.path.end, l = dist(x, z, e[0], e[1]) || 1, sp = Math.hypot(vx, vz) || 1;
    return q.d > 40 || ((e[0] - x) * vx + (e[1] - z) * vz) / (l * sp) < 0.5;
  }

  steer(car: Cruiser, dt: number) {
    if (this.press.run && this.press.steer(car, dt)) return true;
    if (!this.watches.length) return false;
    const j = this.watches.find((o) => o.c === car);
    if (!j) return false;
    const h = this.c.h, d = car.d;
    if (j.there > 0 || !d.path) { d.halt(dt, 8); return true; }
    d.update(dt, h.roadGoal(car, RESPONSE[this.c.level].speed * 1.15, 8), h.bodies(car, true));
    return true;
  }


  private sendFeet(ways: Way[]) {
    const c = this.c, h = c.h, L = c.level, [kx, kz] = h.known, ks = Math.max(6, Math.hypot(...h.knownVel));
    for (let i = 0; i < 2; i++) {
      if (this.posts.length >= TUNE.feet[L]) return;
      const way = ways[i] ?? ways[0], second = i > 0 && !ways[i];
      const s = Math.min(way.path.len - 6, clamp(ks * TUNE.lead, 32, 60) + (second ? 30 : 0));
      if (s < 28) continue;
      if (second && s < clamp(ks * TUNE.lead, 32, 60) + 20) continue;
      const q = way.path.at(s);
      let at: XZ | null = null;
      for (const k of this.n % 2 ? [1, -1] : [-1, 1]) {
        const px = q.x + q.dz * 2 * k, pz = q.z - q.dx * 2 * k;
        if (h.obs.free(px, pz, 0.5) && h.obs.clear(q.x, q.z, px, pz)) { at = [px, pz]; break; }
      }
      if (!at || this.posts.some((p) => dist(p.at[0], p.at[1], at![0], at![1]) < 15)) continue;
      const o = this.runner(at, s / ks, kx, kz);
      if (!o) continue;
      if (!c.claim(o, NAME, RANK)) continue;
      o.repath = 0; o.stamina = Math.max(o.stamina, 0.8); o.timer = 0;
      this.posts.push({ c: o, at, way, age: 0, s, wind: -1, side: 1, away: 0, beat: false, hx: q.dx, hz: q.dz, shift: 0, keen: this.press.on });
      this.tally.posts++;
      this.next = c.ctx.time + TUNE.every[L];
      this.say('foot', o, 3);
      this.moment('cutoff', at, 'Officer waiting ahead');
      this.tell('An officer is waiting up ahead');
      if (L < 3) return;
    }
  }

  private runner(at: XZ, eta: number, kx: number, kz: number): Officer | null {
    const c = this.c, h = c.h, screen = c.tac.screen, gap = (o: Officer) => dist(o.position.x, o.position.z, at[0], at[1]);
    const free = h.cops.filter((o) => o.state === 'chase' && !this.mounted(o) && !c.busy(o) && !c.holder(o) && !c.tac.feet.busy(o));
    const near = free.filter((o) => gap(o) < eta * 6 && dist(o.position.x, o.position.z, kx, kz) > 20).sort((a, b) => gap(a) - gap(b))[0];
    if (near) return near;
    const lag = free.find((o) => dist(o.position.x, o.position.z, kx, kz) > 50 && !screen.shows(o));
    if (!lag && h.cops.length >= h.q.cops) return null;
    const head = Math.atan2(at[1] - kz, at[0] - kx);
    let from: XZ | null = null;
    for (const s of screen.spots(at[0], at[1], 6, Math.min(40, eta * 6), head, 4, 4)) {
      if (dist(s[0], s[1], kx, kz) < 35 || h.inView(s[0], s[1])) continue;
      const way = new Path(h.obs.findPath(s[0], s[1], at[0], at[1], 0.4, 2, 1200));
      if (way.pts.length < 2 || dist(way.end[0], way.end[1], at[0], at[1]) > 4 || way.len > eta * 7) continue;
      from = s; break;
    }
    if (!from) {
      for (const r of [10, 20, 30]) for (const a of [0, 0.7, -0.7]) {
        const x = at[0] + Math.cos(head + a) * r, z = at[1] + Math.sin(head + a) * r;
        if (!from && dist(x, z, kx, kz) > 65 && screen.hides(x, z) && h.obs.free(x, z, 0.6) && h.obs.clear(x, z, at[0], at[1])) from = [x, z];
      }
    }
    if (!from) return null;
    if (lag) h.dropCop(lag);
    return h.makeCop(from[0], from[1], yawFromDir(kx - from[0], kz - from[1]), 'chase', null);
  }

  aimFoot(o: Officer): XZ | null {
    if (!this.posts.length) return null;
    return this.posts.find((p) => p.c === o)?.at ?? null;
  }

  private leave(p: Post) { this.drop(p); this.posts.splice(this.posts.indexOf(p), 1); }

  private guard(p: Post, dt: number) {
    const c = this.c, h = c.h, o = p.c, [kx, kz] = h.known;
    p.age += dt;
    if (o.state !== 'chase' || c.holder(o) !== NAME || this.thrown || p.age > TUNE.hold || this.down) return this.leave(p);
    const far = dist(o.position.x, o.position.z, p.at[0], p.at[1]);
    if (far < 2.5) o.wait = Math.max(o.wait, 0.15);
    const d = dist(o.position.x, o.position.z, kx, kz);
    if (p.wind < 0) {
      if (!h.seen) return;
      const [vx, vz] = h.knownVel, sp = Math.hypot(vx, vz);
      if (d < 14 && sp < 4) return this.leave(p);
      if (sp < 4) return;
      const ux = vx / sp, uz = vz / sp, ox = o.position.x - kx, oz = o.position.z - kz, al = ox * ux + oz * uz, lat = ox * uz - oz * ux;
      if (al < -3 || (p.age > TUNE.sure && Math.abs(lat) > 30 && this.strayed(p.way, kx, kz))) return this.leave(p);
      const keen = !!p.keen && this.press.on;
      if (keen && al > sp * 1.3 && al < 70 && Math.abs(lat) > 2.5 && Math.abs(lat) < 30 && (p.shift -= dt) <= 0) {
        p.shift = 0.3;
        const k = (lat >= 0 ? 1 : -1) * 1.6, on = Math.max(al, sp * 1.8), nx = kx + ux * on + uz * k, nz = kz + uz * on - ux * k;
        if (h.obs.free(nx, nz, 0.4) && h.obs.clear(o.position.x, o.position.z, nx, nz)) { p.at = [nx, nz]; o.wait = 0; o.repath = 0; o.timer = 0; }
      }
      if (!keen && al > sp * 1.2 && al < 60 && Math.abs(lat) > 3 && Math.abs(lat) < 30 && (p.shift -= dt) <= 0) {
        p.shift = 0.4;
        const k = (lat >= 0 ? 1 : -1) * 2, ahead = Math.max(al, sp * 1.8), nx = kx + ux * ahead + uz * k, nz = kz + uz * ahead - ux * k;
        if (h.obs.free(nx, nz, 0.5) && h.obs.clear(o.position.x, o.position.z, nx, nz)) { p.at = [nx, nz]; o.wait = 0; o.repath = 0; o.stamina = Math.max(o.stamina, 0.5); o.timer = 0; }
      }
      const b = this.patrol;
      const go = opening(al, sp);
      if (go === 'late' && al > 0 && Math.abs(lat) < 6) return this.leave(p);
      if (go === 'go' && Math.abs(lat) < (keen ? 8 : 6) && (!keen || this.press.ready) && !b?.grab.now && !c.tac.tackle.now && !this.posts.some((q) => q.wind >= 0) && Math.abs(o.position.y - this.P.position.y) < 2) {
        p.wind = 0; p.at = [o.position.x, o.position.z]; o.wait = 0.15; p.side = lat >= 0 ? 1 : -1; p.hx = ux; p.hz = uz;
        c.ctx.services.audio?.play('whistle', { at: o.position, volume: 0.9 });
        c.cue('warn', 0.6);
        o.ch?.oneShot?.('point', { seconds: 0.6 });
        c.teach('ride-post', 'An officer is waiting ahead! Swerve away or hop to slip past', 3);
        if (b) b.grab.rest = Math.max(b.grab.rest, 4);
        if (keen) c.tac.tackle.rest = Math.max(c.tac.tackle.rest, 3);
      }
      return;
    }
    const me = this.P, I = c.ctx.input, sp = c.speed, hop = this.board?.phase === 'air' || !!c.ctx.services.vehicles?.ride?.hopping;
    p.wind += dt;
    const ox = o.position.x - me.position.x, oz = o.position.z - me.position.z, al = ox * p.hx + oz * p.hz, lat = ox * p.hz - oz * p.hx, gap = Math.hypot(ox, oz);
    if (p.wind > 0.15) {
      p.away = I.axis('right', 'left') * -p.side > 0.5 ? p.away + dt : Math.max(0, p.away - dt);
      if (p.away > 0.3 || hop || (sp > 3 && (me.velocity.x * p.hx + me.velocity.z * p.hz) / sp < 0.6)) p.beat = true;
      else if (al > sp * 0.5) { p.hx = me.velocity.x / (sp || 1); p.hz = me.velocity.z / (sp || 1); }
    }
    if (sp < 3.5) return this.leave(p);
    if (al > 1 && p.wind < TUNE.wind + 1.2) {
      const want = 1.4, off = lat * p.side;
      if (!p.beat && off > want) {
        const st = Math.min(off - want, (p.keen ? 7 : 5) * dt) * p.side, nx = o.position.x - p.hz * st, nz = o.position.z + p.hx * st;
        if (h.obs.free(nx, nz, 0.3)) { o.position.x = nx; o.position.z = nz; }
      }
      const dir = p.side > 0 ? 'right' : 'left';
      const moped = c.ctx.services.vehicles?.ride?.kind === 'moped';
      c.warn(`Grab coming! Steer ${dir} or ${moped ? 'brake' : 'hop'}`);
      if (moped && I.held('back') && p.wind > 0.4) p.beat = true;
      return;
    }
    this.leave(p);
    const at: XZ = [o.position.x, o.position.z];
    if (!p.beat && !warned(p.wind)) return;
    if (p.beat || gap > TUNE.reach) {
      this.tally.slips++;
      o.wait = 1.2; o.ch?.oneShot?.('stumble', { seconds: 1 });
      this.earn('slip', true);
      this.say('slip', o, 3);
      this.moment('slipped', at, 'Slipped past');
      return;
    }
    this.tally.grabs++;
    o.wait = 0.6; o.ch?.oneShot?.('catch', { seconds: 0.6 });
    me.shake?.(0.3);
    c.ctx.services.audio?.play('impact_soft', { at: o.position, volume: 0.9 });
    this.say('grab', o, 2);
    this.moment('grabbed', at, 'Grabbed');
    if (p.keen && this.press.on) this.press.hit(o); else this.hurt();
  }

  private hurt() {
    const c = this.c, b = this.patrol, L = c.level;
    if (b) {
      const G = b.grab;
      G.worn = Math.max(G.worn, Math.min(0.85, G.worn + HEAT[L].wear * TUNE.grab));
      b.slip.score *= 1 - TUNE.loss;
      c.h.arrest = Math.max(c.h.arrest, G.worn * 0.6);
      const body = this.P.vehicle?.body;
      if (body?.isValid()) { const v = body.linvel(); body.setLinvel({ x: v.x * 0.7, y: v.y, z: v.z * 0.7 }, true); }
    } else if (c.tac.quit.applies) c.tac.quit.meter.share = Math.max(0, c.tac.quit.meter.share - TUNE.loss * 0.6);
    else {
      c.tac.footwork.score *= 1 - TUNE.loss;
      const K = c.tac.tackle;
      K.worn = Math.max(K.worn, Math.min(0.8, K.worn + (TACKLE.wear[L] ?? 0) * TUNE.grab));
    }
    c.toast('They got a hand on you! Keep riding', 2);
  }
}

export const make: MakeLayer = (c) => (c.h?.roads && c.h.walks && c.h.obs ? new Ride(c) : null);
