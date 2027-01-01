import type { XZ } from '../../../../../core/data.ts';
import { dist } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { COOL, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { handedIn } from '../../../play-fix/garage/pickup.ts';
import { pick } from '../../../sites.ts';
import { gigDef, type Folk, type Gig, type Hint, type Offer, type Place, type Run } from '../contract.ts';
import { clamp, mix, mmss } from '../rules.ts';
import { ramp } from '../temper.ts';
import { Careful, clockBar, DEZ, fill, offWay, Passing, pct, Sensor, start, tone } from './common.ts';
import { Knocks, rideGrade, Sour, Stretch } from './feel.ts';
import { BREATHER, BREATHERS, CROWD, ERRANDS, RIDERS, SHOWS, STYLES, type Mood, type StopKind, type StyleKind } from './lines.ts';
import { friendLook } from '../people.ts';

interface StopAsk { kind: 'stop'; how: StopKind; place: Place; what: string; ask: string; thanks: string; icon: Icon; wait: number;   cost: number }
interface StyleAsk { kind: 'style'; how: StyleKind; need: number; span: number }
type Ask = StopAsk | StyleAsk;
interface Data { asks: Ask[];   par: number }

const BRISK = 14, CALM = 13;
const rough = (f: Sensor) => Math.max(f.strain(), f.speed / 18, f.boosting ? 2 : 0);

class Tagalong implements Gig {
  private r: Run; private o: Offer<Data>; private d: Data; private m: Mood; private who: string;
  private bumps: Knocks; private sour = new Sour(); private stretch = new Stretch(); private feel: Sensor; private easy: Careful;
  private stage: 'board' | 'ride' | 'out' | 'done' = 'board';
  private t = 0; private wait = 0; private next = 0; private gap = 1.5;
  private now: Ask | null = null; private held = 0; private age = 0; private honked = false;
  private pass: Passing | null = null; private offs: (() => void)[] = []; private crowd: Folk[] = []; private met = false;
  private granted = 0; private settled = 0; private credit = 0; private knockAt = -9; private late = false; private moment = '';

  constructor(r: Run, o: Offer<Data>) { this.r = r; this.o = o; this.d = o.data; this.m = o.variant as Mood; this.who = o.client.name; this.feel = new Sensor(r); this.easy = new Careful(r); this.bumps = new Knocks(r.rng); }

  begin() {
    this.r.keepsClient = true;
    for (const a of this.d.asks) if (a.kind === 'stop') for (const at of this.spots(a)) this.r.expect?.(at, a.place.yaw + Math.PI / 2, { look: friendLook(undefined, a.place.name, 'friend', Math.round(Math.abs(at[0] * 31 + at[1]))), anim: 'idle', role: 'extra' });
    this.r.on('vehicle:horn', (e) => {
      const a = this.now;
      if (e.vehicle !== this.r.car || a?.kind !== 'stop' || a.how !== 'show' || this.honked || !this.r.near(a.place.lane, 30)) return;
      this.honked = true;
      for (const f of this.crowd) f.play('cheer_jump', 2);
      this.r.sound('cheer', 0.6);
    });
  }
  private get rider() { const c = this.r.client; return c && !c.gone ? c : null; }

  haul() {
    const r = this.r, c = this.rider;
    if (c && r.car) { c.board(r.car); r.goal(`Wait for ${this.who} to get in`, r.lot.at); }
    else this.go();
  }
  private go() { this.stage = 'ride'; this.home(); }
  private get par() { return this.d.par + this.credit; }
  private home() { this.r.goal(`Drive ${this.who} to ${this.r.lot.name}`, this.r.lot.at); }

  private get done() { return this.granted - this.declined / 2; }
  get mood() {
    const n = Math.max(1, this.settled);
    return clamp((this.settled ? this.granted / n : 0.6) - this.sour.now(this.t));
  }

  drive(dt: number) {
    const r = this.r, c = this.rider;
    if (this.stage === 'board') {
      this.wait += dt;
      if (!c || c.riding || this.wait > 10) { this.go(); r.sound('car_door', 0.6); }
      return;
    }
    if (this.stage === 'out') {
      this.wait += dt;
      if (this.wait > 8 || !c) this.stage = 'done';
      return;
    }
    if (this.stage === 'done') return;
    this.t += dt;
    this.feel.sense(dt);
    if (!this.late && this.t > this.par) { this.late = true; r.call('Running late', 'Dez is checking the clock'); r.chat(DEZ, 'Everything okay out there? The bay’s getting lonely.'); }
    if (r.driving ? r.parked(r.lot.at, 11) : !!r.car && handedIn(dist(r.carAt, r.lot.at), r.car.speed)) { this.arrive(); return; }
    if (!this.now) {
      if (this.next < this.d.asks.length && r.driving && (this.gap -= dt) <= 0) this.ask();
      else if (this.t > 20) r.chat(this.who, RIDERS[this.m].idle, 'idle', 28);
      return;
    }
    if (this.now.kind === 'stop') this.atStop(this.now, dt); else this.style(this.now, dt);
  }

  private ask() {
    const r = this.r, a = this.d.asks[this.next++];
    const left = dist(r.carAt, r.lot.at);
    const room = (this.settled ? 1 : 0.5) * r.atlas.scale;
    if (a.kind === 'stop' ? left < 150 * room || dist(a.place.lane, r.lot.at) > left + 60 : left < 220 * room) { if (a.kind === 'stop') this.unmet(a); return; }
    if (a.kind === 'stop') { this.credit += a.cost; if (this.t < this.par) this.late = false; }
    this.now = a; this.held = this.age = 0; this.stretch.reset(); this.honked = this.met = false; this.crowd = [];
    if (a.kind === 'stop') {
      this.pass = new Passing(r, a.place.lane);
      this.offs = [r.mark(a.place.lane, `${this.who}: ${a.what}`, { color: COOL, icon: 'star' }), r.mark(r.lot.at, r.lot.name),
        r.use({ label: `Skip ${a.what}`, at: null, ready: () => this.now === a && this.held === 0 && this.age > 2, run: () => this.close(false) })];
      r.goal(`Optional: ${a.how === 'show' ? 'show off' : a.how === 'breather' ? 'take a breather' : `stop for ${a.what}`} at ${a.place.name}`, a.place.lane);
      r.say(this.who, a.ask);
      r.call(`${this.who} has a request`, 'Stop there, or drive on to the shop');
    } else {
      const s = STYLES[this.m][a.how]!;
      r.say(this.who, s.ask);
      r.call(s.label, s.hint);
    }
  }

  private spots(a: StopAsk): XZ[] {
    const p = a.place, n = a.how === 'show' ? 2 : a.how === 'errand' ? 1 : 0;
    return [0.8, -1.6].slice(0, n).map((k) => this.r.sites.open([p.curb[0] - Math.sin(p.yaw) * k, p.curb[1] - Math.cos(p.yaw) * k], 6, 0.6));
  }
  private unmet(a: StopAsk) { for (const at of this.spots(a)) this.r.forget?.(at); }
  private gather(a: StopAsk) {
    const r = this.r, p = a.place;
    this.met = true;
    for (const at of this.spots(a)) {
      const f = r.person(at, p.yaw + Math.PI / 2, { look: friendLook(undefined, p.name, 'friend', Math.round(Math.abs(at[0] * 31 + at[1]))), anim: a.how === 'show' ? 'cheer' : 'wave', role: 'extra' });
      if (f) this.crowd.push(f);
    }
  }

  private atStop(a: StopAsk, dt: number) {
    const r = this.r, d = dist(r.carAt, a.place.lane);
    this.age += dt;
    if (!this.met && d < 280) this.gather(a);
    if (r.driving && d < 14 && this.feel.speed < 4) {
      if (this.held === 0) {
        this.moment = 'stop';
        for (const f of this.crowd) { f.face(r.carAt); if (a.how === 'show') { f.play('clap'); f.bubble(pick(CROWD, r.rng)); } else f.play('handoff'); }
        if (a.how === 'breather') r.say(this.who, 'In… and out. In… and out.');
      }
      this.held += dt * (this.honked ? 2 : 1);
      if (this.held >= a.wait) this.close(true);
    } else if (d > 25) {
      this.held = 0;
      if (this.pass?.gone(dt)) this.close(false);
    }
  }

  private style(a: StyleAsk, dt: number) {
    const r = this.r, f = this.feel, s = STYLES[this.m][a.how]!;
    this.age += dt;
    if (this.age < 2.5) return;
    this.moment = 'style';
    const strain = rough(f);
    const ok = a.how === 'brisk' ? f.speed > BRISK : a.how === 'calm' ? f.speed > 3 && f.speed < CALM + 1 : f.speed > 4 && strain < 1;
    let spent = false;
    if (ok) this.held += dt;
    else if (a.how !== 'brisk' && (a.how === 'calm' ? f.speed > CALM + 3 : strain > 1.15)) {
      const over = a.how === 'calm' ? ramp(f.speed, CALM + 3, CALM + 13, 0, 1) : ramp(strain, 1.15, 2.2, 0, 1);
      this.held = Math.max(0, this.held - dt * mix(1, 1.5, over));
      spent = this.stretch.slip(dt, over, this.t);
      if (!spent && this.stretch.mood(this.t) !== 'easy') r.chat(this.who, s.nag, 'nag', 7);
    } else if (a.how === 'brisk' && this.age > 12) r.chat(this.who, s.nag, 'nag', 10);
    if (this.held >= a.need) this.close(true);
    else if (this.age > a.span || spent) this.close(false);
  }

  private clear(pleased: boolean) {
    for (const off of this.offs) off();
    this.offs = [];
    for (const f of this.crowd) f.leave(pleased ? { bye: this.m === 'showoff' ? 'cheer' : 'wave', delay: 2.5 } : { delay: 1 });
    if (this.now?.kind === 'stop' && !this.met) this.unmet(this.now);
    this.crowd = []; this.now = null; this.pass = null; this.moment = '';
  }

  private decline(a: StopAsk) { this.granted += 0.5; this.declined++; this.credit -= a.cost; }
  private declined = 0;

  private close(ok: boolean) {
    const r = this.r, a = this.now;
    if (!a) return;
    this.settled++;
    if (ok) { this.granted++; this.sour.soothe(0.4, this.t); this.bumps.grudge.soothe(20, this.t); }
    else if (a.kind === 'stop') this.decline(a);
    r.choose(`${a.how}:${ok ? 'yes' : 'no'}`);
    this.clear(ok);
    this.gap = 5;
    if (a.kind === 'stop') {
      this.home();
      if (ok) {
        r.tip(0.12, `${this.who} is delighted`);
        if (a.how === 'show' && r.car) { r.sound('shutter', 0.8); r.burst('confetti', { x: r.car.position.x, y: r.car.position.y + 2.2, z: r.car.position.z }, { count: 30 }); }
        if (a.how === 'errand') r.sound('pickup', 0.7);
      } else r.call('Skipped', 'Straight on to the shop');
      r.say(this.who, ok ? a.thanks : pick(RIDERS[this.m].no, r.rng));
    } else {
      const s = STYLES[this.m][a.how]!;
      if (ok) r.good(s.label, `${this.who} approves`); else r.bad('Missed it', `${this.who} sighs`);
      r.say(this.who, ok ? s.thanks : s.miss);
    }
  }

  private arrive() {
    const r = this.r, a = this.now, c = this.rider;
    if (a?.kind === 'stop') { this.settled++; this.decline(a); r.choose(`${a.how}:no`); }
    this.clear(false);
    const happy = this.mood > 0.5;
    r.say(this.who, RIDERS[this.m].bye[happy ? 0 : 1]);
    if (!c) { this.stage = 'done'; return; }
    this.stage = 'out'; this.wait = 0;
    r.goal(`Let ${this.who} out`, r.lot.at);
    c.alight(() => { c.face(r.me); c.leave({ bye: happy ? 'cheer' : 'shrug', delay: 2.5 }); r.later(1.2, () => { this.stage = 'done'; }); });
  }
  arrived() { return this.stage === 'done'; }
  grace() { return this.stage === 'out' || this.stage === 'done' ? Infinity : 25; }

  crashed(force: number) {
    if (this.stage !== 'ride' || this.t - this.knockAt < 2) return;
    const hit = this.bumps.take(force, this.t);
    if (!hit) return;
    this.knockAt = this.t;
    if (hit.n > 0) this.sour.add(hit.n * 0.8, this.t);
    this.feel.hush();
    this.r.chat(this.who, this.bumps.say(RIDERS[this.m].ouch, hit.felt), 'ouch', 6);
  }

  bars(): Bar[] {
    if (this.stage !== 'ride') return [];
    const out: Bar[] = [{ label: `${this.o.client.whose} mood`, value: this.mood, text: this.settled ? `${this.done}/${this.settled}` : 'Hopeful', color: tone(this.mood) }, clockBar(this.t, this.par)];
    const a = this.now;
    if (a?.kind === 'stop' && this.held > 0) out.push({ label: a.how === 'show' ? 'Posing' : a.how === 'breather' ? 'Breathing' : 'Handing over', value: this.held / a.wait, color: COOL });
    if (a?.kind === 'style') {
      const f = this.feel, good = a.how === 'brisk' ? f.speed > BRISK : a.how === 'calm' ? f.speed < CALM + 1 : rough(f) < 1;
      out.push({ label: STYLES[this.m][a.how]!.label, value: this.held / a.need, text: good ? pct(this.held / a.need) : a.how === 'brisk' ? 'Faster' : a.how === 'calm' ? 'Slower' : 'Gentler', color: good ? COOL : WARN, urgent: !good && a.how !== 'brisk' });
    }
    return out;
  }
  hint() {
    const a = this.now;
    if (this.stage === 'board' && this.r.phase === 'haul') return `${this.who} is climbing in`;
    if (!a) return '';
    if (a.kind === 'style') return STYLES[this.m][a.how]!.hint;
    if (this.held > 0) return a.how === 'show' && !this.honked ? 'Honk [H] to wow the crowd' : 'Wait here a moment';
    return `Pull over for a tip and ${this.who}’s mood, or [E] skip to save time`;
  }
  draw(fx: Parameters<NonNullable<Gig['draw']>>[0]) {
    const a = this.now;
    if (a?.kind !== 'stop') return false;
    this.r.beacon(fx, a.place.lane, 4, COOL, a.icon);
    this.r.beacon(fx, this.r.lot.at, 4);
    return true;
  }

  pilot(bold: boolean): Hint | null {
    const r = this.r;
    if (r.phase !== 'haul' || !r.driving) return null;
    if (this.stage !== 'ride') return { wait: true, moment: this.stage === 'out' && this.wait > 1.5 ? 'out' : undefined };
    const a = this.now, moment = this.moment || undefined;
    if (a?.kind === 'stop' && !bold) return { to: a.place.lane, cruise: 17, moment, press: a.how === 'show' && this.held > 0 && !this.honked ? 'KeyH' : undefined };
    if (a?.kind === 'style') {
      const easy = a.how === 'brisk' ? 20 : a.how === 'calm' ? 10 : 13, wild = a.how === 'brisk' ? 10 : 27;
      return { to: r.lot.at, cruise: bold ? wild : a.how === 'brisk' ? easy : this.easy.speed(r.lot.at, easy), moment: this.held > 1 ? moment : undefined };
    }
    return { to: r.lot.at, cruise: bold ? 26 : this.m === 'queasy' ? 14 : 16 };
  }

  grade() {
    const mood = this.mood;
    return {
      score: rideGrade(mood, this.t, this.par),
      rows: [['Requests granted', `${this.done}/${this.settled}`], ['Drive', `${mmss(this.t)} (aim ${mmss(this.par)})`]] as [string, string][],
      note: mood > 0.8 ? 'Five-star chauffeur' : mood > 0.45 ? 'Decent company' : 'Strictly business',
      finale: mood > 0.8 ? `${this.who} won’t stop raving about that ride.` : mood > 0.45 ? `${this.who} says the ride was fine. Fine is fine.` : `${this.who} called you “efficient”. I don’t think it was a compliment.`,
    };
  }
  end() { this.clear(false); }
}

const STOP: Record<Mood, StopKind> = { errands: 'errand', showoff: 'show', queasy: 'breather' };

export const tagalong = gigDef<Data>({
  kind: 'tagalong', variants: ['errands', 'showoff', 'queasy'], focus: 'haul',
  plan(b) {
    const s = start(b, { errands: RIDERS.errands.like, showoff: RIDERS.showoff.like, queasy: RIDERS.queasy.like });
    if (!s) return null;
    const { variant: m, place } = s, R = RIDERS[m], A = place.lane, D = b.atlas.drive(A, b.lot.at), how = STOP[m];
    const n = D > 1300 ? 2 : 1, most = D > 1600 ? 220 : 380, stops: StopAsk[] = [], shows = Math.floor(b.rng() * SHOWS.length);
    let more = 0;
    for (let i = 0; i < n; i++) {
      const w = offWay(b, A, R.stops, n === 2 ? (i ? [0.55, 0.8] : [0.2, 0.45]) : [0.25, 0.65], stops.map((q) => q.place.lane), most);
      if (!w) continue;
      const p = w.place;
      const L = how === 'show' ? SHOWS[(shows + i) % SHOWS.length] : how === 'breather' ? BREATHERS[p.setting] ?? BREATHER : ERRANDS[p.setting] ?? ERRANDS.shop!;
      const wait = how === 'errand' ? 2 : 4;
      stops.push({ kind: 'stop', how, place: p, what: L.what, ask: fill(L.ask, p), thanks: L.thanks, icon: L.icon, wait, cost: Math.round((w.extra / 11 + wait + 8) * 0.75) });
    }
    const kinds = Object.keys(STYLES[m]) as StyleKind[], k0 = Math.floor(b.rng() * kinds.length);
    const style = (i: number): StyleAsk => {
      const k = kinds[(k0 + i) % kinds.length], need = Math.round((k === 'brisk' ? 5 : 8) * clamp(D / 900, 0.6, 1.2) + b.hard * 2);
      if (k !== 'brisk') more += need * 0.5;
      return { kind: 'style', how: k, need, span: need * 3 + (k === 'brisk' ? 24 : 14) };
    };
    stops.sort((x, y) => dist(y.place.lane, b.lot.at) - dist(x.place.lane, b.lot.at));
    const asks: Ask[] = [];
    const first = m !== 'errands' || !stops.length;
    if (first) asks.push(style(0));
    stops.forEach((q, i) => { asks.push(q); if (!first || i < stops.length - 1) asks.push(style(first ? i + 1 : i)); });
    if (!stops.length) asks.push(style(1));
    const car = { ...b.car(['sedan', 'suv', 'hatchback', 'van']), riders: 1 }, c = b.client;
    return {
      kind: 'tagalong', variant: m, title: R.title, pitch: R.pitch, place, car, client: c, work: 30 + Math.min(40, more * 0.6), gold: R.gold,
      intro: `${R.intro.replaceAll('{c}', c.name)} The ${car.name} is by ${place.name}.`,
      handover: pick(R.handover, b.rng),
      data: { asks, par: Math.round(D / mix(11.5, 13, b.hard) + 20 + more * 0.75) },
    };
  },
  make: (r, o) => new Tagalong(r, o),
});
