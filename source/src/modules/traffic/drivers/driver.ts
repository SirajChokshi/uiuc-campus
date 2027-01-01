import type { XZ } from '../../../core/data.ts';
import type { VehicleKind } from '../../vehicles/api.ts';
import { BIKE, BUS, CAR, type Edge } from '../graph.ts';
import { clamp, sample, yawOf } from '../path.ts';
import { Access } from './access.ts';
import type { DriverMode, DriverStatus, FleeOptions, LeadOptions, PursueOptions, RaceOptions } from './api.ts';
import { calmDriver } from '../peaceful-chase/block.ts';
import { crossing, crossingAhead, type Crossing } from './manners.ts';
import type { Nav, RouteOpts, Spot, Way } from './nav.ts';
import { command, Pilot, type Command, type Obstacle, type Scenery, type Spec } from './pilot.ts';
import { carSized, quarryAt } from './quarry.ts';
import { across, Terrain } from './scenery.ts';
import { buildTrack, openTrack, Raw, Track, type Proj, type Span, type Style } from './track.ts';
import { Trail } from './trail.ts';

const A = sample(), Q: Proj = { s: 0, lat: 0, dist: 0 };

const SPECS: Partial<Record<VehicleKind, [number, number, number, number]>> = {
  sedan: [5.2, 10, 10.5, 48], hatchback: [5, 10, 10.5, 43], taxi: [5.2, 10, 10.5, 48], suv: [4.8, 10, 9.8, 45],
  pickup: [4.6, 9.5, 9.3, 43], van: [3.8, 9, 8.8, 38], sports: [8, 12, 13, 68], police: [6.6, 11, 12, 58],
  ambulance: [4.2, 9, 8.5, 42], firetruck: [3.2, 8, 7.5, 36], bus: [2.6, 7.5, 6.5, 30], truck: [3, 8, 7.5, 34],
  bike: [2.6, 6, 6, 10], scooter: [2.5, 6, 6, 9],
};
export function specOf(kind: VehicleKind, width: number, length: number, top?: number): Spec {
  const [accel, brake, grip, t] = SPECS[kind] ?? SPECS.sedan!;
  return { accel, brake, grip, top: top && top > 0 ? top : t, hl: length > 0.5 ? Math.min(length / 2, 8) : 2.3, hw: width > 0.2 ? Math.min(width / 2, 1.5) : 0.95 };
}
export const classOf = (k: VehicleKind) => (k === 'bike' || k === 'scooter' ? BIKE : k === 'bus' ? BUS : CAR);

export interface Surroundings {
  nav: Nav;
  scene: Scenery;
  rng: () => number;
  around(x: number, z: number, r: number, self: Driver): Obstacle[];
  visible(x: number, z: number): boolean;
  signal(e: Edge): 'green' | 'yellow' | 'red' | 'none';
  grip(): number;
  crew?: () => Iterable<Driver>;
  busy?(c: Crossing, dist: number, v: number, hl: number, waited: number, need: number, me: unknown): 'yield' | 'queue' | null;
  bump?(ref: unknown, v: number): void;
}

type Order =
  | { mode: 'follow' | 'ram'; target: () => XZ; o: PursueOptions }
  | { mode: 'flee'; target: () => XZ; o: FleeOptions }
  | { mode: 'race'; points: XZ[]; o: RaceOptions; done: ((ok: boolean) => void) | null }
  | { mode: 'lead'; to: XZ; target: () => XZ; o: LeadOptions; done: ((ok: boolean) => void) | null };

const valid = (p: unknown): p is XZ => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1]);
function point(p: unknown): XZ | null {
  if (valid(p)) return p;
  const o = p as { x?: number; z?: number } | null;
  return o && Number.isFinite(o.x) && Number.isFinite(o.z) ? [o.x!, o.z!] : null;
}
const skillOf = (o: RaceOptions) => (typeof o.skill === 'number' && Number.isFinite(o.skill) ? o.skill : 0.6);
const lots = new WeakMap<Nav, Access>();
function accessOf(nav: Nav) {
  let acc = lots.get(nav);
  if (!acc) lots.set(nav, (acc = new Access(nav.roads, nav, CAR)));
  return acc;
}
const walls = (sc: Scenery, ax: number, az: number, bx: number, bz: number) => (sc instanceof Terrain ? sc.walls(ax, az, bx, bz, 0.8) : sc.blocked(ax, az, bx, bz, 0.8));
const once = (o: Order | null) => (o && (o.mode === 'race' || o.mode === 'lead') ? o : null);
const pos = (v: number | undefined) => (typeof v === 'number' && v > 0 && Number.isFinite(v) ? v : undefined);

function read(f: () => XZ): XZ | null {
  try { return point(f()); } catch { return null; }
}

const RAM = { push: 1.15, grip: 1.05, brake: 7.5, margin: 0.35, stopGap: 2.5, weave: true, lanes: false, patience: 0, spill: 2.5 };
const FLEE = { push: 1, grip: 0.9, brake: 6.5, margin: 0.45, stopGap: 3, weave: true, lanes: false, patience: 0, spill: 1.2 };
const BRISK = { push: 1.05, grip: 0.95, brake: 6.5, margin: 0.45, stopGap: 3, weave: true, lanes: false, patience: 0, spill: 1.2 };
const FOLLOW = { push: 0.9, grip: 0.75, brake: 4.5, margin: 0.4, stopGap: 3, weave: false, lanes: true, patience: 1, spill: 0.8 };
const CALM = { push: 0.7, grip: 0.6, brake: 3.5, margin: 0.4, stopGap: 3, weave: false, lanes: true, patience: 5, spill: 0.6 };

class Mover {
  x = NaN; z = 0; vx = 0; vz = 0;
  hx = 0; hz = 0;
  trail: number[] = [];
  jumped = false;
  ok = false;
  get v() { return Math.hypot(this.vx, this.vz); }
  see(p: XZ | null, dt: number) {
    this.ok = !!p; this.jumped = false;
    if (!p) return;
    const dx = p[0] - this.x, dz = p[1] - this.z, d = Math.hypot(dx, dz);
    if (!(d < 25 + 80 * dt)) { this.jumped = this.x === this.x; this.vx = this.vz = this.hx = this.hz = 0; this.trail = [p[0], p[1]]; }
    else if (dt > 0) {
      const k = Math.min(1, dt * 6);
      this.vx += (dx / dt - this.vx) * k; this.vz += (dz / dt - this.vz) * k;
      const v = this.v;
      if (v > 2.5) { this.hx = this.vx / v; this.hz = this.vz / v; }
      const m = this.trail.length;
      if (Math.hypot(p[0] - this.trail[m - 2], p[1] - this.trail[m - 1]) > 5) { this.trail.push(p[0], p[1]); if (m > 120) this.trail.splice(0, 2); }
    }
    this.x = p[0]; this.z = p[1];
  }
}

export class Driver {
  p: Pilot;
  cls: number;
  ref: unknown;
  env: Surroundings;
  order: Order | null = null;
  c: Command = command();
  q = new Mover();
  state: DriverStatus['state'] = 'drive';
  far = false;
  age = 0;
  indicator: 'left' | 'right' | null = null;
  held: string | null = null;
  resync = 0;
  private directAt = 0;
  private knock = 0; private knockV = 0;
  private replanAt = 0;
  private auditAt = 0;
  private asked = 0;
  private cruise = 0;
  private slot = 0;
  private catchingUp = false;
  private planX = NaN; private planZ = NaN;
  private direct = false;
  private toTarget = 0;
  private goalTrack: Track | null = null;
  private goalS = 0; private goalX = 0; private goalZ = 0;
  private avoid = new Map<number, number>();
  private avoidUntil = 0;
  private obs: Obstacle[] = [];
  private trail = new Trail();
  ahead: Driver | null = null;
  private aheadAt = -9;
  private tail = new Map<Driver, number>();
  private xing = crossing();
  private gate: Edge | null = null;
  private gateWait = 0;
  private gateWhy: string | null = null;
  private gateAt = 0;
  private cleared: Edge | null = null;
  private redSince = 0;
  private amberSince = 0;
  private regroup = 0;
  private freeAt = 0;
  private pressed = false;
  private wildUntil = 0; private chafed = 0; private raced = 0; private looked = 0;
  private ranRed: Edge | null = null; private redOf: Edge | null = null; private redFor = 0;
  private lost = 0;
  private gap = 8;
  private nearGate = false;
  private tight = 0;
   
  spared = false;
  private quarryAt = -9;
  private probeAt = 0;
  prey: Obstacle | null = null;
  private cool = 0;
  private press = 0;
  fury = 0.5;
  private lean = 0;
  private side = 1;
  private mood = 0.5;
  private recent: number[] = [];
  private marks: number[] = [];
  private base = 0;
  private total = 0;
  private nextMark = 0;
  private errand = 0;
  private rivalS = NaN;
  private lot: { x: number; z: number; line: number[] | null } | null = null;
  private waiting = false;
  private dt = 1 / 30;
  private gridSlot = 0;
  resets = 0;
  private stopDone = -1;
  private stopT = 0;
  private skill = 0.6;
  private targetOff = false;
  private senseAt = 0;
  private roadGap = 0;

  constructor(env: Surroundings, kind: VehicleKind, x: number, y: number, z: number, yaw: number, v: number, spec: Spec, ref?: unknown) {
    this.env = env; this.cls = classOf(kind); this.ref = ref;
    this.p = new Pilot(x, y, z, yaw, spec, env.scene);
    this.p.v = Math.max(0, v);
    this.side = env.rng() < 0.5 ? -1 : 1;
  }


  pursue(target: () => XZ, o: PursueOptions = {}) {
    const mode = o.mode === 'ram' ? 'ram' : 'follow', cur = this.order, at = read(target);
    if (cur && (cur.mode === 'follow' || cur.mode === 'ram') && cur.mode === mode && at && Math.hypot(at[0] - this.q.x, at[1] - this.q.z) < 8) { cur.target = target; cur.o = o; return; }
    this.begin({ mode, target, o });
  }

  private tune(s: Partial<Command>) { Object.assign(this.c, s); }

  flee(from: () => XZ, o: FleeOptions = {}) {
    const cur = this.order, at = read(from);
    if (cur?.mode === 'flee' && at && Math.hypot(at[0] - this.q.x, at[1] - this.q.z) < 15 && String(cur.o.to) === String(o.to)) { cur.target = from; cur.o = o; return; }
    this.mood = this.env.rng(); this.recent = [];
    this.begin({ mode: 'flee', target: from, o });
  }

  race(points: XZ[], o: RaceOptions, done: (ok: boolean) => void) {
    const pts: XZ[] = [];
    if (Array.isArray(points)) for (const q of points) { const p = point(q); if (p) pts.push([p[0], p[1]]); }
    if (!pts.length) { done(false); return; }
    this.skill = clamp(skillOf(o), 0, 1); this.rivalS = NaN;
    const c = this.course(pts);
    if (!c) { done(false); return; }
    this.begin({ mode: 'race', points: pts, o, done });
    this.base = 0; this.total = c.track.len; this.nextMark = 0;
    this.adopt(c);
  }

  lead(to: XZ, follower: () => XZ, o: LeadOptions, done: (ok: boolean) => void) {
    const at = point(to), p = this.p;
    const w = at && this.find(at[0], at[1], { urgent: !!o.urgent });
    if (!at || !w) { done(false); return; }
    this.begin({ mode: 'lead', to: [at[0], at[1]], target: follower, o, done });
    const t = this.lay(w, this.style(), Infinity);
    p.setTrack(t, 40);
    this.base = 0; this.total = t.len; this.waiting = false;
  }

  private settle(o: Order | null) { const r = once(o); if (r?.done) { const d = r.done; r.done = null; d(false); } }

  private begin(o: Order) {
    this.settle(this.order);
    this.order = o; this.q = new Mover(); this.state = 'drive';
    this.replanAt = 0; this.cruise = 0; this.slot = 0; this.planX = NaN; this.direct = false; this.cool = 0; this.press = 0; this.prey = null; this.errand = 0;
    this.trail.clear(); this.ahead = null; this.hurry = false; this.gate = this.cleared = null; this.gateWait = 0; this.wildUntil = this.raced = this.chafed = 0; this.pressed = false; this.ranRed = this.redOf = null; this.toTarget = 0; this.tight = 0; this.lost = 0; this.regroup = 0; this.stopDone = -1;
    this.avoid.clear(); this.p.reset(); this.senseAt = 0;
    this.catchingUp = false; this.spared = false; this.quarryAt = -9; this.probeAt = 0; this.lean = 0;
    if (o.mode !== 'race') { this.p.setTrack(null); this.q.see(read(o.target), 0); }
  }

  cancel() { this.settle(this.order); this.order = null; }

  private course(pts: XZ[]): { track: Track; marks: number[] } | null {
    const { nav } = this.env, p = this.p, ro: RouteOpts = { urgent: true, wrong: 20, uturn: 12, calm: true };
    let spans = 0;
    for (let i = 1; i < pts.length; i++) spans += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    const dense = pts.length > 3 && spans / (pts.length - 1) < 70;
    let starts: Spot[] = this.lotStarts(ro) ?? nav.starts(p.x, p.z, p.fx, p.fz, this.cls, ro, 1.5);
    let way: Way | null = null, loose = false, ax = p.x, az = p.z, held = 0;
    const marks: { k: number; s: number }[] = [];
    for (let i = 0; i < pts.length; i++) {
      const [x, z] = pts[i], last = i === pts.length - 1, d = Math.hypot(x - ax, z - az);
      let skip = !last && d < (dense ? 40 : 12);
      if (skip && dense && d > 12) {
        const [nx, nz] = pts[i + 1], e = Math.hypot(nx - x, nz - z) || 1;
        skip = ((x - ax) * (nx - x) + (z - az) * (nz - z)) / (d * e) > 0.9;
      }
      if (skip) { held++; continue; }
      let ahead = pts[Math.min(pts.length - 1, i + 1)];
      if (dense) for (let j = i + 1; j < pts.length; j++) { ahead = pts[j]; if (Math.hypot(ahead[0] - x, ahead[1] - z) > 30) break; }
      const hl = Math.hypot(ahead[0] - x, ahead[1] - z), use = hl > 20 && hl < 400 ? 0.6 / hl : 0;
      const goals = nav.goals(x, z, this.cls, ro, 1, (ahead[0] - x) * use, (ahead[1] - z) * use);
      if (!goals.length || goals[0].dist > (dense ? 14 : 35)) { loose = true; break; }
      const leg: Way | null = nav.route(starts, goals, this.cls, ro) ?? (way ? null : nav.route(nav.starts(p.x, p.z, p.fx, p.fz, this.cls, ro, 4), goals, this.cls, ro)) ?? (way || dense || !last ? null : this.find(x, z, ro));
      if (!leg || (dense && way && leg.len > d * 1.6 + 50) || leg.len > d * 4 + 500) { loose = true; break; }
      const w: Way = way ? { legs: way.legs.concat(leg.legs.slice(1)), s0: way.s0, s1: leg.s1, cost: way.cost + leg.cost, len: 0 } : { ...leg, legs: [...leg.legs] };
      way = w;
      for (; held >= 0; held--) marks.push({ k: w.legs.length - 1, s: w.s1 });
      held = 0; ax = x; az = z;
      starts = [{ leg: w.legs[w.legs.length - 1], s: w.s1, dist: 0, lat: 0 }];
    }
    if (loose || !way) return this.fixedCourse(pts, dense, ro);
    const track = this.lay(nav.measure(way), { cls: this.cls, hw: p.spec.hw, wide: true, racing: 0.35 + 0.65 * this.skill }, Infinity);
    let prev = 0;
    const at = marks.map((m, i) => {
      const sp = track.spans[m.k], guess = sp ? track.trackS(sp, m.s) : track.len;
      return (prev = clamp(track.project(pts[i][0], pts[i][1], Math.max(prev, guess - 80), guess + 20, Q).s, prev, track.len));
    });
    at[at.length - 1] = track.len;
    return { track, marks: at };
  }

  private fixedCourse(pts: XZ[], dense: boolean, ro: RouteOpts) {
    const { nav } = this.env, p = this.p, line = [p.x, p.z];
    let x = p.x, z = p.z, fx = p.fx, fz = p.fz;
    for (const [tx, tz] of pts) {
      const d = Math.hypot(tx - x, tz - z);
      if (d < 0.5) continue;
      let seg: number[] | null = null;
      if (d > (dense ? 120 : 40)) {
        const w = nav.between(x, z, fx, fz, tx, tz, this.cls, ro);
        if (w && w.len < d * 3 + 200) {
          seg = [x, z];
          w.legs.forEach((l, k) => {
            const a = k ? 0 : w.s0, b = k === w.legs.length - 1 ? w.s1 : nav.legs[l].len;
            for (let s = a; s < b; s += 10) { nav.at(l, s, A); seg!.push(A.x, A.z); }
            nav.at(l, b, A); seg!.push(A.x, A.z);
          });
          seg.push(tx, tz);
        }
      }
      if (!seg && !dense) seg = across(this.env.scene, x, z, tx, tz, p.spec.hw, 1500);
      if (!seg && d > 300) return null;
      line.push(...(seg ? seg.slice(2) : [tx, tz]));
      fx = (tx - x) / d; fz = (tz - z) / d; x = tx; z = tz;
    }
    if (line.length < 4) return null;
    const raw = new Raw();
    raw.course(line, this.cls === BIKE ? 1.5 : 3, 60);
    const track = new Track(raw);
    let s = 0;
    const at = pts.map((q) => (s = clamp(track.project(q[0], q[1], s, Math.min(track.len, s + 2500), Q).s, 0, track.len)));
    at[at.length - 1] = track.len;
    return { track, marks: at };
  }

  private adopt(c: { track: Track; marks: number[] }) { this.p.setTrack(c.track, 30); this.marks = c.marks; this.gridSlot = clamp(this.p.lat - c.track.home[c.track.idx(this.p.s)], -3, 3); }


  private get hurried(): boolean { const o = this.order!; return (o.mode === 'lead' || o.mode === 'follow') && this.urgent; }
  private get urgent() { const o = this.order!; return o.mode === 'follow' || (o.mode === 'ram' && this.spared) ? o.o.urgent ?? this.hurry : o.mode === 'lead' ? !!o.o.urgent : true; }
  private get attacking() { return this.order?.mode === 'ram' && !this.spared; }
  private hurry = false;

  private routeOpts(): RouteOpts {
    if (this.attacking) return { urgent: true, wrong: 10, avoid: this.avoid, uturn: 4 };
    return this.urgent ? { urgent: true, avoid: this.avoid, uturn: 8 } : { urgent: false, avoid: this.avoid, uturn: 10 };
  }

  private style(): Style {
    const m = this.order!.mode, lead = m === 'follow' && !this.urgent ? this.ahead : null;
    const prefer = m !== 'follow' || this.urgent ? undefined : (leg: number) => lead?.laneOn(leg) ?? this.trail.lanes.get(leg);
    return { cls: this.cls, hw: this.p.spec.hw, wide: this.urgent, racing: this.attacking ? 0.6 : m === 'flee' ? 0.4 : 0, prefer };
  }

  private here(): Spot | undefined {
    const t = this.p.track;
    if (!t?.way || this.p.offRoad) return;
    const sp = t.spanAt(this.p.s);
    if (!sp || Math.abs(this.p.lat) > 8) return;
    const nx = t.spans[sp.k + 1];
    if (nx && this.p.s > sp.s1 && this.p.v > 6) return { leg: nx.leg, s: nx.c0, dist: 0, lat: 0 };
    return { leg: sp.leg, s: t.legS(sp, this.p.s), dist: 0, lat: 0 };
  }

  private lotExit(): number[] | null {
    const p = this.p, { nav, scene } = this.env;
    if (this.cls === BIKE || !nav.roads.length) return null;
    if (this.lot && Math.hypot(this.lot.x - p.x, this.lot.z - p.z) < 1) return this.lot.line;
    let line: number[] | null = null;
    const s = nav.spots(p.x, p.z, this.cls, 30)[0];
    if (!s || s.dist > nav.legs[s.leg].e.width / 2 + 4) {
      line = accessOf(nav).exit(p.x, p.z, (ax, az, bx, bz) => !walls(scene, ax, az, bx, bz));
    }
    this.lot = { x: p.x, z: p.z, line };
    return line;
  }

  private lotStarts(ro: RouteOpts): Spot[] | null {
    const line = this.lotExit(), nav = this.env.nav;
    if (!line) return null;
    const out = nav.spots(line[line.length - 2], line[line.length - 1], this.cls, 12).filter((q) => nav.inCore(q.leg, this.cls)).slice(0, 4);
    for (const q of out) q.extra = q.dist * 0.4 + (ro.urgent ? 0 : 1);
    return out.length ? out : null;
  }

  private find(tx: number, tz: number, ro: RouteOpts, hx = 0, hz = 0): Way | null {
    const p = this.p, nav = this.env.nav, lot = this.lotStarts(ro);
    return (lot && nav.route(lot, nav.goals(tx, tz, this.cls, ro, 1, hx, hz), this.cls, ro)) || nav.between(p.x, p.z, p.fx, p.fz, tx, tz, this.cls, ro, hx, hz);
  }

  private lay(w: Way, st: Style, reach = 1000, tail: number[] | null = null): Track {
    const { nav, scene } = this.env, p = this.p;
    let lead: number[] | null = null;
    nav.at(w.legs[0], w.s0, A);
    const e = nav.legs[w.legs[0]].e, d = Math.hypot(A.x - p.x, A.z - p.z);
    const near = d > e.width / 2 + 3 && d < 25 ? nav.spots(p.x, p.z, this.cls, 20)[0] : undefined;
    const onStreet = !!near && near.dist < nav.legs[near.leg].e.width / 2 + 2;
    if (d > e.width / 2 + 3 && !onStreet) {
      const lim = w.legs.length > 1 ? e.center.len - 4 : w.s1 - 4, lot = this.lotExit();
      const out = lot && Math.hypot(lot[lot.length - 2] - A.x, lot[lot.length - 1] - A.z) < 15 ? lot : null;
      w = { ...w, s0: Math.max(w.s0, Math.min(lim, w.s0 + (out ? 8 : Math.min(15, d * 0.6)))) };
      nav.at(w.legs[0], w.s0, A);
      if (out) lead = [...out.slice(0, out.length > 6 ? -2 : undefined), A.x, A.z];
      else lead = this.overGround(A.x, A.z) ?? across(scene, p.x, p.z, A.x, A.z, p.spec.hw) ?? [p.x, p.z, A.x, A.z];
    }
    return buildTrack(nav, w, st, p, lead, tail, reach);
  }

  private overGround(tx: number, tz: number) {
    const p = this.p, sc = this.env.scene;
    const obs = (this.far ? [] : this.env.around(p.x, p.z, 100, this)).filter((o) => o.kind === 'car' && Math.abs(o.vx) + Math.abs(o.vz) < 0.5);
    if (!obs.length) return across(sc, p.x, p.z, tx, tz, p.spec.hw);
    const solid = (x: number, z: number) => sc.solid(x, z) || (Math.hypot(x - p.x, z - p.z) > 2.5 && obs.some((o) => {
      const rx = x - o.x, rz = z - o.z;
      return Math.abs(rx * o.dx + rz * o.dz) < o.hl + 0.8 && Math.abs(rz * o.dx - rx * o.dz) < o.hw + 0.8;
    }));
    const mixed: Scenery = {
      solid,
      blocked: (ax, az, bx, bz) => { const n = Math.ceil(Math.hypot(bx - ax, bz - az) / 1.5) || 1; for (let i = 1; i <= n; i++) if (solid(ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n)) return true; return false; },
    };
    return across(mixed, p.x, p.z, tx, tz, p.spec.hw * 0.5, 2500);
  }


  update(dt: number) {
    const o = this.order, p = this.p;
    if (!o || dt <= 0) return;
    this.age += dt; this.dt = dt;
    if (this.avoid.size && this.age > this.avoidUntil) this.avoid.clear();
    this.held = null; this.indicator = null;
    if (this.state === 'arrived') { p.wait = 'held'; p.halt(dt, 5); return; }
    this.obs = this.far ? [] : this.env.around(p.x, p.z, 130, this);
    if (o.mode !== 'race') {
      this.q.see(read(o.target), dt);
      if (!this.q.ok) { this.state = 'hold'; p.halt(dt); return; }
      if (this.q.jumped) { this.replanAt = 0; this.senseAt = 0; this.planX = NaN; }
    }
    const c = this.c;
    c.stopAt = Infinity; c.cruise = 0; c.pace = 0; c.hold = NaN; c.bias = 0; c.ram = 0; c.grouped = c.shy = false;
    switch (o.mode) {
      case 'follow': case 'ram': this.chase(o.mode, o.o, dt); break;
      case 'flee': this.run(o.o); break;
      case 'race': this.lap(o, dt); break;
      case 'lead': this.guide(o); break;
      default: { const never: never = o; return never; }
    }
    if (this.order !== o) return;
    c.speed = clamp(c.speed, 0, p.spec.top);
    if (typeof o.o.speed === 'number' && o.o.speed >= 0 && o.o.speed < 0.5) { c.speed = 0; c.stopAt = Math.min(c.stopAt, p.s); c.pace = 0; c.ram = 0; }
    if (this.knock > 0) { this.knock -= dt; c.speed = Math.min(c.speed, Math.max(4, this.knockV)); }
    if (c.stopAt === Infinity && p.track && o.mode !== 'race' && !this.direct) c.stopAt = p.track.len;
    c.grip *= this.env.grip();
    if (this.far) p.glide(dt, c); else p.drive(dt, c, this.obs);
    this.recover();
  }

  private sense() {
    const q = this.q;
    let best: Obstacle | null = null, bd = 3;
    if (this.order!.mode === 'ram') best = this.weigh();
    else for (const ob of this.obs) {
      const d = Math.hypot(ob.x - q.x, ob.z - q.z) + (ob.kind === 'person' ? 1.8 : 0);
      if (d < bd) { bd = d; best = ob; }
    }
    if (best && this.spared) best.hard = true;
    if (best) best.kind = best.kind === 'person' ? 'person' : 'target';
    if (this.age >= this.senseAt) {
      this.senseAt = this.age + 0.5;
      const sp = this.env.nav.spots(q.x, q.z, this.cls, 60)[0];
      this.roadGap = sp ? Math.max(0, sp.dist - this.env.nav.legs[sp.leg].e.width / 2) : 99;
      this.targetOff = this.roadGap > (this.targetOff ? 4 : 8);
    }
    return best;
  }

  private weigh(): Obstacle | null {
    const p = this.p, q = this.q, dist = Math.hypot(q.x - p.x, q.z - p.z), near = !this.far && dist < 110;
    let seen: Obstacle | null, spare = this.spared;
    if (near) seen = quarryAt(this.obs, q.x, q.z);
    else {
      if (this.age < this.probeAt) return null;
      this.probeAt = this.age + 0.5;
      seen = quarryAt(this.env.around(q.x, q.z, 12, this), q.x, q.z);
    }
    if (seen) { spare = !carSized(seen); this.quarryAt = this.age; }
    else if (near && dist < 60 && this.age - this.quarryAt > 1.5) spare = true;
    if (spare !== this.spared) {
      this.spared = spare; this.prey = null; this.cool = this.press = this.lean = 0; p.touching = null;
      if (p.track) this.replan();
      this.replanAt = 0; this.planX = NaN;
    }
    return near ? seen : null;
  }

  private chase(mode: 'follow' | 'ram', o: PursueOptions, dt: number) {
    const tgt = this.sense(), ram = mode === 'ram' && !this.spared, person = tgt?.kind === 'person';
    const p = this.p, q = this.q, c = this.c;
    if (!ram) { this.watch(dt); this.temper(o, tgt?.kind === 'person', dt); }
    const calm = !this.urgent, brisk = !ram && !calm;
    const strict = !ram && o.urgent === false;
    const dist = Math.hypot(q.x - p.x, q.z - p.z), tv = tgt && tgt.kind === 'target' ? Math.hypot(tgt.vx, tgt.vz) : q.v;
    const top = p.spec.top, offroad = o.offroad ?? ram;
    const feet = (tgt?.hl ?? 2.3) + p.spec.hl;

    this.tune(ram ? RAM : strict ? CALM : brisk ? BRISK : FOLLOW);
    this.cruise = Math.max(tv, this.cruise - dt * 0.6);
    let t = p.track;

    let on = false, along = 0, side = 0;
    const locate = () => {
      on = false;
      if (!t) return;
      t.project(q.x, q.z, p.s - 12, t.len, Q);
      along = Q.s; side = Q.lat;
      const i = t.idx(Q.s), sp = t.spanAt(Q.s), wide = sp ? this.env.nav.legs[sp.leg].e.width : 8;
      on = Q.dist < (this.direct ? 6 : Math.max(8, wide * 0.8)) && Q.s > p.s - 8 && Q.s < t.len + 4;
      if (on && !this.direct && q.v > 5 && (q.hx * t.dx[i] + q.hz * t.dz[i]) < -0.5 && Q.s - p.s > 120) on = false;
    };
    locate();

    const moved = Math.hypot(q.x - this.planX, q.z - this.planZ);
    const closeIn = ram && !person && dist < (this.direct ? 34 : 18) && (!on || this.direct || along - p.s > dist * 2.5 + 15);
    const wantDirect = (closeIn || (offroad && (this.targetOff || (this.direct && p.offRoad)) && dist < 120)) && (dist > 4 || this.direct);
    if (!p.reversing && (this.age >= this.replanAt || (closeIn && !this.direct && this.age >= this.directAt))) {
      const short = !!t && t.way !== null && t.spans.length < t.way.legs.length && t.len - p.s < 200;
      const drifted = !(moved < (this.targetOff && !closeIn ? 12 : 4));
      const stale = !t || this.direct || short || (drifted && (!on || t.len - along < 25 + q.v * 2)) || (closeIn && this.age >= this.directAt)
        || (moved > 40 && dist > 250 && this.age > this.auditAt) || (!ram && this.strayed(t!));
      if (stale) {
        this.replanAt = this.age + clamp(dist / 150, 0.5, 3);
        this.auditAt = this.age + 6;
        this.planChase(dist, wantDirect, offroad);
        t = p.track;
        locate();
      } else this.replanAt = this.age + 0.3;
    }
    if (!t) { c.speed = 0; c.stopAt = 0; return; }

    if (!on && !this.direct && t === this.goalTrack && this.goalS >= p.s - 4 && Math.hypot(q.x - this.goalX, q.z - this.goalZ) < Math.max(20, this.roadGap * 0.3)) {
      on = true; along = this.goalS; side = 0;
    } else if (!on && this.direct && dist < 15) { on = true; along = p.s; }
    const i = t.idx(p.s), lim = t.limit[i];
    const left = (on ? along : t.len) - p.s;
    this.toTarget = on || !t.way ? Math.max(0, left) : Math.max(dist, left);
    t.at(Math.min(along, t.len), A);
    const toward = q.vx * A.dx + q.vz * A.dz;

    if (!ram) {
      const ahead = this.ahead, together = !!ahead && calm;
      let gap = clamp(o.gap ?? (person ? 6 : 8), this.spared ? 6 : 1.5, 300);
      this.tight = clamp(this.tight + (calm && !strict && !person && this.nearGate ? 0.6 : -0.3) * dt, 0, 1);
      if (!this.spared) gap -= this.tight * Math.max(0, gap - Math.max(4, Math.min(gap, gap * 0.5) + tv * 0.2));
      this.gap = gap; c.grouped = together;
      const behind = on ? left - feet - gap : dist;
      const cruise = Math.max(14 + behind * 0.3, this.cruise * 1.3 + 5);
      c.speed = pos(o.speed) ?? (strict ? lim * 1.25 + Math.min(3, behind * 0.05) : calm
        ? clamp(Math.max(lim * 1.3, cruise), this.cls === BIKE ? 5 : 14, Math.min(top * 0.85, Math.max(this.cls === BIKE ? 8 : 26, this.cruise * 1.25 + 4)))
        : clamp(Math.max(lim * 1.5, cruise), this.cls === BIKE ? 5 : 16, top * 0.9));
      this.catchingUp = !calm && behind > (this.catchingUp ? 15 : 35);
      c.shy = this.pressed;
      if (this.catchingUp) { c.push = 1.15; c.grip = 1.05; c.spill = 1.5; }
      if (calm && behind > 25) { c.push += 0.15; c.grip += 0.1; }
      c.stopGap = Math.min(3, gap);
      const slot = along - (person && !this.spared ? 0 : feet) - gap;
      if (calm && !strict && behind > 150) this.lost += dt; else this.lost = 0;
      if (on) {
        c.stopAt = slot;
        c.pace = toward > 1 ? toward : 0;
        if (c.pace === 0 && dist < gap + feet && left < gap + feet + 10) c.stopAt = Math.min(c.stopAt, p.s);
        c.cruise = calm ? (strict ? 0 : Math.min(c.speed, tv + Math.max(0, slot - p.s) * 0.6 + 2)) : Math.min(c.speed, Math.max(tv, toward) + Math.max(0, slot - p.s) * 0.8 + 3);
        if (calm) {
          const sp = t.spanAt(p.s + 10);
          if (sp?.lane && !this.direct) {
            if (o.offset) c.hold = (left < 80 ? side : 0) + o.offset;
            else {
              const want = ahead ? ahead.laneOn(sp.leg) : this.trail.lanes.get(sp.leg);
              const nx = t.spans[sp.k + 1], turnSoon = sp.turn !== 'straight' && !!nx && sp.s1 - p.s < 50;
              if (want && want !== sp.lane && want.edge === sp.lane.edge && !turnSoon && want.converge === 0) c.hold = want.lat - sp.lane.lat;
            }
          }
          this.lights(!strict, along, together ? 45 : 25);
        } else if (left < 60 && Math.abs(side) < 7 && (toward > 1 || tv < 2)) {
          const j = t.idx(along), want = side + (o.offset ?? 0), own = t.spanAt(along)?.lane;
          const least = this.pressed && own?.edge.rev ? Math.min(t.home[j], own.edge.lanes[0].lat - own.lat - 0.3) : Math.min(t.lo[j], -0.5);
          const hold = clamp(want, least, Math.max(t.hi[j], 0.5));
          this.slot += (hold - this.slot) * Math.min(1, dt * 2);
          if (Math.abs(this.slot) > 0.4 || o.offset) c.hold = this.slot;
        } else this.slot *= 0.95;
      } else if (dist < gap + feet && tv < 3) c.stopAt = p.s;
      if (calm && !on) this.lights(!strict, -1, 0);
      this.state = on && Math.abs(p.s - slot) < 12 ? 'hold' : 'drive';
      this.rally();
      if (this.spared && (q.x - p.x) * p.fx + (q.z - p.z) * p.fz > -1) {
        const room = dist - feet;
        const cap = Math.sqrt(Math.max(0, tv) ** 2 * 0.8 + 10 * Math.max(0, room - 3));
        c.speed = Math.min(c.speed, cap);
        if (p.v > cap + 3) p.v = Math.max(cap, p.v - 2 * p.spec.brake * dt);
        if (room < 3) { c.speed = 0; c.stopAt = Math.min(c.stopAt, p.s); c.pace = 0; }
      }
      if (this.cls !== BIKE && (calm || p.v < 18)) this.blink();
      return;
    }

    c.speed = pos(o.speed) ?? top * 0.8;
    this.prey = tgt;
    this.fury = clamp(o.aggression ?? 0.5, 0, 1);
    c.ram = person ? 0 : 4 + 5 * this.fury;
    this.cool -= dt;
    if (person || (!tgt && !this.far && dist < 30)) {
      if (on) { c.stopAt = along - p.spec.hl - (person ? 4 : 0); if (dist < 9 && tv < 8 && person) c.stopAt = p.s; }
      this.state = dist < 20 ? 'hold' : 'drive';
      return;
    }
    if (p.touching) { if (this.press === 0) this.env.bump?.(p.touching.ref, p.v); this.press += dt; if (this.press > (tv > 5 ? 1.2 : 0.8)) { this.landed(); } }
    else this.press = Math.max(0, this.press - dt * 0.3);
    this.state = dist < 45 ? 'attack' : 'drive';
    if (on && along - p.s < 70 && !this.direct) {
      const j = t.idx(along);
      c.hold = clamp(side + (tv > 8 ? this.side * 0.9 : 0), t.lo[j] - 2, t.hi[j] + 2);
    }
    if (this.cool > 0 && on) {
      c.ram = 0; c.hold = NaN;
      c.stopAt = along - feet - 8; c.pace = Math.max(0, toward);
      if (c.pace < 2) c.pace = 0;
    }
    if (c.ram && tv < 3) c.ram = 3.5 + 2 * this.fury;
    if (c.ram && on && toward < -6) c.ram = 3;
    this.lean = tv < 3 && dist < feet + 3 && Math.abs(p.v) < 1.5 ? this.lean + dt : 0;
    if (this.lean > (this.cool > 0 ? 2 : 1)) { this.lean = 0; this.press = 0; this.cool = 2.5; this.c.ram = 0; p.back(1.6, 0.2 * this.side); }
  }

  private planChase(dist: number, wantDirect: boolean, offroad: boolean) {
    const p = this.p, q = this.q, { nav, scene } = this.env, ram = this.attacking;
    if (wantDirect && !this.far) {
      this.directAt = this.age + 1;
      const lead = ram ? clamp(dist / Math.max(10, p.v + 5), 0, 1.2) : 0;
      const ix = q.x + q.vx * lead, iz = q.z + q.vz * lead, over = 12;
      let hx = ix - p.x, hz = iz - p.z; const d = Math.hypot(hx, hz) || 1; hx /= d; hz /= d;
      const ahead = hx * p.fx + hz * p.fz;
      let line: number[] | null = null;
      if ((ahead > 0.3 || p.v < 8 || this.targetOff) && d > 2 && !scene.blocked(p.x, p.z, ix, iz, p.spec.hw * 0.8)) {
        line = [p.x - p.fx * 3, p.z - p.fz * 3, ix, iz];
        if (ram && !scene.blocked(ix, iz, ix + hx * over, iz + hz * over, p.spec.hw * 0.8)) line.push(ix + hx * over, iz + hz * over);
        this.replanAt = this.age + (ram ? 0.2 : 0.4);
      } else if (this.targetOff && offroad) {
        line = this.crumbs() ?? across(scene, p.x, p.z, q.x, q.z, p.spec.hw);
        if (line) this.replanAt = this.age + 1.5;
      }
      if (line) {
        p.setTrack(openTrack(line, 3, ram ? 40 : 14), 12);
        this.direct = true; this.planX = q.x; this.planZ = q.z;
        return;
      }
    }
    if (this.direct) p.setTrack(null);
    this.direct = false;
    this.planX = q.x; this.planZ = q.z;
    const ro = this.routeOpts(), moving = q.v > 4;
    if (dist > 500) ro.wrong = Infinity;
    const lead = moving ? clamp(dist / 80, 0, ram ? 2 : 1) : 0, tx = q.x + q.vx * lead, tz = q.z + q.vz * lead, hx = moving ? q.hx : 0, hz = moving ? q.hz : 0;
    const own = this.here();
    const trodden = ram || this.avoid.size ? null : this.trodden(own);
    let w = trodden ?? (own ? nav.route([own], nav.goals(tx, tz, this.cls, ro, 1, hx, hz), this.cls, ro) : null);
    const turned = !!w && w.len > Math.max(220, dist * 2.2 + 80) && this.asked < this.age && (q.x - p.x) * p.fx + (q.z - p.z) * p.fz < 60;
    if (turned) this.asked = this.age + 8;
    if (!trodden && (!w || turned || (p.v < 5 && p.tries === 0 && w.len > dist * 2 + 60))) {
      const alt = this.find(tx, tz, ro, hx, hz);
      if (alt && (!w || alt.len < w.len * 0.6)) { w = alt; this.auditAt = this.age + 10; }
    }
    if (!w) { this.replanAt = this.age + 2; return; }
    const old = p.track?.way;
    if (old && own && !trodden && w.legs[0] === own.leg) {
      const sp = p.track!.spanAt(p.s)!, end = w.legs[w.legs.length - 1], k = old.legs.indexOf(end, sp.k);
      if (k > sp.k && k < p.track!.spans.length && dist > 200) {
        const rest = nav.measure({ legs: old.legs.slice(old.legs[sp.k] === own.leg ? sp.k : sp.k + 1, k + 1), s0: own.s, s1: w.s1, cost: 0, len: 0 }).len;
        if (rest < w.len * 1.15 + 30) { this.mark(p.track!, k, w.s1); return; }
      }
    }
    let tail: number[] | null = null;
    nav.at(w.legs[w.legs.length - 1], w.s1, A);
    const ex = A.x, ez = A.z;
    if (offroad && this.targetOff && w.len < 900 && Math.hypot(ex - q.x, ez - q.z) < 200) tail = across(scene, ex, ez, q.x, q.z, p.spec.hw);
    const full = tail ? w : this.foresee(w) ?? this.extend(w, 120 + q.v * 3);
    const has = p.track;
    if (trodden && old && has && own && w.legs[0] === own.leg) {
      const k0 = has.spanAt(p.s)!.k + (old.legs[has.spanAt(p.s)!.k] === own.leg ? 0 : 1);
      const n = Math.min(full.legs.length, w.legs.length + 1);
      let same = k0 + n <= has.spans.length && has.len - p.s > 60;
      for (let i = 1; same && i < n; i++) same = old.legs[k0 + i] === full.legs[i];
      if (same) { this.mark(has, k0 + w.legs.length - 1, w.s1); return; }
    }
    const t = this.lay(full, this.style(), 1000, tail);
    this.slot = 0;
    p.setTrack(t, 50);
    this.mark(t, w.legs.length - 1, w.s1);
    if (tail) this.goalS = t.len;
  }

  private mark(t: Track, k: number, s: number) {
    const sp = t.spans[k];
    this.goalTrack = sp ? t : null;
    if (sp) { this.goalS = t.trackS(sp, s); this.goalX = this.q.x; this.goalZ = this.q.z; }
  }

  landed() { this.press = 0; this.cool = 4 - 3 * this.fury; this.side = -this.side; this.c.ram = 0; this.p.touching = null; }

  bumped(v: number) { if (this.knock > 0 || v < this.p.v) return; this.p.v *= 0.85; this.knock = 0.8; this.knockV = this.p.v; }


  private watch(dt: number) {
    const q = this.q;
    if (q.jumped) { this.trail.clear(); this.ahead = null; }
    if (this.age - this.aheadAt > 0.5 || (!this.ahead && this.age < 0.2)) {
      this.aheadAt = this.age;
      let best: Driver | null = null, bd = 4;
      for (const d of this.env.crew?.() ?? []) {
        if (d === this || !d.order || d.cls !== this.cls) continue;
        const m = Math.hypot(d.p.x - q.x, d.p.z - q.z);
        if (m < bd) { bd = m; best = d; }
      }
      this.ahead = best;
    }
    const a = this.ahead;
    if (a && !a.order) this.ahead = null;
    this.hurry = !!this.ahead?.hurried;
    if (this.ahead) this.ahead.tail.set(this, this.ahead.age);
    const sp = this.ahead?.p.track?.spanAt(this.ahead.p.s);
    if (sp?.lane && Math.abs(this.ahead!.p.lat) < 8) {
      this.trail.push(this.env.nav, this.cls, sp.leg);
      if (this.trail.last === sp.leg) { this.trail.s = this.ahead!.p.track!.legS(sp, this.ahead!.p.s); this.trail.lost = 0; }
    } else if (q.v > 2) this.trail.see(this.env.nav, this.cls, q.x, q.z, q.hx, q.hz, dt);
  }

  private temper(o: PursueOptions, person: boolean, dt: number) {
    if (o.urgent !== undefined || this.ahead || this.spared) { this.pressed = false; return; }
    const p = this.p, q = this.q, { nav } = this.env;
    if ((this.looked -= dt) <= 0) {
      this.looked = 0.25;
      const leg = this.trail.last, e = leg >= 0 && this.trail.lost === 0 && !person ? nav.legs[leg].e : null;
      if (e && this.ranRed && this.ranRed !== e && this.ranRed.moves.some((m) => m.to === e)) this.wildUntil = this.age + 50;
      else if (e && (q.v > Math.max(15, e.speed * 1.15 + 3) || (this.trail.astray && q.v > 7))) { if ((this.raced += 0.25) > 2) this.wildUntil = this.age + 50; }
      else this.raced = Math.max(0, this.raced - 0.1);
      const red = !!e && !!e.to.group && q.v > 5 && e.center.len - this.trail.s < 25 && this.env.signal(e) === 'red';
      if (red) { if (this.redOf !== e) { this.redOf = e; this.redFor = 0; } this.redFor += 0.25; this.ranRed = this.redFor >= 0.75 ? e : null; }
      else if (e === this.ranRed || e === this.redOf) { this.ranRed = this.redOf = null; }
    }
    const lost = Math.max(this.toTarget, Math.hypot(q.x - p.x, q.z - p.z)) - (o.gap ?? 8) - 5;
    if (!this.pressed && !person && this.trail.legs.length && lost > 20 && q.v > 6 && p.v < q.v - 2) this.chafed += dt;
    else this.chafed = Math.max(0, this.chafed - dt * 0.2);
    if (this.chafed > 2.5) { this.chafed = 0; this.wildUntil = Math.max(this.wildUntil, this.age + 30); }
    const wild = this.age < this.wildUntil;
    if (!this.pressed && wild && lost > 10) this.changeStyle(true);
    else if (this.pressed && !wild && lost < 30 && (!p.track || Math.abs(p.lat) < 1.5)) this.changeStyle(false);
    if (this.pressed) this.hurry = true;
  }
  private changeStyle(on: boolean) {
    const p = this.p, own = this.here(), way = p.track?.way;
    this.pressed = this.hurry = on; this.raced = 0; this.gate = this.cleared = null; this.gateWhy = null; this.nearGate = false;
    if (own && way && !this.direct) {
      const k = way.legs.indexOf(own.leg, p.track!.spanAt(p.s)!.k);
      if (k >= 0 && way.legs.slice(k).every((l) => !this.env.nav.legs[l].wrong)) {
        const goal = this.goalTrack === p.track ? p.track!.spanAt(this.goalS) : null, gs = goal ? p.track!.legS(goal, this.goalS) : 0;
        const w = this.env.nav.measure({ legs: way.legs.slice(k), s0: own.s, s1: way.s1, cost: 0, len: 0 });
        if (goal && goal.k >= k) { const t = this.lay(w, this.style(), 1000), gx = this.goalX, gz = this.goalZ; this.slot = 0; p.setTrack(t, 50); this.mark(t, goal.k - k, gs); this.goalX = gx; this.goalZ = gz; return; }
      }
    }
    this.replan();
  }

  private strayed(t: Track) {
    const l = this.trail.last, old = t.way;
    if (l < 0 || !old || this.direct || (this.order!.mode !== 'follow' && !this.spared)) return false;
    const me = t.spanAt(this.p.s);
    return !!me && old.legs.indexOf(l, me.k) < 0 && this.trail.legs.indexOf(me.leg) >= 0;
  }

  private trodden(own: Spot | undefined): Way | null {
    const { nav } = this.env, p = this.p, tr = this.trail, q = this.q;
    if (!tr.legs.length || tr.lost > 3) return null;
    let w: Way | null = null;
    if (own) w = tr.since(nav, own);
    if (!w) {
      for (const s of nav.spots(p.x, p.z, this.cls, 15)) {
        if (s.dist > nav.legs[s.leg].e.width / 2 + 3 || !tr.legs.includes(s.leg)) continue;
        nav.at(s.leg, s.s, A);
        if (A.dx * p.fx + A.dz * p.fz < 0.3 && (own || p.v > 3)) continue;
        if (A.dx * p.fx + A.dz * p.fz < -0.3 && Math.hypot(q.x - p.x, q.z - p.z) < 20) continue;
        if ((w = tr.since(nav, s))) break;
      }
    }
    if (w && w.len > Math.hypot(q.x - p.x, q.z - p.z) * 3 + 300) return null;
    return w;
  }

  private foresee(w: Way): Way | null {
    const a = this.ahead, way = a?.p.track?.way;
    if (!a || !way) return null;
    const k = way.legs.indexOf(w.legs[w.legs.length - 1]);
    if (k < 0) return null;
    const legs = [...w.legs];
    let len = 0, i = k + 1;
    for (; i < way.legs.length && len < 200; i++) { if (this.env.nav.legs[way.legs[i]].wrong || legs.includes(way.legs[i])) break; legs.push(way.legs[i]); len += this.env.nav.legs[way.legs[i]].len; }
    const last = this.env.nav.legs[legs[legs.length - 1]];
    return this.env.nav.measure({ legs, s0: w.s0, s1: i === way.legs.length ? Math.min(last.len, way.s1 + 15) : last.len, cost: 0, len: 0 });
  }

  private laneOn(leg: number) { const t = this.p.track, k = t?.way?.legs.indexOf(leg) ?? -1; return k < 0 ? undefined : t!.spans[k]?.lane; }

  private members(depth = 0): Driver[] {
    const out: Driver[] = [];
    for (const [d, at] of this.tail) {
      if (this.age - at > 1 || d.ahead !== this || !d.order) { this.tail.delete(d); continue; }
      out.push(d);
      if (depth < 8) out.push(...d.members(depth + 1));
    }
    return out;
  }

  private rally() {
    if (!this.tail.size || this.urgent) return;
    const c = this.c;
    let worst = 0, slow = 0, who: Driver | null = null;
    for (const d of this.members()) {
      if (d.order!.o.speed === 0) continue;
      const lag = d.astray();
      if (lag > worst) { worst = lag; slow = d.p.v; who = d; }
    }
    if (worst > 30 && slow < 2) this.regroup += this.dt; else if (worst < 15) this.regroup = Math.max(0, this.regroup - this.dt * 3);
    if (!who || worst < 12 || this.regroup > 70) return;
    const k = clamp((worst - 12) / 25, 0, 1), b = who.p.blocker;
    const boxed = worst > 15 && this.regroup > 5 && who.held === null && !!b && (b.patience ?? 0) >= 30 ;
    const floor = this.doorway() ? 6 : boxed ? 8 : worst > 35 ? 0 : 3;
    const easing = Math.max(floor, Math.min(slow * 0.6, worst > 35 ? slow - 4 : slow));
    const v = c.speed + (Math.min(c.speed, easing) - c.speed) * k;
    if (v < 1) { c.stopAt = Math.min(c.stopAt, this.p.s + (this.p.v * this.p.v) / 7); c.pace = 0; }
    else c.speed = v;
  }

  private astray() {
    const a = this.ahead;
    return !a ? 0 : Math.max(0, Math.hypot(a.p.x - this.p.x, a.p.z - this.p.z) - a.p.spec.hl - this.p.spec.hl - this.gap - 3);
  }

  private doorway() {
    const t = this.p.track, s = this.p.s, sp = t?.spanAt(s);
    if (!t || !sp) return false;
    if (s > sp.s1 - 1 && sp.link?.group && (!this.env.nav.legs[sp.leg].e.to.minor || sp.turn !== 'straight')) return true;
    const room = 10 + Math.min(25, this.groupLen());
    for (let k = sp.k - 1; k >= 0 && s - t.spans[k + 1].s0 < room; k--) {
      const q = t.spans[k];
      if (q.link?.group && (!this.env.nav.legs[q.leg].e.to.minor || q.turn !== 'straight')) return true;
    }
    return false;
  }
  private groupLen() { let n = 0; for (const d of this.members()) n += d.p.spec.hl * 2 + d.gap; return n; }

  private extend(w: Way, by: number) {
    const nav = this.env.nav, legs = [...w.legs];
    let s = w.s1 + by;
    for (let n = 0; n < 6; n++) {
      const l = nav.legs[legs[legs.length - 1]];
      if (s <= l.len) break;
      const rank = (k: { leg: number; angle: number }) => Math.abs(k.angle) - nav.legs[k.leg].e.rank * 0.1;
      const h = nav.next(l.i).filter((k) => k.turn !== 'uturn' && !nav.legs[k.leg].wrong && nav.usable(k.leg, this.cls) && nav.inCore(k.leg, this.cls)).sort((a, b) => rank(a) - rank(b))[0];
      if (!h) { s = l.len; break; }
      legs.push(h.leg); s -= l.len;
    }
    return nav.measure({ legs, s0: w.s0, s1: Math.min(s, nav.legs[legs[legs.length - 1]].len), cost: w.cost, len: 0 });
  }

  private crumbs(): number[] | null {
    const p = this.p, tr = this.q.trail;
    let k = -1, bd = 40;
    for (let i = tr.length - 2; i >= 0; i -= 2) { const d = Math.hypot(tr[i] - p.x, tr[i + 1] - p.z); if (d < bd && i < tr.length - 4) { bd = d; k = i; } }
    if (k < 0 || this.env.scene.blocked(p.x, p.z, tr[k], tr[k + 1], p.spec.hw)) return null;
    return [p.x, p.z, ...tr.slice(k), this.q.x, this.q.z];
  }

  private lights(lenient: boolean, targetS: number, band: number) {
    const p = this.p, t = p.track!, c = this.c, x = this.xing;
    this.nearGate = crossingAhead(t, p.s, 40 + (p.v * p.v) / 5, x);
    if (!this.nearGate) return;
    const e = x.edge, stop = x.line - p.spec.hl - 0.5, dist = stop - p.s;
    if (this.cleared === e) return;
    if (e !== this.gate) { this.gate = e; this.gateWait = 0; this.gateWhy = null; this.gateAt = 0; this.redSince = 0; this.amberSince = 0; }
    const sig = this.env.signal(e), group = this.tail.size && !this.ahead ? this.groupLen() : 0;
    const gone = targetS > x.line + 1;
    const tag = gone && targetS - p.s < band + this.gap + 10;
    const canStop = dist > (p.v * p.v) / 14 - 1;
    let why: string | null = null;

    if (sig === 'red' || sig === 'yellow') {
      if (sig === 'red' && !this.redSince) this.redSince = this.age;
      const fresh = sig === 'yellow' || this.age - this.redSince < 1.2;
      if (!this.amberSince) this.amberSince = sig === 'yellow' ? this.age : this.age - 9;
      let go = !canStop && this.gateWhy !== 'red' && p.v > 3;
      if (sig === 'red' && tag && this.ahead && this.gateWhy !== 'red' && this.age - this.redSince < 2.5 && this.age - this.amberSince < 6.5 && dist < 16) go = true;
      if (sig === 'yellow' && this.gateWhy !== 'red') {
        const need = (dist + p.spec.hl * 2 + Math.min(group, 30)) / Math.max(p.v, 4);
        go = go || (tag ? need < 4 : need < (group ? 3.2 : 2.8));
        if (!go && dist < (p.v * p.v) / 11) go = true;
      } else if (tag && fresh && this.gateWhy !== 'red' && (p.v * p.v) / 8 > dist) go = true;
      if (!go) { why = 'red'; if (p.v < 1.5 || dist < 4) this.gateWait += this.dt; }
    } else this.redSince = this.amberSince = 0;
    if (!why && sig === 'none' && e.control === 'stop' && this.stopDone !== e.id && dist < 45) {
      if (lenient && tag && targetS - p.s < 32) { this.stopDone = e.id; this.stopT = 0; }
      else {
        why = 'stop';
        if (dist < 3 && p.v < 0.6) { this.stopT += this.dt; if (this.stopT > (lenient ? 0.4 : 0.8)) { this.stopDone = e.id; this.stopT = 0; why = null; } }
      }
    }
    const reach = Math.max(6, (p.v * p.v) / 8 + 4);
    if (!why && dist < reach + 6 && !this.far) {
      if (this.age >= this.gateAt) {
        this.gateAt = this.age + 0.2;
        this.gateWhy = this.env.busy?.(x, Math.max(0, dist), Math.max(0, p.v), p.spec.hl, this.gateWait + (lenient && gone && targetS - p.s < 40 ? 30 : 0), p.spec.hl * 2 + 2, this.ref) ?? null;
      }
      why = this.gateWhy === 'red' || this.gateWhy === 'stop' ? null : this.gateWhy;
      if (why === 'yield' && tag && (x.turn === 'straight' || (this.ahead && targetS - p.s < 25))) why = null;
      if (why && dist < reach && p.v < 1.5) this.gateWait += this.dt;
    }
    if (why) {
      this.gateWhy = why;
      const at = Math.max(stop, p.s);
      if (at < c.stopAt + (c.pace * c.pace) / 8 + (c.pace > 0 ? 5 : 0)) { c.stopAt = Math.min(c.stopAt, at); c.pace = 0; }
      if (dist < 5) this.held = why;
    } else if (dist < Math.max(2.5, Math.min(8, (p.v * p.v) / 12))) this.cleared = e;
  }

  private blink() {
    const t = this.p.track!;
    if (Math.abs(this.p.moving) > 0.3) { this.indicator = this.p.moving < 0 ? 'left' : 'right'; return; }
    for (const sp of t.spans) {
      if (sp.s1 < this.p.s) continue;
      if (sp.s1 - this.p.s > 35) break;
      if (sp.turn === 'left' || sp.turn === 'right') { this.indicator = sp.turn; break; }
    }
  }


  private run(o: FleeOptions) {
    const p = this.p, q = this.q, c = this.c;
    this.tune(FLEE);
    c.speed = pos(o.speed) ?? Math.min(p.spec.top * (this.cls === BIKE ? 0.8 : 0.55), 18);
    const tether = pos(o.tether);
    if (tether) {
      const k = clamp((Math.hypot(q.x - p.x, q.z - p.z) - tether) / tether, -1, 1);
      c.speed = k < 0 ? c.speed * (1 - 0.25 * k) : Math.max(8, c.speed + (Math.min(c.speed, Math.max(8, this.cruise * 0.9)) - c.speed) * Math.min(1, k * 1.3));
      if (k < 0) c.push *= 1.15;
    }
    this.cruise = Math.max(q.v, this.cruise - this.dt * 1.5);
    const dest = point(o.to);
    let t = p.track;
    if (dest) {
      if (!t && this.age >= this.replanAt) {
        const w = this.find(dest[0], dest[1], this.routeOpts());
        if (w) { p.setTrack(this.lay(w, this.style(), Infinity)); t = p.track; } else this.replanAt = this.age + 2;
      }
      if (!t) { c.stopAt = p.s; return; }
      c.stopAt = t.len;
      this.state = 'drive';
      if (t.len - p.s < 3 && p.v < 0.8) this.state = 'arrived';
      return;
    }
    const left = t ? t.len - p.s : 0;
    if (this.age >= this.replanAt && !p.reversing) {
      let rethink = !t || left < 110;
      if (t && !rethink && Math.hypot(q.x - p.x, q.z - p.z) < 120) {
        t.at(p.s + 60, A);
        if (Math.hypot(A.x - q.x - q.vx * 2, A.z - q.z - q.vz * 2) < Math.hypot(q.x - p.x, q.z - p.z) - 15) rethink = true;
      }
      this.replanAt = this.age + 1.5;
      if (rethink) this.planEscape(o.evasion);
      t = p.track;
    }
    this.state = 'drive';
    if (!t) { c.stopAt = p.s; return; }
    const sp = t.spanAt(p.s);
    if (sp) {
      const e = this.env.nav.legs[sp.leg].e, id = Math.min(e.id, e.rev?.id ?? e.id);
      if (this.recent[this.recent.length - 1] !== id) { this.recent.push(id); if (this.recent.length > 14) this.recent.shift(); }
    }
  }

  private planEscape(evasion?: number) {
    const p = this.p, { nav, rng } = this.env, ro = this.routeOpts();
    const mood = clamp(evasion ?? this.mood, 0, 1), recent = new Set(this.recent);
    let starts: Spot[];
    const own = p.v > 7 ? this.here() : undefined;
    if (own) starts = [own];
    else {
      starts = this.lotStarts(ro) ?? nav.starts(p.x, p.z, p.fx, p.fz, this.cls, ro, 1).filter((s) => nav.inCore(s.leg, this.cls));
      if (!starts.length) starts = nav.starts(p.x, p.z, p.fx, p.fz, this.cls, ro, 4).filter((s) => nav.inCore(s.leg, this.cls));
      const near = starts[0];
      starts = starts.filter((s) => s.dist < near.dist + 4).slice(0, 2);
    }
    let best: Way | null = null;
    for (const s of starts) {
      const w = nav.escape(s, this.cls, this.q, rng, ro, recent, mood);
      if (w && (!best || w.cost < best.cost)) best = w;
    }
    if (!best) this.replanAt = this.age + 2; else p.setTrack(this.lay(best, this.style(), 600));
  }


  private lap(o: Extract<Order, { mode: 'race' }>, dt: number) {
    const p = this.p, c = this.c, t = p.track!, k = (this.skill = clamp(skillOf(o.o), 0, 1)), bike = this.cls === BIKE;
    const given = pos(o.o.speed);
    const e = given ? clamp(Math.max(k, bike ? (given - 6) / 3 : (given - 15) / 13) * 0.5 + k * 0.5 + 0.15, 0, 1) : k;
    c.push = 0.45 + 0.55 * e; c.grip = 0.45 + 0.55 * e; c.brake = 4.5 + 3.5 * e;
    c.margin = 0.4; c.stopGap = 2.5; c.weave = true; c.lanes = false; c.patience = 0; c.spill = 1.2;
    c.speed = given ?? (bike ? Math.min(p.spec.top, 5.8 + 2.8 * k) : Math.min(p.spec.top * 0.9, 15 + 13 * k));
    const rival = o.o.rival && read(o.o.rival);
    if (rival && (this.age >= this.senseAt || Number.isNaN(this.rivalS))) {
      this.senseAt = this.age + 0.3;
      const from = Number.isNaN(this.rivalS) ? p.s : this.rivalS;
      t.project(rival[0], rival[1], from - 60, from + 120, Q);
      if (Q.dist > 40) t.project(rival[0], rival[1], Math.max(0, p.s - 500), p.s + 500, Q);
      this.rivalS = Q.dist < 120 ? Q.s : p.s;
    }
    if (rival) {
      const band = bike ? 50 : 120, behind = clamp((this.rivalS - p.s) / band, -1, 1);
      c.speed *= 1 + (behind > 0 ? 0.2 : 0.18) * behind;
      c.push *= 1 + 0.25 * behind; c.grip *= 1 + 0.12 * behind;
    }
    if (given && !bike && given < 15) { this.blink(); c.grip = Math.min(c.grip, 0.8); }
    this.state = 'drive';
    this.errand += dt;
    if (this.errand < 6 && this.base === 0) c.bias = this.gridSlot * (1 - this.errand / 6);
    while (this.nextMark < this.marks.length && p.s >= this.marks[this.nextMark] - 3) this.nextMark++;
    const end = o.points[o.points.length - 1], left = t.len - p.s;
    if (left < Math.max(3, p.v * dt * 1.5) || (left < 15 && Math.hypot(p.x - end[0], p.z - end[1]) < 4)) {
      this.nextMark = o.points.length;
      this.arrive(o);
    }
  }

  private arrive(o: Order) {
    this.state = 'arrived';
    const r = once(o), d = r?.done;
    if (r) r.done = null;
    d?.(true);
  }

  private guide(o: Extract<Order, { mode: 'lead' }>) {
    const p = this.p, c = this.c, t = p.track!, fast = !!o.o.urgent, i = t.idx(p.s);
    this.tune(fast ? BRISK : CALM);
    const leash = Math.max(15, pos(o.o.leash) ?? 60);
    let lag = Math.hypot(this.q.x - p.x, this.q.z - p.z);
    if ((this.q.x - p.x) * p.fx + (this.q.z - p.z) * p.fz > 10 && t.project(this.q.x, this.q.z, p.s, p.s + 200, Q).dist < 15 && Q.s > p.s + 5) lag = 0;
    if (lag > leash) this.waiting = true; else if (lag < leash * 0.65) this.waiting = false;
    const top = pos(o.o.speed) ?? (this.cls === BIKE ? 6 : fast ? Math.min(28, t.limit[i] * 1.7) : t.limit[i] * 1.1);
    const ease = clamp((lag - leash * 0.4) / (leash * 0.6), 0, 1);
    c.speed = top + (Math.min(top, Math.max(5, this.q.v * 0.9)) - top) * Math.min(1, ease * 1.5);
    c.stopAt = t.len;
    this.rally();
    if (!fast) this.lights(false, -1, 0);
    if (this.cls !== BIKE) this.blink();
    if (this.waiting && (lag > leash * 1.25 || !this.doorway())) c.stopAt = Math.min(c.stopAt, p.s + (p.v * p.v) / (2 * c.brake) * 0.8);
    this.state = this.waiting ? 'hold' : 'drive';
    if (t.len - p.s < 3 && p.v < 2) this.arrive(o);
  }


  resume(x: number, y: number, z: number, yaw: number, v: number) {
    const p = this.p, jumped = Math.hypot(x - p.x, z - p.z);
    Object.assign(p, { x, y, z, yaw, v: Math.max(0, v) });
    p.reset();
    this.replan(jumped > 60);
  }

  private replan(anywhere = false) {
    const p = this.p, o = this.order;
    this.replanAt = 0; this.planX = NaN;
    if (!o || this.state === 'arrived') return;
    if (o.mode !== 'race' && o.mode !== 'lead') { p.setTrack(null); this.direct = false; return; }
    const t = p.track!;
    if (t.len - p.s < 10 && !anywhere) { p.s = t.len; if (o.mode === 'race') this.nextMark = o.points.length; this.arrive(o); return; }
    t.project(p.x, p.z, anywhere ? p.s - 100 : p.s - 20, p.s + (anywhere ? 600 : 40), Q);
    const overshot = Q.s > t.len - 1 && Math.hypot(p.x - t.at(t.len, A).x, p.z - A.z) > 12;
    if (Q.dist < 10 && !overshot) { p.s = clamp(Q.s, 0, t.len); return; }
    if (o.mode === 'lead') {
      const w = this.find(o.to[0], o.to[1], this.routeOpts());
      if (w) { this.base += p.s; const n = this.lay(w, this.style(), Infinity); p.setTrack(n); this.total = this.base + n.len; }
      return;
    }
    this.rivalS = NaN;
    while (this.nextMark < this.marks.length - 1 && p.s + 15 >= this.marks[this.nextMark]) this.nextMark++;
    const done = this.base + p.s, c = this.course(o.points.slice(this.nextMark));
    if (!c) return;
    this.base = done; this.total = done + c.track.len;
    this.adopt({ track: c.track, marks: [...Array(this.nextMark).fill(-1), ...c.marks] });
  }

  private recover() {
    const p = this.p, o = this.order!, t = p.track;
    if (!t) return;
    if (Math.abs(p.lat) > 25 && this.age > this.resync) { this.resync = this.age + 5; this.replan(); return; }
    if (this.lost > 8 && o.mode === 'follow' && this.goalTrack === t && !this.doorway()) {
      this.lost = 4;
      const d = this.goalS - p.s - this.gap - 70;
      if (d > 50 && !this.env.visible(p.x, p.z) && this.hop(d)) return;
    }
    if (p.reversing || p.stuck > 3) this.state = 'recover';
    if (p.stuck < (this.c.weave && !this.attacking ? 2.5 : 4) || p.reversing || this.age < this.freeAt) return;
    this.freeAt = this.age + 1;
    const hidden = !this.env.visible(p.x, p.z);
    if (hidden && o.mode === 'follow' && this.goalTrack === t) {
      const d = Math.min(150, this.goalS - p.s - this.gap - 60);
      if (d > 30 && this.hop(d)) return;
    }
    if (hidden && this.hop(22)) return;
    if (p.stuck > 6 && once(o) && t.len - p.s < 25) { if (o.mode === 'race') this.nextMark = o.points.length; this.arrive(o); return; }
    if (p.stuck > 6 && o.mode === 'flee' && point(o.o.to) && t.len - p.s < 25) { this.state = 'arrived'; return; }
    if (this.attacking && p.stuck > 6 && !this.avoid.size && this.detour()) return;
    if ((!this.attacking || p.stuck > 8) && p.extricate(this.obs)) { this.freeAt = this.age + 3; return; }
    this.freeAt = this.age + (this.attacking ? 2 : 4);
    if (p.stuck > 8 && !this.avoid.size && o.mode !== 'race' && this.detour()) return;
  }

  private detour() {
    const p = this.p, o = this.order!, t = p.track!, nav = this.env.nav, sp: Span | null = t.spanAt(p.s + 10), nx = sp && t.spans[sp.k + 1];
    if (!sp || !nx) return false;
    this.avoid.set(nx.leg, 120); this.avoid.set(sp.leg, 40);
    if (p.s - sp.s0 > 15) { const b = nav.back(nx.leg); if (b >= 0) this.avoid.set(b, 120); }
    this.avoidUntil = this.age + 30;
    const tries = p.tries, stuck = p.stuck;
    let done = true;
    if (o.mode === 'lead') {
      const w = this.find(o.to[0], o.to[1], { ...this.routeOpts(), uturn: 3 });
      done = !!w && !w.legs.includes(nx.leg);
      if (done) { this.base += p.s; const n = this.lay(w!, this.style(), Infinity); p.setTrack(n); this.total = this.base + n.len; }
    } else if (o.mode === 'follow' || o.mode === 'ram') {
      const { x, z } = this.q, w = this.find(x, z, { ...this.routeOpts(), uturn: 3 });
      done = !!w && !w.legs.includes(nx.leg);
      if (done) { const n = this.lay(w!, this.style(), 1000); p.setTrack(n); this.direct = false; this.mark(n, w!.legs.length - 1, w!.s1); this.planX = x; this.planZ = z; this.replanAt = this.age + 4; }
    } else { p.v = 0; this.replan(); }
    p.tries = Math.min(tries, 2); p.stuck = done ? stuck * 0.5 : stuck;
    return done;
  }

  private hop(d: number) {
    const p = this.p, t = p.track!;
    if (this.env.visible(p.x, p.z)) return false;
    for (let k = 0; k < 80; k += 8) {
      const s = Math.min(t.len - 1, p.s + d + k);
      if (s <= p.s + 4) return false;
      t.at(s, A, t.home[t.idx(s)]);
      if (this.env.visible(A.x, A.z) || this.env.around(A.x, A.z, 12, this).some((ob) => Math.hypot(ob.x - A.x, ob.z - A.z) < p.spec.hl + ob.hl + 2)) continue;
      Object.assign(p, { x: A.x, z: A.z, yaw: yawOf(A.dx, A.dz), v: 3, s });
      p.setTrack(t, s + 5); this.resets++; this.snapped = true;
      return true;
    }
    return false;
  }
  snapped = false;

  get hurrying() {
    const o = this.order;
    if (!o || this.far || this.state === 'arrived' || this.cls === BIKE) return false;
    if (o.mode === 'ram') return !this.spared;
    if (o.mode === 'race') return this.c.speed >= 15;
    return o.mode !== 'flee' && this.urgent;
  }

  get holding(): Crossing | null {
    const o = this.order, t = this.p.track, x = this.mine;
    if (!o || !t || this.far) return null;
    if (this.hurrying) return o.mode !== 'ram' && crossingAhead(t, this.p.s, 10 + Math.max(0, this.p.v) * 1.5, x) ? x : null;
    if (this.held || this.p.v < 1.5 || (o.mode !== 'follow' && o.mode !== 'lead') || this.urgent || o.o.urgent === false) return null;
    if (!this.tail.size && !(o.mode === 'follow' && (this.ahead || this.c.stopAt - this.p.s < 30))) return null;
    return crossingAhead(t, this.p.s, 12, x) && this.gate === x.edge && this.gateWhy === null ? x : null;
  }
  private mine = crossing();

  get mode(): DriverMode { return this.order!.mode; }

  street() { const t = this.p.track, sp = t?.spanAt(this.p.s); return sp ? this.env.nav.legs[sp.leg].e.road.name : undefined; }

  status(): DriverStatus {
    const o = this.order!, p = this.p, len = p.track?.len ?? 0;
    const [x, z] = o.mode === 'race' ? o.points[o.points.length - 1] : [this.q.x, this.q.z];
    return {
      mode: o.mode, state: this.state, distance: Number.isFinite(x) ? Math.hypot(x - p.x, z - p.z) : 0,
      remaining: this.state === 'arrived' ? 0 : o.mode === 'follow' || o.mode === 'ram' ? this.toTarget : Math.max(0, len - p.s),
      checkpoint: o.mode === 'race' ? this.nextMark : 0,
      progress: once(o) ? (this.state === 'arrived' ? 1 : clamp((this.base + p.s) / (this.total || 1), 0, 1)) : 0,
    };
  }
}

calmDriver(Driver.prototype, FOLLOW);
