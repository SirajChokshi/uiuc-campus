import { firstName, type Gender, nameFor } from '../../../../characters/api.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { FxEmitter } from '../../../../fx/api.ts';
import { crashSmoke, hoodSmoke } from '../../../../fx/fire/others/puffs.ts';
import { dist, Path } from '../../../graph.ts';
import { BAD, COOL, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { pick } from '../../../sites.ts';
import { gigDef, type Brief, type Folk, type Gig, type Hint, type Offer, type Place, type Run } from '../contract.ts';
import { clamp, mix, mmss } from '../rules.ts';
import { ramp, type Grumbles } from '../temper.ts';
import { along, Careful, clockBar, fill, hood, offWay, Passing, pct, Sensor, start, tone, Tuner } from './common.ts';
import { careGrade, Cargo, CRUISE, EASY, Knocks, Radiator, Temper } from './feel.ts';
import { HOT, LOADS, OLD, RATTLED, type Load } from './lines.ts';
import { drawFriend, friendGender, friendLook } from '../people.ts';
import { type Namer } from '../../persona.ts';

type Kind = 'fragile' | 'overheat' | 'jalopy';
interface Data {
  par: number; metres: number; friend: string; gender?: Gender;
    stop: Place | null;
  load?: Load; name?: string;
  patch?: { at: XZ; name: string; round: XZ; via: string; extra: number };
}

export const FRIENDS = ['Jules', 'Sam', 'Nico', 'Bea', 'Kofi', 'Lena'];
export const friendNamer: Namer = (g, s, used) => firstName(g, s, FRIENDS.filter((n) => !used.has(n)));
export const friendName = (g: Gender, n: string, used: readonly string[] = []) => nameFor(g, n, n, FRIENDS.filter((q) => !used.includes(q)));
const PATCH = 35, CREEP = 7;

function wayRound(b: Brief, a: XZ): Data['patch'] {
  const G = b.sites.graph('car'), z = b.lot.at, direct = G.route(a, z);
  if (!direct || direct.length < 350) return undefined;
  const at = along(direct, 0.5), tried: XZ[] = [];
  for (let i = 0; i < 5; i++) {
    const p = b.atlas.detour(a, z, b.rng, { lo: 60, hi: 420, along: [0.3, 0.7], avoid: tried });
    if (!p) break;
    tried.push(p.lane);
    if (direct.project(p.lane).d < 90) continue;
    const one = G.route(a, p.lane), two = G.route(p.lane, z);
    if (!one || !two || one.length + two.length > direct.length * 1.3 + 80) continue;
    const both = new Path([...one.points, ...two.points]);
    if (both.project(at).d < PATCH + 30) continue;
    return { at, name: b.sites.streetAt(at) ?? b.atlas.nameNear(at), round: p.lane, via: p.street ?? p.name, extra: Math.max(0, one.length + two.length - direct.length) };
  }
  return undefined;
}

class Gentle implements Gig {
  private knocks: Knocks; private gripes: Grumbles;
  private r: Run; private o: Offer<Data>; private d: Data; private k: Kind; private who: string;
  private feel: Sensor; private tune: Tuner; private easy: Careful;
  private cargo: Cargo; private rad: Radiator; private temper: Temper;
  private t = 0; private open = false; private helped = false; private held = 0; private offs: (() => void)[] = [];
  private pass: Passing | null = null; private friend: Folk | null = null; private met = false;
  private steam: FxEmitter | null = null; private knockAt = -9; private ouchAt = -9; private owed = 0; private rattle = 0;
  private guided = false; private rough = false; private late = false; private warned = false; private moment = '';

  constructor(r: Run, o: Offer<Data>) {
    o.data.friend = friendName(friendGender(o.data.friend, o.data.stop?.name), o.data.friend);
    this.r = r; this.o = o; this.d = o.data; this.k = o.variant as Kind; this.who = `${o.client.name} (text)`;
    this.feel = new Sensor(r); this.tune = new Tuner(r); this.easy = new Careful(r);
    this.cargo = new Cargo(mix(EASY + 0.5, EASY - 0.5, r.hard));
    this.rad = new Radiator(clamp(this.d.metres / 28, 20, 50) * mix(1.1, 0.9, r.hard));
    this.temper = new Temper(mix(17, 16, r.hard));
    this.knocks = new Knocks(r.rng);
    const g: Grumbles = this.k === 'fragile' ? { ...RATTLED, sore: this.d.load!.ouch } : this.k === 'overheat' ? HOT.knock : OLD.knock;
    const fillIn = (l: readonly string[]) => l.map((t) => this.say(t));
    this.gripes = { easy: fillIn(g.easy), sore: fillIn(g.sore), cross: fillIn(g.cross) };
  }
  private say(t: string) { return t.replaceAll('{n}', this.d.name ?? '').replaceAll('{f}', this.d.friend).replaceAll('{p}', this.d.stop?.name ?? ''); }
  private get kept() { return this.k === 'fragile' ? this.cargo.left : 1 - (this.k === 'overheat' ? this.rad.strain : this.temper.worn); }
  private get thing() { return this.k === 'fragile' ? 'Cargo' : this.k === 'overheat' ? 'Engine' : `${this.d.name}’s trust`; }

  begin() { const p = this.d.stop; if (p && !this.d.patch) this.r.expect?.(p.curb, p.yaw + Math.PI / 2, { name: this.d.friend, look: friendLook(this.d.friend, p.name, 'friend', 0, this.d.gender), anim: 'idle', role: 'ally' }); }
  haul() {
    const r = this.r;
    this.settle();
    if (this.k !== 'fragile') { this.steam = r.emit(this.k === 'overheat' ? 'steam' : 'smoke', () => (r.car ? hood(r.car, r.car.size.y * 0.7) : null), this.k === 'overheat' ? { scale: 0.6 } : hoodSmoke()); if (this.steam) this.steam.strength = 0; }
    r.later(3, () => this.offer());
  }
  private settle() {
    if (this.k === 'fragile') this.tune.set(0.85, 0.95, 0.9);
    else if (this.k === 'overheat') this.tune.set(this.rad.power);
    else this.tune.set(this.temper.sulk > 0 ? 0.5 : this.helped ? 1 : 0.85, this.helped ? 1 : 0.92);
  }

  private offer() {
    const r = this.r, d = this.d;
    if (d.patch) {
      this.open = true;
      const p = d.patch, goal = `Get ${d.load!.what} to ${r.lot.name} in one piece`;
      this.offs = [r.mark(p.at, 'Rough road', { color: BAD }), r.mark(p.round, 'Smooth way', { color: GOOD, icon: 'star' }),
        r.use({ label: () => (this.guided ? 'Take the short way' : 'Guide me the smooth way'), at: null, ready: () => this.open, run: () => {
          this.guided = !this.guided;
          if (this.guided) r.goal(`Take the smooth way by ${p.via}`, p.round); else r.goal(goal, r.lot.at);
        } })];
      r.also(this.who, `${d.patch.name} is torn up. Creep over it, or take the smooth way by ${d.patch.via}.`);
      r.call('Rough road ahead', `Creep through, or go round by ${d.patch.via}`);
      r.goal(`Get ${d.load!.what} to ${r.lot.name} in one piece`, r.lot.at);
      return;
    }
    if (this.k === 'fragile') r.goal(`Get ${d.load!.what} to ${r.lot.name} in one piece`, r.lot.at);
    if (!d.stop) return;
    this.open = true; this.pass = new Passing(r, d.stop.lane);
    const label = this.k === 'overheat' ? 'Cold water' : this.k === 'jalopy' ? 'Quick tweak' : 'Tie-down straps';
    this.offs = [r.mark(d.stop.lane, `${label}: ${d.friend}`, { color: COOL, icon: 'star' })];
    r.also(this.who, this.say(this.k === 'overheat' ? HOT.stop : this.k === 'jalopy' ? OLD.stop : '{f} has straps at {p}. Tie it down there and you can hurry, or baby it all the way.'));
    r.call(`${label} nearby`, `Optional stop at ${d.stop.name}`);
  }

  private decide(took: boolean) {
    const r = this.r, v = r.car!;
    this.shut(took);
    if (this.d.patch) {
      r.choose(took ? 'route:smooth' : 'route:rough');
      if (this.guided) { this.guided = false; r.goal(`Get ${this.d.load!.what} to ${r.lot.name} in one piece`, r.lot.at); }
      if (took) { this.cargo.give = 0.6; r.good('The smooth way', 'Fewer jolts from here'); r.chat(this.who, 'The scenic route. My cargo salutes you.'); }
      else { r.call('Rough road', 'Slow to a crawl'); r.say(this.who, 'The bumpy way it is. Slow down!'); }
      return;
    }
    r.choose(`stop:${took ? 'yes' : 'no'}`);
    if (!took) {
      if (this.k !== 'fragile') r.chat(this.who, this.say(this.k === 'overheat' ? HOT.skip : OLD.skip));
      return;
    }
    if (this.k === 'overheat') {
      this.rad.heat = 0; this.rad.boiling = false; this.rad.cooled = 0.5;
      r.burst('splash', hood(v), { count: 16 }); r.sound('splash', 0.7);
      r.good('Topped up', 'Runs cooler from here'); r.say(this.who, HOT.thanks);
    } else if (this.k === 'jalopy') {
      this.temper.ire = 0; this.temper.sulk = 0; this.temper.give = 0.45; this.knocks.grudge.clear();
      r.sound('engine_start', 0.7);
      r.good(`${this.d.name} is purring`, 'Much harder to upset now'); r.say(this.who, this.say(OLD.thanks));
    } else {
      this.cargo.give = 0.4;
      r.sound('cloth', 0.8);
      r.good('Strapped down', 'Jolts hurt far less now'); r.say(this.who, 'Snug as a bug. You can breathe now.');
    }
  }
  private shut(took: boolean) {
    this.open = false; this.helped = took; this.held = 0; this.moment = '';
    for (const off of this.offs) off();
    this.offs = [];
    this.friend?.leave(took ? { bye: 'wave', delay: 2 } : undefined);
    if (!this.friend && this.d.stop) this.r.forget?.(this.d.stop.curb);
    this.friend = null;
  }

  drive(dt: number) {
    const r = this.r, d = this.d, f = this.feel;
    this.t += dt;
    f.sense(dt);
    if (!this.late && this.t > d.par) { this.late = true; r.call('Running late', 'The shop is waiting'); r.chat(this.who, 'Careful is good. Arriving is better.'); }
    if (this.open) this.choice(dt);
    if (this.k === 'fragile') this.haulCargo(dt);
    else if (this.k === 'overheat') this.heat(dt);
    else this.mood(dt);
    this.settle();
  }

  private choice(dt: number) {
    const r = this.r, d = this.d;
    if (d.patch) {
      if (dist(r.carAt, d.patch.at) < PATCH + 10) { this.rough = true; this.decide(false); }
      else if (dist(r.carAt, d.patch.round) < 30) this.decide(true);
      else if (dist(r.carAt, r.lot.at) < Math.min(dist(d.patch.at, r.lot.at), dist(d.patch.round, r.lot.at)) * 0.6) this.decide(true);
      return;
    }
    const p = d.stop!, gap = dist(r.carAt, p.lane);
    if (!this.met && gap < 280) { this.met = true; this.friend = r.person(p.curb, p.yaw + Math.PI / 2, { name: d.friend, look: friendLook(d.friend, p.name, 'friend', 0, d.gender), anim: 'wave', role: 'ally' }); }
    if (r.driving && gap < 14 && this.feel.speed < 4) {
      if (this.held === 0) { this.friend?.face(r.carAt); this.friend?.play('interact'); this.friend?.bubble(this.k === 'overheat' ? 'Hold still, this is cold!' : this.k === 'jalopy' ? 'One tap. Right… here.' : 'Straps coming up!'); }
      this.held += dt; this.moment = 'stop';
      if (this.held > 2.5) this.decide(true);
    } else if (gap > 25) { this.held = 0; if (this.pass?.gone(dt)) this.decide(false); }
  }

  private ouch(lines: string | string[]) {
    if (this.t - this.ouchAt < 5) return;
    this.ouchAt = this.t;
    this.r.chat(this.who, typeof lines === 'string' ? lines : lines.map((l) => this.say(l)), 'ouch', 9);
  }

  private haulCargo(dt: number) {
    const r = this.r, f = this.feel, L = this.d.load!, p = this.d.patch;
    const on = this.rough && !!p && dist(r.carAt, p.at) < PATCH;
    const bump = on && f.speed > CREEP + 1.5 ? 0.6 + (f.speed - CREEP) * 0.2 : 0;
    if (on) {
      this.moment = 'rough';
      if (f.speed > 2 && (this.rattle -= dt) <= 0) {
        this.rattle = bump ? 0.35 : 0.9;
        r.sound('bump_suspension', bump ? 0.8 : 0.35);
        if (bump && r.car) { r.burst('dust', r.car.position, { count: 6 }); r.ctx.input.rumble?.(0.5, 150); }
      }
    } else if (this.rough && p && dist(r.carAt, p.at) > PATCH + 15) { this.rough = false; this.moment = ''; }
    this.owed += this.cargo.tick(dt, f, bump);
    if (this.owed > 0.05) {
      this.owed = 0;
      r.sound(L.sound, 0.6);
      r.panel.flash(WARN);
      this.ouch(this.cargo.left < 0.6 ? this.knocks.grudge.say(this.gripes, 'cross') : L.ouch);
    }
  }

  private heat(dt: number) {
    const r = this.r, e = this.rad.tick(dt, this.feel);
    if (this.steam) this.steam.strength = this.rad.boiling ? 1.4 : clamp((this.rad.heat - 0.65) / 0.35);
    if (this.rad.heat > 0.7 && !this.warned) { this.warned = true; this.moment = 'hot'; r.call('Running hot', 'Ease off or stop to cool down'); r.chat(this.who, HOT.ouch); }
    if (this.rad.heat < 0.5) this.warned = false;
    if (e === 'boil') { r.bad('Boiled over', 'Power drops while it cools'); r.sound('bus_brake', 0.8); r.say(this.who, HOT.boil); if (r.car) r.burst('steam', hood(r.car), { count: 20 }); }
    if (e === 'calm') r.good('Cooled off', 'Full power again');
  }

  private mood(dt: number) { this.fuss(this.temper.tick(dt, this.feel)); }
  private fuss(e: string | null) {
    const r = this.r, T = this.temper;
    if (this.steam) this.steam.strength = T.sulk > 0 ? 0.8 : 0;
    if (T.ire > 0.6 && T.sulk <= 0 && !this.warned) { this.warned = true; this.moment = 'cross'; r.call(`${this.d.name} is cross`, 'Slow down and drive gently'); r.sound('engine_misfire', 0.7); this.ouch(OLD.ouch); }
    if (T.ire < 0.4) this.warned = false;
    if (e === 'fuss') { r.bad(`${this.d.name} is sulking`, 'Sluggish for a few seconds'); r.sound('backfire', 0.8); r.say(this.who, this.say(pick(OLD.fuss, r.rng))); if (r.car) r.burst('smoke', hood(r.car), crashSmoke(12)); }
    if (e === 'calm') { r.good(`${this.d.name} has settled`, 'Back to normal'); r.chat(this.who, OLD.calm.map((l) => this.say(l))); }
  }

  crashed(force: number) {
    if (this.r.phase !== 'haul' || this.t - this.knockAt < 1.5) return;
    const hit = this.knocks.take(force, this.t);
    if (!hit) return;
    this.knockAt = this.t; this.feel.hush();
    const { n, felt } = hit, line = this.knocks.say(this.gripes, felt);
    if (this.k === 'fragile') {
      const lost = this.cargo.hurt(n);
      if (lost >= 0.005) this.r.bad('Jolt!', `Cargo −${pct(lost)}`);
      this.r.sound(this.d.load!.sound, ramp(lost, 0, 0.12, 0.3, 0.9));
      this.ouch(line);
    } else if (this.k === 'overheat') { this.rad.heat = clamp(this.rad.heat + n); this.ouch(line); }
    else { this.ouch(line); if (n > 0) this.fuss(this.temper.poke(n * 2.2)); }
  }

  bars(): Bar[] {
    if (this.r.phase !== 'haul') return [];
    const out: Bar[] = [{ label: this.thing, value: this.kept, text: pct(this.kept), color: tone(this.kept) }];
    if (this.k === 'fragile') out.push({ label: 'Sway', value: this.cargo.sway, text: this.cargo.sway > 0.7 ? 'Easy!' : 'Steady', color: tone(1 - this.cargo.sway), urgent: this.cargo.sway > 0.8 });
    if (this.k === 'overheat') out.push({ label: 'Heat', value: this.rad.heat, text: this.rad.boiling ? 'Boiling' : this.feel.speed > CRUISE ? 'Rising' : this.rad.heat > 0.05 ? 'Cooling' : 'Cool', color: tone(1 - this.rad.heat), urgent: this.rad.heat > 0.8 });
    if (this.k === 'jalopy') out.push({ label: 'Temper', value: this.temper.ire, text: this.temper.sulk > 0 ? 'Sulking' : this.temper.ire > 0.6 ? 'Cross' : 'Content', color: tone(1 - this.temper.ire), urgent: this.temper.ire > 0.75 });
    if (this.held > 0) out.push({ label: `${this.d.friend} is on it`, value: this.held / 2.5, color: COOL });
    out.push(clockBar(this.t, this.d.par));
    return out;
  }
  hint() {
    if (this.r.phase !== 'haul') return '';
    const d = this.d;
    if (this.rough) return 'Rough road: crawl across it';
    if (this.held > 0) return 'Wait here a moment';
    if (this.open && d.patch) return this.guided ? 'Follow the route round the bumps · [E] short way' : `Short way over the bumps, or [E] for the smooth way by ${d.patch.via}`;
    if (this.open && d.stop) return `Optional: stop by ${d.friend} at ${d.stop.name} for an easier drive`;
    if (this.t > 25 && !this.rad.boiling && this.temper.sulk <= 0) return '';
    return this.k === 'fragile' ? 'Keep a moderate speed, brake early and take corners gently' : this.k === 'overheat' ? 'Speed heats the engine. Slow down or stop to cool it' : `Don’t rush ${d.name}. No boosting, no hard cornering`;
  }
  draw(fx: Parameters<NonNullable<Gig['draw']>>[0]) {
    const r = this.r, d = this.d;
    if (r.phase !== 'haul' || !(this.open || this.rough)) return false;
    r.beacon(fx, r.lot.at, 4);
    if (d.patch) { r.beacon(fx, d.patch.at, 6, BAD); if (this.open) r.beacon(fx, d.patch.round, 5, GOOD, 'check'); }
    else if (d.stop) r.beacon(fx, d.stop.lane, 4, COOL, 'bolt');
    return true;
  }

  pilot(bold: boolean): Hint | null {
    const r = this.r, d = this.d;
    if (r.phase !== 'haul' || !r.driving) return null;
    if (bold) {
      if (this.open && d.patch) return { to: d.patch.at, cruise: 28, stop: false };
      return { to: r.lot.at, cruise: 28 };
    }
    const moment = this.moment || undefined;
    const top = this.k === 'fragile' ? (this.helped ? 16 : 14) : this.k === 'overheat' ? (this.helped ? 19 : this.rad.heat > 0.55 ? 11 : 15) : this.helped ? 19 : this.temper.ire > 0.45 ? 11 : 15;
    if (this.open && d.patch) return { to: d.patch.round, cruise: this.easy.speed(d.patch.round, top), stop: false, moment: this.t > 8 ? 'fork' : undefined };
    if (this.open && d.stop) return { to: d.stop.lane, cruise: this.easy.speed(d.stop.lane, top), moment };
    return { to: r.lot.at, cruise: this.rough ? CREEP : this.easy.speed(r.lot.at, top), moment };
  }

  grade() {
    const kept = this.kept, fine = kept > 0.8;
    const rows: [string, string][] = [[this.thing, pct(kept)], ['Drive', `${mmss(this.t)} (aim ${mmss(this.d.par)})`]];
    if (this.k === 'overheat') rows.push(['Boil-overs', String(this.rad.boils)]);
    if (this.k === 'jalopy') rows.push(['Sulks', String(this.temper.fusses)]);
    const finale = this.k === 'fragile' ? (fine ? this.d.load!.done : 'The car’s here. The cargo has… changed shape.')
      : this.k === 'overheat' ? (fine ? 'Barely warm. You’ve got a feather for a foot.' : 'I could fry an egg on that hood. I might.')
      : fine ? `${this.d.name} likes you. ${this.d.name} likes nobody.` : `${this.d.name} came in grumbling. So did the mechanic.`;
    return { score: careGrade(kept, this.t, this.d.par), rows, note: fine ? 'Soft hands' : kept > 0.5 ? 'A little shaken' : 'Rough ride', finale };
  }
  end() { this.shut(false); this.steam?.stop(); }
}

export const gentle = gigDef<Data>({
  kind: 'gentle', variants: ['fragile', 'overheat', 'jalopy'], focus: 'haul',
  plan(b) {
    const s = start<Kind>(b, { fragile: ['lab', 'arts', 'cafe', 'food', 'library'], overheat: ['sport', 'greek', 'dorm', 'shop'], jalopy: ['home', 'green', 'class', 'office'] });
    if (!s) return null;
    const { variant: k, place } = s, A = place.lane, D = b.atlas.drive(A, b.lot.at), c = b.client;
    const patch = k === 'fragile' ? wayRound(b, A) : undefined;
    const w = patch ? null : offWay(b, A, k === 'overheat' ? ['sport', 'food', 'cafe', 'green'] : k === 'jalopy' ? ['lab', 'shop', 'home'] : ['shop', 'dorm', 'lab'], [0.2, 0.5]);
    const stop = w?.place ?? null, more = patch ? patch.extra / 10 : w ? w.extra / 10 + 10 : 0;
    const car = b.car(k === 'fragile' ? ['sedan', 'suv', 'van', 'hatchback'] : ['sedan', 'van', 'pickup', 'hatchback']);
    const pal = drawFriend(friendNamer, b.rng(), stop?.name);
    const data: Data = { par: Math.round(D / mix(11, 12.5, b.hard) + 20 + more), metres: D, friend: pal.name, gender: pal.gender, stop, patch };
    const base = { kind: 'gentle', variant: k, place, car, client: c, work: 35 + Math.min(30, more * 0.5), data };
    if (k === 'fragile') {
      const L = (data.load = LOADS[place.setting] ?? LOADS.shop!);
      return { ...base, title: 'Handle with care', pitch: `${L.what} rides in the back`, gold: 'cargo intact and on time', intro: fill(`${c.whose} ${car.name} at {p} is carrying ${L.what}. Bring both in one piece.`, place), handover: L.ask };
    }
    if (k === 'overheat') return { ...base, title: 'Hot under the hood', pitch: 'an engine that overheats when pushed', gold: 'keep it cool and keep moving', intro: `${c.whose} ${car.name} at ${place.name} runs hot. Push it and it boils.`, handover: 'The radiator’s on its last legs. Don’t floor it for long.' };
    const n = (data.name = pick(OLD.names, b.rng));
    return { ...base, car: { ...car, paint: '#8a7a5c', paintName: 'Faded tan' }, title: 'Temperamental classic', pitch: 'an old car with a short temper', gold: `keep ${n} in a good mood`, intro: `${c.whose} old ${car.name}, ${n}, is waiting at ${place.name}. ${n} has moods.`, handover: `This is ${n}. ${n} is older than both of us. Be polite.` };
  },
  make: (r, o) => new Gentle(r, o),
});
