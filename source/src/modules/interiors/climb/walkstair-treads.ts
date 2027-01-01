import type { Polygon, XZ } from '../../../core/data.ts';
import { edgeDist, inPoly, inset, rectOf, rPoly, type Rect } from '../geom.ts';
import type { HeroSpec } from '../hero-spec.ts';
import type { HeroStair } from '../hero-stairs.ts';
import { coresOf } from './staircore-spec.ts';
import { without } from './tall-plan.ts';

export interface Tread { box: Rect; lo: number; hi: number; poly?: Polygon }

const CELL = 0.25, STEP = 0.45, HEAD = 1.7;
const STAIR_ROOM = /stair|steps|ramp|cascade/i;
const key = (i: number, j: number) => (i + 50000) * 100000 + j + 50000;

export function stairRooms(spec: HeroSpec, k: HeroStair) {
  return spec.levels.filter((l) => l.level === k.at.level || l.level === k.to.level).flatMap((l) => l.rooms.filter((r) =>
    r.area <= 150 && STAIR_ROOM.test(`${r.room.kind} ${r.room.name ?? ''}`)
    && [k.at, k.to].some((e) => inPoly(r.room.polygon, ...e.at) || edgeDist(r.room.polygon, ...e.at) < 1.5)).map((r) => ({ r, l })));
}

const within = (p: Polygon, x: number, z: number, pad: number) => inPoly(p, x, z) || edgeDist(p, x, z) <= pad;

function wellOf(spec: HeroSpec, k: HeroStair): Polygon | undefined {
  return k.well ?? coresOf(spec).find((c) => [k.at, k.to].every((e) => c.levels.includes(e.level) && within(c.outline, ...e.at, 0.3)))?.outline;
}

export function treadsOf(spec: HeroSpec, k: HeroStair, v: ArrayLike<number>, idx: ArrayLike<number>): Tread[] {
  const well = wellOf(spec, k);
  if (well) {
    const held = trace(spec, k, v, idx, well);
    if (held.length) return held;
  }
  return trace(spec, k, v, idx);
}

function trace(spec: HeroSpec, k: HeroStair, v: ArrayLike<number>, idx: ArrayLike<number>, well?: Polygon): Tread[] {
  const [e, u] = k.at.y < k.to.y ? [k.at, k.to] : [k.to, k.at], rise = u.y - e.y;
  if (rise < 0.5) return [];
  const reach = Math.min(12, 3 + rise * 1.5), rooms = stairRooms(spec, k).map((q) => q.r.room.polygon);
  const b = rectOf([e.at, u.at, ...(well?.[0] ?? k.well?.[0] ?? []), ...rooms.map((p) => p[0]).flat()]);
  const B = { x0: b.x0 - reach, z0: b.z0 - reach, x1: b.x1 + reach, z1: b.z1 + reach };
  const inside = (i: number, j: number) => !well || within(well, (i + 0.5) * CELL, (j + 0.5) * CELL, CELL / 2);
  const leads = (i: number, j: number) => inside(i, j) || [e, u].some((q) => Math.hypot((i + 0.5) * CELL - q.at[0], (j + 0.5) * CELL - q.at[1]) < 1);
  const cells = new Map<number, number[]>();
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const p = idx[t] * 3, q = idx[t + 1] * 3, s = idx[t + 2] * 3;
    const x0 = Math.max(B.x0, Math.min(v[p], v[q], v[s])), x1 = Math.min(B.x1, Math.max(v[p], v[q], v[s]));
    const z0 = Math.max(B.z0, Math.min(v[p + 2], v[q + 2], v[s + 2])), z1 = Math.min(B.z1, Math.max(v[p + 2], v[q + 2], v[s + 2]));
    if (x0 > x1 || z0 > z1 || Math.max(v[p + 1], v[q + 1], v[s + 1]) < e.y - 0.3 || Math.min(v[p + 1], v[q + 1], v[s + 1]) > u.y + HEAD) continue;
    const ux = v[q] - v[p], uy = v[q + 1] - v[p + 1], uz = v[q + 2] - v[p + 2], wx = v[s] - v[p], wy = v[s + 1] - v[p + 1], wz = v[s + 2] - v[p + 2];
    const ny = uz * wx - ux * wz, l = Math.hypot(uy * wz - uz * wy, ny, ux * wy - uy * wx);
    if (l < 1e-6 || Math.abs(ny) / l < 0.6) continue;
    const det = ux * wz - uz * wx;
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const dx = (i + 0.5) * CELL - v[p], dz = (j + 0.5) * CELL - v[p + 2], m = (dx * wz - dz * wx) / det, n = (ux * dz - uz * dx) / det;
      if (m < -1e-6 || n < -1e-6 || m + n > 1 + 1e-6) continue;
      const y = v[p + 1] + uy * m + wy * n, c = key(i, j), list = cells.get(c);
      if (!list) cells.set(c, [y]); else if (!list.some((o) => Math.abs(o - y) < 0.03)) list.push(y);
    }
  }
  for (const [c, list] of cells) cells.set(c, list.filter((y) => y <= u.y + 0.3 && y >= e.y - 0.3 && !list.some((o) => o > y + 0.3 && o < y + HEAD)));
  const near = (at: XZ, y: number) => {
    const out: [number, number, number][] = [], i0 = Math.floor(at[0] / CELL), j0 = Math.floor(at[1] / CELL);
    for (let i = -3; i <= 3; i++) for (let j = -3; j <= 3; j++) for (const h of cells.get(key(i0 + i, j0 + j)) ?? []) if (Math.abs(h - y) < 0.3) out.push([i0 + i, j0 + j, h]);
    return out;
  };
  const id = (i: number, j: number, y: number) => `${i},${j},${y}`;
  const ends = new Set(near(u.at, u.y).map(([i, j, y]) => id(i, j, y)));
  const from = new Map<string, string>(), nodes = new Map<string, [number, number, number]>(), queue = near(e.at, e.y);
  for (const q of queue) { const s = id(...q); from.set(s, ''); nodes.set(s, q); }
  let hit = '';
  for (let h = 0; h < queue.length && !hit; h++) {
    const [i, j, y] = queue[h], s = id(i, j, y);
    if (ends.has(s)) { hit = s; break; }
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) for (const o of cells.get(key(i + di, j + dj)) ?? []) {
      if (Math.abs(o - y) > STEP || !leads(i + di, j + dj)) continue;
      const r = id(i + di, j + dj, o);
      if (from.has(r)) continue;
      from.set(r, s); nodes.set(r, [i + di, j + dj, o]); queue.push([i + di, j + dj, o]);
    }
  }
  if (!hit) return [];
  const path: [number, number, number][] = [];
  for (let s = hit; s; s = from.get(s)!) path.push(nodes.get(s)!);
  const flight = path.filter((q) => q[2] > e.y + 0.08 && q[2] < u.y - 0.08 && inside(q[0], q[1]));
  if (!flight.length) return [];
  const f = rectOf(flight.map(([i, j]) => [(i + 0.5) * CELL, (j + 0.5) * CELL] as XZ));
  const got = new Map<number, [number, number, number, number]>(), todo = flight.slice(), seen = new Set(flight.map((q) => id(...q)));
  for (let h = 0; h < todo.length; h++) {
    const [i, j, y] = todo[h], c = key(i, j), had = got.get(c);
    if (had) { had[2] = Math.min(had[2], y); had[3] = Math.max(had[3], y); } else got.set(c, [i, j, y, y]);
    for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const x = (i + di + 0.5) * CELL, z = (j + dj + 0.5) * CELL;
      if (x < f.x0 - 2.5 || x > f.x1 + 2.5 || z < f.z0 - 2.5 || z > f.z1 + 2.5 || !inside(i + di, j + dj)) continue;
      for (const o of cells.get(key(i + di + 0, j + dj)) ?? []) {
        if (o <= e.y + 0.08 || o >= u.y - 0.08 || Math.abs(o - y) > STEP) continue;
        const r = id(i + di, j + dj, o);
        if (seen.has(r)) continue;
        seen.add(r); todo.push([i + di, j + dj, o]);
      }
    }
  }
  const list = [...got.values()].sort((m, n) => m[1] - n[1] || m[0] - n[0]), rows: Rect[] = [], out: Tread[] = [];
  for (let n = 0; n < list.length;) {
    const [i, j] = list[n];
    let i1 = i, lo = list[n][2], hi = list[n][3];
    for (n++; n < list.length && list[n][1] === j && list[n][0] === i1 + 1; n++) { i1++; lo = Math.min(lo, list[n][2]); hi = Math.max(hi, list[n][3]); }
    const box = { x0: i * CELL - 0.2, z0: j * CELL - 0.2, x1: (i1 + 1) * CELL + 0.2, z1: (j + 1) * CELL + 0.2 };
    const up = rows.findIndex((r, k) => r.x0 === box.x0 && r.x1 === box.x1 && Math.abs(r.z1 - (box.z0 + 0.4)) < 1e-6 && Math.abs(out[k].lo - lo) < 0.4);
    if (up >= 0) { rows[up].z1 = box.z1; out[up].lo = Math.min(out[up].lo, lo); out[up].hi = Math.max(out[up].hi, hi); continue; }
    rows.push(box); out.push({ box, lo, hi });
  }
  if (!well) return out;
  return out.flatMap((t) => without(well, [rPoly(inset(rectOf(well[0]), -1))], [rPoly(t.box)]).map((poly) => ({ ...t, box: rectOf(poly[0]), poly })));
}

export const treadPoly = (t: Tread) => t.poly ?? rPoly(t.box);
