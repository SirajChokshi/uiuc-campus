import { variantAllowed } from '../../peaceful-friendly/variants.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { grade } from '../../missions/career.ts';
import type { Session } from '../../packs.ts';
import type { Paint } from '../../packs/roadtrips/props.ts';
import { clamp, relative, short, type Control, type Rng, type Route, type Turn } from '../../packs/roadtrips/routes.ts';
import { Approach, FAULTS, grace, MPH, Linger, PASS, turnSignal, type Fault, type Light } from '../../packs/roadtrips/rules.ts';
import { Trip, type Person } from '../../packs/roadtrips/trip.ts';
import { BAD, GOOD, posted, WARN, type Row } from '../../packs/roadtrips/ui.ts';
import { OAK, QUIPS } from '../../packs/roadtrips/voices.ts';
import { prop } from '../../packs/roadtrips/props.ts';
import { attach, fitting, makeRoom, worldOf, type TripWorld } from '../../play-world/trips/cast.ts';
import { examiner, examWorld, laidOut, nameOf } from '../../play-world/trips/exam.ts';
import { DILEMMAS, EXAMINER, fill, ofExaminer, type DilemmaId } from './cast.ts';
import { Choice, type Side } from './choice.ts';
import { GOLD, sceneFor, type Advice, type Scene } from './dilemmas.ts';
import type { Spot } from './layout.ts';
import { Ears, EDGE, HONKS, STRAYED, UNTESTED } from './temper.ts';
import { sentence } from '../../play-fix/roadtrips/lines.ts';
import { Doze, MEDALS, parFor, parFrom, punctuality, timeWorth, settle, Sheet, stakes, Stomach, WAKES, type Day } from './rules.ts';
import { keepLook, spawning } from '../persona.ts';
import { tripLook, tripPerson } from '../trip-cast.ts';
import { examWorldOf } from './people.ts';

const WHO = EXAMINER;
const clock = (t: number) => { const n = Math.ceil(Math.abs(t)); return `${t < 0 ? '+' : ''}${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`; };
export interface Setup { day: Day; place: string; spots: Spot[]; rng: Rng }

interface Watch { c: Control; a: Approach }

export class Exam extends Trip {
  readonly route: Route;
  readonly card: Sheet;
  readonly day: Day; readonly dest: string; readonly rng: Rng;
  scenes: Scene[] = [];
  cars: Vehicle[] = [];
  left: number; readonly allowed: number;
  stomach: Stomach | null = null; doze: Doze | null = null;
  private choice: Choice;
  readonly world: TripWorld;
  private gone = new Set<Vehicle>(); private warned = false; private lateTold = false; private dawdle = 0;
  along = 0;
  watches: Watch[];
  turn = 0;
  signal: { side: 'left' | 'right'; from: number; turn: Turn } | null = null;
  cruise = false;
  limit = 11;
  private good = 0;
  private speeding = new Linger(2.5); private wrong = new Linger(2.5); private curb = new Linger(1.5); private wild = new Linger(0.7);
  private lost = 0; private click = 0; private settle = 2; private lower = 0; private called = false; private beep = 0;
  private line: Paint;
  private examiner: Person | null;
  private finished = false;

  constructor(s: Session, car: Vehicle, route: Route, o: Setup) {
    super(s, car, 'Score sheet', o.day.mood.id === 'queasy' ? ['Score', ofExaminer('{His} stomach')] : ['Score'], WHO, [8, 13]);
    this.choice = new Choice(this.ui);
    this.day = o.day; this.dest = o.place; this.rng = o.rng;
    const m = o.day.mood;
    this.card = new Sheet(m); this.ears = new Ears(m);
    if (m.id === 'queasy') this.stomach = new Stomach();
    if (m.id === 'dozy') this.doze = new Doze();
    const waits = o.spots.reduce((t, q) => t + (q.id === 'jam' ? DILEMMAS.jam.time / 2 : 0), 0);
    this.left = this.allowed = Math.ceil(parFor(route) + m.slack + waits + (this.stomach ? 4 : 0));
    this.route = route; this.limit = route.at(0).limit;
    this.watches = route.controls.map((c) => ({ c, a: new Approach(c.kind) }));
    this.line = this.decal();
    this.world = worldOf(s) ?? attach(s, examWorldOf(() => examWorld(s.ctx, s, route, o.spots), route, o.spots, o.day.order));
    const ask = { role: 'examiner', name: WHO }, w = examiner(s.ctx, this.door(), car.yaw);
    const ex = tripPerson(this.world, 'examiner', 'examiner', { ...w, look: tripLook(s.ctx, { seed: 8123, outfit: 'casual', shirt: '#5a6b7d', backpack: false }, ask, /professor/) }, ask);
    ex?.join(this);
    this.examiner = ex?.f ?? null;
    this.examiner?.sit(car);
    for (const spot of laidOut(this.world, o.spots)) {
      if (!variantAllowed('roadtrips-exam', spot.id)) continue;
      const tale = o.day.order.find((q) => q.id === spot.id)!.tale, sc = sceneFor(this, spot, tale, stakes(spot.id, m));
      if (sc.stage()) this.scenes.push(sc);
    }
    this.world.settled();
  }
  override person(...a: Parameters<Trip['person']>) { return spawning(this.S.pedestrians, () => super.person(keepLook(a[0], { role: 'bystander', name: a[4] }, this.S.characters), a[1], a[2], a[3], a[4])); }
  get scene() { return this.scenes.find((q) => q.state === 'open'); }
  private get distracted() { return !!this.doze?.asleep || this.scenes.some((q) => q.blind); }
  get nextTurn(): Turn | undefined { return this.route.turns[this.turn]; }
  get next(): Watch | undefined { return this.watches.find((w) => !w.a.done); }
  light(c: Control): Light { return c.kind === 'signal' ? this.S.world?.signal(c.node, c.road) ?? 'none' : 'none'; }
  gapTo(c: Control) { return c.line - this.along - this.car.size.z / 2; }
  get ceiling() { const l = posted(Math.max(this.limit, this.signed), this.ui.metric) / (this.ui.metric ? 3.6 : MPH); return l + grace(l); }
  private signed = 0; private signT = 0;

  start() {
    const { s, car, route } = this;
    fitting(s.ctx, 'trips:exam:sign', car, () => { const m = prop('roofSign', !this.low); m.position.set(0, this.roof(car, 0.2) - 0.03, 0.2); return m; });
    this.target = s.step.at;
    s.cleanup(() => { car.indicator = null; });
    this.action(() => { const t = this.signalable; return t ? `Signal ${t.side}` : this.cruise ? 'Cruise control off' : `Cruise at ${this.ui.speed(this.cruiseAt)}`; },
      () => !this.finished && (!!this.signalable || this.cruise || this.canCruise), () => this.press());
    s.on('vehicle:horn', (e) => {
      if (e.vehicle !== car || this.finished) return;
      if (this.doze?.wake()) { this.talk.cut(['I’m awake! I was awake the whole time!', 'Wha— who honked? Was it me?']); this.pardon = this.s.elapsed + 2; }
      const sc = this.scene;
      if (sc?.d.id === 'honk') { this.pardon = this.s.elapsed + 3; sc.honk(); return; }
      if (this.check > 0) {
        this.check = 0; this.pardon = this.s.elapsed + 4;
        this.card.give(3, 'Horn check'); this.ears.calm(this.s.elapsed);
        this.feelGood('Horn works', '+3 credit', GOOD, 'checkpoint', 0.6); this.talk.cut(OAK.twistOk); this.refresh();
      } else if (this.s.elapsed < this.pardon) return;
      else {
        const f = this.ears.honk(this.s.elapsed, this.cause(), this.card.price('horn'));
        if (f.points) this.fault('horn', f.points, HONKS[f.mood === 'done' ? 'done' : 'cross']);
        else this.talk.react('horn', HONKS[f.mood], 3, 99);
      }
    });
    s.on('ped:hit', (e) => { if (e.byPlayer && this.driving && e.cause !== 'punch') this.fault('ped'); });
    this.onNearMiss(() => { if (!this.finished && !this.distracted) this.talk.react('near', OAK.near, 25, 2); });
    if (s.retried) this.talk.must(OAK.again); else this.talk.must(this.day.mood.hello);
    this.talk.must(fill(this.day.errand.ask, this.dest));
    this.ui.shout(`${WHO}: ${this.day.mood.name}`, this.day.mood.quirk, GOLD, 3.5);
  }
  private ears: Ears; private pardon = 0;
  private cause() {
    let why = 0;
    for (const o of this.S.vehicles.near(this.car.position.x, this.car.position.z, 30)) {
      if (o === this.car || o.driver !== 'ai') continue;
      const [f, r] = relative(this.here, this.car.yaw, [o.position.x, o.position.z]);
      if (f > 0 && Math.abs(r) < 3 && o.speed < this.car.speed + 1) why = Math.max(why, f < 15 ? 1 : 0.6);
    }
    return why;
  }
  check = 0; private checked = false;
  private lastPraise = -9; private idleT = 0; private redT = 0; private ending = false;

  get signalable(): Turn | undefined {
    const t = this.nextTurn;
    return t && this.signal?.turn !== t && t.s - this.along < 110 ? t : undefined;
  }
  get cruiseAt() { let l = this.limit; for (let d = 10; d <= 50; d += 10) l = Math.min(l, this.route.at(this.along + d).limit); return l - 0.6; }
  get canCruise() { return this.car.speed > 5 && !this.mustSlow(15); }
  private mustSlow(more = 0) {
    const t = this.nextTurn, w = this.next;
    return this.scenes.some((q) => q.halts) || this.along > this.route.length - 35 - more || (!!t && t.s - this.along < 35 + more) || (!!w && this.gapTo(w.c) < 45 + more && (w.c.kind === 'stop' || this.light(w.c) !== 'green'));
  }

  override idlePress() {
    if (this.finished) return;
    const t = this.nextTurn;
    if (t && this.signal?.turn === t) this.refuse(`Already signaling ${t.side}`);
    else if (t && t.s - this.along < 125) this.hold();
    else this.refuse(this.car.speed <= 5 ? 'Get moving to use cruise control' : 'Too close to a stop for cruise control');
  }

  private press() {
    const t = this.signalable;
    if (t) {
      this.signal = { side: t.side, from: this.along, turn: t }; this.car.indicator = t.side; this.click = 0.15;
      this.sound('light_switch', 0.9);
    } else {
      this.cruise = !this.cruise;
      this.ui.shout(this.cruise ? 'Cruise on' : 'Cruise off', this.cruise ? `${this.ui.speed(this.cruiseAt)} · brake to cancel` : '', '#9fd0ff', 1.1);
      this.sound('toggle', 0.8, undefined, this.cruise ? 1.2 : 0.9);
      if (this.cruise) this.talk.react('cruise', OAK.cruise, 60, 1);
    }
    this.s.ctx.input.rumble?.(0.15, 50);
    this.refresh();
  }
  private clearSignal() { this.signal = null; this.car.indicator = null; }

  fault(f: Fault, cost?: number, lines?: readonly string[]) {
    if (this.finished || this.s.elapsed < 1.5) return;
    if (this.scenes.some((q) => q.state !== 'ahead' && q.excuses(f))) return;
    if (this.doze?.asleep) {
      if (!WAKES.has(f)) { this.card.excuse(f, this.s.elapsed + 6); this.ui.shout('Unnoticed', ofExaminer(`${FAULTS[f].label} · {he}’s asleep`), '#9fd0ff', 1.6); return; }
      this.doze.wake();
    }
    const n = this.card.mark(f, this.s.elapsed, cost), left = this.card.points;
    if (!n) return;
    this.sound('error', clamp(0.4 + n / 30, 0.5, 0.9));
    this.sound('paper', 0.6);
    this.s.ctx.input.rumble?.(clamp(n / 20, 0.25, 0.8), 120 + n * 10);
    const edge = left + n >= 80 && left < 80 && !this.card.failed;
    this.ui.shout(`−${n}`, edge ? `${FAULTS[f].label} · close to failing` : FAULTS[f].label, BAD);
    if (this.card.failed) this.talk.cut(OAK.fail);
    else if (edge) this.talk.cut(EDGE);
    else this.talk.insist(f, lines ?? (this.rng() < 0.35 ? this.day.mood.ouch : f === 'route' ? STRAYED : QUIPS[f]));
    if (n >= 8) this.S.player.cameraAccent?.({ nod: -0.02, push: -0.3, seconds: 0.5 });
    this.refresh();
    if (this.card.failed) { this.finished = true; this.s.fail(`${WHO} flunked you: ${FAULTS[f].label.toLowerCase()}`); }
  }
  private praise(what: string) {
    this.good++; this.refresh();
    const streak = this.good >= 3 && !this.card.log.length;
    this.feelGood(what, streak ? `${this.good} clean in a row` : '', GOOD, 'checkpoint', 0.3);
    if (this.s.elapsed - this.lastPraise < 5 || this.distracted || this.scene) return;
    if ((streak && this.good >= 4 && this.talk.react('streak', OAK.streak, 30, 2)) || (this.good % 2 === 1 && this.talk.react('nice', this.rng() < 0.5 ? this.day.mood.nice : OAK.nice, 4, 6))) this.lastPraise = this.s.elapsed;
  }

  tick(dt: number) {
    if (this.advance || this.finished) return;
    const r = this.route, v = this.car, p = this.here, sp = v.speed, here = r.path.sample(this.along);
    const q = r.path.project(p, this.along - 25, this.along + 60);
    if (q.d < 18) this.along = q.s;
    this.settle -= dt;
    const right = (p[1] - here.at[1]) * here.dx - (p[0] - here.at[0]) * here.dz, st = r.at(this.along);

    const astray = q.d > 18 || (Math.abs(wrapAngle(v.yaw - r.yawAt(this.along))) > 2.3 && sp > 4);
    this.lost = astray ? this.lost + dt : 0;
    if (this.lost > 0.7 && this.talk.insist('lost', OAK.lost, 10)) { this.sound('notify', 0.7); this.s.ctx.input.rumble?.(0.3, 120); }
    if (this.lost > 6) {
      this.fault('route');
      if (this.finished) return;
      const back = clamp(this.along - 15, 0, r.length);
      this.relocate(r.inLane(back), r.yawAt(back), () => { this.along = back; this.lost = 0; this.settle = 2; this.cruise = false; });
      return;
    }

    if (st.limit < this.limit - 0.3) {
      if ((this.lower += dt) > 3) { this.limit = st.limit; this.lower = 0; this.ui.shout(`Limit ${this.ui.limit(this.limit)}`, '', '#fff', 1.2); this.sound('notify', 0.5); }
    } else { this.lower = 0; this.limit = st.limit; }
    if ((this.signT -= dt) <= 0) { this.signT = 0.5; const near = this.s.ctx.geo.nearestRoad(p[0], p[1], 14); this.signed = near && near.road.kind !== 'service' ? near.road.speedLimit || 0 : 0; }
    const steady = this.settle <= 0 && !astray, over = steady && sp > this.ceiling;
    const nearTurn = r.turns.some((t) => Math.abs(t.s - this.along) < 25);
    if (this.buffered(!!this.signalable)) this.press();
    if (over && this.speeding.t > 0.4 && (this.beep -= dt) <= 0 && !this.scenes.some((q) => q.state !== 'ahead' && q.excuses('speed'))) { this.beep = 0.7; this.sound('timer_tick', 0.5); this.s.ctx.input.rumble?.(0.1, 50); }
    if (this.speeding.feed(over, dt)) this.fault('speed');
    if (this.wrong.feed(steady && !st.oneway && st.width >= 7.5 && !nearTurn && right < -1.8 && sp > 4, dt)) this.fault('lane');
    if (this.curb.feed(steady && this.offroad && Math.abs(sp) > 2, dt)) this.fault('curb');
    if (this.wild.feed(steady && sp > 7 && ((v.handling?.drift ?? 0) > 0.6 || !!v.handling?.boosting), dt)) this.fault('drift');

    this.errand(dt, sp);
    if (this.along > 45) this.world.lift('start');
    for (const q of this.scenes) { q.tick(dt); if (!q.live) this.world.lift(nameOf(q.spot)); }
    if (this.finished) return;
    const blind = this.scenes.find((q) => q.blind);

    for (const w of this.watches) {
      if (w.a.done || astray) continue;
      const gap = this.gapTo(w.c);
      if (gap > 60) break;
      const turning = r.turns.some((t) => t.side === 'right' && t.s > w.c.line && t.s - w.c.line < 30);
      const o = w.a.feed(dt, gap, sp, this.light(w.c), turning);
      if (blind?.spot.control === w.c) continue;
      if (o === 'good') this.praise(w.c.kind === 'stop' ? 'Full stop' : 'Patient driver');
      else if (o && o !== 'pass') this.fault(o);
    }

    const t = this.nextTurn;
    if (this.signal) {
      if ((this.click -= dt) <= 0) { this.click = 0.667; this.sound('turn_signal', 0.8); }
      if (this.signal.turn !== t && this.along > this.signal.turn.s + 12) { this.clearSignal(); this.sound('light_switch', 0.6); }
    }
    if (t && this.along > t.s + 2) {
      const on = this.signal?.turn === t ? t.s - this.signal.from : null, prev = this.turn ? r.turns[this.turn - 1].s : 0;
      const o = turnSignal(on, t.s - prev);
      if (o === 'good') this.praise('Good signal'); else if (o && o !== 'pass') this.fault(o);
      this.turn++;
      this.called = false;
    } else if (t && !this.called && t.s - this.along < 130 && this.talk.quiet && !this.distracted && this.s.elapsed > 6) {
      this.called = true;
      if (t.s - this.along > 30) this.talk.must(sentence(this.talk.fill(OAK.turn, '{TURN}', `${t.side}${t.onto && t.onto !== st.name ? ` onto ${t.onto.replace(/^(North|South|East|West) (?=\S+ \S)/, '')}` : ''}`)));
    }
    this.banter(dt, sp, astray);

    this.drive(dt);
    if (this.finished) return;
    const end = r.inLane(r.length);
    if (this.along > r.length - 30 && this.parked(end, 18, dt, 2, 0.5)) this.pass();
    else if (this.along > r.length - 1 && (p[0] - end[0]) * here.dx + (p[1] - end[1]) * here.dz > 20) { this.fault('over'); if (!this.finished) this.pass(); }
  }

  private errand(dt: number, sp: number) {
    const w = this.next, held = !!w && w.c.kind === 'signal' && this.gapTo(w.c) < 40 && Math.abs(sp) < 2 && this.light(w.c) !== 'green';
    if ((this.queueT -= dt) <= 0) { this.queueT = 0.5; const id = this.scene?.d.id; this.queued = Math.abs(sp) < 8 && id !== 'jam' && id !== 'help' && this.behindTraffic(); }
    if (!held && !this.queued) this.left -= dt;
    if (!this.warned && this.left < 15 && this.route.length - this.along > 150) { this.warned = true; this.sound('timer_tick', 0.8); this.talk.react('clock', ['We’re cutting it fine!', 'The clock, the clock!'], 60, 1); }
    if (!this.lateTold && this.left < 0) { this.lateTold = true; this.ui.shout('Running late', 'The punctuality credit is slipping away', WARN, 2.2); this.sound('error', 0.4); }
    if (this.stomach && this.settle <= 0 && this.stomach.feel(dt, this.accel, this.load, sp)) {
      this.ui.shout('', ofExaminer('Easy! {His} stomach felt that'), WARN, 1.4);
      this.talk.react('queasy', ['Gently! GENTLY!', 'Oof. Slosh. That was a slosh.', 'I felt that in all seven layers.'], 8, 4);
    }
    if (this.doze) {
      const z = this.doze.tick(dt, !this.scene && this.route.length - this.along > 120);
      if (z === 'nod') { this.talk.cut(['I’ll just rest my… zzz…', 'Carry on… I’m… zzz…']); this.ui.shout(ofExaminer('{He}’s dozing'), ofExaminer('Small slips go unnoticed · {H} wakes {him}'), '#9fd0ff', 2.4); }
      else if (z === 'wake') this.talk.cut(['I wasn’t asleep! Continue.', '*snort* Mirrors! Check mirrors!']);
    }
    if (this.day.mood.id === 'rushed') {
      this.dawdle = sp > 2 && sp < this.limit * 0.55 && !this.mustSlow(20) && !this.scene ? this.dawdle + dt : 0;
      if (this.dawdle > 5) { this.dawdle = -10; this.talk.react('dawdle', ['Is the handbrake on? We have places to be!', 'A little urgency, if you please!'], 25, 2); }
    }
  }

  private queueT = 0; private queued = false;
  private behindTraffic() {
    for (const o of this.S.vehicles.near(this.car.position.x, this.car.position.z, 16)) {
      if (o === this.car || o.driver !== 'ai' || Math.abs(o.speed) > 8 || (this.scene && this.cars.includes(o))) continue;
      const [f, r] = relative(this.here, this.car.yaw, [o.position.x, o.position.z]);
      if (f > 0 && Math.abs(r) < 2.2) return true;
    }
    return false;
  }
  private get deeds() { return this.scenes.filter((q) => q.state === 'bent' && q.stakes.credit).length; }
  stakesFor(id: DilemmaId) { return stakes(id, this.day.mood, this.deeds); }

  announce(sc: Scene) {
    this.talk.cut(sc.tale.ask);
    this.sound('notify', 0.8); this.s.ctx.input.rumble?.(0.25, 100);
    this.refresh();
  }
  private sides(sc: Scene): Side[] {
    const k = sc.stakes, gains: string[] = [], costs = [`−${k.cost} pts`], keep: string[] = [];
    const margin = this.left - parFrom(this.route, this.along), saves = k.time >= 3;
    const worth = saves ? timeWorth(margin - k.time, k.time) : timeWorth(margin, k.time);
    if (k.credit) gains.push(`+${k.credit} credit`);
    if (saves) gains.push(`save ~${k.time}s${worth ? ` (+${worth})` : ''}`);
    if (k.tip) gains.push(`$${k.tip} tip`);
    if (k.time <= -5) costs.push(`lose ~${-k.time}s${worth ? ` (−${-worth})` : ''}`);
    if (saves) keep.push(`lose ~${k.time}s`);
    return [{ act: sc.tale.bend, gains, costs }, { act: sc.tale.keep, gains: k.lawful ? [`+${k.lawful} credit`] : [], costs: keep }];
  }
  decide(sc: Scene, bent: boolean) {
    const k = settle(this.card, sc.d.id, bent, sc.stakes);
    if (sc.d.id === 'sneak') this.talk.cut(bent ? sc.tale.thanks : sc.tale.missed);
    else if (sc.d.id === 'chase' && bent) { this.s.hush(); this.talk.cut(`${sc.tale.who === 'Dana' ? 'Thief' : 'Mascot thief'}: “${sc.tale.thanks}”`); }
    else if (!this.doze?.asleep) this.talk.cut(bent ? this.day.mood.bent : this.day.mood.kept);
    if (bent) {
      const won = [k.credit ? `+${k.credit} credit` : `saved ~${k.time}s`, k.tip ? `$${k.tip} tip` : ''].filter(Boolean).join(' · ');
      this.feelGood(k.credit ? 'Good deed!' : 'Time saved', `${won} · −${k.cost} pts`, GOLD, k.credit ? 'cash' : 'checkpoint', 0.9);
    } else {
      this.ui.shout('By the book', k.lawful ? `+${k.lawful} credit` : 'No harm done', '#9fd0ff', 1.6);
      this.sound('select', 0.5);
    }
    this.refresh();
  }
  advise(bend: boolean): Advice { return this.scene?.advise(bend) ?? {}; }

  override sweep(p: [number, number], r: number) { if (this.moving) makeRoom(this.s.ctx, p, r); }
  driveOff(v: Vehicle, m: { s: number; roll(dt: number, want: number, pull?: number): void }, dt: number, hurry = 0) {
    const vs = this.S.vehicles;
    if (this.gone.has(v) || !vs.all.includes(v)) return;
    const far = Math.hypot(v.position.x - this.car.position.x, v.position.z - this.car.position.z);
    if ((far > 25 && !this.world.seen([v.position.x, v.position.z], 3)) || far > 160 || m.s > this.route.length - 10) { this.gone.add(v); this.world.sendOff(v); return; }
    const ahead = this.along - m.s, bend = this.route.turns.some((t) => Math.abs(t.s - m.s) < 15);
    m.roll(dt, ahead > 0 && ahead < 12 ? 0 : Math.max(bend ? 10 : this.route.at(m.s).limit + hurry, ahead < 0 && ahead > -40 ? this.car.speed + 4 : 0), hurry ? 7 : 3);
  }

  private banter(dt: number, sp: number, astray: boolean) {
    if (this.distracted || this.scene) { if (this.check > 0 && (this.check -= dt) <= 0) this.check = 0; return; }
    const w = this.next, red = !!w && w.c.kind === 'signal' && this.gapTo(w.c) < 40 && Math.abs(sp) < 1.5 && this.light(w.c) === 'red';
    this.redT = red ? this.redT + dt : 0;
    this.idleT = !red && Math.abs(sp) < 0.8 ? this.idleT + dt : 0;
    if (this.redT > 3) this.talk.react('wait', OAK.wait, 40, 2);
    if (this.idleT > 10) this.talk.react('idle', OAK.idle, 40, 2);
    const left = this.route.length - this.along;
    if (!this.ending && left < 90 && this.talk.quiet) { this.ending = true; this.talk.must(OAK.finish); }
    if (this.check > 0) { if ((this.check -= dt) <= 0) { this.check = 0; this.talk.must(UNTESTED); this.refresh(); } return; }
    if (!this.checked && this.along > this.route.length * 0.4 && !this.scenes.some((q) => q.live && q.gap < 170) && left > 150 && sp > 5 && !this.mustSlow(40) && !this.signalable && !astray && this.talk.quiet) {
      this.checked = true; this.check = 8; this.talk.must(OAK.twist); this.sound('message', 0.7); this.s.ctx.input.rumble?.(0.2, 80); this.refresh();
      return;
    }
    if (this.lull && !astray && left > 120 && !this.signalable) this.talk.idle(this.rng() < 0.7 ? this.day.mood.chat : OAK.chat);
  }

  private drive(dt: number) {
    if (!this.cruise) return;
    const v = this.car, b = v.body, inp = this.s.ctx.input;
    if (inp.held('back') || inp.held('jump') || v.speed < 2 || this.mustSlow()) {
      this.cruise = false; this.sound('toggle', 0.6, undefined, 0.9); this.s.ctx.input.rumble?.(0.15, 60); this.refresh(); return;
    }
    if (!b || !b.isValid() || !b.isDynamic()) return;
    const lv = b.linvel(), h = Math.hypot(lv.x, lv.z);
    if (h < 1) return;
    const k = (h + clamp(this.cruiseAt - h, -3 * dt, 2.2 * dt)) / h;
    b.setLinvel({ x: lv.x * k, y: lv.y, z: lv.z * k }, true);
  }

  override crashed(force: number, other?: Vehicle, mine = true) {
    if (force < 3 || this.settle > 0) return;
    this.cruise = false;
    if (other && this.scenes.some((q) => q.d.id === 'chase' && q.mover?.v === other)) return;
    this.stomach?.knock(force);
    if (other) for (const q of this.scenes) if (q.mover?.v === other) q.bumped();
    if (other?.driver === 'ai' && (!mine || Math.abs(this.car.speed) < 1.5 || relative(this.here, this.car.yaw, [other.position.x, other.position.z])[0] < -1)) { this.talk.react('victim', OAK.victim, 20, 1); return; }
    this.fault(force > 8 ? 'crash' : 'bump');
  }

  private pass() {
    this.finished = true; this.clearSignal(); this.cruise = false;
    for (const q of this.scenes) q.drop();
    this.choice.hide();
    const n = this.card.points, key = 'roadtrips.exam.best', e = this.day.errand, onTime = punctuality(this.left);
    if (n > this.s.eco.num(key)) this.s.eco.set(key, n);
    this.card.give(onTime, this.left > 1 ? 'Ahead of time' : 'On time');
    if (this.stomach) this.card.give(this.stomach.credit, 'Smooth ride');
    const deeds = this.deeds;
    const note = [`${n} / 100`, this.card.credit ? `+${this.card.credit} credit` : '', deeds ? `${deeds} good deed${deeds > 1 ? 's' : ''}` : ''].filter(Boolean).join(' · ');
    const verdict = this.talk.pick(n >= 95 ? OAK.great : n >= 82 ? OAK.fine : this.card.log[0] === 'speed' ? OAK.scrapeSpeed : OAK.scrape);
    this.finish(grade(this.card.total, MEDALS.silver, MEDALS.gold), note, [WHO, `${verdict} ${onTime >= 6 ? e.early : e.late}`]);
    this.check = 0;
    this.s.bonus += this.card.tips;
    this.sound('handbrake'); this.s.ctx.input.rumble?.(0.4, 200);
    this.advance = true;
  }

  show() {
    const n = this.card.points, r = this.route, v = this.car, sc = this.scene, c = this.card.credit;
    this.ui.title('Score sheet', `${n} / 100${c ? ` +${c}` : ''}`);
    if (this.stomach) this.ui.bar(1, this.stomach.value);
    this.ui.bar(0, (n - PASS + 4) / (104 - PASS));
    const time = this.left < 0 ? `Late ${clock(this.left).slice(1)}` : clock(this.left);
    const rows: Row[] = sc ? [] : [{ text: `${this.day.errand.row} · ${this.day.mood.name}`, right: time, state: this.left < 0 ? 'bad' : 'on' }];
    if (sc && !this.finished) this.choice.show(sc, sc.tale.title, `${sc.status()} · ${this.left < 0 ? time : `${time} left`}`, () => this.sides(sc)); else this.choice.hide();
    if (!sc) for (const e of this.card.entries.slice(-2)) rows.push({ text: e.text, right: e.n < 0 ? `−${-e.n}` : `+${e.n}`, state: e.n < 0 ? 'bad' : 'done' });
    this.ui.rows(rows);
    this.s.step.progress = `${n} pts`;
    const note = this.lost > 0.5 ? `Get back on route · ${Math.ceil(6 - this.lost)}s` : v.speed > this.ceiling && !this.scenes.some((q) => q.state !== 'ahead' && q.excuses('speed')) ? `Slow down! Limit ${this.ui.limit(this.limit)}` : this.check > 0 ? `Horn check! {H} Honk · ${Math.ceil(this.check)}s` : '';
    this.ui.say(`Pass ${PASS} · Gold ${MEDALS.gold} · Limit ${this.ui.limit(this.limit)}`, note);
    const lit = (this.s.ctx.time * 1.5) % 1 < 0.6, tags: [string, '' | 'lit' | 'go'][] = [];
    if (this.signal) tags.push([this.signal.side === 'left' ? '◀ Left signal' : 'Right signal ▶', lit ? 'lit' : '']);
    if (this.cruise) tags.push(['Cruise', 'go']);
    if (this.distracted) tags.push([this.doze?.asleep ? 'Zzz…' : 'Not looking', 'lit']);
    this.ui.tags(tags);
    const t = this.nextTurn, w = this.next, gap = w ? this.gapTo(w.c) : Infinity;
    if (w && gap < 70) {
      const then = t && t.s - w.c.line < 35 ? t : undefined, cue = then && this.signalable ? ' · {E} Signal' : then ? ` · then ${then.side}` : '';
      if (w.c.kind === 'stop') { this.ui.navigate('stop', this.ui.far(Math.max(0, gap)), `Full stop${cue}`); return; }
      const l = this.light(w.c);
      if (l !== 'none' && !(l === 'green' && then)) {
        this.ui.navigate(l, l === 'green' ? 'Green light' : l === 'yellow' ? 'Yellow light' : 'Red light', (l === 'green' ? `${this.ui.far(Math.max(0, gap))} ahead` : l === 'yellow' ? 'Stop if you can' : 'Wait at the line') + cue);
        return;
      }
    }
    if (t && t.s - this.along < 220) {
      const on = this.signal?.turn === t;
      this.ui.navigate(t.side, this.ui.far(Math.max(0, t.s - this.along)), `${t.onto ? `${short(t.onto)} · ` : ''}${on ? 'Signaling' : this.signalable ? '{E} Signal' : `Turn ${t.side}`}`, on && lit);
      return;
    }
    const left = r.length - this.along, name = r.at(this.along).name;
    this.ui.navigate(left < 220 ? 'end' : 'up', this.ui.far(left), left < 220 ? 'Pull over and stop' : name ? short(name) : 'Keep going');
  }

  override paint(fx: Markers) {
    const r = this.route, w = this.next;
    if (!this.finished) for (const q of this.scenes) q.draw(fx);
    if (w && this.gapTo(w.c) < 110) {
      const l = w.c.kind === 'stop' ? 'red' : this.light(w.c), c = l === 'green' ? GOOD : l === 'yellow' ? '#f7c04a' : '#ff4a40', s = w.c.line;
      const at = r.inLane(s), yaw = r.yawAt(s - 4);
      this.line.draw(`${s}${c}`, at, (m) => { m.rect(at, yaw, -0.3, 0.4, -1.7, 1.7, c, 0.95); m.rect(at, yaw, -7, -0.3, -1.7, 1.7, c, 0.16); });
      this.line.gain = 0.85 * clamp((110 - this.gapTo(w.c)) / 25);
    } else if (r.length - this.along < 120) {
      const end = r.inLane(r.length);
      this.line.draw('end', end, (m) => { m.box(end, r.yawAt(r.length), 3, 6.5, this.s.color, 0.2, 0.25); });
      this.line.gain = clamp((120 - (r.length - this.along)) / 25);
      fx.beacon(end[0], end[1], 4, this.s.color, this.day.errand.icon);
    } else this.line.hide();
  }
  override close(won: boolean) {
    this.choice.remove();
    this.world.part(this.examiner, { won, wait: won ? 2 : 1.2 });
    for (const q of this.scenes) q.drop();
    this.world.close(this);
  }
}
