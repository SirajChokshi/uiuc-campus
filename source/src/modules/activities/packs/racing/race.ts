import type { XZ } from '../../../../core/data.ts';
import { wrapAngle } from '../../../../core/geo.ts';
import type { RideState, Vehicle, VehicleKind } from '../../../vehicles/api.ts';
import type { Markers } from '../../fx.ts';
import { leaveGrid, stageGrid, takeGrid, venueOf, type Grid } from '../../play-world/racing/grid.ts';
import { questWorld } from '../../play-world/index.ts';
import { passing } from '../../nrace/farewell.ts';
import { Getaway } from '../../play-speed/getaway.ts';
import type { Path } from '../../graph.ts';
import type { Session } from '../../packs.ts';
import { kit, type Plan, type Step } from '../../plan.ts';
import { handRoles, issue, keepLook } from '../../play-uniforms/gender.ts';
import type { Sites } from '../../sites.ts';
import { Driver, type Body, type Field } from './driver.ts';
import { Ladder, Pacemaker, rangeOf, type Duel } from './duel.ts';
import { offerRematch } from './rematch.ts';
import { showResults, type Outcome } from './results.ts';
import { Banter, Mouth, seatRival, type Cue, type Racer } from './roster.ts';
import { CUT_COLOR, Shortcuts } from './shortcuts.ts';
import { styleName, Stunts, type Stunt } from './stunts.ts';
import { awardFor, order, styleForm, ordinal, pacing, prize, slots, sprintEdge, type Pace } from './rules.ts';
import { blocked, Course, gates, type Gate } from './run.ts';
import { BIKE, CAR, clamp, formOf, gridSlots, REFERENCE, roadWidths, scaled, Track, type Form } from './track.ts';

const CLASS: Partial<Record<VehicleKind, number>> = { sports: 1, sedan: 0.84, taxi: 0.84, hatchback: 0.85, suv: 0.8, pickup: 0.78, van: 0.7 };

export interface RaceSpec {
  course: Path;
  bike: boolean;
  field: Racer[];
  ratio: number;
  spread: number;
  band: number;
  purse: number;
  time: number;
  vehicle: VehicleKind;
  color?: string;
  mustWin?: boolean;
  duel?: Duel;
  rematch?: boolean;
  again?: boolean;
  steps?: Step[];
  finale?: [string, string];
  intro?: [string, string];
  track?: Track;
  won?(s: Session, place: number): string | void;
}

const RIDE: Record<string, number> = { road: 11.5, ebike: 11.5, veo: 11.5, cargo: 11, fixie: 10.8, cruiser: 10.2, kick: 10, seated: 10.5, moped: 15 };

export const makeTrack = (sites: Sites, course: Path, bike: boolean) => new Track(course, bike ? BIKE : CAR, roadWidths(sites, bike));

export const baseForm = (t: Track, kind: VehicleKind): Form => (t.ch.bike ? REFERENCE.bike : scaled(REFERENCE.car, CLASS[kind] ?? 0.85));

function push(self: object, dv: number) {
  const v = self as Vehicle, b = v.body;
  if (!b?.isValid() || !b.isDynamic() || v.handling?.airborne || (v.handling?.scrape ?? 0) > 0.2) return;
  const l = b.linvel();
  if (Math.abs(l.y) > 5) return;
  b.setLinvel({ x: l.x - Math.sin(v.yaw) * dv, y: l.y, z: l.z - Math.cos(v.yaw) * dv }, true);
}

function guide(v: Vehicle, to: XZ, most: number, pace: number, dt: number) {
  const b = v.body;
  if (!b?.isValid() || !b.isDynamic() || v.handling?.airborne || (v.handling?.scrape ?? 0) > 0.2) return;
  const l = b.linvel(), sp = Math.hypot(l.x, l.z), dx = to[0] - v.position.x, dz = to[1] - v.position.z, d = Math.hypot(dx, dz);
  if (sp < 8 || d < 4) return;
  const err = wrapAngle(Math.atan2(-dx, -dz) - Math.atan2(-l.x, -l.z)), near = 1 - clamp((Math.abs(err) - 0.3) / 0.3, 0, 1);
  if (near <= 0) return;
  const top = (most * near) / sp, spin = b.angvel();
  const ease = sp > pace ? 1 - Math.min(sp - pace, 9 * near * dt) / sp : 1;
  const turn = clamp(err * 2, -top, top) * dt, c = Math.cos(turn) * ease, s = Math.sin(turn) * ease;
  b.setLinvel({ x: l.x * c + l.z * s, y: l.y, z: l.z * c - l.x * s }, true);
  b.setAngvel({ x: spin.x, y: spin.y + clamp((2 * sp * Math.sin(err)) / d - spin.y, -top, top) * Math.min(1, dt * 6), z: spin.z }, true);
}

function carLap(s: Session, t: Track, kind: VehicleKind, car?: Vehicle) {
  const list = s.ctx.services.vehicles.models?.(kind), figures = (car?.modelId && list?.find((m) => m.id === car.modelId)) || list?.[0];
  if (!figures) return t.lap(baseForm(t, kind));
  return (t.lap(REFERENCE.car) * t.openLap(formOf(figures))) / t.openLap(REFERENCE.car);
}

const cruiseOf = (ride: RideState | null | undefined) => (ride && (ride.cruise || RIDE[ride.kind])) || 10.5;

interface Rival { who: Racer; v: Vehicle; d: Driver; s: number; at: number; slot: number; place: number; body: Body; ahead: boolean;   splits: number[]; from: number; par: number; form: number; trim: number; asked: number; flip: number; gone: boolean; unmark(): void }
interface Me { s: number; at: number; me: true }

const body = (): Body => ({ s: 0, o: 0, v: 0, vo: 0, halfW: 0, halfL: 0 });

export function racePlan(sites: Sites, spec: RaceSpec): Plan {
  const t = (spec.track ??= makeTrack(sites, spec.course, spec.bike));
  const grid = gridSlots(t, spec.field.length + 1), mine = grid[grid.length - 1], g0 = t.at(mine.s, mine.o);
  const stock = (spec.steps ?? kit.raceSteps(spec.course, !spec.bike)).map((q) => (q.npc ? { ...q, npc: { ...q.npc, appearance: issue(keepLook(q.npc.appearance, 'race marshal')) } } : { ...q }));
  const total = grid.length;
  let race: Race | undefined, list: Gate[] = [];

  const plan: Plan = {
    course: spec.course,
    time: spec.time,
    reward: spec.mustWin ? spec.purse : prize(spec.purse, total, total),
    vehicle: { kind: spec.vehicle, at: [g0.x, g0.z], yaw: t.yaw(mine.s), seat: true, color: spec.color ?? (spec.bike ? '#13294b' : '#e84a27') },
    steps: gates(spec.course, stock, () => race?.run, (_s, i, g) => race!.cross(g, i), (l) => { list = l; }),
    script: {
      traffic: 0,
      crowd: spec.bike ? 0.1 : 0.2,
      countdown: 3,
      timeout: 'You ran out of time',
      stage(w, h, ahead) { handRoles(h?.ctx?.services?.pedestrians); stageGrid(w, h, venueOf(t, spec.bike, spec.field), ahead); },
      begin(s) {
        const why = blocked(s);
        if (why) { s.fail(why); return; }
        race = undefined;
        if (!s.ride || s.ride !== s.car) { plan.steps = stock; plan.reward = Math.round(spec.purse / 1.5); plan.finale = spec.finale; s.award = null; return; }
        race = new Race(s, spec, t, grid, list);
      },
      tick(_s, dt) { race?.tick(dt); },
      draw(_s, fx) { race?.draw(fx); },
      end(s, success) {
        if (s.data.race) leaveGrid(s.ctx, t, s.data.race.racers, spec.bike);
        if (!race?.outcome) return;
        showResults(s.ctx, race.outcome);
        if (success && spec.rematch && race.place > 1) offerRematch(s.activity.id);
      },
    },
  };
  return plan;
}

class Race {
  run: Course;
  grid: Grid;
  s: Session;
  spec: RaceSpec;
  t: Track;
  racers: Rival[] = [];
  me: Me = { s: 0, at: Infinity, me: true };
  myBody = body();
  parked: Body[] = [];
  field: Field & { bodies: Body[] };
  pace: Pace;
  place: number;
  shown: number;
  private stable = 0;
  private scan = 0;
  private hud = 0;
  private idle = 9;
  private called = -9; private cutAt = -9;
  private banter: Banter;
  cuts: Shortcuts;
  stunts: Stunts;
  private surge = 0; private grace = 0;
  private cling = 0; private resets = 0; private tips = false;
  private went = false;
  outcome?: Outcome;
  private beat = -1; private counted = 0;
  private stretch = false;
  private ladder?: Ladder;
  pacer?: Pacemaker<Rival>;
  private marks: number[] = [];
  rng: () => number;
  avg: number;

  constructor(s: Session, spec: RaceSpec, t: Track, grid: { s: number; o: number }[], list: Gate[]) {
    this.s = s; this.spec = spec; this.t = t;
    this.stunts = new Stunts(spec.bike);
    this.rng = s.ctx.rng(`racing:${s.activity.id}`);
    const car = s.car!;
    this.run = new Course(s, spec.course, t, car);
    s.data.race = this;
    this.run.list = list;
    const vs = s.ctx.services.vehicles, mine = grid[grid.length - 1];
    const held = (this.grid = takeGrid(s, venueOf(t, spec.bike, spec.field), car));
    this.run.grid = held.set;
    const q0 = t.at(mine.s, mine.o);
    if (Math.hypot(car.position.x - q0.x, car.position.z - q0.z) > 1.5) {
      const q = q0;
      void s.teleport([q.x, q.z], t.yaw(mine.s));
    }
    this.survey(300);
    this.run.keepClear(1, 0);
    const env = s.ctx.services.env, wet = (1 - 0.28 * clamp(env?.wetness ?? 0, 0, 1)) * (env?.weather === 'snow' ? 0.75 : 1);
    this.wet = wet;
    this.base = baseForm(t, spec.vehicle);
    if (spec.bike) this.lap = t.lap(this.base);
    else {
      this.lap = carLap(s, t, spec.vehicle);
      this.own = this.lap / carLap(s, t, car.kind, car);
    }
    this.avg = t.length / (this.lap * spec.ratio);
    const scale = spec.bike ? 0.45 : 1;
    this.pace = { band: spec.band, scale };
    const near = s.ctx.config.quality === 'low' ? 140 : 190;
    this.field = { bodies: [], px: car.position.x, pz: car.position.z, near, ground: this.run.ground, clear: this.run.clear, feel: this.run.feel, push };
    const n = spec.field.length, homes = slots(n, scale);
    held.rivals.forEach((one, i) => {
      if (!one) return;
      const { v, who } = one, slot = grid[i], q = t.at(slot.s, slot.o);
      seatRival(s.ctx.services.characters, v, who);
      const d = new Driver(v, t, new Float32Array(t.n).fill(10), slot.s, slot.o);
      d.extra = spec.bike ? 8 : 14;
      d.getaway = new Getaway(!spec.duel);
      d.wander = who.style === 'drifter' ? (spec.duel ? 0.5 : 1) : 0;
      const pos: XZ = [q.x, q.z];
      const unmark = s.marker({ id: `racing:${i}`, kind: 'rival', icon: spec.bike ? 'bike' : 'car', label: who.name, color: who.color, at: () => { pos[0] = v.position.x; pos[1] = v.position.z; return pos; } });
      this.run.board.tag(this.racers.length, who.name, who.color);
      this.racers.push({ who, v, d, s: slot.s, at: Infinity, slot: homes[i], place: i + 1, body: d.body(body()), ahead: true, splits: [], from: slot.s, par: 0, form: this.rng(), trim: 1, asked: 0, flip: 0, gone: false, unmark });
      d.park();
    });
    this.grip = t.ch.grip * 0.92;
    this.prepare();
    const tail = this.racers.at(-1)?.par ?? 0;
    if (this.own < 1 && s.time !== undefined && s.time < tail * 1.2 + 8) s.time = Math.ceil(tail * 1.2 + 8);
    this.me.s = mine.s;
    this.place = this.shown = this.racers.length + 1;
    this.rank();
    this.score();
    this.show();
    this.cuts = new Shortcuts(s, this.run, (_saved, marked) => this.reward(marked ? 'cut' : 'corner'));
    this.cuts.touched = () => { s.ctx.services.audio?.play('collect', { volume: 0.6 }); s.ctx.input.rumble?.(0.2, 100); };
    const fresh = spec.bike && !s.completions(s.activity.id);
    this.banter = new Banter(mouthOf(s), (who, text) => this.speak(who, text), fresh ? 9 : 6);
    const lead = this.racers[0]?.who, cue: Cue = s.retried || spec.again ? 'again' : 'hello';
    if (spec.intro) s.say(...spec.intro);
    else if (lead && !fresh) s.say(lead.name, mouthOf(s).line(lead, cue));
    else if (lead) this.hello = cue;
    s.on('vehicle:crash', (e) => {
      const c = this.run.ride;
      if ((e.vehicle !== c && e.other !== c) || !this.went) return;
      this.stunts.bumped();
      if (e.force > 7) { this.surge = 0; this.remark('crash', true, 70); }
    });
    s.on('vehicle:fall', (e) => { if (e.vehicle === this.run.ride) this.stunts.bumped(); });
  }
  private hello: Cue | null = null;
  private speak(who: string, text: string) { this.s.hush(); this.s.say(who, text); }

  private remark(cue: Cue, urgent = false, range = Infinity) {
    let who: Rival | undefined, best = range;
    for (const r of this.racers) {
      const d = Math.abs(r.s - this.me.s) * (r === this.pacer?.foe ? 0.5 : 1);
      if (!r.gone && r.at === Infinity && d < best) { best = d; who = r; }
    }
    if (who && this.banter.speak(who.who, cue, urgent)) this.idle = 13 + this.rng() * 5;
  }

  private reward(k: Stunt) {
    const { s, spec } = this, { ctx } = s, car = this.run.car, big = k === 'cut';
    const cash = spec.mustWin ? 0 : this.stunts.earn(k);
    this.surge = Math.max(this.surge, big ? 2.2 : k === 'corner' ? 1 : 0.6);
    this.grace = this.surge + 0.5;
    if (spec.bike) ctx.state.stamina = Math.min(100, ctx.state.stamina + (big ? 50 : 20));
    this.score();
    const sub = `${cash ? `+$${cash} · ` : ''}${spec.bike ? 'Second wind' : 'Speed boost'}`;
    const color = big || k === 'corner' ? CUT_COLOR : '#7fd8ff';
    if (big) this.run.board.call(styleName(k), sub, color, 2);
    else this.run.board.split(styleName(k), sub, color);
    this.called = s.elapsed;
    if (big) this.cutAt = s.elapsed;
    if (cash) this.run.board.punch(color);
    ctx.services.audio?.play('boost_surge', { volume: big ? 0.8 : 0.5 });
    if (big) ctx.services.audio?.play('cheer', { volume: 0.35 });
    ctx.input.rumble?.(big ? 0.45 : 0.2, big ? 300 : 120);
    if (car) {
      const p = car.position, l = car.body?.isValid() ? { ...car.body.linvel() } : undefined;
      ctx.services.fx?.accent?.('pulse', { x: p.x, y: p.y, z: p.z }, { strength: big ? 1 : 0.5, color, radius: spec.bike ? 2 : 4, velocity: l });
    }
    if (k === 'cut' || k === 'corner') this.remark('cut', true, 250);
  }

  private carry(car: Vehicle, dt: number) {
    this.surge -= dt; this.grace -= dt;
    const cut = this.cuts.now, input = this.s.ctx.input;
    if (this.pacer) this.pacer.earning = this.cuts.taken || this.grace > 0;
    if (!cut && this.surge <= 0) return;
    if (cut && !this.spec.bike && !input.held('back') && !input.held('jump')) guide(car, this.cuts.mark, 8 * (1 - clamp((this.cuts.astray - 5) / 5, 0, 1)), cut.pace * 1.25, dt);
    if (!input.held('forward') || car.speed < 3) return;
    const ride = this.s.ctx.services.vehicles.ride, k = cut ? 1 : clamp(this.surge / 0.8, 0, 1);
    if (this.spec.bike) {
      const cruise = cruiseOf(ride), own = cruise + ((ride?.sprint ?? cruise * 1.3) - cruise) * clamp(ride?.effort ?? 0, 0, 1);
      const top = this.surge > 0 ? Math.max(own * 1.05, cruise * 1.3) : own * 1.1;
      if (car.speed < top) push(car, Math.min(top - car.speed, 5 * k * dt));
    } else {
      const max = car.topSpeed ?? 60, top = this.surge > 0 ? max * 1.1 : Math.min(max, cut!.pace * 1.1);
      if (car.speed < top) push(car, Math.min(top - car.speed, (this.surge > 0 ? 4.5 : 2.5) * k * dt));
    }
  }

  private own = 1;
  private grip = 0;
  private wet: number;
  private base: Form;
  private lap: number;

  private prepare() {
    const { t, spec, base, lap, racers } = this, n = racers.length, match = 1 / (1 + (this.own - 1) * 0.95);
    const shape = (f: Form): Form => ({ ...f, grip: Math.min(f.grip, this.grip) * (1 - (1 - this.wet) * 0.8), brake: f.brake * (0.3 + 0.7 * this.wet) });
    const ratios = racers.map((r, i) => {
      const ratio = spec.ratio * (1 + (n > 1 ? (i / (n - 1)) * spec.spread : 0)) * match;
      r.par = lap * ratio;
      return ratio;
    });
    if (!n) return;
    this.avg = t.length / racers[0].par;
    if (spec.duel) {
      const ranges = ratios.map((q, i) => rangeOf(spec.duel!, q, i, n));
      const ladder = (this.ladder = new Ladder(t, base, lap, Math.min(...ranges.map((q) => q.best)) * 0.9, Math.max(...ranges.map((q) => q.most)) * 1.12,
        (f) => shape({ ...f, accel: Math.max(f.accel, base.accel * 0.85) })));
      this.pacer = new Pacemaker(lap, racers.map((r, i) => ({ who: r, from: ladder.at(r.from), usual: r.par, best: lap * ranges[i].best, most: lap * ranges[i].most })), PATIENCE[racers[0].who.style] * 0.8 + racers[0].form * 0.19);
      this.pacer.chase = spec.duel.chase ?? 0;
      racers.forEach((r, i) => { r.asked = 1 / ratios[i]; r.trim = 1; ladder.drive(r.d, r.asked); this.marks[i] = ladder.at(r.from); });
      return;
    }
    const model = t.lap(base);
    racers.forEach((r, i) => {
      const head = r.from / t.length;
      const f = t.fit(base, (r.par / model) * (1 + head) * (spec.bike ? 1 : 0.97));
      r.d.profile = t.ceiling(shape(f));
      r.d.accel = f.accel;
    });
  }

  private setPace(dt: number) {
    const { pacer, ladder, racers } = this;
    if (!pacer || !ladder) return;
    racers.forEach((r, i) => {
      const now = ladder.at(r.s), went = (now - this.marks[i]) / dt;
      if (this.s.elapsed > 4 && r.asked > 0 && Math.abs(went - r.asked) < 0.4 && !r.d.rescue && !r.d.queued) r.trim = clamp(r.trim + clamp(r.asked - went, -0.3, 0.3) * dt * 0.25, 0.9, 1.1);
      this.marks[i] = now;
    });
    const rates = pacer.update(this.s.elapsed, dt, ladder.at(this.me.s), this.marks);
    racers.forEach((r, i) => {
      if (r.gone || r.at < Infinity) return;
      r.d.fair = true;
      r.asked = clamp(rates[i], ladder.rungs[0].rate, ladder.rungs[ladder.rungs.length - 1].rate);
      ladder.drive(r.d, r.asked * r.trim);
    });
  }
  private match() {
    const ride = this.s.ctx.services.vehicles.ride, own = (cruiseOf(ride) / 10.5) * (ride ? sprintEdge(ride.kind, ride.sprint) : 1);
    if (!this.spec.bike || own === this.own) return;
    this.own = own;
    this.prepare();
  }

  private survey(to: number) {
    const from = SWEPT.get(this.t) ?? 0;
    if (to <= from || from >= this.t.length) return;
    this.run.survey(from, to);
    SWEPT.set(this.t, to);
  }

  private gap(a: number, b: number) {
    const l = this.ladder;
    return l ? (l.at(b) - l.at(a)) * this.spec.ratio : (b - a) / this.avg;
  }

  private get total() { return this.racers.length + 1; }
  private pay(place: number) { return this.spec.mustWin ? (place === 1 ? this.spec.purse : 0) : prize(this.spec.purse, place, this.total); }

  private score() {
    const s = this.s;
    s.bonus = Math.max(0, this.pay(this.place) - s.plan.reward) + this.stunts.cash;
    s.note = this.spec.mustWin ? `Beat ${this.racers[0]?.who.name ?? 'your rival'}` : `Finished ${ordinal(this.place)} of ${this.total}`;
    s.award = this.racers.length ? awardFor(this.place, this.total) : null;
  }

  private ranked: (Rival | Me)[] = [];
  private rank() {
    const list = [...this.racers, this.me].map((e) => ({ e, at: e.at, s: e.s + ('me' in e ? 0.8 : 0) }));
    this.ranked = order(list).map((q) => q.e);
    this.ranked.forEach((e, i) => { if ('me' in e) this.place = i + 1; else e.place = i + 1; });
  }

  tick(dt: number) {
    if (dt <= 0) return;
    const { s, t } = this, cam = s.ctx.services.player.position;
    this.field.px = cam.x; this.field.pz = cam.z;
    if (!this.run.racing) {
      for (const r of this.racers) r.d.park();
      this.counted += dt;
      this.run.keepClear(dt, 0);
      if (Math.floor(this.counted) !== this.beat) { this.beat = Math.floor(this.counted); s.ctx.input.rumble?.(0.18, 90); }
      if ((this.hud -= dt) <= 0) { this.hud = 0.25; this.show(); }
      return;
    }
    if (!this.went) { this.went = true; this.match(); this.launch(); }
    if (!this.run.tick(dt)) return;
    const car = this.run.car;
    if (car) {
      if (this.run.resets !== this.resets) { this.resets = this.run.resets; this.cuts.reset(); this.surge = 0; }
      this.cuts.tick(car, s.along);
      this.carry(car, dt);
    }
    this.run.keepClear(dt, this.cuts.inside ? Math.max(s.along, this.cuts.s) : s.along);
    this.run.cutting = this.cuts.inside;
    this.run.skip = this.cuts.skips;
    this.run.excused = this.cuts.excused;
    this.me.s = Math.min(this.cuts.inside ? Math.max(s.along, this.cuts.s) : s.along, t.length);
    this.gather(car, dt);
    this.banter.tick(dt);
    if (car) this.play(car, dt);
    this.setPace(dt);
    for (const r of this.racers) {
      if (r.gone) continue;
      if (r.v.driver === 'player' || !s.ctx.services.vehicles.all.includes(r.v)) { r.gone = true; r.unmark(); this.pacer?.drop(r); continue; }
      if (r.v.health < 80) r.v.health = 80;
      if (r.at === Infinity && !this.pacer) {
        const form = styleForm(r.who.style, r.s / t.length, s.elapsed * 0.35 + r.form * 18);
        const pull = clamp((s.elapsed - 3) / 6, 0, 1) * (car ? 1 : 0.6);
        const k = pacing(r.s - this.me.s, r.slot, r.s / t.length, this.pace);
        r.d.pace = form * (1 + (k - 1) * pull);
      }
      r.d.update(dt, this.field);
      r.s = r.d.s;
      r.d.body(r.body);
      while (r.splits.length < s.plan.steps.length && r.s >= (s.plan.steps[r.splits.length].s ?? Infinity)) r.splits.push(s.elapsed);
      if (r.at === Infinity && r.s >= t.length - 4) {
        r.at = s.elapsed; r.d.done = true;
        r.d.runout = Math.max(0, (this.spec.bike ? 16 : 40) - this.racers.filter((q) => q.at < Infinity).length * (this.spec.bike ? 3.5 : 8));
        const nth = this.racers.filter((q) => q.at < Infinity).length;
        if (nth === 1) this.run.board.call(`${r.who.name} wins`, this.spec.mustWin ? '' : 'Keep going for the cash', '#ffc35a', 1.6);
        else this.run.board.split(`${r.who.name} finishes`, ordinal(nth), '#ffc35a');
        if (this.spec.mustWin) { s.fail(`${r.who.name} beat you to the line`); return; }
      }
      r.flip = !r.d.rails && flipped(r.v) ? r.flip + dt : 0;
      if (r.flip > 1.2) { r.flip = 0; r.d.respawn(this.field); }
      const gap = r.s - this.me.s;
      if (r.ahead !== gap > 0 && Math.abs(gap) > (this.spec.bike ? 2.5 : 5) && r.at === Infinity) {
        r.ahead = gap > 0;
        if (s.elapsed > 3 && car && Math.abs(r.d.o - this.myBody.o) < 8) s.ctx.services.audio?.play(this.spec.bike ? 'swing' : 'whoosh_car', { at: r.v.position, volume: 0.5, pitch: 0.92 + this.rng() * 0.16 });
        if (s.elapsed > 5 && car && Math.abs(r.d.o - this.myBody.o) < 40 && this.banter.speak(r.who, r.ahead ? 'passes' : 'passed', true)) this.idle = 13 + this.rng() * 5;
        if (r.ahead && !this.spec.bike && s.elapsed > 6 && this.rng() < 0.4) r.v.honk?.();
      }
    }
    this.rank();
    if (this.place !== this.shown) {
      if ((this.stable += dt) > 0.4) {
        if (s.elapsed > 4 && s.elapsed - this.called > (this.place === 1 ? 1.5 : 3)) {
          this.called = s.elapsed;
          const up = this.place < this.shown;
          const by = this.ranked[up ? this.place : this.place - 2], name = by && !('me' in by) ? by.who.name : '';
          this.run.board.call(this.place === 1 ? 'You take the lead' : `${ordinal(this.place)} place`, !name ? '' : up ? `Passed ${name}` : `${name} passes`, up ? '#7ff0a8' : '#ffb36b', 1.5);
          this.run.board.punch(up ? '#7ff0a8' : '#ffb36b');
          const audio = s.ctx.services.audio;
          if (up) { audio?.play('select', { volume: 0.7, pitch: 1.2 + 0.1 * (this.total - this.place) }); s.ctx.input.rumble?.(this.place === 1 ? 0.4 : 0.25, 140); }
          else { audio?.play('back', { volume: 0.6, pitch: 0.8 }); s.ctx.input.rumble?.(0.12, 100); }
        }
        this.shown = this.place; this.stable = 0;
      }
    } else this.stable = 0;
    if (!this.stretch && (t.length - this.me.s) / this.avg < 12 && this.racers.length) this.finalStretch();
    this.score();
    if ((this.hud -= dt) <= 0) { this.hud = 0.2; this.show(); }
  }

  private finalStretch() {
    this.stretch = true;
    const { ctx } = this.s, i = this.place - 1, next = this.ranked[i - 1], chase = this.ranked[i + 1];
    const gap = (e: Rival | Me) => `${Math.abs(this.gap(this.me.s, e.s)).toFixed(1)}s`;
    const near = (e: Rival) => Math.abs(this.gap(this.me.s, e.s));
    const foe = next && !('me' in next) && next.at === Infinity ? next : !next && chase && !('me' in chase) ? chase : next && chase && !('me' in chase) ? chase : undefined;
    const front = !!foe && foe === next;
    const sub = !foe ? '' : near(foe) < 0.15 ? `Side by side with ${foe.who.name}`
      : front ? (near(foe) < 3 ? `Catch ${foe.who.name}, ${gap(foe)} ahead` : `${foe.who.name} is ${gap(foe)} up the road`)
      : near(foe) < 3 ? `Hold off ${foe.who.name}, ${gap(foe)} back` : 'Cruise it home';
    this.run.board.call('Final stretch', sub, '#ffc94a', 2.6);
    this.run.board.final();
    ctx.services.audio?.play('objective', { volume: 0.8 });
    ctx.services.audio?.setIntensity?.(1);
    ctx.input.rumble?.(0.35, 220);
  }

  private launch() {
    this.s.ctx.input.rumble?.(0.5, 260);
    if (this.spec.bike) return;
    for (const r of this.racers) {
      const p = r.v.position;
      this.s.ctx.services.fx?.burst('smoke', { x: p.x + Math.sin(r.v.yaw) * 1.8, y: p.y + 0.3, z: p.z + Math.cos(r.v.yaw) * 1.8 }, { count: 8, scale: 0.8 });
    }
  }

  private gather(car: Vehicle | null, dt: number) {
    const { t, myBody: b } = this, f = this.field.bodies, who = car ?? this.run.ride;
    f.length = 0;
    b.player = true;
    if (car) {
      const p = t.project(who.position.x, who.position.z, this.me.s, 20, 30), i = t.i(p.s);
      const fx = -Math.sin(who.yaw), fz = -Math.cos(who.yaw), al = fx * t.dx[i] + fz * t.dz[i];
      b.s = p.s; b.o = p.o; b.v = who.speed * al; b.vo = clamp(who.speed * (fz * t.dx[i] - fx * t.dz[i]), -5, 5);
      const cr = Math.sqrt(Math.max(0, 1 - al * al));
      b.halfL = Math.max(1, (Math.abs(al) * who.size.z + cr * who.size.x) / 2); b.halfW = (Math.abs(al) * who.size.x + cr * who.size.z) / 2;
      f.push(b);
    } else {
      const p = t.project(this.field.px, this.field.pz, this.me.s, 20, 30);
      Object.assign(b, { s: p.s, o: p.o, v: 0, vo: 0, halfW: 0.5, halfL: 0.5 });
      f.push(b);
      if (this.s.ctx.services.vehicles.all.includes(who)) {
        const q = t.project(who.position.x, who.position.z, p.s, 60, 40);
        f.push({ s: q.s, o: q.o, v: 0, vo: 0, halfW: who.size.x / 2 + 0.2, halfL: who.size.z / 2 });
      }
    }
    for (const r of this.racers) if (!r.gone && !r.d.ghosting) f.push(r.body);
    if ((this.scan -= dt) <= 0) { this.scan = 0.4; this.findParked(car); }
    for (const q of this.parked) f.push(q);
  }

  private dirty = false;
  private findParked(car: Vehicle | null) {
    const { t } = this, vs = this.s.ctx.services.vehicles;
    this.parked = []; this.kerb = [];
    const own = new Set<Vehicle>(this.racers.map((r) => r.v));
    own.add(this.run.ride); if (car) own.add(car);
    const front = Math.max(this.me.s, ...this.racers.map((r) => r.s));
    if (front + 200 > (SWEPT.get(t) ?? 0)) this.survey(Math.ceil((front + 400) / 10) * 10);
    const reach = this.spec.bike ? 30 : 90;
    for (const r of this.racers) {
      if (r.d.rails) continue;
      const m = t.at(r.s + reach / 2);
      for (const v of vs.near(m.x, m.z, reach / 2 + 12)) {
        if (own.has(v) || passing(v)) continue;
        own.add(v);
        if (v.owner === 'traffic' && v.driver === 'ai' && Math.hypot(v.position.x - this.field.px, v.position.z - this.field.pz) > 50 && !questWorld(this.s.ctx).seen([v.position.x, v.position.z], 3)) { vs.remove(v); continue; }
        const p = t.project(v.position.x, v.position.z, r.s, 10, reach + 10), i = t.i(p.s);
        const fx = -Math.sin(v.yaw), fz = -Math.cos(v.yaw), al = Math.abs(fx * t.dx[i] + fz * t.dz[i]), cr = Math.sqrt(Math.max(0, 1 - al * al));
        const halfW = (al * v.size.x + cr * v.size.z) / 2, halfL = (al * v.size.z + cr * v.size.x) / 2;
        if (p.o + halfW < t.lo[i] - t.ch.halfW - 0.5 || p.o - halfW > t.hi[i] + t.ch.halfW + 0.5 || p.d > 14) continue;
        if (v.driver === 'none' && v.owner === 'vehicles' && BAKED.get(v) !== t) {
          BAKED.set(v, t);
          if ((Math.abs(p.o) > 1.2 || this.spec.bike) && p.s > 0 && p.s < t.length) { t.block(v.position.x, v.position.z, halfW, p.s, halfL); this.dirty = true; }
        }
        const it = { s: p.s, o: p.o, v: v.speed * (fx * t.dx[i] + fz * t.dz[i]), vo: 0, halfW, halfL, tag: v };
        this.kerb.push(it);
        if (p.o + halfW < t.lo[i] - t.ch.halfW || p.o - halfW > t.hi[i] + t.ch.halfW) continue;
        this.parked.push(it);
      }
    }
    if (this.dirty) { this.dirty = false; t.settle(); }
  }

  private show() {
    const { s, t } = this, step = s.step, i = s.plan.steps.indexOf(step);
    if (this.run.car) step.progress = this.run.board.docked ? `${i}/${s.plan.steps.length}` : `${ordinal(this.place)} · ${i}/${s.plan.steps.length}`;
    const money = this.pay(this.shown);
    this.run.board.head(String(this.shown), `/${this.total}`, money ? 'Prize' : 'Target', money ? `$${this.shownPay(this.shown)}` : 'Win it', !money);
    this.run.board.rows(this.ranked.map((e) => {
      if ('me' in e) return { name: 'You', color: this.spec.color ?? '#ff6a2b', gap: '', me: true, at: e.s / t.length };
      return { name: e.who.name, color: e.who.color, at: e.s / t.length, gap: e.at < Infinity ? 'Finished' : !this.went ? '' : `${Math.abs(this.gap(this.me.s, e.s)).toFixed(1)}s` };
    }));
  }

  private kerb: Body[] = [];
  private around: Body[] = [];
  private play(car: Vehicle, dt: number) {
    const now = this.s.elapsed, A = this.around, ride = this.s.ctx.services.vehicles.ride;
    if (now > 5 && !this.cuts.inside) {
      A.length = 0;
      for (const r of this.racers) if (!r.gone && r.at === Infinity && Math.abs(r.s - this.me.s) < 80) A.push(r.body);
      for (const b of this.kerb) A.push(b);
      const k = this.stunts.tick(dt, this.myBody, A, car.handling?.driftTime ? car.handling.drift : 0);
      if (k) this.reward(k);
    }
    if (!this.tips) {
      const l = this.cuts.ahead(this.me.s);
      if (l && l.a - this.me.s < (this.spec.bike ? 50 : 120) && l.a > this.me.s && now - this.called > 1.5) {
        this.tips = true;
        if (!this.s.completions(this.s.activity.id)) {
          const i = this.t.i(l.a), m = l.pts[l.mid], left = (m[0] - this.t.x[i]) * this.t.dz[i] - (m[1] - this.t.z[i]) * this.t.dx[i] > 0;
          this.called = now;
          this.run.board.call('Shortcut ahead', `Bear ${left ? 'left' : 'right'} and follow the gold`, CUT_COLOR, 2.2);
          this.s.ctx.services.audio?.play('select', { volume: 0.5, pitch: 1.5 });
        }
      }
    }
    if (this.hello && now > 1.5) { this.banter = new Banter(mouthOf(this.s), (who, text) => this.speak(who, text), 0); this.remark(this.hello, true); this.hello = null; }
    const foe = this.racers.find((r) => !r.gone && r.s - this.me.s > 2 && r.s - this.me.s < (this.spec.bike ? 8 : 18) && Math.abs(r.d.o - this.myBody.o) < (this.spec.bike ? 1.5 : 2.5));
    this.cling = foe || (ride?.draft ?? 0) > 0.5 ? this.cling + dt : Math.max(0, this.cling - dt);
    if (this.cling > 3) { this.cling = -10; this.remark('cling', false, 40); }
    if ((this.idle -= dt) <= 0 && this.banter.free && !this.stretch) { this.idle = 4; this.remark('idle', false, this.spec.bike ? 40 : 90); }
  }

  draw(fx?: Markers) {
    const cam = this.s.ctx.camera.position, range = this.spec.bike ? 90 : 220;
    if (fx) this.cuts.draw(fx, this.me.s);
    this.run.board.frame();
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < this.racers.length; i++) {
      const r = this.racers[i];
      if ((r.place === this.place - 1) !== (pass === 0)) continue;
      const p = r.v.position, d = Math.hypot(p.x - cam.x, p.z - cam.z);
      const a = r.gone ? 0 : clamp((range - d) / 40, 0, 1) * clamp((d - 3) / 4, 0, 1) * (!this.went || r.place === this.place - 1 || d < 60 ? 1 : 0.7);
      this.run.board.pin(i, r.place, p.x, p.y + (this.spec.bike ? 2.1 : r.v.size.y + 0.5), p.z, a);
    }
  }

  private split(g: Gate, i: number) {
    const now = this.s.elapsed, k = this.ranked.indexOf(this.me), other = this.ranked[k > 0 ? k - 1 : 1];
    this.s.ctx.input.rumble?.(0.1, 60);
    if (!other || 'me' in other || this.cutAt > now - 1.2) return;
    const theirs = other.splits[i] ?? now + Math.max(0, this.gap(other.s, g.s)), d = now - theirs;
    const lead = k === 0, gap = Math.max(0.1, Math.abs(d)).toFixed(1);
    this.run.board.split(`Checkpoint ${i + 1}/${this.s.plan.steps.length - 1}`, `${gap}s ${lead ? 'ahead of' : 'behind'} ${other.who.name}`, lead ? '#7ff0a8' : '#ffb36b');
  }

  cross(g: Gate, i: number) {
    if (!g.finish) { this.split(g, i); return false; }
    this.s.ctx.input.rumble?.(0.6, 350);
    this.me.at = this.s.elapsed; this.me.s = Infinity;
    this.rank();
    this.score();
    const s = this.s, foe = this.racers[0];
    if (this.spec.mustWin && this.place > 1) { s.fail(`${foe.who.name} beat you to the line`); return true; }
    if (foe) {
      const extra = this.spec.won?.(s, this.place);
      if (typeof extra === 'string') s.note = extra;
      const other = order(this.racers)[0];
      s.plan.finale = this.spec.finale && this.place === 1 ? this.spec.finale : [other.who.name, mouthOf(s).line(other.who, this.place === 1 ? 'loses' : 'wins')];
      const key = `racing.place.${s.activity.id}`, was = s.eco.num(key);
      this.outcome = this.results(this.place === 1 ? (this.spec.mustWin ? 'You win!' : 'Victory!') : `${ordinal(this.place)} place`, this.place === 1 ? '#ffc94a' : '#8fe3ae',
        was && this.place < was ? `Your best yet, up from ${ordinal(was)}` : was && was < this.place ? `Your best here: ${ordinal(was)}` : this.stunts.cash ? `Includes $${this.stunts.cash} for showing off` : this.place === 1 ? 'The crowd is speechless' : this.spec.duel && this.spec.ratio < 1 && other.at > s.elapsed - 5 ? `${this.spec.bike ? 'Sprint' : 'Boost'} and take shortcuts to beat ${other.who.name}` : `$${this.shownPay(1)} and bragging rights go to the winner`);
      if (!was || this.place < was) s.eco.set(key, this.place);
      if (this.place === 1) { s.ctx.services.audio?.play('cheer', { volume: 0.6 }); const p = s.ctx.services.player.position; s.ctx.services.fx?.burst('confetti', { x: p.x, y: p.y + 3, z: p.z }, { count: 60, radius: 4, scale: 1.5 }); }
    }
    return false;
  }

  private shownPay(place: number) { const m = this.pay(place) + this.stunts.cash; return m + Math.round(m * (this.s.reputation?.payBonus ?? 0)); }

  private results(title: string, color: string, foot: string): Outcome {
    const { t } = this, now = this.s.elapsed;
    const eta = (e: Rival | Me) => e.at < Infinity ? e.at : 'me' in e ? now + (t.length - e.s) / this.avg : this.ladder ? now + Math.max(0.1, this.gap(e.s, t.length)) : now + (e.par * Math.max(0.1, t.length - e.s)) / t.length;
    const lead = eta(this.ranked[0]), clock = (x: number) => { const d = Math.round(x * 10); return `${Math.floor(d / 600)}:${((d % 600) / 10).toFixed(1).padStart(4, '0')}`; };
    return { title, color, foot, aside: this.spec.mustWin ? 'Duel' : `$${this.shownPay(this.place)} prize`,
      rows: this.ranked.map((e, i) => ({ place: ordinal(i + 1), name: 'me' in e ? 'You' : e.who.name, color: 'me' in e ? this.spec.color ?? '#ff6a2b' : e.who.color, me: 'me' in e,
        gap: i === 0 ? clock(lead) : `+${Math.max(0.1, eta(e) - lead).toFixed(1)}s` })) };
  }
}
const PATIENCE = { hothead: 0, drifter: 0.4, steady: 0.6, closer: 1 };
let mouth: Mouth | undefined;
const mouthOf = (s: Session) => (mouth ??= new Mouth(s.ctx.rng('racing:banter')));
const BAKED = new WeakMap<Vehicle, Track>();
const SWEPT = new WeakMap<Track, number>();
function flipped(v: Vehicle) {
  const q = v.object.quaternion;
  return 1 - 2 * (q.x * q.x + q.z * q.z) < 0.5;
}
