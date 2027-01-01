import type { Gender } from '../../../../characters/api.ts';
import { pickupKindAllows } from '../../../peaceful-missions/jobs/pickup.ts';
import type { XZ } from '../../../../../core/data.ts';
import type { Anim } from '../../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../../vehicles/api.ts';
import type { Markers } from '../../../fx.ts';
import { dist } from '../../../graph.ts';
import { clear } from '../../../packs/garage/parking.ts';
import { COOL, GOOD, WARN, BAD, type Bar } from '../../../packs/jobs/panel.ts';
import { overlap } from '../../../packs/roadtrips/rules.ts';
import { kit } from '../../../plan.ts';
import { notice } from '../../../play-patience/patience.ts';
import { pick } from '../../../sites.ts';
import { gigDef, type Folk, type Gig, type Grade, type Hint, type Offer, type Place, type Run } from '../contract.ts';
import { clamp, mix, mmss, paceScore } from '../rules.ts';
import { fit, local, rel, rowNear, type Pose, type Row } from './layout.ts';
import { due, up, where } from './live.ts';
import { Hollering, Scuffs, WINCE } from './scuffs.ts';
import { BOXED, fill, witnessName, witnessNamer, type BoxedTale } from './tales.ts';
import { lowBodies, lowest, roofLimit } from './view.ts';
import { renameCar, scrapCar, settleCar } from '../../../play-world/garage/keep.ts';
import { nthNamed, seatDriver } from '../../persona.ts';
import { driverOf, friendGender, friendLook, houseRole } from '../people.ts';

interface Guest { at: XZ; name: string; gender?: Gender; pose: Anim; clue: string; owner: boolean }
interface Data { row: Row; crowd: XZ; guests: Guest[]; gap: number; par: number }

export type Out = 'asked' | 'squeezed';
 
export function boxedScore(how: Out, scuffed: number, wrong: number, t: number, par: number) {
  const base = how === 'asked' ? 0.92 * paceScore(t, par, 0.75) - 0.06 * wrong : 1;
  return clamp(base - scuffed, 0.3);
}
export const gapFor = (hard: number) => mix(5.5, 4.5, hard);

const kerb = (row: Row) => ({ path: [local(row, -14, -1.5), local(row, 16, -1.5)], r: 4.5 });
const box = (v: Vehicle) => ({ w: v.size.x, l: v.size.z });
const KIND: Record<string, string> = { suv: 'SUV', pickup: 'truck' };
const kindOf = (v: Vehicle | null) => (v ? KIND[v.kind] ?? v.kind : 'car');

interface One { g: Guest; f: Folk | null; asked: boolean; off: () => void }

class Boxed implements Gig {
  readonly spawns = false;
  private r: Run; private o: Offer<Data>; private d: Data; private tale: BoxedTale;
  private stage: 'come' | 'choose' | 'seek' | 'fetching' | 'open' | 'squeeze' | 'out' = 'come';
  private how: Out = 'squeezed';
  private home: Pose;
  private front: Vehicle | null = null;
  debug = { seat: 0, moved: 0, rolled: false, careful: false };
  private others: Vehicle[] = [];
  private crowd: One[] = [];
  private offs: (() => void)[] = [];
  private t = 0; private wait = 0; private scuffs = new Scuffs(); private holler = new Hollering(); private wrong = 0; private hitAt = -9; private touching = false;
  private seated = false; private left = false; private tries = 0;
  private exit: XZ[] = [];
  private frontAt = 0;

  constructor(r: Run, o: Offer<Data>) { this.r = r; this.o = o; this.d = o.data; this.tale = BOXED.find((v) => v.id === o.variant) ?? BOXED[0]; this.home = o.data.row;
    this.d.guests.forEach((g) => { g.name = witnessName(friendGender(g.name, o.place.name), g.name, this.d.guests.map((q) => q.name)); }); }
  private get owner() { return this.crowd.find((q) => q.g.owner)!; }
  private get S() { return this.r.ctx.services; }

  private build() {
    const r = this.r, row = this.d.row;
    r.clear?.({ parked: true }, kerb(row));
    r.clear?.({ traffic: 0 }, { at: row.at, r: 30 });
    const was = r.left?.('car', row.at);
    let at: Pose = was ? { at: where(was), yaw: was.yaw } : row;
    const room = (p: Pose) => [-7, 0, 6, 12].every((f) => clear(r.s, local(p, f), p.yaw, null, 0));
    if (!was && !room(at)) for (const f of [8, -8, 16, -16, 24, -24]) { const p = { at: local(row, f), yaw: row.yaw }; if (room(p)) { at = p; break; } }
    const car = r.spawnCar(at);
    if (!car) return;
    this.home = { at: where(car), yaw: car.yaw };
    const L = car.size.z / 2, W = car.size.x / 2;
    const limit = roofLimit(car.kind, car.size), turn = Math.floor(r.rng() * 10);
    const put = (i: number, f: (l: number, w: number) => [number, number]) => {
      const kind = this.tale.blockers[i % this.tale.blockers.length], [f0, x0] = f(2.5, 1), color = this.tale.paints[i % this.tale.paints.length];
      const spot = local(this.home, f0, x0), id = `box${i}`, old = r.left?.(id, spot);
      let tries = 0;
      const make = (k: VehicleKind, modelId?: string) => r.vehicle(k, spot, this.home.yaw, { color, ...(modelId ? { modelId } : {}) }, tries++ ? `${id}.${tries}` : id);
      const v = old ? r.vehicle(old.kind, where(old), old.yaw, { color }, id) : i === 0 ? make(kind) : lowest(lowBodies(this.S.vehicles, kind, turn + i), limit, make, (o) => scrapCar(r.ctx, o));
      if (!v) return null;
      renameCar(r.ctx, v, id);
      const [f1, x1] = f(v.size.z / 2, v.size.x / 2), p = local(this.home, f1, x1);
      if (!old || dist(where(v), p) > 0.4) { v.place(p[0], v.position.y, p[1], this.home.yaw, 0); settleCar(v); }
      this.S.vehicles.setDamageRules?.(v, { floor: 60, scale: 0.3 });
      return v;
    };
    this.front = put(0, (l) => [L + this.d.gap + l, 0]);
    const back = put(1, (l) => [-(L + 0.9 + l), 0]);
    const side = row.width >= 9.5 ? put(2, (l, w) => [-(L + 0.5 + l), -(W + 0.7 + w)]) : null;
    this.others = [back, side].filter((v): v is Vehicle => !!v);
    if (side) { side.indicator = 'hazard'; r.fate?.(side, 'away'); }
    this.frontAt = L + this.d.gap;
    this.exit = [local(this.home, 1, -2.2), local(this.home, this.frontAt, -4), local(this.home, this.frontAt + 8, -3.8), local(this.home, this.frontAt + 22, -3.6)];
    this.S.vehicles.setDamageRules?.(car, { floor: 70, scale: 0.4 });
    r.cleanup(() => this.S.vehicles.setDamageRules?.(car, null));

    this.crowd = this.d.guests.map((g) => ({ g, asked: false, off: () => {}, f: r.person(g.at, kit.yawTo(g.at, this.d.crowd) + (g.at === this.d.crowd ? 1 : 0), { name: g.name, look: friendLook(g.name, this.o.place.name, 'bystander', 0, g.gender), anim: g.pose, role: 'extra' }) }));
    this.tale.props.forEach((ids, i) => {
      const p = local(this.home, -4 + i * 5, dist(row.at, row.curb) + 2.6);
      if (!r.sites.blocked(p, 1.2) && !r.sites.onRoadway(p) && this.d.guests.every((g) => dist(g.at, p) > 2.5)) r.prop(ids, p, this.home.yaw + Math.PI / 2, 'table');
    });
    r.on('vehicle:horn', (e) => { if (e.vehicle === r.car && this.stage === 'squeeze') this.honk(); });
  }

  private arrive() {
    const r = this.r, who = this.o.client.name;
    this.stage = 'choose';
    r.client?.face(r.me);
    r.say(who, pick(this.tale.greet, r.rng));
    r.also(who, `There’s a note on that ${kindOf(this.front)}. Or you could try squeezing out.`);
    r.goal(`Free ${this.o.client.whose} ${this.o.car.name}`, r.carAt);
    r.music(0.3, 'quest');
    if (!this.front) return;
    const note = () => local({ at: where(this.front!), yaw: this.front!.yaw }, -this.front!.size.z / 2 + 0.6, this.front!.size.x / 2 + 0.8);
    this.offs.push(r.mark(note, 'Read the note', { color: COOL, icon: 'target' }));
    this.offs.push(r.use({ label: 'Read the driver’s note', at: note, radius: 3.5, ready: () => this.stage === 'choose', run: () => this.read() }));
  }

  private read() {
    const r = this.r, own = this.owner;
    this.offs.forEach((f) => f()); this.offs = [];
    this.stage = 'seek';
    r.sound('paper', 0.8);
    r.say('Note', fill(this.tale.note, { x: own.g.clue }));
    r.goal(`Find the driver who’s ${own.g.clue}`, this.d.crowd);
    for (const q of this.crowd) {
      if (up(q.f) && q.f.actor.state === 'idle') q.f.play(q.g.pose);
      const at = () => (up(q.f) ? q.f.at : q.g.at);
      q.off = r.use({ label: `Ask ${q.g.name} to move the ${kindOf(this.front)}`, at, radius: 3, ready: () => this.stage === 'seek' && !q.asked && !q.f?.hurt, run: () => this.ask(q) });
    }
  }

  private ask(q: One) {
    const r = this.r;
    if (q.asked || this.stage !== 'seek') return;
    q.asked = true; q.off();
    if (!q.g.owner) {
      this.wrong++;
      q.f?.face(r.me); q.f?.bubble(this.tale.wrong[this.wrong % this.tale.wrong.length]); q.f?.play('shake_head', 1.5);
      r.bad('Wrong person', `Look for the one ${this.owner.g.clue}`);
      return;
    }
    this.stage = 'fetching'; this.how = 'asked'; this.wait = 0;
    r.choose('boxed:asked');
    for (const x of this.crowd) x.off();
    r.say(q.g.name, pick(this.tale.sorry, r.rng));
    r.goal(`Get in while ${q.g.name} moves the ${kindOf(this.front)}`, r.carAt);
    const v = this.front!, f = q.f;
    if (up(f) && f.actor.enter) {
      f.play('apologize', 0.8);
      r.later(0.8, () => this.board(f, v));
    } else { f?.leave(); this.seated = true; }
  }
  private board(f: Folk, v: Vehicle) {
    if (!up(f) || this.left) return;
    if (f.hurt) { this.r.later(1, () => this.board(f, v)); return; }
    f.actor.play('idle');
    void f.actor.enter!(v, { seat: 'driver', speed: 6 }).then((ok) => {
      if (!this.r.s.live || this.left) return;
      if (ok) this.seated = true;
      else if (++this.tries < 4) this.r.later(1, () => this.board(f, v));
    });
  }

  private pullOut() {
    const r = this.r, v = this.front, f = this.owner?.f;
    if (!v || this.left) return;
    this.left = true; this.debug.seat = this.wait;
    if (this.owner && f?.actor.vehicle !== v) seatDriver(r.ctx.services.characters, v, driverOf(this.owner.g.name, houseRole('driver', this.o.place.name), this.owner.g.gender));
    if (up(f)) {
      if (f.actor.vehicle === v && f.actor.state === 'ride') v.unoccupied = true;
      else if (f.actor.vehicle === v || !r.seen(f.at) || dist(f.at, where(v)) < 4) { void f.actor.enter?.(v, { seat: 'driver', instant: true }); v.unoccupied = true; }
      else f.leave({ run: true });
    }
    r.sound('engine_start', 0.7, v.position);
    v.indicator = 'left';
    this.send(v);
  }
  private send(v: Vehicle) {
    const r = this.r, T = this.S.traffic, from: Pose = { at: where(v), yaw: v.yaw };
    const ahead = r.sites.curb(local(from, 220), 200)?.lane ?? local(from, 150);
    const roam = () => { if (r.s.live && this.rolling !== v && this.S.vehicles.all.includes(v) && !T?.cruise?.(v)) T?.flee?.(v, () => this.home.at, { speed: 11 }); };
    if (!T) { this.nudge(); return; }
    void T.driveTo(v, ahead[0], ahead[1], { speed: 10, urgent: true }).then(roam, roam);
  }

  private open() {
    const r = this.r;
    this.stage = 'open';
    this.debug.moved = this.wait;
    r.good('All clear', 'The way out is open');
    r.goal(`Get in ${this.o.client.whose} ${this.o.car.name}`, r.carAt);
  }

  private squeeze() {
    const r = this.r;
    this.stage = 'squeeze'; this.how = 'squeezed';
    r.choose('boxed:squeezed');
    this.offs.forEach((f) => f()); this.offs = [];
    for (const q of this.crowd) q.off();
    r.goal('Squeeze out through the gap', this.exit[2]);
    r.say(this.o.client.name, 'Ooh, going for it. Gently! That paint has feelings.');
    r.client?.leave({ delay: 0.5, to: this.d.crowd, run: true });
  }
  private honk() {
    const r = this.r;
    if (this.left || !this.holler.honk(this.t, this.scuffs.rough)) return;
    r.say(this.owner.g.name, 'Okay, okay! I hear you! Moving!');
    const f = this.owner.f;
    if (up(f)) f.leave({ run: true });
    this.pullOut();
  }

  crashed(force: number, other?: Vehicle) { if (this.stage === 'squeeze' && force > 0.8 && (!other || other === this.front || this.others.includes(other))) this.scrape(Math.max(force, this.pace)); }
  private pace = 0;
  private scrape(force: number) {
    const r = this.r, at = r.car?.position;
    if (this.t - this.hitAt < 1.5) { if (this.scuffs.harder(force, this.t)) r.bad('Crunch!', 'That one hurt'); return; }
    this.hitAt = this.t;
    let seen = 0, by: Folk | null = null;
    for (const q of this.crowd) {
      if (!up(q.f) || !at) continue;
      const a = q.f.actor, n = notice(a.position, a.yaw, at, force > 3.5 ? 1 : 0.6, 40);
      if (!by || n > seen) { seen = n; by = q.f; }
    }
    const f = this.scuffs.hit(force, this.t, seen), hard = force > 3.5;
    r.bad(hard ? 'Crunch!' : 'Scrape!', f.mood === 'easy' ? 'A light touch' : f.mood === 'sore' ? 'That one hurt' : 'The paint is suffering');
    r.sound('impact_metal', hard ? 0.7 : 0.4, at);
    if (by && seen > 0.2) by.bubble(pick(this.tale.wince, r.rng));
    r.chat(this.o.client.name, this.scuffs.g.say(WINCE, f.mood), 'scuff', 6);
  }

  fetch(dt: number) {
    const r = this.r;
    if (!r.car) { if (due(r, this.d.row.at)) this.build(); if (!r.car) return; }
    this.roll();
    if (this.stage === 'come') { if (r.near(r.carAt, 22) || r.driving) this.arrive(); else return; }
    if (this.stage !== 'out') this.t += dt;
    if ((this.stage === 'choose' || this.stage === 'seek') && r.driving) this.squeeze();
    if (this.stage === 'seek') {
      const q = this.owner;
      if (q.f && (q.f.gone || (q.f.hurt && r.near(q.f.at, 12)))) this.ask(q);
    } else if (this.stage === 'fetching') {
      this.wait += dt;
      const [f, x] = rel(this.home, where(this.front!));
      const a = this.owner.f?.actor;
      if (a?.vehicle === this.front && a?.state === 'ride') this.seated = true;
      if (!this.left && (this.seated || this.wait > 14)) { this.pullOut(); this.wait = 0; }
      else if (this.left && (f > this.frontAt + 10 || Math.abs(x) > 5)) this.open();
      else if (this.left && this.wait > 3 && !this.rolling && f < this.frontAt + 5) this.nudge();
      else if (this.left && this.wait > 9) this.open();
    } else if (this.stage === 'squeeze') this.watch();
  }
  private nudge() {
    const v = this.front!, r = this.r;
    if (dist(where(v), local(this.home, this.frontAt + v.size.z / 2)) > 6) return;
    this.S.traffic?.release(v);
    v.driver = 'ai';
    this.rolling = v; this.debug.rolled = true;
    r.cleanup(() => { this.rolling = null; });
  }
  private rolling: Vehicle | null = null;
  private roll() {
    const v = this.rolling;
    if (!v) return;
    if (dist(where(v), this.home.at) > 40) { v.control(0, 0, 0); this.rolling = null; this.S.traffic?.flee?.(v, () => this.home.at, { speed: 11 }); return; }
    v.control(v.speed < 7 ? 0.6 : 0, 0, 0);
  }

  private watch() {
    const r = this.r, v = r.car!;
    const hit = [this.front, ...this.others].some((o) => o && overlap(where(v), v.yaw, box(v), where(o), o.yaw, box(o), 0.05));
    if (hit && !this.touching && this.pace > 0.8) this.scrape(this.pace);
    if (!hit) this.pace = Math.abs(v.speed);
    this.touching = hit;
    const [f, x] = rel(this.home, where(v));
    r.progress(this.scuffs.any ? 'Bumpy' : 'No scrapes');
    if (f > this.frontAt + 4 || Math.abs(x) > 7 || f < -14) {
      this.stage = 'out';
      if (!this.scuffs.any) { r.tip(0.15, 'Clean squeeze'); this.crowd.find((q) => up(q.f))?.f?.bubble(pick(this.tale.cheer, r.rng)); r.sound('cheer', 0.6); }
      else r.call('You’re out', 'Mostly in one piece');
    }
  }
  ready() { return this.stage === 'open' || this.stage === 'out' || !this.front; }

  haul() {
    const r = this.r;
    this.offs.forEach((f) => f()); this.offs = [];
    if (r.car) this.S.vehicles.setDamageRules?.(r.car, null);
    for (const q of this.crowd) { q.off(); if (up(q.f) && !q.f.actor.vehicle) q.f.leave({ bye: 'wave', delay: 2 + r.rng() * 3 }); }
    if (this.left && this.front) { r.fate?.(this.front, 'go'); const f = this.owner?.f; if (up(f) && f.actor.vehicle === this.front && r.rideOff) r.rideOff(f, this.front); else r.drop(this.front); }
    else r.drop(this.front);
    for (const v of this.others) r.drop(v);
  }
  drive() { this.roll(); }
  end() {
    const f = this.crowd.find((q) => q.g.owner)?.f;
    if (up(f) && f.actor.vehicle) { if (this.r.rideOff && this.left) this.r.rideOff(f, f.actor.vehicle); else f.remove(); }
  }

  bars(): Bar[] {
    if (this.r.phase !== 'fetch' || this.stage === 'come') return [];
    if (this.stage === 'squeeze') { const s = this.scuffs; return [{ label: 'Care', value: clamp(1 - s.dock / 0.7, 0.08), text: s.rough ? 'Rough' : s.any ? 'Scraped' : 'Clean', color: s.rough ? BAD : s.any ? WARN : GOOD }]; }
    if (this.stage === 'seek' || this.stage === 'fetching') { const left = this.d.par - this.t; return [{ label: 'Patience', value: clamp(left / this.d.par), text: mmss(left), color: COOL }]; }
    return [];
  }
  hint() {
    if (this.r.phase !== 'fetch') return '';
    switch (this.stage) {
      case 'choose': return 'Read the note [E] to find the driver, or get in [F] and squeeze out';
      case 'seek': return `Find the one ${this.owner.g.clue}, or go squeeze out`;
      case 'fetching': return this.r.driving ? 'Hold on while the way clears' : '';
      case 'squeeze': return this.scuffs.rough && !this.left ? 'Stuck? Lean on the horn [H] to call the driver' : 'Ease forward and steer out. A clean exit earns a tip';
      default: return '';
    }
  }
  draw(fx: Markers) {
    const r = this.r;
    if (r.phase !== 'fetch' || !r.car) return false;
    if (this.stage === 'choose' && this.front) { r.cue(fx, r.carAt); r.cue(fx, local({ at: where(this.front), yaw: this.front.yaw }, -1.5, 2), COOL, 'search'); return true; }
    if (this.stage === 'seek') {
      if (!r.near(this.d.crowd, 14)) r.beacon(fx, this.d.crowd, 3, COOL, 'search');
      for (const q of this.crowd) if (!q.asked) { const p = up(q.f) ? q.f.at : q.g.at; r.cue(fx, p, this.wrong >= 2 && q.g.owner ? GOOD : COOL, 'search'); }
      return true;
    }
    if (this.stage === 'squeeze') { fx.guide([local(this.home, 2.5), ...this.exit.slice(1, 3)], GOOD, 1.8); return true; }
    if (this.stage === 'fetching') { if (r.driving) return true; r.cue(fx, r.carAt); return true; }
    return false;
  }

  pilot(bold: boolean): Hint | null {
    const h = this.play(bold);
    return h && this.stage !== 'come' ? { ...h, whole: true } : h;
  }
  private play(bold: boolean): Hint | null {
    const r = this.r;
    if (r.phase === 'haul') return null;
    if (!r.car) return null;
    if (this.stage === 'come') return { to: this.d.row.curb, foot: true };
    if (this.stage === 'squeeze') return r.driving ? { path: bold && pickupKindAllows('ram-out') ? this.ram() : this.exit, cruise: bold && pickupKindAllows('ram-out') ? 9 : 3.5, stop: false, moment: 'squeeze' } : null;
    if (bold || this.debug.careful || this.stage === 'open' || this.stage === 'out' || !this.front) return null;
    const go = (at: XZ, moment: string, use: string): Hint => (r.near(at, 2) ? { wait: true, press: 'KeyE', moment } : { to: at, foot: true, use });
    if (this.stage === 'choose') return go(local({ at: where(this.front), yaw: this.front.yaw }, -this.front.size.z / 2 + 0.6, this.front.size.x / 2 + 0.8), 'note', 'Read the driver');
    if (this.stage === 'seek') return go(up(this.owner.f) ? this.owner.f.at : this.owner.g.at, 'driver', `Ask ${this.owner.g.name} `);
    return r.driving ? { wait: true, moment: this.left ? 'moving' : undefined } : null;
  }
  private ways: Record<string, XZ[]> = {};
  private ram() { return !this.scuffs.rough && this.t < 60 && !this.gave ? (this.ways.r ??= [local(this.home, 30)]) : ((this.gave = true), this.exit); }
  private gave = false;

  grade(): Grade {
    const score = boxedScore(this.how, this.scuffs.dock, this.wrong, this.t, this.d.par), bumpy = this.scuffs.any;
    return {
      score, rows: [['Way out', this.how === 'asked' ? 'Found the driver' : bumpy ? 'Bumpy squeeze' : 'Clean squeeze'], ['Time', mmss(this.t)]],
      note: this.how === 'asked' ? 'Asked nicely' : bumpy ? 'Bumpy exit' : 'Clean squeeze',
      finale: this.how === 'asked' ? 'You solved it by talking. Revolutionary.' : bumpy ? (this.scuffs.rough ? 'I heard that exit from two blocks away. The body shop’s already warming up.' : 'You squeezed out. The bumper has a little souvenir.') : 'Threaded that gap like a pro. I watched the video twice.',
    };
  }
}

const rows = new WeakMap<Place, Row | null>();
const rowFor = (sites: Run['sites'], p: Place) => { if (!rows.has(p)) rows.set(p, rowNear(sites, p)); return rows.get(p)!; };

export const boxed = gigDef<Data>({
  kind: 'boxed', variants: BOXED.map((v) => v.id), focus: 'fetch',
  plan(b) {
    const f = fit(b, BOXED, (p) => !!rowFor(b.sites, p));
    if (!f) return null;
    const { v, place } = f, { sites, rng } = b;
    const row = rowFor(sites, place) ?? rowNear(sites, place, false) ?? { at: place.lane, yaw: place.yaw, curb: place.curb, out: 3.4, width: 8 };
    const along = rng() < 0.5 ? 1 : -1, want = local(row, along * (14 + rng() * 6), 9);
    let crowd = sites.open(want, 20, 1.5);
    if (!sites.clearLine(row.curb, crowd) || sites.fenced(row.curb, crowd)) crowd = sites.nearby(row.curb, 14, 22, row.yaw + (along > 0 ? -0.5 : Math.PI + 0.5));
    const k = Math.floor(rng() * 1000), own = Math.floor(rng() * v.poses.length), turn = rng() * 6.28;
    const guests: Guest[] = [];
    v.poses.forEach(([pose, clue], i) => {
      let at = crowd;
      for (let j = 0; j < 8; j++) {
        at = sites.nearby(crowd, 5 + j * 0.5, 7 + j, turn + (i / v.poses.length) * Math.PI * 2 + j * 0.7);
        if (guests.every((g) => dist(g.at, at) > 6) && !sites.fenced(row.curb, at) && sites.clearLine(row.curb, at)) break;
      }
      const { name, gender } = nthNamed(witnessNamer, i, k, { role: houseRole('bystander', place.name) });
      guests.push({ at, name, gender, pose, clue, owner: i === own });
    });
    const car = b.car(['sedan', 'hatchback', 'suv']), c = b.client, w = { c: c.name, w: c.whose, car: car.name, p: place.name };
    const stand = local(row, -3, dist(row.at, row.curb) + 0.8);
    return {
      kind: 'boxed', variant: v.id, title: v.title, pitch: v.pitch, place, car, client: c, work: 40, gold: 'ask nicely or squeeze out cleanly',
      intro: fill(pick(v.intro, rng), w), goal: `Find ${c.whose} boxed-in ${car.name} near ${place.name}`, handover: v.handover,
      waits: sites.blocked(stand, 0.5) ? row.curb : stand,
      data: { row, crowd, guests, gap: gapFor(b.hard), par: Math.round(50 + dist(row.at, crowd) / 2) },
    };
  },
  make: (r, o) => new Boxed(r, o),
  ground: (o) => ({ at: o.data.row.at, free: kerb(o.data.row), early: false }),
});
