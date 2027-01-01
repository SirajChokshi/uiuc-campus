import { adopted } from '../crew.ts';
import type { XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { GROUP } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type {} from '../../traffic/api.ts';
import type { Vehicle, VehiclesService } from '../../vehicles/api.ts';
import type { Driver } from '../driver.ts';
import { dist } from '../nav.ts';
import { RESPONSE, type Wanted } from '../wanted.ts';

export const WITNESS = 45;
export const CALL = 130;
export const NOTICE = { drive: 80, foot: 45 };
export const ON_FOOT = 40;
const DECIDE = 6;
const SHAKEN = 8;

export interface Patrol {
  v: Vehicle; d: Driver; y: number; mode: string; crew: number; sees: boolean;
  age: number; repath: number; cutting: boolean; pulling: boolean; edge?: unknown;
}

export interface NearbyHost {
  wanted: Wanted; cars: Patrol[]; cops: { car?: unknown }[];
  q: { cars: number; cops: number };
  known: XZ; bust: unknown;
  readonly indoors: boolean;
  obs: { sees(ax: number, az: number, bx: number, bz: number): boolean; clear(ax: number, az: number, bx: number, bz: number): boolean };
  skater?: { rolling: boolean };
  tac: { pinned: boolean; sight(r: number): number; limit(had: boolean): number;   veil?: { clear(x: number, y: number, z: number, r: number): boolean }; pacer: { unit: unknown }; bumper: { unit: unknown }; box: { has(c: Patrol): boolean }; cutoff: { posts: Map<Patrol, unknown> } };
  makeCar(x: number, z: number, yaw: number, mode: 'patrol'): Patrol | null;
  enlist(c: Patrol): void;
  dropCar(c: Patrol, remove: boolean): void;
  groundY(x: number, z: number, near?: number): number;
  inView(x: number, z: number): boolean;
}

export const inTraffic = (v: Vehicle) => v.kind === 'police' && v.owner === 'traffic';

export function fitOut(V: VehiclesService, v: Vehicle, make: () => Patrol | null): Patrol | null {
  const own = Object.prototype.hasOwnProperty.call(V, 'spawn'), spawn = V.spawn;
  let given = false;
  V.spawn = (...a) => { if (given) return spawn.apply(V, a); given = true; return v; };
  try {
    const c = make();
    return c?.v === v ? c : null;
  } finally {
    if (own) V.spawn = spawn; else delete (V as Partial<VehiclesService>).spawn;
  }
}

export class Nearby {
  private ctx: Ctx;
  private h: NearbyHost;
  private shaken = new Map<Vehicle, number>();
  private struck: { v: Vehicle; t: number } | null = null;
  private calm: Patrol[] = [];
  private fresh = new WeakMap<Patrol, number>();

  constructor(ctx: Ctx, h: NearbyHost) {
    this.ctx = ctx; this.h = h;
    ctx.events.on('traffic:handover', ({ vehicle: v, reason }) => {
      if (reason === 'stolen') { this.shaken.delete(v); return; }
      if (!inTraffic(v) || v.driver !== 'ai' || v.unoccupied) return;
      for (const [o, t] of this.shaken) if (ctx.time - t > SHAKEN) this.shaken.delete(o);
      this.shaken.set(v, ctx.time);
    });
  }

  private get S() { return this.ctx.services; }
  private get P() { return this.ctx.services.player; }

  crewed(v: Vehicle) {
    if (!inTraffic(v) || v.unoccupied || v.health <= 0 || v === this.P?.vehicle) return false;
    const T = this.S.traffic;
    if (!T || T.driver?.(v)) return false;
    const loose = this.ctx.time - (this.shaken.get(v) ?? -99) < SHAKEN;
    if (T.info?.(v)) { if (v.driver !== 'ai') return false; }
    else if (!loose || (v.driver !== 'ai' && v.driver !== 'none')) return false;
    const s = this.S.vehicles.status?.(v);
    return !s || (s.drivable && !s.flipped);
  }

  rammed(v: Vehicle) {
    if (!this.crewed(v)) return false;
    this.struck = { v, t: this.ctx.time };
    return true;
  }

  private strays(x: number, z: number, r: number) {
    const out: Vehicle[] = [], all = this.S.vehicles?.all;
    if (!all) return out;
    for (const v of all) if (v.kind === 'police' && Math.abs(v.position.x - x) < r && Math.abs(v.position.z - z) < r && dist(v.position.x, v.position.z, x, z) < r && this.crewed(v)) out.push(v);
    return out;
  }

  witnessed(x: number, z: number) {
    for (const v of this.strays(x, z, WITNESS)) if (Math.abs(v.position.y - this.P.position.y) < 6 && this.h.obs.sees(v.position.x, v.position.z, x, z)) return true;
    return false;
  }

  private room() {
    const L = this.h.wanted.level;
    return Math.min(this.P.mode === 'foot' && L >= 3 ? [0, 1, 2, 3, 3, 4][L] : RESPONSE[L].cars, this.h.q.cars);
  }

  private pack() { return this.h.cars.filter((c) => c.v.health > 0 && (c.mode === 'chase' || c.mode === 'search' || c.mode === 'parked')); }

  watch() { this.calm = this.h.cars.filter((c) => c.mode === 'patrol' || c.mode === 'leave'); }

  begin() {
    const h = this.h, [x, z] = h.known;
    for (const c of this.calm) if (c.mode === 'chase') this.fresh.set(c, this.ctx.time);
    this.calm = [];
    if (h.indoors) return;
    const hit = this.struck && this.ctx.time - this.struck.t < 1 && this.crewed(this.struck.v) ? this.struck.v : null;
    this.struck = null;
    const gap = (v: Vehicle) => (v === hit ? -1 : dist(v.position.x, v.position.z, x, z));
    const list = this.strays(x, z, CALL).sort((a, b) => gap(a) - gap(b));
    for (const v of list) {
      if (v === hit) { this.join(v); continue; }
      if (this.pack().length >= this.room()) break;
      const c = this.adopt(v);
      if (c) { h.enlist(c); this.fresh.set(c, this.ctx.time); }
    }
  }

  pullUp(c: Patrol) {
    const at = this.fresh.get(c);
    if (at === undefined) return;
    const h = this.h, p = this.P, d = c.d;
    if (this.ctx.time - at > DECIDE || c.pulling) { this.fresh.delete(c); return; }
    if (p.mode !== 'foot' || h.skater?.rolling || h.indoors || c.crew <= 0 || h.cops.length >= h.q.cops) return;
    const { x, z } = p.position, gap = dist(d.x, d.z, x, z);
    if (gap > ON_FOOT || !h.obs.clear(d.x, d.z, x, z)) return;
    const [fx, fz] = yawForward(d.yaw), ahead = (x - d.x) * fx + (z - d.z) * fz;
    const gain = gap - Math.max(12, Math.sqrt(Math.max(0, gap * gap - ahead * ahead)));
    const away = ((x - d.x) * p.velocity.x + (z - d.z) * p.velocity.z) / (gap || 1);
    if (ahead > 0 && gain > 8 && gap > 16) return;
    if (ahead > 0 && away > 5) return;
    this.fresh.delete(c);
    c.pulling = true;
  }

  look(): boolean {
    const h = this.h, w = h.wanted, p = this.P;
    if (!w.level || w.searching || w.gaveUp || w.spent || h.bust || h.indoors || h.tac.pinned) return false;
    if (p.mode !== 'drive' && p.mode !== 'foot') return false;
    const { x, z } = p.position, most = NOTICE[p.mode];
    let reach = -1;
    const sees = (cx: number, cy: number, cz: number) => {
      if (dist(cx, cz, x, z) >= most) return false;
      if (reach < 0) reach = this.reach(most);
      return this.sees(cx, cy, cz, reach);
    };
    for (const c of h.cars) {
      if (c.mode !== 'patrol' || c.crew <= 0 || c.v.health <= 0 || c.v.driver !== 'ai') continue;
      if (sees(c.d.x, c.y, c.d.z) && this.join(c)) return true;
    }
    for (const v of this.strays(x, z, most)) if (sees(v.position.x, v.position.y, v.position.z) && this.join(v)) return true;
    return false;
  }

  private reach(most: number) {
    const env = this.S.env, t = this.h.tac;
    let r = most * (1 - 0.25 * (env?.night ?? 0));
    if (env?.weather === 'fog') r *= 0.6; else if (env?.weather === 'rain' || env?.weather === 'storm' || env?.weather === 'snow') r *= 0.85;
    return Math.min(r, t.sight(r), t.limit(false));
  }

  private sees(x: number, y: number, z: number, r: number) {
    const p = this.P.position, dx = p.x - x, dy = p.y - y, dz = p.z - z, d = Math.hypot(dx, dz);
    if (r <= 0 || d > r || Math.abs(dy) > 6) return false;
    if (d < 6) return true;
    if (!this.h.obs.sees(x, z, p.x, p.z) || this.h.tac.veil?.clear(x, y, z, r) === false) return false;
    const l = Math.hypot(dx, dy, dz), hit = this.ctx.physics.raycast({ x, y: y + 1.6, z }, { x: dx / l, y: dy / l, z: dz / l }, l, GROUP.static);
    return !(hit && /landmark|building/i.test(hit.tag?.kind ?? '') && hit.dist < l - 1.5 && hit.dist > 1);
  }

  private join(who: Patrol | Vehicle) {
    const h = this.h, pack = this.pack(), full = pack.length >= this.room(), out = full ? this.furthest(pack) : null;
    if (full && !out && pack.length > this.room()) return false;
    const c = 'd' in who ? who : this.adopt(who);
    if (!c) return false;
    if (out) this.relieve(out);
    h.enlist(c);
    c.sees = true;
    this.fresh.set(c, this.ctx.time);
    return true;
  }

  private furthest(pack: Patrol[]) {
    const { x, z } = this.P.position, t = this.h.tac;
    let best: Patrol | null = null, far = -1;
    for (const c of pack) {
      if (c === t.pacer.unit || c === t.bumper.unit || t.box.has(c) || this.h.cops.some((o) => o.car === c)) continue;
      const d = dist(c.d.x, c.d.z, x, z);
      if (d > far) { far = d; best = c; }
    }
    return best;
  }

  private relieve(c: Patrol) {
    const h = this.h, { x, z } = this.P.position;
    h.tac.cutoff.posts.delete(c);
    if (dist(c.d.x, c.d.z, x, z) > 60 && !h.inView(c.d.x, c.d.z)) { h.dropCar(c, true); return; }
    c.mode = 'leave'; c.v.siren = false; c.sees = false; c.age = 0; c.repath = 0;
    c.cutting = c.pulling = false; c.edge = undefined; c.d.setPath([]);
  }

  private adopt(v: Vehicle): Patrol | null {
    const h = this.h, S = this.S, { x, y, z } = v.position, yaw = v.yaw, speed = Math.max(0, v.speed);
    const loose = v.kinematic === false && this.shaken.has(v), l = loose ? v.body?.linvel() : null, a = loose ? v.body?.angvel() : null;
    const lin = l && { x: l.x, y: l.y, z: l.z }, ang = a && { x: a.x, y: a.y, z: a.z };
    S.traffic.release(v);
    this.shaken.delete(v);
    v.control(0, 0, 0);
    adopted.add(v);
    const c = fitOut(S.vehicles, v, () => h.makeCar(x, z, yaw, 'patrol'));
    adopted.delete(v);
    if (!c) { v.owner = 'traffic'; v.driver = 'ai'; S.traffic.cruise?.(v); return null; }
    c.crew = 1; c.y = h.groundY(x, z, y); c.d.speed = speed;
    v.indicator = null;
    v.place(x, c.y, z, yaw, speed);
    if (lin && Math.hypot(lin.x, lin.z) > 1 && v.giveWay?.({ by: this.P.vehicle ?? v, closing: 10, struck: 10, striking: 0, jolt: 8 })) {
      v.setKinematic(false);
      v.body?.setLinvel(lin, true);
      if (ang) v.body?.setAngvel(ang, true);
      const [fx, fz] = yawForward(yaw);
      c.d.speed = lin.x * fx + lin.z * fz;
    }
    return c;
  }
}
