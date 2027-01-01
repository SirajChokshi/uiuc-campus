
import * as THREE from 'three/webgpu';
import type { Building, Entrance, Polygon, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { GROUP, refreshQueries, type RAPIER, type V3 } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import { tightSpace } from '../../player/steadyview/view.ts';
import type { InteriorFloor, InteriorsEntrance } from '../api.ts';
import { BODY, Shell, type Solid } from '../climb/clear-b-body.ts';
import { DEEP, DOWN, SIDE, UP, faceOf, type Doorway, type Face } from '../ewperf/inwalk-door.ts';
import type { Held, Owner } from '../ewperf/inwalk-hold.ts';
import { aim, labelOf } from '../ewperf/inwalk-intent.ts';
import { aside, depth, type Half } from '../ewperf/inwalk-way.ts';
import { spreadOf } from '../fix/partywalls-basement.ts';
import { learnDoorstep } from '../gameplay/doorsteps.ts';
import { stepOf } from '../hero-site.ts';
import { exitGap, type Exit } from '../plan.ts';
import { doorY, doorstepFor } from '../threshold.ts';
import type { Doorway as Shared } from './walkin-api.ts';
import { clearer, crowded } from './walkin-arrive.ts';
import { landOutside } from './walkin-cross-fit.ts';
import { VIEW, builtSolids, innerLeg, staysClear, viewAhead } from './walkin-fit-inside.ts';
import { outerLeg, probeOf, type Footing, type Sill } from './walkin-fit-outside.ts';
import { Guide, MOST_TURN, along, beside, guideWay, spanOf, onLeg, spin, turnOf, type Leg } from './walkin-fit-way.ts';

export const APART = 6;
export const CLIMB = 3, SINK = 2;
const SLACK = 1;
const SLIDES = 0.45;
const LOWER = 2.5;
const OTHERS = 6;
const LEAD = 2.6;

export function anyHeight(e: InteriorsEntrance, walkable: (e: InteriorsEntrance) => boolean) {
  if (walkable(e)) return true;
  if (!e?.at || (doorY(e) === undefined && !e.level && !stepOf(e))) return false;
  return walkable({ ...e, doorY: undefined, level: undefined });
}
const raised = (e: InteriorsEntrance) => doorY(e) !== undefined || !!e.level || !!stepOf(e);

export function lowerFloor(R: Held['R'], f: InteriorFloor, e: Entrance, ground: (x: number, z: number) => number) {
  if (f.under?.length || !e?.at) return false;
  const y = (Number.isFinite(R.b.baseY) ? R.b.baseY : 0) + f.y;
  return Math.abs(y - (doorY(e) ?? ground(e.at[0], e.at[1]))) <= LOWER;
}
const lower = (f: InteriorFloor | undefined) => !!f && (!!f.under?.length || !!f.basement || f.level < 0);

function reason(out: Half, inn: Half) {
  if (out.nx * inn.nx + out.nz * inn.nz < 0.9) return 'turned';
  if (Math.abs(aside(inn, out.x, out.z)) > SIDE) return 'aside';
  if (Math.abs(depth(inn, out.x, out.z)) > DEEP) return 'deep';
  const rise = inn.y - out.y;
  return rise > UP ? 'above' : rise < -DOWN ? 'below' : 'street';
}

export function beyond(out: Half, inn: Half, own: boolean, turn = Math.acos(Math.max(-1, Math.min(1, out.nx * inn.nx + out.nz * inn.nz))), slack = 0) {
  if (!own) return 'borrowed';
  if (Math.hypot(out.x - inn.x, out.z - inn.z) > APART + slack) return 'apart';
  const rise = inn.y - out.y;
  if (rise > CLIMB + slack || rise < -SINK - slack) return 'height';
  return Math.abs(turn) > MOST_TURN ? 'turn' : '';
}

export const serves = (x: Exit, e: Entrance) => exitGap(x, e) < 0.5;

export interface Judge {
  exit(h: Pick<Held, 'R' | 'f' | 'st' | 'door'>, e: Entrance): Exit | undefined;
  face(b: Building, e: Entrance, at: XZ, face: Face, inn: Half): Face;
  keeps(h: Pick<Held, 'R' | 'f' | 'st' | 'door'>, d: Doorway): boolean;
  shares(e: Entrance, id: string): void;
  routes(id: string, e: Entrance): boolean;
}

type Floor = Pick<Held, 'build'> & Partial<Pick<Held, 'R'>>;

const within = (ox: number, oz: number) => (nx: number, nz: number) => Math.acos(Math.max(-1, Math.min(1, -(ox * nx + oz * nz)))) <= MOST_TURN;

export interface Left {
  e: Entrance; door: Entrance; at: XZ; exit: Exit; inn: Half | null;
  drawn?: Drawn;
}
export interface Drawn { face: Face; given: boolean; polys: readonly Polygon[] }

interface Rig {
  yaw: number; follow?: { set(v: number): void }; lift?: { x: number; set(v: number): void }; hopView?: { update(y: number, g: boolean, dt: number, snap: boolean): number };
  lastTarget?: THREE.Vector3; origin?: THREE.Vector3; goal?: THREE.Vector3; comeAround?: { reset(): void };
}
interface Walker {
  position: V3; velocity: V3; yaw: number; wishX: number; wishZ: number; wishSpeed: number; strafe: number;
  prev?: V3; view?: V3; prevYaw?: number; faceYaw?: number; crest?: number; cam?: Rig;
  gait?: { aim: number | null }; steps?: { reset(): void }; headway?: { reset(): void };
  body: Footing & { feet: V3; vel: V3; grounded: boolean; underground?: boolean; ghost?: unknown; floor?: unknown; carry(p: V3): void; place(x: number, y: number, z: number): void };
}
export interface Wish { x: number; z: number; speed: number }

const put = (o: V3 | undefined, p: V3) => { if (o) { o.x = p.x; o.y = p.y; o.z = p.z; } };

export function frameOn(g: Guide, inside: boolean, F: { at: V3; nx: number; nz: number; width: number }, width: number) {
  const l = g.leg(inside), k = inside ? -1 : 1;
  put(F.at, onLeg(l, Math.max(0, l.seam - 0.3)));
  F.nx = l.nx * k; F.nz = l.nz * k; F.width = Math.max(1.6, width + 0.4);
}

export class Fitter {
  readonly stats = { paired: 0, fitted: 0, refused: 0, crossed: 0, moved: 0, ms: 0, worst: 0 };
  private why = '';
  readonly limits = new WeakMap<Entrance, string>();
  private no(why: string): null { this.why = why; return null; }
  private noted(e: Entrance) { this.limits.set(e, this.why); }
  private ctx: Ctx; private O: Owner;
  readonly shift = new THREE.Matrix4();
  private floors = new WeakMap<Doorway, Held['st']>();
  private built = new WeakMap<Held['st'], { list: Solid[]; shell: Shell }>();
  private swapped = false;
  private best = Infinity; private stuck = 0; private led = 0; private side = 0;

  private judge: Judge;
  constructor(ctx: Ctx, O: Owner, judge: Judge) { this.ctx = ctx; this.O = O; this.judge = judge; }
  private get P() { return this.ctx.services.player as unknown as Walker; }
  private timed<T>(fn: () => T): T {
    const t = performance.now();
    try { return fn(); } finally { const ms = performance.now() - t; this.stats.ms += ms; this.stats.worst = Math.max(this.stats.worst, ms); }
  }

   
  more(h: Pick<Held, 'R' | 'f' | 'st' | 'door'>, left: Left[], out: Doorway[], shell: Shell): Doorway[] {
    const { plan } = h.st, b = h.R.b, low = lower(h.f);
    for (const d of out) this.floors.set(d, h.st);
    if (!left.length) return out;
    return this.timed(() => {
      if (low && !h.R.generated && this.ctx.geo?.buildingsNear && spreadOf(plan, b, (x, z, r) => this.ctx.geo.buildingsNear(x, z, r))) return out;
      const first = this.judge.exit(h, h.door), p = this.P?.position;
      const off = (l: Left) => (p ? Math.hypot(l.at[0] - p.x, l.at[1] - p.z) : 0);
      const own = left.filter((l) => l.exit === first && Math.hypot(l.door.at[0] - h.door.at[0], l.door.at[1] - h.door.at[1]) < 0.05).sort((m, n) => off(m) - off(n));
      let n = 0, got = false;
      for (const l of [...own, ...left.filter((q) => !own.includes(q))]) {
        const { e, door, at, exit, inn } = l, mine = !got && own.includes(l);
        const had = out.findIndex((d) => d.exit === exit);
        const far = had >= 0 && Math.hypot(out[had].out.x - at[0], out[had].out.z - at[1]) >= 3;
        if (had >= 0 && !(mine && far)) {
          if (far) this.judge.shares(e, b.id);
          continue;
        }
        if (!mine && n >= OTHERS) continue;
        const d = this.pair(b, e, door, at, exit, inn, h.st, shell, low, l.drawn);
        if (!d) { this.noted(e); continue; }
        if (!this.judge.keeps(h, d)) { this.limits.set(e, 'kinds'); continue; }
        if (had >= 0) out[had] = d; else out.push(d);
        if (mine) got = true; else n++;
        this.stats.paired++;
      }
      return out;
    });
  }

  private face(b: Building, e: Entrance, at: XZ): { face: Face; given: boolean } {
    const given = doorY(e), step = stepOf(e), [nx, nz] = yawForward(e.yaw), width = Math.min(e.width ?? 1.4, 2.4);
    if (given === undefined && !step) {
      const face = faceOf(this.ctx, b, e, at);
      if (face.y === undefined && !doorstepFor(e) && Math.hypot(face.x - (at[0] - nx * 0.5), face.z - (at[1] - nz * 0.5)) < 0.01) try {
        const l = this.ctx.services.buildings?.drawnLeaves?.(b.id, e.at, at);
        if (l && l.leaf !== 'overhead' && Math.hypot(l.at[0] - at[0], l.at[1] - at[1]) < 3) { const [fx, fz] = yawForward(l.yaw); return { face: { x: l.at[0], z: l.at[1], nx: fx, nz: fz, width: l.width, y: l.y }, given: false }; }
      } catch {   }
      return { face, given: false };
    }
    const face: Face = { x: at[0] - nx * 0.5, z: at[1] - nz * 0.5, nx, nz, width, y: given };
    try {
      const l = this.ctx.services.buildings?.drawnLeaves?.(b.id, e.at, at);
      if (l && l.leaf !== 'overhead' && (given === undefined || Math.abs(l.y - given) < 1.5)) {
        const [fx, fz] = yawForward(l.yaw);
        if (Math.hypot(l.at[0] - at[0], l.at[1] - at[1]) < 3 && fx * nx + fz * nz > 0.8) return { face: { x: l.at[0], z: l.at[1], nx: fx, nz: fz, width: l.width, y: given ?? l.y }, given: given !== undefined };
      }
    } catch {   }
    return { face, given: given !== undefined };
  }

  private pair(b: Building, e: Entrance, door: Entrance, at: XZ, exit: Exit, known: Half | null, st: Held['st'], shell: Shell, low: boolean, drawn?: Drawn): Doorway | null {
    const { plan, y, stairs } = st;
    if (!drawn) learnDoorstep(this.ctx, b, e);
    const [ax, az] = exit.door.at, [ix, iz] = exit.door.n, [wx, wz] = plan.frame.toWorld(ax, az), [ox, oz] = plan.frame.toWorld(ax - ix, az - iz);
    const inn: Half = { x: wx, y, z: wz, nx: ox - wx, nz: oz - wz, reach: 1.2 };
    const seen = drawn ?? this.face(b, e, at), given = seen.given, face = given || drawn ? seen.face : this.judge.face(b, e, at, seen.face, inn);
    const out: Half = { x: face.x, y: face.y ?? this.O.ground(at[0], at[1]), z: face.z, nx: face.nx, nz: face.nz, reach: 1.2 };
    const over = beyond(out, inn, serves(exit, door) || this.judge.routes(b.id, door), 0, SLACK);
    if (over) return this.no(over);
    const inner = innerLeg(plan, exit, y, shell, stairs ?? [], known ?? undefined, undefined, (w) => this.no(w), within(out.nx, out.nz));
    if (!inner) return null;
    const why = raised(door) || raised(e) ? 'raised' : low ? 'lower' : !known ? 'inside' : reason(out, inn);
    const outer: Leg = { x: out.x, y: out.y, z: out.z, nx: out.nx, nz: out.nz, len: 1.2, lean: 0, endY: out.y, seam: 0.3, land: 0.55, half: 0.2, keep: 0.6 };
    const g = new Fitted(outer, inner, why, { ...out, width: face.width }, given);
    if (Math.abs(turnOf(outer, inner)) > MOST_TURN + 0.5) return this.no('turn');
    g.known = known ?? undefined; g.polys = drawn?.polys; g.own = serves(exit, door) || this.judge.routes(b.id, door);
    const d = this.make(b, e, door, exit, out, inn, face.width, g);
    this.floors.set(d, st);
    return d;
  }

  private make(b: Building, e: Entrance, door: Entrance, exit: Exit, out: Half, inn: Half, w: number, g: Fitted): Doorway {
    const width = Math.max(0.9, Math.min(w, exit.door.w)), half = Math.max(0.1, Math.min(0.6, width / 2 - BODY - 0.05));
    return { b, e, door, exit, out, in: inn, half, width, way: guideWay(g), turn: { in: 0, out: 0, wall: 0, enter: 0, leave: 0 }, fitted: false };
  }

  instead(d: Doorway, st: Held['st'], drawn: Drawn, known: Half | null, h?: Floor | null): boolean {
    const n = this.timed(() => this.pair(d.b, d.e, d.door, d.e.at, d.exit, known, st, new Shell(st.plan), lower(st.plan.floor), drawn));
    if (!n) { this.noted(d.e); return false; }
    if (!this.fit(n, () => false, h)) return false;
    this.floors.set(d, st);
    Object.assign(d, n);
    return true;
  }

  private free(d: Doorway) { return !this.O.heroes?.has(d.b.id) && d.door.door !== 'overhead' && !/garage|loading/.test(d.door.kind ?? ''); }
  private behind(h?: Floor | null) { return !!h?.R && tightSpace(h.R.L, h.R.b) === false; }

  rough(d: Doorway, st: Held['st'], h?: Floor | null) {
    const w = d.way;
    if (Math.max(Math.abs(aside(d.in, d.out.x, d.out.z)), Math.abs(aside(d.in, w.a.x, w.a.z) - aside(d.in, w.b.x, w.b.z))) >= SLIDES) return 'aside';
    const real = this.solids(st, h);
    if (viewAhead(st.plan, d.exit, w.b, real?.shell) < VIEW) return 'wall';
    return this.free(d) && crowded(st, d.exit, w.b, real?.shell, real?.list, this.behind(h)) ? 'view' : '';
  }

  adopt(d: Doorway, n: Doorway, why: string) {
    const g = n.way.guide!;
    if (why === 'view' ? !(g as Fitted).cleared : why === 'wall' && !(g as Fitted).cleared && -(g.in.nx * d.in.nx + g.in.nz * d.in.nz) > 0.99) return false;
    g.why = why; Object.assign(d, n);
    return true;
  }

  fit(d: Doorway, plain: () => boolean, h?: Floor | null): boolean {
    if (!d.way.guide && plain()) {
      const st = this.floors.get(d);
      if (st) this.timed(() => {
        const why = this.rough(d, st, h);
        if (!why) return;
        const n: Doorway = { ...d };
        this.floors.set(n, st);
        if (this.fitNow(n, h)) this.adopt(d, n, why);
      });
      return true;
    }
    this.why = '';
    const ok = this.fitNow(d, h);
    if (!ok && this.why) this.noted(d.e);
    return ok;
  }
  private fitNow(d: Doorway, h?: Floor | null): boolean {
    return this.timed(() => {
      let g = d.way.guide as Fitted | undefined;
      const st = this.floors.get(d), real = st && this.solids(st, h);
      if (!g) {
        if (!st) return false;
        const own = serves(d.exit, d.door) || this.judge.routes(d.b.id, d.door);
        if (!own) { this.why = 'borrowed'; this.stats.refused++; return false; }
        const inner = innerLeg(st.plan, d.exit, st.y, real?.shell, st.stairs ?? [], d.in, real?.list, (w) => this.no(w), within(d.out.nx, d.out.nz));
        if (!inner) { this.stats.refused++; return false; }
        g = new Fitted(inner, inner, 'street', { ...d.out, width: d.width }, doorY(d.e) !== undefined);
      } else if (st && real && !staysClear(st.plan, g.in, real.list)) {
        const inner = innerLeg(st.plan, d.exit, st.y, real.shell, st.stairs ?? [], g.known, real.list, (w) => this.no(w), within(g.sill.nx, g.sill.nz));
        if (!inner) { this.stats.refused++; return false; }
        g.in = inner;
      }
      const leg = this.outer(d, g);
      if (!leg) { this.stats.refused++; return false; }
      const at = leg.aside ? { ...g.sill, y: leg.y, reach: leg.len } : { x: leg.x, y: leg.y, z: leg.z, nx: leg.nx, nz: leg.nz, reach: leg.len };
      const over = beyond(at, d.in, g.own, turnOf(leg, g.in));
      if (over) { this.why = over; this.stats.refused++; return false; }
      const inner = st && this.free(d) ? clearer(st, d.exit, g.in, real?.shell, real?.list, within(leg.nx, leg.nz), this.behind(h)) : null;
      if (inner && inner !== g.in && !beyond(at, d.in, g.own, turnOf(leg, inner))) { g.in = inner; g.cleared = true; }
      g.out = leg;
      d.way = guideWay(g);
      d.out = { x: leg.x, y: leg.y, z: leg.z, nx: leg.nx, nz: leg.nz, reach: leg.len };
      d.in = { ...d.in, reach: g.in.len };
      d.turn = { in: 0, out: 0, wall: 0, enter: 0, leave: 0 };
      d.fitted = true;
      this.stats.fitted++;
      return true;
    });
  }

  private solids(st: Held['st'], h?: Pick<Held, 'build'> | null) {
    let s = this.built.get(st);
    if (s) return s;
    const held = (h?.build as unknown as { solids?: { held?: Set<{ desc: RAPIER.ColliderDesc }> } } | null)?.solids?.held;
    if (!held?.size) return undefined;
    this.built.set(st, (s = { list: builtSolids(st.plan, st.y, held), shell: new Shell(st.plan) }));
    return s;
  }

  private outer(d: Doorway, g: Fitted): Leg | null {
    const body = this.P.body, was = body.underground, ground = (x: number, z: number) => this.O.ground(x, z);
    const s = g.sill, terrain = this.ctx.geo?.height?.(s.x, s.z) ?? s.y;
    try {
      body.underground = g.given && s.y < terrain - 0.3;
      const leg = outerLeg(d.b, s, body, this.ctx.physics ?? null, ground, g.given, g.polys, (w) => this.no(w));
      const e = leg && onLeg(leg, leg.len);
      g.under = !!e && !!body.underground && e.y < this.ctx.geo.height(e.x, e.z) - 0.3;
      return leg;
    } finally { body.underground = was; }
  }

  score(d: Doorway, inside: boolean, range: number, W: Wish, slack: number) {
    const l = d.way.guide!.leg(inside), k = inside ? -1 : 1;
    if (l.door) { const p = this.P.position, o = spanOf(l, beside(l, p.x, p.z)); if (o) return aim({ at: { x: l.x - l.nz * o, y: l.endY, z: l.z + l.nx * o }, nx: l.nx * k, nz: l.nz * k, width: Math.max(1.2, d.width) }, { reach: l.len, side: 0 }, p, W.x, W.z, k, range, slack) - slack; }
    return aim({ at: { x: l.x, y: l.endY, z: l.z }, nx: l.nx * k, nz: l.nz * k, width: Math.max(1.2, d.width) }, { reach: l.len, side: l.lean * k }, this.P.position, W.x, W.z, k, range, slack) - slack;
  }
  near(d: Doorway, inside: boolean) { return d.way.guide!.near(inside, this.P.position); }
  gap(d: Doorway, inside: boolean) {
    const p = this.P.position, h = inside ? d.in : d.out, e = inside ? d.way.b : d.way.a;
    if (Math.abs(e.y - p.y) >= 2 && Math.abs(h.y - p.y) >= 2) return Infinity;
    return Math.min(Math.hypot(h.x - p.x, h.z - p.z), Math.hypot(e.x - p.x, e.z - p.z));
  }
  gone(d: Doorway, inside: boolean, far: number) { const l = d.way.guide!.leg(inside), p = this.P.body.feet; return Math.hypot(l.x - p.x, l.z - p.z) > far + l.len; }

  opened(d: Doorway) { d.way.guide?.reset(); this.swapped = false; this.best = Infinity; this.stuck = this.led = 0; }

  drop(d: Doorway, inside: boolean) {
    const g = d.way.guide!, w = d.way, b = this.P.body;
    if (w.held) {
      const l = g.leg(inside);
      if (along(l, b.feet.x, b.feet.z) < l.len - 0.1) { const p = onLeg(l, l.len); b.place(p.x, p.y, p.z); this.settle(p); }
    }
    w.held = false; g.reset();
  }

   
  steer(d: Doorway, W: Wish, lead: number, dt: number): number | null {
    const P = this.P, w = d.way, g = w.guide!, inside = w.side < 0, l = g.leg(inside), p = P.position, t = along(l, p.x, p.z);
    const toward = (q: V3, k = 1) => {
      const dx = q.x - p.x, dz = q.z - p.z, n = Math.hypot(dx, dz) || 1;
      const x = W.x + (dx / n - W.x) * k, z = W.z + (dz / n - W.z) * k, m = Math.hypot(x, z) || 1;
      P.wishX = x / m; P.wishZ = z / m;
    };
    if (!lead) {
      this.best = Infinity; this.stuck = this.led = 0;
      if (!w.armed || w.held || W.speed <= 0 || -(W.x * l.nx + W.z * l.nz) < 0.4) return 0;
      if (l.door && Math.abs(beside(l, p.x, p.z) - spanOf(l, beside(l, p.x, p.z))) < 0.3) return 0;
      const e = onLeg(l, l.len), off = (e.x - p.x) * -l.nz + (e.z - p.z) * l.nx;
      if (Math.abs(off) > Math.max(0.15, l.half)) toward(onLeg(l, Math.max(l.seam, Math.min(l.len, t) - 0.4)), Math.max(0, Math.min(1, 1.4 - Math.max(0.3, t - l.len) / 2)));
      return 0;
    }
    const coming = (lead < 0) !== inside, left = coming ? t - l.seam + 1 : l.len + 0.35 - t;
    if (this.side !== w.side) { this.side = w.side; this.best = Infinity; this.stuck = 0; }
    this.led += dt;
    if (!coming && (left <= 0 || (!w.held && t >= l.len - 0.05))) { this.best = Infinity; this.stuck = this.led = 0; if (!W.speed) P.wishSpeed = 0; return 0; }
    if (left < this.best - 0.05) { this.best = left; this.stuck = 0; } else this.stuck += dt;
    if (this.stuck > 0.8 || this.led > 6) { this.best = Infinity; this.stuck = this.led = 0; P.wishSpeed = 0; return null; }
    if (w.held || !coming || t < l.len + 0.2) { const k = coming ? -1 : 1; P.wishX = l.nx * k; P.wishZ = l.nz * k; }
    else toward(onLeg(l, l.len));
    P.wishSpeed = Math.max(Math.min(W.speed, 4.3), LEAD); P.strafe = 0;
    w.armed = true;
    return lead;
  }

   
  swap(d: Doorway, into: boolean) {
    const g = d.way.guide as Fitted | undefined;
    if (!g || this.swapped) return;
    this.swapped = true;
    const P = this.P, b = P.body, from = { ...b.feet }, terrain = (x: number, z: number) => this.ctx.geo?.height?.(x, z) ?? -Infinity;
    refreshQueries(this.ctx.physics);
    b.ghost = null;
    b.underground = into ? g.in.y < terrain(g.in.x, g.in.z) - 0.05 || g.in.y < terrain(d.way.b.x, d.way.b.z) - 0.05 : g.under;
    const { to, turn, rel } = g.across(into, from, b.vel);
    const vx = b.vel.x, vz = b.vel.z;
    b.place(to.x, to.y, to.z);
    b.vel.x = vx; b.vel.z = vz; b.vel.y = 0; b.grounded = true;
    spin(b.vel, turn); spin(P.velocity, turn);
    const wish = spin({ x: P.wishX, z: P.wishZ }, turn);
    P.wishX = wish.x; P.wishZ = wish.z;
    this.settle(to);
    P.yaw = wrapAngle(P.yaw + turn);
    if (P.prevYaw !== undefined) P.prevYaw = P.yaw;
    if (P.faceYaw !== undefined) P.faceYaw = P.yaw;
    if (typeof P.gait?.aim === 'number') P.gait.aim = wrapAngle(P.gait.aim + turn);
    P.steps?.reset(); P.headway?.reset();
    if (P.crest !== undefined) P.crest = to.y;
    g.arrived(d.way, into, rel);
    this.stats.crossed++;

    this.follow(this.shift.makeTranslation(to.x, to.y, to.z).multiply(tmp.makeRotationY(turn)).multiply(tmp.makeTranslation(-from.x, -from.y, -from.z)), turn, to.y - from.y);
  }
  crossed(d: Doorway, into: boolean) {
    const g = d.way.guide as Fitted | undefined;
    if (!g) return;
    this.swap(d, into);
    this.swapped = false;
    const b = this.P.body;
    if (!into) b.underground = g.under;
    refreshQueries(this.ctx.physics);
    const l = g.leg(into), was = onLeg(l, l.len), before = { ...b.feet };
    this.mend(d, g, into);
    const now = onLeg(l, l.len), t = along(l, before.x, before.z);
    if (now.x === was.x && now.z === was.z && t >= l.land - 0.01) return;
    const to = onLeg(l, l.land), vx = b.vel.x, vz = b.vel.z;
    b.place(to.x, to.y, to.z); b.vel.x = vx; b.vel.z = vz; b.grounded = true;
    this.settle(to);
    g.arrived(d.way, into, 0);
    tmp.makeTranslation(to.x - before.x, to.y - before.y, to.z - before.z);
    this.shift.premultiply(tmp);
    this.follow(tmp, 0, to.y - before.y);
  }

  offer(doors: readonly Doorway[], off?: (() => void)[]) {
    const I = this.ctx.interactions;
    if (typeof I?.near !== 'function') return;
    for (const d of doors) {
      const st = d.way.guide && this.floors.get(d);
      if (!st) continue;
      const P = st.plan, [x, z] = P.frame.toWorld(d.exit.spot[0], d.exit.spot[1]), e = { ...d.way.b }, q = P.frame.toLocal(e.x, e.z);
      const stairs = P.rooms[P.roomAt(q[0], q[1])]?.kind === 'stairs' || P.links.some((l) => Math.hypot(l.spot[0] - q[0], l.spot[1] - q[1]) < 2.5);
      let spared = false;
      for (const i of I.near(d.in.x, d.in.z, 1.2)) {
        const r = i.reach, at = i.at;
        if (!r || !at || typeof at === 'function' || !r.also?.some((q) => Math.hypot(q.x - x, q.z - z) < 0.05) || !/^Leave\b/.test(labelOf(i))) continue;
        i.reach = { ...r, also: [...r.also, e] };
        i.radius = Math.max(i.radius ?? 2, Math.hypot(at.x - e.x, at.z - e.z) + 1);
        if (stairs && off && !spared) {
          spared = true;
          off.push(I.add({ label: i.label, at: e, radius: 1.8, reach: false, action: 'vehicle', priority: 2, enabled: i.enabled, run: i.run }));
        }
      }
    }
  }

  private follow(M: THREE.Matrix4, turn: number, dy: number) {
    const R = this.P.cam, cam = this.ctx.camera;
    if (R && typeof R.yaw === 'number') {
      R.yaw = wrapAngle(R.yaw + turn); R.follow?.set(R.yaw); R.comeAround?.reset();
      for (const v of [R.lastTarget, R.origin, R.goal]) v?.applyMatrix4(M);
      if (R.lift) R.lift.set(R.lift.x + dy);
      if (R.goal) R.hopView?.update(R.goal.y, true, 0, true);
    }
    if (cam) { cam.position.applyMatrix4(M); cam.quaternion.premultiply(q.setFromAxisAngle(UPV, turn)); cam.updateMatrixWorld(); }
  }

  lost(d: Doorway) {
    const g = d.way.guide!, p = this.P.position, was = this.swapped;
    this.swapped = false;
    return was || [g.out, g.in].some((l) => Math.hypot(l.x - p.x, l.z - p.z) < l.len + 0.5);
  }

  private settle(p: V3) { const P = this.P; put(P.position, p); put(P.prev, p); put(P.view, p); }

  private mend(d: Doorway, g: Fitted, into: boolean) {
    const b = this.P.body, l = g.leg(into), e = onLeg(l, l.len), mask = GROUP.ground | GROUP.static | GROUP.prop | GROUP.vehicle;
    if (into && l.floor) return;
    const free = (p: V3) => b.free(p.x, p.y, p.z, mask) || (!into && b.free(p.x, p.y + 0.2, p.z, mask));
    if (free(e)) {
      for (let t = l.len - 0.1; t >= l.land - 0.05; t -= 0.1) if (!free(onLeg(l, t))) { l.land = Math.min(l.len, t + 0.15); l.seam = Math.max(l.seam, Math.min(l.len - 0.1, t + 0.1)); break; }
      return;
    }
    const frame = { at: { x: l.x, y: l.endY, z: l.z }, nx: l.nx, nz: l.nz, width: d.width } as Shared;
    const probe = probeOf(b, into ? null : this.ctx.physics ?? null, d.b, frame);
    if (into) { const floor = probe.floor; probe.floor = (x, top, z, deep) => { const y = floor(x, top, z, deep); return y !== undefined && Math.abs(y - l.endY) < 0.15 ? y : undefined; }; }
    const got = landOutside(frame, probe, l.lean, Math.max(0.7, l.len - 0.5));
    if (!got) return;
    this.stats.moved++;
    Object.assign(l, { x: l.x - l.nz * got.side, z: l.z + l.nx * got.side, len: got.out, lean: 0, y: got.floor, endY: got.floor, floor: undefined, seam: got.out - 0.1, land: got.out, half: 0.05, keep: 0 });
    put(into ? d.way.b : d.way.a, onLeg(l, l.len));
    if (into) d.way.in = l.len; else d.way.out = l.len;
  }
}

class Fitted extends Guide {
  sill: Sill; given: boolean; under = false; known?: Half; polys?: readonly Polygon[]; own = true; cleared = false;
  constructor(out: Leg, inn: Leg, why: string, sill: Sill, given: boolean) { super(out, inn, why); this.sill = sill; this.given = given; }
}

const tmp = new THREE.Matrix4(), q = new THREE.Quaternion(), UPV = new THREE.Vector3(0, 1, 0);
