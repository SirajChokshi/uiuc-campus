import type { XZ } from '../../../../../core/data.ts';
import { wrapAngle } from '../../../../../core/geo.ts';
import type { Vehicle } from '../../../../vehicles/api.ts';
import type { Markers } from '../../../fx.ts';
import { dist, Path, type CoursePoint } from '../../../graph.ts';
import type { Icon } from '../../../icons.ts';
import { BAD, GOOD, WARN, type Bar } from '../../../packs/jobs/panel.ts';
import { local, type Rng } from '../../../packs/jobs/roads.ts';
import { clamp, mix } from '../../../packs/jobs/rules.ts';
import { kit } from '../../../plan.ts';
import type { PilotHint } from '../../job.ts';
import { GOLD, MARSHAL, RIVALS, type Float, type Host, type Incident, type Mark, type Rail, type Result, type Spot } from '../api.ts';
import type { Look, RideLook } from '../looks.ts';
import { clearance } from '../rail.ts';
import { onRoute, sideStreet, smooth } from '../route.ts';

export const PURPLE = '#b07cff';
export const FOE = RIVALS.short;
export const CAP = 29;

export const cap = (s: string) => s[0].toUpperCase() + s.slice(1);
export const any = <T>(a: readonly T[], rng: Rng): T => a[Math.floor(rng() * a.length) % a.length];
export const tap = (h: Host, key: string, on: boolean, every = 0.8) => (on && h.age % every < 0.12 ? [key] : []);

export interface Turn { way: Path; s: number }
export interface Plan { enter: Turn | null; exit: Turn | null; more: Turn | null }


const dedupe = (pts: CoursePoint[]) => pts.filter((q, i, a) => !i || i === a.length - 1 || dist(q.at, a[i - 1].at) > 1);

function outward(route: Path, t: Turn): CoursePoint[] {
  let i = 0;
  while (i < t.way.points.length - 2 && route.project(t.way.points[i].at, t.s - 20, t.s + 60).d < 5) i++;
  return t.way.points.slice(i);
}
export const mouth = (t: Turn) => t.s + 12;

export function entry(route: Path, t: Turn, back: number, reverse = false): { path: Path; join: number } {
  const out = new Path(outward(route, t));
  const len = Math.min(back, out.length), m = mouth(t);
  const head = [...kit.trim(out, 0, Math.max(6, len)).points].reverse();
  const from = reverse ? m - 10 : m + 10;
  const rest = reverse ? [...kit.trim(route, Math.max(0, from - 260), from).points].reverse() : kit.trim(route, from, Math.min(route.length, from + 700)).points;
  const path = smooth(new Path(dedupe([...head, ...rest])), 2);
  return { path, join: path.project(rest[0].at, 0, len + 60).s };
}

export function onto(route: Path, s: number, t: Turn): Path {
  const j = Math.max(s + 6, t.s);
  return smooth(new Path(dedupe([...kit.trim(route, s, j).points, ...t.way.points.slice(1)])), 1);
}

export const laneAt = (route: Path, s: number) => clamp(route.sample(s).width / 2 - 2.6, 2.7, 3.4);
export function across(route: Path, s: number, p: XZ) {
  const q = onRoute(route, s);
  return (p[0] - q.at[0]) * Math.cos(q.yaw) - (p[1] - q.at[1]) * Math.sin(q.yaw);
}


export type How = 'shot' | 'honk' | 'box' | 'bump';
export const HOW: Record<How, string> = { shot: 'Blasted with confetti', honk: 'Honked into a panic', box: 'Boxed in', bump: 'Nudged off course' };

export interface Spec {
  ride: RideLook; f: Float;
    nerve: number;
    lane: number;
    lead?: number;
  label?: string;
    duck?: number;
    honk?: number;
    box?: number;
    reach?: number;
    least?: number;
  weight?: number;
}

type State = 'wait' | 'in' | 'on' | 'run' | 'gone';

export class Raider {
  raid: Raid; r: Rail; f: Float; spec: Spec;
  state: State = 'on';
  nerve: number; max: number; lane: number; lead: number;
    off = 0;
  join = 0; reverse = false;
    hold = false; engaged = false;
  duck = 0; boxed = 0; here = 0; how: How = 'shot';
    charge = 0; cool = 0; n = 0;
  mark: Mark; top = 19;
    struck?: (how: How, n: number) => void;
  beaten?: (how: How) => void;
  private honked = -9; private bumped = -9; private swap = 0; private adrift = 0; private look = 0; private room = 9; private unmark?: () => void; private unmap?: () => void;

  constructor(raid: Raid, r: Rail, spec: Spec) {
    this.raid = raid; this.r = r; this.f = spec.f; this.spec = spec;
    this.nerve = this.max = spec.nerve; this.lane = spec.lane; this.lead = spec.lead ?? 0;
    const big = spec.ride !== 'raiderScooter';
    this.mark = {
      at: () => this.r.at, r: big ? 3.5 : 3, up: big ? 1.8 : 1.3, weight: spec.weight ?? 2, label: spec.label ?? 'Kazoo raider',
      live: () => this.open, hit: () => this.blow('shot', 1),
    };
  }
  get h() { return this.raid.h; }
  get at() { return this.r.at; }
  get s() { return this.reverse ? this.off - this.r.s : this.r.s + this.off; }
  get d() { return dist(this.h.here, this.r.at); }
  get live() { return this.state === 'in' || this.state === 'on' || this.state === 'run'; }
  get big() { return this.spec.ride !== 'raiderScooter'; }
  get left() { return clamp(this.nerve / this.max); }
  get set() { return this.state === 'on' && Math.abs(this.gap) < (this.f.speed < 4 ? 15 : 9); }
  get gap() { return this.raid.sOf(this.f) + this.lead - this.s; }
  get arrived() { return this.state === 'run' || this.engaged || (this.state === 'on' && Math.abs(this.gap) < 40) || (this.state === 'in' && dist(this.at, this.f.at) < 45); }
  get open() {
    if (!this.live || this.duck > 0 || this.raid.over || this.shy) return false;
    if (!this.arrived) return false;
    return !this.spec.reach || this.d < this.spec.reach;
  }

  get floor() { const least = this.spec.least ?? 0; return least > 0 && this.here < least ? this.max * (1 - this.here / least) : 0; }
  get shy() { return this.hold || (this.floor > 0 && this.nerve - 1 < this.floor - 0.6); }

  arm() {
    this.unmark = this.h.cannon.target(this.mark);
    this.unmap = this.h.mark(() => this.r.at, this.spec.label ?? 'Kazoo raider', PURPLE);
  }
  disarm() { this.unmark?.(); this.unmap?.(); this.unmark = this.unmap = undefined; }

  go(want: number, dt: number) {
    const r = this.r, bend = 1 - 0.5 * clamp(kit.bendAt(r.path, r.s + 6, 10));
    want = Math.max(0, want);
    r.cruise = want / Math.max(0.7, bend);
    if (want > r.speed + 0.5 && r.path.length - r.s > 40 && (!r.yields || clearance(r.v, r.at, r.v.yaw, this.h.sh.ride) > 14) && bend > 0.85) r.speed = Math.min(want, r.speed + 3.5 * dt);
  }

  station(dt: number, shift = 0) {
    const r = this.r, fs = this.f.speed, goal = this.raid.sOf(this.f) + this.lead;
    if (this.state === 'in' && !this.reverse) {
      r.yields = true;
      this.go(this.top * 0.8, dt);
      if (r.s >= this.join - 14) r.side = this.lane * laneAt(this.h.path, this.s);
      if (r.s >= this.join + 2) this.state = 'on';
      return;
    }
    if (this.reverse) {
      const left = this.s - goal;
      r.side = r.s >= this.join - 14 ? -this.lane * laneAt(this.h.path, this.s) : 0;
      this.go(clamp(left * 0.6 - fs * 0.5, 3, this.top * 0.8), dt);
      if (r.s >= this.join && (left < 5 || r.done)) this.rehead(false);
      return;
    }
    if (this.state !== 'on') return;
    const gap = this.gap + shift - (this.duck > 0 && !this.big ? 5 : 0);
    this.adrift = this.gap < -14 && fs < 4 ? this.adrift + dt : 0;
    if (this.adrift > 1 && goal > 10) { this.rehead(true); return; }
    let want = clamp(fs + gap * 0.7, 0, Math.max(this.top, fs + 8));
    const h = this.h, width = laneAt(h.path, this.s);
    this.swap -= dt;
    const fore = h.pos - this.s;
    if (fore > -6 && fore < 30 && this.d < 34) {
      const mine = across(h.path, h.pos, h.here), off = Math.abs(mine - this.lane * width);
      if (off < 3 && this.swap <= 0 && fore > 7 && !this.pinned && !this.raid.line().some((f) => Math.abs(f.s - this.s) < 5)) { this.lane = -this.lane; this.swap = 3; }
      if (Math.abs(mine - across(h.path, this.s, this.at)) < 2.3 && fore > 0) want = Math.min(want, Math.max(0, Math.abs(h.sh.ride.speed) + (fore - 8) * 0.8));
    }
    r.yields = false;
    this.go(want, dt);
    if ((this.look -= dt) <= 0) {
      this.look = 0.4;
      const half = r.v.size.x / 2 + 0.3;
      let room = this.raid.room(this.s, this.lane) - half;
      if (room < 2.4 && this.swap <= 0 && this.raid.room(this.s, -this.lane) - half > room + 0.6 && !this.raid.line().some((f) => Math.abs(f.s - this.s) < 5)) { this.lane = -this.lane; this.swap = 3; room = this.raid.room(this.s, this.lane) - half; }
      this.room = Math.max(this.big ? 2.5 : 2.2, room);
    }
    r.side = this.lane * Math.min(this.room, width + (this.duck > 0 ? 0.5 : 0));
  }

  private rehead(reverse: boolean) {
    const s = clamp(this.s, 5, this.h.path.length - 10), r = this.r;
    r.follow(reverse ? this.h.stretch(s, Math.max(0, s - 200)) : this.h.stretch(s, s + 700));
    const probe = reverse ? s - 5 : s + 5, q = r.path.project(this.h.on(probe).at, 0, 40).s;
    this.off = reverse ? probe + q : probe - q;
    r.yields = reverse;
    this.reverse = reverse; this.join = 0; this.adrift = 0; this.state = reverse ? 'in' : 'on';
    r.speed = Math.min(r.speed, 3);
  }

  run(path: Path) {
    this.r.follow(path); this.r.yields = true; this.state = 'run'; this.reverse = false; this.r.side = 0;
  }

  blow(how: How, n: number) {
    if (!this.live || this.raid.over) return;
    if (this.hold) return;
    let next = this.nerve - n;
    if (how !== 'shot' && this.floor > 0) next = Math.max(next, Math.min(this.nerve, Math.max(0.2, this.floor - 0.6)));
    this.nerve = next; this.how = how;
    if (how === 'shot') {
      this.duck = this.spec.duck ?? 1.1;
      this.h.sh.sound(this.big ? 'impact_plastic' : 'bike_bell', 0.6, this.r.v.position, 1.2);
    }
    this.struck?.(how, n);
    if (this.nerve <= 0.001) this.beat(how);
  }

  beat(how: How) {
    if (!this.live) return;
    this.nerve = 0; this.how = how;
    this.raid.won(this, how);
    this.leave(true);
    this.beaten?.(how);
  }

  honk() {
    if (!this.live || this.hold || !this.arrived || this.d > (this.spec.reach ? Math.min(24, this.spec.reach) : 24)) return false;
    if (this.h.age - this.honked < 1.6) return true;
    this.honked = this.h.age;
    this.duck = Math.max(this.duck, 0.5);
    this.raid.toot(this.at, 0.5);
    this.blow('honk', this.spec.honk ?? 0.75);
    return true;
  }

  bump() {
    if (this.live && this.h.age - this.bumped > 1.5) { this.bumped = this.h.age; this.blow('bump', 1); }
  }

  crowded() {
    const d = this.d;
    if (d > 18) return false;
    const v = this.r.v, me = this.h.here, dx = me[0] - this.at[0], dz = me[1] - this.at[1];
    const f = -dx * Math.sin(v.yaw) - dz * Math.cos(v.yaw), x = Math.abs(dx * Math.cos(v.yaw) - dz * Math.sin(v.yaw));
    const half = v.size.z / 2 + 2.2;
    if (this.state === 'run') return (Math.abs(f) < half + 1 && x < 4.5) || (f > 0 && f < half + 12 && x < 3.5);
    if (Math.abs(f) < half + 1.5 && x < 4.2) return true;
    return f > 0 && f < half + 7 && x < 2.6 && Math.abs(this.h.sh.ride.speed) < this.f.speed + 3;
  }
  get pinned() { return this.boxed > 0.2; }

  tick(dt: number) {
    if (!this.live) return;
    this.duck -= dt; this.cool -= dt;
    if (this.arrived) { this.engaged = true; if (!this.hold) this.here += dt; }
        const rate = this.spec.box ?? 0.9;
    if (rate > 0 && !this.hold && this.engaged && this.crowded()) {
      this.boxed += dt;
      if (this.boxed > 0.5) this.blow('box', rate * dt);
    } else this.boxed = Math.max(0, this.boxed - dt * 2);
  }

  leave(beaten: boolean) {
    if (this.state === 'gone') return;
    const was = this.state, r = this.r;
    this.state = 'gone'; this.disarm();
    r.yields = true;
    if (beaten) r.v.indicator = 'hazard';
    if (was === 'wait') { r.cruise = 0; return; }
    if (!this.reverse && was !== 'run') {
      const t = this.raid.exitFor(this.s);
      if (t) { r.follow(onto(this.h.path, this.s + 4, t)); r.side = 0; }
      else r.side = this.lane * laneAt(this.h.path, this.s);
    }
    if (r.path.length - r.s < 120) {
      const q = onRoute(r.path, r.s), more = this.h.way(r.at, local(r.at, q.yaw, 260, 40 * this.lane));
      if (more && more.length > 100 && dist(more.sample(20).at, local(r.at, q.yaw, 20)) < 16) r.follow(more);
    }
    r.cruise = beaten ? 17 : 16;
  }
}


export abstract class Raid implements Incident {
  h: Host; spot: Spot<Plan>; gang: Raider[] = [];
  dealt = 0; budget: number; over = false; started = false;
  hows: How[] = []; private crated = false; private focus?: Raider; private said = -9; private lane = 0; private looked = -9; private rooms = [9, 9];

  constructor(h: Host, spot: Spot<Plan>, budget = 0.55) { this.h = h; this.spot = spot; this.budget = budget; }
  get sh() { return this.h.sh; }
  get t() { return this.h.age; }
  k(a: number, b: number) { return mix(a, b, this.h.hard); }

  line() { return this.h.healthy.filter((f) => !f.out && !f.away); }
  sOf(f: Float) { return f.s; }
  nth(i: number): Float | undefined { const l = this.line(); return l.length ? l[clamp(i < 0 ? l.length + i : i, 0, l.length - 1)] : undefined; }
  get active() { return this.gang.filter((g) => g.live); }

  hurt(f: Float, a: number, why?: string) {
    if (f.out || this.over) return;
    const n = Math.min(a, this.budget - this.dealt);
    if (n <= 0) return;
    this.dealt += n; this.h.hurt(f, n, why);
  }
  get harm() { return clamp(this.dealt / this.budget); }

  toot(p: XZ, v = 0.8) { this.h.sfx('kazoo', v, p); }
  puff(p: XZ, color: string = RIVALS.shirt, count = 50, up = 2) { this.sh.burst('confetti', this.sh.s.ground(p, up), { count, scale: 1.3, color }); }
  spray(from: XZ, to: XZ, color: string = RIVALS.shirt, count = 24, up = 1.6) {
    const d = dist(from, to) || 1;
    this.sh.burst('confetti', this.sh.s.ground(from, up), { count, scale: 1.1, color, dir: { x: (to[0] - from[0]) / d, y: 0.5, z: (to[1] - from[1]) / d } });
  }
  taunt(lines: readonly string[]) { this.sh.chat(FOE, any(lines, this.h.rng), 1); }
  note(text: string, sub = '', color = GOOD) {
    if (this.t - this.said < 1.2) return;
    this.said = this.t; this.sh.panel.callout(text, color, sub, true);
  }
  wear(g: Raider, look: Look, scale = 1, z = 0, y?: number) {
    if (!this.h.looks.own(look)) return null;
    const o = this.h.wear(look, g.r.v.object, 0, y ?? g.r.v.size.y, z);
    o.scale.setScalar(scale);
    return o;
  }

  away() { const a = across(this.h.path, this.h.pos, this.h.here); return Math.abs(a) < 0.8 ? (this.h.rng() < 0.5 ? -1 : 1) : a > 0 ? -1 : 1; }

  private add(r: Rail, spec: Spec) { const g = new Raider(this, r, spec); this.gang.push(g); return g; }

  behind(spec: Spec, back = 42): Raider | null {
    const h = this.h, l = this.line(), tail = Math.min(this.sOf(spec.f), ...l.map((f) => f.s));
    let s = -1;
    for (let u = tail - back; u > Math.max(2, tail - back - 70); u -= 8) if (!h.seen(h.on(u).at)) { s = u; break; }
    if (s < 0) {
      const t = this.cover(tail);
      if (t) { const g = this.lurk(spec, t, 80); if (g) this.loose(g); return g; }
      for (let u = tail - back - 70; u > Math.max(2, tail - 320); u -= 15) if (!h.seen(h.on(u).at)) { s = u; break; }
      if (s < 0) s = Math.max(0, Math.min(tail - back, h.pos < tail ? h.pos - 70 : tail - back));
      if (dist(h.on(s).at, h.here) < 40) return null;
    }
    const r = h.raider(spec.ride, h.stretch(s, s + 800), 18);
    if (!r) return null;
    const g = this.add(r, spec);
    g.off = s; r.park(spec.lane * laneAt(h.path, s)); r.speed = 15;
    g.arm();
    return g;
  }
  private hidden?: { at: number; t: Turn | null };
  private cover(tail: number): Turn | null {
    const h = this.h, ok = (t: Turn | null | undefined): t is Turn => !!t && t.s > tail - 90 && t.s < tail + 10 && !h.seen(t.way.sample(Math.min(90, t.way.length)).at);
    const d = this.spot.data, known = [d.enter, d.more, d.exit, this.hidden?.t].find(ok);
    if (known) return known;
    if (this.hidden && Math.abs(this.hidden.at - tail) < 40) return null;
    let t: Turn | null = null;
    for (const u of [tail - 30, tail - 70]) {
      const way = u > 40 ? sideStreet(h.roads.sites, h.path, u, 110, h.rng) : null;
      const c = way && way.length > 80 ? { way, s: h.path.project(way.points[0].at, Math.max(0, u - 150), u + 150).s } : null;
      if (ok(c)) { t = c; break; }
    }
    this.hidden = { at: tail, t };
    return t;
  }

  room(s: number, side: number) {
    const vs = this.h.sh.S?.vehicles;
    if (!vs?.near) return 9;
    const q = this.h.on(s + 10), c = Math.cos(q.yaw), n = Math.sin(q.yaw);
    let room = 9;
    for (const v of vs.near(q.at[0], q.at[1], 22)) {
      if (v.driver !== 'none' || v === this.h.sh.ride) continue;
      const dx = v.position.x - q.at[0], dz = v.position.z - q.at[1], x = (dx * c - dz * n) * side;
      if (x > 1.5) room = Math.min(room, x - v.size.x / 2);
    }
    return room;
  }
  lurk(spec: Spec, t: Turn, back = 75): Raider | null {
    const e = entry(this.h.path, t, back), r = this.h.raider(spec.ride, e.path, 0);
    if (!r) return null;
    const g = this.add(r, spec);
    g.state = 'wait'; g.join = e.join; g.off = mouth(t) + 10 - e.join;
    this.turns.set(g, { t, back });
    return g;
  }
  private turns = new Map<Raider, { t: Turn; back: number }>();

  loose(g: Raider) {
    if (g.state !== 'wait') return;
    const w = this.turns.get(g), f = g.f;
    if (w && this.overshoot(w.t, w.back, f, g.lead) > 14) {
      const e = entry(this.h.path, w.t, w.back, true);
      g.r.follow(e.path); g.reverse = true; g.join = e.join; g.off = mouth(w.t) - 10 + e.join;
    }
    g.state = 'in'; g.r.speed = 8; g.r.cruise = 14; g.arm();
    this.toot(g.at);
  }
  overshoot(t: Turn, back: number, f: Float, lead = 0) { return mouth(t) + 10 - (this.sOf(f) + lead + f.speed * (back / 13)); }
  fits(g: Raider | null | undefined, f: Float | undefined): g is Raider {
    if (!g || !f || g.state !== 'wait') return false;
    const goal = this.sOf(f) + g.lead;
    const w = this.turns.get(g);
    if (!w) return false;
    const o = this.overshoot(w.t, w.back, f, g.lead);
    return o > -70 && o < 14;
  }
  send(spec: Spec, waiting?: Raider | null, back = 42): Raider | null {
    const f = this.fits(waiting, spec.f) ? spec.f : this.line().find((q) => this.fits(waiting, q) && this.suits(q));
    if (f && waiting) { waiting.f = f; this.loose(waiting); return waiting; }
    return this.behind(spec, back);
  }
  suits(_f: Float) { return true; }
  exitFor(s: number) {
    const d = this.spot.data;
    return [d.enter, d.more, d.exit].filter((t): t is Turn => !!t && t.s > s + 15 && t.s < s + 160).sort((a, b) => a.s - b.s)[0];
  }

  won(g: Raider, how: How) {
    this.hows.push(how);
    this.puff(g.at, GOLD, 80);
    this.sh.sound('checkpoint', 0.5, undefined, 1.25); this.sh.feel(0.35, 120);
    this.note(g.big ? 'Van driven off!' : 'Raider driven off!', HOW[how]);
    if (!g.f.out) this.h.cheer(g.f);
    if (!this.crated && this.h.cannon.ammo <= 4) { this.crated = true; this.h.crate(local(g.at, g.r.v.yaw, -4)); }
  }

  retarget(g: Raider) {
    if (!g.f.out && (!g.f.away || this.keeps(g.f))) return true;
    const l = this.line();
    if (!l.length) { g.leave(false); return false; }
    g.f = l.reduce((a, b) => (Math.abs(a.s - g.s) < Math.abs(b.s - g.s) ? a : b));
    g.charge = 0;
    return true;
  }
  keeps(_f: Float) { return false; }

  prepare() {}
  begin() {
    if (!this.line().length) return;
    this.started = this.open();
    if (this.started) this.h.sfx('raid', 0.8);
  }
  tick(dt: number) {
    if (this.over) return;
    if (!this.started) { this.over = true; this.h.done({ score: 0, title: '', skip: true }); return; }
    for (const g of this.gang) g.tick(dt);
    if (this.over) return;
    this.step(dt);
    if (!this.over && this.t > CAP + this.extra) this.timeUp();
  }
  abstract open(): boolean;
  abstract step(dt: number): void;
  abstract timeUp(): void;
    protected extra = 0;
  abstract goal(): string;
  abstract hint(): string;

  finish(score: number, title: string, note: string, say: string) {
    if (this.over) return;
    this.over = true;
    const ok = score >= 0.35;
    for (const g of this.gang) g.leave(false);
    const r: Result = { score: clamp(score), title, note, say: [MARSHAL, say], tags: [ok ? 'pranks-foiled' : 'pranks-landed'] };
    if (!ok) r.spirit = -0.15;
    this.h.sfx(ok ? 'kazooSad' : 'kazooTaunt', 0.8);
    this.h.done(r);
  }
  get mostly() {
    const n = (w: How) => this.hows.filter((q) => q === w).length;
    const best = (['box', 'honk', 'bump', 'shot'] as How[]).sort((a, b) => n(b) - n(a))[0];
    return this.hows.length ? HOW[best] : '';
  }

  pick(score: (g: Raider) => number = (g) => g.d - g.charge * 10 + (g.arrived ? 0 : 30)): Raider | undefined {
    const l = this.active;
    let best: Raider | undefined, low = Infinity;
    for (const g of l) { const v = score(g) - (g === this.focus ? 12 : 0); if (v < low) { low = v; best = g; } }
    return (this.focus = best);
  }
  target(): XZ | undefined { return this.pick()?.at; }
  paint(_fx: Markers) {
    const f = this.pick();
    for (const g of this.active) this.flag(g, g === f);
  }
  flag(g: Raider, main: boolean, icon: Icon = 'cross') {
    if (main) this.sh.beacon(g, g.at, g.big ? 4.5 : 3.2, g.charge > 0.5 ? BAD : PURPLE, icon, true);
    else this.sh.cue(g, g.at, PURPLE, icon);
  }
  abstract bar(): Bar | undefined;
  honk() {
    const g = this.active.filter((q) => q.d < 24 && !q.hold && q.arrived).sort((a, b) => a.d - b.d)[0];
    if (!g) return false;
    const fresh = g.nerve;
    const used = g.honk();
    if (used && g.live && g.nerve < fresh) this.note('Startled!', 'Keep honking or fire', WARN);
    return used;
  }
  crashed(_force: number, o?: Vehicle) {
    const g = o && this.gang.find((q) => q.r.v === o);
    if (!g) return false;
    g.bump();
    return true;
  }

  keys(g?: Raider) {
    const aim = this.h.cannon.aim, mine = aim && this.gang.some((q) => q.mark === aim);
    const k = mine || (aim && this.owns(aim)) ? this.h.cannon.keys() : [];
    return g && g.d < 18 ? [...k, ...tap(this.h, 'KeyH', true, 2.1)] : k;
  }
  owns(_m: Mark) { return false; }

  escort(s: number, speed: number, lane: number, keys: string[], exact = false): PilotHint {
    const h = this.h, q = h.on(h.pos), gap = s - h.pos;
    const facing = Math.abs(wrapAngle(h.sh.ride.yaw - q.yaw)) < 1.6;
    if (dist(q.at, h.here) > 12 || gap < -80 || gap > 160 || (!facing && gap > 10)) return h.drive(h.on(s, lane).at, { keep: 12, cruise: 18, keys });
    const now = across(h.path, h.pos, h.here);
    let side = Math.abs(lane) < 1 ? (this.lane || (now < 0 ? -3.4 : 3.4)) : lane;
    if (this.lane && Math.sign(side) !== Math.sign(this.lane) && Math.abs(h.pos - h.lead.s + 15) < 35 && !exact) side = this.lane;
    if (this.t - this.looked > 0.4 || this.t < this.looked) { this.looked = this.t; this.rooms = [this.room(h.pos, -1) - 1.5, this.room(h.pos, 1) - 1.5]; }
    const roomOn = (x: number) => Math.min(clamp(q.width / 2 - 2.4, 2.6, 3.2), this.rooms[x < 0 ? 0 : 1]);
    if (!exact && roomOn(side) < 2.2 && roomOn(-side) > roomOn(side) + 0.5) side = -side;
    const lim = Math.max(1.2, roomOn(side));
    this.lane = clamp(side, -lim, lim);
    let want = clamp(speed + gap * 0.6, 0, 22);
    const blocking = Math.abs(now) < 2.4 && h.pos > h.lead.s - 50 && h.pos < h.lead.s + 30;
    if (blocking) want = Math.max(want, 4);
    if (want < 1.2) return { goal: h.here, stop: true, keys };
    const pts: XZ[] = [];
    for (let u = h.pos + 8; u < Math.min(h.path.length, h.pos + 70); u += 6) pts.push(h.on(u, this.lane).at);
    if (pts.length < 2) return h.drive(h.on(s).at, { keep: 10, keys });
    return { goal: pts[pts.length - 1], path: pts, cruise: want, stop: false, keys };
  }
  chase(g: Raider, keep: number, keys: string[]): PilotHint {
    const h = this.h, r = g.r, q = r.path.project(h.here, Math.max(0, r.s - 160), r.s + 30);
    if (q.d > 10 || q.s > r.s + 4) return h.drive(r.at, { keep, cruise: 20, keys });
    const pts: XZ[] = [];
    for (let u = q.s + 7; u < Math.min(r.path.length, q.s + 80); u += 5) pts.push(r.path.sample(u).at);
    if (pts.length < 2) return h.drive(r.at, { keep, cruise: 20, keys });
    return { goal: pts[pts.length - 1], path: pts, cruise: clamp(r.speed + (r.s - q.s - keep) * 0.8, 4, 24), stop: false, keys };
  }
  guard(g: Raider, ahead = 10): PilotHint {
    const keys = this.keys(g);
    if (g.state === 'run') return this.chase(g, 14, keys);
    const s = this.sOf(g.f) + g.lead;
    if (this.h.cannon.ammo <= 0 && g.arrived && g.state === 'on') return this.escort(g.s + 1, g.r.speed, g.lane * 3.4, keys, true);
    return this.escort(s + ahead, g.f.speed, -g.lane * 3.4, keys);
  }
  idle(): PilotHint { return this.escort(this.h.lead.s + 6, this.h.lead.speed, 0, []); }
  pilot(): PilotHint { const g = this.pick(); return g ? this.guard(g) : this.idle(); }

  end(_r: Result | null) {
    this.over = true;
    for (const g of this.gang) g.leave(false);
    this.close();
  }
  close() {}
}
