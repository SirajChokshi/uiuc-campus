import type { Building, Road, XZ } from '../../../core/data.ts';
import { isDrivable, yawForward, yawFromDir, type RoadHit } from '../../../core/geo.ts';
import { doorNear, type Scene } from '../../pedestrians/actors/cover.ts';
import type { Actor } from '../../pedestrians/api.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import type { Footprint } from '../../world/api.ts';
import { kerbside } from '../bugseat/kerbside.ts';
import { under } from '../entry-cast/door.ts';
import { dist } from '../graph.ts';
import { attempt, beside, frame, yawTo, type World } from './world.ts';

const street = (r: Road) => isDrivable(r) && r.kind !== 'service' && !r.tunnel && !r.bridge;
const drivable = (r: Road) => isDrivable(r) && !r.tunnel;
const walkway = (r: Road) => (r.kind === 'footway' || r.kind === 'path') && !r.tunnel && r.tags?.footway !== 'crossing';
const SOFT = /grass|dirt|soil|lawn|mulch|sand|leaves|gravel/;

const ROOM = 0.55;
const BESIDE: readonly (readonly [number, number])[] = [[1.05, 0.35], [-1.05, 0.45], [0.3, 1.2], [1.9, 0.2], [-1.9, 0.3], [1.3, 1.2], [-1.3, 1.3], [2.7, 0.4], [-2.7, 0.4], [0, 2]];

export interface Post { at: XZ; yaw: number }

const roads = (w: World, p: XZ, r: number, f: (r: Road) => boolean): RoadHit[] => w.ctx.geo?.roadsNear?.(p[0], p[1], r, f) ?? [];
const nearest = (w: World, p: XZ, r: number, f: (r: Road) => boolean): RoadHit | undefined => w.ctx.geo?.nearestRoad?.(p[0], p[1], r, f) ?? undefined;

function inFootprint(f: Footprint, [x, z]: XZ, pad: number) {
  const q = frame({ position: { x: f.x, z: f.z } as Vehicle['position'], yaw: f.yaw || 0 }, x, z);
  return Math.abs(q.r) < f.w / 2 + pad && Math.abs(q.b) < f.d / 2 + pad;
}

class Ground {
  private w: World;
  private cars: Vehicle[];
  private stuff: Footprint[];
  private y: number;
  constructor(w: World, at: XZ, reach: number) {
    this.w = w;
    this.cars = (w.S.vehicles?.all ?? []).filter((v) => v?.size && Math.abs(v.speed || 0) < 2 && Math.hypot(v.position.x - at[0], v.position.z - at[1]) < reach + 8);
    this.stuff = attempt(() => w.S.world?.footprintsNear?.(at[0], at[1], reach) ?? [], []);
    this.y = w.ground(at);
  }
  road(p: XZ) {
    const s = this.w.sites;
    return s?.onRoadway ? s.onRoadway(p) : roads(this.w, p, 20, drivable).some((h) => h.dist < h.road.width / 2 + 0.8);
  }
  free(p: XZ, pad = ROOM) {
    if (this.w.sites?.blocked(p, pad)) return false;
    if (this.cars.some((v) => under(v, p, pad))) return false;
    if (this.stuff.some((f) => inFootprint(f, p, pad * 0.7))) return false;
    const W = this.w.S.world;
    if (W?.surfaceAt?.(p[0], p[1], this.y) === 'water') return false;
    return Math.abs(this.w.ground(p, this.y) - this.y) < 1.5;
  }
  paved(p: XZ) {
    const s = this.w.S.world?.surfaceAt?.(p[0], p[1], this.y);
    return !!s && !SOFT.test(s) && s !== 'asphalt';
  }
  open(a: XZ, b: XZ) { const s = this.w.sites; return !s || ((s.clearLine?.(a, b) ?? true) && !s.fenced?.(a, b)); }
}

function outward(w: World, at: XZ, yaw: number): { out: XZ; road?: RoadHit } {
  const [fx, fz] = yawForward(yaw), back: XZ = [-fx, -fz];
  const near = roads(w, at, 30, drivable).filter((h) => h.dist < 30);
  const cost = (h: RoadHit) => h.dist - h.road.width / 2 + Math.abs(h.dx * fx + h.dz * fz) * 6 + (h.road.kind === 'service' ? 4 : 0);
  const road = near.sort((p, q) => cost(p) - cost(q))[0];
  if (!road) return { out: back };
  const side = (at[0] - road.x) * -road.dz + (at[1] - road.z) * road.dx;
  const k = Math.abs(side) > 0.5 ? Math.sign(side) : (-road.dz * back[0] + road.dx * back[1] >= 0 ? 1 : -1);
  return { out: [-road.dz * k, road.dx * k], road };
}

export function posts(w: World, at: XZ, yaw: number, n: number): Post[] {
  yaw = Number.isFinite(yaw) ? yaw : 0;
  return attempt(() => find(w, at, yaw, n), Array.from({ length: n }, (_, i) => ({ at: [at[0] + i * 1.1, at[1]] as XZ, yaw })));
}

function find(w: World, at: XZ, yaw: number, n: number): Post[] {
  const g = new Ground(w, at, 24), { out, road } = outward(w, at, yaw), along: XZ = [-out[1], out[0]];
  const off = (p: XZ, a: number, o: number): XZ => [p[0] + along[0] * a + out[0] * o, p[1] + along[1] * a + out[1] * o];
  let base = at;
  if (road && g.road(at)) {
    const edge = road.road.width / 2 + 1.6;
    base = [road.x + out[0] * edge, road.z + out[1] * edge];
  }
  const path = roads(w, base, 7, walkway).filter((h) => Math.abs(h.dx * along[0] + h.dz * along[1]) > 0.7).sort((a, b) => a.dist - b.dist)[0];
  const tries: { p: XZ; cost: number }[] = [];
  const add = (c: XZ, lean: number) => {
    for (const a of [0, 1.5, -1.5, 3, -3, 5, -5, 8, -8]) for (const o of [0, 0.8, 1.6, -0.6, 2.6]) tries.push({ p: off(c, a, o), cost: Math.abs(a) + Math.abs(o) * 1.5 + lean });
  };
  add(base, 0);
  if (path && path.dist > 1) {
    const e = Math.max(0, path.road.width / 2 - 0.5);
    add([path.x - out[0] * e, path.z - out[1] * e], -3 + path.dist * 0.3);
  }
  tries.sort((a, b) => a.cost - b.cost);
  let lead: XZ | undefined, spare: XZ | undefined, looked = 0;
  for (const { p } of tries) {
    if (g.road(p) || !g.free(p)) continue;
    if (road && !g.open([road.x, road.z], p)) continue;
    if (g.paved(p) || !w.S.world?.surfaceAt) { lead = p; break; }
    spare ??= p;
    if (++looked > 14) break;
  }
  lead ??= spare;
  if (!lead) {
    const o = w.sites?.open?.(base, 30, ROOM);
    lead = o && g.free(o, 0.3) ? o : base;
  }
  const [fx, fz] = yawForward(yaw), face = -(fx * out[0] + fz * out[1]) > 0.8 ? yaw : yawFromDir(-out[0], -out[1]), list: Post[] = [{ at: lead, yaw: face }];
  for (let i = 1; i < n; i++) {
    const order = i % 2 ? BESIDE : BESIDE.map(([a, o]) => [-a, o] as const);
    let spot: XZ | undefined;
    for (const [a, o] of order) {
      const p = off(lead, a, o);
      if (list.some((q) => dist(q.at, p) < 0.9) || g.road(p) || !g.free(p, 0.4) || !g.open(lead, p)) continue;
      spot = p; break;
    }
    spot ??= off(lead, (i % 2 ? 1 : -1) * 1.1, 0);
    const mid: XZ = [(lead[0] + spot[0]) / 2 - out[0] * 1.6, (lead[1] + spot[1]) / 2 - out[1] * 1.6];
    list.push({ at: spot, yaw: yawTo(spot, mid) });
  }
  return list;
}

export function meeting(w: World, home: XZ, v: Vehicle, k: number): XZ | null {
  return attempt(() => {
    const car: XZ = [v.position.x, v.position.z], road = nearest(w, home, 30, street) ?? nearest(w, home, 20, drivable);
    if (!road) return null;
    const ahead = (car[0] - home[0]) * road.dx + (car[1] - home[1]) * road.dz;
    const slide = Math.max(-12, Math.min(12, ahead)) + (k ? (k % 2 ? 1.2 : -1.2) : 0);
    if (Math.abs(ahead) < 4) return null;
    const g = new Ground(w, home, 20);
    for (const back of [0, 2, 4, 6]) {
      const s = slide - Math.sign(slide) * back, p: XZ = [home[0] + road.dx * s, home[1] + road.dz * s];
      if (!g.road(p) && g.free(p, 0.4) && g.open(home, p)) return p;
    }
    return null;
  }, null);
}

export function curbSide(w: World, v: Vehicle, to?: XZ): XZ {
  const goal = to ?? beside(v, 5, 0);
  return attempt(() => {
    const h = nearest(w, [v.position.x, v.position.z], 14, street);
    if (h && h.dist < h.road.width / 2 + 2) {
      const [fx, fz] = yawForward(v.yaw), mid = frame(v, h.x, h.z).r;
      if (Math.abs(fx * h.dx + fz * h.dz) > 0.7 && Math.abs(mid) >= 0.8) return beside(v, -Math.sign(mid) * 5, 0);
    }
    return kerbside(w.ctx, v, goal);
  }, goal);
}

export interface Way { at: XZ;   door: boolean }

const enterable = (b: Building) => !/^(canopy|utility|parking|greenhouse)$/.test(b.kind ?? '');
const doorsOf = (w: World, b: Building) => attempt(() => w.S.buildings?.entrances?.(b) ?? b.entrances ?? [], b.entrances ?? []);

function doorstep(w: World, to: XZ, from: XZ, a: Actor): XZ | null {
  const geo = w.ctx.geo;
  if (!geo?.buildingsNear) return null;
  const scene = { buildings: (x: number, z: number, r: number) => geo.buildingsNear(x, z, r), world: { entrances: (b: Building) => doorsOf(w, b) } } as unknown as Scene;
  const inside = geo.buildingAt?.(to[0], to[1]);
  const found: { b: Building; e: NonNullable<Building['entrances']>[number]; cost: number }[] = [];
  for (const b of inside ? [inside] : geo.buildingsNear(to[0], to[1], 14)) {
    if (!enterable(b)) continue;
    for (const e of doorsOf(w, b)) {
      if (!e?.at || e.door === 'overhead' || (e as { doorY?: number }).doorY !== undefined || /garage|loading|emergency/.test(e.kind ?? '')) continue;
      const d = dist(e.at, to);
      if (!inside && d > 12) continue;
      found.push({ b, e, cost: d + dist(e.at, from) * 0.25 });
    }
  }
  found.sort((p, q) => p.cost - q.cost);
  for (const { b, e } of found.slice(0, 4)) {
    const [fx, fz] = yawForward(e.yaw ?? 0);
    for (let k = 0.8; k < 3.4; k += 0.4) {
      const p: XZ = [e.at[0] + fx * k, e.at[1] + fz * k];
      if (!(a.open ? a.open(p[0], p[1], 0.32) : !w.sites?.blocked(p, 0.3))) continue;
      if (roads(w, p, 16, street).some((h) => h.dist < h.road.width / 2) || dist(p, from) > 90) break;
      if (doorNear(scene, p[0], p[1])) return p;
      break;
    }
  }
  return null;
}

export function atDoor(w: World, p: XZ) {
  const geo = w.ctx.geo;
  if (!geo?.buildingsNear) return false;
  const scene = { buildings: (x: number, z: number, r: number) => geo.buildingsNear(x, z, r), world: { entrances: (b: Building) => doorsOf(w, b) } } as unknown as Scene;
  return attempt(() => !!doorNear(scene, p[0], p[1]), false);
}

export function wayOff(w: World, from: XZ, to: XZ | undefined, a: Actor, k: number): Way {
  const here = w.here(), away = dist(here, from) > 0.5 ? yawTo(here, from) : a.yaw || 0;
  return attempt((): Way => {
    const far = to ? dist(from, to) : 0;
    if (to && far < 80) {
      const d = doorstep(w, to, from, a);
      if (d) return { at: d, door: true };
    }
    const yaw = (to && far > 3 ? yawTo(from, to) : away) + (k ? (k % 2 ? 0.25 : -0.25) : 0);
    if (to && far >= 8 && far <= 40 && !w.sites?.blocked(to, 0.3) && !w.sites?.onRoadway?.(to)) return { at: to, door: false };
    const s = w.sites;
    if (s?.nearby) return { at: s.nearby(from, 18, 32, yaw), door: false };
    const [fx, fz] = yawForward(yaw), r = to && far >= 8 ? Math.min(far, 30) : 24;
    return { at: [from[0] + fx * r, from[1] + fz * r], door: false };
  }, { at: to ?? from, door: false });
}
