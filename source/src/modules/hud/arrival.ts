import { playBounds } from '../../cutover/build-bounds.ts';
import { arriving } from '../heroes/arrival.ts';
import { atShop } from './nsave/counter.ts';
import type { Area, Bounds, Building, Business, Road, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, isDrivable, SpatialHash, wrapAngle, yawForward, yawFromDir } from '../../core/geo.ts';
import { GROUP, groups, RAPIER, refreshQueries } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import type { InteriorsEntrance } from '../interiors/api.ts';
import { displaced, faceBack, shutOut } from './nsave/landing.ts';
import { clamp, dist, edgeDist, freeSpot, isXZ, landingSpot, validPoly } from './util.ts';

export interface Goal {
  at: XZ;
  yaw?: number;
  building?: Building;
  doors?: Door[];
  only?: boolean;
  back?: number;
  sight?: { key?: string; radius: number };
  area?: Area;
  shop?: Business;
}
type Ok = (p: XZ, away?: number, far?: number, roofed?: boolean) => boolean;
type Door = InteriorsEntrance & { step?: XZ };
export interface Arrival { at: XZ; yaw?: number; y?: number;   door?: Door }

const FRONT: Record<string, XZ> = { alma_mater: [-0.64, -0.77], morrow_plots: [0, 1] };

const traffic = (r: Road) => (isDrivable(r) && r.kind !== 'service') || r.kind === 'rail';
const street = (r: Road) => isDrivable(r) || r.kind === 'rail';
const walkable = (r: Road) => r.kind !== 'rail' && !r.tunnel;

const WALLS = GROUP.static | GROUP.vehicle | GROUP.prop;
const DOWN = { x: 0, y: -1, z: 0 }, UP = { x: 0, y: 1, z: 0 }, ID = { x: 0, y: 0, z: 0, w: 1 };
const RISE = 0.45;

const DOORSTEP = [[2.4, 0], [1.9, 0], [2.8, 0], [2.2, 1], [2.2, -1], [1.4, 0], [2, 1.8], [2, -1.8], [3.5, 0], [4.5, 0], [6, 0], [8, 0]];

function* around([x, z]: XZ, max: number, start = 0): Generator<XZ> {
  yield [x, z];
  for (let r = 1; r <= max; r += r < 6 ? 0.8 : r < 20 ? 2 : r < 60 ? 5 : 12) {
    const n = Math.min(24, Math.max(8, Math.round(r * 3)));
    for (let i = 0; i < n; i++) {
      const a = start + ((i % 2 ? (i + 1) / 2 : -i / 2) / n) * Math.PI * 2;
      yield [x - Math.sin(a) * r, z - Math.cos(a) * r];
    }
  }
}
const fan = (step: number, max: number) => { const o = [0]; for (let a = step; a <= max + 1e-6; a += step) o.push(a, -a); return o; };

export class Arrivals {
  private ctx: Ctx;
  private water = new SpatialHash<{ a: Area; b: Bounds }>(64);
  private body?: RAPIER.Capsule;
  private torso?: RAPIER.Capsule;
  private ray?: RAPIER.Ray;
  private traps: XZ[] = [];

  constructor(ctx: Ctx) {
    this.ctx = ctx;
    for (const a of ctx.data.areas ?? []) if (a.kind === 'water' && validPoly(a)) { const b = boundsOf(a.polygon[0]); this.water.insert({ a, b }, b); }
  }

  wet(x: number, z: number): Area | undefined {
    for (const { a, b } of this.water.at(x, z) ?? []) if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && inPolygon(a.polygon, x, z)) return a;
    return undefined;
  }
  private inside([x, z]: XZ) { const b = playBounds(this.ctx.data.manifest.bounds); return x > b.minX + 4 && x < b.maxX - 4 && z > b.minZ + 4 && z < b.maxZ - 4; }
  private fit([x, z]: XZ): XZ { const b = playBounds(this.ctx.data.manifest.bounds); return [clamp(x, b.minX + 5, b.maxX - 5), clamp(z, b.minZ + 5, b.maxZ - 5)]; }
  private dry(x: number, z: number) { return !this.water.query(x, z, 1.2).some(({ a }) => inPolygon(a.polygon, x, z) || a.polygon.some((r) => edgeDist(r, x, z) < 1.2)); }
  private busy(x: number, z: number, f: (r: Road) => boolean, pad = 0.6) { return this.ctx.geo.roadsNear(x, z, 25, f).some((h) => !h.road.tunnel && h.dist < (h.road.width || 4) / 2 + pad); }
  private clear(x: number, z: number, m = 0.8) {
    const g = this.ctx.geo;
    return !g.buildingAt(x, z) && !g.buildingAt(x + m, z) && !g.buildingAt(x - m, z) && !g.buildingAt(x, z + m) && !g.buildingAt(x, z - m);
  }
  private open(p: XZ, roads: (r: Road) => boolean = traffic, pad = 0.6) { return this.inside(p) && this.clear(p[0], p[1]) && this.dry(p[0], p[1]) && !this.busy(p[0], p[1], roads, pad); }
  private landmark(p: XZ) { return (this.ctx.services.landmarks?.list ?? []).find((l) => !l.buildingId && l.radius < 12 && dist(l.at, p) < l.radius + 1); }

  private ground(x: number, z: number) { const y = this.ctx.services.world?.groundY(x, z); return y !== undefined && Number.isFinite(y) ? y : this.ctx.geo.height(x, z); }
  private cast(x: number, y: number, z: number, dir: { x: number; y: number; z: number }, max: number, mask: number) {
    const r = this.ray!;
    r.origin.x = x; r.origin.y = y; r.origin.z = z; r.dir.x = dir.x; r.dir.y = dir.y; r.dir.z = dir.z;
    return this.ctx.physics.world.castRayAndGetNormal(r, max, true, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.player, mask));
  }
  private floor(x: number, top: number, z: number, depth: number) {
    const h = this.cast(x, top, z, DOWN, depth, GROUP.ground | GROUP.static);
    return h && h.timeOfImpact > 0 && Math.abs(h.normal.y) > 0.7 ? top - h.timeOfImpact : undefined;
  }
  private free(x: number, y: number, z: number, wide = true) {
    return !this.ctx.physics.world.intersectionWithShape({ x, y: y + 1.1, z }, ID, wide ? this.body! : this.torso!, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.player, WALLS));
  }
  private prepare() {
    this.body ??= new RAPIER.Capsule(0.35, 0.38);
    this.torso ??= new RAPIER.Capsule(0.35, 0.27);
    this.ray ??= new RAPIER.Ray({ x: 0, y: 0, z: 0 }, { x: 0, y: -1, z: 0 });
    refreshQueries(this.ctx.physics);
    this.traps = [];
  }

  private escapes(x: number, y: number, z: number, far: number, start: number) {
    const S = 0.7, dirs = [0, 1, 2, 3, 4, 5, 6, 7].map((i) => yawForward(Math.round(start / (Math.PI / 4)) * (Math.PI / 4) + i * (Math.PI / 4)));
    const step = (px: number, py: number, pz: number, [dx, dz]: XZ) => {
      const n = this.floor(px + dx * S, py + RISE + 0.05, pz + dz * S, RISE + 0.9);
      return n !== undefined && !this.cast(px, py + 1, pz, { x: dx, y: 0, z: dz }, S, WALLS) && this.free(px + dx * S, n, pz + dz * S, false) ? n : undefined;
    };
    for (const i of [0, 1, 7, 2, 6, 4]) {
      let px = x, py = y, pz = z, ok = true;
      for (let k = 0; k < far / S && ok; k++) { const n = step(px, py, pz, dirs[i]); if (n === undefined) ok = false; else { px += dirs[i][0] * S; py = n; pz += dirs[i][1] * S; } }
      if (ok) return true;
    }
    const seen = new Set(['0,0']), todo: [number, number, number, number][] = [];
    const push = (i: number, j: number, h: number) => {
      const c: [number, number, number, number] = [i, j, h, Math.hypot(i, j) * S];
      let k = todo.length;
      while (k > 0 && todo[k - 1][3] > c[3]) k--;
      todo.splice(k, 0, c);
    };
    push(0, 0, y);
    for (let n = 0; todo.length && n < 220; n++) {
      const [i, j, h, d] = todo.pop()!;
      if (d >= far) return true;
      const px = x + i * S, pz = z + j * S;
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const key = `${i + a},${j + b}`;
        if (seen.has(key)) continue;
        const f = step(px, h, pz, [a, b]);
        if (f !== undefined) { seen.add(key); push(i + a, j + b, f); }
      }
    }
    return false;
  }

  private stand([x, z]: XZ, away: number, far = 10, roofed = false, lift = 0.6, slack = 1.5): number | undefined {
    const g = this.ground(x, z);
    if (this.traps.length > 60 || this.traps.some(([tx, tz]) => Math.abs(tx - x) < slack && Math.abs(tz - z) < slack)) return undefined;
    const low = this.floor(x, g + 1.2, z, 4);
    const y = low !== undefined && low - g <= lift && this.free(x, low, z) ? low : lift > 0.6 ? this.floor(x, g + lift + 0.6, z, lift + 0.6) : undefined;
    if (y === undefined || y - g > lift || !this.free(x, y, z)) return undefined;
    if (!roofed && this.cast(x, y + 0.5, z, UP, 60, GROUP.static)) return undefined;
    if (this.escapes(x, y, z, far, away)) return y;
    this.traps.push([x, z]);
    return undefined;
  }

  private beside(at: XZ, yaw: number, away: number, far: number, roofed: boolean, goal?: XZ, facade = 0.7): Arrival | undefined {
    const [x, z] = at, y = this.stand(at, away, far, roofed, 1.8, 0.9);
    if (y === undefined) return undefined;
    if (goal) {
      const len = dist(at, goal);
      if (this.cast(x, y + 1.2, z, { x: (goal[0] - x) / len, y: 0, z: (goal[1] - z) / len }, Math.max(0.3, len - facade), GROUP.static)) return undefined;
    }
    return y - this.ground(x, z) > 0.6 || this.ctx.geo.buildingAt(x, z) ? { at, yaw, y } : { at, yaw };
  }

  

  find(goal: Goal, live: boolean): Arrival {
    const r = this.plan(goal, live);
    if (!live || !goal.shop) return r;
    return atShop(this.ctx, goal.shop, r, { ground: ([x, z]) => this.ground(x, z),
      stand: (p, yaw, away, to, slack) => (this.inside(p) && !this.wet(p[0], p[1]) && !this.busy(p[0], p[1], traffic, 0.3) ? this.beside(p, yaw, away, 8, true, to, slack) : undefined) });
  }

  private plan(goal: Goal, live: boolean): Arrival {
    if (live) this.prepare();
    const ok: Ok = (p, away = 0, far, roofed) => !live || this.stand(p, away, far, roofed) !== undefined;
    if (goal.building) {
      const r = this.door(goal.building, live, ok, goal.doors, goal.only);
      if (r?.y !== undefined && goal.doors) r.door = goal.doors.find((d) => d.doorY === r.y && dist(d.at, r.at) < 2);
      if (r) return r;
    }
    const [gx, gz] = goal.at, face = (p: XZ) => (dist(p, goal.at) > 0.5 ? yawFromDir(gx - p[0], gz - p[1]) : goal.yaw);
    let at = this.fit(goal.at), facing = false;
    const out = goal.yaw ?? 0;

    if (goal.sight) {
      const r = this.view(goal, ok);
      if (r) return r;
      facing = true;
    } else if (goal.back) {
      facing = true;
      const any = goal.yaw === undefined;
      for (const back of [goal.back, goal.back * 0.7, goal.back * 1.2]) for (const t of fan(Math.PI / 8, any ? Math.PI - 0.1 : Math.PI / 2)) {
        const a = out + t, [fx, fz] = yawForward(a), p: XZ = [gx + fx * back, gz + fz * back], yaw = wrapAngle(a + Math.PI);
        if (!this.open(p) || this.landmark(p)) continue;
        const r = live ? this.beside(p, yaw, a, 8, !any) : { at: p, yaw };
        if (r) return r;
      }
    } else if (goal.area) {
      const r = this.grounds(goal, ok);
      if (r) return r;
    }

    const pool = this.wet(at[0], at[1]);
    if (pool) { const p = this.shore(pool, at, ok); if (p) return { at: p, yaw: face(p) }; facing = true; }
    const lm = this.landmark(at);
    if (lm) { const r = this.view({ at: lm.at, sight: { key: lm.key, radius: lm.radius } }, ok); if (r) return r; }
    const curb = this.curb(at);
    if (curb) at = curb;
    if (goal.building || this.ctx.geo.buildingAt(at[0], at[1])) facing = true;
    if (goal.building) { const r = this.ctx.geo.nearestRoad(at[0], at[1], 250, walkable); if (r) at = this.curb([r.x, r.z]) ?? [r.x, r.z]; }
    const p = this.near(at, ok, out) ?? this.fit(freeSpot(this.ctx.geo, at));
    return { at: p, yaw: facing ? face(p) : goal.yaw };
  }

  private curb([x, z]: XZ): XZ | undefined {
    const road = this.ctx.geo.nearestRoad(x, z, 25, street);
    if (!road || road.dist >= road.road.width / 2 + 0.6) return undefined;
    const side = (x - road.x) * -road.dz + (z - road.z) * road.dx < 0 ? -1 : 1, o = (road.road.width / 2 + 1.8) * side;
    return [road.x - road.dz * o, road.z + road.dx * o];
  }

  private near(at: XZ, ok: Ok, start = 0, max = 200): XZ | undefined {
    let seen = 0;
    for (const p of around(at, max, start)) {
      if (!this.open(p, street, 0.8) || this.landmark(p)) continue;
      if (++seen > 40 && seen % 4) continue;
      if (ok(p, start, 12)) return p;
    }
    for (const p of around(at, 40, start)) if (this.open(p) && ok(p, start, 8, true)) return p;
    return undefined;
  }

  private door(b: Building, live: boolean, ok: Ok, chosen?: Door[], only = false): Arrival | undefined {
    const ways = chosen ?? this.ctx.services.interiors?.waysIn?.(b.id);
    const es = ((ways?.length ? ways : this.ctx.services.buildings?.entrances(b) ?? b.entrances ?? []) as Door[]).filter((e) => isXZ(e?.at));
    const main = ways?.length ? es[0] : es.find((e) => e.main) ?? es[0];
    if (!main) return undefined;
    const rest = only ? es.filter((e) => e !== main).slice(0, 3) : es.filter((e) => e !== main && outside(b, e)).sort((p, q) => dist(p.at, main.at) - dist(q.at, main.at)).slice(0, 3);
    for (const e of live ? [main, ...rest].filter((d) => !shutOut(this.ctx, d)) : [main, ...rest]) {
      const yaw = Number.isFinite(e.yaw) ? e.yaw : 0, [fx, fz] = yawForward(yaw);
      const spot = (d: number, s = 0): XZ => [e.at[0] + fx * d - fz * s, e.at[1] + fz * d + fx * s];
      if (typeof e.doorY === 'number' && Number.isFinite(e.doorY)) {
        const ph = this.ctx.physics;
        if (!live) this.prepare();
        const hit = landingSpot(e.at, [fx, fz], e.doorY, (x, z, y) => ph.raycast({ x, y: y + 0.6, z }, DOWN, 1.2, GROUP.ground | GROUP.static)?.point.y, e.doorReach);
        if (hit) return { at: hit, yaw: wrapAngle(yaw + Math.PI), y: e.doorY };
      }
      const tryAt = (d: number, side: number, facade?: number): Arrival | undefined => {
        const p = spot(d, side), face = side ? wrapAngle(yawFromDir(e.at[0] - p[0], e.at[1] - p[1])) : wrapAngle(yaw + Math.PI);
        if (!this.inside(p) || this.wet(p[0], p[1]) || this.busy(p[0], p[1], traffic, 0.3)) return undefined;
        return live ? this.beside(p, face, yaw, 10, true, e.at, facade) : { at: p, yaw: face };
      };
      if (isXZ(e.step)) {
        const len = dist(e.step, e.at), k = len > 2.6 ? 2.6 / len : 1, p: XZ = [e.at[0] + (e.step[0] - e.at[0]) * k, e.at[1] + (e.step[1] - e.at[1]) * k];
        if (len > 0.8 && this.inside(p) && !this.wet(p[0], p[1]) && !this.busy(p[0], p[1], traffic, 0.3)) {
          const face = wrapAngle(yawFromDir(e.at[0] - p[0], e.at[1] - p[1]));
          const r = live ? this.beside(p, face, yaw, 10, true, e.at) : { at: p, yaw: face };
          if (r) return r;
        }
      }
      for (const [d, side] of DOORSTEP) { const r = tryAt(d, side); if (r) return r; }
      for (const d of [2.4, 2.8, 1.9, 1.4]) { const r = tryAt(d, 0, 2.2); if (r) return r; }
    }
    const yaw = main.yaw || 0, [fx, fz] = yawForward(yaw);
    const p = this.near([main.at[0] + fx * 3, main.at[1] + fz * 3], ok, yaw, 80);
    return p && { at: p, yaw: yawFromDir(main.at[0] - p[0], main.at[1] - p[1]) };
  }

  private view(goal: Goal, ok: Ok): Arrival | undefined {
    const { at: c, sight } = goal, r = sight!.radius, front = sight!.key && Object.hasOwn(FRONT, sight!.key) ? FRONT[sight!.key] : undefined;
    let out = goal.yaw;
    if (front) out = yawFromDir(front[0], front[1]);
    else if (out === undefined) {
      const path = this.ctx.geo.nearestRoad(c[0], c[1], 80, (q) => walkable(q) && q.kind !== 'steps');
      out = path && path.dist > 1 ? yawFromDir(path.x - c[0], path.z - c[1]) : Math.PI;
    }
    const gap = clamp(r * 0.8, 2.5, 5), area = r > 15 ? goal.area?.polygon : undefined;
    const order = fan(Math.PI / 8, Math.PI - 0.1).flatMap((t) => [0, 2.5, 5, 9, 14].map((extra) => ({ t, extra, cost: Math.abs(t) * 12 + extra }))).sort((p, q) => p.cost - q.cost);
    for (const { t, extra } of order) {
      const a = out + t, [fx, fz] = yawForward(a);
      let d = r + gap + extra;
      if (area) { for (d = 4; d < r * 1.3 && inPolygon(area, c[0] + fx * d, c[1] + fz * d); d++); d += 2 + extra; }
      const p: XZ = [c[0] + fx * d, c[1] + fz * d];
      if (this.open(p, street, 1) && ok(p, a, 12)) return { at: p, yaw: wrapAngle(a + Math.PI) };
    }
    return undefined;
  }

  private shore(a: Area, from: XZ, ok: Ok): XZ | undefined {
    const ring = a.polygon[0], bank: { p: XZ; cost: number; out: number }[] = [];
    let carry = 0;
    for (let i = 0; i < ring.length; i++) {
      const [ax, az] = ring[i], [bx, bz] = ring[(i + 1) % ring.length], len = Math.hypot(bx - ax, bz - az);
      if (len < 0.01) continue;
      let nx = -(bz - az) / len, nz = (bx - ax) / len;
      if (inPolygon([ring], ax + (bx - ax) / 2 + nx * 0.3, az + (bz - az) / 2 + nz * 0.3)) { nx = -nx; nz = -nz; }
      for (; carry < len; carry += 8) {
        const q: XZ = [ax + ((bx - ax) * carry) / len, az + ((bz - az) * carry) / len];
        for (const off of [3, 7]) {
          const p: XZ = [q[0] + nx * off, q[1] + nz * off];
          if (this.open(p, street, 1.5)) { bank.push({ p, cost: dist(p, from) + off, out: yawFromDir(nx, nz) }); break; }
        }
      }
      carry -= len;
    }
    const best = bank.sort((m, n) => m.cost - n.cost).slice(0, 24);
    for (const c of best) { const r = this.ctx.geo.nearestRoad(c.p[0], c.p[1], 60, walkable); c.cost += (r ? r.dist : 60) * 3; }
    return best.sort((m, n) => m.cost - n.cost).find((c) => ok(c.p, c.out, 12))?.p;
  }

  private grounds(goal: Goal, ok: Ok): Arrival | undefined {
    const a = goal.area!, c = this.fit(goal.at);
    const pool = a.kind === 'water' ? a : this.wet(c[0], c[1]);
    if (pool) { const p = this.shore(pool, c, ok); return p && { at: p, yaw: yawFromDir(c[0] - p[0], c[1] - p[1]) }; }
    if (a.kind === 'pitch' || a.kind === 'track') {
      const r = this.ctx.geo.nearestRoad(c[0], c[1], 150, (q) => walkable(q) && q.kind !== 'service');
      if (r) { const p = this.near(this.curb([r.x, r.z]) ?? [r.x, r.z], ok, 0, 30); if (p) return { at: p, yaw: yawFromDir(c[0] - p[0], c[1] - p[1]) }; }
    }
    return undefined;
  }
}

function outside(b: Building, e: InteriorsEntrance) {
  const [fx, fz] = yawForward(e.yaw || 0);
  return e.doorY !== undefined || !inPolygon(b.polygon, e.at[0] + fx * 2.5, e.at[1] + fz * 2.5);
}

interface Trips<T> { arrival(s: T, live?: boolean, skip?: Door[]): Arrival; arrived?(s: T, at: XZ): void }

export function arrive<T>(ctx: Ctx, places: Trips<T>, s: T) { return arriving(() => landings(ctx, places, s)); }

async function landings<T>(ctx: Ctx, places: Trips<T>, s: T) {
  const P = ctx.services.player, here = (): XZ => [P.position.x, P.position.z];
  let to = await land(ctx, places, s, []);
  const skip: Door[] = [];
  while (to.door && skip.length < 3 && dist(here(), to.at) > 1.2) {
    skip.push(to.door);
    const next = places.arrival(s, false, skip);
    if (next.door && skip.includes(next.door)) break;
    to = await land(ctx, places, s, skip);
  }
  if (to.y !== undefined && displaced(ctx, to)) to = await faceBack(ctx, to);
  places.arrived?.(s, here());
  return to;
}

async function land<T>(ctx: Ctx, places: Trips<T>, s: T, skip: Door[]) {
  const P = ctx.services.player, guess = places.arrival(s, false, skip);
  await P.teleport(guess.at[0], guess.at[1], guess.yaw, guess.y);
  if (!ctx.physics || (guess.y !== undefined && !displaced(ctx, guess))) return guess;
  const to = places.arrival(s, true, skip), turned = to.yaw !== undefined && Math.abs(wrapAngle(to.yaw - (guess.yaw ?? P.yaw))) > 0.05;
  if (turned || to.y !== undefined || Math.hypot(P.position.x - to.at[0], P.position.z - to.at[1]) > 0.3) await P.teleport(to.at[0], to.at[1], to.yaw, to.y);
  return to;
}
