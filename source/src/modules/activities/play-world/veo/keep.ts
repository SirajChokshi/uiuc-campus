import type * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { Actor } from '../../../pedestrians/api.ts';
import type { Vehicle } from '../../../vehicles/api.ts';
import { dist } from '../../graph.ts';
import { groundAt, inSight, type Person } from '../../packs/encounters/stage.ts';
import type { PackHost, Session } from '../../packs.ts';
import type { Rides } from '../../packs/veo/rides.ts';
import type { Sites } from '../../sites.ts';
import { questWorld, type After, type Area, type QuestSet, type QuestWorld, type SetOpts } from '../index.ts';
import { fitsRole } from '../persona.ts';
import type { Stamped } from '../../persona.ts';

export const xz = (v: { position: { x: number; z: number } }): XZ => [v.position.x, v.position.z];

export function noticed(h: PackHost, p: XZ, r = 1.5) {
  if (!questWorld(h.ctx).seen(p, r)) return false;
  const cam = h.ctx.camera;
  return !cam?.quaternion || !h.sites?.clearLine || inSight(h, { x: p[0], y: groundAt(h.ctx, p[0], p[1]), z: p[1] }, 300, r);
}


interface Bike { v: Vehicle; set: QuestSet; id: string; home: XZ; busy: boolean;   ahead: boolean; parked: boolean; rides: Rides }
const bikes = new WeakMap<Vehicle, Bike>();
const fleet = new WeakMap<object, Set<Bike>>();
let serial = 0;
const all = (ctx: Ctx) => { let f = fleet.get(ctx); if (!f) fleet.set(ctx, (f = new Set())); return f; };

export const kept = (v: Vehicle) => bikes.has(v);

function forget(ctx: Ctx, b: Bike) { if (bikes.get(b.v) === b) bikes.delete(b.v); all(ctx).delete(b); }

function hold(ctx: Ctx, rides: Rides, b: Bike, lock: boolean) {
  const vs = ctx.services.vehicles;
  b.busy = true;
  b.v.owner = 'activities';
  rides.lent.add(b.v);
  vs.setDamageRules?.(b.v, { scale: 0 });
  vs.setLocked?.(b.v, lock, lock ? { hidden: true } : undefined);
}

function free(ctx: Ctx, rides: Rides, b: Bike) {
  b.busy = b.ahead = false; b.parked = b.v.driver === 'none';
  if (!ctx.services.vehicles.all.includes(b.v)) return;
  ctx.services.vehicles.setLocked?.(b.v, false);
  rides.release(b.v);
}

function usable(ctx: Ctx, b: Bike) {
  const vs = ctx.services.vehicles;
  if (!vs.all.includes(b.v) || b.v.driver !== 'none' || (b.busy && !b.ahead)) return false;
  const s = vs.status?.(b.v);
  return !s || s.drivable;
}

function claim(ctx: Ctx, rides: Rides, set: QuestSet, id: string, at: XZ, yaw: number, lock: boolean, moved?: Bike): Bike {
  return set.keep<Bike>(id, {
    at: (b) => xz(b.v), size: 1.5,
    build: () => {
      if (moved) { moved.set = set; moved.id = id; return moved; }
      const b: Bike = { v: rides.kit.spawn(at[0], at[1], yaw, { owner: 'activities' }), set, id, home: [at[0], at[1]], busy: false, ahead: false, parked: false, rides };
      bikes.set(b.v, b); all(ctx).add(b);
      hold(ctx, rides, b, lock);
      return b;
    },
    alive: (b) => {
      const ok = bikes.get(b.v) === b && ctx.services.vehicles.all.includes(b.v) && (b.busy || b.v.driver === 'none' || !b.parked);
      if (!ok) forget(ctx, b);
      else if (!b.busy && b.v.driver === 'none') b.parked = true;
      return ok;
    },
    reuse: (b) => { hold(ctx, rides, b, lock); },
    rest: (b) => free(ctx, rides, b),
    drop: (b) => {
      forget(ctx, b);
      rides.lent.delete(b.v);
      if (ctx.services.vehicles.all.includes(b.v) && b.v.driver === 'none') ctx.services.vehicles.remove(b.v);
    },
  });
}

export interface Want {
  reach?: number;
  fits?: (p: XZ) => boolean;
  lock?: boolean;
  same?: Vehicle;
  ahead?: boolean;
  place?: () => { at: XZ; yaw: number };
}

export function standing(ctx: Ctx, at: XZ, r: number): Vehicle[] {
  return [...all(ctx)].filter((b) => usable(ctx, b) && b.set.get(b.id) === b && dist(xz(b.v), at) <= r).map((b) => b.v).sort((a, b) => dist(xz(a), at) - dist(xz(b), at));
}

export function borrow(ctx: Ctx, rides: Rides, set: QuestSet, at: XZ, yaw: number, w: Want = {}): Vehicle {
  const lock = !!w.lock, w0 = questWorld(ctx);
  const got = (b: Bike) => { b.ahead = !!w.ahead; return b.v; };
  const mine = w.same && bikes.get(w.same);
  if (mine && mine.set === set && usable(ctx, mine) && set.get(mine.id) === mine && dist(xz(mine.v), at) < 4.5) return got(claim(ctx, rides, set, mine.id, at, yaw, lock));
  for (const v of standing(ctx, at, w.reach ?? 3)) {
    const b = bikes.get(v)!;
    if (w.fits && !w.fits(xz(v))) continue;
    if (b.set === set) return got(claim(ctx, rides, set, b.id, at, yaw, lock));
  }
  for (const b of all(ctx)) {
    if (b.set !== set || !usable(ctx, b) || set.get(b.id) !== b || dist(b.home, at) > 6) continue;
    if (w0.seen(xz(b.v), 2) || w0.seen(at, 2)) continue;
    b.v.place(at[0], groundAt(ctx, at[0], at[1]), at[1], yaw, 0);
    return got(claim(ctx, rides, set, b.id, at, yaw, lock));
  }
  const q = w.place?.() ?? { at, yaw };
  return got(claim(ctx, rides, set, `bike${++serial}`, q.at, q.yaw, lock));
}

export function moveTo(ctx: Ctx, v: Vehicle, set: QuestSet) {
  const b = bikes.get(v);
  if (!b?.busy || b.set === set || dist(xz(v), b.home) < 200) return;
  const { set: old, id } = b;
  bikes.delete(v);
  old.release(id, 'now');
  bikes.set(v, b);
  claim(ctx, b.rides, set, b.id, b.home, v.yaw, false, b);
}

export function shelve(ctx: Ctx, rides: Rides, s: Session, v: Vehicle) {
  const vs = ctx.services.vehicles, b = bikes.get(v);
  if (vs.current === v) vs.exit();
  if (!b) { rides.park(s, v); return; }
  rides.lent.delete(v);
  v.owner = 'veo';
  vs.setLocked?.(v, true, { hidden: true });
}

export function spare(ctx: Ctx, rides: Rides, set: QuestSet, most = 6) {
  const rest = [...all(ctx)].filter((b) => b.set === set && usable(ctx, b) && set.get(b.id) === b);
  rest.forEach((b, i) => {
    if (i < rest.length - most) { b.ahead = false; set.release(b.id, 'leave'); return; }
    claim(ctx, rides, set, b.id, b.home, b.v.yaw, true).ahead = false;
    rides.lent.delete(b.v); b.v.owner = 'veo';
  });
}


export interface Body {
  p: Person;
  home: XZ;
  t: number;
  held(): boolean;
  drop(): void;
  away?: XZ;
}

export function awayFrom(sites: Sites | undefined, p: XZ, me: XZ, far = 40): XZ {
  const a0 = Math.atan2(p[1] - me[1], p[0] - me[0]);
  for (const r of [far, far * 0.6, far * 0.35]) for (const k of [0, 0.6, -0.6, 1.2, -1.2, 1.8, -1.8]) {
    const q: XZ = [p[0] + Math.cos(a0 + k) * r, p[1] + Math.sin(a0 + k) * r];
    if (!sites?.blocked || (!sites.blocked(q, 0.5) && sites.clearLine(p, q) && !sites.fenced(p, q) && !sites.onRoadway(q))) return q;
  }
  return sites?.open?.(p, 20, 0.5) ?? p;
}

const me = (ctx: Ctx): XZ => { const p = ctx.services.player?.position; return p ? [p.x, p.z] : [0, 0]; };

export function cast(ctx: Ctx, sites: Sites | undefined, set: QuestSet, id: string, at: XZ, make: () => Body, o: { after?: After; delay?: number; reach?: number; look?: Stamped } = {}): Body {
  const after = o.after ?? 'leave', delay = o.delay ?? 2.5;
  return set.keep<Body>(id, {
    at: (b) => b.p.pos, size: 1, after, blocks: false,
    build: make,
    reuse: (b) => {
      if (b.held() || (o.look && !fitsRole({ gender: b.p.actor?.gender ?? b.p.ch?.gender ?? b.p.look?.gender, role: b.p.look?.role }, o.look))) return false;
      const d = dist(b.p.pos, at);
      b.p.stop(); b.t = 0; b.home = [at[0], at[1]];
      if (d > (o.reach ?? 25)) b.p.place(at);
      else if (d > 1) b.p.goTo(at, d > 8 ? 3.2 : 1.6);
    },
    rest: (b) => { b.t = 0; b.away = undefined; if (!b.held()) { b.p.stop(); if (after !== 'stay') b.p.face = null; } },
    idle: (b, dt) => {
      const here = me(ctx);
      b.t += dt;
      if (after !== 'stay' && !b.away && b.t > delay && !b.held()) {
        b.away = awayFrom(sites, b.p.pos, here);
        b.p.face = null; b.p.play('idle'); b.p.goTo(b.away, 1.5);
      } else if (b.away && !b.p.moving && !b.held() && b.t > delay + 5) {
        b.away = awayFrom(sites, b.p.pos, here, 30); b.p.goTo(b.away, 1.5); b.t = delay;
      }
      if (b.p.moving || dist(b.p.pos, here) < 80) b.p.update(dt);
    },
    drop: (b) => b.drop(),
  });
}

export function castable(ctx: Ctx, set: QuestSet, id: string, at: XZ, reach = 25) {
  const b = set.get<Body>(id);
  if (!b) return true;
  if (b.held()) return false;
  const w = questWorld(ctx);
  return dist(b.p.pos, at) <= reach || (!w.seen(b.p.pos, 1) && !w.seen(at, 1));
}

export function castId(ctx: Ctx, set: QuestSet, id: string, at: XZ) {
  let k = id;
  for (let i = 1; !castable(ctx, set, k, at); i++) k = `${id}#${i}`;
  return k;
}

interface Walk { set: QuestSet; id: string; wait: number }
const owner = new WeakMap<Actor, Walk>();

export function walker(ctx: Ctx, set: QuestSet, id: string, at: XZ, make: () => Actor | null, o: { after?: After; drop?: (a: Actor) => void; back?: (a: Actor) => void } = {}): Actor | null {
  const after = o.after ?? 'leave';
  let k = id;
  const w = questWorld(ctx), old = set.get<Actor>(id);
  if (old && dist(xz(old), at) > 30 && (w.seen(xz(old), 1) || w.seen(at, 1))) k = `${id}#${++serial}`;
  const go = (q: Actor) => { void Promise.resolve(q.walkTo(awayFrom(walkSites.get(ctx), xz(q), me(ctx), 45), { speed: 1.5 })).catch(() => false); };
  const a = set.keep<Actor | null>(k, {
    at: (q) => xz(q!), size: 1, after, blocks: false,
    build: make,
    alive: (q) => !!q && q.state !== 'removed',
    reuse: (q) => {
      q!.stop();
      const m = owner.get(q!); if (m) m.wait = 0;
      if (dist(xz(q!), at) > 30) q!.teleport?.(at);
      else if (dist(xz(q!), at) > 1.5) void q!.walkTo(at, { speed: 2 });
      o.back?.(q!);
    },
    rest: (q) => {
      if (after === 'stay') return;
      if (!((owner.get(q!)?.wait ?? 0) > 0)) go(q!);
    },
    idle: (q, dt) => { const m = owner.get(q!); if (m && m.wait > 0 && (m.wait -= dt) <= 0) go(q!); },
    drop: (q) => { if (q && q.state !== 'removed') { o.drop?.(q); q.remove(); } },
  });
  if (a) owner.set(a, { set, id: k, wait: 0 });
  return a;
}
const walkSites = new WeakMap<object, Sites>();
export const remember = (ctx: Ctx, sites: Sites) => { walkSites.set(ctx, sites); };

export function sendOff(a: Actor, delay = 0) {
  const m = owner.get(a);
  if (!m) return false;
  m.wait = delay;
  m.set.release(m.id, 'leave');
  return true;
}


interface Piece { kind: string; o: THREE.Object3D; at: XZ; busy: boolean; spin: number }

function spin(p: Piece, dt: number, ctx: Ctx) {
  if (!p.spin) return;
  const q = ctx.services.player?.position;
  if (q && Math.abs(q.x - p.at[0]) + Math.abs(q.z - p.at[1]) > 150) return;
  for (const c of p.o.children) if (c.userData.spin) c.rotation.y += dt * p.spin;
}

export class Scenery {
  private ctx: Ctx;
  private o: SetOpts;
  private mine = new Map<THREE.Object3D, Piece>();
  private set?: QuestSet;
  constructor(ctx: Ctx, o: SetOpts) { this.ctx = ctx; this.o = o; }

  private pieces(set: QuestSet | undefined): Map<string, Piece> { return set ? (set.data.pieces ??= new Map<string, Piece>()) : new Map(); }
  private free(kind: string, at: XZ, r: number) {
    const set = questWorld(this.ctx).find(this.o.key);
    let best: [string, Piece] | null = null;
    for (const [id, p] of this.pieces(set)) if (!p.busy && p.kind === kind && set!.get(id) === p && dist(p.at, at) < r && (!best || dist(p.at, at) < dist(best[1].at, at))) best = [id, p];
    return best;
  }
  near(kind: string, at: XZ, r: number): XZ | null { return this.free(kind, at, r)?.[1].at ?? null; }

  put(kind: string, at: XZ, make: () => THREE.Object3D, o: { spin?: number; size?: number } = {}): THREE.Object3D {
    const old = this.free(kind, at, 1.5), set = this.open(), pieces = this.pieces(set);
    const id = old?.[0] ?? `${kind}${++serial}`;
    const piece = set.keep<Piece>(id, {
      ...this.resting(pieces, id, at), size: o.size ?? 2,
      build: () => { const p: Piece = { kind, o: make(), at: [at[0], at[1]], busy: true, spin: o.spin ?? 0 }; set.root.add(p.o); pieces.set(id, p); return p; },
    });
    piece.busy = true;
    this.mine.set(piece.o, piece);
    return piece.o;
  }
  open() {
    if (this.set?.held) return this.set;
    const set = (this.set = questWorld(this.ctx).take(this.o)), pieces = this.pieces(set);
    for (const [k, p] of pieces) if (set.get(k) === p) set.keep<Piece>(k, { ...this.resting(pieces, k, p.at), build: () => p });
    return set;
  }
  private resting(pieces: Map<string, Piece>, id: string, at: XZ) {
    const ctx = this.ctx;
    return {
      at: (p: Piece): XZ => (p.o.parent ? xz(p.o) : at), size: 2, blocks: false,
      rest: (p: Piece) => { p.busy = false; p.at = xz(p.o); },
      drop: (p: Piece) => { p.o.removeFromParent(); if (pieces.get(id) === p) pieces.delete(id); },
      idle: (p: Piece, dt: number) => spin(p, dt, ctx),
    };
  }
  update(dt: number) { if (this.set?.held) for (const p of this.pieces(this.set).values()) if (!p.busy) spin(p, dt, this.ctx); }
  leave(o?: THREE.Object3D) {
    for (const [k, m] of o ? [[o, this.mine.get(o)] as const] : [...this.mine]) {
      if (!m) continue;
      this.mine.delete(k);
      m.busy = false; m.at = xz(k);
    }
  }
}

export const take = (w: QuestWorld, key: string, at: XZ, r: number, layout = '1') => w.take({ key, area: { at: [at[0], at[1]], r }, layout, indoor: false });

export function beyond(start: XZ, pts: XZ[], r = 10): Area {
  const out: XZ[] = [];
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i], b = pts[i + 1] ?? a, n = Math.max(1, Math.ceil(dist(a, b) / 20));
    for (let k = 0; k < n; k++) { const q: XZ = [a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]; if (dist(q, start) > 60) out.push(q); }
  }
  return { path: out.length ? out : [[start[0] + 100, start[1]]], r };
}

const starts = new WeakMap<object, Map<string, (h: PackHost, rides: Rides) => void>>();
export function onStart(net: object, id: string, f: (h: PackHost, rides: Rides) => void) {
  let m = starts.get(net);
  if (!m) starts.set(net, (m = new Map()));
  m.set(id, f);
}
export function raiseStarts(rides: Rides, only?: string) {
  for (const [id, f] of starts.get(rides.net) ?? []) if (!only || only === id) try { f(rides.h, rides); } catch (e) { console.warn('[activities] veo start', e); }
}

export function fixture(h: PackHost, o: SetOpts, id: string, stage: (set: QuestSet, h: PackHost) => void) {
  const w = questWorld(h.ctx);
  let mine: QuestSet | undefined;
  w.fixture({ ...o, activity: id, open: (q) => !q.active || (q.active.id === id && !!mine && w.find(o.key) === mine), stage: (set, q) => { mine = set; stage(set, q); } });
}
