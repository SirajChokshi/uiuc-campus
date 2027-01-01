import { insetsOf } from '../../core/insets.ts';
import type { Area, Building, Entrance, Road, XZ } from '../../core/data.ts';
import { SpatialHash, boundsOf, inPolygon, isDrivable, yawForward, yawFromDir, type RoadHit } from '../../core/geo.ts';
import type { Ctx, Quality } from '../../core/types.ts';
import type { TreeInfo } from '../nature/api.ts';
import type { Storefront } from '../signage/api.ts';
import type { StreetProp } from '../world/api.ts';
import { homeApproach } from '../homes/approach.ts';
import { seeded, type Kit, type V3 } from './kit.ts';

export type Rect = [number, number, number, number];
export interface View { name: string; eye: V3; at: V3; time?: number }

export interface Content {
  views: View[];
  plan(s: Site): void;
}

export type Footing = 'solid' | 'flat' | 'wall' | 'overhead' | 'free';

export interface Collider { w: number; h: number; d?: number; x?: number; y?: number; z?: number; round?: boolean }
export interface Lamp { at: V3; color?: number; power?: number; range?: number }

export interface ItemOpts {
  kind: string;
  x: number; z: number;
  yaw?: number;
  y?: number;
  r?: number;
  footing?: Footing;
  host?: string;
  draw: (k: Kit) => void;
  collide?: Collider | Collider[];
  lamps?: Lamp[];
  cover?: boolean;
  minor?: boolean;
  clear?: ClearOpts;
}
export interface ClearOpts { door?: number; approach?: number; road?: number; prop?: number; path?: number; crossing?: number; buildings?: boolean; onRoad?: boolean }

export interface Item extends Required<Pick<ItemOpts, 'kind' | 'x' | 'y' | 'z' | 'yaw' | 'r' | 'draw'>> {
  zone: string; id: string; footing: Footing; host?: string; collide: Collider[]; lamps: Lamp[]; minor: boolean; cover?: boolean;
}

export interface Edge { x: number; z: number; yaw: number; along: number; road: Road;   side: 1 | -1; dist: number }

export interface Wall { building: Building; a: XZ; b: XZ; len: number; nx: number; nz: number; yaw: number; at(u: number, out?: number): XZ }

export const inRect = (q: Rect, x: number, z: number) => x >= q[0] && x < q[2] && z >= q[1] && z < q[3];

export class Occupancy {
  hash = new SpatialHash<Item>(16);
  lines?: SpatialHash<[XZ, XZ]>;
  laid?: SpatialHash<XZ[][]>;
  add(i: Item) { this.hash.insert(i, { minX: i.x - i.r - 2, minZ: i.z - i.r - 2, maxX: i.x + i.r + 2, maxZ: i.z + i.r + 2 }); }
}

const segDist = (x: number, z: number, a: XZ, b: XZ) => {
  const dx = b[0] - a[0], dz = b[1] - a[1], l = dx * dx + dz * dz, t = l ? Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / l)) : 0;
  return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t);
};

const propSize = (p: StreetProp) => p.radius ?? (/shelter/.test(p.kind) ? 2.2 : /fountain|statue/.test(p.kind) ? 2.5 : /bench|rack|share|planter|picnic|cabinet|dumpster|table/.test(p.kind) ? 1.1 : 0.3);

export class Site {
  readonly ctx: Ctx;
  readonly zone: string;
  readonly rects: Rect[];
  readonly quality: Quality;
  readonly rng: () => number;
  readonly items: Item[] = [];
  readonly refused: { kind: string; x: number; z: number; why: string }[] = [];
  private occ: Occupancy;
  private doors = new Map<string, Entrance[]>();
  private n = 0;
  private areaList?: Area[];

  constructor(ctx: Ctx, zone: string, rects: Rect[], occ = new Occupancy()) {
    this.ctx = ctx; this.zone = zone; this.rects = rects; this.occ = occ; this.quality = ctx.config.quality; this.rng = seeded(zone);
  }
  get services() { return this.ctx.services; }
  seeded(name: string) { return seeded(`${this.zone}/${name}`); }
  inside(x: number, z: number) { return this.rects.some((q) => inRect(q, x, z)); }
  ground(x: number, z: number) { const t = this.ctx.geo.height(x, z); return this.ctx.services.world?.groundY(x, z, t + 0.3) ?? t; }
  surface(x: number, z: number) { return this.ctx.services.world?.surfaceAt(x, z, this.ctx.geo.height(x, z) + 0.3) ?? 'grass'; }
  paved(x: number, z: number) {
    if (!this.occ.laid) {
      this.occ.laid = new SpatialHash<XZ[][]>(32);
      for (const p of this.ctx.services.world?.patches ?? []) if (p.trees) this.occ.laid.insert(p.polygon, boundsOf(p.polygon[0]));
    }
    return (this.occ.laid.at(x, z) ?? []).some((p) => inPolygon(p, x, z));
  }
  onWalk(x: number, z: number, pad = 0) { return this.ctx.geo.roadsNear(x, z, pad + 8, (q) => !isDrivable(q) && q.kind !== 'rail').some((h) => h.dist < (h.road.width || 1.8) / 2 + pad); }

  roads(name: RegExp | string, all = false): Road[] {
    const ok = (r: Road) => (typeof name === 'string' ? r.name === name : !!r.name && name.test(r.name));
    return this.ctx.data.roads.filter((r) => (all || isDrivable(r)) && ok(r) && r.points.some(([x, z]) => this.inside(x, z)));
  }
  road(x: number, z: number, r = 60, filter: (r: Road) => boolean = isDrivable): RoadHit | undefined { return this.ctx.geo.nearestRoad(x, z, r, filter); }
  props(x: number, z: number, r: number, kind?: string | RegExp): StreetProp[] {
    const l = this.ctx.services.world?.propsNear?.(x, z, r) ?? [];
    return kind === undefined ? l : l.filter((p) => (typeof kind === 'string' ? p.kind === kind : kind.test(p.kind)));
  }
  trees(x: number, z: number, r: number): TreeInfo[] { return this.ctx.services.nature?.treesNear(x, z, r) ?? []; }
  fronts(filter: (f: Storefront) => boolean = () => true): Storefront[] {
    return (this.ctx.services.signage?.all ?? []).filter((f) => this.inside(f.center[0], f.center[1]) && filter(f));
  }
  areas(kind?: Area['kind']): Area[] {
    this.areaList ??= this.ctx.data.areas.filter((a) => a.polygon?.[0]?.some(([x, z]) => this.inside(x, z)));
    return kind ? this.areaList.filter((a) => a.kind === kind) : this.areaList;
  }
  areaAt(x: number, z: number) { return this.areas().find((a) => inPolygon(a.polygon, x, z)); }
  buildings(filter: (b: Building) => boolean = () => true): Building[] {
    return this.ctx.data.buildings.filter((b) => b.polygon?.[0]?.length > 2 && this.inside(b.polygon[0][0][0], b.polygon[0][0][1]) && filter(b));
  }
  building(id: string) { return this.ctx.geo.buildings.get(id); }
  entrances(b: Building): Entrance[] {
    let e = this.doors.get(b.id);
    if (!e) this.doors.set(b.id, (e = this.ctx.services.buildings?.entrances(b) ?? b.entrances ?? []));
    return e;
  }
  walls(b: Building, minLen = 2): Wall[] {
    const ring = b.polygon[0], out: Wall[] = [];
    let s = 0;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) s += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    const sg = s > 0 ? 1 : -1;
    for (let i = 0; i < ring.length; i++) {
      let a = ring[i], c = ring[(i + 1) % ring.length];
      const len = Math.hypot(c[0] - a[0], c[1] - a[1]);
      if (len < minLen) continue;
      const nx = ((c[1] - a[1]) / len) * sg, nz = (-(c[0] - a[0]) / len) * sg;
      if ((c[0] - a[0]) * nz - (c[1] - a[1]) * nx < 0) [a, c] = [c, a];
      const ux = (c[0] - a[0]) / len, uz = (c[1] - a[1]) / len, A = a;
      out.push({ building: b, a, b: c, len, nx, nz, yaw: yawFromDir(nx, nz), at: (u, o = 0) => [A[0] + ux * u + nx * o, A[1] + uz * u + nz * o] });
    }
    return out;
  }
  covered(x: number, z: number, w: number, y0: number, y1: number) {
    for (const f of this.ctx.services.signage?.near(x, z, 40 + w / 2) ?? []) for (const c of f.cover ?? []) {
      if (c.top <= c.bottom || c.top < y0 || c.bottom > y1) continue;
      const [fx, fz] = yawForward(c.yaw), dx = x - c.center[0], dz = z - c.center[1];
      if (Math.abs(dx * fx + dz * fz) < 1.5 && Math.abs(dz * fx - dx * fz) < (c.width + w) / 2) return true;
    }
    return false;
  }
  furnished(x: number, z: number, r = 0.5): string | null {
    const S = this.ctx.services;
    const before = (c: XZ, yaw: number, w: number, back: number, out: number) => {
      const [fx, fz] = yawForward(yaw), dx = x - c[0], dz = z - c[1], a = dx * fx + dz * fz;
      return a > -back - r && a < out + r && Math.abs(dz * fx - dx * fz) < w / 2 + r;
    };
    if (S.world?.polesNear?.(x, z, r + 0.6).length) return 'pole';
    for (const f of S.signage?.near(x, z, 40) ?? []) {
      if (f.mode === 'kiosk' && Math.hypot(f.center[0] - x, f.center[1] - z) < r + f.width / 2 + 1.5) return 'kiosk';
      if (f.business.patio && f.mode === 'full' && before(f.center, f.yaw, f.width, 1, 5)) return 'patio';
      for (const c of f.cover ?? []) if (c.bottom === c.top && before(c.center, c.yaw, c.width + 0.5, 1, 1)) return 'sign';
    }
    if (S.nature?.bedsOf) for (const b of this.ctx.geo.buildingsNear(x, z, 8)) for (const p of S.nature.bedsOf(b)) if (Math.hypot(p.x - x, p.z - z) < r + 6 && before([p.x, p.z], p.yaw, p.sx, p.sz / 2, p.sz / 2)) return 'planting';
    return null;
  }
  lift(x: number, z: number) { const t = this.ctx.geo.height(x, z); return (this.ctx.services.world?.groundY(x, z, t + 0.3) ?? t) - t; }
  onRoad(x: number, z: number, pad = 0) { return this.roadAt(x, z, pad) !== null; }
  private roadAt(x: number, z: number, pad: number): Road | null {
    let close: Road | null = null;
    for (const h of this.ctx.geo.roadsNear(x, z, 30 + pad)) {
      if (h.road.tunnel) continue;
      const edge = h.dist - (h.road.width || 3) / 2;
      if (h.road.kind === 'rail') { if (edge < pad + 1) return h.road; continue; }
      if (!isDrivable(h.road) || h.road.bridge) continue;
      if (edge < pad) return h.road;
      if (edge < pad + 8) close ??= h.road;
    }
    if (!close || !this.ctx.services.world) return null;
    const kind = this.surface(...this.centre(close, x, z));
    const wet = (a: number, b: number) => { const l = this.lift(a, b); return l > 0.03 && l < 0.06 && this.surface(a, b) === kind; };
    if (wet(x, z)) return close;
    if (pad > 0.05) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) if (wet(x + a * pad, z + b * pad)) return close;
    return null;
  }
  private centre(r: Road, x: number, z: number): XZ { const h = this.ctx.geo.nearestRoad(x, z, 60, (q) => q === r); return h ? [h.x, h.z] : r.points[0]; }
  curb(x: number, z: number, nx: number, nz: number, road: Road) {
    const hw = (road.width || 6) / 2;
    if (!this.ctx.services.world) return hw;
    const kind = this.surface(x, z);
    for (let d = Math.max(0.5, hw - 1); d < hw + 8; d += 0.2) {
      const a = x + nx * d, b = z + nz * d, l = this.lift(a, b);
      if (l > 0.08 || l < 0.03 || this.surface(a, b) !== kind) return Math.max(d, hw);
    }
    return hw;
  }
  edges(roads: Road[], step: number, out = 1.2, o: { phase?: number; margin?: number; side?: 1 | -1 } = {}): Edge[] {
    const res: Edge[] = [], margin = o.margin ?? 6;
    for (const r of roads) {
      if (r.bridge || r.tunnel) continue;
      let total = 0;
      for (let i = 1; i < r.points.length; i++) total += Math.hypot(r.points[i][0] - r.points[i - 1][0], r.points[i][1] - r.points[i - 1][1]);
      let acc = 0, next = margin + ((o.phase ?? 0) % step);
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1], b = r.points[i], L = Math.hypot(b[0] - a[0], b[1] - a[1]);
        if (L < 1e-3) continue;
        const dx = (b[0] - a[0]) / L, dz = (b[1] - a[1]) / L;
        for (; next <= acc + L && next <= total - margin; next += step) {
          for (const side of [1, -1] as const) {
            if (o.side && o.side !== side) continue;
            const t = next - acc, cx = a[0] + dx * t, cz = a[1] + dz * t;
            if (!this.rects.some((q) => inRect([q[0] - 20, q[1] - 20, q[2] + 20, q[3] + 20], cx, cz))) continue;
            const off = (this.curb(cx, cz, -dz * side, dx * side, r) + out) * side, x = cx - dz * off, z = cz + dx * off;
            if (this.inside(x, z)) res.push({ x, z, yaw: yawFromDir(dz * side, -dx * side), along: yawFromDir(dx, dz), road: r, side, dist: next });
          }
        }
        acc += L;
      }
    }
    return res;
  }

   
  blocked(x: number, z: number, r: number, footing: Footing = 'solid', o: ClearOpts = {}): string | null {
    if (!this.inside(x, z)) return 'outside zone';
    if (footing === 'free' || footing === 'overhead') return null;
    const { geo, services: S, data } = this.ctx;
    const busy = footing === 'solid';
    if (footing !== 'wall' && S.world?.cuts?.clears(x, z, r + 0.2)) return 'cut ground';
    if (!o.onRoad && footing !== 'wall') {
      const road = this.roadAt(x, z, busy ? r + (o.road ?? 0.25) : 0);
      if (road) return `road ${road.name ?? road.kind}`;
    }
    if (busy && o.path !== undefined && geo.roadsNear(x, z, o.path + r, (q) => !isDrivable(q)).length) return 'path';
    if (busy && S.landmarks?.list.some((l) => !l.buildingId && Math.hypot(l.at[0] - x, l.at[1] - z) < 14 + r)) return 'landmark';
    for (const b of geo.buildingsNear(x, z, r + 5)) {
      if (!(b.height > 0)) continue;
      if (busy) {
        if (o.buildings !== false && (inPolygon(b.polygon, x, z) || b.polygon[0].some((p, i, q) => segDist(x, z, p, q[(i + 1) % q.length]) < r))) return `building ${b.id}`;
        for (const e of this.entrances(b)) if (this.doorHit(x, z, r, e.at, e.yaw, (o.door ?? 1.2) + Math.max(0, ((e.width ?? 1.5) - 1.5) / 2), o.approach)) return 'door';
      } else if (footing === 'flat' && o.buildings !== false && inPolygon(b.polygon, x, z)) return `building ${b.id}`;
    }
    if (!busy) return null;
    const gap = o.crossing ?? 1.2;
    if (gap > 0 && !o.onRoad) for (const h of geo.roadsNear(x, z, r + gap + 2, (q) => !isDrivable(q))) {
      const cross = h.road.tags?.footway === 'crossing' || !!h.road.tags?.crossing;
      if (cross ? h.dist < r + gap : h.road.kind === 'cycleway' && h.dist < r + (h.road.width || 2) / 2) return cross ? 'crossing' : 'cycleway';
    }
    if (!this.occ.lines) {
      const L = (this.occ.lines = new SpatialHash<[XZ, XZ]>(16));
      for (const p of data.props ?? []) if (p.points && /fence|wall|hedge|chain/.test(p.kind)) for (let i = 1; i < p.points.length; i++) L.insert([p.points[i - 1], p.points[i]], boundsOf([p.points[i - 1], p.points[i]]));
      for (const f of S.world?.alleys?.().fences ?? []) for (let i = 1; i < f.length; i++) L.insert([f[i - 1], f[i]], boundsOf([f[i - 1], f[i]]));
    }
    if (homeApproach(data)(x, z, r)) return 'home';
    if (o.prop !== 0 && this.occ.lines.query(x, z, r + 0.3).some(([a, b]) => segDist(x, z, a, b) < r + 0.3)) return 'fence';
    for (const f of S.signage?.near(x, z, 30) ?? []) if (this.doorHit(x, z, r, f.door, f.yaw, o.door ?? 1.2, o.approach)) return 'shop door';
    for (const p of this.props(x, z, r + 10)) if (Math.hypot(p.x - x, p.z - z) < r + propSize(p) + (o.prop ?? 0.5)) return `prop ${p.kind}`;
    for (const t of this.trees(x, z, r + 3)) if (Math.hypot(t.x - x, t.z - z) < r + t.trunk + 0.6) return 'tree';
    for (const t of data.transit?.stops ?? []) if (Math.hypot(t.at[0] - x, t.at[1] - z) < r + 4) return 'bus stop';
    for (const h of data.homes ?? []) if (h.spawn && Math.hypot(h.spawn.at[0] - x, h.spawn.at[1] - z) < r + 6) return 'home';
    for (const i of this.occ.hash.at(x, z) ?? []) if (i.footing === 'solid' && Math.hypot(i.x - x, i.z - z) < r + i.r + 0.15) return `item ${i.kind}`;
    return null;
  }
  free(x: number, z: number, r = 0.5, o?: ClearOpts) { return !this.blocked(x, z, r, 'solid', o); }
  private doorHit(x: number, z: number, r: number, at: XZ, yaw: number, half: number, reach = 6) {
    const dx = x - at[0], dz = z - at[1];
    if (dx * dx + dz * dz > 100) return false;
    if (Math.hypot(dx, dz) < r + half) return true;
    if (!Number.isFinite(yaw)) return false;
    const [fx, fz] = yawForward(yaw), ahead = dx * fx + dz * fz;
    return ahead > -0.5 && ahead < reach && Math.abs(dz * fx - dx * fz) < r + half;
  }

  private hostAt(x: number, z: number) {
    let best = 3, id: string | undefined;
    for (const b of this.ctx.geo.buildingsNear(x, z, 3)) {
      const d = inPolygon(b.polygon, x, z) ? 0 : Math.min(...b.polygon[0].map((p, i, q) => segDist(x, z, p, q[(i + 1) % q.length])));
      if (d < best) { best = d; id = b.id; }
    }
    return id;
  }

  put(o: ItemOpts): Item | null {
    const footing = o.footing ?? 'solid', r = o.r ?? 0.5, why = this.blocked(o.x, o.z, r, footing, o.clear)
      ?? ((footing === 'free' || footing === 'overhead') && this.ctx.services.world?.cuts?.clears(o.x, o.z, 0.2) && (o.y ?? -1e9) < this.ctx.geo.grade(o.x, o.z) + 1 && !this.ctx.geo.buildingAt(o.x, o.z) ? 'cut ground' : null);
    if (why) { this.refused.push({ kind: o.kind, x: o.x, z: o.z, why }); return null; }
    const it: Item = {
      zone: this.zone, id: `${this.zone}:${o.kind}:${this.n++}`, kind: o.kind, x: o.x, y: o.y ?? this.ground(o.x, o.z), z: o.z, yaw: o.yaw ?? 0, r,
      draw: o.draw, footing, host: o.host ?? (footing === 'wall' ? this.hostAt(o.x, o.z) : undefined), collide: o.collide ? [o.collide].flat() : [], lamps: o.lamps ?? [], minor: !!o.minor, cover: o.cover,
    };
    if (r < 4 && insetsOf(this.ctx).holds(it.x, it.y, it.z, footing === 'wall' || footing === 'overhead' || footing === 'flat' ? 0.4 : 1.5)) { this.refused.push({ kind: o.kind, x: o.x, z: o.z, why: 'inset' }); return null; }
    this.items.push(it); this.occ.add(it);
    return it;
  }
  near(o: ItemOpts, reach = 4, step = 0.5): Item | null {
    const yaw = o.yaw ?? 0, ux = Math.cos(yaw), uz = -Math.sin(yaw);
    for (let d = 0; d <= reach; d += step) for (const sg of d ? [1, -1] : [1]) {
      const x = o.x + ux * d * sg, z = o.z + uz * d * sg;
      if (!this.blocked(x, z, o.r ?? 0.5, o.footing ?? 'solid', o.clear)) return this.put({ ...o, x, z });
    }
    this.refused.push({ kind: o.kind, x: o.x, z: o.z, why: this.blocked(o.x, o.z, o.r ?? 0.5, o.footing ?? 'solid', o.clear) ?? '' });
    return null;
  }
}
