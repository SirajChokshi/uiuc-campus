import type { AssetEntry } from '../../core/assets.ts';
import type { Bounds, Building, Polygon, Roof, XZ } from '../../core/data.ts';
import { boundsOf, inPolygon, ringArea } from '../../core/geo.ts';
import type { FloorInfo, InsideState } from '../interiors/api.ts';
import { Grid } from './site.ts';

export interface Solid { poly: Polygon; b: Bounds; lo: number; hi: number; edges: Float32Array; mark: number;   owner?: string }

type Obj = Record<string, unknown>;
const OPEN = /canopy|^roof$|carport|shelter|gazebo/i;
const MINOR = /chimney|cupola|spire|steeple|turret|tower|penthouse/;
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const num = (v: unknown, d = 0) => (fin(v) ? v : d);
const arr = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((q) => q && typeof q === 'object') : []);
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const p3 = (v: unknown): [number, number, number] | null => {
  if (Array.isArray(v)) return v.length === 3 && v.every(fin) ? (v as [number, number, number]) : null;
  const { x, y, z } = obj(v);
  return fin(x) && fin(z) ? [x, num(y), z] : null;
};
const validPoly = (p: unknown): p is Polygon => Array.isArray(p) && Array.isArray(p[0]) && p[0].length >= 3 && p.every((r) => Array.isArray(r) && r.every((v) => fin(v?.[0]) && fin(v?.[1])));

export function solid(poly: Polygon, lo: number, hi: number): Solid {
  let n = 0;
  for (const r of poly) n += r.length;
  const edges = new Float32Array(n * 4);
  n = 0;
  for (const r of poly) for (let i = 0, j = r.length - 1; i < r.length; j = i++) { edges[n++] = r[j][0]; edges[n++] = r[j][1]; edges[n++] = r[i][0]; edges[n++] = r[i][1]; }
  return { poly, b: boundsOf(poly[0]), lo, hi, edges, mark: 0 };
}

function cap(roof: Roof | undefined, wall: number, area: number) {
  const shape = String(roof?.shape ?? 'flat').toLowerCase();
  if (shape === 'flat') return fin(roof?.parapet) ? Math.min(8, Math.max(0, roof.parapet)) : wall < 3 ? 0 : 0.7;
  const rise = fin(roof?.height) && roof.height > 0.05 ? roof.height : Math.min(Math.sqrt(area) * 0.25, 7);
  return rise * (/mansard|round/.test(shape) ? 0.75 : 0.5);
}

export function buildingSolids(b: Building, ground: (x: number, z: number) => number = () => 0): Solid[] {
  if (!validPoly(b?.polygon)) return [];
  const bb = boundsOf(b.polygon[0]), base = fin(b.baseY) ? b.baseY : ground((bb.minX + bb.maxX) / 2, (bb.minZ + bb.maxZ) / 2);
  const height = b.height > 0.5 ? b.height : Math.max(1, b.levels || 1) * 3.5, open = OPEN.test(b.kind ?? '');
  const make = (poly: Polygon, lo: number, hi: number, roof: Roof | undefined, canopy: boolean) => {
    const up = cap(roof, hi - lo, Math.abs(ringArea(poly[0])));
    return canopy ? solid(poly, base + hi - 0.5, base + hi + Math.max(0.3, up)) : solid(poly, lo < 0.5 ? -Infinity : base + lo, base + hi + up);
  };
  const parts = (Array.isArray(b.parts) ? b.parts : []).filter((p) => validPoly(p?.polygon) && p.height > Math.max(0, p.minHeight || 0) + 0.3);
  const out: Solid[] = [];
  let lowest = Infinity;
  for (const p of parts) {
    const lo = Math.max(0, p.minHeight || 0), kind = String(p.kind ?? '').toLowerCase(), area = Math.abs(ringArea(p.polygon[0]));
    if (lo >= 0.5 && !MINOR.test(kind)) lowest = Math.min(lowest, lo);
    if (/chimney|smokestack/.test(kind) && area < 6) continue;
    const flat = /chimney|smokestack|silo|penthouse|stair/.test(kind) || (lo > 0.5 && !/spire|steeple|cupola|turret|bell|clock/.test(kind)) || (!kind && area < 80);
    out.push(make(p.polygon, lo, p.height, p.roof ?? (flat ? { shape: 'flat' } : b.roof), open || kind === 'porch'));
  }
  if (!parts.length) return [make(b.polygon, 0, height, b.roof, open)];
  let tot = 0, cov = 0;
  for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) {
    const x = bb.minX + ((i + 0.5) / 10) * (bb.maxX - bb.minX), z = bb.minZ + ((j + 0.5) / 10) * (bb.maxZ - bb.minZ);
    if (!inPolygon(b.polygon, x, z)) continue;
    tot++;
    if (parts.some((p) => inPolygon(p.polygon, x, z))) cov++;
  }
  if (cov / (tot || 1) < 0.5 || parts.every((p) => String(p.kind).toLowerCase() === 'porch')) out.push(make(b.polygon, 0, Math.min(height, lowest), b.roof, open));
  return out;
}

export function modelSolids(entries: Iterable<AssetEntry>): Map<string, Solid[]> {
  const out = new Map<string, Solid[]>();
  for (const e of entries) {
    const x = obj(e.extra), pl = obj(x.placement), col = obj(x.collision), o = p3(pl.position), id = x.buildingId;
    if (!o || !Array.isArray(col.floors) || !Array.isArray(x.rooms) || typeof id !== 'string' || out.has(id)) continue;
    const yaw = num(pl.yaw), c = Math.cos(yaw), s = Math.sin(yaw);
    const W = (u: number, v: number): XZ => [o[0] + u * c + v * s, o[2] - u * s + v * c];
    const floors = arr(x.floors).map((f) => ({ level: num(f.level), y: num(f.y), h: num(f.height, 3) })).sort((a, b) => a.y - b.y);
    if (!floors.length) continue;
    const first = floors[0].y, roof = floors[floors.length - 1].y + floors[floors.length - 1].h, list: Solid[] = [];
    const add = (poly: Polygon, lo: number, hi: number) => { if (hi > first + 1.5 && hi > lo) list.push(solid(poly, lo <= first + 0.5 ? -Infinity : o[1] + lo, o[1] + hi + (hi > roof - 0.5 ? 0.6 : 0))); };
    const box = (q: Obj, st?: { y: number; h: number }) => {
      const m = p3(q.center), d = p3(q.size);
      if (!m || !d) return;
      const a = num(q.yaw), ca = Math.cos(a), sa = Math.sin(a), hx = d[0] / 2, hz = d[2] / 2;
      add([[[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([i, j]): XZ => W(m[0] + i * hx * ca + j * hz * sa, m[2] - i * hx * sa + j * hz * ca))], st ? st.y : m[1] - d[1] / 2, st ? st.y + st.h : m[1] + d[1] / 2);
    };
    const shell = obj(e.collider);
    for (const q of Array.isArray(shell.parts) ? arr(shell.parts) : [shell]) box(q);
    for (const q of arr(obj(col.outside).boxes)) { const d = p3(q.size); if (q.kind === 'solid' && d && Math.max(d[0], d[2]) > 1 && d[1] > 1.5) box(q); }
    for (const f of arr(col.floors)) {
      const st = floors.find((t) => t.level === num(f.level));
      for (const q of arr(f.boxes)) if (q.kind === 'solid') box(q); else if (q.kind === 'ceiling' && st) box(q, st);
    }
    for (const r of arr(x.rooms)) {
      const st = floors.find((t) => t.level === num(r.level));
      if (st && validPoly(r.polygon)) add(r.polygon.map((ring) => ring.map(([u, v]) => W(u, v))), st.y, st.y + st.h);
    }
    if (list.length) out.set(id, list);
  }
  return out;
}

export function floorSolids({ interior, level }: InsideState, floor: FloorInfo | null): Solid[] {
  if (!floor || !fin(floor.floorY)) return [];
  const y = floor.floorY, h = floor.height || 4;
  const built = (floor.rooms ?? []).filter((r) => validPoly(r?.room?.polygon));
  if (built.length) return built.map((r) => solid(r.room.polygon, y - (floor.sunk ?? 0) - 0.5, y + Math.max(h, r.height || 0) + 0.5));
  const laid = interior?.floors?.find((f) => f?.level === level);
  const rooms = (laid?.rooms ?? []).filter((r) => r && r.kind !== 'void' && validPoly(r.polygon)).map((r) => r.polygon);
  return rooms.map((p) => solid(p, y - 0.5, y + h + 0.5));
}

export function citySolids(buildings: Building[], models: Map<string, Solid[]>, ground: (x: number, z: number) => number): Solid[] {
  return buildings.flatMap((b) => (models.get(b.id) ?? buildingSolids(b, ground)).map((s) => ((s.owner = b.id), s)));
}

let gen = 0;

export class Solids {
  private grid = new Grid<Solid>(32);
  readonly count: number;
  constructor(list: Solid[]) {
    this.count = list.length;
    for (const s of list) this.grid.add(s, s.b.minX, s.b.minZ, s.b.maxX, s.b.maxZ);
  }
  within(minX: number, minZ: number, maxX: number, maxZ: number, out: Solid[] = []) {
    if (!this.count) return out;
    const g = this.grid, S = g.size;
    gen++;
    for (let i = Math.floor(minX / S); i <= Math.floor(maxX / S); i++) for (let j = Math.floor(minZ / S); j <= Math.floor(maxZ / S); j++) {
      const c = g.cell(i, j);
      if (c) for (let k = 0; k < c.length; k++) {
        const s = c[k], b = s.b;
        if (s.mark === gen) continue;
        s.mark = gen;
        if (b.maxX >= minX && b.minX <= maxX && b.maxZ >= minZ && b.minZ <= maxZ) out.push(s);
      }
    }
    return out;
  }
}
