import type { Area, Building, Road, XZ } from '../../../../core/data.ts';
import { boundsOf, centroid, inPolygon, isDrivable, ringArea } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Lore } from '../../lore.ts';
import type { Sites } from '../../sites.ts';

export interface Frame { at: XZ; back: XZ }
export const toWorld = (f: Frame, x: number, z: number): XZ => [f.at[0] + f.back[1] * x + f.back[0] * z, f.at[1] - f.back[0] * x + f.back[1] * z];
export const toLocal = (f: Frame, p: XZ): [number, number] => {
  const dx = p[0] - f.at[0], dz = p[1] - f.at[1];
  return [dx * f.back[1] - dz * f.back[0], dx * f.back[0] + dz * f.back[1]];
};
export const frameYaw = (f: Frame) => Math.atan2(f.back[0], f.back[1]);

export interface Room { x0: number; x1: number; z0: number; z1: number }
export interface Thing { x: number; z: number; r: number }

export interface Venue {
  place: string;
  frame: Frame;
  start: XZ; marker: XZ;
  lore?: Lore;
}

export type ThingsNear = (p: XZ, r: number) => Thing[];

const unit = (x: number, z: number): XZ => { const l = Math.hypot(x, z) || 1; return [x / l, z / l]; };
const OFF_LIMITS = /school\b|academy|church|temple|chabad|synagogue|mosque|parish|ministr|chapel|rectory|playground|varsity|tigers|practice/i;
export const unwelcome = (name?: string) => !!name && (UNSUITABLE.test(name) || SOLEMN.test(name) || OFF_LIMITS.test(name));
const isPath = (r: Road) => /footway|path|cycleway|steps/.test(r.kind) && !r.tunnel;

interface Box { c: XZ; u: XZ; hl: number; hw: number }
function ring(a: Area): XZ[] {
  const out: XZ[] = [];
  for (const q of a.polygon[0] ?? []) if (Number.isFinite(q[0]) && Number.isFinite(q[1]) && (!out.length || dist(out[out.length - 1], q) > 0.05)) out.push(q);
  while (out.length > 1 && dist(out[0], out[out.length - 1]) <= 0.05) out.pop();
  return out;
}
function boxOf(r: XZ[]): Box {
  let best: Box = { c: r[0], u: [1, 0], hl: 0, hw: 0 }, least = Infinity;
  const edges = r.map((a, i) => { const b = r[(i + 1) % r.length]; return [dist(a, b), Math.atan2(b[1] - a[1], b[0] - a[0])]; }).sort((a, b) => b[0] - a[0]).slice(0, 12);
  for (const [, t] of edges) {
    const c = Math.cos(t), s = Math.sin(t);
    let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (const [x, z] of r) { const u = x * c + z * s, v = -x * s + z * c; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, v); v1 = Math.max(v1, v); }
    const A = (u1 - u0) * (v1 - v0);
    if (A >= least - 1e-6) continue;
    least = A;
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2, at: XZ = [u * c - v * s, u * s + v * c], hl = (u1 - u0) / 2, hw = (v1 - v0) / 2;
    best = hl >= hw ? { c: at, u: [c, s], hl, hw } : { c: at, u: [-s, c], hl: hw, hw: hl };
  }
  return best;
}
const boxAt = (b: Box, u: number, v: number): XZ => [b.c[0] + b.u[0] * u - b.u[1] * v, b.c[1] + b.u[1] * u + b.u[0] * v];

export class Finder {
  sites: Sites;
  areas: Area[];
  taken: XZ[]; keepOff: XZ[] = [];
  private live?: ThingsNear;
  private mapped?: { x: number; z: number; r: number }[];
  constructor(sites: Sites, live?: ThingsNear, avoid: XZ[] = []) {
    this.sites = sites; this.live = live; this.taken = [...avoid];
    this.areas = (sites.data.areas ?? []).filter((a) => a?.polygon?.[0]?.length >= 3 && a.tags?.indoor !== 'yes');
  }
  things(p: XZ, r: number): Thing[] {
    if (this.live) return this.live(p, r);
    this.mapped ??= (this.sites.data.props ?? []).filter((q) => Array.isArray(q?.at) && !q.points && q.kind !== 'crossing')
      .map((q) => ({ x: q.at[0], z: q.at[1], r: Math.min(5, q.radius || (/statue|fountain|sculpt|monument/.test(q.kind) ? 2.5 : 0.6)) }));
    return this.mapped.filter((t) => Math.abs(t.x - p[0]) < r + t.r && Math.abs(t.z - p[1]) < r + t.r);
  }
  open(p: XZ, m = 0.8) { return !this.sites.blocked(p, m) && !this.sites.onRoadway(p); }

  building(ids: string[], name: RegExp): Building | undefined {
    let best: Building | undefined;
    for (const b of this.sites.buildings) {
      if (ids.includes(b.id)) return b;
      if (!best && b.name && name.test(b.name) && b.polygon?.[0]?.length >= 3) best = b;
    }
    return best;
  }
  area(ids: string[], name: RegExp): Area | undefined {
    return this.areas.find((a) => ids.includes(a.id) || (!!a.landmark && ids.includes(a.landmark))) ?? this.areas.find((a) => !!a.name && name.test(a.name) && /park|grass|plaza/.test(a.kind));
  }
  label(p: XZ, a?: Area) {
    if (a?.name && !unwelcome(a.name)) return a.name;
    const park = this.areas.find((q) => q.name && /^(park|grass)$/.test(q.kind) && !unwelcome(q.name) && inPolygon(q.polygon, p[0], p[1]));
    if (park) return park.name!;
    let best = '', d = 120;
    for (const b of this.sites.geo.buildingsNear(p[0], p[1], 120)) {
      if (!b.name || unwelcome(b.name) || !/dorm|academic|university|athlet|recreation|arena/.test(b.kind)) continue;
      for (const q of b.polygon[0]) { const e = dist(q, p); if (e < d) { d = e; best = b.name.split(',')[0]; } }
    }
    if (best) return `near ${best}`;
    const st = this.sites.streetAt(p);
    return st ? `off ${st}` : '';
  }

  fits(f: Frame, room: Room, things: Thing[], within?: Area) {
    const { x0, x1, z0, z1 } = room, y0 = this.sites.geo.height(f.at[0], f.at[1]);
    for (const t of things) {
      const [x, z] = toLocal(f, [t.x, t.z]);
      if (x > x0 - t.r && x < x1 + t.r && z > z0 - t.r && z < z1 + t.r) return false;
    }
    const corners = [toWorld(f, x0, z0), toWorld(f, x1, z0), toWorld(f, x1, z1), toWorld(f, x0, z1)];
    for (let i = 0; i < 4; i++) if (this.sites.fenced(corners[i], corners[(i + 1) % 4])) return false;
    if (this.sites.fenced(corners[0], corners[2])) return false;
    const nx = Math.ceil((x1 - x0) / 2.5), nz = Math.ceil((z1 - z0) / 2.5);
    for (let i = 0; i <= nx; i++) for (let j = 0; j <= nz; j++) {
      const p = toWorld(f, x0 + ((x1 - x0) * i) / nx, z0 + ((z1 - z0) * j) / nz);
      if (within && !inPolygon(within.polygon, p[0], p[1])) return false;
      if (!this.open(p, 0.6) || Math.abs(this.sites.geo.height(p[0], p[1]) - y0) > 1.2) return false;
    }
    return true;
  }

  search(anchor: XZ, room: Room, o: { reach?: number; face?: XZ; axis?: XZ; within?: Area; gap?: number; paths?: number } = {}): Frame | null {
    const reach = o.reach ?? 70, gap = o.gap ?? 40, size = Math.hypot(Math.max(-room.x0, room.x1), Math.max(-room.z0, room.z1));
    const things = this.things(anchor, reach + size);
    const offs: XZ[] = [];
    for (let x = -reach; x <= reach; x += 4) for (let z = -reach; z <= reach; z += 4) if (Math.hypot(x, z) <= reach) offs.push([x, z]);
    offs.sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
    let best: Frame | null = null, least = Infinity, found = 0, tries = 0;
    for (const [ox, oz] of offs) {
      const p: XZ = [anchor[0] + ox, anchor[1] + oz], d = Math.hypot(ox, oz);
      if (found >= 6 || tries > 500 || d > least) break;
      if (dist(p, this.sites.spawn) < 14 || this.keepOff.some((t) => dist(t, p) < gap) || this.taken.some((t) => dist(t, p) < 10) || !this.open(p, 1.5)) continue;
      if (o.within && !inPolygon(o.within.polygon, p[0], p[1])) continue;
      const way = this.sites.geo.nearestRoad(p[0], p[1], 60, isPath), at = p;
      let dirs: XZ[];
      if (o.axis) dirs = [o.axis, [-o.axis[0], -o.axis[1]]];
      else if (o.face && dist(o.face, p) > 2) { const t = unit(o.face[0] - p[0], o.face[1] - p[1]); dirs = [[-t[0], -t[1]], [t[1], -t[0]], [-t[1], t[0]]]; }
      else {
        const r = way ?? this.sites.geo.nearestRoad(p[0], p[1], 80, isDrivable), u: XZ = r ? unit(r.dx, r.dz) : [1, 0];
        dirs = [u, [-u[1], u[0]], [-u[0], -u[1]], [u[1], -u[0]]];
      }
      tries++;
      for (let i = 0; i < dirs.length; i++) {
        const f = { at, back: dirs[i] };
        let cost = d + i * (o.face ? 25 : 2);
        if (cost >= least) continue;
        for (const [x, z] of [[0, room.z0 + 1], [0, room.z1 - 1], [room.x0 + 1, 0], [room.x1 - 1, 0], [0, (room.z0 + room.z1) / 2], ...(o.paths ? [[room.x0 + 2, room.z0 + 3], [room.x1 - 2, room.z0 + 3], [room.x0 + 2, room.z1 - 3], [room.x1 - 2, room.z1 - 3]] : [])]) {
          const q = toWorld(f, x, z), h = this.sites.geo.nearestRoad(q[0], q[1], 4, isPath);
          if (h && h.dist < h.road.width / 2 + 0.5) cost += o.paths ?? 5;
        }
        if (cost >= least || !this.fits(f, room, things, o.within)) continue;
        best = f; least = cost; found++;
        break;
      }
    }
    return best;
  }

  marker(f: Frame, spots: [number, number][]): XZ {
    const pts = spots.map(([x, z]) => toWorld(f, x, z));
    return pts.find((p) => this.open(p, 2) && !this.sites.fenced(p, f.at) && this.sites.clearLine(p, f.at) && this.taken.every((t) => dist(t, p) > 16)) ?? this.sites.open(pts[0], 40, 2);
  }

  venue(frame: Frame, place: string, start: [number, number], marks: [number, number][], extra: Partial<Venue> = {}): Venue {
    const v: Venue = { frame, place, start: toWorld(frame, ...start), marker: this.marker(frame, marks), ...extra };
    this.keepOff.push(frame.at); this.taken.push(v.marker);
    return v;
  }

  anywhere(room: Room): { frame: Frame; place: string } | null {
    const greens = this.areas.filter((a) => /^(park|grass)$/.test(a.kind) && !unwelcome(a.name) && Math.abs(ringArea(a.polygon[0])) > 900)
      .map((a) => ({ a, c: centroid(a.polygon[0]) })).filter((q) => dist(q.c, this.sites.spawn) < 500)
      .map((q) => ({ ...q, cost: dist(q.c, this.sites.spawn) + (q.a.name ? 0 : 150) })).sort((m, n) => m.cost - n.cost).slice(0, 4);
    for (const { a, c } of greens) {
      const b = boundsOf(a.polygon[0]), frame = this.search(c, room, { reach: Math.min(80, Math.max(20, (b.maxX - b.minX) / 2)) });
      if (frame) return { frame, place: this.label(frame.at, a) };
    }
    for (const gap of [40, 20]) {
      const frame = this.search(this.sites.spawn, room, { reach: 140, gap });
      if (frame) return { frame, place: this.label(frame.at) };
    }
    return null;
  }
}

 
export const DRUM_SPOT: [number, number] = [0, 5];
export const DRUM_ROOM: Room = { x0: -5.5, x1: 5.5, z0: -2.5, z1: 9 };
const DRUM_MARKS: [number, number][] = [[7.5, 10], [-7.5, 10], [0, 12], [8, 3], [-8, 3]];

export function findDrumGround(f: Finder, lore?: Lore): Venue | null {
  const b = f.building(['osm:way/138183446'], /\bband building\b/i) ?? f.building([], /^(the )?(school of )?music( building| hall)?$|^music building/i);
  if (b) {
    const c = centroid(b.polygon[0]), doors = f.sites.entrances(b), door = doors.find((d) => d.main) ?? doors[0];
    const frame = f.search(door ? door.at : c, DRUM_ROOM, { reach: 60, face: c });
    if (frame) return f.venue(frame, `beside ${b.name}`, DRUM_SPOT, DRUM_MARKS, { lore });
  }
  const q = f.anywhere(DRUM_ROOM);
  return q && f.venue(q.frame, q.place, DRUM_SPOT, DRUM_MARKS, { lore });
}

 
export const AISLE = { half: 4.2 };
const FAIR_ROOM: Room = { x0: -7.6, x1: 7.6, z0: -12, z1: 12 };
const FAIR_SPOT: [number, number] = [0, 6.5];
const FAIR_MARKS: [number, number][] = [[0, 14], [0, -15], [10, 13], [-10, 13]];

export function findFairground(f: Finder, lore?: Lore): Venue | null {
  const a = f.area(['osm:way/138183447', 'main_quad'], /^(the )?(main |fixture )?quad(rangle)?$/i);
  if (a) {
    const box = boxOf(ring(a));
    for (const u of [0.62, -0.62, 0.3, -0.3, 0]) {
      const frame = f.search(boxAt(box, box.hl * u, 0), FAIR_ROOM, { reach: Math.min(45, box.hl), within: a, gap: 32, paths: 14, axis: u > 0 ? box.u : [-box.u[0], -box.u[1]] });
      if (frame) return f.venue(frame, a.name ?? f.label(frame.at), FAIR_SPOT, FAIR_MARKS, { lore });
    }
  }
  const q = f.anywhere(FAIR_ROOM);
  return q && f.venue(q.frame, q.place, FAIR_SPOT, FAIR_MARKS);
}
