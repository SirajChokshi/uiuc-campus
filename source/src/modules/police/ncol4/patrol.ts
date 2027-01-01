import type { Appearance } from '../../characters/api.ts';
import { shownBy, suspectGender } from '../people-cops/persona.ts';
import { sayAs } from '../people-cops/speakers.ts';

import type { XZ } from '../../../core/data.ts';
import { tipKey } from '../keys-drive/tips.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { borrowed } from '../../../core/peaceful-borrow/borrow.ts';
import { ridersOpenBike } from '../peaceful-borrow/borrow.ts';
import type { RideFit } from '../../characters/api.ts';
import type { CueName } from '../../feedback/api.ts';
import type { RideState, Vehicle } from '../../vehicles/api.ts';
import type { ChaseOptions, ChaseStatus, Crime } from '../api.ts';
import type { Body } from '../driver.ts';
import { clamp, dist, Path, smooth, type Snap } from '../nav.ts';
import { Held } from '../people-rides/held.ts';
import type { Cruiser, Host, Officer } from '../tactics/host.ts';
import type { Radio, Scene, Topic } from '../tactics/radio.ts';
import { RESPONSE } from '../wanted.ts';
import { ARM, Collar, CRAWL, riderLine } from './collar.ts';
import { LINES, type Line } from './lines.ts';
import { Grab, HEAT, lost, Slip, stationSpeed, topSpeed, TRICKS, turnRate, type Reach, type Trick } from './rules.ts';
import { onMission } from '../people-soak/mission.ts';

const MODEL = 'veh_bike_mountain', PAINT = '#1b2f5e';

interface Desk extends Host {
  routeTo?(c: Cruiser, tx: number, tz: number, offroad: boolean): boolean;
  followTrail?(c: Cruiser): boolean;
  park?(c: Cruiser): void;
  glows?: { end(): void; addHalo(cam: Ctx['camera'], x: number, y: number, z: number, size: number, r: number, g: number, b: number, k: number): void };
}
interface Gauge { way: string; fill: number; thrown: boolean; move: string; gain: number; moveAt: number; opening: number; mark: number; worn: number }
interface Pursuit {
  status: ChaseStatus & { gauge?: Gauge };
  opts: ChaseOptions; clinging: boolean; pinned: boolean; cover: number;
  blind: number; shaken: boolean; hushed: boolean; spokeAt: number; age: number;
  feet: { busy(c: Officer): boolean };
  radio?: Radio; wasVehicle?: Vehicle | null;
  dropTrail(): void;
  start(): void; reset(): void; busted(): void; update(dt: number): void; track(dt: number): void;
  carry(c: Officer, dt: number): boolean;
  grip(fill: number): number;
  sight(range: number): number;
  voice(kind: 'spot' | 'found' | 'lost' | 'chase'): boolean;
}
type Frame = Vehicle & { roll?: number; model?: { fit?: RideFit; surface?: readonly number[] } };

export interface Rider {
  c: Officer; v: Frame; on: boolean;
  x: number; y: number; z: number; yaw: number; speed: number;
  path: Path | null; s: number; goal: XZ; repath: number; trailing: boolean;
  side: number; rank: number;
  wobble: number; over: number;
  front: boolean;
  swerve: number; feel: number; blocked: number;
  still: number; afoot: number; mark: XZ; markT: number; idle: number;
  fit: unknown; wob: number; detour: number;
}

export const twoWheels = (v: Vehicle | null | undefined): v is Vehicle => !!v && (v.kind === 'bike' || v.kind === 'scooter');

export class BikePatrol {
  readonly riders: Rider[] = [];
  private by = new Map<Officer, Rider>();
  readonly slip = new Slip();
  readonly grab: Grab<Rider>;
  readonly collar = new Collar();
  readonly held = new Held<Officer>();
  private rides = new Map<string, string>();
  readonly tally = { sent: 0, grabs: 0, hits: 0, misses: 0, shaken: 0, tired: 0 };
  hot = 0;
  breath = 0;
  private nextBreath = 0;
  private covert = 0;
  private hold = 1;
  private dark = 0;
  private nextSend = 0;
  private trail: XZ[] = [];
  private fx = 0; private fz = -1; private speed = 0;
  private me: Vehicle | null = null;
  private ride: Readonly<RideState> | null = null;
  private chaser: Rider | null = null;
  private close = 0;
  private drag = 0;
  private up = 99;
  private spilled = false;
  private budget = 0;
  private said = new Map<Line, number>();
  private taught = new Set<string>();
  private credit: { move: string; gain: number; at: number } | null = null;
  private loaded: 'no' | 'loading' | 'yes' = 'no';
  private rng: () => number;
  private ctx: Ctx; private h: Desk; private T: Pursuit;
  private o = { x: 0, y: 0, z: 0 }; private dir = { x: 0, y: 0, z: 0 };
  private seat = 0.9;

  constructor(T: Pursuit, ctx: Ctx, h: Desk) {
    this.T = T; this.ctx = ctx; this.h = h;
    this.rng = ctx.rng('police-bikes');
    this.grab = new Grab<Rider>({ wind: (r) => this.wind(r), hit: (r) => this.hit(r), miss: (r) => this.miss(r) });
  }

  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }
  private get W() { return this.h.wanted; }
  private get L() { return this.W.level; }
  private get quarry() { const p = this.P; return p.mode === 'drive' && twoWheels(p.vehicle) && !this.h.indoors && !onMission(this.S.activities) ? p.vehicle : null; }
  get active() { return !!this.me && this.L > 0; }
  private get holding() { const o = this.T.opts; return !!o.locked || this.T.age < (o.minSeconds ?? 0); }
  private get live() { const h = this.h, w = this.W; return !w.searching && !w.gaveUp && (h.seen || this.T.clinging || (h.everSeen && !h.lostTrail && w.unseen < w.memory)); }

  start() {
    const ev = this.ctx.events;
    ev.on('vehicle:hop', ({ vehicle }) => { if (vehicle === this.me && this.earning && !this.grab.now && this.nearest() < 20) this.earn(this.slip.gain('hop', this.L)); });
    ev.on('vehicle:weave', ({ vehicle }) => { if (vehicle === this.me && this.earning) this.earn(this.slip.gain('weave', this.L)); });
    ev.on('vehicle:fall', ({ vehicle, up }) => {
      if (vehicle !== this.me) return;
      if (up) { this.up = 0; this.drag = 0; this.collar.reset(); return; }
      this.spilled = false;
      this.slip.score *= 0.5; this.slip.settle = 3;
      if (this.grab.coming) this.grab.cancel();
    });
  }

  reset() {
    this.slip.reset(); this.grab.reset(); this.collar.reset(); this.held.reset(); this.rides.clear();
    this.up = 99; this.spilled = false; this.hot = this.breath = this.nextBreath = this.covert = this.dark = this.close = this.drag = 0;
    this.hold = 1; this.nextSend = this.ctx.time + 0.5; this.trail = []; this.me = null; this.ride = null; this.chaser = null; this.credit = null;
    for (const r of this.riders) { r.path = null; r.repath = 0; r.wobble = r.over = 0; r.front = false; }
  }

  dismountAll() { for (const r of this.riders) if (r.on) this.dismount(r); }


  private say(k: Line, gap = 10, urgent = true, who = 'Officer') {
    const now = this.ctx.time, T = this.T;
    if (now - (this.said.get(k) ?? -99) < gap || (urgent ? now - T.spokeAt < 2 : this.h.talkT > 0)) return false;
    this.said.set(k, now); T.spokeAt = now;
    const l = LINES[k];
    const by = this.riders.find((q) => q.c.sees) ?? this.riders[0];
    sayAs(this.h, by?.c, () => this.h.say(who, l[Math.floor(this.rng() * l.length)], true));
    this.h.talkT = 8 + this.rng() * 5;
    return true;
  }
  private toast(t: string, s = 3) { this.S.hud?.toast(t, s); }
  private teach(k: string, t: string, s = 4) { if (this.taught.has(k)) return false; this.taught.add(k); this.toast(t, s); return true; }
  private cue(n: CueName, k: number, pitch?: number) {
    if (this.S.feedback?.cue) this.S.feedback.cue(n, { strength: k, pitch, skip: n === 'warn' ? ['sound'] : undefined });
    else this.ctx.input.rumble?.(k * 0.5, 150);
  }
  private sound(n: string, r: Rider | null, volume = 0.8, pitch = 1) { this.S.audio?.play(n, r ? { at: r.c.position, volume, pitch } : { volume, pitch }); }
  private get canHop() { return this.ride?.kind !== 'moped'; }

  voice(kind: 'spot' | 'found' | 'lost' | 'chase', stock: () => boolean): boolean {
    if (!this.active || !this.riders.length) {
      const done = stock();
      if (done || !this.quarry || !this.L || !this.T.radio) return done;
      const topic: Record<typeof kind, Topic> = { spot: 'footVisual', found: 'foundFoot', lost: 'lost', chase: 'foot' };
      const line = this.line(topic[kind], { look: '', level: this.L });
      if (!line) return false;
      this.T.spokeAt = this.ctx.time;
      this.h.say(kind === 'lost' ? 'Dispatch' : 'Officer', line, kind !== 'chase');
      return true;
    }
    switch (kind) {
      case 'spot': {
        stock();
        const r = this.riders.find((q) => q.c.sees) ?? this.riders[0];
        this.T.spokeAt = -9; this.say('spot', 5);
        this.sound('siren_blip', r, 0.6, 1.3);
        return true;
      }
      case 'found': {
        const was = this.T.shaken;
        const done = stock();
        this.slip.reset(was ? HEAT[this.L].carry : 0.15, this.L); this.breath = 0; this.nextBreath = HEAT[this.L].tire * 0.7; this.hold = 1;
        this.grab.rest = Math.max(this.grab.rest, 5);
        if (this.riders.some((q) => q.c.sees)) { this.T.spokeAt = -9; this.say('found', 5); return true; }
        return done;
      }
      case 'lost': {
        if (this.T.hushed) return stock();
        this.T.spokeAt = -9; this.say('lost', 5, true, 'Dispatch');
        return true;
      }
      case 'chase': this.say('chase', 12, false); return true;
      default: { const never: never = kind; void never; return false; }
    }
  }

  private note(v: Vehicle | null | undefined) {
    if (!twoWheels(v)) return '';
    const name = (v.name || v.kind).toLowerCase(), ride = /moped/.test(name) ? 'moped' : v.kind;
    this.rides.set(name, ride);
    return ride;
  }
  line(topic: Topic, s: Scene, crime?: Crime) {
    const p = this.P, now = p.mode === 'drive' ? this.note(p.vehicle) : '';
    this.note(this.T.wasVehicle);
    const ride = s.look ? this.rides.get(s.look) ?? '' : now;
    return ride ? riderLine(topic, { ...s, gender: s.gender ?? suspectGender(this.S) }, ride, this.rng, crime) : null;
  }


  private reach() {
    const { x, y, z } = this.P.position, h = this.h;
    let d = Infinity;
    for (const c of h.cops) {
      if (c.state !== 'chase' || Math.abs(c.position.y - y) > 1.8) continue;
      const e = dist(c.position.x, c.position.z, x, z);
      if (e >= d || e > ARM + 1.5) continue;
      const r = this.by.get(c);
      if (r?.on && (r.wobble > 0 || r.over > 0)) continue;
      if (h.obs.sees(c.position.x, c.position.z, x, z)) d = e;
    }
    return d;
  }

  private dawdle(dt: number, sp: number) {
    const h = this.h, w = this.W, C = this.collar;
    const able = h.everSeen && !w.searching && !w.gaveUp && !w.spent && this.slip.off < 0 && !this.ride?.fallen && this.up >= 2;
    C.update(dt, this.L, sp, able && sp < CRAWL + 1.5 ? this.reach() : Infinity, able);
    if (able && C.slow > 2.5 && h.seen && h.park) {
      const { x, y, z } = this.P.position;
      for (const c of h.cars as (Cruiser & { crew?: number; idle?: number })[])
        if (c.mode === 'chase' && c.crew && (c.idle ?? 0) > 1 && !c.cutting && Math.abs(c.v.position.y - y) < 2.5 && dist(c.d.x, c.d.z, x, z) < 25) { h.park(c); break; }
    }
  }

  private nearest() {
    const { x, z } = this.P.position;
    let d = Infinity;
    for (const r of this.riders) if (r.c.state === 'chase') d = Math.min(d, dist(r.c.position.x, r.c.position.z, x, z));
    return d;
  }
  private get earning() { const w = this.W; return this.active && this.h.everSeen && !w.searching && !w.gaveUp && !w.spent && this.hot > 2; }

  update(dt: number) {
    this.budget = 1;
    for (let i = this.riders.length - 1; i >= 0; i--) {
      const r = this.riders[i], c = r.c;
      if (!this.h.cops.includes(c) || !this.S.vehicles.all.includes(r.v) || borrowed(r.v)) { this.forget(r); continue; }
      this.ghost(r.v);
      if (r.on) {
        if (c.state === 'hold' || c.state === 'down' || c.state === 'return' || c.state === 'patrol') this.dismount(r);
      } else {
        r.afoot += dt;
        const far = dist(c.position.x, c.position.z, r.x, r.z);
        if (far > 45 && !this.shown(r.x, r.z)) this.forget(r);
      }
    }
  }

  track(dt: number) {
    const h = this.h, w = this.W, L = w.level, K = HEAT[L], v = this.quarry, p = this.P;
    if (v !== this.me) {
      if (!v) { this.keepHold(); this.grab.cancel(); this.slip.reset(); this.breath = 0; this.chaser = null; this.drag = 0; }
      else if (this.loaded === 'no') { this.loaded = 'loading'; const done = () => { this.loaded = 'yes'; }; Promise.resolve(this.S.vehicles.loadModel?.('bike', MODEL)).then(done, done); }
      this.note(v); this.collar.reset();
      this.me = v; this.trail = [];
    }
    if (this.held.by) this.held.update(dt, this.grab, p.position.x, p.position.z, (c) => h.cops.includes(c) && !w.searching && !w.gaveUp && this.holdable);
    if (!v) return;
    this.ride = this.S.vehicles.ride ?? null;
    for (const c of this.h.cars) (c as Cruiser & { flank?: boolean }).flank = false;
    const { x, y, z } = p.position, vx = p.velocity.x, vz = p.velocity.z, sp = (this.speed = Math.hypot(vx, vz));
    if (sp > 2) {
      const k = Math.min(1, dt * 6), nx = this.fx + (vx / sp - this.fx) * k, nz = this.fz + (vz / sp - this.fz) * k, l = Math.hypot(nx, nz) || 1;
      this.fx = nx / l; this.fz = nz / l;
    }
    this.dark = h.seen ? 0 : this.dark + dt;
    this.up += dt;
    this.drag = sp < 2.5 && !this.ride?.fallen ? this.drag + dt : 0;
    this.dawdle(dt, sp);
    if (this.ctx.time >= this.nextSend) this.send();

    const S = this.slip, G = this.grab, gap = this.nearest();
    const mounted = this.riders.filter((r) => r.c.state === 'chase' || r.c.state === 'search');
    mounted.sort((a, b) => dist(a.x, a.z, x, z) - dist(b.x, b.z, x, z));
    mounted.forEach((r, i) => { r.rank = i; });

    if (h.seen) this.hold = Math.min(1, this.hold + dt / 3);
    else if (this.hold > 0 && h.everSeen && !h.lostTrail && !w.searching && !w.spent && !w.gaveUp && S.off < 0 && gap < 70 && !this.T.clinging) {
      this.hold -= (dt * (1 + S.share(L) * 2 + (this.breath > 0 ? 1.5 : 0) + w.fatigue)) / K.cling;
      if (this.hold > 0) this.T.clinging = true;
    }
    if (this.live) {
      const last = this.trail[this.trail.length - 1];
      if (last && dist(last[0], last[1], x, z) > 25) this.trail = [];
      if (!last || !this.trail.length || dist(last[0], last[1], x, z) > 3) { this.trail.push([x, z]); if (this.trail.length > 80) this.trail.shift(); }
    }

    if (!h.everSeen || w.searching || w.gaveUp) {
      G.cancel(); this.chaser = null; this.breath = 0;
      if (w.searching && S.off >= 0) S.reset();
      return;
    }
    if (sp > 3 && w.grace <= 0) this.hot += dt;
    if (gap < 40 && sp > 3) w.press(0, x, z, 40, gap, false, true);

    if (!this.nextBreath) this.nextBreath = K.tire;
    if (this.breath > 0) { this.breath -= dt; if (this.breath <= 0) { this.breath = 0; this.nextBreath = K.tire * (0.85 + this.rng() * 0.3); } }
    else if (S.off < 0 && (this.nextBreath -= dt) <= 0) {
      if (!G.now && gap < 30 && sp > 4) {
        this.breath = K.breath; this.covert = 0; this.tally.tired++; this.chaser = null;
        this.say('tired', 12); this.cue('trick', 0.6, 1.1);
        this.teach('tired', 'They are tiring! Cut round corners or get behind a building now', 4);
      } else this.nextBreath = 1;
    }
    S.open = this.breath > 0;
    S.ease = 1 - clamp((this.hot - 50) / 25, 0, 1) * 0.4;
    const keen = L >= 3 ? clamp((this.hot - (L > 3 ? 18 : 25)) / 25, 0, 1) : 0;

    const I = this.ctx.input, R = this.ride;
    const able = (r: Rider) => r.on && r.c.state === 'chase' && this.by.has(r.c) && Math.abs(r.y - y) < 1.5;
    const reach = (r: Rider | null): Reach => ({ d: r ? dist(r.x, r.z, x, z) : 99, vx, vz, steer: I.axis('right', 'left'), hop: !!R?.hopping, brake: I.held('back') || (R?.skid ?? 0) > 0.3, sprint: I.held('sprint') && !R?.winded });
    G.update(dt, G.now ? reach(G.now.c) : null, !G.now || able(G.now.c), keen);
    if (G.holding) this.rein(v, G.worn >= 1 ? 0 : 4, dt);
    this.chaser = null;
    if (!G.now && S.off < 0 && this.breath <= 0 && !w.spent && this.hot > K.first && G.rest <= keen * 3 && h.seen && sp > CRAWL && !R?.fallen) {
      const r = mounted.find((q) => able(q) && q.wobble <= 0 && q.over <= 0);
      if (r && dist(r.x, r.z, x, z) < 35) {
        this.chaser = r;
        const [al, lat] = this.rel(r.x, r.z);
        this.close = Math.abs(al) < 6 && Math.abs(lat) < 5 ? this.close + dt : Math.max(0, this.close - dt * 0.5);
        if (((this.close > 0.3 && Math.abs(al) < 2.5 && Math.abs(lat) < 3.5) || (this.close > 3 && Math.abs(al) < 5)) && !R?.hopping) { this.close = 0; G.start(r, L, r.side, reach(r)); }
      }
    }

    if (G.holding) return;
    if (this.earning) this.earn(S.tick(dt, L, vx, vz, h.seen || this.T.clinging));
    if (this.breath > 0 && S.off < 0) {
      this.covert = !h.seen && S.share(L) >= K.ready && sp > 3 ? this.covert + dt : Math.max(0, this.covert - dt * 2);
      if (this.covert > 1 + L * 0.3) { this.breakAway(); return; }
    }
    if (S.off >= 0) {
      G.cancel(); this.breath = 0;
      if (lost(S.off, gap, this.dark, sp) && !this.holding) this.breakAway();
      else if (S.off > 12) S.reset(0.5, L);
    }
  }

  private get holdable() { return !this.h.indoors && !this.S.activities?.active && (this.P.mode === 'foot' || !!this.quarry); }

  private keepHold() {
    const G = this.grab, { x, z } = this.P.position;
    if (G.worn < 1 || !this.holdable) return;
    if (G.holding) this.held.take(G, G.now!.c.c, G.now!.t);
    else if (this.spilled && (this.ride?.fallen || this.up < 2)) this.held.take(G, this.h.cops.find((c) => c.state === 'chase' && dist(c.position.x, c.position.z, x, z) < 7));
  }

  private rel(x: number, z: number): [number, number] {
    const p = this.P.position, ox = x - p.x, oz = z - p.z;
    return [ox * this.fx + oz * this.fz, ox * this.fz - oz * this.fx];
  }

  private rein(v: Vehicle, pace: number, dt: number) {
    const b = v.body;
    if (!b || !b.isValid()) return;
    const l = b.linvel(), sp = Math.hypot(l.x, l.z);
    if (sp <= pace + 0.05) return;
    const k = Math.max(pace, sp - 14 * dt) / sp;
    b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
  }

  private earn(t: Trick | null) {
    if (!t) return;
    const S = this.slip, k = S.share(this.L);
    this.credit = { move: TRICKS[t], gain: S.gained, at: this.ctx.time };
    if (S.off >= 0) {
      this.tally.shaken++;
      for (const r of this.riders) if (r.on) { r.over = 1.6; r.wobble = 2.5; }
      this.toast('You shook them! Get out of sight', 2.5);
      this.say('shaken', 8); this.cue('near_miss', 0.8);
      return;
    }
    this.cue('trick', 0.3 + k * 0.5, 0.9 + k * 0.4);
    if (this.teach('earn', 'Shake off the bike patrol: dodge grabs, take sharp turns, hop and duck out of sight', 4.5)) return;
    if (k >= 0.7 && this.W.once('ncol4-nearly', this.ctx.time, 12)) this.toast(`${TRICKS[t]}! They are nearly off your wheel`, 2);
  }

  award(move: string, share: number) {
    if (!this.earning || this.grab.holding || !this.slip.add(share, this.L)) return false;
    if (this.slip.off >= 0) this.earn('cut'); else this.cue('trick', 0.4 + share * 2);
    this.credit = { move, gain: share, at: this.ctx.time };
    return true;
  }
  slacken(share: number) { this.hold = Math.max(0, this.hold - share); }

  private breakAway() {
    const h = this.h, K = HEAT[this.L];
    this.T.dropTrail();
    for (const c of h.cops) c.sees = false;
    this.T.blind = K.blind; this.T.shaken = true;
    this.W.escape = Math.max(this.W.escape, K.head);
    this.nextSend = this.ctx.time + 12;
    this.slip.reset(); this.breath = this.covert = 0; this.nextBreath = K.tire; this.hold = 0; this.trail = [];
    for (const r of this.riders) { r.path = null; r.repath = 0; }
  }

  private wind(r: Rider) {
    this.tally.grabs++;
    this.sound('whistle', r, 1); this.cue('warn', 0.6);
    this.say('grab', 12);
    r.c.ch.lookAt?.(() => this.P.position);
    const hop = tipKey(this.ctx.input, 'jump', 'Space', 'A', 'drive');
    this.teach('grab', `They are reaching for you! Swerve away, ${this.canHop ? `hop (${hop}), ` : ''}brake or burst ahead`, 3.5);
  }
  private hit(r: Rider) {
    this.tally.hits++;
    const p = this.P, final = this.grab.worn >= 1;
    this.sound('impact_soft', r, 0.9); this.sound('bike_brake', r, 0.8);
    p.shake(0.35); this.ctx.input.rumble?.(0.5, 250);
    this.slip.score *= 0.6; this.slip.settle = 3; this.h.warnedArrest = true;
    r.c.ch.lookAt?.(null);
    if (!final) { this.say('hit', 8); this.toast(this.grab.worn + HEAT[this.L].wear > 0.92 ? 'Grabbed! One more and they have you' : 'Grabbed! Pull away', 2.5); }
  }
  private miss(r: Rider) {
    this.tally.misses++;
    r.wobble = this.L >= 4 ? 1.5 : this.L === 3 ? 1.8 : 2.4; r.over = 0.8; r.c.ch.lookAt?.(null);
    this.sound('bike_brake', r, 0.8, 1.2); this.sound('pass_by', r, 0.5);
    this.S.fx?.burst('dust', r.c.position, { count: 8 });
    this.say('miss', 10);
    this.earn(this.slip.gain('dodge', this.L));
  }

  grip(fill: number) {
    if (this.held.by) return 0.9 * RESPONSE[this.L].hold;
    if (!this.active) return fill;
    const G = this.grab, h = this.h, rate = RESPONSE[this.L].hold;
    if (G.holding) return h.arrest < G.worn ? 0.9 * rate : 1e-6;
    const held = this.speed < 2.5 && this.drag <= (this.L <= 2 ? 2.5 : 1.5) ? 0 : this.collar.fill;
    if (held) {
      if (h.arrest > 0.05 && !h.warnedArrest) { h.warnedArrest = true; this.say('hit', 4); this.toast('They have hold of you! Ride off!', 2.5); }
      return Math.max(fill, held);
    }
    if (!this.riders.length) return fill;
    const { x, z } = this.P.position, near = h.cops.some((c) => c.state === 'chase' && dist(c.position.x, c.position.z, x, z) < 4);
    if (this.ride?.fallen || this.up < 2) {
      if (near && !this.spilled) {
        this.spilled = true; G.spill(this.L); this.tally.hits++; h.warnedArrest = true;
        if (G.worn < 1) { this.say('hit', 8); this.toast('They caught up! Get back on and ride', 2.5); }
      }
      if (!this.spilled) return 0;
      return h.arrest < G.worn ? 0.9 * rate : G.worn >= 1 ? 0.9 * rate : 1e-6;
    }
    if (!fill && near && this.drag > (this.L <= 2 ? 2.5 : 1.5)) fill = 0.8;
    if (fill && h.arrest > 0.05 && !h.warnedArrest) { h.warnedArrest = true; this.say('hit', 4); this.toast('They have hold of you! Ride off!', 2.5); }
    return fill;
  }

  sight(range: number) {
    if (!this.active || range <= 0) return range;
    if (this.slip.off >= 0) return Math.min(range, 25);
    if (this.breath > 0) return Math.min(range, 35);
    return range;
  }

  report() {
    if (!this.active || this.W.searching) return;
    const s = this.T.status, S = this.slip, G = this.grab, L = this.L, n = G.now;
    if (this.h.everSeen) s.shake = S.share(L);
    if (n && n.phase !== 'hold') s.warn = `Grab coming! Steer ${n.side > 0 ? 'right' : 'left'}${this.canHop ? ' or hop' : ' or brake'}`;
    if (S.off >= 0) s.help = 'You shook them! Break away now';
    else if (this.breath > 0) s.help = 'They are winded! Go now';
    const g = s.gauge;
    if (g && this.h.everSeen) {
      g.way = 'drive'; g.fill = s.shake; g.thrown = S.off >= 0; g.worn = G.worn;
      g.opening = this.breath > 0 ? clamp(this.breath / HEAT[L].breath, 0.01, 1) : 0; g.mark = HEAT[L].ready;
      if (this.credit) { g.move = this.credit.move; g.gain = this.credit.gain; g.moveAt = this.credit.at; }
    }
  }


  private shown(x: number, z: number) {
    const p = this.P.position, cam = this.ctx.camera.position, d = dist(x, z, p.x, p.z);
    if (d < 30) return true;
    if (this.h.inView(x, z)) return d < 160;
    return d < 65 && this.h.obs.sees(cam.x, cam.z, x, z);
  }

  private send() {
    const h = this.h, w = this.W, L = this.L, K = HEAT[L], now = this.ctx.time;
    this.nextSend = now + 1;
    if (this.loaded === 'loading' && this.T.age < 3) { this.nextSend = now + 0.3; return; }
    const coming = !h.everSeen && w.grace > 0 && !this.T.pinned;
    if (!(coming || (h.everSeen && this.live)) || w.searching || w.spent || w.gaveUp || this.slip.off >= 0 || this.breath > 0 || this.T.cover >= 0.7) return;
    if (w.fatigue > (L <= 2 ? 0.5 : 0.8) || (L >= 3 && this.hot > 60)) return;
    const [x, z] = h.known;
    const mine = this.riders.filter((r) => r.c.state === 'chase');
    const lag = mine.find((r) => { const d = dist(r.c.position.x, r.c.position.z, x, z); return (d > 110 || r.c.stuck > 4) && !this.shown(r.c.position.x, r.c.position.z); });
    if (mine.length >= K.squad && !lag) return;
    if (!lag && h.cops.length >= h.q.cops) {
      const o = h.cops.find((c) => !this.by.has(c) && dist(c.position.x, c.position.z, x, z) > 70 && !this.shown(c.position.x, c.position.z));
      if (!o) return;
      h.dropCop(o);
    }
    const front = L >= 2 && mine.length > 0 && this.speed > 4 && !mine.some((r) => r.front);
    const spot = this.arrival(x, z, front) ?? (front ? this.arrival(x, z, false) : null);
    if (!spot) return;
    if (lag) { this.forget(lag); h.dropCop(lag.c); }
    const r = this.enlist(spot.at[0], spot.at[1], spot.way);
    if (!r) { this.nextSend = now + 10; return; }
    r.front = front; r.side = this.riders.length % 2 ? 1 : -1;
    this.nextSend = now + (this.riders.length < K.squad ? 3 : 8);
    if (!mine.length) this.say('call', 30, true, 'Dispatch');
    else if (front) this.say('ahead', 20);
  }

  private arrival(x: number, z: number, front: boolean) {
    const h = this.h, head = Math.atan2(this.fz, this.fx) + (front ? 0 : (this.rng() < 0.5 ? 1 : -1) * 1.9), moving = this.speed > 3;
    let tries = 0;
    for (let i = 0; i < 28 && tries < 4; i++) {
      const spread = !moving ? 6.3 : i < 16 ? (front ? 2 : 1.4) : 6.3;
      const a = head + (this.rng() - 0.5) * spread, rad = (front ? 85 : 68) + this.rng() * 22;
      const px = x + Math.cos(a) * rad, pz = z + Math.sin(a) * rad;
      const s: Snap | null = (i % 3 === 2 ? h.roads.snap(px, pz, 25) : h.walks.snap(px, pz, 25)) ?? h.roads.snap(px, pz, 30);
      if (!s || s.edge.road.tunnel || s.edge.road.bridge) continue;
      const off = s.edge.road.width > 6 ? s.edge.road.width / 2 - 1 : 0, sx = s.x - s.dz * off, sz = s.z + s.dx * off;
      const d = dist(sx, sz, x, z);
      if (d < 66 || !h.obs.inBounds(sx, sz, 10) || !h.obs.free(sx, sz, 0.6) || this.shown(sx, sz) || this.S.vehicles.near(sx, sz, 4).length) continue;
      if (this.S.vehicles.canSpawn && !this.S.vehicles.canSpawn('bike', sx, sz, 0)) continue;
      tries++;
      const way = this.route(sx, sz, x, z);
      if (!way || way.len > d * 1.7 + 15 || dist(way.end[0], way.end[1], x, z) > 8) continue;
      return { at: [sx, sz] as XZ, way };
    }
    return null;
  }

  enlist(x: number, z: number, way: Path | null): Rider | null {
    const q = way?.at(4), yaw = q ? yawFromDir(q.x - x, q.z - z) : 0, y = this.h.groundY(x, z);
    let v: Frame;
    try { v = this.S.vehicles.spawn('bike', x, z, yaw, { owner: 'police', kinematic: true, driver: 'ai', enterable: false, modelId: this.loaded === 'yes' ? MODEL : undefined, color: PAINT, y }); } catch { return null; }
    if (!v) return null;
    v.unoccupied = true; v.setKinematic(true);
    ridersOpenBike(v);
    this.ghost(v);
    const c = this.h.makeCop(x, z, yaw, 'chase', null);
    const r: Rider = { c, v, on: false, x, y, z, yaw, speed: way ? 12 : 0, path: way, s: 0, goal: way ? way.end : [x, z], repath: 1, trailing: false, side: 1, rank: 0, wobble: 0, over: 0, front: false, swerve: 0, feel: 0, blocked: 0, still: 0, afoot: 0, mark: [x, z], markT: 0, idle: 0, fit: null, wob: 0, detour: 0 };
    this.riders.push(r); this.by.set(c, r); this.tally.sent++;
    this.seat = this.S.characters.seatOffset?.('ride')?.y ?? 0.9;
    this.mount(r);
    return r;
  }

  private ghost(v: Vehicle) {
    const b = v.body;
    if (b?.isValid() && b.numColliders() > 0) { const k = b.collider(0); if (k.collisionGroups() !== 0) k.setCollisionGroups(0); }
  }

  private forget(r: Rider) {
    const i = this.riders.indexOf(r);
    if (i < 0) return;
    if (r.on && this.h.cops.includes(r.c) && !borrowed(r.v)) this.dismount(r);
    this.riders.splice(i, 1); this.by.delete(r.c);
    if (this.chaser === r) this.chaser = null;
    if (this.S.vehicles.all.includes(r.v) && !borrowed(r.v)) this.S.vehicles.remove(r.v);
  }

  private mount(r: Rider) {
    if (borrowed(r.v)) return;
    const c = r.c, ch = c.ch;
    const look = shownBy(this.S.characters, ch, (c as { look?: Appearance }).look);
    if (look) this.S.characters.setDriver?.(r.v, look);
    r.on = true; r.still = 0; r.afoot = 0; r.fit = null; r.mark = [r.x, r.z]; r.markT = 0;
    r.v.driver = 'ai'; r.v.unoccupied = true;
    c.path = null; c.stuck = 0; c.wait = 0; c.anim = '';
    ch.oneShot?.(null);
    r.v.object.add(ch.object);
    ch.play('ride', r.speed);
    this.pose(r, 0);
  }

  private dismount(r: Rider) {
    const c = r.c, ch = c.ch, [fx, fz] = yawForward(r.yaw);
    r.on = false; r.afoot = 0; r.speed = 0; r.path = null; r.front = false; r.wobble = r.over = 0;
    r.v.place(r.x, r.y, r.z, r.yaw, 0); r.v.driver = 'none';
    let x = r.x + fz * 0.8, z = r.z - fx * 0.8;
    if (!this.h.obs.free(x, z, 0.3)) { x = r.x - fz * 0.8; z = r.z + fx * 0.8; }
    if (!this.h.obs.free(x, z, 0.3)) { x = r.x; z = r.z; }
    ch.lookAt?.(null); ch.fitRide?.(null);
    this.ctx.scene.add(ch.object);
    c.position.x = x; c.position.z = z; c.position.y = this.h.groundY(x, z, r.y);
    c.yaw = r.yaw; c.speed = 0; c.path = null; c.repath = 0; c.stuck = 0; c.anchor = [x, z]; c.anchorT = 0; c.anim = '';
    ch.object.rotation.set(0, r.yaw, 0); ch.object.position.set(x, c.position.y, z);
    if (c.state !== 'down') this.h.anim(c, 'idle');
    if (dist(x, z, this.P.position.x, this.P.position.z) < 40) this.sound('bike_mount', r, 0.5);
  }

  private pose(r: Rider, dt: number) {
    const c = r.c, ch = c.ch, m = r.v.model;
    r.v.place(r.x, r.y, r.z, r.yaw, r.speed);
    c.position.x = r.x; c.position.y = r.y; c.position.z = r.z; c.yaw = r.yaw; c.speed = r.speed;
    if (m && m !== r.fit) { r.fit = m; if (m.fit) ch.fitRide?.(m.fit); }
    const sf = m?.surface, roll = (r.v.roll ?? 0) + r.wob;
    const sx = sf ? sf[0] : r.v.seat?.x ?? 0, sy = (sf ? sf[1] : r.v.seat?.y ?? 0.95) - this.seat, sz = sf ? sf[2] : r.v.seat?.z ?? 0.2;
    const cs = Math.cos(roll), sn = Math.sin(roll);
    ch.object.rotation.set(0, 0, roll); ch.object.position.set(sx * cs - sy * sn, sx * sn + sy * cs, sz);
    if (dt > 0 && dist(r.x, r.z, this.P.position.x, this.P.position.z) < 160) {
      ch.play('ride', r.speed > 0.5 ? Math.max(2, r.speed) : 0); ch.update(dt); ch.steerRide?.(r.v.steer ?? 0);
    }
  }


  private route(ax: number, az: number, bx: number, bz: number): Path | null {
    const obs = this.h.obs, d = dist(ax, az, bx, bz);
    if (obs.clear(ax, az, bx, bz, 0.7, true) && (d < 60 || !this.S.world?.route)) return new Path([[ax, az], [bx, bz]]);
    if (d > 35 && this.S.world?.route) {
      const rt = this.S.world.route([ax, az], [bx, bz], 'walk');
      if (rt.length > 1 && dist(rt[0][0], rt[0][1], ax, az) < 25 && dist(rt[rt.length - 1][0], rt[rt.length - 1][1], bx, bz) < 25 && obs.clear(ax, az, rt[0][0], rt[0][1])) {
        const way = new Path(smooth([[ax, az], ...rt, [bx, bz]], 3));
        if (way.len < d * 1.6 + 20 || d > 120) return way;
      }
    }
    const pts = obs.findPath(ax, az, bx, bz, 0.5, 1.5, 2500);
    return pts.length > 1 ? new Path(smooth(pts, 2.5)) : null;
  }

  private follow(r: Rider) {
    const t = this.trail;
    if (t.length < 3) return false;
    let bi = -1, bd = 30;
    for (let i = t.length - 1; i >= 0; i -= 1) {
      const d = dist(r.x, r.z, t[i][0], t[i][1]);
      if (d < bd && (d < 4 || this.h.obs.clear(r.x, r.z, t[i][0], t[i][1], 0.5))) { bd = d; bi = i; if (d < 12) break; }
    }
    if (bi < 0 || bi >= t.length - 1) return false;
    r.path = new Path([[r.x, r.z], ...t.slice(bi)]); r.s = 0; r.trailing = true; r.goal = t[t.length - 1];
    return true;
  }

  private plan(r: Rider, tx: number, tz: number, chase: boolean) {
    if (this.budget <= 0) return;
    this.budget--;
    r.repath = 1.2; r.trailing = false;
    if (chase && this.follow(r)) { r.repath = 0.6; return; }
    r.path = this.route(r.x, r.z, tx, tz); r.s = 0; r.goal = [tx, tz];
  }

  carry(c: Officer, dt: number) {
    const r = this.by.get(c);
    if (!r) return false;
    const h = this.h, p = this.P, dp = dist(c.position.x, c.position.z, p.position.x, p.position.z);
    if (!r.on) {
      const back = r.afoot > 2.5 && this.active && ((c.state === 'chase' && this.speed > 5 && dp > 14) || (c.state === 'search' && r.afoot > 4));
      if (back && !this.T.feet.busy(c)) {
        const d = dist(c.position.x, c.position.z, r.x, r.z);
        if (d < 2.2) { r.path = null; r.repath = 0; this.mount(r); return true; }
        if (d < 30) return this.walkBack(r, dt, d);
      }
      return false;
    }
    c.age += dt; c.wait -= dt; c.timer -= dt; r.repath -= dt; r.detour -= dt; r.wobble -= dt; r.over -= dt;
    r.wob = r.wobble > 0 ? Math.sin(this.ctx.time * 16) * 0.18 * Math.min(1, r.wobble) : 0;
    let tx = r.x, tz = r.z, want = 0;
    const [fx, fz] = yawForward(r.yaw);

    if (c.state === 'chase' && !this.active && !h.indoors) {
      want = 0;
      if (r.speed < 1) { this.dismount(r); return false; }
    } else if (c.state === 'chase') {
      const L = this.L, K = HEAT[L], live = this.live, R = this.ride, cruise = R?.cruise ?? 10.5, sprint = R?.sprint ?? 14;
      const [kx, kz] = live ? [p.position.x, p.position.z] : h.known;
      const d = dist(r.x, r.z, kx, kz), n = this.grab.now?.c === r ? this.grab.now : null;
      let top = topSpeed(L, cruise, sprint, d, this.W.fatigue);
      if (!h.everSeen || (r.c.age < 10 && d > 15)) top = Math.max(top, sprint + 6);
      if (this.breath > 0) top = cruise * 0.7;
      if (this.slip.off >= 0) top = 3;
      if (r.wobble > 0) top = Math.min(top, cruise * 0.6);
      const [al, lat] = this.rel(r.x, r.z);
      if (r.front && (al < 5 || d > 160)) { r.front = false; r.repath = 0; }
      const direct = live && d < 36 && r.detour <= 0 && h.obs.clear(r.x, r.z, kx, kz, 0.5);
      if (r.over > 0) { tx = r.x + fx * 8; tz = r.z + fz * 8; want = Math.max(r.speed * 0.97, 3); }
      else if (direct && !r.front) {
        const grabber = !!n || this.chaser === r;
        let back = K.gap + r.rank * 5, off = r.side * (r.rank ? 3 : 2.6);
        if (grabber) { back = n ? -1.2 : -0.3; off = r.side * (n?.phase === 'lunge' || n?.phase === 'hold' ? 1.1 : 1.8); top = Math.max(top + 3, this.speed + 5); }
        if (this.speed < 3) { back = 1.5; off = r.side * 1.6; }
        else if (!n && r.rank < 2 && this.collar.slow > 0.6 && this.slip.off < 0 && this.breath <= 0) { back = r.rank ? 1 : -0.6; off = r.side * 1.6; }
        let sx = kx - this.fx * back + this.fz * off, sz = kz - this.fz * back - this.fx * off;
        if (!h.obs.free(sx, sz, 0.5) || !h.obs.clear(kx, kz, sx, sz, 0.4)) {
          const ox = kx - this.fx * back - this.fz * off, oz = kz - this.fz * back + this.fx * off;
          if (!n && h.obs.free(ox, oz, 0.5) && h.obs.clear(kx, kz, ox, oz, 0.4)) { r.side = -r.side; sx = ox; sz = oz; }
          else { back = Math.max(back, 3); sx = kx - this.fx * back; sz = kz - this.fz * back; }
        }
        const ahead = -back - al, lead = clamp(this.speed * 0.5, 0, 6);
        tx = sx + this.fx * (ahead < 4 ? lead : 0); tz = sz + this.fz * (ahead < 4 ? lead : 0);
        if (ahead > 8 && Math.abs(lat) > 6) { tx = sx; tz = sz; }
        want = stationSpeed(this.speed, ahead, top);
        if (ahead < -3 && this.speed > 3) want = Math.max(0, this.speed - 4);
        if (this.speed < 3 && d < 3) want = 0;
        r.path = null; r.repath = 0;
      } else {
        let gx = kx, gz = kz;
        if (r.front && live) { const t = clamp(d / 22, 0, 4); gx += p.velocity.x * t; gz += p.velocity.z * t; if (!h.obs.free(gx, gz, 0.5)) { gx = kx; gz = kz; } }
        const left = r.path ? r.path.len - r.s : 0;
        if ((!r.path || left < 6 || dist(gx, gz, r.goal[0], r.goal[1]) > Math.max(8, d * 0.25)) && (r.repath <= 0 || (!r.path && this.budget > 0) || (left < 6 && r.trailing))) this.plan(r, gx, gz, live && !r.front && r.detour <= 0);
        if (r.path) {
          r.s = r.path.project(r.x, r.z, r.s, 20).s;
          const q = r.path.at(r.s + 3 + r.speed * 0.4), far = r.path.at(r.s + 12), here = r.path.at(r.s);
          tx = q.x; tz = q.z;
          const bend = here.dx * far.dx + here.dz * far.dz;
          if (this.chaser === r) top = Math.max(top + 3, this.speed + 4);
          want = Math.min(top, bend < 0.3 ? 8 : bend < 0.75 ? 12 : 99);
          if (!live || r.path.len - r.s < 8) want = Math.min(want, Math.max(live ? 6 : 0, (r.path.len - r.s) * 1.2));
        }
      }
      r.still = this.speed < 2.5 && dp < 9 && r.speed < 3 && !R?.fallen && this.up > 2 ? r.still + dt : 0;
      if (r.still > 0.8 && !n) { this.dismount(r); return false; }
      if (c.stuck > 4 && dp < 70) { this.dismount(r); r.afoot = -20; return false; }
    } else {
      const leaving = c.state === 'leave';
      if (leaving && c.age > 6 && !this.shown(r.x, r.z)) { this.forget(r); h.dropCop(c); return true; }
      if ((!r.path || r.path.len - r.s < 3) && r.repath <= 0 && this.budget > 0) {
        if (r.path && !leaving) { r.path = null; r.repath = 1 + this.rng() * 1.5; }
        else {
          const [kx, kz] = leaving ? [r.x, r.z] : h.known;
          const a = leaving ? Math.atan2(r.z - p.position.z, r.x - p.position.x) + (this.rng() - 0.5) * 1.5 : this.rng() * 6.283, rad = leaving ? 90 : 25 + this.rng() * 45;
          const s = h.walks.snap(kx + Math.cos(a) * rad, kz + Math.sin(a) * rad, 30) ?? h.roads.snap(kx + Math.cos(a) * rad, kz + Math.sin(a) * rad, 40);
          const [gx, gz] = s ? [s.x, s.z] : h.obs.nearestFree(kx + Math.cos(a) * rad, kz + Math.sin(a) * rad, 0.6, 15);
          this.plan(r, gx, gz, false); r.repath = 3;
        }
      }
      if (r.path && r.path.len - r.s > 2) {
        r.s = r.path.project(r.x, r.z, r.s, 20).s;
        const q = r.path.at(r.s + 4);
        tx = q.x; tz = q.z; want = leaving ? 6 : 7;
      }
    }
    this.roll(r, tx, tz, want, dt, dp);
    this.pose(r, dt);
    return true;
  }

  private walkBack(r: Rider, dt: number, d: number) {
    const c = r.c, o = c.position, ux = (r.x - o.x) / d, uz = (r.z - o.z) / d, st = Math.min(d, 5 * dt);
    const nx = o.x + ux * st, nz = o.z + uz * st;
    if (this.h.obs.crosses(o.x, o.z, nx, nz, false) || !this.h.obs.free(nx, nz, 0.25)) { r.afoot = -6; return false; }
    o.x = nx; o.z = nz; o.y = this.h.groundY(nx, nz, o.y);
    c.yaw = yawFromDir(ux, uz); c.speed = 5; c.age += dt; c.stuck = 0; c.anchor = [nx, nz]; c.path = null;
    this.h.anim(c, 'run', 5);
    c.ch.object.position.set(o.x, o.y, o.z); c.ch.object.rotation.y = c.yaw; c.ch.update(dt);
    return true;
  }

  private room(r: Rider, yaw: number, len: number) {
    const [fx, fz] = yawForward(yaw);
    this.o.x = r.x; this.o.y = r.y + 0.8; this.o.z = r.z; this.dir.x = fx; this.dir.z = fz;
    const hit = this.ctx.physics.raycast(this.o, this.dir, len, GROUP.static | GROUP.prop);
    let free = hit && hit.dist > 0.01 && Math.abs(hit.normal.y) < 0.6 ? hit.dist : len;
    if (this.h.obs.crosses(r.x, r.z, r.x + fx * free, r.z + fz * free, false)) free = Math.min(free, 1.5);
    return free;
  }

  private roll(r: Rider, tx: number, tz: number, want: number, dt: number, dp: number) {
    let aim = dist(r.x, r.z, tx, tz) > 0.3 ? yawFromDir(tx - r.x, tz - r.z) : r.yaw;
    const p = this.P;
    if (want > 0.5 && dp < 90 && (r.feel -= dt) <= 0) {
      r.feel = 0.12;
      const len = 3 + r.speed * 0.5;
      let sw = 0;
      const open = this.room(r, aim, len);
      r.blocked = open < 1.6 ? r.blocked + 0.12 : 0;
      if (open < len * 0.8) {
        let best = open;
        for (const k of [0.35, -0.35, 0.7, -0.7, 1.1, -1.1]) { const f = this.room(r, aim + k, len) - Math.abs(k); if (f > best + 0.5) { best = f; sw = k; if (f > len - 1.5) break; } }
      } else {
        const [fx, fz] = yawForward(aim), look = 6 + r.speed * 0.8;
        const dodge = (x: number, z: number, w: number) => {
          const ox = x - r.x, oz = z - r.z, al = ox * fx + oz * fz, lat = ox * fz - oz * fx;
          if (al > 0.5 && al < look && Math.abs(lat) < w) sw = (lat > 0 ? -1 : 1) * clamp((w - Math.abs(lat)) / Math.max(al, 3), 0.1, 0.5);
        };
        for (const o of this.S.pedestrians?.near(r.x + fx * look * 0.5, r.z + fz * look * 0.5, look * 0.5) ?? []) dodge(o.position.x, o.position.z, 1.1);
        for (const v of this.S.vehicles.near(r.x + fx * look * 0.5, r.z + fz * look * 0.5, look * 0.5 + 3)) if (v.size.x > 1.2 && Math.abs(v.position.y - r.y) < 2) dodge(v.position.x, v.position.z, v.size.x / 2 + 1.2);
      }
      r.swerve = sw;
      r.idle = open < 2.5 && !sw ? 1 : 0;
    }
    if (dp >= 90) { r.swerve = 0; r.idle = 0; }
    aim += r.swerve;
    const err = wrapAngle(aim - r.yaw), rate = turnRate(r.speed) * (r.speed < 3 ? 1.5 : 1);
    if (Math.abs(err) > 1.2) want = Math.min(want, 5); else if (Math.abs(err) > 0.7) want = Math.min(want, 10);
    if (r.idle) want = Math.min(want, 2);
    r.speed += clamp(want - r.speed, -11 * dt, (r.speed < 10 ? 8 : 6) * dt);
    if (r.speed > 0.2 || want > 0.2) r.yaw = wrapAngle(r.yaw + clamp(err * 6, -rate, rate) * dt);
    const [fx, fz] = yawForward(r.yaw);
    let nx = r.x + fx * r.speed * dt, nz = r.z + fz * r.speed * dt;
    const apart = (x: number, z: number, m: number) => { const d = dist(nx, nz, x, z); if (d < m && d > 1e-3) { const k = Math.min(m - d, 4 * dt) / d; nx += (nx - x) * k; nz += (nz - z) * k; } };
    if (dp < 3) apart(p.position.x, p.position.z, 1.05);
    if (dp < 9 && this.active) {
      const cam = this.ctx.camera.position, cx = p.position.x - cam.x, cz = p.position.z - cam.z, l = Math.hypot(cx, cz);
      if (l > 1) {
        const ux = cx / l, uz = cz / l, al = (nx - cam.x) * ux + (nz - cam.z) * uz, lat = (nx - cam.x) * uz - (nz - cam.z) * ux;
        if (al > -1 && al < l - 0.8 && Math.abs(lat) < 1.6) { const k = (Math.abs(lat) > 0.2 ? Math.sign(lat) : r.side) * Math.min(1.6 - Math.abs(lat), 3.5 * dt); nx += uz * k; nz -= ux * k; }
      }
    }
    for (const o of this.riders) if (o !== r && o.on) apart(o.x, o.z, 1.3);
    if (this.h.obs.crosses(r.x, r.z, nx, nz, false)) { r.speed *= 0.5; r.repath = 0; r.path = null; nx = r.x; nz = r.z; }
    else if (!this.h.obs.inBuilding(nx, nz)) [nx, nz] = this.h.obs.resolve(nx, nz, 0.35);
    const gy = this.h.groundY(nx, nz, r.y);
    r.y = Math.abs(gy - r.y) > 2.5 ? gy : r.y + (gy - r.y) * Math.min(1, dt * 14);
    r.x = nx; r.z = nz;
    if ((r.markT += dt) > 1.5) {
      const trying = r.c.state === 'chase' && dp > 14 && this.slip.off < 0 && this.live;
      r.c.stuck = trying && dist(nx, nz, r.mark[0], r.mark[1]) < 1.5 ? r.c.stuck + r.markT : 0;
      if (r.c.stuck > 0) { r.path = null; r.repath = 0; r.detour = 4; r.side = -r.side; r.yaw = wrapAngle(r.yaw + 1.5 * r.side); }
      r.mark = [nx, nz]; r.markT = 0;
    }
  }

  lamps() {
    const g = this.h.glows;
    if (!g || !this.L) return;
    for (const r of this.riders) {
      if (!r.on || r.c.state === 'leave') continue;
      const [fx, fz] = yawForward(r.yaw), ph = (this.ctx.time * 2 + r.c.id * 0.3) % 1, red = ph < 0.5;
      if ((ph * 8) % 1 > 0.7) continue;
      const o = red ? 0.22 : -0.22, x = r.x + fx * 0.55 + fz * o, z = r.z + fz * 0.55 - fx * o;
      g.addHalo(this.ctx.camera, x, r.y + 1.05, z, 0.6, red ? 1 : 0.1, red ? 0.08 : 0.3, red ? 0.06 : 1, 0.7);
    }
  }

  berth(list: Body[]) {
    const v = this.quarry;
    if (!v || !this.L) return list;
    for (const b of list) if (b.x === v.position.x && b.z === v.position.z) { b.stop = true; b.hw = Math.max(b.hw, 1.1); b.gap = Math.max(b.gap ?? 0, 7); }
    return list;
  }

  get kerbed() { return !!this.quarry && this.L > 0; }
}

export function bikePatrol(tactics: object, ctx: Ctx, host: Host) {
  const T = tactics as Pursuit, h = host as Desk, B = new BikePatrol(T, ctx, h);
  (T as Pursuit & { bikes: BikePatrol }).bikes = B;
  const busted = T.busted.bind(T);
  T.busted = () => { B.dismountAll(); busted(); };
  const start = T.start.bind(T), reset = T.reset.bind(T), update = T.update.bind(T), track = T.track.bind(T), carry = T.carry.bind(T);
  const grip = T.grip.bind(T), sight = T.sight.bind(T), voice = T.voice.bind(T);
  T.start = () => { start(); B.start(); };
  T.reset = () => { reset(); B.reset(); };
  T.update = (dt) => { update(dt); if (B.riders.length) B.update(dt); };
  T.track = (dt) => { track(dt); B.track(dt); B.report(); };
  T.carry = (c, dt) => (B.riders.length > 0 && B.carry(c, dt)) || carry(c, dt);
  T.grip = (fill) => B.grip(grip(fill));
  T.sight = (range) => B.sight(sight(range));
  T.voice = (k) => B.voice(k, () => voice(k));
  const radio = T.radio;
  if (radio) { const line = radio.line.bind(radio); radio.line = (topic, s, crime) => B.line(topic, s, crime) ?? line(topic, s, crime); }
  if (h.routeTo && h.followTrail) {
    const routeTo = h.routeTo.bind(h), followTrail = h.followTrail.bind(h);
    h.routeTo = (c, x, z, off) => routeTo(c, x, z, off && !B.kerbed);
    h.followTrail = (c) => !B.kerbed && followTrail(c);
  }
  const bodies = h.bodies.bind(h);
  h.bodies = (c, chase) => B.berth(bodies(c, chase));
  const g = h.glows;
  if (g) { const end = g.end.bind(g); g.end = () => { if (B.riders.length) B.lamps(); end(); }; }
  return B;
}
