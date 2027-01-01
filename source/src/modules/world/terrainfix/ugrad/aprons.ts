
import type { WorldData, XZ } from '../../../../core/data.ts';
import type { Zone } from '../../areas.ts';
import type { Patch } from '../../grounds.ts';
import { isShared, type Layout, type Street } from '../../layout.ts';
import type { Model } from '../../model.ts';
import { surf } from '../../surfaces.ts';
import { Grid, PolyIndex, area, bbox, clamp, cleanRing, inRing } from '../../util.ts';

export type Mouth = [x: number, z: number, nx: number, nz: number, half: number, reach: number];
export type Row = [x: number, z: number, dx: number, dz: number, n: number, yaw: number];
export interface More {
  gravel?: 1; mouth?: Mouth;
    lot?: Row[];
    site?: 1;
    needs?: XZ;
}
export type Apron = [building: string, door: XZ, face: XZ, ring: XZ[], more?: More];
export const LOOSE = /^(bin|bike_rack|bench|lawn_chair|picnic|planter|notice_board|dumpster|cafe_table)$/;
export type WithAprons = WorldData & { garageAprons?: Apron[] };

const LIFT = 0.016, PRI = 5.6;
const mouths = new WeakMap<Layout, Mouth[]>();

export function layAprons(M: Model, list: Apron[] | undefined) {
  if (!list?.length) return;
  const concrete = surf('concrete'), gravel = surf('gravel', 'gravel', 0xd8c8ae), asphalt = surf('asphalt', 'asphalt', 0xf0f0f0);
  const grid = new Grid<Zone>(32), swept = new Grid<XZ[]>(32), open: Mouth[] = [];
  list.forEach(([id, , [nx, nz], ring, more], i) => {
    const r = cleanRing(ring), poly = [r], b = bbox(r), size = Math.abs(area(r)), s = more?.gravel ? gravel : more?.lot ? asphalt : concrete;
    if (size < 1 || M.zones.grid.box(b.minX, b.minZ, b.maxX, b.maxZ).some((q) => q.patch && q.pri !== PRI && !(more?.site && q.front) && q.b.minX < b.maxX && q.b.maxX > b.minX && q.b.minZ < b.maxZ && q.b.maxZ > b.minZ && !(more?.mouth && padWithin(q, r, size, s.key))
      && (r.some(([x, z]) => inRing(q.poly[0], x, z)) || q.poly[0].some(([x, z]) => inRing(r, x, z))))) return;
    const patch: Patch = { id: `apron:${id}:${i}`, polygon: poly, clear: true, felled: true, surface: s.key, border: 0, order: 0 };
    const z: Zone = { a: { id: `patch:${patch.id}`, kind: more?.lot ? 'parking' : 'plaza', polygon: poly, tags: { surface: s.key } }, poly, b, size, s, pri: PRI, lift: LIFT, water: false, level: NaN,
      hard: true, sport: '', patch, box: { cx: (b.minX + b.maxX) / 2, cz: (b.minZ + b.maxZ) / 2, ux: nx, uz: nz, hl: Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2, hw: Math.hypot(b.maxX - b.minX, b.maxZ - b.minZ) / 2 } };
    if (more?.lot) z.stalls = more.lot.flatMap(([x, y, dx, dz, n, yaw]) => Array.from({ length: n }, (_, k) => ({ x: x + dx * k, z: y + dz * k, yaw, w: 2.8, l: 5.4 })));
    if (more?.site) swept.addB(r, b);
    if (r.length > 24) z.index = new PolyIndex(poly, b.minZ, b.maxZ);
    M.zones.list.push(z); M.zones.grid.addB(z, b); M.patches.push(patch);
    grid.addB(z, b);
    if (more?.mouth) open.push(more.mouth);
  });
  for (const it of M.F.items) {
    if (it.kind === 'manhole') continue;
    if (it.inferred && !it.fixed && LOOSE.test(it.kind) && swept.at(it.x, it.z).some((r) => inRing(r, it.x, it.z))) { it.off = true; continue; }
    for (const z of grid.at(it.x, it.z)) if (inRing(z.poly[0], it.x, it.z)) { it.y = Math.max(it.y, M.ground(it.x, it.z, -1e9).y); break; }
  }
  if (!open.length) return;
  mouths.set(M.L, open);
  for (const m of open) {
    const hit = hostOf(M.L, m);
    if (hit) hit.st.cuts.push({ s0: clamp(hit.s - m[4], 0, hit.st.e.line.len), s1: clamp(hit.s + m[4], 0, hit.st.e.line.len), side: hit.side, depth: 0.99 });
  }
}

export function curbSpans(M: Model, z: Zone, p: XZ, q: XZ, n: XZ, whole: [number, number][]): [number, number][] {
  if (z.pri !== PRI || !z.patch || !whole.length) return whole;
  const len = Math.hypot(q[0] - p[0], q[1] - p[1]), k = Math.max(1, Math.ceil(len / 0.5)), out: [number, number][] = [];
  const sg = ((q[1] - p[1]) * n[0] - (q[0] - p[0]) * n[1]) * area(z.poly[0]) > 0 ? 0.6 : -0.6;
  for (let i = 0; i < k; i++) {
    const f = (i + 0.5) / k, x = p[0] + (q[0] - p[0]) * f + n[0] * sg, y = p[1] + (q[1] - p[1]) * f + n[1] * sg;
    if (!whole.some(([a, b]) => f >= a && f <= b) || M.zones.at(x, y)?.hard || M.F.inBuilding(x, y, 0.5)) continue;
    const last = out[out.length - 1];
    if (last && last[1] === i / k) last[1] = (i + 1) / k; else out.push([i / k, (i + 1) / k]);
  }
  return out;
}

const padWithin = (q: Zone, r: XZ[], size: number, key: string) => q.hard && q.s.key === key && q.lift > LIFT && q.size < size && q.poly[0].every(([x, z]) => inRing(r, x, z));

function hostOf(L: Layout, [x, z, nx, nz]: Mouth): { st: Street; s: number; side: number } | undefined {
  for (const h of L.g.near(x, z, 14, (e) => e.cls === 'drive' && !e.hidden)) {
    const st = L.streets[h.e.i], side = h.off > 0 ? 1 : 0, d = side ? 1 : -1;
    if (Math.abs(h.d - h.e.hw) > 1.5 || -h.dz * d * nx + h.dx * d * nz < 0.7) continue;
    if (st.prof || !st.side[side].curb || isShared(st, h.s, side)) return undefined;
    return { st, s: h.s, side };
  }
  return undefined;
}

export function openCurbs<O extends { x: number; z: number; tx: number; tz: number; nx: number; nz: number; half: number; back: number; flare: number; skew: number; depth: number; end: number; reach: number }>(
  L: Layout, make: (st: Street, side: number, s: number) => O, add: (o: O) => void) {
  for (const m of mouths.get(L) ?? []) {
    const hit = hostOf(L, m);
    if (!hit) continue;
    const [, , nx, nz, half, reach] = m, o = make(hit.st, hit.side, hit.s), out = nx * o.nx + nz * o.nz;
    o.skew = clamp((nx * o.tx + nz * o.tz) / Math.max(0.5, out), -1, 1);
    o.back = Math.min(7, half / Math.max(0.6, out));
    o.flare = 0.9;
    o.depth = hit.st.side[hit.side].walk || reach < 0.8 ? 0 : Math.min(reach, 2.4);
    o.half = o.back + (o.depth ? clamp(o.depth * 0.3, 0.35, 0.7) : 0.25);
    o.end = LIFT + 0.008;
    add(o);
  }
}
