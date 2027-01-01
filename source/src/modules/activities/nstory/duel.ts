import { about, storyLook, storyWho } from './persona.ts';
import { storyStepAllowed } from '../peaceful-story/gate.ts';
import { expectOn } from '../play-world/story/plan.ts';
import type { XZ } from '../../../core/data.ts';
import type { Markers } from '../fx.ts';
import { dist, type Path } from '../graph.ts';
import type { GaugePanel, Session } from '../packs.ts';
import { CHIP_CAR, parseLine, type Line } from '../packs/story/cast.ts';
import { Driver, pos } from '../packs/story/driver.ts';
import type { EnRoute, Wayside } from '../packs/story/enroute.ts';
import { drivers } from '../packs/story/hooks.ts';
import { drivePar } from '../packs/story/pacing.ts';
import { clamp, smooth, toPath, turnsOf, type Turn } from '../packs/story/rules.ts';
import type { Goal, Stage } from '../packs/story/stage.ts';
import type { Step } from '../plan.ts';
import { Clearway, sweepCourse } from '../play-finale/clearway.ts';
import { Grit } from '../play-finale/pace.ts';
import { shareRoad } from '../play-finale/road.ts';
import { isCarRoad } from '../sites.ts';

export interface Rivalry {
  joins?: boolean;
  stall: string;
  open?: Line; passed: Line; lost: Line; push: Line; won: Line; beaten: Line;
}

export const RIVALRIES: Record<string, Rivalry> = {
  'Buying time': {
    stall: 'Chip flustered',
    open: 'Text from Chip: Out of my way! That table is synergy-critical.',
    passed: 'Junie: We passed Chip! Gerald, you beautiful machine!',
    lost: 'Arlo: Chip’s back in front. I’m revising my projections.',
    push: 'Text from Chip: Activating premium acceleration!',
    won: 'Text from Chip: Beaten by a hatchback with a name. Unbelievable.',
    beaten: 'Arlo: Chip got there first. Good thing Bea’s still talking.',
  },
  'Confetti run': {
    joins: true, stall: 'Chip distracted',
    passed: about('chip', 'Sal: We just overtook a {woman|man} with heated seats.'),
    lost: about('chip', 'Arlo: {He}’s back in front. That SUV has shareholders.'),
    push: 'Text from Chip: Sport mode! No hard feelings!',
    won: 'Text from Chip: You win! I’d like to invest in Gerald.',
    beaten: 'Text from Chip: First! I saved you the best spot.',
  },
};

const HEAD = 30, STALL = 3, PUSH = 3, PRIZE = 40, FINAL = 0.7, TOP = 34;

export class Pace {
  cruise = 18;
  edge = 0;
  stalled = 0;
  pushing = 0;
  t = 0;
  readonly grit = new Grit();
  private of: number;
  private floor: number;
  constructor(of: number, floor = 14) { this.of = Math.max(1, of); this.floor = floor; }

  learn(dt: number, speed: number, clear: boolean, share: number) {
    this.t += dt; this.stalled -= dt; this.pushing -= dt;
    if (!clear || this.t < 2.5 || speed < 8) return;
    const rate = speed > this.cruise ? (share > FINAL ? 0.25 : 0.9) : share > FINAL ? 0 : 0.2;
    this.cruise = clamp(this.cruise + (speed - this.cruise) * Math.min(1, rate * dt), this.floor, 32);
  }
  count(of: number) { this.of = Math.max(1, of); }
  hit() { this.edge++; this.grit.trim(); this.stalled = STALL; this.pushing = 0; }

  want(share: number) {
    const k = Math.min(1, this.edge / this.of + clamp((this.cruise - 22) / 8, 0, 0.8)), late = clamp((share - 0.25) / 0.6, 0, 1);
    const g = this.grit.hold(30 - 22 * late - (10 + 32 * late) * k);
    return Math.abs(g) < 12 ? (g < 0 ? -12 : 12) : g;
  }

  speed(gap: number, share: number, mine: number) {
    const c = this.cruise, err = this.want(share) - gap;
    if (this.t < 8 && gap < 10) return clamp(Math.max(c * 1.5, mine + 8), this.floor, TOP);
    let v = clamp(c + err * 0.3, Math.max(this.floor * 0.85, c * this.grit.slack), c * (share > FINAL && err < 40 ? 1.12 : 1.4));
    if (this.pushing > 0 && gap < 25) v = Math.max(v, c * 1.2);
    if (this.stalled > 0 && gap > this.want(share) - 15) v = Math.min(v, Math.max(8, Math.min(c, Math.max(mine, c * 0.7)) * (this.grit.spent ? 0.85 : 0.65)));
    if (err > 0 && this.stalled <= 0) v = Math.max(v, this.floor);
    return clamp(this.grit.defend(v, gap, this.want(share)), 8, TOP);
  }
}

export function standing(gap: number, pace: number) {
  const s = (Math.abs(gap) / Math.max(12, pace)).toFixed(1);
  return Math.abs(gap) < 5 ? 'Neck and neck with Chip' : gap > 0 ? `Chip leads by ${s} s` : `You lead by ${s} s`;
}

export function lineFrom(me: XZ, route: Path): Path {
  const [dx, dz] = heading(route, 0, 20), o = route.sample(0).at, back = (o[0] - me[0]) * dx + (o[1] - me[1]) * dz;
  return back > 3 ? toPath([[o[0] - dx * back, o[1] - dz * back], ...route.points.map((q) => q.at)]) : route;
}

export function courseFor(route: Path, from: XZ | null, on: XZ[]): Path {
  const pts: XZ[] = from ? [from] : [];
  for (let s = from ? route.project(from).s + 10 : 0; s < route.length - 4; s += 8) pts.push(route.sample(s).at);
  return toPath([...pts, route.sample(route.length).at, ...on]);
}

function heading(p: Path, a: number, b: number): XZ { const m = p.sample(a).at, n = p.sample(b).at, d = dist(m, n) || 1; return [(n[0] - m[0]) / d, (n[1] - m[1]) / d]; }

function runOut(st: Stage, route: Path, far: number): XZ[] {
  const L = route.length, end = route.sample(L).at, [dx, dz] = heading(route, L - 30, L - 8);
  for (const o of [0, 0.6, -0.6, 1.3, -1.3]) {
    const ux = dx * Math.cos(o) - dz * Math.sin(o), uz = dx * Math.sin(o) + dz * Math.cos(o);
    const h = st.ctx.geo.nearestRoad(end[0] + ux * far, end[1] + uz * far, 25, isCarRoad);
    if (!h || dist([h.x, h.z], end) < far * 0.6) continue;
    const r = st.route(end, [h.x, h.z]), [rx, rz] = heading(r, 0, 15);
    if (r.length < far * 1.6 && rx * dx + rz * dz > 0.5) return r.points.slice(1).map((q) => q.at);
  }
  return [];
}

function inLane(st: Stage, route: Path, s: number) {
  const q = route.sample(s), h = st.ctx.geo.nearestRoad(q.at[0], q.at[1], 8, isCarRoad);
  const w = h?.road.width ?? 10, o = h?.road.oneway ? Math.min(2.5, w / 8) : Math.min(4, w / 4), c: XZ = h ? [h.x, h.z] : q.at;
  return { at: [c[0] - q.dz * o, c[1] + q.dx * o] as XZ, yaw: Math.atan2(-q.dx, -q.dz) };
}

function lay(st: Stage, route: Path, r: Rivalry, from: XZ) {
  const p = courseFor(route, from, runOut(st, route, r.joins ? 30 : 90)), t = drivers(st.ctx);
  return t?.race && t.driver ? p : smooth(p, (at, dx, dz) => { const h = st.ctx.geo.nearestRoad(at[0], at[1], 8, isCarRoad); return h ? (h.x - at[0]) * -dz + (h.z - at[1]) * dx + (h.road.oneway ? 0 : 1.5) : 0; });
}

function takeOver(st: Stage, path: Path): Driver {
  const f = st.followers[0];
  st.parkFollowers();
  const d = new Driver(st.ctx, f.car, path, 0);
  st.drivers.push(d);
  return d;
}

function redraw(st: Stage, old: Driver, path: Path) {
  old.park();
  const d = new Driver(st.ctx, old.car, path, 0);
  d.car.indicator = null; d.skill = 0.9; d.yieldTo = () => st.s.here;
  st.drivers = st.drivers.map((q) => (q === old ? d : q));
  return d;
}

function stageRival(st: Stage, from: XZ, to: XZ, now: boolean) {
  const f = st.followers[0];
  if (st.s.data.rival || (!now && f && st.sees(pos(f.car), 220))) return;
  const route = lineFrom(from, st.route(from, to));
  if (route.length < 300) return;
  const spot = inLane(st, route, HEAD);
  if (!now && st.sees(spot.at, 220)) return;
  if (!st.world) st.ctx.services.traffic?.clear?.(spot.at[0], spot.at[1], 20);
  else if (f) st.world.clear({ traffic: 0, buses: false }, { at: spot.at, r: 20 });
  const stub = courseFor(route, spot.at, []);
  let d: Driver | null;
  if (f) {
    st.followers[0].stop();
    f.car.place(spot.at[0], st.ctx.services.world?.groundY(spot.at[0], spot.at[1]) ?? f.car.position.y, spot.at[1], spot.yaw, 0);
    d = takeOver(st, stub);
  } else d = st.driver(CHIP_CAR, stub, 0);
  if (!d) return;
  const C = st.ctx.services.characters, chip = st.get('chip');
  C?.setDriver?.(d.car, chip ? storyLook(chip, C) : storyWho('chip', C).look);
  d.car.indicator = 'hazard';
  st.s.data.rival = d;
}

export class Duel {
  d: Driver;
  readonly pace: Pace;
  over: '' | 'won' | 'lost' = '';
  me = 0;
  him = 0;
  private st: Stage;
  private r: Rivalry;
  private route: Path;
  private turns: Turn[];
  private way: EnRoute | null;
  private panel: GaugePanel;
  private pushed = false;
  private led = false;
  private side = 0;
  private called = -9;
  private said = new Set<string>();
  private owed: { l: Line; until: number } | null = null;
  private stuck = 0;
  private sweep = 0;
  private shown = 0;
  private lane: Clearway;

  static begin(st: Stage, r: Rivalry, route: Path, way: EnRoute | null): Duel | null {
    let d = st.s.data.rival as Driver | undefined;
    st.s.data.rival = undefined;
    const fits = (at: XZ) => st.d(at) < 60 || (st.d(at) < 120 && route.project(at).d < 20);
    if (d && (route.length < 300 || !fits(d.at))) { if (st.get('chip')?.seat?.car === d.car) st.exit('chip'); st.dismiss(d); d = undefined; }
    if (route.length < 300 || !st.car) return null;
    const f = st.followers[0];
    if (!d && f && st.d(pos(f.car)) < 60) d = takeOver(st, courseFor(route, pos(f.car), []));
    if (!d) { stageRival(st, st.here, route.sample(route.length).at, true); d = st.s.data.rival; st.s.data.rival = undefined; }
    if (!d) return null;
    d = redraw(st, d, lay(st, route, r, d.at));
    if (r.joins) { const p = st.get('chip'); if (p?.seat?.car !== d.car) { if (p) st.exit('chip'); st.cast(storyWho('chip', st.ctx.services.characters), d.at).board(d.car, 0); } }
    return new Duel(st, r, d, route, way);
  }

  private constructor(st: Stage, r: Rivalry, d: Driver, route: Path, way: EnRoute | null) {
    this.st = st; this.r = r; this.d = d; this.route = route; this.way = way; this.turns = turnsOf(route);
    this.pace = new Pace(way?.total ?? 3, clamp((route.length / drivePar(route)) * 0.75, 12, 14.5));
    this.him = this.place(d.at, 0);
    if (way) shareRoad(st, way, () => this.d);
    this.panel = { title: 'Race Chip', aside: '', gauges: [{ name: 'Your edge', value: 0.5 }], line: '' };
    st.s.gauges = this.panel;
    st.s.cleanupStep(st.s.marker({ id: 'story-rival', at: () => this.d.at, kind: 'rival', label: 'Chip', color: '#5aa9f0', icon: 'car' }));
    st.s.data.duel = this;
    const tr = st.world ? st.world.quiet(route, 0.12) : st.ctx.services.traffic;
    if (tr && tr.density > 0.12) { const was = tr.density; tr.density = 0.12; st.s.cleanupStep(() => { if (tr.density === 0.12) tr.density = was; }); }
    this.lane = new Clearway(st, route);
    this.open(true);
    d.want = this.pace.speed(this.gap, 0, 0);
    if (r.open) st.carry([r.open]);
    st.s.hud.toast(r.joins ? 'Chip challenges you to a race!' : about('chip', 'Chip’s white SUV is up ahead. Beat {him} there!'), 3);
    st.sound('horn_double', 0.9, d.at);
    st.feel(0.25);
    this.show();
  }

  get gap() { return this.him - this.me; }

  private place(p: XZ, was: number) {
    const L = this.route.length;
    let q = this.route.project(p, Math.max(0, was - 50), was + 140);
    if (q.d > 35) { const all = this.route.project(p); if (all.d < 20) q = all; }
    if (q.d > 35) return Math.max(0, Math.min(L, L - dist(p, this.route.sample(L).at) * 1.2));
    if (q.s < 1) { const [dx, dz] = heading(this.route, 0, 20), o = this.route.sample(0).at; return Math.min(q.s, (p[0] - o[0]) * dx + (p[1] - o[1]) * dz); }
    return q.s;
  }

  private tell(k: 'passed' | 'lost' | 'push') {
    if (this.said.has(k)) return;
    this.said.add(k);
    const l = this.r[k], who = parseLine(l)[0];
    if (!/text/i.test(who) && !this.st.set.people.get(who)?.seat) return;
    if (k === 'passed') this.st.carry([l]); else this.owed = { l, until: this.pace.t + 4 };
  }

  private show() {
    const g = this.gap, p = this.panel;
    p.aside = g > 0 ? '2nd of 2' : '1st of 2';
    p.gauges[0].value = clamp(0.5 - g / 100, 0.04, 1);
    p.line = this.over === 'lost' ? 'Chip finished first. Keep going!' : this.pace.stalled > 0 ? `${this.r.stall}!` : this.pace.pushing > 0 ? 'Chip is pushing hard!' : standing(g, this.pace.cruise);
    if (this.way) p.note = `${this.way.own.gauges[0].name} ${this.way.got}/${this.way.scored} · each one slows Chip`;
  }

  tick(dt: number) {
    const st = this.st, d = this.d, L = this.route.length, pace = this.pace;
    if (this.over) return;
    this.me = Math.max(0, this.place(st.here, this.me));
    this.him = this.place(d.at, Math.max(0, this.him));
    const mine = Math.abs(st.car?.speed ?? 0), share = Math.max(this.me, this.him) / L, gap = this.gap;
    pace.learn(dt, mine, !this.turns.some((t) => this.me > t.s - 50 && this.me < t.s + 70), share);
    if (this.way) pace.count(this.way.scored);
    if (this.way && this.way.got > pace.edge) {
      pace.hit();
      st.sound('brake_squeal', 0.6, d.at);
      st.burst(d.at, this.r.joins ? 30 : 0);
    }
    if (!this.pushed && share > 0.45 && share < 0.65 && pace.stalled <= 0 && gap < 15) {
      this.pushed = true; pace.pushing = PUSH; this.tell('push');
      st.sound('boost_surge', 0.8, d.at); st.feel(0.2);
    }
    pace.grit.watch(dt, gap, mine);
    d.want = pace.speed(gap, share, mine);
    if (gap > 0) pace.grit.spend(dt, d.want, pace.cruise);
    const g = pace.grit;
    if (this.lane.tick(dt, d, this.him, g.firm || (g.lost > 3 && mine < 5), g.firm ? pace.want(share) - gap : 0)) this.skipOn();
    this.unstick(dt);
    if ((this.sweep -= dt) <= 0) { this.sweep = 1; this.open(false); }

    const side = gap > 6 ? 1 : gap < -6 ? -1 : this.side;
    if (side !== this.side) {
      if (this.side && st.d(d.at) < 15) st.sound('whoosh_car', 0.7, d.at);
      if (side < 0 && this.led) {
        if (pace.t - this.called > 4) { this.called = pace.t; st.s.hud.toast('You take the lead!', 1.6); st.sound('checkpoint', 0.5); st.accent(0.7); st.feel(0.3); }
        this.tell('passed');
      } else if (side > 0 && this.said.has('passed')) {
        if (pace.t - this.called > 4) { this.called = pace.t; st.s.hud.toast('Chip passes you!', 1.6); st.sound('back', 0.6, undefined, 0.8); }
        this.tell('lost');
      }
      if (side > 0) this.led = true;
      this.side = side;
    }
    if (this.owed && (!st.busy || pace.t > this.owed.until)) { if (!st.busy) st.chat([this.owed.l]); this.owed = null; }

    if (this.him > L - 10 || (d.done && this.him > L - 40)) {
      this.over = 'lost';
      st.sound('error', 0.4); st.feel(0.3);
      st.s.hud.toast('Chip got there first!', 2.5);
      st.carry([this.r.beaten]);
      this.settle();
    }
    if ((this.shown -= dt) <= 0 || this.over) { this.shown = 0.2; this.show(); }
  }

  private open(all: boolean) {
    const st = this.st, L = this.route.length, from = Math.max(this.me, this.him);
    if (st.world) return;
    for (let s = from + 40; s < (all ? L : Math.min(L, from + 320)); s += 60) {
      const q = this.route.sample(s);
      if ([[0, 0], [30, 0], [-30, 0], [0, 30], [0, -30]].every(([a, b]) => !st.sees([q.at[0] + q.dx * a - q.dz * b, q.at[1] + q.dz * a + q.dx * b], 300))) st.ctx.services.traffic?.clear?.(q.at[0], q.at[1], 30);
    }
  }

  private skipOn() {
    const st = this.st, d = this.d, L = this.route.length;
    const s = Math.min(L - 60, Math.max(this.him + 40, this.me + this.pace.want(this.me / L)));
    if (s < this.him + 15) return;
    const spot = inLane(st, this.route, s);
    if (st.sees(spot.at, 220)) return;
    st.ctx.services.traffic?.clear?.(spot.at[0], spot.at[1], 30);
    if (st.ctx.services.vehicles.near(spot.at[0], spot.at[1], 6).length) return;
    const want = d.want;
    d.park();
    d.car.place(spot.at[0], st.ctx.services.world?.groundY(spot.at[0], spot.at[1]) ?? d.car.position.y, spot.at[1], spot.yaw, 0);
    this.d = redraw(st, d, lay(st, this.route, this.r, spot.at));
    this.d.want = want; this.d.v = want;
    this.him = s;
  }

  private unstick(dt: number) {
    const st = this.st, d = this.d, gap = this.gap;
    this.stuck = d.want > 8 && d.v < 2 ? this.stuck + dt : 0;
    if ((this.stuck < 3 && gap > -90) || gap > 0 || st.sees(d.at, 200)) return;
    const s = this.me - 45;
    if (s < this.him + 15 || s > this.route.length - 120) return;
    const spot = inLane(st, this.route, s);
    if (st.sees(spot.at, 200) || st.ctx.services.vehicles.near(spot.at[0], spot.at[1], 6).length) return;
    this.stuck = 0;
    const y = st.ctx.services.world?.groundY(spot.at[0], spot.at[1]) ?? d.car.position.y;
    const want = d.want;
    d.park();
    d.car.place(spot.at[0], y, spot.at[1], spot.yaw, 0);
    this.d = redraw(st, d, lay(st, this.route, this.r, spot.at));
    this.d.want = want; this.d.v = want;
    this.him = s;
  }

  private settle() {
    const st = this.st, d = this.d, joins = !!this.r.joins;
    d.want = joins ? 16 : 20;
    if (!joins) d.leaving = true;
    let t = 0;
    st.set.movers.add((dt) => {
      if (!st.s.live || !st.drivers.includes(d)) return false;
      t += dt;
      if (joins) {
        this.him = Math.max(this.him, this.route.project(d.at, Math.max(0, this.him - 40)).s);
        const left = this.route.length - this.him;
        if (left < 30) d.want = 7;
        if (left < 12 && d.v < 4 && st.d(d.at) > 7) { d.park(); return false; }
      }
      if ((d.done && t > 0.5) || (t > 2 && d.remaining < 14 && d.v < 2) || t > 14) { d.park(); return false; }
    });
  }

  finish() {
    const st = this.st, won = !this.over;
    st.rate(won ? 1 : 0.4, 1.5);
    if (!st.s.note) st.s.note = won ? 'Outraced Chip' : 'Chip got there first';
    if (!won) return;
    this.over = 'won';
    st.s.bonus += PRIZE;
    st.s.hud.toast(`You beat Chip! +$${PRIZE}`, 3);
    st.carry([this.r.won]);
    this.settle();
  }

  aim(goal: Goal): Goal {
    const gap = this.gap, p = goal.path;
    if (this.over || !p || goal.mode !== 'drive' || gap < -8 || gap > 55) return goal;
    const q = p.project(this.d.at), m = p.sample(q.s), side = (this.d.at[0] - m.at[0]) * -m.dz + (this.d.at[1] - m.at[1]) * m.dx;
    const h = this.st.ctx.geo.nearestRoad(m.at[0], m.at[1], 8, isCarRoad), half = (h?.road.width ?? 10) / 2 - 1.4;
    const mid = h ? (h.x - m.at[0]) * -m.dz + (h.z - m.at[1]) * m.dx : 0;
    const by = [side - 3.3, side + 3.3].filter((o) => Math.abs(o - mid) <= half + 0.3).sort((a, b) => Math.abs(a - (goal.lane ?? mid + 1.8)) - Math.abs(b - (goal.lane ?? mid + 1.8)))[0];
    const bend = this.turns.some((t) => Math.abs(t.s - this.me) < 30);
    const passing = gap < 8 || (!bend && (this.pace.want(this.me / this.route.length) < 0 || this.pace.stalled > 0 || (goal.lane !== undefined && gap < 30)));
    if (by !== undefined && passing) return { ...goal, lane: goal.lane !== undefined && Math.abs(goal.lane - side) > 3.2 ? goal.lane : by, wide: true } as Goal;
    if (gap < 0) return goal;
    return { ...goal, lane: side, wide: true, cap: Math.max(6, this.d.v + (gap - 16) * 0.5) } as Goal;
  }

  draw(fx: Markers) {
    const c = this.d.car, far = this.st.d(this.d.at);
    if (this.over || far > 350) return;
    const size = clamp(far * 0.026, 0.55, 3);
    fx.icon('street_race', c.position.x, c.position.y + c.size.y + 0.7 + size, c.position.z, size);
  }
}

type Drive = { way?: Wayside; to: { lane: XZ } };
const races = new WeakMap<object, Drive>();

export function layOut(st: Stage, route: Path, way: EnRoute | null) { st.s.data.laid = { route, way }; }

export function raced(c: Drive, step: Step): Step {
  const sc = step.script;
  if (!sc) return step;
  const { enter, tick, draw, exit } = sc, r = c.way && RIVALRIES[c.way.title];
  const stage = (s: Session) => s.data.story as Stage;
  if (!r) {
    let next: Drive | undefined, wait = 0, tries = 0;
    sc.enter = (s) => { enter?.(s); const all = s.plan?.steps ?? []; next = races.get(all[all.indexOf(step) + 1]); if (next && !storyStepAllowed(all[all.indexOf(step) + 1].text)) next = undefined; wait = tries = 0; };
    sc.tick = (s, dt) => {
      const done = tick?.(s, dt);
      if (next && !s.data.rival && (wait -= dt) <= 0) {
        wait = 1;
        const st = stage(s);
        const far = st.d(c.to.lane);
        if (st.driving && tries < 8 && far > 120 && (!st.followers.length || far < 300)) { tries++; stageRival(st, c.to.lane, next.to.lane, false); }
      }
      return done;
    };
    return step;
  }
  let duel: Duel | null = null;
  races.set(step, c);
  expectOn(step, { drive: { to: c.to.lane, open: true } });
  sc.enter = (s) => {
    enter?.(s); duel = null; s.data.laid = undefined;
    const st = stage(s);
    if (!s.data.rival && s.elapsed < 1 && st.car) {
      const route = lineFrom(pos(st.car), st.route(pos(st.car), c.to.lane));
      sweepCourse(st, route, 0, route.length, false);
      stageRival(st, pos(st.car), c.to.lane, true);
    }
  };
  sc.tick = (s, dt) => {
    duel?.tick(dt);
    const done = tick?.(s, dt), l = s.data.laid as { route: Path; way: EnRoute | null } | undefined;
    if (l) { s.data.laid = undefined; duel = Duel.begin(stage(s), r, lineFrom(stage(s).here, l.route), l.way); }
    if (done) duel?.finish(); else if (duel) stage(s).goal = duel.aim(stage(s).goal);
    return done;
  };
  sc.draw = (s, fx) => { draw?.(s, fx); if (stage(s).driving) duel?.draw(fx); };
  sc.exit = (s) => { exit?.(s); if (duel && !duel.over) duel.d.park(); duel = null; };
  return step;
}
