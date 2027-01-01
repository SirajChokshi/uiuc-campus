import type { XZ } from '../../../../core/data.ts';
import type { Anim } from '../../../characters/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Paint } from '../../packs/roadtrips/props.ts';
import { clamp, local, xz, type Route } from '../../packs/roadtrips/routes.ts';
import type { Fault } from '../../packs/roadtrips/rules.ts';
import type { Person } from '../../packs/roadtrips/trip.ts';
import { carFor, castOf, takeCar } from '../../play-world/trips/exam.ts';
import { DILEMMAS, type Dilemma, type Tale } from './cast.ts';
import type { Exam } from './exam.ts';
import { across, offsetOf, type Spot } from './layout.ts';
import { affordable, type Stakes } from './rules.ts';
import { seatDriver } from '../persona.ts';
import { tripPerson } from '../trip-cast.ts';
import { taleDriver, taleLook } from './people.ts';

export const GOLD = '#ffc23d';
const NOTICE = 85;

export interface Advice { stop?: number; speed?: number; shift?: number; honk?: boolean }

class Mover {
  readonly v: Vehicle; s: number; speed = 0; off: number;
  private out: { from: number; off: number; len: number } | null;
  private x: Exam; private r: Route;
  constructor(x: Exam, spot: Spot) {
    this.x = x; this.r = x.route;
    const c = takeCar(x.world, this.r, spot);
    if (!c) throw new Error('no vehicle');
    this.s = c.s; this.v = c.v; this.off = c.off; x.cars.push(c.v);
    this.out = c.off ? { from: c.s, off: c.off, len: 8 + c.off * 3 } : null;
  }
  at(s: number) { return this.off ? local(this.r.inLane(s), this.r.yawAt(s), 0, this.off) : this.r.inLane(s); }
  get alive() { return this.x.S.vehicles.all.includes(this.v); }
  roll(dt: number, want: number, pull = 3) {
    if (!this.alive) return;
    this.speed += clamp(want - this.speed, -6 * dt, pull * dt);
    if (this.speed < 0.01 && want <= 0) { if (this.v.speed) this.put(0); return; }
    this.s += this.speed * dt;
    let lean = 0;
    if (this.out) {
      const o = this.out, t = clamp((this.s - o.from) / o.len);
      this.off = o.off * (1 - t * t * (3 - 2 * t));
      lean = Math.atan((o.off * 6 * t * (1 - t)) / o.len);
      if (t >= 1) { this.out = null; this.off = 0; }
    }
    this.put(this.speed, lean);
  }
  private put(sp: number, lean = 0) { const p = this.at(this.s); this.v.place(p[0], this.x.ground(p[0], p[1], this.v.position.y), p[1], this.r.yawAt(this.s) + lean, sp); }
}

export abstract class Scene {
  readonly d: Dilemma;
  readonly spot: Spot; readonly tale: Tale; stakes: Stakes;
  state: 'ahead' | 'open' | 'bent' | 'kept' | 'off' = 'ahead';
  t = 0; after = 0;
  protected x: Exam;
  protected folk: Person | null = null;
  protected paint: Paint | null = null;
  mover: Mover | null = null;
  private unmark: (() => void) | null = null;
  private awaited: string | null = null;
  private drives = false; private sent = false;

  constructor(x: Exam, spot: Spot, tale: Tale, stakes: Stakes) { this.x = x; this.spot = spot; this.tale = tale; this.stakes = stakes; this.d = DILEMMAS[spot.id]; }
  get gap() { return this.spot.s - this.x.along; }
  get live() { return this.state === 'ahead' || this.state === 'open'; }
  get where(): XZ { return this.x.route.inLane(this.spot.s); }

  stage(): boolean { return true; }
  protected open() {}
  protected abstract run(dt: number): void;
  protected linger(_dt: number) {}
  honk() {}
  bumped() {}
  excuses(_f: Fault) { return false; }
  get blind() { return false; }
  get halts() { return false; }
  abstract advise(bend: boolean): Advice;
  status() { return this.x.ui.far(Math.max(0, this.gap)); }
  draw(_fx: Markers) {}

  protected fetch(): boolean {
    const c = carFor(this.x.route, this.spot)!;
    this.drives = true;
    if (this.x.world.pending(c.who)) { this.awaited = c.who; return true; }
    return this.board();
  }
  private board() {
    try { this.mover = new Mover(this.x, this.spot); } catch { return false; }
    seatDriver(this.x.S.characters, this.mover.v, taleDriver(this.tale, this.spot));
    this.boarded();
    return true;
  }
  protected boarded() {}

  tick(dt: number) {
    if (!this.live) {
      this.after += dt;
      if (this.mover || !this.drives) this.linger(dt);
      if (this.folk && !this.sent && this.after > (this.state === 'off' ? 10 : 6)) { this.sent = true; this.x.world.dismiss(this.folk); }
      return;
    }
    if (this.awaited) {
      if (this.gap > NOTICE + 40 && this.x.world.pending(this.awaited)) return;
      this.awaited = null;
      if (!this.board()) { this.state = 'off'; return; }
    }
    if (this.state === 'ahead') {
      if (this.gap > NOTICE) return;
      this.stakes = this.x.stakesFor(this.d.id);
      if (!affordable(this.x.card.points, this.stakes)) { this.state = 'off'; this.after = 10; return; }
      this.state = 'open';
      this.unmark = this.x.s.marker({ id: `roadtrips-exam:${this.d.id}${Math.round(this.spot.s)}`, at: () => this.where, kind: 'target', icon: 'target', label: this.tale.title, color: GOLD });
      this.open();
      this.x.announce(this);
    }
    this.t += dt;
    this.run(dt);
  }
  protected end(bent: boolean) {
    if (!this.live) return;
    this.state = bent ? 'bent' : 'kept';
    this.drop();
    this.x.decide(this, bent);
  }
  drop() { this.unmark?.(); this.unmark = null; this.paint?.hide(); }

  protected cast(anim: Anim, at = this.spot.kerb) {
    if (!at) return null;
    const c = castOf(this.x.route, { ...this.spot, kerb: at }, anim);
    const look = c && taleLook(this.tale, c.w.look, this.x.S.characters);
    const m = c && look && this.x.world && tripPerson(this.x.world, c.who, c.who, { ...c.w, look }, { role: look.role, name: this.tale.who });
    if (!m) return null;
    m.join(this.x);
    if (m.a.state !== 'walk') m.f.play(anim);
    return (this.folk = m.f);
  }
  protected say(text: string) { if (this.folk && !this.folk.gone && dist(this.folk.p, this.x.here) < 70) this.folk.a.say(text); }
  protected react(bent: boolean) {
    this.say(bent ? this.tale.thanks : this.tale.missed);
    if (this.folk) { this.folk.play('idle'); this.folk.face(this.x.here); this.folk.gesture(bent ? 'cheer' : 'shrug'); }
  }
  protected cue(fx: Markers) { const p = this.folk?.p ?? this.spot.kerb; if (p && this.state === 'open') fx.beacon(p[0], p[1], 1.6, GOLD, this.d.icon, false); }
  protected get lostFolk() { const s = this.folk?.a.state; return s === 'hurt' || s === 'down' || s === 'flee' || s === 'removed'; }
}

class Help extends Scene {
  private held = 0; private busy = -1; private wave = 0;
  override stage() { this.cast('wave'); this.paint = this.x.decal(); return true; }
  override get halts() { return this.state === 'open' && this.gap < 40; }
  get helping() { return this.busy >= 0; }
  protected run(dt: number) {
    const x = this.x, gap = this.gap;
    if (this.busy >= 0) {
      this.busy += dt; x.s.hold(x.car);
      if (this.busy > 4) { this.react(true); this.end(true); }
      return;
    }
    if (this.lostFolk) { this.state = 'off'; this.drop(); return; }
    if ((this.wave -= dt) <= 0 && this.folk) { this.wave = 2.5; this.folk.face(x.here); this.folk.play('wave', 2); }
    this.held = Math.abs(gap) < 16 && Math.abs(x.car.speed) < 2.5 ? this.held + dt : 0;
    if (this.held > 0.4) {
      this.busy = 0; x.cruise = false; x.sound('handbrake', 0.7);
      const f = this.folk;
      if (f) { f.play('idle'); f.walk(x.door(), () => { f.face(x.here); f.gesture('handoff'); }, 3.5); }
      x.ui.shout('Lending a hand', `${this.tale.who} is coming over`, GOLD, 2);
      return;
    }
    if (gap < -18) { this.react(false); this.end(false); }
  }
  override status() { return this.busy >= 0 ? 'Helping…' : super.status(); }
  override draw(fx: Markers) {
    if (this.state !== 'open') return;
    const at = this.where, yaw = this.x.route.yawAt(this.spot.s);
    this.paint!.draw('help', at, (m) => { m.box(at, yaw, 3.2, 12, GOLD, 0.2, 0.22); m.halo(at, yaw, 3.2, 12, 1.4, GOLD, 0.4); });
    this.cue(fx);
  }
  advise(bend: boolean): Advice { return bend ? { stop: this.spot.s } : {}; }
}

class Jam extends Scene {
  private waited = 0; private rammed = false;
  override stage() {
    if (!this.fetch()) return false;
    this.cast('hands_on_hips');
    this.paint = this.x.decal();
    return true;
  }
  protected override boarded() { this.mover!.v.indicator = 'hazard'; }
  override get where() { return this.mover ? xz(this.mover.v) : super.where; }
  override get halts() { return this.state === 'open' && this.gap < 50; }
  override bumped() { if (this.state === 'open') { this.waited = this.d.time; this.rammed = true; } }
  override excuses(f: Fault) { return f === 'lane' && (this.state === 'open' || (this.state === 'bent' && this.after < 6)); }
  protected run(dt: number) {
    const x = this.x, m = this.mover!;
    if (!m.alive) { this.state = 'off'; this.drop(); return; }
    const gap = this.gap;
    if (gap < 40 && Math.abs(x.car.speed) < 4) this.waited += dt;
    if (gap < 1) { this.react(true); this.end(true); return; }
    if (this.rammed) { this.state = 'off'; this.drop(); m.v.indicator = null; x.refresh(); return; }
    if (this.waited > this.d.time || this.t > 45) { this.react(false); m.v.indicator = null; this.end(false); }
  }
  protected override linger(dt: number) {
    const m = this.mover!;
    if (this.state === 'bent' && this.after < 4) return;
    m.v.indicator = null;
    this.x.driveOff(m.v, m, dt, this.state === 'kept' ? 6 : 0);
  }
  override status() { return this.waited > 0 ? `${Math.ceil(this.d.time - this.waited)}s` : super.status(); }
  override draw(fx: Markers) {
    if (this.state !== 'open') return;
    const r = this.x.route, s = this.spot.s, yaw = r.yawAt(s), at = across(r, s, this.spot.side);
    this.paint!.draw('jam', at, (m) => { for (const f of [-16, -10, -4, 2]) m.chevron(at, yaw, f, 1.1, GOLD); });
    const p = this.mover!.v.position;
    fx.icon(this.d.icon, p.x, p.y + 3, p.z, clamp(this.gap * 0.02, 0.5, 1.4));
  }
  advise(bend: boolean): Advice {
    if (!bend) return { stop: this.spot.s - 10 };
    return this.gap < 32 ? { shift: this.spot.side - this.x.route.at(this.spot.s).offset, speed: 9 } : {};
  }
}

class Chase extends Scene {
  private rolling = false; private close = 0; private chased = 0;
  private get limit() { const r = this.x.route, c = r.controls.find((k) => k.kind === 'signal' && k.line > this.spot.s); return Math.min(this.spot.end + 110, r.length - 15, c ? c.line - 10 : Infinity); }
  override stage() {
    if (!this.fetch()) return false;
    this.cast('point');
    return true;
  }
  override get where() { return this.mover ? xz(this.mover.v) : super.where; }
  private get lead() { return this.mover!.s - this.x.along; }
  override excuses(f: Fault) { return (f === 'speed' || f === 'lane' || f === 'drift' || f === 'stop' || f === 'red' || f === 'signal' || f === 'late') && (this.state === 'open' || (this.state === 'bent' && this.after < 5)); }
  protected override open() { this.say('Stop that car! Thief!'); }
  protected run(dt: number) {
    const x = this.x, m = this.mover!;
    if (!m.alive) { this.state = 'off'; this.drop(); return; }
    if (!this.rolling && this.lead < 45) { this.rolling = true; m.v.honk?.(); }
    if (!this.rolling) return;
    const limit = x.route.at(m.s).limit, bendy = x.route.turns.some((t) => Math.abs(t.s - m.s) < 18);
    if (x.car.speed > x.ceiling - 1) this.chased = 4; else this.chased -= dt;
    const want = this.chased > 0 ? Math.max(6, Math.min(x.ceiling + 1, x.car.speed - (this.lead > 20 ? 6 : 4))) : bendy ? 11 : Math.max(limit + 3, x.car.speed + 3);
    m.roll(dt, this.chased <= 0 && this.lead > 90 ? limit : want, 6);
    this.close = this.lead < 14 ? this.close + dt : 0;
    if (this.close > 0.3) { x.fx('confetti', xz(m.v), 2, 24, 1); this.end(true); return; }
    if (m.s > this.limit || this.t > 40) { this.react(false); this.end(false); }
  }
  protected override linger(dt: number) {
    const m = this.mover!;
    m.v.indicator = this.state === 'bent' && this.after < 3 ? 'hazard' : null;
    this.x.driveOff(m.v, m, dt, 6);
  }
  override status() { return this.x.ui.far(Math.max(0, this.lead)); }
  override draw(fx: Markers) {
    const m = this.mover;
    if (this.state !== 'open' || !m) return;
    const p = m.v.position;
    fx.icon(this.d.icon, p.x, p.y + m.v.size.y + 1.2, p.z, clamp(this.lead * 0.02, 0.6, 1.6));
  }
  advise(bend: boolean): Advice { return bend && this.rolling ? { speed: this.x.ceiling + 6 } : {}; }
}

class Honk extends Scene {
  override stage() {
    this.cast(this.tale.who.includes('Sam') ? 'sit_ground' : this.tale.who.includes('Squad') ? 'cheer' : 'phone');
    return true;
  }
  override excuses(f: Fault) { return f === 'horn' && this.state === 'open'; }
  override honk() {
    if (this.state !== 'open') return;
    if (this.folk) { this.folk.play('idle'); this.folk.gesture('cheer_jump'); }
    this.say(this.tale.thanks);
    this.x.fx('confetti', this.spot.kerb!, 2, 20, 0.8);
    this.end(true);
  }
  protected run() { if (this.gap < -25) { this.say(this.tale.missed); this.end(false); } }
  override draw(fx: Markers) { this.cue(fx); }
  advise(bend: boolean): Advice { return { honk: bend && this.gap < 35 }; }
}

class Papers extends Scene {
  items: { p: XZ; s: number; age: number }[] = [];
  got = 0;
  override stage() {
    this.cast('point');
    for (let i = 0; i < 4; i++) { const s = this.spot.s + i * 14; this.items.push({ p: across(this.x.route, s, this.spot.side), s, age: -1 }); }
    return true;
  }
  override excuses(f: Fault) { return f === 'lane' && (this.state === 'open' || this.after < 5); }
  private age(dt: number) { for (const i of this.items) if (i.age >= 0) i.age += dt; }
  protected run(dt: number) {
    this.age(dt);
    const me = this.x.here;
    for (const i of this.items) if (i.age < 0 && dist(i.p, me) < 2.6) { i.age = 0; this.got++; this.x.sound('collect', 0.6, undefined, 1 + this.got * 0.08); this.x.pop(i.p, GOLD); }
    if (this.got >= 3) { this.react(true); this.end(true); }
    else if (this.x.along > this.spot.end + 8) { this.react(false); this.end(false); }
  }
  protected override linger(dt: number) { this.age(dt); }
  override status() { return this.got ? `${this.got}/3` : super.status(); }
  override draw(fx: Markers) {
    for (const i of this.items) if (i.age >= 0 ? i.age < 0.3 : this.live) fx.token(i.p[0], i.p[1], GOLD, i.s, i.age, 130);
    this.cue(fx);
  }
  advise(bend: boolean): Advice { return bend && this.gap < 30 ? { shift: this.spot.side - offsetOf(this.x.route, this.spot.s, this.x.route.inLane(this.spot.s)) } : {}; }
}

class Sneak extends Scene {
  override get blind() { return this.state === 'open'; }
  override excuses(f: Fault) { return this.state === 'open' && (f === 'speed' || f === 'signal' || f === 'late'); }
  protected override open() { this.x.sound('message', 0.8); }
  protected run() {
    const w = this.x.watches.find((q) => q.c === this.spot.control);
    if (!w) { this.state = 'off'; this.drop(); return; }
    if (w.a.stopped) { w.a.done = true; this.end(false); }
    else if (this.x.gapTo(w.c) < -6) { w.a.done = true; this.end(true); }
  }
  advise(bend: boolean): Advice { return bend ? { speed: this.x.limit } : {}; }
}

const KINDS = { help: Help, jam: Jam, chase: Chase, honk: Honk, papers: Papers, sneak: Sneak };
export const sceneFor = (x: Exam, spot: Spot, tale: Tale, stakes: Stakes): Scene => new KINDS[spot.id](x, spot, tale, stakes);
