
import type { XZ } from '../../../../core/data.ts';
import { yawForward } from '../../../../core/geo.ts';
import { GROUP } from '../../../../core/physics.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Crime } from '../../api.ts';
import { clamp, dist } from '../../nav.ts';
import { sink } from '../../npolice/contact.ts';
import { isCar, type Chase, type Layer, type MakeLayer, type Unit } from '../../pursuit/api.ts';
import { cover, likeness, type Guise, type Look } from '../../tactics/disguise.ts';
import type { Cruiser, Officer } from '../../tactics/host.ts';
import { shelterReach } from '../../tactics/shelter.ts';
import { Eyes } from './eyes.ts';
import { describe, guiseOf, isAuto } from './looks.ts';
import { Offer } from './offer.ts';
import { BY, OldCar, posOf, watching, type Car } from './oldcar.ts';
import { ADVICE, BEAT, CALM, cooling, FADE, gain, hiddenBy, jolt, LEAK, LINGER, PASS, WARN, WATCH, type Cause } from './rules.ts';

export * from './rules.ts';

interface Inner { known: Look | null; arranged: boolean; look: string; cover: number; blind: number; unseen?: boolean; boarded?(v: Vehicle): void; shakeOff?(lead: number, arrange?: boolean): void }

interface Ride { v: Vehicle; like: number; leak: number; painted: boolean }
interface Eye { dwelt: number; near: number; peak: number; passed: boolean }

export const PAINTED = 0.2, ARRANGED = 0.1;
export const AFOOT = 0.3;
export const HEAD = 0.2;
export const ALIKE = 0.55;

const LINES = {
  found: ['I have eyes on the {old}. It is parked up.', 'Found the {old}! Moving in to check it.', 'That looks like our {old}. Nobody at the wheel.'],
  empty: ['The {old} is empty. {She} may have switched cars.', 'Nobody in the {old}. Check every car leaving the area.', 'Engine is still warm in the {old}. Look at passing traffic.'],
  leak: ['Caller says the suspect switched cars. Keep an eye on traffic.', 'A witness saw {him} change cars. Look twice at everyone.'],
  robbed: ['Report of a stolen car in the search area. Could be our suspect.', 'Someone just had their car taken nearby. Check that out.'],
  wary: ['That {new} is acting odd. Taking a closer look.', 'Hang on. Something is off about that {new}.', 'Keep an eye on the {new}.'],
  passed: ['Just a {new}. Not our car.', 'Negative, that {new} is clean.', 'Only a {new} going by. Still looking.'],
};

export class Swap implements Layer {
  readonly name = BY;
  suspicion = 0;
  cause: Cause = '';
  ride: Ride | null = null;
  readonly eyes: Eyes;
  readonly old: OldCar;
  readonly offer: Offer;
  private c: Chase;
  private T: Inner;
  private rng: () => number;
  private known: Look | null = null;
  private sought: Vehicle | null = null;
  private guise: Guise | null = null;
  private text = '';
  private rides = new Map<number, Ride>();
  private took: { v: Vehicle; stolen: boolean; t: number } | null = null;
  private caller: Ride | null = null;
  private watchers = new Map<Unit, Eye>();
  private by: Unit | null = null;
  private beat = 0;
  private eyed = false;
  private rate = 0;
  private bump = 0;
  private bumpAt = -9;
  private horn = -9;
  private warned = -99;
  private wary = -99;
  private passedAt = -99;
  private caught = false;

  constructor(c: Chase) {
    this.c = c; this.T = c.tac as unknown as Inner; this.rng = c.ctx.rng('police-swap');
    this.eyes = new Eyes(c); this.old = new OldCar(c); this.offer = new Offer(c, this.eyes);
    const T = this.T;
    if (T.boarded && T.shakeOff) {
      const stock = T.boarded.bind(T);
      T.boarded = (v) => {
        if (!this.live || !isAuto(v) || v.kind === 'police' || !T.unseen || c.tac.respray?.busy || cover(T.known, { id: v.id, kind: v.kind }) < 0.7) return stock(v);
        this.learn();
        const like = this.guise ? likeness(this.guise, guiseOf(v)) : AFOOT;
        T.shakeOff!(this.rides.has(v.id) ? 0 : HEAD * (1 - 0.7 * like), false);
        c.ctx.services.audio?.play('car_lock', { at: v.position, volume: 0.5 });
      };
    }
    const ev = c.ctx.events;
    ev.on('vehicle:enter', (e) => { if (c.level) this.took = { v: e.vehicle, stolen: e.stolen, t: c.ctx.time }; });
    ev.on('vehicle:crash', (e) => {
      const me = this.ride?.v;
      if (!me || (e.vehicle !== me && e.other !== me)) return;
      const o = e.vehicle === me ? e.other : e.vehicle;
      this.crash(jolt(e.force, o?.owner === 'police' && c.speed > 4));
    });
    ev.on('world:prop-broken', (e) => { if (this.ride && e.vehicle === this.ride.v && e.speed > 5) this.crash(0.2); });
    ev.on('vehicle:horn', (e) => { if (e.vehicle === this.ride?.v) this.horn = c.ctx.time; });
    if (c.tac.respray) c.tac.respray.watch = {
      sought: () => this.guise?.paint ?? '',
      painted: (v, _from, to) => this.painted(v, to),
    };
  }

  private get live() { const c = this.c; return c.level > 0 && !c.idle && !c.scripted && !c.h.indoors; }

  private get hidden() {
    const c = this.c, h = c.h, w = h.wanted, v = c.car;
    if (!v || h.seen || !this.live || v.kind === 'police' || w.grace > 0) return false;
    if (!w.searching && !h.everSeen && !h.lostTrail) return false;
    return this.T.arranged || cover(this.T.known, { id: v.id, kind: v.kind }) >= 0.7;
  }

  reset() {
    this.forget();
    this.known = this.sought = this.guise = this.took = null; this.text = '';
    this.warned = this.wary = this.passedAt = -99;
  }

  private forget() {
    this.eyes.drop(); this.old.set(null); this.offer.clear();
    this.rides.clear(); this.watchers.clear();
    this.ride = this.caller = this.by = null;
    this.eyed = false; this.suspicion = this.rate = this.bump = this.beat = 0; this.cause = ''; this.caught = false;
  }

  private moment(kind: string, at: XZ, text?: string) { this.c.ctx.events.emit('police:moment', { kind, at, text }); }
  private here(): XZ { const p = this.c.ctx.services.player.position; return [p.x, p.z]; }
  private say(topic: keyof typeof LINES, u?: Unit | null) {
    const l = LINES[topic], now = this.ride ? describe(this.ride.v) : 'car';
    this.c.radio(l[Math.floor(this.rng() * l.length)].replace('{old}', this.text).replace('{new}', now), u);
  }

  private learn() {
    const k = this.T.known ?? null, c = this.c;
    if (k === this.known) return;
    const same = !!k && !!this.known && k.id === this.known.id && !this.rides.size && !this.old.v;
    this.known = k;
    if (same) return;
    if (this.rides.size || this.old.v) this.forget();
    if (!k) { this.sought = this.guise = null; this.text = ''; return; }
    const p = c.ctx.services.player, mine = p.vehicle;
    const v = k.id === null ? null : mine?.id === k.id ? mine : c.ctx.services.vehicles.all.find((o) => o.id === k.id) ?? null;
    this.sought = v; this.guise = v ? guiseOf(v) : k.id === null ? null : { kind: k.kind, paint: '' };
    this.text = v || k.id === null ? describe(v) : this.T.look;
  }

  hush(crime: Crime, x: number, z: number) {
    const c = this.c, h = c.h, w = h.wanted;
    if (!this.live || h.seen) return false;
    if (crime === 'carjack') {
      const v = c.car;
      if (!v || v.kind === 'police' || !(w.searching || (h.everSeen && w.unseen > 0.3) || (h.lostTrail && w.grace <= 0))) return false;
      if (cover(this.T.known, { id: v.id, kind: v.kind }) < 0.7) return false;
      return !this.witness(x, z);
    }
    if ((crime === 'reckless' || crime === 'vandalism') && this.ride && this.hidden) {
      if (this.by) this.crash(0.6);
      else { this.ride.leak = Math.max(this.ride.leak, 0.4); c.tip([x, z]); }
      return true;
    }
    return false;
  }

  private witness(x: number, z: number) {
    const h = this.c.h;
    for (const u of [...h.cars, ...h.cops]) {
      if (isCar(u) ? ((u as Car).crew ?? 1) <= 0 || this.c.holder(u) === 'bait' : u.state === 'down') continue;
      const [ux, uz] = posOf(u);
      if (dist(ux, uz, x, z) < 40 && h.obs.sees(ux, uz, x, z)) return true;
    }
    return !!(h as { nearby?: { witnessed(x: number, z: number): boolean } }).nearby?.witnessed(x, z);
  }

  private crash(k: number) {
    if (k <= 0 || !this.by) return;
    const now = this.c.ctx.time;
    if (now - this.bumpAt < 1 && k < 1) return;
    this.bumpAt = now; this.bump += k;
  }

  private painted(v: Vehicle, to: string) {
    if (!this.live) return;
    this.learn();
    const like = this.guise ? Math.max(PAINTED, likeness(this.guise, { ...guiseOf(v), paint: to }) * 0.6) : PAINTED;
    if (this.caller?.v === v) { this.eyes.drop(); this.caller = null; }
    const r: Ride = { v, like, leak: 0, painted: true };
    this.rides.set(v.id, r);
    this.take(r);
    this.moment('resprayed', [v.position.x, v.position.z], this.text);
  }

  private take(r: Ride | null) {
    this.ride = r; this.eyed = false; this.suspicion = this.rate = this.bump = this.beat = 0; this.cause = ''; this.caught = false;
    this.watchers.clear(); this.by = null;
  }

  private board(v: Vehicle, stolen: boolean, fresh: boolean) {
    const c = this.c;
    let r = this.rides.get(v.id);
    if (r) { this.take(r); return; }
    const like = this.T.arranged ? ARRANGED : this.guise ? likeness(this.guise, guiseOf(v)) : AFOOT;
    r = { v, like, leak: 0, painted: this.T.arranged };
    this.rides.set(v.id, r);
    this.take(r);
    if (!fresh || this.T.arranged) return;
    const at: XZ = [v.position.x, v.position.z];
    this.moment('swapped', at, this.text);
    c.cue('trick', 0.5);
    const call = this.eyes.watch(v, stolen);
    if (call) {
      this.caller = r;
      c.toast(stolen ? 'That driver is calling it in. Get moving' : 'Someone saw you swap cars and is calling it in', 3.5);
    } else if (like >= ALIKE) c.toast(`Too close to the ${this.text} they want. Stay clear of cruisers`, 3.5);
    else c.toast(this.guise ? `Clean swap. They still want the ${this.text}. Drive calmly` : 'They are looking for someone on foot. Drive calmly', 3.5);
  }

  update(dt: number) {
    const c = this.c, h = c.h, w = h.wanted;
    this.learn();
    if (!this.text) return;
    c.cover.wanted = this.text;
    if (!this.live) { if (this.ride || this.old.v || this.offer.picks.length) this.forget(); return; }
    if (h.seen) { this.took = null; if (this.ride || this.old.v) this.forget(); return; }
    if (this.guise && this.sought) this.T.look = this.text;

    const v = c.car, took = this.took;
    if (this.hidden) { this.took = null; if (this.ride?.v !== v) this.board(v!, took?.v === v && took.stolen, took?.v === v && c.ctx.time - took.t < 3); }
    else if (this.ride) this.take(null);

    const left = this.sought;
    const gone = isAuto(left) && left !== v && left.driver === 'none' && (w.searching || this.old.v === left) && !(this.rides.get(left.id)?.painted);
    if (gone && this.old.v !== left && c.ctx.services.vehicles.all.includes(left)) this.old.set(left, this.text);
    else if (!gone && this.old.v) this.old.set(null);

    const got = this.eyes.update(dt);
    if (got === 'cut') { this.caller = null; c.toast('That witness is not calling anyone now', 2.5); }
    else if (got && this.caller) {
      const r = this.caller; this.caller = null;
      r.leak = Math.max(r.leak, got.leak);
      if (r === this.ride) { this.suspicion = Math.max(this.suspicion, LEAK.floor * got.leak); this.cause = 'leak'; }
      c.tip(got.at);
      this.say(got.driver ? 'robbed' : 'leak');
      this.moment('swap-leaked', got.at);
    }

    if ((this.beat -= dt) <= 0) {
      const span = BEAT - this.beat;
      this.beat = BEAT;
      this.think(span);
    }
    const r = this.ride;
    if (r) this.suspect(r, dt);
    if (this.old.v) c.marks.push(this.old.mark);
    const wants = w.searching && (r ? r.like >= ALIKE : !v || v === left);
    if (wants) this.offer.update(dt, this.known?.id ?? null, this.guise);
    if (wants) for (const k of this.offer.picks) if (k.v !== v && k.v.driver === 'none') c.marks.push(k.mark);
    if (this.eyes.call) c.marks.push(this.eyes.call.mark);
  }

  private think(dt: number) {
    const c = this.c, h = c.h;
    if (this.old.v) {
      if (this.old.found && this.old.unit) h.talkT = Math.max(h.talkT, 2);
      if (!c.ctx.services.vehicles.all.includes(this.old.v)) this.old.set(null);
      else {
        const u0 = this.old.unit, e = this.old.think(dt), at: XZ = [this.old.mark.at[0], this.old.mark.at[1]];
        if (e === 'found') {
          c.tip(at);
          this.say('found', this.old.unit);
          this.moment('oldcar', at, this.text);
        } else if (e === 'empty') {
          this.say('empty', u0);
          this.moment('oldcar-empty', at, this.text);
        }
      }
    }
    const r = this.ride, was = this.by;
    this.rate = 0; this.by = null; this.eyed = false;
    if (!r) return;
    const v = r.v, { x, y, z } = v.position, sp = c.speed, H = v.handling, now = c.ctx.time;
    const showy = Math.max(H && H.drift > 0.35 && sp > 6 ? 1 : 0, H?.boosting && sp > 10 ? 0.7 : 0, now - this.horn < 1.5 ? 0.8 : 0, v.indicator === 'hazard' || v.siren ? 0.8 : 0, v.speed < -5 ? 0.6 : 0);
    const env = c.ctx.services.env, light = (1 - 0.25 * (env?.night ?? 0)) * (env?.weather === 'fog' ? 0.6 : 1);
    const R = c.tac.refuge, still = sp < 2;
    const cap = this.T.blind > 0 || c.tac.deck?.tucked || c.tac.respray?.busy ? 0 : R && (R.kind !== 'lot' || still) ? shelterReach(R, c.level, still) * 1.5 : Infinity;
    let top = 0, sum = 0, cause: Cause = '';
    const eye = (u: Unit) => {
      if (!watching(u) || c.holder(u) === 'bait') return;
      const car = isCar(u), ux = car ? u.d.x : u.position.x, uz = car ? u.d.z : u.position.z, uy = car ? (u as Car).y ?? y : u.position.y;
      const d = dist(ux, uz, x, z);
      let e = this.watchers.get(u);
      if (e && !e.passed && e.near < PASS.near && d > PASS.gone) { e.passed = true; this.passed(u, e.peak); }
      if (d > WATCH.ahead) { if (e) e.dwelt = 0; return; }
      const [fx, fz] = yawForward(car ? u.d.yaw : u.yaw), front = ((x - ux) * fx + (z - uz) * fz) / (d || 1) > 0.2;
      const reach = Math.min(cap, (front ? (car ? WATCH.ahead : WATCH.foot) : WATCH.behind) * light);
      if (car && d < 8 && sp > 4 && this.ramming(v, u.v)) { this.by = u; this.crash(jolt(sp, true)); }
      if (d >= reach || Math.abs(uy - y) > 6 || !this.sees(ux, uy, uz, d, reach)) { if (e) e.dwelt = Math.max(0, e.dwelt - dt); return; }
      if (!e) this.watchers.set(u, (e = { dwelt: 0, near: d, peak: 0, passed: false }));
      e.near = Math.min(e.near, d); e.peak = Math.max(e.peak, this.suspicion);
      e.dwelt = d < LINGER.near ? e.dwelt + dt : Math.max(0, e.dwelt - dt);
      if (d < LINGER.near && sp < LINGER.slow) this.eyed = true;
      const g = gain({ d, reach, speed: sp, like: r.like, leak: r.leak, showy, dwelt: e.dwelt, level: c.level, alert: this.old.empty });
      sum += g.rate;
      if (g.rate >= top) { top = g.rate; cause = g.cause; if (!this.bump || !this.by) this.by = u; }
    };
    for (const u of h.cars) eye(u);
    for (const u of h.cops) eye(u);
    if (this.bump && !this.by) this.by = was;
    this.rate = top + (sum - top) * 0.25;
    if (cause) this.cause = cause;
    else if (now - this.bumpAt > 3) this.cause = '';
  }

  private ramming(v: Vehicle, o: Vehicle) {
    const vel = this.c.ctx.services.player.velocity, dx = o.position.x - v.position.x, dz = o.position.z - v.position.z, d = Math.hypot(dx, dz) || 1;
    if ((vel.x * dx + vel.z * dz) / d < 4) return false;
    return sink(v.position.x, v.position.z, v.yaw, v.size.x / 2 + 0.2, v.size.z / 2 + 0.2, { x: o.position.x, z: o.position.z, vx: 0, vz: 0, hw: o.size.x / 2, hl: o.size.z / 2, yaw: o.yaw }) > 0;
  }

  private sees(x: number, y: number, z: number, d: number, reach: number) {
    if (d < 6) return true;
    const c = this.c, p = c.ctx.services.player.position;
    if (!c.h.obs.sees(x, z, p.x, p.z) || c.tac.veil?.clear(x, y, z, reach) === false) return false;
    const dx = p.x - x, dy = p.y - y, dz = p.z - z, l = Math.hypot(dx, dy, dz) || 1;
    const hit = c.ctx.physics?.raycast({ x, y: y + 1.6, z }, { x: dx / l, y: dy / l, z: dz / l }, l, GROUP.static);
    return !(hit && /landmark|building/i.test(hit.tag?.kind ?? '') && hit.dist < l - 1.5 && hit.dist > 1);
  }

  private passed(u: Unit, peak: number) {
    const c = this.c, w = c.h.wanted, now = c.ctx.time;
    if (this.caught || Math.max(peak, this.suspicion) > WARN || c.speed < 4 || c.speed > CALM + 2 || !w.searching || now - this.passedAt < PASS.rest) return;
    this.passedAt = now;
    c.credit('Slipped past', PASS.credit);
    c.cue('near_miss', 0.5);
    this.say('passed', u);
    c.teach('swap-pass', 'Slipped right past them. Keep it calm', 3);
    this.moment('slipped-past', this.here());
  }

  private suspect(r: Ride, dt: number) {
    const c = this.c, now = c.ctx.time, floor = LEAK.floor * r.leak * 0.6;
    if (this.bump) { this.suspicion += this.bump; this.bump = 0; this.cause = 'crash'; }
    if (this.by) this.suspicion += this.rate * dt;
    else this.suspicion = Math.max(Math.min(this.suspicion, floor), this.suspicion - FADE * dt);
    this.suspicion = clamp(this.suspicion, 0, 1);
    const s = this.suspicion, K = c.cover;
    if (s >= 1 && this.by) {
      if (!this.caught) { this.caught = true; this.moment('unmasked', this.here(), ADVICE[this.cause]); }
      c.spot(this.by);
    }
    K.suspicion = Math.max(K.suspicion, s);
    const mine = hiddenBy(r.like, r.leak, s);
    if (mine > K.hidden) { K.hidden = mine; K.why = r.painted ? 'Fresh paint' : 'Different car'; }
    if (s >= WARN && this.by) {
      const said = ADVICE[this.cause];
      c.help(said); c.warn(said);
      if (now - this.warned > 12 && s < 1) { this.warned = now; c.toast(said, 2.5); c.cue('warn', 0.5); this.moment('suspected', this.here(), said); }
      if (s > 0.6 && s < 1 && now - this.wary > 20) { this.wary = now; this.say('wary', this.by); }
    } else if (c.h.wanted.searching && (!c.status.help || c.status.help === 'Wrong description' || c.status.help === 'Clear of the search')) {
      c.help(this.eyes.call && this.caller === r ? 'A witness is calling in your swap' : r.like >= ALIKE ? 'Looks like the wanted car. Keep clear' : this.guise ? `They want the ${this.text}` : 'They want someone on foot');
    }
  }

  limit(cap: number) { return this.hidden ? 0 : cap; }
  mapReach() { return this.hidden && !(this.T.blind > 0) ? WATCH.ahead : 0; }
  airSight() { return !this.hidden || this.c.speed > CALM + 4; }
  cool(rate: number) {
    const r = this.ride;
    if (!r) return rate;
    if (this.eyed || (this.by && this.suspicion >= WARN)) return 0;
    return rate * cooling(r.like, r.leak, this.suspicion, this.c.speed);
  }
  steer(u: Cruiser, dt: number) { return this.old.unit === u && this.old.steer(u, dt); }
  searchSpot(o: Officer) { return this.old.spotFor(o); }
}

export const make: MakeLayer = (c) => new Swap(c);
