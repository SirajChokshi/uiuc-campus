import type { Area, Bounds, Building, XZ } from '../../../core/data.ts';
import { boundsOf, inPolygon, SpatialHash, yawForward, yawFromDir, type RoadHit } from '../../../core/geo.ts';
import { GROUP, groups, RAPIER } from '../../../core/physics.ts';
import type { Ctx } from '../../../core/types.ts';
import type { DriveIn, DriveInHost, DriveWay } from '../../buildings/gameplay/drive-ins.ts';
import type { Vehicle } from '../../vehicles/api.ts';
import { clamp, dist, isStreet } from '../nav.ts';
import { isAutoShop } from '../tactics/disguise.ts';

export type { DriveIn, DriveWay };

export interface Lane { way: DriveWay; at: XZ; yaw: number;   cost: number;   len: number }

export interface Cover {
  id: string;
  space: DriveIn;
  box: Bounds;
  lanes: Lane[];
  lane: Lane;
  spray: boolean;
  checked: boolean;
}

export interface Ground {
  hosts(): DriveInHost[];
  spaces(id: string): DriveIn[];
  toDrive(w: DriveWay): number;
  open(l: Lane): boolean;
  shops: XZ[];
}

export const along = (w: Pick<DriveWay, 'at' | 'dir'>, o: number, s = 0): XZ => [w.at[0] + w.dir[0] * o - w.dir[1] * s, w.at[1] + w.dir[1] * o + w.dir[0] * s];
export const local = (w: { at: XZ; dir: XZ }, x: number, z: number): XZ => { const a = x - w.at[0], c = z - w.at[1]; return [a * w.dir[0] + c * w.dir[1], c * w.dir[0] - a * w.dir[1]]; };

export const BAY = { len: 8.4, half: 2, least: 1.7 };
const SPREAD = 400;
const REACH = 12;

export function lanesOf(d: DriveIn, toDrive: Ground['toDrive'], bay = false): Lane[] {
  const out: Lane[] = [];
  for (const w of d.ways) {
    let o: number, len = 5.4;
    if (bay) {
      if (w.width < BAY.least * 2 + 0.2 || w.depth < 6 || w.clear < 2.5) continue;
      len = Math.min(BAY.len, w.depth - 0.3);
      o = w.through ? Math.min(w.depth / 2, 9) : Math.min(w.depth - len / 2 - 0.2, 9);
    } else o = d.kind === 'hall' ? Math.min(14, w.depth - 3) : w.through ? Math.min(w.depth / 2, 7) : Math.min(w.depth - 2.9, 7);
    const off = d.kind === 'hall' ? 0 : toDrive(w);
    if (off > REACH) continue;
    const cost = off * 1.5 + (14 - w.run) * 0.6 - Math.min(w.width, 5) - Math.min(w.depth, 10) * 0.3 + (w.through && d.kind === 'undercroft' ? 3 : 0);
    out.push({ way: w, at: along(w, o), yaw: yawFromDir(w.dir[0], w.dir[1]), cost, len });
  }
  return out.sort((a, b) => a.cost - b.cost);
}

export function under(c: Cover, x: number, z: number) {
  const b = c.box;
  return x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ && c.space.roof.some((r) => inPolygon([r], x, z));
}

export function shelters(c: Cover, v: Pick<Vehicle, 'position' | 'yaw' | 'size'>) {
  const { x, y, z } = v.position;
  if (y > c.space.top - 0.5 || !under(c, x, z)) return false;
  const [fx, fz] = yawForward(v.yaw), k = Math.min(1.6, v.size.z * 0.32);
  return under(c, x + fx * k, z + fz * k) && under(c, x - fx * k, z - fz * k);
}

export const fits = (c: Cover, v: Pick<Vehicle, 'size'>) => v.size.x >= 1.2 && v.size.z <= 7 && v.size.y + 0.15 <= c.lane.way.clear && v.size.x + 0.8 <= c.lane.way.width;

const RANK = { hall: -250, undercroft: 0, passage: 60 };

interface Host { b: Building; at: XZ; covers?: Cover[];   rank: number; bay?: boolean; fit?: { c: Cover; lanes: Lane[]; k: number } | null; done?: boolean; rivals?: Host[] }

export class Covers {
  private g: Ground;
  private hosts: Host[] | null = null;
  private known: Cover[] = [];

  constructor(g: Ground) { this.g = g; }

  private get all() {
    if (this.hosts) return this.hosts;
    return (this.hosts = this.g.hosts().filter((h) => h.building.polygon?.[0]?.length).map(({ building: b, room }): Host => {
      const q = boundsOf(b.polygon[0]), at: XZ = [(q.minX + q.maxX) / 2, (q.minZ + q.maxZ) / 2];
      const rank = room >= 6 && b.kind !== 'parking' ? Math.min(1500, ...this.g.shops.map((s) => dist(s[0], s[1], at[0], at[1]))) * 0.25 - room * 40 : Infinity;
      return { b, at, rank };
    }));
  }

  private rivals(h: Host) {
    return (h.rivals ??= this.all.filter((o) => o.rank < Infinity && (o.rank < h.rank || (o.rank === h.rank && o.b.id < h.b.id)) && dist(o.at[0], o.at[1], h.at[0], h.at[1]) < SPREAD));
  }

  private isBay(h: Host): boolean {
    return (h.bay ??= h.rank < Infinity && !!this.bayOf(h) && !this.rivals(h).some((o) => this.isBay(o)));
  }

  private pending(h: Host): Host | null {
    if (!h.covers) return h;
    if (h.rank === Infinity || h.bay !== undefined || !this.bayOf(h)) return null;
    for (const o of this.rivals(h)) {
      const q = this.pending(o);
      if (q) return q;
      if (this.isBay(o)) break;
    }
    return null;
  }

  private bayOf(h: Host) {
    let best = h.fit;
    if (best === undefined) {
      best = null;
      for (const c of this.raw(h)) {
        const lanes = lanesOf(c.space, this.g.toDrive, true);
        if (!lanes.length) continue;
        const w = lanes[0].way, k = lanes[0].cost - Math.min(w.clear, 3.6) * 8 - Math.min(w.depth, 9);
        if (!best || k < best.k) best = { c, lanes, k };
      }
      h.fit = best;
    }
    return best;
  }

  private raw(h: Host) {
    if (!h.covers) {
      h.covers = [];
      this.g.spaces(h.b.id).forEach((space, i) => {
        const lanes = lanesOf(space, this.g.toDrive);
        if (lanes.length) h.covers!.push({ id: `${h.b.id}#${i}`, space, box: boundsOf(space.roof.flat()), lanes, lane: lanes[0], spray: false, checked: false });
      });
    }
    return h.covers;
  }

  private of(h: Host) {
    const l = this.raw(h);
    if (!h.done) {
      h.done = true;
      if (this.isBay(h)) { const { c, lanes } = this.bayOf(h)!; c.spray = true; c.lanes = lanes; c.lane = lanes[0]; }
      this.known.push(...l);
    }
    return l;
  }

  warm(x: number, z: number, r = 900) {
    if (!this.hosts) { this.hosts = this.all; return false; }
    let next: Host | null = null, nd = r;
    for (const h of this.hosts) {
      if (h.done) continue;
      const d = dist(h.at[0], h.at[1], x, z);
      if (d < nd) { nd = d; next = h; }
    }
    if (next) { const q = this.pending(next); if (q) this.raw(q); else this.of(next); }
    return !next;
  }

  over(v: Pick<Vehicle, 'position' | 'yaw' | 'size'>): Cover | null {
    for (const c of this.known) if (shelters(c, v)) return c;
    return null;
  }

  within(x: number, z: number, r: number): Cover[] {
    const out: Cover[] = [];
    for (const h of this.all) if (dist(h.at[0], h.at[1], x, z) < r + 100) for (const c of this.of(h)) if (dist(c.lane.at[0], c.lane.at[1], x, z) < r) out.push(c);
    return out;
  }

  hideouts(v: Pick<Vehicle, 'position' | 'size'> & { yaw?: number; speed?: number }, skip?: ReadonlySet<Cover>, r = 450, n = 2): Cover[] {
    const { x, z } = v.position, [fx, fz] = yawForward(v.yaw ?? 0), moving = (v.speed ?? 0) > 5;
    const k = (c: Cover) => {
      const dx = c.lane.at[0] - x, dz = c.lane.at[1] - z, d = Math.hypot(dx, dz) || 1;
      return d + RANK[c.space.kind] + c.lane.cost * 5 + (moving ? (1 - (dx * fx + dz * fz) / d) * 50 : 0);
    };
    const out: Cover[] = [];
    for (const { c } of this.within(x, z, r).filter((c) => !c.spray && !skip?.has(c) && fits(c, v)).map((c) => ({ c, k: k(c) })).sort((a, b) => a.k - b.k)) {
      if (out.length < n && !out.some((o) => dist(o.lane.at[0], o.lane.at[1], c.lane.at[0], c.lane.at[1]) < 120)) out.push(c);
    }
    return out;
  }

  sprayBays(x = 0, z = 0, r = Infinity, n = Infinity, ok: (c: Cover) => boolean = () => true): Cover[] {
    const d = (h: Host) => dist(h.at[0], h.at[1], x, z), out: Cover[] = [];
    for (const h of this.all.filter((h) => h.rank < Infinity && h.bay !== false && d(h) < r).sort((a, b) => d(a) - d(b))) {
      const c = this.of(h).find((c) => c.spray);
      if (c && ok(c) && out.push(c) >= n) break;
    }
    return out;
  }

  offer(c: Cover, x: number, z: number) {
    c.checked = false;
    if (c.space.kind === 'hall' && !c.spray) c.lanes.sort((a, b) => dist(a.way.at[0], a.way.at[1], x, z) - dist(b.way.at[0], b.way.at[1], x, z));
    c.lane = c.lanes[0];
    return c;
  }

  check(c: Cover) {
    if (c.checked) return true;
    const l = c.lanes.slice(0, 8).find((l) => this.g.open(l));
    if (!l) return false;
    c.lane = l; c.checked = true;
    return true;
  }
}

export const bayHalf = (l: Lane) => clamp(l.way.width / 2 - 0.1, BAY.least, BAY.half);

export function approaches(areas: readonly Area[], road: (x: number, z: number, r: number) => RoadHit | undefined | null): Ground['toDrive'] {
  let lots: SpatialHash<Area> | null = null;
  const memo = new WeakMap<DriveWay, number>();
  return (w) => {
    let out = memo.get(w);
    if (out !== undefined) return out;
    if (!lots) { lots = new SpatialHash<Area>(64); for (const a of areas) if (a.kind === 'parking' && a.polygon?.[0]?.length > 2) lots.insert(a, boundsOf(a.polygon[0])); }
    out = 99;
    for (let o = 0.5; o <= REACH; o += 1) {
      const [x, z] = along(w, -o), h = road(x, z, 12);
      if (h && h.dist < h.road.width / 2 + 0.5) { out = o < 1 ? 0 : o + (isStreet(h.road) ? 2 : 0); break; }
      if (lots.at(x, z)?.some((a) => inPolygon(a.polygon, x, z))) { out = o < 1 ? 0 : o; break; }
    }
    memo.set(w, out);
    return out;
  };
}

export function groundOf(ctx: Ctx): Ground {
  const S = ctx.services, geo = ctx.geo;
  return {
    hosts: () => S.buildings?.driveInHosts?.() ?? [],
    spaces: (id) => S.buildings?.driveIns?.(id) ?? [],
    toDrive: approaches(ctx.data.areas ?? [], (x, z, r) => geo.nearestRoad(x, z, r)),
    open: (l) => {
      const ph = ctx.physics, [end] = local(l.way, l.at[0], l.at[1]), me = S.player.vehicle?.body ?? undefined;
      const rot = { x: 0, y: Math.sin(l.yaw / 2), z: 0, w: Math.cos(l.yaw / 2) }, shape = new RAPIER.Cuboid(1.05, 0.6, 2.2);
      for (let o = -Math.min(5, l.way.run - 2.5); ; o = Math.min(end, o + 2)) {
        const [x, z] = along(l.way, o), y = floorAt(ctx, x, z);
        if (ph.world.intersectionWithShape({ x, y: y + 1.2, z }, rot, shape, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS, groups(GROUP.all, GROUP.static | GROUP.prop | GROUP.vehicle), undefined, me)) return false;
        if (o >= end) return true;
      }
    },
    shops: (ctx.data.businesses ?? []).filter((b) => b?.at && isAutoShop(b)).map((b) => b.at),
  };
}

export function floorAt(ctx: Ctx, x: number, z: number) {
  const t = ctx.geo.height(x, z), y = ctx.services.world?.groundY(x, z, t);
  return y !== undefined && Math.abs(y - t) < 1.5 ? y : t;
}
