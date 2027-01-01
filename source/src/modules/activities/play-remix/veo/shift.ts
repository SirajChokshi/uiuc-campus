import type { XZ } from '../../../../core/data.ts';
import type { GameEvents } from '../../../../core/types.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { footpaths } from '../../footpath.ts';
import type { Markers } from '../../fx.ts';
import { dist, type Path } from '../../graph.ts';
import type { Gauge, GaugePanel, Session } from '../../packs.ts';
import { perform } from '../../packs/encounters/extras.ts';
import { groundAt, type Person } from '../../packs/encounters/stage.ts';
import { cue } from '../../packs/veo/feedback.ts';
import type { Card } from '../../packs/veo/panel.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import { toPath, type Steer } from '../../packs/veo/route.ts';
import { away, segDist } from '../../packs/veo/rules.ts';
import { remount } from '../../play-fix/veo/help.ts';
import { kit, type Step } from '../../plan.ts';
import { clock } from '../../store.ts';
import { AMBER, LEAD, TEAL, VIOLET, type BikeCtx, type BikeKind, type BikeRun, type PilotHint } from './api.ts';
import { hubCredit, legScore, shiftScore, tipped, type Board, type Demand } from './board.ts';
import { Cast, xz } from './cast.ts';
import { PACE, type Campus, type Stop } from './ground.ts';
import { rideTime } from './lanes.ts';
import { cap, FINALE, GOOD, LATE, missed, nth, opener, short, TIPPED, WOBBLE } from './lines.ts';
import { BOOKED, type Offer } from './offer.ts';
import { Scene } from './scene.ts';
import type { QuestSet } from '../../play-world/index.ts';
import { moveTo, Scenery, shelve, spare } from '../../play-world/veo/keep.ts';
import { bikesFor, deal, hostId, seedOf, shiftSet, spotAt, takeHome, takeShift } from '../../play-world/veo/shift.ts';

const GRACE = 25, DROP = 11;
const HUES = [TEAL, AMBER, VIOLET];

export interface Setup { c: Campus; board: Board; n: number; seed: string; kinds: readonly BikeKind[]; forced?: BikeKind; first: Offer[];   later?: Map<number, Offer[]> }
export interface Done { hub: string; booked?: boolean; demand: string; bike: string; t: number; credit: number; skill: number; tip: number; pay: number }


class Bike implements BikeCtx {
  readonly s: Session; readonly ground: Campus; readonly kind: BikeKind; readonly spot; readonly bike: Vehicle; readonly rng: () => number; readonly hue: string;
  phase: BikeCtx['phase'] = 'wait';
  t = 0; saved = 0; along = 0; par = 0; stuck: boolean;
  run!: BikeRun;
  booked: number;
  private way: Path | null = null;
  private offs: (() => void)[] = [];
  private folk: Person[] = [];
  private sh: Shift;
  private aim: number;
  private o: Offer; private set: QuestSet;
  laid = -1;
  readonly scenery: Scenery;

  constructor(sh: Shift, o: Offer, v: Vehicle, i: number, aim: number, set: QuestSet) {
    this.sh = sh; this.s = sh.s; this.ground = sh.c; this.kind = o.kind; this.spot = spotAt(o.spot, v); this.bike = v; this.aim = aim;
    this.o = o; this.set = set; this.scenery = sh.scenery;
    this.hue = HUES[i % 2]; this.stuck = !!o.kind.stuck; this.booked = o.booked ?? -1;
    this.rng = seedOf(sh.setup, o);
  }
  ready(aim: number) {
    if (!this.run.ready || this.laid >= 0 || this.phase === 'over' || this.phase === 'ride') return;
    this.laid = this.aim = this.booked >= 0 && !this.sh.filled[this.booked] ? this.booked : aim;
    this.way = null; void this.route;
    this.run.ready();
  }
  get at() { return xz(this.bike); }
  get title() { return this.booked >= 0 ? `For ${short(this.sh.board.demands[this.booked].stop.name)}` : this.kind.title; }
  get pay() { return this.kind.pay + (this.booked >= 0 ? BOOKED : 0); }
  get blurb() { return this.booked >= 0 ? `Booked for ${short(this.sh.board.demands[this.booked].stop.name)}: +$${BOOKED} if you take it there` : this.kind.blurb; }
  get riding() { return this.s.car === this.bike; }
  get ride() { const r = this.s.ctx.services.vehicles.ride; return this.riding && r ? r : null; }
  get route(): Path { if (!this.way) this.lead(this.aim, this.ground.way(this.at, this.sh.board.demands[this.aim].stop.at)); return this.way!; }
  get goal() { const d = this.sh.board.demands[this.aim].stop; return { at: d.at, name: d.name, setting: d.setting }; }
  lead(i: number, way: Path) { this.aim = i; this.way = way; this.along = way.project(this.at).s; this.par = rideTime(way) * PACE + 3; }

  free() { if (!this.stuck) return; this.stuck = false; if (this.phase === 'offer') this.lock(false); }
  lock(on: boolean) { this.s.ctx.services.vehicles.setLocked?.(this.bike, on, on ? { hidden: true } : undefined); }
  say(text: string, who = LEAD) { this.sh.speak(text, who, true); }
  get nav() { return this.phase === 'ride' ? this.sh.route : null; }
  flash(text: string) { this.sh.flash(text); }
  sound(name: string, volume = 0.7, pitch = 1, there: boolean | XZ = false) {
    const at = there === true ? this.at : there || null;
    this.s.ctx.services.audio?.play(name, { volume, pitch, ...(at ? { at: this.s.ground(at, 1) } : {}) });
  }
  key(what: 'use' | 'boost' | 'bell' | 'hop' | 'brake') {
    const pad = !!this.s.ctx.input.usingPad;
    return { use: pad ? 'X' : 'E', boost: pad ? 'B' : 'Shift', bell: pad ? 'L3' : 'H', hop: pad ? 'A' : 'Space', brake: pad ? 'LT' : 'S' }[what];
  }
  prompt(label: string | (() => string), enabled: () => boolean, run: () => void) {
    const off = this.s.prompt({ label, at: null, priority: 8, enabled: () => this.phase !== 'over' && this.phase !== 'wait' && enabled(), run });
    this.offs.push(off); return off;
  }
  on<K extends keyof GameEvents>(name: K, fn: (e: GameEvents[K]) => void) { this.offs.push(this.s.ctx.events.on(name, fn)); }
  own(fn: () => void) { this.offs.push(fn); }
  person(name: string, at: XZ, o = {}) { const p = this.kind.stuck ? this.sh.cast.add(name, at, { role: 'client', ...o }, this.set, hostId(this.o, name)) : this.sh.cast.add(name, at, { role: 'client', ...o }, this.scenery.open(), `${this.kind.id}@${Math.round(at[0] / 4)},${Math.round(at[1] / 4)}`); this.folk.push(p); return p; }
  dismiss(p: Person) { this.folk = this.folk.filter((q) => q !== p); this.sh.cast.release(p); }
  busy(p: Person) { return this.sh.cast.busy(p); }
  strain(p: Person) { return this.sh.cast.strain(p); }
  soothe(p: Person, points: number) { this.sh.cast.soothe(p, points); }
  act(a: Parameters<BikeCtx['act']>[0], seconds = 1, toward?: XZ) { perform(this.s.ctx, a, seconds, toward ? kit.yawTo(this.s.here, toward) : undefined); }

  private body() { const b = this.bike.body; return this.riding && b?.isValid() && b.isDynamic() && !this.ride?.fallen ? b : null; }
  limit(top: number, dt: number, ease = 9) {
    const b = this.body();
    if (!b || this.bike.speed <= top) return;
    const l = b.linvel(), sp = Math.hypot(l.x, l.z);
    if (sp <= top) return;
    const k = Math.max(top, sp - ease * dt) / sp;
    b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
  }
  push(top: number, dt: number, gain = 4) {
    const b = this.body();
    if (!b || !this.s.ctx.input.held('forward') || this.bike.speed < 2 || this.bike.speed >= top) return;
    const l = b.linvel(), sp = Math.hypot(l.x, l.z) || 1, k = (sp + Math.min(top - this.bike.speed, gain * dt)) / sp;
    b.setLinvel({ x: l.x * k, y: l.y, z: l.z * k }, true);
  }
  beside(k: number, off: number): XZ {
    const q = this.route.sample(k), S = this.s.sites, lane = this.ground.net.lane(q.at, q.dx, q.dz);
    const side = (o: number): XZ => [q.at[0] - q.dz * o, q.at[1] + q.dx * o];
    if (lane) return side(lane);
    const F = footpaths(this.s.ctx, S), y = groundAt(this.s.ctx, q.at[0], q.at[1]);
    const open = (p: XZ) => {
      if (S.solidAt(p[0], p[1]) || S.onRoadway(p) || !S.clearLine(q.at, p) || S.fenced(q.at, p)) return false;
      if (!F.live || dist(p, this.s.here) > 150) return true;
      const py = groundAt(this.s.ctx, p[0], p[1], y);
      return Math.abs(py - y) < 0.4 && !F.touches(p[0], p[1], py, 0.8) && F.sweep(q.at, p, y, py, 0.6) === Infinity;
    };
    return [off, -off, off * 0.6, -off * 0.6].map(side).find(open) ?? q.at;
  }
  around(p: XZ, min: number, max: number) { return this.s.sites.nearby(p, min, max, this.rng() * Math.PI * 2); }
  passed(p: XZ, r: number) { return segDist(p, this.sh.was, this.s.here) < r; }

  end() {
    if (this.phase === 'over') return;
    this.phase = 'over';
    try { this.run?.end?.(); } finally {
      for (const f of this.offs.splice(0).reverse()) f();
      for (const p of this.folk) this.sh.cast.release(p);
    }
  }
}

export class Shift {
  readonly s: Session; readonly c: Campus; readonly board: Board; readonly setup: Setup; readonly rides: Rides; readonly cast: Cast;
  v: Vehicle | null = null;
  route: Steer | null = null;
  nav = { title: 'Veo shift', side: '', note: '' };
  off = false;

  now = 0;
  was: XZ;
  leg = 0;
  at = -1;
  offers: Bike[] = [];
  bike: Bike | null = null;
  aim = 0;
  filled: boolean[];
  done: Done[] = [];
  private scenes: Scene[];
  private staged = new Map<number, Bike[]>();
  readonly scenery: Scenery;
  private far: QuestSet;
  private todo: (() => void)[] = [];
  private ways = new Map<number, Path>();
  private told = new Set<number>();
  private marks: (() => void)[] = [];
  private pops: XZ[] = [];
  private out = 0; private held = 0; private again = 0; private drift = 0; private pinned = 0;
  private flashFor = 0; private flashText = '';
  private panel: GaugePanel = { title: '', gauges: [] };
  private card: Card | null = null;
  private rows: [string, string][] = [];
  private slow = 0;
  private fretted = false;
  private talking = 0;
  private remark = '';
  private mended = 0; private unmend?: () => void;
  private focus = 0;
  private working: Bike | null = null;

  constructor(s: Session, rides: Rides, setup: Setup) {
    this.s = s; this.rides = rides; this.setup = setup; this.c = setup.c; this.board = setup.board;
    this.cast = new Cast(s, rides);
    this.was = s.here;
    this.filled = this.board.demands.map(() => false);
    setup.later ??= deal(setup);
    this.cast.set = takeHome(s.ctx, setup);
    const ways = (this.far = takeShift(s.ctx, setup));
    this.scenery = new Scenery(s.ctx, shiftSet(setup));
    this.scenery.open();
    this.scenes = this.board.demands.map((d) => new Scene(s, this.c, this.cast, d, ways));
    for (const i of this.board.safe) this.todo.push(() => { if (!this.filled[i] && this.open.length > 1) this.prepare(i); });
    this.todo.push(() => { spare(s.ctx, rides, this.cast.set); spare(s.ctx, rides, ways); });
    s.data.veo = this; s.data.shift = this;
    rides.job = () => (this.route && this.v && s.car === this.v ? Object.assign(this.route, this.nav) : null);
    const P = rides.panel, show = P.show.bind(P);
    P.show = (card, dt) => show(card ? { ...card, rows: this.rows.length ? this.rows : undefined } : this.card, dt);
    s.cleanup(() => { rides.job = null; delete (P as { show?: unknown }).show; if (!P.show) P.show = show; this.clear(false); });
    remount(s, () => this.v, () => this.off && !!this.bike);
    s.on('vehicle:fall', (e) => { if (e.vehicle === this.v && e.up && !this.fretted) { this.fretted = true; this.speak(nth(WOBBLE, setup.n)); } });
  }

  get open() { return this.board.demands.map((_, i) => i).filter((i) => !this.filled[i]); }
  get here(): Stop { return this.at < 0 ? this.board.home : this.board.demands[this.at].stop; }
  flash(text: string) { this.flashText = text; this.flashFor = 2.5; this.slow = 0; }
  speak(text: string, who = LEAD, urgent = false) {
    const t = this.s.elapsed, len = Math.min(7, 2.8 + text.length / 18);
    if (urgent) { this.s.hush(); this.talking = t; }
    else if (this.talking - t > 4) return;
    this.talking = Math.max(t, this.talking) + len;
    this.s.say(who, text);
  }

  suggest(from = this.at) { return this.ranked(from)[0]; }
  private ranked(from: number) {
    const rest = this.open.filter((i) => i !== from);
    const plan = this.board.safe.filter((i) => rest.includes(i));
    if (plan.every((i, k) => i === this.board.safe[3 - plan.length + k]) && this.now + this.board.leg(from, plan[0]) + 6 <= this.board.demands[plan[0]]?.due) return plan;
    const eta = (i: number) => this.now + this.board.leg(from, i) + 6;
    const worth = (i: number) => { const d = this.board.demands[i], t = eta(i); return t > d.due ? 400 + t : d.due - t; };
    return rest.sort((a, b) => worth(a) - worth(b));
  }

  private stage(at: number, offers: Offer[]) {
    const aim = this.suggest(at), ctx = this.s.ctx, set = at < 0 ? this.cast.set : this.far;
    const vs = bikesFor(ctx, this.rides, set, this.setup, at < 0 ? this.c.home : this.board.demands[at].stop, offers);
    const bikes = offers.map((o, i) => {
      const b = new Bike(this, o, vs[i], i, aim, set);
      b.lock(true);
      b.run = o.kind.start(b);
      return b;
    });
    this.staged.set(at, bikes);
    return bikes;
  }
  private prepare(at: number) {
    if (this.staged.has(at)) return this.staged.get(at)!;
    return this.stage(at, at < 0 ? this.setup.first : this.setup.later!.get(at)!);
  }
  private discard(at: number) {
    for (const b of this.staged.get(at) ?? []) { b.end(); this.cast.drop(b.bike); }
    this.staged.delete(at);
  }

  beginFetch(step: Step) {
    const { s } = this;
    this.v = null; this.bike = null; this.route = null; this.off = false;
    if (s.car) s.ctx.services.vehicles.exit();
    if (this.open.length < 2) for (const at of [...this.staged.keys()]) if (at !== this.at) this.discard(at);
    this.offers = this.prepare(this.at);
    this.staged.delete(this.at);
    this.offers.forEach((b, i) => {
      if (b.booked >= 0 && this.filled[b.booked]) b.booked = -1;
      this.todo.push(() => b.ready(this.suggest()));
      b.phase = 'offer';
      if (!b.stuck) b.lock(false);
      this.marks.push(s.marker({ id: `veo:offer${i}`, at: () => b.at, kind: 'bike', icon: 'bike', label: `${b.title} · +$${b.pay}`, color: b.hue }));
    });
    const lent = this.rides.lent, mine = this.offers.map((b) => b.bike), others = [...lent].filter((v) => !mine.includes(v));
    lent.clear(); for (const v of [...mine, ...others]) lent.add(v);
    this.focus = 0; this.working = null;
    step.at = this.offers[0].at;
    step.text = this.offers.length > 1 ? 'Pick a Veo to bring back' : `Fetch the Veo ${this.offers[0].spot.where ?? 'nearby'}`;
    const special = this.offers.find((b) => b.run.offer);
    if (!this.leg) {
      if (!s.retried) this.speak(opener(this.board.shape, this.board.demands, this.board.safe, this.board.bold));
      s.ctx.services.player.focusCamera?.(s.ground(step.at), { seconds: 1.2 });
      if (special && this.setup.forced) this.speak(special.run.offer!, LEAD, true);
    } else if (special) this.speak(special.run.offer!, LEAD, true);
    else if (this.remark) this.speak(this.remark, LEAD, true);
    this.remark = '';
    this.slow = 0;
  }

  tickFetch(step: Step) {
    const { s } = this, v = s.car, b = v && this.offers.find((o) => o.bike === v);
    if (b) {
      this.offers = this.offers.filter((o) => o !== b);
      for (const o of this.offers) { o.end(); this.cast.drop(o.bike); }
      this.offers = []; this.unmark();
      this.bike = b; this.v = b.bike; this.card = null;
      cue(s.ctx, 'unlock');
      return true;
    }
    let best = this.focus, d = dist(s.here, this.seek(this.offers[best]).at);
    this.offers.forEach((o, i) => { const e = dist(s.here, this.seek(o).at); if (e < d - 6 || (e < 10 && e < d - 1.5)) { d = e; best = i; } });
    this.focus = best;
    const f = this.offers[best], to = this.seek(f);
    if (dist(step.at, to.at) > 2) step.at = to.at;
    if (f.stuck && to.text && (this.working === f || dist(s.here, to.at) < 14)) { this.working = f; step.text = to.text; }
    else if (this.working) { if (!this.working.stuck) step.text = 'Hop on the Veo'; if (this.working !== f && this.working.stuck) { this.working = null; step.text = 'Pick a Veo to bring back'; } }
    step.progress = v ? 'Get off and take a marked Veo' : `${this.leg + 1} of ${this.board.demands.length}`;
    return false;
  }
  private seek(b: Bike): { at: XZ; text: string; own?: boolean } { return (b.stuck && b.run.seek?.()) || { at: b.at, text: '' }; }
  get seeking() { const b = !this.bike && this.offers[this.focus]; return !!b && !!this.seek(b).own; }

  beginRide(step: Step) {
    const { s } = this, b = this.bike!;
    this.out = this.held = this.drift = this.pinned = 0; this.again = 4;
    this.ways.clear();
    for (const i of this.open) this.ways.set(i, this.c.way(b.at, this.board.demands[i].stop.at));
    this.aim = b.booked >= 0 && !this.filled[b.booked] ? b.booked : this.suggest();
    b.phase = 'ride'; b.t = 0;
    this.point(this.aim, step);
    const open = this.open;
    b.run.mount?.();
    if (b.laid >= 0 && b.laid !== this.aim) b.run.reroute?.();
    const next = this.aim;
    if (open.length > 1) this.todo.push(() => { if (this.bike === b) for (const o of this.prepare(next)) this.todo.push(() => o.ready(this.suggest(next))); });
    if (b.run.brief) this.speak(b.run.brief, LEAD, true);
    s.cleanupStep(s.prompt({ label: 'Park the Veo here', action: 'vehicle', at: null, enabled: () => !!this.bike && b.riding && this.near(13) >= 0, run: () => { const i = this.near(13); if (i >= 0) this.deliver(i); } }));
    if (open.length > 1) s.cleanupStep(s.prompt({ label: () => `Head for ${short(this.board.demands[this.nextAim()].stop.name)}`, at: null, priority: 2,
      enabled: () => !!this.bike && b.riding && b.t < 12 && this.near(20) < 0, run: () => { this.turn(this.nextAim(), step); this.pinned = 10; } }));
    this.slow = 0;
  }
  private nextAim() {
    const { safe, bold } = this.board, o = [...new Set([safe[this.leg], ...bold])].filter((i) => !this.filled[i]);
    return o[(o.indexOf(this.aim) + 1) % o.length];
  }
  private near(r: number) { return this.open.find((i) => dist(this.s.here, this.board.demands[i].stop.at) < r) ?? -1; }
  private unmark() { for (const m of this.marks.splice(0)) m(); }

  private point(i: number, step: Step) {
    const d = this.board.demands[i], way = this.ways.get(i)!;
    this.aim = i; step.at = d.stop.at;
    step.text = this.open.length > 1 ? `Ride it to ${d.stop.name} or another open hub` : `Ride it to the hub at ${d.stop.name}`;
    this.route = { path: way, s: way.project(this.s.here).s, goal: d.stop.at, ...this.nav };
    this.bike!.lead(i, way);
    this.reset();
    this.unmark();
    for (const k of this.open) { const q = this.board.demands[k]; this.marks.push(this.s.marker({ id: k === i ? 'veo:goal' : `veo:hub${k}`, at: q.stop.at, kind: 'bike', icon: 'target', label: `${q.stop.name} · ${q.kind === 'order' ? `${q.who} waiting` : q.kind === 'surge' ? 'surge pricing' : q.event}`, color: this.hue(k) })); }
  }
  private turn(i: number, step: Step) {
    const b = this.bike!;
    for (const k of this.open) this.ways.set(k, this.c.way(b.at, this.board.demands[k].stop.at));
    const spent = b.t;
    this.point(i, step);
    b.par += spent * 0.5;
    this.drift = 0; this.slow = 0;
    b.run.reroute?.();
    this.flash(`To ${short(this.board.demands[i].stop.name)}`);
  }
  private hue(i: number) { return i === this.aim ? TEAL : HUES[1 + (this.open.filter((k) => k !== this.aim).indexOf(i) % 2)]; }

  tickRide(step: Step, dt: number) {
    const { s } = this, b = this.bike;
    if (!b) return true;
    const v = b.bike;
    if (!s.ctx.services.vehicles.all.includes(v)) { s.fail('The Veo is gone'); return false; }
    b.t += dt;
    this.off = s.car !== v;
    if (this.off) {
      if (!this.out) cue(s.ctx, 'warn');
      this.out += dt;
      step.at = b.at; step.progress = `Get back on the Veo · ${Math.max(0, Math.ceil(GRACE - this.out))}s`;
      if (this.out > GRACE) s.fail('You left the Veo behind');
      return false;
    }
    this.out = 0;
    const goal = this.board.demands[this.aim].stop.at;
    step.at = goal;
    const left = this.follow(step, goal, dt);
    const q = b.route.project(s.here, b.along - 30, b.along + 120);
    if (q.d < 40) b.along = q.s;
    const i = this.near(DROP);
    step.progress = i >= 0 ? 'Stop to park' : away(left);
    const j = i >= 0 ? i : dist(s.here, goal) < 20 && b.t > 5 ? this.aim : -1;
    this.held = j >= 0 && Math.abs(v.speed) < 3 ? this.held + dt : 0;
    if (this.held > (i < 0 ? 2 : i === this.aim ? 0.4 : 1.2)) { this.deliver(j); return true; }
    return false;
  }

  private follow(step: Step, goal: XZ, dt: number) {
    const { s } = this, r = this.route!, q = r.path.project(s.here, r.s - 30, r.s + 120);
    this.again -= dt; this.pinned -= dt;
    if (q.d < 40) r.s = q.s;
    if (q.d > 14 && this.pinned <= 0) {
      const start = this.ways.get(this.aim)!.points[0].at, gained = (i: number) => { const g = this.board.demands[i].stop.at; return dist(start, g) - dist(s.here, g); };
      const mine = this.ways.get(this.aim)!.project(s.here).d;
      const other = mine < 12 ? undefined : this.open.find((i) => i !== this.aim && (this.ways.get(i)!.project(s.here).d < 8 || dist(s.here, this.board.demands[i].stop.at) < 40 || (gained(i) > 35 && gained(i) > gained(this.aim) + 40)));
      this.drift = other === undefined ? 0 : this.drift + dt;
      if (other !== undefined && this.drift > 1.5) { this.turn(other, step); return this.route!.path.length; }
    } else this.drift = 0;
    if (q.d > 18 && this.again <= 0 && !this.drift) {
      this.again = 4; this.reset();
      this.route = { ...r, path: this.c.way(s.here, goal), s: 0 };
    } else this.mend();
    return q.d > 40 ? dist(s.here, goal) : Math.max(0, this.route!.path.length - this.route!.s);
  }
  private reset() { this.unmend?.(); this.unmend = undefined; this.mended = 0; }
  private mend() {
    const r = this.route;
    if (!r || this.unmend || this.mended >= r.path.length) return;
    const old = r.path, k = this.mended ? r.s + 15 : r.s, span = 110;
    if (k > old.length - 10) { this.mended = Infinity; return; }
    const a = old.sample(k).at, b = old.points[old.points.length - 1].at, head = old.points.filter((_, i) => old.s[i] < k - 0.5).map((q) => q.at);
    this.mended = k + span;
    let ready = false;
    const stop = footpaths(this.s.ctx, this.s.sites).later(a, b, 0, span, (pts) => {
      ready = true; this.unmend = undefined;
      if (this.route !== r || r.path !== old || pts.length < 2) return;
      const bent = toPath([...head, ...pts]);
      if (bent.length > old.length * 1.3 + 25) return;
      r.path = bent; r.s = bent.project(this.s.here, Math.max(0, r.s - 30), r.s + 60).s;
    }, { line: [a, ...old.points.filter((_, i) => old.s[i] > k + 0.5).map((q) => q.at)] });
    if (!ready) this.unmend = stop;
  }

  private deliver(i: number) {
    const { s } = this, b = this.bike;
    if (!b) return;
    const d = this.board.demands[i], credit = hubCredit(d, this.now), raw = b.run.score(), skill = Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0;
    const booked = b.booked === i, tip = tipped(d, this.now) ? d.tip : 0, pay = Math.round((b.kind.pay * skill) / 5) * 5 + (booked ? BOOKED : 0);
    this.done.push({ hub: d.stop.name, booked, demand: d.kind, bike: b.kind.id, t: Math.round(this.now), credit, skill, tip, pay });
    s.bonus += tip + pay;
    const remark = b.run.finish?.(skill);
    b.end();
    moveTo(s.ctx, b.bike, this.far);
    shelve(s.ctx, this.rides, s, b.bike);
    this.filled[i] = true; this.at = i; this.leg++;
    this.bike = this.v = this.route = null; this.off = false;
    this.reset(); this.unmark();
    this.scenes[i].served(credit > 0.8, this.now);
    const score = (s.score = shiftScore(this.done.map((x) => legScore(x.credit, x.skill))));
    const onTime = this.done.filter((x) => x.credit >= 0.95).length;
    s.note = `${onTime} of ${this.done.length} hubs on time`;
    if (this.open.length) {
      cue(s.ctx, tip > 5 ? 'streak' : 'parked'); this.pops.push(d.stop.at);
      const n = this.setup.n + this.leg;
      this.remark = remark && (skill < 0.8 || credit > 0.8) ? remark : credit < 0.8 ? nth(LATE, n) : tip > 5 ? nth(TIPPED, n) : nth(GOOD, n);
      if (tip + pay) s.hud.toast(`${short(d.stop.name)} stocked · +$${tip + pay}`, 2.5);
    } else s.plan.finale = [LEAD, nth(score >= 0.8 ? FINALE.gold : score >= 0.5 ? FINALE.silver : FINALE.bronze, this.setup.n)];
  }

  update(dt: number) {
    const { s } = this;
    const b = this.bike ?? this.offers[this.focus];
    let rate = 1;
    if (b && b.kind.extra > 0 && b.saved < b.kind.extra * 0.7 && (this.bike || (b.stuck && dist(s.here, b.at) < 25))) { rate = this.bike ? 0.75 : 0.4; b.saved += dt * (1 - rate); }
    this.now += dt * rate;
    this.flashFor -= dt;
    this.todo.shift()?.();
    for (const o of this.offers) o.run.tick?.(dt);
    for (const l of this.staged.values()) for (const o of l) o.run.tick?.(dt);
    this.bike?.run.tick?.(dt);
    this.board.demands.forEach((d, i) => {
      if (this.filled[i]) return;
      this.scenes[i].update(this.now, dt);
      if (this.now > d.due && !this.told.has(i)) {
        this.told.add(i);
        if (d.kind === 'rush') s.ctx.services.audio?.play('bell', { volume: 0.5 }); else cue(s.ctx, 'warn');
        this.speak(missed(d));
      }
    });
    this.cast.update(dt);
    this.scenery.update(dt);
    this.was = [s.here[0], s.here[1]];
    if ((this.slow -= dt) <= 0) { this.slow = 0.1; this.show(); }
  }

  private status(d: Demand) {
    const t = this.now;
    const extra = this.bike && this.board.demands[this.bike.booked] === d ? BOOKED : 0;
    if (d.tip > 5 && t < d.from) return `surge in ${clock(Math.ceil(d.from - t))}`;
    if (d.tip > 5 && t <= d.until) return `+$${d.tip + extra} · ${clock(Math.ceil(d.until - t))}`;
    const left = t <= d.due ? clock(Math.ceil(d.due - t)) : 'late';
    return extra ? `+$${extra} · ${left}` : left;
  }

  private show() {
    const { s } = this, all = this.board.demands.length, tag = `${Math.min(all, this.leg + 1)} of ${all}`;
    const b = this.bike ?? this.offers[this.focus];
    const m = b && (this.bike || (b.stuck || b.kind.stuck) && dist(s.here, this.seek(b).at) < 30) ? b.run.meter?.() : null;
    const gauges: Gauge[] = [];
    const set = (i: number, name: string, value: number) => { const g = this.panel.gauges[i] ?? { name, value }; g.name = name; g.value = Math.max(0, Math.min(1, value)); gauges.push(g); };
    if (this.bike) {
      const d = this.board.demands[this.aim];
      this.rows = this.open.length > 1 ? this.open.map((i) => [`${i === this.aim ? '▸ ' : ''}${short(this.board.demands[i].stop.name)}`, this.status(this.board.demands[i])]) : [];
      this.nav = { title: this.flashFor > 0 ? this.flashText : this.bike.kind.group === 'plain' ? 'Veo shift' : this.bike.kind.title, side: `Bike ${tag}`, note: this.open.length > 1 ? (this.now <= d.due ? `Before ${d.event}` : 'Late, but still needed') : `To ${short(d.stop.name)} · ${this.status(d)}` };
      this.panel.title = short(d.stop.name); this.panel.aside = this.status(d);
      set(0, d.kind === 'order' ? `${d.who}’s patience` : d.kind === 'surge' ? 'Demand' : 'Before the rush', 1 - this.now / d.due);
      if (m) set(1, m.name, m.value);
      this.panel.line = this.off ? 'Get back on the Veo' : m?.line ?? `Arrive before ${d.event}`;
      this.panel.note = m?.aside ?? '';
    } else if (this.offers.length) {
      this.rows = [];
      this.card = { eyebrow: this.flashFor > 0 ? this.flashText : 'Pick a Veo', big: tag, side: clock(this.now), rows: this.offers.map((o, i) => [`${i === this.focus ? '▸ ' : ''}${o.title}`, `+$${o.pay} · ${away(dist(s.here, o.at))}`]), foot: (b!.stuck && b!.run.seek?.()?.text) || b!.blurb };
      const hubs = [...this.open].sort((p, q) => this.board.demands[p].due - this.board.demands[q].due);
      if (m) { this.panel.title = b!.kind.title; this.panel.aside = m.aside ?? ''; set(0, m.name, m.value); this.panel.line = m.line ?? ''; this.panel.note = ''; }
      else {
        this.panel.title = 'Hubs waiting'; this.panel.aside = '';
        hubs.forEach((i, k) => { const d = this.board.demands[i]; set(k, short(d.stop.name), 1 - this.now / d.due); });
        const d = this.board.demands[hubs[0]], lure = hubs.map((i) => this.board.demands[i]).find((q) => q.tip > 5 && this.now <= q.until);
        this.panel.line = this.now <= d.due ? `${cap(d.event)} at ${short(d.stop.name)} in ${clock(d.due - this.now)}` : `${short(d.stop.name)} is overdue`;
        this.panel.note = lure ? `${short(lure.stop.name)}: ${this.status(lure)}` : '';
      }
    }
    this.panel.gauges = gauges;
    s.gauges = gauges.length ? this.panel : null;
  }

  draw(fx: Markers) {
    const { s } = this;
    for (const p of this.pops.splice(0)) { const g = s.ground(p); fx.burst(g.x, g.y, g.z, s.color); }
    for (const o of this.offers) {
      const { at: [x, z], own } = this.seek(o);
      if (own) {   }
      else if (dist(s.here, [x, z]) < 60) fx.cue(x, z, o.hue, o.kind.icon); else fx.beacon(x, z, 2, o.hue, o.kind.icon);
      o.run.draw?.(fx);
    }
    const b = this.bike;
    if (!b) return;
    b.run.draw?.(fx);
    if (this.off) { fx.cue(b.at[0], b.at[1], s.color, 'bike_race'); return; }
    for (const i of this.open) { const d = this.board.demands[i]; fx.beacon(d.stop.at[0], d.stop.at[1], i === this.aim ? 5 : 4, this.hue(i), d.kind === 'order' ? 'intro' : d.kind === 'surge' ? 'bolt' : 'bike_race'); }
  }

  hint(): PilotHint | null { return (this.bike ?? this.offers[this.focus])?.run.pilot?.() ?? null; }
  choose(i: number) { if (this.bike && !this.filled[i] && i !== this.aim) { this.turn(i, this.s.step); this.pinned = 30; } }

  state() {
    return {
      shape: this.board.shape, now: Math.round(this.now), leg: this.leg, aim: this.aim, safe: this.board.safe, bold: this.board.bold, score: this.s.score, bonus: this.s.bonus, people: this.cast.count,
      hubs: this.board.demands.map((d, i) => ({ name: d.stop.name, kind: d.kind, due: d.due, from: d.from, until: d.until, tip: d.tip, filled: this.filled[i], waiting: this.scenes[i].people.length })),
      offers: this.offers.map((o) => ({ id: o.kind.id, stuck: o.stuck, at: o.at, booked: o.booked })), riding: this.bike?.kind.id ?? null, done: this.done,
    };
  }

  clear(_won: boolean) {
    this.reset(); this.unmark();
    if (this.bike) moveTo(this.s.ctx, this.bike.bike, this.far);
    for (const o of [...this.offers, ...[...this.staged.values()].flat(), ...(this.bike ? [this.bike] : [])]) o.end();
    this.offers = []; this.staged.clear(); this.bike = this.working = null; this.todo = [];
    this.scenery.leave();
    this.s.gauges = null;
    this.cast.clear();
  }
}
