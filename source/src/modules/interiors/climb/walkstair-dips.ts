import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { area, edgeDist, inPoly, inRing, polyArea, rectOf, rPoly, type Rect } from '../geom.ts';
import { Partition } from '../partition.ts';
import { landingOf } from './walkstair-spec.ts';

export const LEAST_CLEAR = 2.1, LID = 0.5, THIN_LID = 0.2;
export const LEAST_RISE = LEAST_CLEAR + THIN_LID;

export interface Authored {
  poly: Polygon; lo: number; hi: number; level: number; name: string; void?: boolean;
  floor?: number;
  stair?: boolean;
  dip?: boolean;
  top?: number;
  flight?: boolean;
  traced?: boolean;
}
export type Stair = { at: XZ; n: XZ; width: number; landing: number; well: XZ[]; up: boolean; level?: boolean };
export interface Low { poly: Polygon; clear: number; top: number; name: string; margin?: boolean; rake?: boolean }

export function shared(poly: Polygon, rooms: Polygon[], open: XZ[][]) {
  const b = rectOf(poly[0]), near = rooms.filter((r) => { const q = rectOf(r[0]); return q.x0 < b.x1 && q.x1 > b.x0 && q.z0 < b.z1 && q.z1 > b.z0; });
  if (!near.length) return 0;
  const d = Math.max(0.2, Math.sqrt(((b.x1 - b.x0) * (b.z1 - b.z0)) / 4000)), nx = Math.max(1, Math.round((b.x1 - b.x0) / d)), nz = Math.max(1, Math.round((b.z1 - b.z0) / d));
  const dx = (b.x1 - b.x0) / nx, dz = (b.z1 - b.z0) / nz;
  let n = 0;
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const x = b.x0 + (i + 0.5) * dx, z = b.z0 + (j + 0.5) * dz;
    if (inPoly(poly, x, z) && !open.some((o) => inRing(o, x, z)) && near.some((r) => inPoly(r, x, z))) n++;
  }
  return n * dx * dz;
}

export const sunkRooms = (level: number, y: number, authored: readonly Authored[], stairs: readonly Stair[]) =>
  authored.filter((a) => !a.flight && !a.void && a.level > level && a.lo <= y + 0.5 && a.hi > y + 1 && stairs.some((w) => !w.up && !w.level && shared(a.poly, [[w.well]], []) > 0.2));

const HEAD = 1.9;
export const climbsThrough = (a: Authored, lo: number, hi: number) => a.top !== undefined && !a.traced && a.lo < hi - 0.05 && a.top + HEAD > lo + 0.05 && (a.flight || a.top > lo + 0.05);
export const risesThrough = (a: Authored, level: number, lo: number, hi: number) => a.top === undefined && !a.void && a.level <= level && a.lo < hi - 0.05 && a.hi > lo + 0.05;

export function under(lo: number, y: number) {
  const top = lo - y;
  return { top, clear: Math.max(LEAST_CLEAR, top - LID) };
}

const tooLow = (a: Authored, y: number) => a.lo - y < LEAST_RISE - 0.005;
const over = (a: Authored, level: number, y: number) => !a.flight && !a.void && a.level > level && a.hi > y + 0.3;

export function landingFault(w: Stair, level: number, y: number, authored: readonly Authored[], stairs: readonly Stair[] = [w]) {
  if (w.level) return '';
  const sunk = sunkRooms(level, y, authored, stairs), own: Polygon[] = [[landingOf(w)], ...(w.up ? [[w.well]] : [])];
  const list = authored.filter((a) => over(a, level, y) && tooLow(a, y) && !sunk.includes(a)).sort((m, n) => m.lo - n.lo);
  const hits = list.filter((q) => shared(q.poly, own, []) > 0.01);
  if (!hits.length) return '';
  const b = rectOf(own.flatMap((o) => o[0]));
  let hit = 0;
  for (let x = b.x0 + 0.05; x < b.x1; x += 0.1) for (let z = b.z0 + 0.05; z < b.z1; z += 0.1) {
    if (own.some((o) => inPoly(o, x, z)) && hits.some((q) => inPoly(q.poly, x, z))) hit += 0.01;
  }
  if (hit < 0.2) return '';
  const a = hits[0];
  return `only ${Math.max(0, a.lo - y).toFixed(2)} m is left over the landing under the authored floor of ${a.name}; it needs ${LEAST_RISE.toFixed(1)} m (${LEAST_CLEAR} m clear and a ${THIN_LID} m slab)`;
}

export function without(poly: Polygon, rings: XZ[][]): Polygon[] {
  const b = rectOf(poly[0]), cut = rings.filter((r) => { const q = rectOf(r); return q.x0 < b.x1 && q.x1 > b.x0 && q.z0 < b.z1 && q.z1 > b.z0; });
  if (!cut.length) return [poly];
  const xs = cut.flatMap((r) => r.map((p) => p[0])), zs = cut.flatMap((r) => r.map((p) => p[1]));
  for (const r of cut) if (Math.abs(area(r)) < 0.99 * (rectOf(r).x1 - rectOf(r).x0) * (rectOf(r).z1 - rectOf(r).z0)) for (let x = rectOf(r).x0; x < rectOf(r).x1; x += 0.2) xs.push(x);
  const Q = new Partition(poly, xs, zs), label = Q.pieces.map((q) => (cut.some((r) => inRing(r, q.cx, q.cz)) ? -1 : 0));
  return label.includes(-1) ? Q.merge(label).get(0) ?? [] : [poly];
}

const deeps = new WeakMap<Polygon, (level: number, y: number, h: number) => Polygon[] | null>();
export const noteDeep = (poly: Polygon, deep: (level: number, y: number, h: number) => Polygon[] | null) => { deeps.set(poly, deep); };
export const deepAt = (level: number, y: number, h: number, authored: readonly Authored[]) => authored.flatMap((a) => {
  const deep = a.dip ? null : deeps.get(a.poly)?.(level, y, h);
  return deep ? deep.map((poly) => ({ ...a, poly })) : [a];
});

export function dipsOver(level: number, y: number, rooms: Polygon[], authored: readonly Authored[], stairs: readonly Stair[]) {
  const sunk = sunkRooms(level, y, authored, stairs);
  const beside = authored.filter((a) => a.level === level && !a.void && !a.dip).map((a) => a.poly[0]);
  const wells = stairs.filter((w) => !w.up && !w.level).map((w) => w.well), open = [...beside, ...wells, ...sunk.map((a) => a.poly[0])];
  const own = stairs.flatMap((w) => [[landingOf(w)], ...(w.up && !w.level ? [[w.well]] : [])] as Polygon[]);
  const all = [...rooms, ...own], b = all.length ? rectOf(all.flatMap((r) => r[0])) : null;
  const plate: Polygon[] = b ? [rPoly({ x0: b.x0 - 2, z0: b.z0 - 2, x1: b.x1 + 2, z1: b.z1 + 2 })] : [];
  let above: Authored | null = null;
  const low: Low[] = [], out: Polygon[] = [], margin: Low[] = [];
  for (const a of authored) {
    if (!over(a, level, y)) continue;
    if (sunk.includes(a)) {
      if (a.floor !== undefined && a.floor - y >= LEAST_CLEAR + LID && (!above || a.floor < above.lo)) above = { ...a, lo: a.floor };
      continue;
    }
    const gap = a.lo - y;
    if (tooLow(a, y)) {
      if (shared(a.poly, plate, open) > 0.05 && !out.some((o) => shared(a.poly, [o], []) > 0.98 * polyArea(a.poly))) out.push(...without(a.poly, [...wells, ...own.map((o) => o[0])]));
      continue;
    }
    if (gap < LEAST_CLEAR + LID - 0.005) {
      if (shared(a.poly, plate, open) > 0.05) low.push({ poly: a.poly, name: a.name, ...under(a.lo, y) });
      continue;
    }
    if ((!above || a.lo < above.lo) && (shared(a.poly, all, open) >= 1 || shared(a.poly, own, open) > 0.2 || (a.dip && shared(a.poly, all, open) > 0.2))) above = a;
    else if (shared(a.poly, plate, open) >= 1 || (a.stair && shared(a.poly, plate, open) > 0.2)) margin.push({ poly: a.poly, name: a.name, ...under(a.lo, y) });
  }
  low.push(...margin.filter((q) => !above || q.top < above.lo - y - 0.005).flatMap((q) => without(q.poly, [...rooms.map((r) => r[0]), ...open]).map((poly) => ({ ...q, poly, margin: true }))));
  low.sort((m, n) => m.top - n.top);
  return { above, low, out, sunk: sunk.map((a) => a.poly) };
}

export function colliderDips(v: ArrayLike<number>, i: ArrayLike<number>, authored: readonly Authored[], own: { well: Polygon; land: Polygon; y: number }[]): Authored[] {
  const C = 0.5, cells = new Map<string, { x: number; z: number; y: number; r: Authored }>();
  const boxes = authored.filter((r) => !r.void).map((r) => ({ r, b: rectOf(r.poly[0]) }));
  const owns = own.flatMap((o) => [{ r: o.well, b: rectOf(o.well[0]), top: Infinity }, { r: o.land, b: rectOf(o.land[0]), top: o.y + 0.3 }]);
  const inBox = (b: Rect, x: number, z: number, pad = 0) => x >= b.x0 - pad && x <= b.x1 + pad && z >= b.z0 - pad && z <= b.z1 + pad;
  for (let t = 0; t + 2 < i.length; t += 3) {
    const p = i[t] * 3, q = i[t + 1] * 3, s = i[t + 2] * 3;
    const ux = v[q] - v[p], uy = v[q + 1] - v[p + 1], uz = v[q + 2] - v[p + 2], wx = v[s] - v[p], wy = v[s + 1] - v[p + 1], wz = v[s + 2] - v[p + 2];
    const ny = uz * wx - ux * wz, l = Math.hypot(uy * wz - uz * wy, ny, ux * wy - uy * wx);
    if (l < 1e-6 || Math.abs(ny) / l < 0.6) continue;
    const x0 = Math.min(v[p], v[q], v[s]), x1 = Math.max(v[p], v[q], v[s]), z0 = Math.min(v[p + 2], v[q + 2], v[s + 2]), z1 = Math.max(v[p + 2], v[q + 2], v[s + 2]);
    const y0 = Math.min(v[p + 1], v[q + 1], v[s + 1]);
    const near = boxes.filter(({ b }) => b.x0 < x1 && b.x1 > x0 && b.z0 < z1 && b.z1 > z0);
    if (!near.some(({ r }) => !r.dip && y0 < r.lo - 0.1)) continue;
    const det = ux * wz - uz * wx;
    for (let a = Math.floor(x0 / C); a * C <= x1; a++) for (let c = Math.floor(z0 / C); c * C <= z1; c++) {
      const x = (a + 0.5) * C, z = (c + 0.5) * C, dx = x - v[p], dz = z - v[p + 2];
      const m = (dx * wz - dz * wx) / det, n = (ux * dz - uz * dx) / det;
      if (m < 0 || n < 0 || m + n > 1) continue;
      const y = v[p + 1] + uy * m + wy * n;
      let r: Authored | null = null, held = false;
      for (const { r: o, b } of near) {
        if (!inBox(b, x, z) || y > o.hi || y < o.lo - 2.5 || !inPoly(o.poly, x, z)) continue;
        if (y >= o.lo - 0.1) { held = true; break; }
        if (!o.dip && (!r || o.lo < r.lo)) r = o;
      }
      if (!r || held || r.stair || owns.some((o) => y < o.top && inBox(o.b, x, z, 0.3) && (inPoly(o.r, x, z) || edgeDist(o.r, x, z) < 0.3))) continue;
      const k = `${a},${c},${r.level}`, had = cells.get(k);
      if (!had || y < had.y) cells.set(k, { x: a, z: c, y, r });
    }
  }
  const out: Authored[] = [], list = [...cells.values()].sort((m, n) => m.r.level - n.r.level || m.z - n.z || m.x - n.x);
  const rows: { r: Authored; x0: number; x1: number; z0: number; z1: number; y: number }[] = [];
  for (let k = 0; k < list.length;) {
    let e = k + 1, y = list[k].y;
    while (e < list.length && list[e].r === list[k].r && list[e].z === list[k].z && list[e].x === list[e - 1].x + 1 && Math.abs(list[e].y - list[k].y) < 0.15) y = Math.min(y, list[e++].y);
    const { r, x, z } = list[k], x1 = list[e - 1].x + 1, up = rows.findLast((q) => q.r === r && q.x0 === x && q.x1 === x1 && q.z1 === z && Math.abs(q.y - y) < 0.15);
    if (up) { up.z1 = z + 1; up.y = Math.min(up.y, y); } else rows.push({ r, x0: x, x1, z0: z, z1: z + 1, y });
    k = e;
  }
  for (const q of rows) out.push({ poly: rPoly({ x0: q.x0 * C, z0: q.z0 * C, x1: q.x1 * C, z1: q.z1 * C }), lo: q.y, hi: q.r.hi, level: q.r.level, floor: q.r.floor, name: `the collider of ${q.r.name}`, dip: true });
  return out;
}

export type KeepOut = (f: InteriorFloor, y: number, authored: readonly Authored[]) => Polygon[];
const hooks: KeepOut[] = [];
let moves = 0;
export const keepOutMoves = () => moves;
export function keepWalkFloorOut(hook: KeepOut) {
  hooks.push(hook);
  moves++;
  return () => { const i = hooks.indexOf(hook); if (i >= 0) { hooks.splice(i, 1); moves++; } };
}
export function keptOut(f: InteriorFloor, y: number, authored: readonly Authored[], stairs: readonly Stair[]) {
  const own = stairs.flatMap((w) => [w.well, landingOf(w)]);
  return hooks.flatMap((h) => h(f, y, authored)).flatMap((p) => without(p, own));
}
