import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import type { Vehicle, VehicleDoor } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { dist } from '../../graph.ts';
import { grade } from '../../missions/career.ts';
import { judged } from '../../nplay/goals.ts';
import type { Session } from '../../packs.ts';
import type { Lot, Pose } from '../../packs/roadtrips/lot.ts';
import type { Paint } from '../../packs/roadtrips/props.ts';
import { clamp, local, relative, xz, type Rng } from '../../packs/roadtrips/routes.ts';
import { fit, overlap, PAR, parkPoints, parkWord, tolerance, touches, type Box, type Fit, type Level } from '../../packs/roadtrips/rules.ts';
import { boxOf, Person, Trip } from '../../packs/roadtrips/trip.ts';
import { BAD, GOOD, WARN, type Row } from '../../packs/roadtrips/ui.ts';
import { VEGA } from '../../packs/roadtrips/voices.ts';
import { tripCones, tripPerson } from '../../play-real/jobs/trips.ts';
import type { Cone, Grounds } from '../../play-world/parking/course.ts';
import { questWorld } from '../../play-world/index.ts';
import { kit } from '../../plan.ts';
import { COACH_GENDER, type Drill, type Guest, guestLook, marks, RIDES, spotPoints, tipLeft, worthOf } from './drills.ts';
import type { Layout, Spot } from './layout.ts';
import { CALMER, FUSS, GOAL, KNOCK, QUIRK, SAY, spotName } from './lines.ts';
import { alarmAt, blowOf, cost, MOST_LOST, Patience, severity, shuffle } from './temper.ts';
import { actorOf, castLook, keepLook } from '../persona.ts';
import { tripLook } from '../trip-cast.ts';

const COACH = 'Coach Vega', BLUE = '#6aa8ff', GOLD = '#ffb52e';

interface Block { at: XZ; yaw: number; box: Box; spot: Spot; hit: boolean; door?: { v: Vehicle; d: VehicleDoor } }
interface Waiting { g: Guest; v: Vehicle; round: number; done: boolean; tip: number; f?: Person | null }
export interface Result { drill: string; points: number[]; score: number; choices: string[]; seconds: number; hits: number }

const tint = (s: Spot) => (s.spec.tier === 'easy' ? BLUE : GOLD);

export class Drills extends Trip {
  readonly drill: Drill; readonly lot: Lot; readonly course: Layout & { bays: Spot[] };
  i = 0;
  points: number[] = [];
  now!: Fit;
  cars: Vehicle[] = [];
  cones: Cone[] = [];
  blocks: Block[] = [];
  dropped = 0;
  choices: string[] = [];
  phase: 'park' | 'choose' = 'park';
  offer: Spot[] = [];
  queue: Waiting[] = [];
  guest: Waiting | null = null;
  prefer: 'easy' | 'bold' = 'easy';
  result: Result | null = null;

  private focus!: Spot;
  private rng: Rng;
  private clock = 0; private settle = 0; private shifts = 0; private gear = 0; private hits = 0; private allHits = 0; private knock = 0;
  private stuck = 0; private touching = new Set<Vehicle>();
  private pause = 0; private inside = false; private sensor = 0; private watching = 0; private fadeIn = 0; private tickT = 0; private lined = false; private coached = false;
  private zoom = 8; private chain = 0; private bold = 0; private tips = 0; private waited = 0; private afoot = 0;
  private marks: Paint[]; private prep: Paint; private view: CanvasRenderingContext2D;
  private coach: Person | null = null;
  private odd = new Map<Vehicle, Spot>();
  private calmed = new Set<Spot>();
  private called: Spot | null = null;
  private rounds: number;

  readonly grounds: Grounds;

  constructor(s: Session, car: Vehicle, lot: Lot, grounds: Grounds, rng: Rng) {
    const drill = grounds.drill;
    super(s, car, drill.title, [drill.guests.length ? 'Tip' : 'Care'], COACH);
    this.lot = lot; this.drill = drill; this.rng = rng; this.grounds = grounds;
    grounds.set.clear({ parked: true, traffic: 'closed', people: 0, buses: false, stay: false });
    const lay = grounds.lay, asks = drill.rounds;
    this.rounds = asks.filter((_, k) => lay.spots.some((q) => q.round === k)).length;
    this.course = { ...lay, bays: Array.from({ length: this.rounds }, (_, k) => lay.spots.find((q) => q.round >= k) ?? lay.spots[0]) };
    this.marks = [this.decal(), this.decal()]; this.prep = this.decal();
    const view = this.ui.canvas();
    view.style.marginBottom = '2.6em';
    this.view = view.getContext('2d')!;
    this.cones = grounds.cones;
  }

  get valet() { return this.drill.guests.length > 0; }
  private get level(): Level { return this.drill.level; }
  get bay(): Spot { return this.focus; }
  get aim(): Spot { return (this.prefer === 'bold' ? this.offer[this.offer.length - 1] : this.offer[0]) ?? this.focus; }
  get setup(): Pose | null {
    const b = this.focus;
    if (!b || this.phase !== 'park') return null;
    if (b.move === 'back') return b.gate;
    return b.move === 'parallel' ? { at: local(b.at, b.yaw, b.cars.length ? dist(b.cars[0].at, b.at) - 1 : 6, -b.side * (this.box.w / 2 + 1.9)), yaw: b.yaw } : null;
  }

  private inZone(p: XZ, pad = 0) {
    const a = this.lot.aisle, [f, r] = relative(a.origin, a.yaw, p);
    return f > -8 - pad && f < a.length + 8 + pad && Math.abs(r) < a.half + 6.5 + pad;
  }

  start() {
    const s = this.s;
    if (!this.rounds) { s.fail('The lot is full today'); return; }
    this.guard(this.car);
    for (const { v, spot: b, n: c } of this.grounds.parked) {
      this.cars.push(v);
      if (c.odd) this.odd.set(v, b);
      if (c.odd && b.spec.quirk === 'door') this.ajar(b, v, c.faces ?? 1);
    }
    for (const { spot: b, at } of this.grounds.clutter) this.blocks.push({ at, yaw: b.inward, box: { w: 0.6, l: 0.6 }, spot: b, hit: false });
    tripCones(this, this.cones, (dt) => this.moveCones(dt), () => this.bump(null, true));
    this.action(() => 'Line up and try again', () => this.canReset, () => this.reset(), 4);
    s.on('vehicle:horn', (e) => { if (e.vehicle === this.car) this.honk(); });

    if (this.valet) this.lineUp();
    const first = this.course.spots[0];
    const at = this.stand(first, 4) ?? local(this.lot.aisle.origin, this.lot.aisle.yaw, 0, this.lot.aisle.half + 1.5);
    this.coach = this.person(tripLook(s.ctx, { seed: 4410, outfit: 'casual', shirt: '#2f7fe0', backpack: false }, { role: 'coach', name: COACH, gender: COACH_GENDER }, /jogger|athlete/), at, kit.yawTo(at, this.here), 'wave', COACH);
    for (const b of this.course.spots) if (b.watcher && !s.sites.blocked(b.watcher, 0.4) && this.open(b.watcher, 0, 0.8, 0.8)) {
      this.person(castLook(kit.student(this.rng, { outfit: 'casual', backpack: false }), { role: 'spectator' }), b.watcher, kit.yawTo(b.watcher, b.at), b.spec.quirk === 'classic' ? 'hands_on_hips' : 'cheer');
    }
    for (const w of this.queue) {
      const by = local(xz(w.v), w.v.yaw, -0.8, w.v.size.x / 2 + 0.9);
      if (!s.sites.blocked(by, 0.3)) w.f = this.person(guestLook(w.g, kit.student(this.rng, { outfit: 'casual', backpack: false }), this.S.characters), by, w.v.yaw, w.g.patience < 80 ? 'hands_on_hips' : 'idle', w.g.name);
    }
    this.talk.must(s.retried ? VEGA.again : this.drill.brief);
    if (this.valet) { this.focus = first; this.now = this.fitOf(first); this.toChoose(); }
    else {
      if (this.drill.ride !== 'hatch' && !s.retried) this.talk.must(RIDES[this.drill.ride].quip);
      this.offerRound(0);
    }
  }

  override person(plain: Appearance, p: XZ, yaw: number, anim: Anim = 'idle', name?: string): Person | null {
    const look = keepLook(plain, { role: 'spectator', name }, this.S.characters);
    try {
      const a = this.S.pedestrians?.spawnActor?.(p, yaw, { ...actorOf(look), gender: look.gender, role: look.role, ...(name ? { name } : {}), anim, indoor: false, greet: false, invulnerable: true, crime: false, unseen: true });
      if (!a) return null;
      const f = new Person(a); this.people.push(f); tripPerson(this, f, look); return f;
    } catch (e) { console.warn('[roadtrips] person', e); return null; }
  }

  private guard(v: Vehicle) {
    const vs = this.S.vehicles;
    vs.setDamageRules?.(v, { scale: 0 });
    this.s.cleanup(() => { if (vs.all.includes(v)) { vs.setDamageRules?.(v, null); vs.setLocked?.(v, false); vs.holdDriver?.(v, null); } });
  }

  private ajar(b: Spot, v: Vehicle, faces: number) {
    const d = v.doors?.near(faces * 2, -0.3);
    const reach = 0.85, at = local(xz(v), v.yaw, d ? -d.center.z : 0.3, faces * (v.size.x / 2 + reach / 2 - 0.1));
    this.blocks.push({ at, yaw: v.yaw, box: { w: reach, l: 0.9 }, spot: b, hit: false, ...(d ? { door: { v, d } } : {}) });
    if (d) { v.doors!.set({ x: d.seat.x, z: d.seat.z }, 1); this.s.cleanup(() => v.doors?.close()); }
    else this.blocks.pop();
  }
  private lineUp() {
    const vs = this.S.vehicles, first = this.car;
    for (const { v, round } of this.grounds.guests) {
      const g = this.drill.guests[round];
      this.guard(v);
      v.indicator = 'hazard';
      this.queue.push({ g, v, round, done: false, tip: g.tip });
    }
    if (!this.queue.length) { this.s.fail('No guests turned up'); return; }
    this.rounds = this.queue.length; this.course.bays.length = this.rounds;
    if (this.s.car === first) vs.exit();
    this.car = this.queue[0].v; this.size(this.car);
    const mid = this.course.stand[Math.floor(this.course.stand.length / 2)];
    this.S.player.focusCamera?.({ x: mid.at[0], y: this.ground(mid.at[0], mid.at[1]), z: mid.at[1] }, { seconds: 1.5 });
  }
  private size(v: Vehicle) { this.box.w = v.size.x; this.box.l = v.size.z; }
  private toChoose() {
    this.phase = 'choose'; this.afoot = 0; this.guest = null; this.offer = [];
    for (const w of this.queue) if (!w.done) this.S.vehicles.setLocked?.(w.v, false);
    const left = this.waiting;
    this.s.step.text = left.length > 1 ? 'Choose the next car to park' : `Take ${left[0].g.name}’s ${RIDES[left[0].g.ride].name}`;
  }
  get waiting() { return this.queue.filter((w) => !w.done); }
  get nextGuest(): Waiting | undefined {
    const l = [...this.waiting].sort((a, b) => a.g.patience - b.g.patience);
    return this.prefer === 'bold' ? l[0] : l[l.length - 1];
  }
  private take(w: Waiting) {
    const left = this.waiting, hasty = [...left].sort((a, b) => a.g.patience - b.g.patience)[0];
    w.tip = tipLeft(w.g, this.waited);
    if (left.length > 1) { this.choices.push(`guest:${w.g.name}`); this.talk.cut(w === hasty ? SAY.hasty : SAY.calm); }
    else this.talk.cut(SAY.last);
    this.guest = w; this.car = w.v; this.size(w.v); this.phase = 'park';
    w.v.indicator = null;
    for (const o of left) if (o !== w) this.S.vehicles.setLocked?.(o.v, true, { reason: 'Park this one first' });
    this.s.say(w.g.name, w.g.hello);
    if (w.f) { const f = w.f; questWorld(this.s.ctx).letGo(f.a); f.gone = true; this.people = this.people.filter((q) => q !== f); }
    this.offerRound(w.round);
  }

  override frame(dt: number) {
    if (this.valet && this.phase === 'choose') {
      this.ui.tick(dt);
      this.waited += dt; this.afoot += dt; this.patience.tick(dt);
      this.talk.tick(dt);
      this.doors(dt);
      const w = this.waiting.find((q) => q.v === this.s.car);
      if (w) { this.take(w); this.refresh(); return; }
      const near = this.nextGuest;
      if (near) { this.target = xz(near.v); this.s.step.at = this.target; }
      if (dist(this.s.here, this.lot.center) > this.lot.aisle.length / 2 + 70) { this.s.fail('You wandered off the course'); return; }
      if (this.afoot > 120) { this.s.fail('The guests gave up waiting'); return; }
      if ((this.hud -= dt) <= 0) { this.hud = 0.2; this.show(); }
      return;
    }
    super.frame(dt);
  }
  private hud = 0; private wardT = 0;
  override get hidden() { return this.phase === 'choose' || super.hidden; }

  private offerRound(round: number) {
    this.offer = this.course.spots.filter((q) => q.round === round);
    this.focus = this.aim; this.target = null; this.called = null;
    this.clock = this.settle = this.shifts = this.gear = this.hits = this.stuck = 0;
    this.coached = this.lined = this.inside = false; this.fadeIn = 0; this.touching.clear();
    this.now = this.fitOf(this.focus);
    this.s.step.text = this.offer.length > 1 ? 'Pick a spot: safe blue or bold gold' : GOAL[this.focus.move];
    const odd = this.offer.find((q) => q.spec.quirk !== 'plain');
    if (odd && odd.spec.quirk !== 'plain') this.talk.must(QUIRK[odd.spec.quirk].say);
    else if (this.i > 0 && !this.valet) this.talk.must(SAY.offer);
    const f = this.coach, at = this.i && f ? this.stand(this.offer[this.offer.length - 1]) : undefined;
    if (f && at) { this.watching = 1e9; f.play('idle'); f.walk(at, () => { this.watching = 0; f.face(this.here); }, 3.5); }
  }
  private stand(b: Spot, more = 0): XZ | undefined {
    const z = this.lot.aisle, [u, r] = relative(z.origin, z.yaw, b.at), k = Math.sign(r) || 1;
    return [[u + 9 + more, k * (z.half + 4)], [u - 9 - more, k * (z.half + 4)], [u + 9, -k * (z.half + 4)], [u - 9, -k * (z.half + 4)], [u + 6, k * (z.half + 6.5)]]
      .map(([f, q]) => local(z.origin, z.yaw, f, q)).find((p) => !this.s.sites.blocked(p, 0.5) && this.cars.every((o) => dist(xz(o), p) > 3.5) && this.course.spots.every((q) => dist(q.at, p) > 5) && this.course.stand.every((q) => dist(q.at, p) > 5));
  }
  private get ease(): Level { return this.clock > 70 ? 0 : this.level; }
  private fitOf(b: Spot) { return fit(b.at, b.yaw, b.move, this.ease, this.here, this.car.yaw, this.box); }
  private worth(b: Spot) { return this.calmed.has(b) ? 1 : worthOf(b.spec, this.chain, this.drill.id === 'showdown'); }

  override idlePress() {
    if (this.pause > 0 || this.advance) return;
    this.refuse(this.now.inside ? 'Just hold still in the box' : 'Give it a shot first');
  }
  get canReset() { return this.phase === 'park' && !!this.now && !this.now.inside && this.pause <= 0 && (this.clock > 15 || (this.clock > 6 && this.hits > 0) || this.stuck > 2); }
  private reset() {
    const g = this.focus.gate;
    this.relocate(g.at, g.yaw, () => { this.shifts += 2; this.gear = 0; this.stuck = 0; this.touching.clear(); this.sound('car_lock', 0.6); });
  }
  private honk() {
    const k = this.blocks.find((q) => q.door && this.offer.includes(q.spot) && dist(q.at, this.here) < 25);
    if (!k || this.pause > 0) return;
    k.door!.v.doors?.set({ x: k.door!.d.seat.x, z: k.door!.d.seat.z }, 0);
    this.blocks = this.blocks.filter((q) => q !== k);
    this.calmed.add(k.spot); this.choices.push('honk');
    this.ui.shout('Door shut', 'Bonus gone · ×1.0', WARN, 1.6);
    this.talk.cut(SAY.honk);
  }
  private doorT = 0;
  private doors(dt: number) {
    if ((this.doorT -= dt) > 0) return;
    this.doorT = 3;
    for (const k of this.blocks) if (k.door) k.door.v.doors?.set({ x: k.door.d.seat.x, z: k.door.d.seat.z }, 1);
  }

  tick(dt: number) {
    const v = this.car, p = this.here, sp = v.speed;
    if (!this.inZone(p, 60)) { this.s.fail('You drove off the course'); return; }
    this.doors(dt);
    if ((this.wardT -= dt) <= 0) { this.wardT = 0.25; this.grounds.ward(); }
    if (this.valet) this.waited += dt;
    this.patience.tick(dt);
    if (this.pause > 0) { this.pause -= dt; this.s.hold(v); this.moveCones(dt); if (this.pause <= 0) this.onward(); return; }
    if (this.advance) return;
    this.fadeIn = Math.min(1, this.fadeIn + dt * 2.5);

    let b = this.focus, best = Infinity;
    for (const q of this.offer) {
      const g = q.move === 'back' ? Math.min(dist(p, q.at), dist(p, q.gate.at) + 3) : dist(p, q.at), c = g - (q === this.focus ? 2.5 : 0);
      if (c < best) { best = c; b = q; }
    }
    if (b !== this.focus) { this.focus = b; this.lined = false; this.inside = false; this.coached = false; this.settle = 0; this.refresh(); }
    const d = dist(p, b.at);
    if (d < 22 || this.clock > 0) this.clock += dt;
    if (d < 7 && this.called !== b && this.offer.length > 1) { this.called = b; this.talk.react('pick', b.spec.tier === 'easy' ? SAY.safe : SAY.bold, 8, 3); }
    const tol = tolerance(this.level, b.move, this.box);
    this.creep(3.8 + clamp((d - 8) / 14) * 7, dt, d < 14 ? 2.6 : 4.5);
    if (this.coach && (this.watching -= dt) <= 0) { this.watching = 1; this.coach.face(p); }
    const f = (this.now = this.fitOf(b));
    const g0 = this.setup;
    if (g0 && !this.lined && (dist(p, g0.at) < 3 || d < 4)) { this.lined = true; this.sound('select', 0.6); this.refresh(); }
    if (this.clock > 0) {
      const g = sp > 0.4 ? 1 : sp < -0.4 ? -1 : this.gear;
      if (this.gear && g !== this.gear) {
        const fuss = shuffle(++this.shifts, b.move === 'nose' || b.move === 'either' ? 3 : 5);
        if (fuss > 1) { this.patience.wear(Math.min(0.3, fuss / 40)); this.soothed = false; if (fuss > 3) this.talk.react('shifts', FUSS[this.patience.mood], 20, 99); }
      }
      this.gear = g;
    }
    this.knock -= dt;
    this.pace = Math.max(Math.abs(sp), this.pace - dt * 4);
    if (!this.soothed && this.patience.left > 0.9 && this.wear > 0.6) this.soothed = this.talk.react('calm', CALMER, 40, 99);
    const box = { w: this.box.w - 0.15, l: this.box.l - 0.1 };
    for (const o of this.obstacles()) {
      const hit = overlap(p, v.yaw, box, xz(o), o.yaw, boxOf(o), 0.03);
      if (hit && !this.touching.has(o)) { this.touching.add(o); this.bump(o, false); } else if (!hit && this.touching.has(o) && !overlap(p, v.yaw, box, xz(o), o.yaw, boxOf(o), 0.3)) this.touching.delete(o);
      const q = this.odd.get(o);
      if (q?.spec.quirk === 'alarm' && this.offer.includes(q) && this.s.elapsed > (this.alarmed.get(q) ?? 0)) {
        const k = alarmAt(sp, dist(p, xz(o)));
        if (k > 0.1) { this.alarmed.set(q, this.s.elapsed + 10); if (k > 0.3) o.honk?.(); else this.sound('car_lock', 0.8, o.position); this.bump(o, false, 1, q, k); }
      }
    }
    for (const k of this.blocks) {
      const hit = overlap(p, v.yaw, box, k.at, k.yaw, k.box);
      if (hit && !k.hit) { k.hit = true; this.sound(k.door ? 'impact_metal' : 'impact_plastic', 0.7); this.bump(k.door?.v ?? null, !k.door, 0, k.spot); }
      else if (!hit && k.hit && !overlap(p, v.yaw, box, k.at, k.yaw, k.box, 0.4)) k.hit = false;
    }
    for (const c of this.cones) if (!c.down && touches(p, v.yaw, box, c.p, 0.15)) {
      c.down = true; this.dropped++; this.fx('dust', c.p, 0.2, 6, 0.4);
      const l = dist(p, c.p) || 1, push = 1.5 + Math.abs(sp) * 0.8;
      c.v = [((c.p[0] - p[0]) / l) * push, ((c.p[1] - p[1]) / l) * push]; c.yaw = Math.atan2(-c.v[0], -c.v[1]);
      this.bump(null, true);
    }
    this.moveCones(dt);
    const inp = this.s.ctx.input;
    this.stuck = Math.abs(sp) < 0.3 && (inp.held('forward') || inp.held('back')) ? this.stuck + dt : 0;
    if (!this.coached && f.reversed && b.move !== 'either' && Math.abs(f.across) < 1.2 && Math.abs(f.along) < 1.8 && Math.abs(f.angle) > Math.PI - tol.angle * 1.5) {
      this.coached = true; this.talk.cut(b.move === 'back' ? VEGA.wrongBack : VEGA.wrongIn);
    }
    if (f.inside !== this.inside) {
      if (f.inside && this.tickT <= 0) { this.tickT = 1; this.sound('toggle', 0.7, undefined, 1.2); this.refresh(); }
      this.inside = f.inside;
    }
    this.tickT -= dt;
    this.sense(dt, sp);
    this.settle = f.inside && Math.abs(sp) < 0.7 ? this.settle + dt : 0;
    if (this.settle > 0.8) this.score();
    else if (this.clock > PAR[b.move] * 2 && this.clock < PAR[b.move] * 2 + 5) this.talk.react('slow', VEGA.slow, 90, 1);
  }
  private alarmed = new Map<Spot, number>();
  obstacles(): Vehicle[] {
    if (!this.valet) return this.cars;
    const l = this.mixed; l.length = 0;
    for (const o of this.cars) l.push(o);
    for (const w of this.queue) if (w.v !== this.car) l.push(w.v);
    return l;
  }
  private mixed: Vehicle[] = [];

  private sense(dt: number, sp: number) {
    if (Math.abs(sp) < 0.4 || (this.sensor -= dt) > 0) return;
    this.sensor = 0.15;
    const nose = local(this.here, this.car.yaw, Math.sign(sp) * this.box.l * 0.5), reach = [1.4, 0.8, 0.4].findIndex((r) => {
      const q = local(this.here, this.car.yaw, Math.sign(sp) * (this.box.l / 2 + r * 0.7));
      return this.obstacles().some((o) => dist(xz(o), nose) < 5 && overlap(q, this.car.yaw, { w: this.box.w * 0.9, l: r * 1.2 }, xz(o), o.yaw, boxOf(o))) || this.cones.some((c) => !c.down && dist(c.p, q) < r * 0.8 + 0.2);
    });
    if (reach < 0) return;
    this.sensor = [0.55, 0.32, 0.16][reach];
    this.sound('timer_tick', 0.35, undefined, 1.5);
  }

  override crashed(force: number, other?: Vehicle) { if (force > 1.5 && this.pause <= 0 && this.phase === 'park') { if (other) this.touching.add(other); this.bump(other ?? null, false, force); } }
  private bump(o: Vehicle | null, cone: boolean, force = 0, at?: Spot, given?: number) {
    const k = given ?? severity(Math.max(force, this.pace)), blow = blowOf(k), rank = blow === 'graze' ? 0 : blow === 'bump' ? 1 : 2;
    if (cone && !at) this.sound('impact_plastic', 0.4 + k * 0.6);
    this.s.ctx.input.rumble?.((cone ? 0.15 : 0.3) + k * 0.5, 60 + k * 160);
    const again = this.knock > 0 ? this.felt : 0;
    if (k <= again) return;
    this.knock = 1.2; this.felt = k;
    if (!again) this.allHits++;
    const q = at ?? (o && this.odd.get(o)), quirk = q && this.offer.includes(q) && q.spec.quirk !== 'plain' ? QUIRK[q.spec.quirk] : null;
    const sting = Math.max(q?.spec.sting ?? 0, this.focus.spec.sting), lost = Math.max(0, Math.min(MOST_LOST - this.hits, cost(sting, k) - (again ? cost(sting, again) : 0)));
    this.hits += lost; this.wear += k - again; this.refresh();
    const mood = this.patience.mood;
    this.patience.wear(k - again); this.soothed = false;
    if (this.guest) this.guest.tip = Math.max(0, Math.round(this.guest.tip - this.guest.g.tip * 0.3 * (k - again)));
    if (!cone) { if (!force) this.sound('crash_light', 0.2 + k * 0.6); this.S.player.shake(0.04 + k * 0.2); if (o && rank) o.indicator = 'hazard'; }
    this.coach?.gesture(rank === 2 ? 'gasp' : rank ? (cone ? 'shrug' : 'flinch') : 'shake_head');
    const word = q?.spec.quirk === 'alarm' && given !== undefined ? ['Chirp', 'Alarm!', 'Full alarm!'] : cone ? (at ? ['Nudge', 'Clutter!', 'Wrecked tailgate!'] : ['Nudge', 'Cone down', 'Cone launched!']) : ['Graze', 'Bump!', 'Crunch!'];
    this.ui.shout(word[rank], lost ? `−${lost} points` : '', rank ? BAD : WARN, 0.9 + k);
    if (again && !rank) return;
    const line = quirk ? quirk.hit[rank] : KNOCK[cone ? 'cone' : 'car'][rank][mood];
    if (rank === 2) this.talk.cut(line); else this.talk.react('knock', typeof line === 'string' ? [line] : line, 6 - rank * 3, 99);
  }
  private felt = 0; private pace = 0; private wear = 0; private soothed = true;
  private patience = new Patience();

  private base(b: Spot, neat: number) { return parkPoints(b.move, neat, this.clock, 0, 0) - shuffle(this.shifts, b.move === 'nose' || b.move === 'either' ? 3 : 5); }

  private score() {
    const b = this.focus, base = this.base(b, this.now.neat), worth = this.worth(b), tip = this.guest?.tip ?? 0;
    const pts = spotPoints(base, this.hits, worth, tip), clean = base - this.hits;
    this.patience.cheer(clamp((clean - 60) / 100, 0, 0.3));
    this.points.push(pts); this.tips += tip;
    this.choices.push(`${b.spec.tier}:${b.spec.quirk === 'plain' ? b.move : b.spec.quirk}`);
    const bold = worth > 1;
    if (bold) { this.bold++; this.chain++; } else this.chain = 0;
    for (const o of this.cars) o.indicator = null;
    this.sound('handbrake', 0.8);
    this.pop(this.here, clean >= 65 ? GOOD : WARN);
    this.feelGood(parkWord(clean), `${pts} points${worth > 1 ? ` · ×${worth.toFixed(1)}` : ''}${tip ? ` · ${tip} tip` : ''}`, clean >= 65 ? GOOD : WARN, clean >= 80 ? 'unlock_reward' : 'checkpoint', 0.6 + clean / 100);
    if (clean >= 92 || (bold && clean >= 80)) this.fx('confetti', this.here, 2.2, 30, 0.8);
    this.coach?.gesture(clean >= 80 ? 'cheer_pump' : 'nod');
    if (this.guest) { this.guest.done = true; this.S.vehicles.setLocked?.(this.guest.v, true, { hidden: true }); }
    this.pause = 1.1; this.settle = 0; this.refresh();
    if (this.points.length >= this.rounds) { this.end(); return; }
    if (this.guest) { this.s.hush(); this.s.say(this.guest.g.name, tip > this.guest.g.tip * 0.3 ? this.guest.g.thanks : this.guest.g.grumble); }
    else this.talk.cut(this.drill.id === 'showdown' && this.chain >= 2 ? SAY.chain : clean >= 85 ? VEGA.praise : clean >= 65 ? VEGA.okay : VEGA.meh);
  }

  private onward() {
    if (this.points.length >= this.rounds) { this.advance = true; return; }
    this.i++;
    if (!this.valet) { let r = this.focus.round + 1; while (!this.course.spots.some((q) => q.round === r)) r++; this.offerRound(r); return; }
    const P = this.S.player, out = () => this.S.vehicles.exit();
    if (P.asKeyed) P.asKeyed(out); else out();
    this.toChoose();
    if (this.waiting.length > 1) this.talk.must(SAY.next);
  }

  private end() {
    const total = this.points.reduce((t, x) => t + x, 0), avg = total / this.points.length, [silver, gold] = marks(this.drill.id);
    const key = `roadtrips.drill.${this.drill.id}`, best = this.s.eco.num(key);
    if (total > best) this.s.eco.set(key, total);
    const score = grade(avg, silver, gold);
    const finale = this.wear > 3 && avg < gold ? this.talk.pick(VEGA.messy) : avg >= gold ? this.talk.pick(VEGA.top) : !this.bold ? 'Safe and sound! Next time, dare a gold spot for me.' : this.talk.pick(VEGA.okayEnd);
    this.finish(score, `${total} points${best && total > best ? ', a new best' : ''}`, [COACH, finale], 0.45);
    const row = (label: string, t: string) => ({ label, v: 1, best: 1, step: 1, show: () => t });
    judged(this.s, [row('Points', `${total} (gold ${gold * this.points.length})`), row('Gold spots', `${this.bold}/${this.points.length}`), ...(this.valet ? [row('Tips', String(this.tips))] : []), row('Coach’s mood', this.wear < 0.5 ? 'Delighted' : this.wear < 2 ? 'Pleased' : this.wear < 4 ? 'Frazzled' : 'Hoarse')], () => score);
    this.result = { drill: this.drill.id, points: [...this.points], score, choices: [...this.choices], seconds: this.s.elapsed, hits: this.allHits };
  }

  private moveCones(dt: number) { this.grounds.move(dt); }

  show() {
    if (!this.now || !this.focus) return;
    const sum = this.points.reduce((t, x) => t + x, 0), gold = marks(this.drill.id)[1] * this.rounds;
    this.ui.title(this.drill.title, `${sum} / ${gold} pts`);
    this.s.step.progress = `${this.points.length}/${this.rounds}`;
    if (this.phase === 'choose') {
      const l = this.waiting;
      this.ui.bar(0, Math.max(0, ...l.map((w) => tipLeft(w.g, this.waited) / w.g.tip)));
      this.ui.rows(l.map((w) => { const t = tipLeft(w.g, this.waited); return { text: `${w.g.name} · ${RIDES[w.g.ride].name}`, right: `+${t}${w.g.patience < 80 ? ' hasty' : w.g.patience >= 120 ? ' calm' : ''}`, state: (t < w.g.tip * 0.4 ? 'bad' : '') as Row['state'] }; }));
      this.ui.say('Walk up to a car and press {F}', l.length > 1 ? 'Red rings mark hasty guests, whose tips shrink fastest' : '');
      this.view.canvas.style.display = 'none';
      return;
    }
    const b = this.focus, f = this.now, tol = tolerance(this.level, b.move, this.box);
    this.ui.bar(0, this.guest ? this.guest.tip / this.guest.g.tip : (this.base(b, f.inside ? f.neat : 0.9) - this.hits - 30) / 70);
    this.ui.rows(this.offer.map((q) => ({ text: `${q.spec.tier === 'easy' ? 'Blue' : 'Gold'}: ${spotName(q.spec)}`, right: `×${this.worth(q).toFixed(1)}`, state: q === b ? 'on' : '' })));
    let note = '';
    const near = Math.abs(f.along) < 4 && Math.abs(f.across) < 2.5, live = this.pause <= 0 && !this.advance;
    if (live) {
      if (f.inside) note = Math.abs(this.car.speed) < 0.7 ? 'Hold it there…' : 'Stop here';
      else if (near) {
        const [fw] = relative(this.here, this.car.yaw, b.at);
        if (Math.abs(f.angle) > Math.PI / 2) note = 'Facing the wrong way';
        else if (Math.abs(f.angle) > tol.angle) note = 'Straighten up';
        else if (Math.abs(f.across) > tol.across) note = 'Off center. Back out and straighten';
        else note = fw > 0 ? 'A bit forward' : 'A bit back';
      } else if (this.clock > PAR[b.move] * 2) note = 'Stuck? {E} starts this spot over';
    }
    const g = this.setup, way = (b.side > 0) === (Math.cos(this.car.yaw - b.gate.yaw) > 0) ? 'right' : 'left';
    if (g && this.lined && !note && live && !this.inside) note = b.move === 'back' ? `Reverse ({S}) and steer ${way}` : `Reverse ({S}), steer ${way}, then straighten`;
    const odd = this.offer.find((q) => q.spec.quirk !== 'plain' && !this.calmed.has(q));
    if (!note && live && odd && odd.spec.quirk !== 'plain') note = QUIRK[odd.spec.quirk].hint;
    this.ui.say(g && !this.lined ? 'Head for the pale outline' : dist(this.here, b.at) > 10 && this.offer.length > 1 ? 'Drive into either spot' : b.move === 'nose' ? 'Swing wide, then turn in' : 'Stop when the box turns green', note);
    this.drawView();
  }

  private drawView() {
    const g = this.view, W = 260, H = 300, p = this.here;
    if (g.canvas.style.display) g.canvas.style.display = '';
    const d = this.offer.length ? Math.min(...this.offer.map((q) => dist(p, q.at))) : 10, far = this.offer.length ? Math.max(...this.offer.map((q) => dist(p, q.at))) : 10;
    this.zoom += (clamp(125 / Math.max(8, (d < 9 ? d : Math.min(far, 30)) + 5), 4, 15) - this.zoom) * 0.25;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
    g.translate(W / 2, H / 2); g.scale(this.zoom, this.zoom); g.rotate(this.car.yaw); g.translate(-p[0], -p[1]);
    const at = (q: XZ, yaw: number, fn: () => void) => { g.save(); g.translate(q[0], q[1]); g.rotate(-yaw); fn(); g.restore(); };
    const round = (w: number, l: number, r: number) => { g.beginPath(); g.roundRect(-w / 2, -l / 2, w, l, r); };
    for (const o of this.obstacles()) at(xz(o), o.yaw, () => {
      round(o.size.x, o.size.z, 0.4);
      const q = this.odd.get(o), w = this.queue.find((x) => x.v === o && !x.done);
      g.fillStyle = this.touching.has(o) ? BAD : w ? GOOD : q && this.offer.includes(q) ? (q.spec.quirk === 'classic' ? '#d9b44a' : '#b0705a') : '#69737f'; g.fill();
    });
    g.fillStyle = '#e0875a';
    for (const k of this.blocks) at(k.at, k.yaw, () => g.fillRect(-k.box.w / 2, -k.box.l / 2, k.box.w, k.box.l));
    const pre = this.setup;
    if (pre && !this.lined) at(pre.at, pre.yaw, () => { g.strokeStyle = '#dfe8f5'; g.lineWidth = 0.15; g.strokeRect(-this.box.w / 2 - 0.2, -this.box.l / 2 - 0.2, this.box.w + 0.4, this.box.l + 0.4); });
    for (const b of this.offer) at(b.at, b.yaw, () => {
      const c = b === this.focus && this.now.inside ? GOOD : tint(b);
      g.fillStyle = c; g.globalAlpha = 0.25; g.fillRect(-b.w / 2, -b.l / 2, b.w, b.l); g.globalAlpha = 1;
      g.strokeStyle = c; g.lineWidth = 0.22; g.strokeRect(-b.w / 2, -b.l / 2, b.w, b.l);
      if (b.move !== 'either') { g.beginPath(); g.moveTo(-0.6, -0.6); g.lineTo(0, -1.3); g.lineTo(0.6, -0.6); g.stroke(); }
    });
    g.fillStyle = '#f2641a';
    for (const c of this.cones) if (!c.down) { g.beginPath(); g.arc(c.p[0], c.p[1], 0.25, 0, 7); g.fill(); }
    const c = this.car;
    at(p, c.yaw, () => {
      round(c.size.x, c.size.z, 0.4); g.fillStyle = '#f2f5f9'; g.fill();
      g.fillStyle = '#5b6b80'; g.fillRect(-c.size.x * 0.36, -c.size.z * 0.22, c.size.x * 0.72, 0.5);
    });
  }

  override paint(fx: Markers) {
    if (!this.now || !this.focus) return;
    const t = this.s.ctx.time;
    if (this.phase === 'choose') {
      for (const m of this.marks) m.hide();
      this.prep.hide();
      for (const w of this.waiting) fx.beacon(w.v.position.x, w.v.position.z, 3.2, w.g.patience < 80 ? BAD : w.g.patience < 120 ? WARN : GOOD, this.s.icon, false);
      return;
    }
    this.marks.forEach((m, k) => {
      const b = this.offer[k];
      if (!b || (this.pause > 0 && b !== this.focus)) { m.hide(); return; }
      const good = b === this.focus && (this.now.inside || this.pause > 0), c = good ? GOOD : tint(b);
      m.draw(`${b.id}${c}`, b.at, (q) => {
        q.box(b.at, b.yaw, b.w, b.l, c, 0.2, 0.3);
        q.halo(b.at, b.yaw, b.w, b.l, good ? 0.7 : 1.4, c, 0.55);
        if (b.move === 'either') { q.chevron(b.at, b.yaw, 0.9, 0.6, c, 0.7); q.chevron(b.at, wrapAngle(b.yaw + Math.PI), 0.9, 0.6, c, 0.7); }
        else for (const f of [-1, 0.1, 1.2]) q.chevron(b.at, b.yaw, f, 0.6, c, 0.75);
      });
      m.gain = this.fadeIn * (good ? 1 : 0.85 + Math.sin(t * 4) * 0.12);
      const d = dist(this.here, b.at);
      if (d > 7) fx.icon(this.s.icon, b.at[0], this.ground(b.at[0], b.at[1]) + 3 + Math.sin(t * 2) * 0.12, b.at[1], 0.5 * clamp((d - 7) / 5));
    });
    const g = this.setup;
    if (g && !this.lined && this.pause <= 0) {
      this.prep.draw(`${this.focus.id}`, g.at, (m) => { m.box(g.at, g.yaw, this.box.w + 0.4, this.box.l + 0.4, '#dfe8f5', 0.12, 0.12); m.chevron(g.at, g.yaw, 0, 0.6, '#dfe8f5', 0.7); });
      this.prep.gain = this.fadeIn;
    } else this.prep.hide();
    const z = this.course.aisle, [me] = relative(z.a.at, z.a.yaw, this.here), [to] = relative(z.a.at, z.a.yaw, this.focus.gate.at);
    if (Math.abs(to - me) > 14 && !this.lined && this.pause <= 0) { const dir = Math.sign(to - me), pts: XZ[] = []; for (let u = Math.floor(me / 3) * 3 + dir * 5; (to - u) * dir > 0; u += dir * 1.5) pts.push(local(z.a.at, z.a.yaw, u)); fx.guide(pts, this.s.color, 1.2, Math.floor(me / 3) * 3 * dir); }
  }
  override close(won: boolean) {
    if (this.result) done(this.result);
    void won;
    const W = questWorld(this.s.ctx);
    for (const f of this.people) if (!f.gone) { f.gone = true; W.letGo(f.a); }
    this.people = [];
  }
}

let done: (r: Result) => void = () => {};
export const onDone = (f: (r: Result) => void) => { done = f; };
