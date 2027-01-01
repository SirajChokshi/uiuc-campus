import type { Gender } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Markers } from '../../../fx.ts';
import { dist, type Path } from '../../../graph.ts';
import { COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { kit } from '../../../plan.ts';
import { searchFromCar } from '../../../play-fix/garage/pickup.ts';
import { pick } from '../../../sites.ts';
import { gigDef, type Folk, type Gig, type Hint, type Offer, type Run } from '../contract.ts';
import { clamp, mix, mmss, paceScore } from '../rules.ts';
import { areaAround, bearing, fit, hideNear, pathOf, standNear, type Hide } from './layout.ts';
import { due, Flasher, settle, up, where } from './live.ts';
import { fill, LOST, tint, witnessNamer, SELL, sellerNamer, SOLD, type LostTale } from './tales.ts';
import { drawNamed, nthNamed } from '../../persona.ts';
import { friendLook } from '../people.ts';

interface Lead { at: XZ; name: string; gender?: Gender }
interface Data { hide: Hide; way: XZ[]; leads: Lead[]; seller: Lead; par: number; fee: number }

export const FOB = 110, SPOT = 14, PING = 26;
export const FEE = 0.2;

export type Found = 'searched' | 'bought' | 'helped';
export function lostScore(how: Found, t: number, par: number, clues: number, of: number) {
  if (how === 'bought') return 0.6;
  if (how === 'helped') return 0.45;
  return clamp(paceScore(t, par, 0.55) * 0.9 + (of ? (0.1 * clues) / of : 0.1));
}
export const warmth = (d: number, reach = FOB) => clamp(1 - (d - SPOT) / (reach - SPOT));
export const warmWord = (k: number) => (k > 0.7 ? 'Hot!' : k > 0.4 ? 'Warm' : k > 0 ? 'Lukewarm' : 'Cold');

interface Open { l: Lead; f: Folk | null; done: boolean; age: number; offs: (() => void)[] }

class Lost implements Gig {
  readonly spawns = false;
  private r: Run; private o: Offer<Data>; private d: Data; private tale: LostTale; private way: Path;
  private stage: 'meet' | 'seek' | 'found' = 'meet';
  private how: Found = 'searched';
  private t = 0; private paid = 0;
  private leads: Open[] = [];
  private got = 0;
  private seller: Open | null = null;
  private area: { c: XZ; r: number; off: () => void } | null = null;
  private flash = new Flasher();
  private fobAt = -9; private heard = -1; private offs: (() => void)[] = [];
  private reach: number; private inside = false;
  private trail: [number, number][] = [];
  private ping: [number, number][] = [];

  constructor(r: Run, o: Offer<Data>) {
    this.r = r; this.o = o; this.d = o.data; this.tale = LOST.find((v) => v.id === o.variant) ?? LOST[0];
    this.way = pathOf(o.data.way); this.reach = FOB * Math.max(0.8, r.atlas.scale);
  }
  private get car(): XZ { return this.r.car ? where(this.r.car) : this.d.hide.at; }
  private get what() { return `${tint(this.o.car.paintName)} ${this.o.car.name}`; }
  private line(t: string, from: XZ = this.r.me) {
    const c = this.o.client;
    return fill(t, { c: c.name, w: c.whose, car: this.o.car.name, paint: tint(this.o.car.paintName), p: this.o.place.name, d: bearing(from, this.car), n: this.near() });
  }
  private near() { const h = this.d.hide; return h.lot ? 'in a parking lot' : h.street ? `on ${h.street}` : `near ${this.r.atlas.nameNear(this.car)}`; }

  begin() {
    const r = this.r;
    r.goal(`Meet ${this.o.client.name} at ${this.o.place.name}`, this.o.place.curb);
    const s = this.d.seller;
    r.expect?.(s.at, kit.yawTo(s.at, this.o.place.curb), { name: s.name, anim: 'hands_on_hips', role: 'extra', look: { ...kit.student(r.rng, { outfit: 'casual', backpack: false }), ...friendLook(this.d.seller.name, undefined, 'seller') } });
    if (this.tale.id === 'forgot') this.d.leads.forEach((l, i) => r.expect?.(l.at, r.rng() * 6.28, { name: l.name, look: friendLook(l.name, undefined, 'witness', 0, l.gender), anim: i ? 'look_around' : 'phone', role: 'extra' }));
  }

  private spawn() {
    const r = this.r, v = r.spawnCar(settle(r, this.d.hide, this.o.place.curb));
    if (!v) return;
    r.lock(`Check with ${this.o.client.name} first`);
    if (this.area && dist(this.area.c, where(v)) > this.area.r * 0.8) this.narrow(this.area.r);
  }

  private narrow(rad: number) {
    this.area?.off();
    const c = areaAround(this.car, rad, this.r.rng);
    this.area = { c, r: rad, off: this.r.mark(c, 'Search area', { color: WARN, icon: 'target' }) };
    this.r.aim(c); this.inside = false;
  }

  private start() {
    const r = this.r, who = this.o.client.name, c = r.client;
    this.stage = 'seek';
    if (!r.car) this.spawn();
    r.lock(null);
    c?.face(r.me); c?.play('shrug', 2);
    r.say(who, pick(this.tale.greet, r.rng));
    r.also(who, this.line(pick(this.tale.vague, r.rng), this.o.place.curb));
    r.goal(this.tale.id === 'forgot' ? `Ask around for the ${this.what}` : this.tale.id === 'trail' ? `Follow ${this.o.client.whose} notes to the ${this.what}` : `Track down the ${this.what} with the fob`);
    this.narrow(Math.max(45, Math.min(80, this.way.length * 0.45)));
    r.music(0.35, 'explore');
    this.leads = this.d.leads.map((l) => ({ l, f: null, done: false, age: -1, offs: [] }));
    this.show(0);
    const s: Open = (this.seller = { l: this.d.seller, f: r.person(this.d.seller.at, kit.yawTo(this.d.seller.at, this.o.place.curb), { name: this.d.seller.name, anim: 'hands_on_hips', role: 'extra', look: { ...kit.student(r.rng, { outfit: 'casual', backpack: false }), ...friendLook(this.d.seller.name, undefined, 'seller') } }), done: false, age: -1, offs: [] });
    const at = () => (up(s.f) ? s.f.at : s.l.at);
    s.offs.push(r.mark(at, `${s.l.name}: sells the spot`, { color: COOL, icon: 'star' }));
    s.offs.push(r.use({ label: `Buy the car’s location ($${this.d.fee} off your pay)`, at, radius: 3.5, ready: () => this.stage === 'seek' && !s.f?.hurt, run: () => this.buy() }));
    r.later(7, () => { if (this.stage === 'seek' && up(s.f) && r.near(s.f.at, 30)) { s.f.bubble(pick(SELL, r.rng)); s.f.play('wave', 2); } });
    this.offs.push(r.use({ label: 'Press the key fob', at: null, when: 'any', ready: () => this.stage === 'seek' && this.t - this.fobAt > 2.5 && (!!r.s.car || !this.byPerson()), run: () => this.fob() }));
  }
  private byPerson() {
    if (this.seller && !this.seller.done && this.r.near(up(this.seller.f) ? this.seller.f.at : this.seller.l.at, 4)) return true;
    return this.tale.id === 'forgot' && this.leads.some((q) => !q.done && q.offs.length > 0 && this.r.near(up(q.f) ? q.f.at : q.l.at, 4.5));
  }

  private show(i: number) {
    const q = this.leads[i], r = this.r;
    if (!q) return;
    if (this.tale.id === 'forgot') {
      q.f = r.person(q.l.at, r.rng() * 6.28, { name: q.l.name, look: friendLook(q.l.name, undefined, 'witness', 0, q.l.gender), anim: i ? 'look_around' : 'phone', role: 'extra' });
      const at = () => (up(q.f) ? q.f.at : q.l.at);
      q.offs.push(r.mark(at, `Ask ${q.l.name}`, { color: r.s.color, icon: 'target' }));
      q.offs.push(r.use({ label: `Ask ${q.l.name} about the ${this.o.car.name}`, at, radius: 4, ready: () => this.stage === 'seek' && !q.done && !q.f?.hurt, run: () => this.learn(i) }));
      r.aim(q.l.at);
    } else {
      q.offs.push(r.mark(q.l.at, 'Dropped page', { color: r.s.color, icon: 'target' }));
      r.aim(q.l.at);
      const a = this.way.project(r.me).s, b = this.way.project(q.l.at).s;
      this.trail = [];
      for (let s = a; s < b; s += 4) this.trail.push([...this.way.sample(s).at]);
    }
  }

  private learn(i: number) {
    const q = this.leads[i], r = this.r;
    if (q.done || this.stage !== 'seek') return;
    q.done = true; q.age = 0; this.got++;
    q.offs.forEach((f) => f()); q.offs = [];
    const n = this.leads.length, last = i === n - 1, text = this.line(this.tale.tells[i % this.tale.tells.length], q.l.at);
    this.narrow(last ? 26 : 40);
    this.trail = [];
    if (this.tale.id === 'forgot') {
      if (up(q.f)) { q.f.face(this.car); q.f.play('point', 2.5); q.f.leave({ delay: 6 }); }
      r.say(q.l.name, text);
      r.good('A lead!', last ? `Look ${this.near()}` : `${this.leads[i + 1].l.name} saw more`);
    } else {
      r.sound('paper', 0.8);
      r.good(`Page ${this.got}/${n}`, last ? 'The car must be close' : `More to the ${bearing(q.l.at, this.leads[i + 1].l.at)}`);
      r.chat(this.o.client.name, ['Hey, I needed that one!', 'Ooh, my best doodle.', 'You’re basically a bloodhound.'], 'page', 8);
      if (last) r.say(this.o.client.name, `That’s the last page. The car has to be just ${bearing(q.l.at, this.car)} of there.`);
    }
    if (!last) this.show(i + 1);
  }

  private fob() {
    const r = this.r, v = r.car;
    if (!v) return;
    this.fobAt = this.t;
    const d = dist(r.me, this.car), k = (this.heard = warmth(d, this.reach));
    r.sound('select', 0.6);
    if (d > this.reach) {
      r.call('No answer', this.tale.id === 'fob' ? `Try further ${bearing(r.me, this.car)}` : 'Get closer and try again');
      return;
    }
    this.chirp(v, 0.35 + k * 0.65);
    if (d < PING) { this.reveal('searched'); return; }
    r.call(warmWord(k), `Honk to the ${bearing(r.me, this.car)}`);
    const me = r.me, ux = (this.car[0] - me[0]) / d, uz = (this.car[1] - me[1]) / d;
    this.ping = [3, 8, 14].map((m) => [me[0] + ux * m, me[1] + uz * m]);
    const rad = Math.max(28, d * 0.6);
    if (this.area && rad < this.area.r - 5) { this.narrow(rad); const q = this.leads.find((x) => !x.done); if (q) r.aim(q.l.at); }
  }
  private chirp(v: Vehicle, vol: number) {
    const r = this.r;
    r.sound('horn_double', vol, v.position);
    r.sound('car_lock', vol * 0.7);
    this.flash.start(v, 3.5);
  }

  private buy() {
    const s = this.seller, r = this.r;
    if (!s || this.stage !== 'seek') return;
    s.done = true;
    this.paid = Math.min(this.d.fee, r.s.plan.reward - 10); r.s.plan.reward -= this.paid;
    r.sound('coins', 0.7);
    r.say(s.l.name, pick(SOLD, r.rng));
    if (up(s.f)) { s.f.face(this.car); s.f.play('point', 2); }
    this.reveal('bought');
  }

  private reveal(how: Found) {
    const r = this.r;
    if (this.stage === 'found') return;
    if (!r.car) this.spawn();
    this.stage = 'found'; this.how = how;
    r.lock(null);
    this.clear();
    r.choose(how === 'bought' ? 'lost:bought' : 'lost:searched');
    if (r.car) this.chirp(r.car, 0.9);
    r.goal(`Get in ${this.o.client.whose} ${this.o.car.name}`, this.car);
    r.progress('');
    if (how === 'bought') r.call('Tip bought', `$${this.d.fee} off your pay`);
    else if (how === 'helped') { r.call('There it goes', 'The car alarm gave it away'); r.say(this.o.client.name, 'Oh! I left the alarm on a timer. Follow the noise!'); }
    else { r.good('Found it!', `In ${mmss(this.t)}`); r.say(this.o.client.name, pick(this.tale.found, r.rng)); }
  }
  private clear() {
    this.offs.forEach((f) => f()); this.offs = [];
    this.area?.off(); this.area = null; this.trail = [];
    for (const q of [...this.leads, ...(this.seller ? [this.seller] : [])]) { q.offs.forEach((f) => f()); q.offs = []; if (up(q.f)) q.f.leave({ delay: 2.5 }); }
    for (const l of [...this.d.leads, this.d.seller]) this.r.forget?.(l.at);
  }

  fetch(dt: number) {
    const r = this.r;
    this.flash.tick(dt);
    if (!r.car && due(r, this.d.hide.at)) this.spawn();
    if (this.stage === 'meet') {
      const c = r.client, at = up(c) ? c.at : this.o.place.curb, d = dist(r.me, at);
      if (d < (r.s.car ? 16 : 9) || dist(r.me, this.o.place.curb) < 9) this.start();
      return;
    }
    if (this.stage === 'found') { if (r.car && r.t % 1 < dt) r.aim(this.car); return; }
    this.t += dt;
    const d = dist(r.me, this.car);
    if (d < SPOT || r.driving) { this.reveal('searched'); return; }
    if (this.t > this.d.par * 2.2) { this.reveal('helped'); return; }
    const i = this.leads.findIndex((q) => !q.done), q = this.leads[i];
    for (const x of this.leads) if (x.age >= 0) x.age += dt;
    if (q) {
      const gap = dist(r.me, up(q.f) ? q.f.at : q.l.at);
      if (this.tale.id === 'trail' ? gap < (r.s.car ? 7 : 3.5) : (q.f?.hurt && gap < 15) || (q.f?.gone ?? false)) this.learn(i);
      else if (d < dist(q.l.at, this.car) - 15 && this.way.project(r.me).s > this.way.project(q.l.at).s + 20) { q.done = true; q.offs.forEach((f) => f()); q.offs = []; q.f?.leave(); if (this.area) r.aim(this.area.c); this.trail = []; this.show(i + 1); }
    }
    if (this.area && !this.leads.some((x) => !x.done)) {
      const inside = dist(r.me, this.area.c) < this.area.r + (this.inside ? 8 : 0);
      if (inside !== this.inside) r.aim(inside ? null : this.area.c);
      this.inside = inside;
      r.progress(inside ? `Look for the ${this.what}` : '');
    }
  }
  ready() { return this.stage === 'found'; }
  haul() { this.clear(); this.flash.stop(); }
  end(won: boolean) { this.flash.stop(); if (!won) this.r.s.plan.reward += this.paid; this.paid = 0; }

  bars(): Bar[] {
    if (this.r.phase !== 'fetch' || this.stage !== 'seek') return [];
    const left = this.d.par - this.t, out: Bar[] = [{ label: 'Sharp eye', value: clamp(left / this.d.par), text: left > 0 ? mmss(left) : 'Slowing', color: left > 12 ? GOOD : WARN }];
    if (this.heard >= 0 && this.t - this.fobAt < 8) out.push({ label: 'Fob signal', value: Math.max(0.05, this.heard), text: warmWord(this.heard), color: this.heard > 0.4 ? WARN : COOL });
    return out;
  }
  hint() {
    if (this.r.phase !== 'fetch' || this.stage !== 'seek') return '';
    const q = this.leads.find((x) => !x.done);
    if (this.r.s.car) return searchFromCar(this.tale.id);
    if (this.t < 12 && this.seller) return `Search yourself for gold, or pay ${this.seller.l.name} for the spot`;
    if (q) return this.tale.id === 'forgot' ? `Ask ${q.l.name}, or press the fob [E]` : 'Grab the dropped pages, or press the fob [E]';
    return 'Press the fob [E] and follow the honk';
  }
  draw(fx: Markers) {
    const r = this.r;
    if (r.phase !== 'fetch' || this.stage === 'meet') return false;
    if (this.stage === 'found') { r.cue(fx, this.car); return true; }
    if (this.area) {
      if (dist(r.me, this.area.c) > this.area.r + 10 && !this.leads.some((q) => !q.done)) r.beacon(fx, this.area.c, 3, WARN, 'search');
    }
    if (this.ping.length && this.t - this.fobAt < 5) fx.guide(this.ping, WARN, 1.6);
    else if (this.trail.length > 1) fx.guide(this.trail, r.s.color, 1.2);
    this.leads.forEach((q, i) => {
      if (this.tale.id === 'trail') { if (q.offs.length || (q.age >= 0 && q.age < 0.4)) fx.token(q.l.at[0], q.l.at[1], r.s.color, i, q.age, 120); }
      else if (q.offs.length) r.cue(fx, up(q.f) ? q.f.at : q.l.at, r.s.color, 'search');
    });
    const s = this.seller;
    if (s && !s.done) r.cue(fx, up(s.f) ? s.f.at : s.l.at, COOL, 'parking');
    return true;
  }

  pilot(bold: boolean): Hint | null {
    const h = this.seek(bold);
    return h && this.stage === 'seek' ? { ...h, whole: true } : h;
  }
  private seek(bold: boolean): Hint | null {
    const r = this.r;
    if (r.phase !== 'fetch' || this.stage === 'found') return null;
    if (this.stage === 'meet') return { to: this.o.place.curb, foot: true };
    const talk = (q: Open, moment: string, use: string): Hint => {
      const at = up(q.f) ? q.f.at : q.l.at;
      return r.near(at, 2.6) ? { wait: true, press: 'KeyE', moment } : { to: at, foot: true, use };
    };
    if (bold && this.seller) return talk(this.seller, 'buy', 'Buy the car');
    const q = this.leads.find((x) => !x.done);
    if (q) return this.tale.id === 'forgot' ? talk(q, 'ask', `Ask ${q.l.name} `) : { to: q.l.at, foot: true, moment: r.near(q.l.at, 12) ? 'trail' : undefined };
    const d = dist(r.me, this.car);
    if (this.t - this.fobAt > 6 && d < this.reach && !this.byPerson()) return { wait: true, press: 'KeyE', moment: 'fob' };
    return { to: this.car, foot: true };
  }
  grade() {
    const score = lostScore(this.how, this.t, this.d.par, this.got, this.leads.length);
    const rows: [string, string][] = [['Search', this.how === 'bought' ? `Bought a tip (−$${this.d.fee})` : `${mmss(this.t)} (aim ${mmss(this.d.par)})`]];
    if (this.leads.length && this.how !== 'bought') rows.push(['Clues', `${this.got}/${this.leads.length}`]);
    return {
      score, rows, note: this.how === 'bought' ? 'Took the shortcut' : score >= 0.8 ? 'Eagle eye' : 'Found in the end',
      finale: this.how === 'bought' ? 'You paid a stranger for directions? Bold. Expensive, but bold.' : score >= 0.8 ? 'Found a lost car faster than I find my glasses. And they’re on my head.' : 'The car turned up. So did you. Eventually.',
    };
  }
}

export const lost = gigDef<Data>({
  kind: 'lost', variants: LOST.map((v) => v.id), focus: 'fetch',
  plan(b) {
    const f = fit(b, LOST);
    if (!f) return null;
    let { place } = f;
    const v = f.v, far = mix(130, 170, b.hard) + (v.id === 'fob' ? 20 : 0);
    let h = hideNear(b, place, v.id === 'fob' ? 100 : 80, far);
    h ??= hideNear(b, place, 60, far + 40);
    for (let i = 0; !h && i < 3; i++) {
      const p = b.atlas.find({ from: b.from, near: 60, far: 300, avoid: [...b.taken, place.lane], like: v.like }, b.rng);
      if (!p) break;
      h = hideNear(b, p, 60, far + 30);
      if (h) place = p;
    }
    if (!h) {
      const p = b.atlas.find({ from: place.curb, near: 60, far: 200, gap: 50, avoid: [place.lane] }, b.rng);
      if (!p) return null;
      h = { hide: { at: p.lane, yaw: p.yaw, curb: p.curb, street: p.street }, way: pathOf([place.curb, p.curb]) };
    }
    const { hide, way } = h, car = b.car(), c = b.client, k = Math.floor(b.rng() * 1000);
    const n = v.id === 'forgot' ? 2 : v.id === 'trail' ? 3 : 0, leads: Lead[] = [];
    for (let i = 0; i < n; i++) {
      const at = way.sample(way.length * (v.id === 'forgot' ? [0.22, 0.58][i] : [0.2, 0.45, 0.7][i])).at;
      leads.push({ at: v.id === 'forgot' ? standNear(b.sites, at) : at, ...(({ name, gender }) => ({ name, gender }))(nthNamed(witnessNamer, i, k, { role: 'witness' })) });
    }
    const away = kit.yawTo(way.sample(15).at, place.curb) + 1.2;
    const seller = { at: b.sites.nearby(place.curb, 9, 14, away), name: drawNamed(sellerNamer, b.rng(), { role: 'seller' }).name };
    const par = Math.round(way.length / mix(5, 5.8, b.hard) + (v.id === 'forgot' ? 16 : v.id === 'fob' ? 18 : 10));
    const w = { c: c.name, w: c.whose, car: car.name, p: place.name };
    return {
      kind: 'lost', variant: v.id, title: v.title, pitch: v.pitch, place, car, client: c, work: 45, gold: 'find it fast without buying a tip',
      intro: fill(pick(v.intro, b.rng), w), goal: `Meet ${c.name} at ${place.name}`, handover: v.handover,
      data: { hide, way: way.points.map((q) => q.at), leads, seller, par, fee: 0 },
    };
  },
  ground: (o) => ({ at: o.data.hide.at, early: false, free: { at: o.data.hide.at, r: 6 } }),
  make: (r, o) => new Lost(r, { ...o, data: { ...o.data, fee: kit.five(r.s.plan.reward * FEE) } }),
});
