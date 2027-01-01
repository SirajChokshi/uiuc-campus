import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawFromDir } from '../../../core/geo.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { RiderMood, RideStop } from '../cabby-core/api.ts';
import { CABBY_COLOR, type DriveSample, type JudgeCue, type Passengers, type PlanRide, type RideHooks, type Verdict } from '../cabby-core/parts.ts';
import { distance } from '../controls/units.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { Gauge, GaugePanel, Session, StepScript } from '../packs.ts';
import type { Plan, Step } from '../plan.ts';
import { allowed, calmCast, calmOffer, ridersMayBeHurt } from '../peaceful-cabby/index.ts';
import { keepOwn } from '../peaceful-cabby/booked.ts';
import { noHits } from '../peaceful-cabby/safe.ts';
import { rngFrom } from '../sites.ts';
import { aboutRider, keepOffer } from '../cabby-core/gender.ts';
import { spokenBy } from '../cabby-core/speaker.ts';
import { RECOVER, Riders, seeOff } from './cast.ts';
import { Clock } from './clock.ts';
import { Leg, sane } from './leg.ts';
import { bill, loopOf, settleUp, starsOf, starText, type Bill } from './pay.ts';
import { farewell, Voice } from './voice.ts';
import { Pull, queued, zoneOf } from './zone.ts';

export const AWAY = 20;
export const APPEAR = 180, GREET = 55, HAIL = 28;
export const TEXT_AFTER = 2.5, TEXT_GAP = 7;
export const ASK_AFTER = 12;
export const ALIGHT = 3.5;
const CALM = 0.8;
const GOLD = '#ffd38a';

type Stage = 'car' | 'pickup' | 'board' | 'ride' | 'drop' | 'over';

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const where = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];
const place = (s: RideStop) => (s.street && (!s.name || s.name === s.street) ? `on ${s.street}` : `near ${s.name}`);
const facing = (s: RideStop) => (dist(s.curb, s.at) > 0.5 ? yawFromDir(s.at[0] - s.curb[0], s.at[1] - s.curb[1]) : s.yaw);

export const patience = (far: number, party: number) => clamp(4.5 + far / 1.8 + (Math.max(1, party) - 1) * 1.5, 6, 14);
export const LONGEST = 16;

const MOODS = ['Fuming', 'Unimpressed', 'Content', 'Happy', 'Delighted'];
export const moodWord = (stars: number) => MOODS[starsOf(stars) - 1];

function hintFor(c: JudgeCue, mood: RiderMood): string {
  switch (c) {
    case 'ouch': return 'Rough ride';
    case 'late': return 'Running behind';
    case 'slow': return mood === 'gentle' || mood === 'vip' || mood === 'star' ? 'Ease off the gas' : 'Pick up the pace';
    case 'idle': return 'Get moving';
    case 'lost': return 'Head back to the route';
    case 'stunt': return mood === 'thrill' || mood === 'hurry' ? '{She} loved that!' : 'Easy now';
    case 'horn': case 'near': case 'chat': case 'favor': return '';
    default: { const never: never = c; void never; return ''; }
  }
}

export class Sampler {
  readonly s: DriveSample = { dt: 0, speed: 0, accel: 0, lateral: 0, drift: 0, airborne: false, metresLeft: 0 };
  private speed?: number;
  private yaw = 0;
  private accel = 0;
  private lateral = 0;
  reset() { this.speed = undefined; this.accel = this.lateral = 0; }
  read(car: Vehicle, dt: number, left: number): DriveSample {
    const s = this.s, h = car.handling, v = sane(car.speed);
    s.dt = dt; s.speed = v; s.metresLeft = left;
    if (h) {
      s.accel = sane(h.accel); s.lateral = sane(h.lateral); s.drift = sane(h.drift); s.airborne = !!h.airborne;
    } else {
      if (this.speed !== undefined && dt > 0) {
        const k = Math.min(1, dt * 6);
        this.accel += (clamp((v - this.speed) / dt, -30, 30) - this.accel) * k;
        this.lateral += (clamp((wrapAngle(car.yaw - this.yaw) / dt) * v, -30, 30) - this.lateral) * k;
      }
      s.accel = this.accel; s.lateral = this.lateral; s.drift = 0; s.airborne = false;
    }
    this.speed = v; this.yaw = car.yaw;
    return s;
  }
}

function park(s: Session, car: Vehicle, dt: number) {
  const b = car.body;
  if (Math.abs(car.speed) > 1.2 && b?.isValid?.() && b.isDynamic()) {
    const l = b.linvel(), v = Math.hypot(l.x, l.z);
    if (v > 1.2) { const k = Math.max(0, v - 9 * dt) / v; b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true); return; }
  }
  s.hold(car);
}

class Ride {
  private k: RideHooks;
  private car: Vehicle;
  private who: string;
  private s!: Session;
  readonly plan: Plan;
  private stage: Stage = 'pickup';
  private t = 0;
  private riders!: Riders;
  private party?: Passengers;
  private spawned = false;
  private busy = false;
  private voice: Voice;
  private clock = new Clock();
  private sampler = new Sampler();
  private leg!: Leg;
  private pull!: Pull;
  private via?: Pull;
  private asked = false;
  private unmark?: () => void;
  private away = 0;
  private calm = 0;
  private look = 0;
  private greeted = -99;
  private hailed = false;
  private texts = 0;
  private nextText = TEXT_AFTER;
  private ordered = false;
  private waited = 0;
  private limit = 8;
  private gap = Infinity;
  private settled?: Bill;
  private why?: string;
  private ended = false;
  private panel: GaugePanel = { title: '', gauges: [], aside: '', line: '', note: '' };
  private mood: Gauge = { name: 'Mood', value: 1 };
  private flash = '';
  private flashLeft = 0;
  private bursts: { at: XZ; color: string }[] = [];
  private climbed = false;
  private idle = 0;
  private seated = 0;
  private paid = false;
  private carAt: XZ = [0, 0];
  private steps: Record<Exclude<Stage, 'over'>, Step>;

  constructor(k: RideHooks) {
    const rough = !calmOffer(k.offer);
    k.cast = calmCast(keepOffer(k.offer, k.cast));
    if (rough) { k.offer.rider = k.cast.rider; if (k.offer.via) delete k.offer.via; }
    this.k = k; this.car = k.car;
    const { offer, cast } = k, { pickup, dropoff } = offer;
    this.who = offer.rider.name;
    this.voice = new Voice(cast.lines, { say: (text, cut) => this.speak(text, cut) }, rngFrom(`cabby.${offer.id}.${offer.rider.seed}`));
    const step = (text: string, at: XZ, script: StepScript, yaw?: number): Step => ({ type: 'custom', text, at, radius: 10, ...(yaw === undefined ? {} : { yaw }), script });
    const group = offer.rider.party > 1 ? `${this.who}’s group` : this.who;
    this.steps = {
      car: step('Get in your car (F)', this.spot(), {
        enter: () => this.enter('car'),
        tick: () => { this.steps.car.at = this.spot(); if (this.driving) this.go('pickup'); },
        draw: (_s, fx) => this.markCar(fx),
      }),
      pickup: step(`Pick up ${this.who} ${place(pickup)}`, pickup.at, {
        enter: (s) => this.toPickup(s),
        tick: (_s, dt) => this.approach(dt),
        draw: (_s, fx) => this.drawPickup(fx),
      }, pickup.yaw),
      board: step(`Wait for ${group}`, pickup.at, {
        enter: (s) => this.toBoard(s),
        tick: (s, dt) => this.boarding(s, dt),
        hide: () => this.away === 0,
        draw: (_s, fx) => { if (this.away > 0) this.markCar(fx); },
      }),
      ride: step(`Drive ${this.who} to ${dropoff.name}`, dropoff.at, {
        enter: (s) => this.toRide(s),
        tick: (s, dt) => this.riding(s, dt),
        draw: (_s, fx) => this.drawRide(fx),
      }, dropoff.yaw),
      drop: step(`Drop off ${this.who}`, dropoff.at, {
        enter: (s) => this.toDrop(s),
        tick: (s, dt) => this.dropping(s, dt),
        hide: () => true,
      }),
    };
    const { car, ...rest } = this.steps;
    this.plan = {
      steps: [...(this.car.driver === 'player' ? [] : [car]), ...Object.values(rest)],
      reward: offer.fare,
      script: {
        police: false, traffic: 0.7, retry: false, holdsTravel: true, skate: false,
        timeout: this.gaveUp(),
        begin: (s) => this.begin(s),
        tick: (s, dt) => this.tick(s, dt),
        draw: (s, fx) => { for (const b of this.bursts.splice(0)) { const g = s.ground(b.at); fx.burst(g.x, g.y, g.z, b.color); } },
        end: (s, ok) => this.end(s, ok),
      },
    };
  }

  private gaveUp() { return `${this.who} ran out of patience`; }
  private get driving() { return this.s.car === this.car; }
  private get here(): XZ { return where(this.car); }
  private spot(): XZ { this.carAt[0] = this.car.position.x; this.carAt[1] = this.car.position.z; return this.carAt; }
  private get color() { return this.s.color || CABBY_COLOR; }
  private queued = () => { const vs = this.s.ctx.services.vehicles; return queued(this.car, this.pull.zone.at, vs?.near && ((x, z, r) => vs.near(x, z, r))); };
  private get guide(): Path | undefined { return (this.s as Session & { run?: { guide?: Path } }).run?.guide; }

  private enter(stage: Stage) { this.stage = stage; this.t = 0; this.ordered = false; this.waited = 0; }
  private go(stage: Exclude<Stage, 'over'>) { this.s.goto(this.s.plan.steps.indexOf(this.steps[stage])); }
  private fail(why: string) { if (this.ended || this.why) return; this.why = why; this.s.fail(why); }

  private begin(s: Session) {
    this.s = s;
    const { offer, cast, live, judge } = this.k, steps = s.plan.steps, has = steps[0] === this.steps.car;
    if (this.driving && has) steps.shift();
    else if (!this.driving && !has) steps.unshift(this.steps.car);
    this.stage = this.driving ? 'pickup' : 'car';
    live.viaDone = false;
    live.quality = sane(judge.quality, 1); live.stars = starsOf(judge.stars); live.gauges = judge.gauges ?? [];
    this.panel.title = offer.rider.tag ? `${this.who} · ${offer.rider.tag}` : this.who;

    noHits(s);
    keepOwn(s.ctx, this.car);
    this.riders = new Riders(s.ctx, {
      activity: s.activity, name: this.who, party: offer.rider.party, looks: cast.looks,
      seeds: (cast.looks ?? []).map((l) => l.seed).filter((n): n is number => typeof n === 'number'),
      shut: () => this.stage === 'ride' || this.stage === 'drop' || (this.stage === 'board' && this.ordered),
      over: () => this.ended,
      bumped: (o) => { if (o.cause === 'vehicle') this.say('Watch out for your rider'); },
      recovered: () => { this.greeted = -99; },
    });

    s.on('vehicle:crash', (e) => { if (e.vehicle === this.car || e.other === this.car) this.crash(e.force); });
    s.on('ped:hit', (e) => { if (e.byPlayer && e.cause === 'vehicle' && (!e.vehicle || e.vehicle === this.car)) this.crash(Math.max(12, sane(e.speed ?? Math.abs(this.car.speed)))); });
    s.on('vehicle:horn', (e) => { if (e.vehicle === this.car) this.honk(); });
    s.on('vehicle:wrecked', (e) => { if (e.vehicle === this.car && this.stage !== 'drop') this.fail('Your car is wrecked'); });

    this.k.phase('toPickup');
    this.leg = new Leg(this.k.routes, offer.pickup.at, offer.pickupMetres, offer.pickupSeconds);
    this.appear();
  }

  private end(s: Session, ok: boolean) {
    if (this.ended) return;
    this.ended = true;
    this.stage = 'over';
    this.riders?.stop();
    this.unmark = undefined;
    s.gauges = null;
    const p = this.party;
    if (p) {
      try { if (!ok) p.dismiss(); } catch (e) { console.warn('[cabby] riders', e); }
      seeOff(s.ctx, p);
    }
    let why = this.why;
    if (!ok && !why) {
      const c = loopOf(s)?.cause;
      if (c && (c[0] === 'failed' || c[0] === 'down') && c[1]) why = c[1];
    }
    this.k.ended(ok, ok ? undefined : why);
  }

  private tick(s: Session, dt: number) {
    if (dt <= 0 || this.ended) return;
    this.t += dt; this.calm -= dt; this.flashLeft -= dt;
    if (this.stage !== 'drop' && (this.look -= dt) <= 0) {
      this.look = 0.25;
      const lost = this.lost();
      if (lost) { this.fail(lost); return; }
    }
    if (this.party) this.busy = this.tend(dt);
    if (this.stage === 'pickup' || this.stage === 'board' || this.stage === 'ride') this.watchSeat(dt);
    if (this.ended) return;
    if (this.stage !== 'drop' && this.stage !== 'car') this.clock.tick(s, this.k.judge.limit, dt, this.stage === 'board');
    this.voice.tick(dt, this.driving || this.stage === 'drop');
  }

  private lost(): string {
    const vs = this.s.ctx.services.vehicles, car = this.car;
    if (vs?.all && !vs.all.includes(car)) return 'Your car is gone';
    if (car.health <= 0) return 'Your car is wrecked';
    const st = vs?.status?.(car);
    if (st && !st.drivable) return st.condition === 'flooded' ? 'Your car is flooded' : 'Your car is wrecked';
    return '';
  }

  private watchSeat(dt: number) {
    const s = this.s, step = s.step, P = s.ctx.services.player;
    if (this.driving) {
      if (this.away > 0) {
        this.away = 0; this.sampler.reset();
        step.at = this.stage === 'ride' ? this.k.offer.dropoff.at : this.k.offer.pickup.at;
        step.progress = undefined;
        if (this.stage !== 'board') this.show();
      }
      return;
    }
    if (P?.vehicle === this.car && P.mode === 'locked') return;
    if (this.away === 0) {
      s.hud.toast(this.stage === 'ride' ? `Get back in your car. ${this.who} is waiting` : 'Get back in your car', 3);
      s.ctx.services.feedback?.cue?.('warn', { strength: 0.4 });
      this.pull?.reset();
      s.gauges = null;
    }
    this.away += dt;
    step.at = this.spot();
    step.progress = `Get back in · ${Math.max(0, Math.ceil(AWAY - this.away))} s`;
    if (this.away >= AWAY) this.fail(this.stage === 'ride' ? `You left ${this.who} sitting in the car` : 'You left your car behind');
  }

  private appear(force = false) {
    if (this.spawned) return;
    const { pickup } = this.k.offer;
    if (!force && (dist(this.s.here, pickup.curb) > APPEAR || this.s.indoors)) return;
    this.spawned = true;
    try { this.party = this.riders.make(pickup.curb, () => this.k.passengers(this.s, this.k.cast, pickup.curb, facing(pickup))); }
    catch (e) { console.warn('[cabby] riders', e); }
  }
  private tend(dt: number) {
    try { return !!this.party!.tick(dt); } catch (e) { console.warn('[cabby] riders', e); this.party = undefined; return false; }
  }
  private order(f: (p: Passengers) => void) {
    if (!this.party) return;
    try { f(this.party); } catch (e) { console.warn('[cabby] riders', e); }
  }
  private get waiting(): XZ { const p = this.party?.position; return p && Number.isFinite(p[0]) && Number.isFinite(p[1]) ? p : this.k.offer.pickup.curb; }

  private speak(text: string, cut: boolean) {
    if (!allowed(text)) return;
    if (cut) this.s.hush();
    this.tell(this.who, text);
    this.k.live.said = text;
  }
  private tell(who: string, text: string) {
    const g = this.k.offer.rider.gender;
    if (g) spokenBy(this.s.hud, this.who, g, text);
    this.s.say(who, text);
  }
  private say(note: string, secs = 3) { if (note && allowed(note)) { this.flash = note; this.flashLeft = secs; } }

  private text() {
    const line = this.k.cast.lines.text?.[this.texts++];
    this.nextText = this.t + TEXT_GAP;
    if (!line || !allowed(line)) return;
    this.k.live.said = line;
    this.k.said(line);
    const app = this.s.ctx.services.activities?.cabby;
    if (!app?.presents && !app?.opener) {
      this.tell(`${this.who} (text)`, line);
      this.s.ctx.services.audio?.play('message', { volume: 0.4 });
    }
  }

  private hail() {
    if (this.hailed) return;
    this.hailed = true;
    const line = this.k.cast.lines.hail;
    if (!line || !this.party || !allowed(line)) return;
    this.order((p) => p.say(line));
    this.k.live.said = line;
  }

  private listen() {
    for (let i = 0; i < 6; i++) {
      const c = this.k.judge.cue();
      if (!c) return;
      if (c === 'chat' && this.k.live.viaDone) continue;
      if (this.stage === 'ride') {
        this.say(aboutRider(hintFor(c, this.k.offer.rider.mood), this.k.offer.rider));
        this.voice.cue(c);
      }
    }
  }

  private crash(force: number) {
    if (this.stage !== 'ride' || !this.driving || !(force > 0)) return;
    this.k.judge.crash(force);
    if (force >= 4 && this.calm <= 0) {
      this.calm = CALM;
      this.say('Rough ride');
      try { loopOf(this.s)?.cards?.jolt?.(); } catch {   }
    }
  }
  private honk() {
    if (!this.driving) return;
    if (this.stage === 'ride') this.k.judge.horn();
    else if (this.stage === 'pickup' && this.party && dist(this.here, this.waiting) < GREET + 15) { this.greet(true); this.hail(); }
  }
  private greet(now = false) {
    if (!this.party || this.riders.held || (!now && this.t - this.greeted < 6)) return;
    this.greeted = this.t;
    this.order((p) => p.greet(this.car));
  }

  private track(dt: number) {
    const live = this.k.live, j = this.k.judge;
    const fresh = this.leg.tick(this.here, dt, this.away > 0 ? undefined : this.guide);
    if (fresh) { live.metresLeft = this.leg.left; live.secondsLeft = this.leg.seconds; live.progress = this.leg.progress; }
    live.quality = clamp(sane(j.quality, 1), 0, 1); live.stars = starsOf(j.stars);
    if (fresh) live.gauges = j.gauges ?? [];
    return fresh;
  }
  private arrive() { this.leg.finish(); const l = this.k.live; l.metresLeft = 0; l.secondsLeft = 0; l.progress = 1; }

  private show() {
    const { offer, live } = this.k, g = this.panel, note = this.flashLeft > 0 ? this.flash : '';
    if (this.stage === 'pickup') {
      const wait = live.gauges?.[0];
      g.gauges = wait && wait.value < 0.98 ? (g.gauges[0] === wait ? g.gauges : [wait]) : [];
      g.aside = Number.isFinite(offer.rider.rating) ? `${offer.rider.rating.toFixed(2)} ★` : '';
      g.line = `To ${offer.dropoff.name} · $${offer.fare}`;
      g.note = note || (offer.rider.note ? `“${offer.rider.note}”` : offer.rider.hint ?? '');
    } else {
      const given = live.gauges?.length ? live.gauges : null;
      this.mood.value = live.quality;
      g.gauges = given ?? (g.gauges[0] === this.mood ? g.gauges : [this.mood]);
      g.aside = starText(live.stars);
      g.line = `${moodWord(live.stars)} · $${offer.fare} fare`;
      const via = offer.via;
      g.note = note || (via && this.asked && !live.viaDone
        ? (this.via && dist(this.here, via.stop.at) < 35 ? 'Slow to a stop for the bonus' : `Optional stop: ${via.stop.name}${via.extra > 0 ? ` (+$${via.extra})` : ''}`)
        : this.t < 10 ? offer.rider.hint ?? '' : '');
    }
    this.s.gauges = g;
  }

  private toPickup(s: Session) {
    this.enter('pickup');
    this.greeted = -99;
    this.pull = new Pull(zoneOf(this.k.offer.pickup, s.ctx.geo, 11), 3, 0.35, 1.2);
    this.track(0);
    this.show();
  }

  private approach(dt: number) {
    this.appear();
    this.k.judge.approach(dt);
    const fresh = this.track(dt), step = this.steps.pickup;
    this.listen();
    if (!this.driving) return;
    const here = this.here, gap = dist(here, this.waiting);
    if (this.t > this.nextText && gap > GREET) this.text();
    if (gap < GREET) this.greet();
    if (gap < HAIL) this.hail();
    const held = this.riders.held;
    const there = this.pull.tick(here, this.car.speed, dt, this.party && dist(this.waiting, this.k.offer.pickup.at) < 30 ? this.waiting : undefined, this.queued);
    if (there && !held) { this.go('board'); return; }
    if (there) this.waited += dt; else this.waited = 0;
    if (this.waited > RECOVER) { this.riders.free(); this.go('board'); return; }
    step.progress = held && this.pull.near ? `Waiting for ${this.who}` : this.pull.inside ? 'Stop here' : undefined;
    if (fresh) this.show();
  }

  private toBoard(s: Session) {
    this.enter('board');
    this.appear(true);
    this.arrive();
    this.voice.clear();
    s.gauges = null;
    this.gap = dist(this.here, this.waiting);
    this.limit = patience(this.gap, this.k.offer.rider.party);
    this.climbed = false; this.idle = this.seated = 0;
    this.k.phase('boarding');
  }

  private cutShort = false;
  private resumed = false;

  private boarding(s: Session, dt: number): boolean {
    if (!this.driving) { this.cutShort = true; return false; }
    if (this.cutShort) {
      this.cutShort = false;
      if (this.ordered) {
        this.resumed = true;
        this.waited = this.idle = this.seated = 0; this.climbed = false;
        this.gap = dist(this.here, this.waiting);
        this.limit = patience(this.gap, this.k.offer.rider.party);
      }
    }
    park(s, this.car, dt);
    this.waited += dt;
    if (!this.ordered) {
      if (Math.abs(this.car.speed) > 1 && this.waited < 0.8) return false;
      this.riders.free();
      this.ordered = true;
      this.order((p) => p.board(this.car));
      return false;
    }
    const p = this.party;
    if (!p) return this.waited > 0.8;
    if (this.busy) { this.climbed = true; this.idle = 0; } else this.idle += dt;
    const gap = dist(this.here, this.waiting);
    if (gap < this.gap - 0.5) { this.gap = gap; this.limit = Math.min(LONGEST, Math.max(this.limit, this.waited + 3)); }
    this.seated = p.aboard ? this.seated + dt : 0;
    if (this.waited > this.limit || this.seated > 3) return true;
    if (this.busy || this.waited < 0.5) return false;
    return p.aboard || (!this.resumed && this.climbed && this.idle > 1.5);
  }

  private toRide(s: Session) {
    const { offer, cast, routes } = this.k;
    this.enter('ride');
    this.sampler.reset(); this.calm = 0;
    this.leg = new Leg(routes, offer.dropoff.at, offer.tripMetres, offer.tripSeconds);
    this.pull = new Pull(zoneOf(offer.dropoff, s.ctx.geo), 3.5, 0.35, 1.5);
    this.k.phase('riding');
    const asked = !!offer.via?.ask && !!cast.lines.hello?.includes(offer.via.ask);
    this.voice.cut(cast.lines.hello);
    if (offer.via) {
      this.via = new Pull(zoneOf(offer.via.stop, s.ctx.geo, 16), 6, 0.5);
      this.voice.favor = () => this.ask();
      if (asked) this.ask(true);
    }
    this.track(0);
    this.show();
  }

  private ask(said = false) {
    const via = this.k.offer.via;
    if (!via || this.asked || this.k.live.viaDone) return;
    this.asked = true;
    this.voice.favor = undefined;
    if (!said) this.voice.tell(via.ask || this.k.cast.lines.favor?.ask, undefined, 2);
    this.unmark = this.s.marker({ id: 'activities.favor', at: via.stop.at, kind: 'stop', label: `Optional stop: ${via.stop.name}`, color: GOLD, icon: 'star' });
    this.show();
  }

  private favored(s: Session) {
    const via = this.k.offer.via!;
    this.k.live.viaDone = true; this.asked = true; this.voice.favor = undefined;
    this.unmark?.(); this.unmark = undefined;
    this.k.judge.favored();
    this.voice.clear();
    this.voice.cut(via.thanks || this.k.cast.lines.favor?.thanks);
    s.eco.cue?.('pickup');
    this.bursts.push({ at: via.stop.at, color: GOLD });
    this.say(via.extra > 0 ? `Bonus stop made · +$${via.extra}` : 'Bonus stop made', 4);
    this.track(1);
    this.show();
  }

  private riding(s: Session, dt: number) {
    const { judge, offer, live } = this.k;
    const fresh = this.track(dt);
    if (!this.driving) return;
    const here = this.here;
    judge.drive(this.sampler.read(this.car, dt, this.leg.left));
    this.listen();

    const via = offer.via;
    if (via && this.via && !live.viaDone) {
      const d = dist(here, via.stop.at);
      if (!this.asked && (this.t > ASK_AFTER || d < 80)) this.ask();
      if (this.via.tick(here, this.car.speed, dt)) this.favored(s);
    }
    if (this.pull.tick(here, this.car.speed, dt, undefined, this.queued)) { this.go('drop'); return; }
    const step = this.steps.ride;
    if (this.pull.inside) step.progress = 'Stop here';
    else if (this.via?.inside && !live.viaDone) step.progress = 'Stop for the bonus';
    else if (fresh || step.progress === 'Stop here' || step.progress === 'Stop for the bonus') {
      step.progress = via && this.asked && !live.viaDone ? `Optional stop ${distance(dist(here, via.stop.at))}` : undefined;
    }
    if (fresh) this.show();
  }

  private toDrop(s: Session) {
    this.enter('drop');
    this.arrive();
    this.unmark?.(); this.unmark = undefined;
    this.clock.stop(s);
    s.gauges = null;
    this.voice.clear();
    const v: Verdict = this.k.judge.verdict();
    this.settled = bill(s, v);
    const live = this.k.live;
    live.quality = clamp(sane(v.quality, live.quality), 0, 1); live.stars = starsOf(v.stars);
    this.k.phase('dropoff');
    this.voice.cut(farewell(this.k.cast.lines, starsOf(v.stars), !!this.k.offer.via && !live.viaDone));
  }

  private dropping(s: Session, dt: number): boolean {
    if (this.driving) park(s, this.car, dt);
    this.waited += dt;
    if (!this.ordered) {
      if (this.driving && Math.abs(this.car.speed) > 1 && this.waited < 0.8) return false;
      this.ordered = true; this.waited = 0;
      this.order((p) => p.leave(this.k.offer.dropoff.door));
      return false;
    }
    const p = this.party;
    const climbing = !!p && (this.busy || p.aboard || this.stillIn());
    if (this.driving && (this.waited < 0.6 || (climbing && this.waited < ALIGHT))) return false;
    this.pay(s);
    return true;
  }
  private stillIn() { return this.riders.known.some((q) => q.alive && q.actor?.vehicle === this.car); }

  private pay(s: Session) {
    if (this.paid || !this.settled) return;
    this.paid = true;
    try { this.k.done(this.settled.verdict, s); } catch (e) { console.error('[cabby] done', e); }
    settleUp(s, this.settled);
  }

  private markCar(fx: Markers) {
    const { x, z } = this.car.position, [px, pz] = this.s.here, d = Math.hypot(px - x, pz - z);
    if (d < 10) return;
    if (d < 60) fx.cue(x, z, this.color, this.s.icon);
    else fx.beacon(x, z, 3, this.color, this.s.icon);
  }
  private drawPickup(fx: Markers) {
    if (this.away > 0) { this.markCar(fx); return; }
    const { at } = this.k.offer.pickup;
    fx.beacon(at[0], at[1], 4, this.color, this.s.icon);
    if (this.party && dist(this.here, this.waiting) < 90) { const [x, z] = this.waiting; fx.cue(x, z, this.color, this.s.icon); }
  }
  private drawRide(fx: Markers) {
    if (this.away > 0) { this.markCar(fx); return; }
    const { dropoff, via } = this.k.offer;
    fx.beacon(dropoff.at[0], dropoff.at[1], 4, this.color, this.s.icon);
    if (via && this.asked && !this.k.live.viaDone) fx.beacon(via.stop.at[0], via.stop.at[1], 4, GOLD, 'collectibles', true);
  }
}

export const planRide: PlanRide = (hooks) => new Ride(hooks).plan;
