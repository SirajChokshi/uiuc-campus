import { tap } from '../../../cutover/envlink-tap.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { Anim } from '../../characters/api.ts';
import type { ChaseStatus } from '../api.ts';
import type { FxEmitter } from '../../fx/api.ts';
import { roadFlares } from '../../fx/fire/others/flares.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Body, Driver } from '../driver.ts';
import { clamp, dist, isStreet, type Obstacles, type RoadGraph, type Snap } from '../nav.ts';
import { Jolt } from '../tactics/jolt.ts';
import { callsign, shortStreet } from '../tactics/radio.ts';
import { RESPONSE, type Wanted } from '../wanted.ts';
import { BARRIER, choose, layout, needs, SIZE, type Layout, type Plan, type Prop, type PropKind, type Room } from './layout.ts';
import { sites, wayAhead, type Site, type Siting, type Way } from './site.ts';
import { onMission } from '../people-soak/mission.ts';

export interface BlockCar { v: Vehicle; d: Driver; mode: 'patrol' | 'chase' | 'search' | 'parked' | 'block' | 'leave'; y: number; crew: number; repath: number; goal: XZ; age: number; idle: number; rank: number; sees: boolean }
export interface Guard {
  id: number; position: { x: number; y: number; z: number; set(x: number, y: number, z: number): unknown }; yaw: number;
  state: 'patrol' | 'chase' | 'search' | 'return' | 'down' | 'leave' | 'hold'; car: BlockCar | null; path: unknown; repath: number;
  speed: number; sees: boolean; timer: number; stuck: number; age: number; anchor: XZ; anchorT: number; wait: number;
  ch: { object: { position: { set(x: number, y: number, z: number): unknown }; rotation: { y: number } }; update(dt: number): void; oneShot?(a: Anim | null, o?: { seconds?: number; upper?: boolean }): number };
}
export interface BlockHost {
  wanted: Wanted; cars: BlockCar[]; cops: Guard[]; roads: RoadGraph; obs: Obstacles; q: { cars: number; cops: number };
  known: XZ; knownVel: XZ; seen: boolean; everSeen: boolean; blockT: number; bust: unknown; readonly indoors: boolean;
  tac: { blocked(): void; status: ChaseStatus; evasion: { off: number; gain(level: number, n: number): void; shaken(s?: number): void }; clinging: boolean };
  spawnBlock(): boolean;
  makeCar(x: number, z: number, yaw: number, mode: 'block'): BlockCar | null;
  enlist(c: BlockCar): void;
  dropCar(c: BlockCar, remove: boolean): void;
  makeCop(x: number, z: number, yaw: number, state: 'chase', car: BlockCar | null): Guard;
  dropCop(c: Guard): void;
  anim(c: Guard, a: Anim, speed?: number): void;
  groundY(x: number, z: number, near?: number): number;
  inView(x: number, z: number): boolean;
  say(who: string, text: string, force?: boolean): void;
  onStreet(x: number, z: number, r?: number): Snap | null;
  bodies?(c: BlockCar, chase?: boolean): Body[];
}
export interface Kit {
  readonly list: Prop[];
  add(kind: PropKind, x: number, y: number, z: number, yaw: number, sx?: number): void;
  lay(ax: number, az: number, bx: number, bz: number, ground: (x: number, z: number) => number): void;
  lift(): void; clear(): void;
  knock(p: Prop, vx: number, vz: number, r: number): void;
  step(dt: number, ground: (x: number, z: number, y: number) => number): void;
}
export interface Lights { addHalo(cam: Ctx['camera'], x: number, y: number, z: number, size: number, r: number, g: number, b: number, k: number): void; addPool(x: number, y: number, z: number, size: number, r: number, g: number, b: number, k: number): void }

interface Watch { c: Guard; car: BlockCar; x: number; z: number; tx: number; tz: number; wave: boolean; dive: number; fx: number; fz: number; dived: boolean; gesture: number }

export interface Blockade {
  kind: Layout; plan: Plan; site: Site; way: Way; y: number; cars: BlockCar[]; guards: Watch[];
  t: number; s: number; stray: number; warned: boolean; over: number; passed: boolean; crashed: boolean; spiked: boolean; knocked: number; slow: number; was: number; off?: () => void; dodged?: boolean; muster?: Muster; rolling?: Map<BlockCar, number>;
}

export interface Guide {
  due(waited: number): boolean;
  aim(from: Snap, fwd: boolean, speed: number): { way: Way; how: Siting } | null;
  retry(level: number): number;
  dodged(b: Blockade): void;
  muster?(site: Site, way: Way, room: Room, side: number, speed: number): Muster | null;
}

export interface Muster {
  plan: Plan;
  ways: XZ[][];
  roll(i: number, d: Driver, dt: number, bodies: Body[]): boolean;
}

export const FIRST = [0, 0, 0, 14, 10, 8], AGAIN = [0, 0, 0, 42, 34, 28];
export const FLAT = 7, FLAT_TOP = 13;

const SAY: Record<Layout, string[]> = {
  funnel: ['Roadblock set on {w}. Cones are out.', 'We have {w} closed down to one lane.'],
  chicane: ['Chicane set up on {w}. {She} will have to slow for this.', 'Staggered block on {w}. Funnel {him} through.'],
  strip: ['Stop strip is down on {w}. Bring {him} to us.', 'Spikes across {w}. Push {him} our way.'],
};
const WARN: Record<Layout, string> = { funnel: 'Roadblock! Find the gap', chicane: 'Chicane ahead! Slow down', strip: 'Stop strip ahead! Avoid it' };

export class Roadblocks {
  now: Blockade | null = null;
  force: Layout | null = null;
  guide: Guide | null = null;
  private overdue = 0;
  private ctx: Ctx;
  private h: BlockHost;
  private rng: () => number;
  private kit: Kit | null = null;
  private makeKit: () => Kit;
  private wait = 0;
  private age = 0;
  private last: Layout | null = null;
  private held = new Map<Guard, Watch>();
  private flat: { v: Vehicle; t: number; smoke: FxEmitter[]; puff: number } | null = null;
  private jolt: Jolt | null = null;
  private taught = new Set<string>();
  private n = 0;
  private ground = (x: number, z: number, y?: number) => this.h.groundY(x, z, y ?? this.now?.y);

  constructor(ctx: Ctx, h: BlockHost, makeKit: () => Kit) {
    this.ctx = ctx; this.h = h; this.makeKit = makeKit; this.rng = ctx.rng('police-roadblocks');
  }

  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }

  update(dt: number) {
    const h = this.h, L = h.wanted.level;
    if (!L && !this.now && !this.flat && !this.age) return;
    if (!L) { this.age = 0; this.wait = 0; this.overdue = 0; this.mend(); this.jolt = null; }
    else {
      h.blockT = 99;
      this.age += dt;
      if (this.jolt && (this.jolt.v !== this.P.vehicle || !this.jolt.step(dt, false))) this.jolt = null;
      if (this.flat) this.limp(dt);
      if (!this.now && RESPONSE[L].roadblock && this.age > FIRST[L] && (this.wait -= dt) <= 0) {
        this.wait = this.guide ? 1 : 2;
        if (this.guide) this.overdue += 1;
        if (this.guide ? h.seen && !h.wanted.searching && h.wanted.fatigue < 0.8 && h.tac.evasion.off < 0 && this.guide.due(this.overdue) && h.spawnBlock()
          : (h.seen || h.tac.clinging) && !h.wanted.searching && h.wanted.fatigue < 0.8 && h.tac.evasion.off < 0 && h.spawnBlock()) { this.overdue = 0; this.announce(); }
      }
    }
    if (this.now) this.watch(this.now, dt);
  }


  private at(b: { site: Site }, a: number, l: number): XZ { const s = b.site; return [s.x + s.dx * a - s.dz * l, s.z + s.dz * a + s.dx * l]; }
  private local(b: { site: Site }, x: number, z: number): [number, number] { const s = b.site, ox = x - s.x, oz = z - s.z; return [ox * s.dx + oz * s.dz, -ox * s.dz + oz * s.dx]; }

  private room(site: Site): Room {
    const b = { site }, half = site.width / 2, R = { ...site.room };
    const cut = (x: number, z: number, w: number, len: number) => {
      const [a, l] = this.local(b, x, z);
      if (a < -28 - len || a > 36 + len || Math.abs(l) > half + w) return;
      if (l > 0) R.hi = Math.min(R.hi, l - w - 0.2); else R.lo = Math.max(R.lo, l + w + 0.2);
    };
    for (const v of this.S.vehicles.near(site.x, site.z, 50)) if (v.driver === 'none' && v.size.x > 1) cut(v.position.x, v.position.z, v.size.x / 2, v.size.z / 2);
    for (const f of this.S.world?.footprintsNear?.(site.x, site.z, 45) ?? []) cut(f.x, f.z, Math.min(f.w, f.d) / 2, Math.max(f.w, f.d) / 2);
    return R;
  }

  set(): boolean {
    const h = this.h, p = this.P, v = p.mode === 'drive' ? p.vehicle : null, L = h.wanted.level;
    if (this.now || !v || v.size.x < 1.2 || h.indoors || onMission(this.S.activities)) return false;
    const sp = Math.hypot(p.velocity.x, p.velocity.z);
    if (sp < 9) return false;
    const { x, z } = p.position, from = h.roads.snap(x, z, 15, (e) => isStreet(e.road));
    if (!from) return false;
    const al = (from.dx * p.velocity.x + from.dz * p.velocity.z) / sp;
    if (Math.abs(al) < 0.8) return false;
    const led = this.guide && !this.force ? this.guide.aim(from, al > 0, sp) : null;
    const W = led?.way ?? wayAhead(h.roads, from, al > 0, 380), V = this.S.vehicles, rail = this.S.world?.railClearance;
    const list = sites(W, x, z, sp, {
      seen: (px, pz) => h.inView(px, pz),
      usable: (px, pz, dx, dz, half) => h.obs.inBounds(px, pz, 30) && !(rail?.near(px, pz, 45)) && V.canSpawn?.('police', px, pz, yawFromDir(dx, dz)) !== false
        && !V.near(px, pz, 30).some((o) => o.owner === 'police' || o.owner === 'transit' || o.kind === 'bus')
        && h.obs.free(px - dz * (half - 1), pz + dx * (half - 1), 0.8) && h.obs.free(px + dz * (half - 1), pz - dx * (half - 1), 0.8),
      hemmed: (px, pz, dx, dz, half) => {
        let k = 0;
        for (const s of [-1, 1]) if (!h.obs.clear(px, pz, px - dz * s * (half + 9), pz + dx * s * (half + 9), 1, true)) k += 0.5;
        return k;
      },
    }, led ? 6 : 4, led?.how);
    let musters = 0;
    const how = led?.how, wait = how?.patience ?? 0, order: [Site, boolean][] = [];
    if (how && this.guide?.muster) {
      const open = list.filter((o) => !o.hidden), far = open.filter((o) => dist(o.x, o.z, x, z) >= (how.far ?? Infinity));
      for (const o of list) if (o.hidden) order.push([o, false]);
      const full = far.map((o): [Site, boolean] => [o, false]), drive = open.map((o): [Site, boolean] => [o, true]);
      if (this.overdue >= wait) order.push(...(how.drive ? drive : full));
      if (this.overdue >= wait + 4) order.push(...(how.drive ? full : drive));
    } else for (const o of list) order.push([o, false]);
    for (const [site, drive] of order) {
      const R = this.room(site), width = R.hi - R.lo;
      if (width < needs('funnel') - 0.4) continue;
      if (drive) {
        if (musters++ >= 3) continue;
        const lane = -(x - from.x) * (from.dz * Math.sign(al)) + (z - from.z) * (from.dx * Math.sign(al));
        const M = this.guide!.muster!(site, W, R, lane > 0.3 ? -1 : 1, sp);
        if (M && this.build(site, W, M.plan, M)) return true;
        continue;
      }
      const kind = this.force ?? choose(L, width, this.rng(), site.long, site.detour, this.last, this.age);
      const mine = -(x - from.x) * (from.dz * Math.sign(al)) + (z - from.z) * (from.dx * Math.sign(al));
      const side = this.rng() < 0.75 ? (mine > 0.3 ? -1 : 1) : (mine > 0.3 ? 1 : -1);
      const plan = layout(kind, R, side, L, h.q.cars <= 3 ? 2 : 3);
      if (this.build(site, W, plan)) return true;
    }
    return false;
  }

  private build(site: Site, way: Way, plan: Plan, M?: Muster) {
    const h = this.h, y = h.groundY(site.x, site.z), yaw = yawFromDir(site.dx, site.dz);
    const b: Blockade = { kind: plan.kind, plan, site, way, y, cars: [], guards: [], t: 0, s: 0, stray: 0, warned: false, over: -1, passed: false, crashed: false, spiked: false, knocked: 0, slow: 0, was: -999 };
    for (const a of [plan.from, plan.to]) { const [px, pz] = this.at(b, a, 0); if (Math.abs(h.groundY(px, pz, y) - y) > 3) return false; }
    if (M) {
      b.muster = M; b.rolling = new Map();
      for (const [i, pts] of M.ways.entries()) {
        const [px, pz] = pts[0], [qx, qz] = pts[1], car = h.makeCar(px, pz, yawFromDir(qx - px, qz - pz), 'block');
        if (!car) continue;
        h.enlist(car); car.mode = 'block'; car.crew = 1; car.goal = [site.dx, site.dz]; car.v.lights = true;
        car.d.setPath(pts); car.d.speed = i ? 8 : 14; car.d.bite = 20;
        b.cars.push(car); b.rolling.set(car, i);
      }
    } else for (const a of [-25, -5, 15, 35]) { const [px, pz] = this.at(b, a, 0); this.S.traffic?.clear?.(px, pz, 22); }
    if (!M) for (const c of plan.cars) {
      const [px, pz] = this.at(b, c.a, c.l), car = h.makeCar(px, pz, wrapAngle(yaw + c.turn), 'block');
      if (!car) continue;
      h.enlist(car); car.mode = 'block'; car.crew = 1; car.goal = [site.dx, site.dz]; car.v.lights = true;
      b.cars.push(car);
    }
    if (!b.cars.length) return false;
    this.now = b; this.last = plan.kind;
    const kit = (this.kit ??= this.makeKit());
    kit.clear();
    for (const q of plan.props) {
      const [px, pz] = this.at(b, q.a, q.l);
      kit.add(q.kind, px, h.groundY(px, pz, y), pz, yaw + q.turn + (q.kind === 'flare' ? this.rng() * 3 : 0), q.len ? q.len / BARRIER : 1);
    }
    if (plan.strip) {
      const [ax, az] = this.at(b, plan.strip.a, plan.strip.lo), [bx, bz] = this.at(b, plan.strip.a, plan.strip.hi);
      kit.lay(ax, az, bx, bz, (px, pz) => h.groundY(px, pz, y));
    }
    const me = this.P.position;
    for (const o of h.cops.slice()) {
      if (h.cops.length < h.q.cops - 1) break;
      if ((o.state === 'leave' || o.state === 'return') && dist(o.position.x, o.position.z, me.x, me.z) > 80 && !h.inView(o.position.x, o.position.z)) h.dropCop(o);
    }
    if (!M) this.man(b);
    b.off = this.S.hud?.addMarker({ id: 'police:roadblock', at: [site.x, site.z], kind: 'roadblock', icon: 'shield', color: '#ff5a3c', label: plan.strip ? 'Roadblock with stop strip' : 'Roadblock' });
    return true;
  }

  private man(b: Blockade) {
    const h = this.h, { site, plan, y } = b, yaw = yawFromDir(site.dx, site.dz);
    for (const q of plan.posts) {
      if (h.cops.length >= h.q.cops + (b.guards.length ? 0 : 1)) break;
      const [px, pz] = this.at(b, q.a, q.l), car = b.cars[Math.min(q.car, b.cars.length - 1)];
      if (!h.obs.free(px, pz, 0.4)) continue;
      let [tx, tz] = this.at(b, q.a + 1, q.l + Math.sign(q.tl - q.l) * 1.5);
      for (const k of [1, 0.75, 0.5]) {
        const [ux, uz] = this.at(b, q.a + (q.ta - q.a) * k, q.l + (q.tl - q.l) * k);
        if (this.open(px, pz, ux, uz, y)) { tx = ux; tz = uz; break; }
      }
      const c = h.makeCop(px, pz, yaw + Math.PI, 'chase', car);
      c.wait = 1;
      const w: Watch = { c, car, x: px, z: pz, tx, tz, wave: q.wave, dive: -1, fx: px, fz: pz, dived: false, gesture: this.rng() * 2 };
      b.guards.push(w); this.held.set(c, w);
    }
  }

  private open(ax: number, az: number, bx: number, bz: number, y: number) {
    const o = this.h.obs, l = dist(ax, az, bx, bz) || 1;
    if (!o.free(bx, bz, 0.6) || !o.clear(ax, az, bx, bz, 0.5, true) || o.walledOff(bx, bz, ax, az)) return false;
    const hit = this.ctx.physics?.raycast({ x: ax, y: y + 0.9, z: az }, { x: (bx - ax) / l, y: 0, z: (bz - az) / l }, l, GROUP.static | GROUP.prop);
    return !hit || Math.abs(hit.normal.y) > 0.6;
  }

  announce() {
    const b = this.now;
    if (!b) return false;
    const w = shortStreet(this.S.world?.streetName?.(b.site.x, b.site.z) ?? b.site.edge.road.name) || 'the road ahead';
    const lines = b.muster ? ['Units moving to shut {w}. Swing across the lanes!', 'Throwing up a roadblock on {w}. Get your cars across!'] : SAY[b.kind];
    this.h.say('Dispatch', lines[this.n++ % lines.length].replace('{w}', w), true);
    this.S.hud?.toast(b.kind === 'strip' ? 'Roadblock with a stop strip ahead' : 'Roadblock ahead', 2.5);
    return true;
  }


  private watch(b: Blockade, dt: number) {
    const h = this.h, p = this.P, { x, z } = p.position, v = p.mode === 'drive' ? p.vehicle : null, sp = Math.hypot(p.velocity.x, p.velocity.z);
    b.t += dt;
    this.kit?.step(dt, this.ground);
    const [a, l] = this.local(b, x, z), d = Math.hypot(a, l), L = h.wanted.level;
    b.cars = b.cars.filter((c) => h.cars.includes(c) && c.mode === 'block');
    if (b.over >= 0) {
      b.over += dt;
      if (b.over > 1 && ((d > 60 && !h.inView(b.site.x, b.site.z)) || d > 220 || (b.over > 25 && d > 40))) this.drop();
      return;
    }
    if (!L || !b.cars.length) { this.end(b, false); return; }
    const pr = b.way.path.project(x, z, b.s, 120);
    if (pr.d < 20) b.s = Math.max(b.s, pr.s);
    const q = b.way.path.at(b.s), left = b.site.s - b.s;
    const off = pr.d > 26 || (sp > 6 && (p.velocity.x * q.dx + p.velocity.z * q.dz) / sp < -0.5);
    b.stray = off ? b.stray + dt : 0;
    const hidden = !h.inView(b.site.x, b.site.z) && !(b.muster && b.cars.some((c) => h.inView(c.d.x, c.d.z)));
    if (b.stray > 1.2 && d > 70) {
      if (this.guide) {
        if (b.stray < 2 && !b.dodged) return;
        if (!b.dodged) { b.dodged = true; this.guide.dodged(b); }
        if (hidden) { this.fold(b); this.wait = this.guide.retry(L); return; }
        if (b.stray > 6) this.end(b, false);
        return;
      }
      if (hidden || d > 200) { const early = !b.warned; this.fold(b); this.wait = early ? 6 : AGAIN[L] * 0.5; return; }
      if (b.stray > 6) { this.end(b, false); return; }
    }
    if (b.t > 45 || (h.wanted.searching && h.wanted.unseen > 8 && hidden)) { if (hidden) { this.fold(b); this.wait = this.guide ? this.guide.retry(L) : 8; } else this.end(b, false); return; }

    if (!b.warned && v && left < Math.max(110, sp * 5) && !off) {
      b.warned = true;
      this.S.audio?.play('siren_chirp', { at: b.cars[0].v.position, volume: 0.9 });
      this.S.feedback?.cue?.('warn', { strength: 0.6, skip: ['sound'] });
      if (!this.taught.has(b.kind)) {
        this.taught.add(b.kind);
        this.S.hud?.toast(b.kind === 'strip' ? 'Stop strip across the gap. Turn off early or squeeze past it' : b.kind === 'chicane' ? 'Ease off and weave through the chicane' : 'Thread the gap in the roadblock, or turn off before it', 3.5);
      }
    }
    if (b.warned && !b.passed && !off && v && !h.wanted.searching && a < b.plan.to) h.tac.status.warn ??= WARN[b.kind];

    if (v && d < 60) {
      for (const c of b.cars) if (c.v.kinematic === false || c.d.shoved) b.crashed = true;
      this.bump(b, v, sp);
      const S = b.plan.strip;
      if (S && !b.spiked && b.was < S.a && a >= S.a && l > S.lo - v.size.x * 0.35 && l < S.hi + v.size.x * 0.35) this.spike(b, v);
    }
    b.was = a;

    b.slow = sp < 5 && d < 40 ? b.slow + dt : 0;
    if ((b.slow > 0.8 || (!v && d < 45)) && this.held.size) {
      for (const w of b.guards) this.release(w, 'chase');
      h.say('Officer', 'Out of the car! Hands where I can see them!', true);
    }
    if (!b.passed && a > b.plan.to - 4 && Math.abs(l) < 25) {
      b.passed = true;
      if (v && !b.crashed && !b.spiked && !b.knocked) {
        h.tac.evasion.gain(L, 1.5);
        this.S.feedback?.cue?.('near_miss', { strength: 0.8 });
        this.S.hud?.toast('Threaded the roadblock!', 2.2);
        h.say(callsign(b.cars[0].v.id), '{She} slipped right through the gap!', true);
      } else if (!b.spiked) h.say(callsign(b.cars[0].v.id), '{She} smashed through the roadblock!', true);
    }
    if (b.passed && a > b.plan.to + 12) this.end(b, true);
  }

  private bump(b: Blockade, v: Vehicle, sp: number) {
    const kit = this.kit, p = this.P;
    if (!kit || sp < 1.5) return;
    const [fx, fz] = yawForward(v.yaw), hw = v.size.x / 2, hl = v.size.z / 2;
    for (const o of kit.list) {
      if (o.hit || o.kind === 'flare') continue;
      const ox = o.x - v.position.x, oz = o.z - v.position.z;
      if (Math.abs(ox) > 8 || Math.abs(oz) > 8) continue;
      const S = SIZE[o.kind], [gx, gz] = yawForward(o.yaw), c = Math.abs(gx * fx + gz * fz), s = Math.sqrt(Math.max(0, 1 - c * c));
      const w = S.hw * o.sx, al = ox * fx + oz * fz, lat = -ox * fz + oz * fx;
      if (Math.abs(al) > hl + c * S.hd + s * w || Math.abs(lat) > hw + c * w + s * S.hd) continue;
      kit.knock(o, p.velocity.x, p.velocity.z, this.rng());
      const at = { x: o.x, y: o.y + 0.6, z: o.z };
      if (o.kind === 'cone') { this.S.audio?.play('impact_plastic', { at, volume: 0.7 }); continue; }
      b.knocked++;
      this.S.audio?.play(o.kind === 'barrier' ? 'wood_break' : 'hit_hollow', { at, volume: 0.9 });
      this.S.fx?.burst('debris', at, { count: 10, velocity: p.velocity, color: o.kind === 'barrier' ? '#e8e8e8' : '#ff5a0a' });
      if (b.knocked <= 2) {
        this.jolt = new Jolt(v, 1, 0, o.kind === 'barrier' ? 0.22 : 0.12);
        p.shake?.(0.3); this.ctx.input?.rumble?.(0.5, 200);
        this.h.tac.evasion.shaken(1);
      }
    }
  }

  private spike(b: Blockade, v: Vehicle) {
    b.spiked = true;
    this.kit?.lift();
    this.mend();
    const p = this.P, S = this.S;
    this.jolt = new Jolt(v, 1, 0, 0.25);
    S.audio?.play('backfire', { at: v.position, volume: 1 });
    S.audio?.play('screech', { at: v.position, volume: 0.7 });
    S.fx?.burst('sparks', { x: v.position.x, y: v.position.y + 0.3, z: v.position.z }, { count: 16, velocity: p.velocity });
    p.shake?.(0.5); this.ctx.input?.rumble?.(0.8, 350);
    this.h.tac.evasion.shaken(2);
    S.hud?.toast('Tyres shredded! You are slowed for a few seconds', 3);
    this.h.say(callsign(b.cars[0].v.id), 'Good hit on the strip! {His} tyres are gone.', true);
    const smoke: FxEmitter[] = [];
    for (const s of [-1, 1]) {
      const e = S.fx?.emit('smoke', () => { const [fx, fz] = yawForward(v.yaw); return { x: v.position.x - fz * s * v.size.x * 0.45 - fx * v.size.z * 0.3, y: v.position.y + 0.3, z: v.position.z + fx * s * v.size.x * 0.45 - fz * v.size.z * 0.3 }; }, { rate: 10, scale: 0.6, duration: FLAT });
      if (e) smoke.push(e);
    }
    this.flat = { v, t: 0, smoke, puff: 0 };
  }

  private limp(dt: number) {
    const F = this.flat!, v = F.v, body = v.body;
    F.t += dt;
    if (F.t > FLAT || this.P.vehicle !== v || !body || !body.isValid()) { this.mend(); return; }
    if (!this.h.wanted.searching) this.h.tac.status.warn ??= `Flat tyres ${Math.ceil(FLAT - F.t)}s`;
    if (v.handling?.airborne) return;
    const l = body.linvel(), sp = Math.hypot(l.x, l.z), top = FLAT_TOP + Math.max(0, F.t - (FLAT - 2)) * 6;
    if (sp > top) {
      const k = Math.max(top, sp - 14 * dt) / sp;
      body.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
    }
    if ((F.puff -= dt) <= 0 && sp > 5) {
      F.puff = 0.35;
      const [fx, fz] = yawForward(v.yaw), s = Math.floor(F.t * 3) % 2 ? 1 : -1;
      this.S.fx?.burst('sparks', { x: v.position.x - fz * s * v.size.x * 0.45, y: v.position.y + 0.15, z: v.position.z + fx * s * v.size.x * 0.45 }, { count: 4, velocity: this.P.velocity });
    }
  }

  private mend() { if (this.flat) for (const e of this.flat.smoke) e.stop(); this.flat = null; }


  reach(c: BlockCar) { return this.now && this.now.over < 0 && this.now.cars.includes(c) ? 450 : 260; }

  hold(c: BlockCar, dt: number) {
    if (!this.now || this.now.over >= 0 || !this.now.cars.includes(c)) return false;
    const b = this.now, i = b.rolling?.get(c);
    if (i !== undefined && b.muster) {
      const mates = b.cars, others = (this.h.bodies?.(c, true) ?? []).filter((o) => !mates.some((m) => m.d.x === o.x && m.d.z === o.z));
      if (b.muster.roll(i, c.d, dt, others)) {
        b.rolling!.delete(c);
        if (i === 0 && dist(c.d.x, c.d.z, b.site.x, b.site.z) < 12) {
          const q = b.plan.posts[0];
          if (q) { const [a, l] = this.local(b, c.d.x, c.d.z); q.ta += a + 4 - q.a; q.tl += l - q.l; q.a = a + 4; q.l = l; this.man(b); }
        }
      }
      return true;
    }
    c.d.halt(dt);
    return true;
  }

  private release(w: Watch, state: Guard['state']) {
    if (!this.held.delete(w.c)) return;
    const c = w.c;
    c.ch.oneShot?.(null);
    if (c.state === 'down') return;
    c.state = state; c.path = null; c.repath = 0; c.wait = 0; c.speed = 0; c.stuck = 0; c.age = Math.max(c.age, 2);
  }

  guard(c: Guard, dt: number) {
    if (!this.held.size) return false;
    const w = this.held.get(c);
    if (!w) return false;
    const h = this.h, p = this.P, o = c.position;
    if (c.state === 'down' || !h.wanted.level) { this.held.delete(c); c.wait = 0; c.ch.oneShot?.(null); return false; }
    c.state = 'chase';
    const dx = p.position.x - o.x, dz = p.position.z - o.z, d = Math.hypot(dx, dz);
    c.stuck = 0; c.speed = 0; c.wait = 1;
    let lift = 0;
    if (!w.dived && p.mode === 'drive' && p.vehicle) {
      const vx = p.velocity.x, vz = p.velocity.z, sp = Math.hypot(vx, vz);
      if (sp > 5) {
        const al = -(dx * vx + dz * vz) / sp, lat = Math.abs((dx * vz - dz * vx) / sp), ttc = al / sp;
        if (al > -2 && ((ttc < 1.3 && lat < (w.wave ? 6 : 3.5)) || (w.wave && ttc < 1.6))) {
          w.dived = true; w.dive = 0; w.fx = o.x; w.fz = o.z;
          c.yaw = yawFromDir(w.tx - o.x, w.tz - o.z);
          h.anim(c, 'idle');
          c.ch.oneShot?.('roll', { seconds: 0.85, upper: false });
          this.S.audio?.play('jump', { at: o, volume: 0.6 });
        }
      }
    }
    if (w.dive >= 0) {
      w.dive += dt;
      const u = Math.min(1, w.dive / 0.7), k = 1 - (1 - u) * (1 - u), nx = w.fx + (w.tx - w.fx) * k, nz = w.fz + (w.tz - w.fz) * k;
      o.set(nx, h.groundY(nx, nz, o.y), nz);
      lift = Math.sin(Math.PI * u) * 0.2;
      if (w.dive > 1) w.dive = -1;
    } else {
      c.yaw = wrapAngle(c.yaw + clamp(wrapAngle(yawFromDir(dx, dz) - c.yaw), -6 * dt, 6 * dt));
      if (w.wave && !w.dived && d < 130) h.anim(c, 'wave');
      else {
        h.anim(c, w.dived ? 'angry' : 'idle');
        if (!w.dived && d < 120 && (w.gesture -= dt) <= 0) { w.gesture = 3 + this.rng() * 2; c.ch.oneShot?.('point', { seconds: 1.4 }); }
      }
    }
    c.anchor = [o.x, o.z]; c.anchorT = 0;
    c.ch.object.position.set(o.x, o.y + lift, o.z); c.ch.object.rotation.y = c.yaw;
    if (d < 160) c.ch.update(dt);
    return true;
  }

  private end(b: Blockade, chase: boolean) {
    const h = this.h, L = h.wanted.level;
    b.over = 0; b.off?.(); b.off = undefined;
    this.wait = AGAIN[L] ?? 0;
    for (const w of b.guards) this.release(w, h.cars.includes(w.car) ? 'return' : L ? 'chase' : 'leave');
    let joined = false;
    for (const c of b.cars) {
      if (b.rolling?.has(c)) c.d.setPath([]);
      c.repath = 0; c.age = 0; c.crew = Math.max(1, c.crew);
      const pack = h.cars.filter((o) => o.mode === 'chase' || o.mode === 'search');
      let room = pack.length < Math.min(RESPONSE[L].cars, h.q.cars);
      if (chase && L && !joined && !room) {
        const { x, z } = this.P.position, far = pack.filter((o) => o.mode === 'chase' && dist(o.d.x, o.d.z, x, z) > 120 && !h.inView(o.d.x, o.d.z))[0];
        if (far) { h.dropCar(far, true); room = true; }
      }
      if (chase && L && room && !joined) {
        joined = true;
        for (const o of h.cops) if (o.car === c) { o.car = null; if (o.state === 'return') { o.state = 'chase'; o.repath = 0; } }
        c.mode = h.wanted.searching ? 'search' : 'chase'; c.rank = 1; c.goal = h.known;
      } else { c.mode = 'leave'; c.v.siren = false; c.repath = 4; }
    }
  }

  private fold(b: Blockade) {
    for (const w of b.guards) { this.held.delete(w.c); this.h.dropCop(w.c); }
    for (const c of b.cars) this.h.dropCar(c, true);
    this.drop();
  }

  private drop() {
    const b = this.now;
    if (!b) return;
    for (const w of b.guards) this.release(w, this.h.wanted.level ? 'chase' : 'leave');
    b.off?.(); this.kit?.clear(); this.now = null; this.held.clear();
  }

  obstacles() {
    const b = this.now, out: { x: number; z: number; w: number; soft: boolean }[] = [];
    if (!b || b.over >= 0) return out;
    for (const o of this.kit?.list ?? []) if (!o.hit && (o.kind === 'barrier' || o.kind === 'drum')) out.push({ x: o.x, z: o.z, w: SIZE[o.kind].hw * o.sx, soft: false });
    const S = b.plan.strip;
    if (S && !b.spiked) { const [x, z] = this.at(b, S.a, (S.lo + S.hi) / 2); out.push({ x, z, w: (S.hi - S.lo) / 2, soft: true }); }
    return out;
  }

  draw(g: Lights) {
    const b = this.now, kit = this.kit;
    if (!b || !kit) return;
    const cam = this.ctx.camera, t = this.ctx.time, night = this.S.env?.night ?? 0;
    if (dist(cam.position.x, cam.position.z, b.site.x, b.site.z) > 400) return;
    const S = b.plan.strip;
    if (S && !b.spiked && b.over < 0 && (t * 2.5) % 1 < 0.6) for (let i = 0; i < 3; i++) {
      const [x, z] = this.at(b, S.a, S.lo + ((S.hi - S.lo) * (i + 0.5)) / 3);
      g.addHalo(cam, x, b.y + 0.35, z, 1.1, 1, 0.75, 0.1, 1);
    }
    let i = 0;
    const halo = roadFlares(this.ctx, kit, kit.list) ? 0.55 : 1;
    for (const o of kit.list) {
      i++;
      if (o.kind === 'flare') {
        const k = 0.8 + 0.2 * Math.sin(t * 23 + i * 7) * Math.sin(t * 9 + i);
        g.addHalo(cam, o.x, o.y + 0.2, o.z, halo, 1, 0.16, 0.1, k);
        if (night > 0.2) tap.to?.flare(i, o.x, o.y, o.z, night * k);
        if (night > 0.2) g.addPool(o.x, o.y, o.z, 6, 1, 0.1, 0.06, 0.35 * night * k);
      } else if (!o.hit && o.kind === 'barrier' && (t * 1.5 + i * 0.5) % 1 < 0.5) {
        const [fx, fz] = yawForward(o.yaw), s = (i % 2 ? 0.95 : -0.95) * o.sx;
        g.addHalo(cam, o.x - fz * s, o.y + 1.34, o.z + fx * s, 0.9, 1, 0.6, 0.05, 0.9);
      } else if (!o.hit && o.kind === 'drum' && (t * 2) % 1 < 0.5) g.addHalo(cam, o.x, o.y + 1.12, o.z, 1.1, 1, 0.6, 0.05, 1);
    }
  }
}
