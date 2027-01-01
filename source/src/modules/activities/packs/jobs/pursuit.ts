import { jobAllowed } from '../../peaceful-missions/jobs/variants.ts';
import type { XZ } from '../../../../core/data.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { pick } from '../../sites.ts';
import { pranksters } from '../../missions/regulars.ts';
import { fillPronouns, type Appearance } from '../../../characters/api.ts';
import type { Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import { caughtOut } from '../../entry-cast/figure.ts';
import { BAD, COOL, GOOD, GREY, WARN, type Bar } from './panel.ts';
import { ahead, Roamer } from './roamer.ts';
import { at, local, type Rng, type Roads } from './roads.ts';
import { bumpPressure, chaseScore, chaseTime, clamp, driveTime, ease, fleeSpeed, hardness, mix, pressureRate, pursuitLevel, toward, type PursuitLevel } from './rules.ts';
import { dropPointer, pointer, tintPointer } from './props.ts';
import { roleAmong } from '../../persona.ts';
import { castLook, part, wear, type Look } from './people.ts';
import { inView, Shift, shuffled, wageFor, type Setup, type Figure } from './shift.ts';
import { chaseJudged, leg } from '../../nplay/goals.ts';

const WHO = 'Sergeant Moss';
const SUSPECTS = [
  { name: 'the Mascot Snatcher', what: 'swiped the intramural squirrel head', bolt: 'The squirrel is free now!', order: 'Return the squirrel head!', back: 'His name is Geraldine!', ouch: 'Mind the nuts in the trunk!', fret: 'The squirrel keeps telling me to floor it!', yield: 'Fine. The squirrel head is yours. It smells like nachos.' },
  { name: 'the Confetti Bandit', what: 'confetti-bombed the chess club', bolt: 'Checkmate was a lifestyle!', order: 'Pull over, sparky!', back: 'You’ll never vacuum me alive!', ouch: 'Ow! Glitter everywhere!', fret: 'Why did I rent a car for this?', yield: 'I’ll sweep it up. Do you have four hundred brooms?' },
  { name: 'the Parking Hopper', what: 'owes 200 parking tickets', bolt: 'Parking is a state of mind!', order: 'Time to pay those tickets!', back: 'Can I put it on a meal plan?', ouch: 'That scratch is a pre-existing scratch!', fret: 'Okay, where’s a spot? Where’s a spot?!', yield: 'Do you take payment in houseplants?' },
  { name: 'the Rival Prankster', what: 'knit sweaters for every bike rack', bolt: 'Those racks were shivering!', order: 'Drop the yarn and pull over!', back: 'I purled for nine weeks!', ouch: 'My needles!', fret: 'Knit one, panic two, panic two!', yield: 'It was a gift! They had thumbholes and everything.' },
  { name: 'the Donut Getaway', what: 'bolted with the club fair’s donuts', bolt: 'These are glazed. I earned them!', order: 'Step away from the sprinkles!', back: 'I joined forty clubs for these!', ouch: 'That jelly donut just exploded!', fret: 'We’re down to the plain ones!', yield: 'Eleven left! Wait. Ten and a half.' },
  { name: 'the Couch Joyrider', what: 'took the lounge couch for a spin', bolt: 'This couch has never seen the sun!', order: 'The couch has a curfew!', back: 'It’s my emotional support sofa!', ouch: 'There are crumbs with tenure in here!', fret: 'I can’t find reverse under the cushions!', yield: 'We found $3 in the couch. Take it. Take all of it.' },
  { name: 'the Trivia Bandit', what: 'swiped the trivia night trophy', bolt: 'Final answer: goodbye!', order: 'Category: pulling over!', back: 'Can I phone a faster friend?', ouch: 'That question was unfair!', fret: 'Who knows how brakes work?!', yield: 'A triangle has four sides. In my heart.' },
  { name: 'the Speed King', what: 'crowned {himself} fastest driver on campus', bolt: 'Behold! Zero to sixty, eventually!', order: 'Race is over, Your Majesty!', back: 'My mom says I’m extremely fast!', ouch: 'Not the fuzzy dice!', fret: 'The check engine light is judging me!', yield: 'I waive my title. Keep the cardboard crown.' },
];
export const PRANKSTERS = pranksters(SUSPECTS.map((q) => q.name)).map((p) => part(p, roleAmong(p.role, p.name) ?? p.name));
export const PRANKS = SUSPECTS.map((s, i) => ({ ...s, name: PRANKSTERS[i].name, what: fillPronouns(s.what, PRANKSTERS[i].gender) }));
export const prankLook = (i: number, plain: Appearance): Look => wear(plain, { name: PRANKSTERS[i].name, gender: PRANKSTERS[i].gender, role: PRANKSTERS[i].role });
const WORRY = ['{He}’s getting away. I will be so disappointed.', 'Moss here. You’re supposed to be closer than that.', 'Catch up before this becomes a campus legend.'];
type Twist = 'spoil' | 'boost';
const RELOAD = 12;
const PAINTS = ['#e0a000', '#7d3cff', '#16a085', '#ff4fa0', '#ff5f05', '#2fbf4a'];
const nice = (k: VehicleKind) => ({ van: 'van', hatchback: 'hatchback', sedan: 'sedan', suv: 'SUV', pickup: 'pickup', sports: 'sports car' } as Record<string, string>)[k] ?? 'car';
const ORDERS = [(c: string) => `${cap(c)}! Pull over before I use my serious voice!`, (c: string) => `Driver of the ${c}, this is awkward for both of us!`, (c: string) => `${cap(c)} up ahead! I’ve got snacks! Just pull over!`];

const COMEBACKS = ['Can’t hear you over the consequences!', 'Can’t stop, I’m late for discussion!', 'Make me! Wait, don’t make me!'];

interface Plan { l: PursuitLevel; list: { who: (typeof SUSPECTS)[number]; kind: VehicleKind; color: string; look: Look; from: number; twist: Twist }[]; time: number }

export function planPursuit(roads: Roads, from: XZ, level: number, rng: Rng): Setup<Plan> | null {
  if (!jobAllowed('jobs-pursuit')) return null;
  const start = roads.origin(from);
  if (!start || !ahead(roads.sites, start.lane, start.yaw, 90, 180, rng)) return null;
  const l = pursuitLevel(level);
  const list = shuffled(PRANKS, rng).slice(0, l.targets).map((who, i) => ({ who, twist: (l.burst && i % 2 === 0 ? 'boost' : 'spoil') as Twist, kind: pick(l.cars, rng) as VehicleKind, color: pick(PAINTS, rng), from: Math.floor(rng() * 3), look: prankLook(PRANKS.indexOf(who), { seed: Math.floor(rng() * 1e6), outfit: 'casual', shirt: pick(PAINTS, rng), backpack: false }) }));
  return { level, start, rng, roads, pay: wageFor(l.targets * mix(60, 75, hardness(level)), level), plan: { l, list, time: driveTime(220, level, 7.5, 10, 25) } };
}

export class PursuitShift extends Shift<Plan> {
  i = -1; v: Vehicle | null = null; run: Roamer | null = null;
  pressure = 0; lost = 0; engaged = false; cooldown = 0;
  private arrow = pointer('#ffb020'); private shown = 0; private stopped: Roamer[] = [];
  private wait = 0; private bumps = 0; private quality = 0; private bumpAt = -9; private took = 0;
  private pace = 0; private rush = 0; private rushed = false; private warned = false; private along = 0; private called = false; private halfway = false; private orders = 0; private redraw = 0; private stillFor = 0; private kick = 0; private alongside = false;
  private held = ''; private griped = false; private loot: { at: XZ; y: number; t: number }[] = []; private lootLeft = 0; private lootFor = 0; private grabbed = 0;
  private pending: { run: Roamer; fn: () => void }[] = [];

  constructor(s: Session, c: Setup<Plan>, v: Vehicle) { super(s, c, v); this.verb = 'patrol car';
    for (const t of this.L.list) { const i = SUSPECTS.findIndex((q, k) => q.name === t.who.name || PRANKS[k].name === t.who.name); t.who = PRANKS[i]; t.look = castLook(this.S.characters, PRANKSTERS[i], t.look, PRANKSTERS); } }

  start() {
    if (!jobAllowed('jobs-pursuit')) { this.s.fail('Nothing to do here right now'); return; }
    this.S.vehicles?.setDamageRules?.(this.ride, { scale: 0 });
    this.s.on('player:damaged', (e) => { if (e.source === 'crash') this.S.player.heal(e.amount); });
    this.arrow.visible = false; this.root.add(this.arrow);
    this.s.cleanup(() => dropPointer(this.arrow));
    this.s.on('traffic:handover', (e) => { if (e.vehicle === this.v && e.reason === 'hit' && this.run) { if (this.gap < 12) this.crashed(4, e.vehicle); if (this.run && this.run.stun <= 0) this.run.hit(1); } });
    const reach = this.L.l.range + 10;
    this.action({ label: () => this.about('Order {him} to pull over'), ready: () => !!this.v && this.engaged && this.cooldown <= 0 && this.gap < reach, run: () => this.order(),
      soon: () => this.engaged && this.cooldown <= 0.45 && this.gap < reach + Math.max(0, this.ride.speed - (this.v?.speed ?? 0)) * 0.45,
      refusal: () => (!this.v ? '' : this.cooldown > 0 ? `Loudhailer ready in ${Math.ceil(this.cooldown)}s` : 'Too far away to be heard') });
    this.next();
  }

  get gap() { return this.v ? dist(this.here, at(this.v.position)) : Infinity; }
  get who() { return this.L.list[this.i].who; }
  private about(text: string) { return fillPronouns(text, this.L.list[Math.max(0, this.i)].look.gender); }

  private next() {
    const t = this.L.list[++this.i], ctx = this.s.ctx, eye = at(ctx.camera.position);
    const seen = (q: XZ) => inView(ctx, q, 220) && this.s.sites.clearLine(eye, q);
    const spot = ahead(this.s.sites, this.here, this.ride.yaw, 140, 210, this.rng, undefined, undefined, seen) ?? ahead(this.s.sites, this.here, this.ride.yaw, 90, 180, this.rng);
    if (spot && !seen(spot.at)) this.S.traffic?.clear?.(spot.at[0], spot.at[1], 30);
    const v = (this.v = spot && this.car(t.kind, spot.at, spot.yaw, { color: t.color, driver: 'ai', kinematic: true }));
    if (!v || !spot) { this.v = null; this.s.fail('The driver slipped away'); return; }
    t.look = castLook(ctx.services.characters, PRANKSTERS[PRANKS.findIndex((s) => s.name === t.who.name)], t.look, PRANKSTERS);
    ctx.services.characters?.setDriver?.(v, t.look);
    this.run = new Roamer(ctx, this.s.sites, v, this.rng, () => this.here, 6, this.L.l.twisters);
    this.run.home = this.c.start.center;
    this.griped = false;
    this.orders = this.pressure = this.lost = this.cooldown = this.bumps = this.took = this.pace = this.rush = this.along = this.shown = this.stillFor = this.lootLeft = this.lootFor = this.grabbed = 0; this.loot = [];
    this.engaged = this.rushed = this.warned = this.called = this.halfway = false; this.redraw = 0;
    this.music(0.4, 'chase');
    this.sound('police_radio', 0.8); this.feel(0.2);
    this.s.time = driveTime(spot.path.length, this.level, 7.5, 10, 25);
    const [x, y] = local(this.here, this.ride.yaw, 1), fore = (spot.at[0] - this.here[0]) * (x - this.here[0]) + (spot.at[1] - this.here[1]) * (y - this.here[1]);
    this[this.i ? 'also' : 'say'](WHO, `${cap(t.who.name)} ${t.who.what}! ${cap(nice(t.kind))}, ${fore > 0 ? 'up ahead' : 'behind you'}.`);
    this.goal(`Catch up to ${t.who.name}`, at(v.position));
    this.s.step.progress = this.L.list.length > 1 ? `${this.i}/${this.L.list.length} stopped` : '';
    this.show();
  }

  private order() {
    if (this.cooldown > 0 || !this.v) return;
    this.cooldown = RELOAD; this.pressure = clamp(this.pressure + 0.12); this.redraw = 0;
    this.sound('siren_chirp', 1); this.v.honk?.(); this.feel(0.35, 200); this.kick = 1;
    this.pop(at(this.v.position), COOL);
    this.panel.callout('Pull over!', COOL, '+12% pressure');
    const first = this.orders++ === 0, w = this.who;
    this.say('You', first ? w.order : ORDERS[(this.L.list[this.i].from + this.orders) % ORDERS.length](nice(this.v.kind)));
    this.retort(2.4, bare(w.name), first ? w.back : this.any(COMEBACKS));
  }

  crashed(force: number, other?: Vehicle) {
    if (!this.v || other !== this.v || !this.run || this.closing || this.s.elapsed - this.bumpAt < 2.5) return false;
    this.engage();
    this.bumpAt = this.s.elapsed; this.bumps++; this.redraw = 0; this.kick = 1;
    const gain = bumpPressure(force, this.level);
    this.pressure = clamp(this.pressure + gain);
    const v = this.v, mid = { x: (v.position.x + this.ride.position.x) / 2, y: v.position.y + 0.7, z: (v.position.z + this.ride.position.z) / 2 };
    this.burst('sparks', mid, { count: Math.round(clamp(force * 2, 6, 18)) });
    this.feel(clamp(force / 14, 0.35, 0.8), 200);
    if (this.pressure < 1) {
      this.run.hit(0.9);
      this.panel.callout(force > 9 ? 'Big hit!' : 'Bumped!', WARN, `+${Math.round(gain * 100)}% pressure`);
      if (!this.griped) this.griped = this.chat(bare(this.who.name), this.who.ouch, -3);
    }
    return true;
  }

  private engage() {
    if (this.engaged || !this.v) return;
    this.engaged = true; this.redraw = 0; this.pace = Math.max(0, this.ride.speed);
    this.s.time = chaseTime(this.level) + Math.min(10, Math.round(this.time / 4));
    this.sound('siren_blip', 0.8); this.v.honk?.(); this.ride.siren = true;
    this.burst('smoke', this.tail(this.v), { count: 8, scale: 0.8 });
    this.sound('tire_chirp', 0.8, this.v.position); this.touch('go', 0.7, 200);
    this.music(0.75, 'chase');
    this.panel.callout('Pursuit!', BAD, `Catch ${this.who.name}`);
    this.say(bare(this.who.name), this.who.bolt);
    this.goal(`Catch ${this.who.name}`, at(this.v.position));
  }
  private tail(v: Vehicle) { const p = local(at(v.position), v.yaw, -v.size.z * 0.4); return { x: p[0], y: v.position.y + 0.3, z: p[1] }; }

  parkedOff(dt: number) { this.coast(dt); if (this.run) { this.run.speed = 3; this.run.tick(dt); } }
  rest(dt: number) { this.coast(dt); if (this.fled && this.run && this.stage.cars.has(this.run.v)) this.run.tick(dt); }
  private fled = false;
  giveUp() { super.giveUp(); this.pending = []; this.fled = true; if (this.run) this.run.speed = Math.max(this.run.speed, 12); }
  private coast(dt: number) {
    for (const r of this.stopped) {
      if (!this.stage.cars.has(r.v)) continue;
      if (!r.settled) r.tick(dt);
      if (!r.settled && this.driving) r.cushion(this.ride, dt);
    }
    if (this.pending.length) this.pending = this.pending.filter((q) => { if (!this.stage.cars.has(q.run.v)) return false; if (!q.run.settled) return true; q.fn(); return false; });
  }

  tick(dt: number) {
    this.coast(dt);
    if (!this.v || !this.run) { if ((this.wait -= dt) <= 0) this.next(); return; }
    const { l } = this.L, v = this.v, run = this.run, p = at(v.position), me = this.here, gap = dist(me, p);
    this.target = p;
    this.pace = this.ride.speed > this.pace ? toward(this.pace, this.ride.speed, 8 * dt) : Math.max(0, this.pace - 2.5 * dt);
    if (!this.engaged) {
      run.speed = gap > 170 ? 3 : mix(6, 3.5, clamp((gap - l.range - 25) / 50));
      const gain = this.ride.speed - v.speed;
      if (gap < l.range + 25 || (gap < 90 && gain > 0 && (gap - 10) / gain < 3)) this.engage();
    } else {
      this.took += dt;
      this.cooldown = Math.max(0, this.cooldown - dt);
      const fw = (me[0] - p[0]) * -Math.sin(v.yaw) + (me[1] - p[1]) * -Math.cos(v.yaw), alongside = gap < 14 && fw > -1.5;
      const lat = (me[0] - p[0]) * Math.cos(v.yaw) - (me[1] - p[1]) * Math.sin(v.yaw), closing = this.ride.speed - v.speed;
      if (Math.abs(fw) < (v.size.z + this.ride.size.z) / 2 + 0.6 && Math.abs(lat) < v.size.x && closing > 3) this.crashed(closing, v);
      this.stillFor = v.speed < 3 && gap < 16 ? this.stillFor + dt : 0;
      this.pressure = clamp(this.pressure + pressureRate(l, gap, alongside, v.speed) * dt);
      this.along = toward(this.along, alongside ? 1 : 0, (alongside ? 2 : 1) * dt);
      if (this.along >= 1 && !this.called) { this.called = true; this.panel.callout(this.about('Cutting {him} off'), GOOD, 'Pressure builds faster', true); this.sound('select', 0.6); this.feel(0.2); }
      if (this.along <= 0) this.called = false;
      this.alongside = alongside;
      if (!this.rushed && this.pressure > 0.35 && gap < l.range && (this.pressure > 0.5 || (!this.replying && this.silence > -3)) && v.speed > 6) this.twist(v);
      else if (!this.halfway && this.pressure > 0.75) {
        this.halfway = true; this.panel.callout(this.about('Almost got {him}'), GOOD, '', true); this.sound('notify', 0.7);
        this.chat(bare(this.who.name), this.who.fret, -2.5);
      }
      this.rush = Math.max(0, this.rush - dt);
      this.spill(v, dt);
      run.speed = fleeSpeed(l, this.level, gap, this.pressure, this.pace) * (1 + l.burst * ease(this.rush / 1.5));
      this.lost = gap > l.leash ? this.lost + dt : Math.max(0, this.lost - dt * 2);
      if (this.lost > 0.5 && !this.warned) { this.warned = true; this.alarm(this.about('Losing {him}!'), this.about('Close the gap or {he} gets away')); this.remark('lost', WHO, WORRY.map((w) => this.about(w)), 10); }
      if (this.lost <= 0) this.warned = false;
      if (this.lost >= l.escape) { this.s.fail(`${cap(this.who.name)} got away`); return; }
      if (this.pressure >= 1) { this.caught(); return; }
    }
    if ((this.redraw -= dt) <= 0) { this.redraw = 0.1; this.show(); }
    run.tick(dt);
    const blow = run.cushion(this.ride, dt);
    if (blow > 3 && this.crashed(blow, v)) {
      this.sound(blow > 9 ? 'crash' : 'crash_light', clamp(0.5 + blow / 40, 0.6, 0.9));
      this.S.player.shake?.(clamp(blow / 40, 0.15, 0.35));
    }
  }

  private show() {
    const { l } = this.L;
    if (!this.engaged) { this.panel.bars([]); this.panel.say('Close in on the driver. Hold [Shift] to boost'); return; }
    const gap = this.gap, bars: Bar[] = [{ label: 'Pressure', value: this.pressure, color: this.pressure > 0.7 ? GOOD : WARN },
      { label: 'Loudhailer', value: 1 - this.cooldown / RELOAD, color: this.cooldown > 0 ? GREY : COOL, text: this.cooldown > 0 ? `${Math.ceil(this.cooldown)}s` : 'Ready' }];
    if (this.lost > 0) bars.push({ label: 'Escaping in', value: 1 - this.lost / l.escape, color: BAD, text: `${Math.ceil(l.escape - this.lost)}s`, urgent: true });
    this.panel.bars(bars);
    this.panel.say(gap > l.range ? 'Out of range. Close in to apply pressure' : this.alongside ? 'Alongside: pressure builds fast' : this.stillFor > 0.5 ? this.about('Boxed in: hold {him} there') : this.rush > 0 ? this.about('Hang on through {his} burst of speed') : this.loot.length ? this.about('Drive through the loot to rattle {him}') : this.about('Tail {him}, pull alongside or bump {him}'));
  }

  private blurt(who: string, text: string) {
    if (this.held || this.chat(who, text, -2)) return;
    const i = this.i; this.held = text;
    const again = (n: number) => this.later(1, () => {
      if (this.held !== text) return;
      if (i !== this.i || !this.engaged || n <= 0 || this.chat(who, text, -2.5)) this.held = ''; else again(n - 1);
    });
    again(4);
  }

  private twist(v: Vehicle) {
    this.rushed = true; v.honk?.();
    const kind = this.L.list[this.i].twist, who = bare(this.who.name);
    switch (kind) {
      case 'boost':
        this.rush = 5; this.alarm('Panic boost!', this.about('Stay with {him}'), 'timer_tick');
        this.sound('boost_surge', 1, v.position); this.burst('smoke', this.tail(v), { count: 10, scale: 0.8 });
        this.blurt(who, 'Emergency espresso! For the car!'); this.music(0.95, 'chase'); break;
      case 'spoil':
        this.lootLeft = 3; this.lootFor = 0; this.panel.callout('Loot overboard!', '#ffc23c', this.about('Drive through it to rattle {him}'));
        this.sound('notify', 0.8); this.blurt(who, 'Ack! My loot is falling out!'); break;
      default: { const never: never = kind; void never; }
    }
  }
  private spill(v: Vehicle, dt: number) {
    if (this.lootLeft > 0 && (this.lootFor -= dt) <= 0) { this.lootLeft--; this.lootFor = 1.1; const q = local(at(v.position), v.yaw, -v.size.z / 2 - 1); this.loot.push({ at: q, y: this.s.ground(q).y, t: 6 }); }
    if (!this.loot.length) return;
    for (const o of this.loot) {
      const q = o.at, d = dist(q, this.here);
      o.t -= dt;
      if (d < 4.5) {
        o.t = 0; this.grabbed++;
        this.pressure = clamp(this.pressure + 0.05, 0, 0.99); this.redraw = 0;
        this.sound('collect', 0.7, undefined, 1 + this.grabbed * 0.08); this.feel(0.25, 90);
        this.award(2, this.grabbed > 1 ? `Loot grabbed ×${this.grabbed}` : 'Loot grabbed', '#ffc23c', '+5% pressure');
      }
    }
    if (this.loot.some((o) => o.t <= 0)) this.loot = this.loot.filter((o) => o.t > 0);
  }

  private caught() {
    this.loot = []; this.lootLeft = 0;
    const v = this.v!, t = this.L.list[this.i], run = this.run!;
    run.halt(); this.stopped.push(run);
    this.run = null; this.v = null; this.engaged = false; this.alongside = false;
    this.sound('screech', 0.5, v.position); this.sound('wanted_clear', 0.7); this.pop(at(v.position), GOOD); this.feel(0.5, 300);
    const last = this.i === this.L.list.length - 1;
    this.pending.push({ run, fn: () => {
      const c = at(v.position), side = v.size.x / 2 + 0.7;
      const spot = [local(c, v.yaw, 0.3, -side), local(c, v.yaw, 0.3, side), local(c, v.yaw, -(v.size.z / 2 + 0.8))].find((q) => dist(q, this.here) > 3 && !this.s.sites.blocked(q, 0.3));
      const sorry = (f: Figure) => {
        f.face(this.here); f.play('talk');
        if (!f.act('apologize')) f.act('shrug');
        f.after(2.2, () => f.play('idle'));
      };
      const out = caughtOut(this, v, t.look, sorry), f = out ?? (spot ? this.person(spot, v.yaw, t.look) : null);
      if (!f) { if (!last) this.leaveCar(v); return; }
      v.unoccupied = true;
      if (!out) f.leave(v, () => sorry(f));
      if (!last) this.linger(() => c, () => { this.drop(f); this.stage.uncar(v); });
    } });
    const streak = this.combo.hit(true), gentle = this.bumps === 0, what = streak ? `Busted ×${streak}` : 'Busted!';
    leg(this.s, this.took, gentle ? 0 : 1);
    this.quality += (chaseScore(this.took, this.L.l) + (gentle ? 0.1 : 0)) / this.L.list.length;
    if (gentle || streak) this.award(5 + this.c.pay * ((gentle ? 0.08 : 0) / this.L.list.length + streak * 0.04), gentle ? 'Clean stop' : what, gentle ? GOOD : WARN);
    else this.panel.callout(what, GOOD);
    const name = bare(t.who.name);
    this.ride.siren = false;
    if (last) {
      this.s.step.progress = '';
      this.panel.bars([{ label: 'Pressure', value: 1, color: GOOD }]);
      this.glance(() => v.position, 2);
      chaseJudged(this.s, this.L.l.nerve, (t) => chaseScore(t, this.L.l), this.quality);
      this.finish(this.L.list.length > 1 ? `${this.L.list.length} drivers stopped` : `${cap(t.who.name)} stopped`, [name, t.who.yield], this.quality, 1, 2.6);
      return;
    }
    this.music(0.4, 'chase');
    this.say(name, t.who.yield);
    this.s.time = Math.max(this.time, 30);
    this.s.step.progress = `${this.i + 1}/${this.L.list.length} stopped`;
    this.panel.bars([]); this.panel.say('More trouble on the way');
    this.goal('Pranks aren’t over yet');
    this.wait = 2.5;
  }

  paint(fx: Markers) {
    for (const q of this.loot) fx.gem(q.at[0], q.y, q.at[1], true);
    this.kick = Math.max(0, this.kick - this.dt * 3);
    const a = this.arrow;
    this.shown = toward(this.shown, this.v ? 1 : 0, this.dt * (this.v ? 2 : 3));
    a.visible = this.shown > 0;
    if (!a.visible) return;
    const body = this.v ?? this.stopped[this.stopped.length - 1]?.v;
    if (!body) return;
    const p = body.position, d = dist(this.here, at(p)), k = clamp(d / 30, 1.2, 4), now = this.s.ctx.time;
    a.position.set(p.x, p.y + body.size.y + 1.8 + (k - 1) * 1.2 + Math.sin(now * 4) * 0.2, p.z);
    a.scale.setScalar(k * ease(this.shown) * (1 + this.kick * 0.35)); a.rotation.y = now * 2;
    tintPointer(a, '#ffb020', '#5fe08a', this.v ? ease(this.pressure) : 1);
  }
}
const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
const bare = (s: string) => cap(s.replace(/^the /, ''));
