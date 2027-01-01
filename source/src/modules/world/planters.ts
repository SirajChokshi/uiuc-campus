import type { AssetEntry } from '../../core/assets.ts';
import type { Area, Prop, Road, WorldData, XZ } from '../../core/data.ts';
import { RANK } from './graph.ts';
import { area, clamp, cleanRing, dist, inRing, segDist, segX } from './util.ts';

export const PLANTER_H = 0.65;
const SETBACK = 0.45;
const BEHIND = 0.2;
const SHALLOWEST = 1.2, DEEPEST = 1.9;

const STREET = { width: 11.2, shift: -0.6,
  ways: ['osm:way/1095036057#0', ...[0, 1, 2, 5, 6, 7, 8].map((n) => `osm:way/480934545#${n}`), 'osm:way/882003360#1', 'osm:way/882003360#2'],
  nodes: [[-1237.2, -299.1], [-1200, -299.7], [-1164.2, -300], [-1104.9, -300.4], [-1065.9, -300.8], [-1020.3, -301.3], [-994.7, -301.6], [-968, -301.9], [-918.7, -302.4]] as XZ[] };

const UNMAPPED: [west: number, east: number, z: number][] = [
  [-1029.8, -1023.8, -308.9], [-940, -931.6, -309.7], [-927, -922.2, -309.8],
  [-904, -896.8, -310], [-886.8, -882.2, -310.1], [-878.5, -873.9, -310.1], [-866.6, -862.2, -310.3],
  [-1091.5, -1086.2, -295], [-1056.3, -1051, -295], [-1035.7, -1031.2, -295],
  [-955.4, -950.2, -295.8], [-946.9, -942.6, -295.8], [-935.9, -930.3, -295.9],
];
const UNMAPPED_DEPTH = 1.5;

export const isPlanter = (b: { tags?: Record<string, string> }) => b.tags?.planter === 'yes';

export const planterCurbAt = (data: Pick<WorldData, 'props'>, x: number, side: number, reach = 12) =>
  !!data.props?.some((p) => isPlanter(p ?? {}) && Math.abs(p.at[0] - x) < reach && (p.at[1] > -302 ? 1 : -1) === side);

function ringOf(p: Prop): XZ[] | null {
  const q = p?.points;
  if (!q || q.length < 4 || p.landmark || p.kind !== 'fence' || p.tags?.fence_type !== 'bars' || !((p.height ?? 9) <= 0.7) || dist(q[0], q[q.length - 1]) > 0.3) return null;
  const r = cleanRing(q), size = Math.abs(area(r));
  return r.length >= 4 && size > 2 && size < 40 ? r : null;
}

function trueStreet(roads: Road[]): Road[] {
  const ways = new Set(STREET.ways), moved = (p: XZ) => STREET.nodes.some((n) => dist(n, p) < 0.05);
  if (!roads.some((r) => ways.has(r?.id) && r.points?.some(moved))) return roads;
  return roads.map((r) => {
    if (!r?.points) return r;
    const wide = ways.has(r.id);
    if (!wide && !moved(r.points[0]) && !moved(r.points[r.points.length - 1])) return r;
    return { ...r, width: wide ? STREET.width : r.width, points: r.points.map((p): XZ => (moved(p) ? [p[0], Math.round((p[1] + STREET.shift) * 100) / 100] : p)) };
  });
}

interface Seg { r: Road; a: XZ; b: XZ; hw: number }
const half = (r: Road) => (r.width > 0 ? r.width : 2) / 2;
const avg = (l: number[]) => l.reduce((s, v) => s + v, 0) / l.length;
const centre = (r: XZ[]): XZ => [avg(r.map((p) => p[0])), avg(r.map((p) => p[1]))];

function seat(ring: XZ[], segs: Seg[]): XZ[] | null {
  const c = centre(ring);
  let road: Seg | undefined, gap = 4;
  for (const s of segs) {
    if (RANK[s.r.kind] < 3) continue;
    const g = Math.abs(segDist(c[0], c[1], s.a, s.b) - s.hw);
    if (g < gap) { gap = g; road = s; }
  }
  if (!road) return null;
  const l = dist(road.a, road.b), ux = (road.b[0] - road.a[0]) / l, uz = (road.b[1] - road.a[1]) / l;
  const U = (p: XZ) => (p[0] - road.a[0]) * ux + (p[1] - road.a[1]) * uz, V = (p: XZ) => (p[1] - road.a[1]) * ux - (p[0] - road.a[0]) * uz;
  const side = V(c) < 0 ? -1 : 1, at = (u: number, v: number): XZ => [road.a[0] + ux * u - uz * v * side, road.a[1] + uz * u + ux * v * side];
  const out = (p: XZ) => V(p) * side, uc = U(c), vc = out(c);
  const us = ring.map(U), vs = ring.map(out);
  const u0 = avg(us.filter((u) => u < uc)), u1 = avg(us.filter((u) => u >= uc)), v0 = avg(vs.filter((v) => v < vc)), v1 = avg(vs.filter((v) => v >= vc));
  if (!(u1 - u0 > 1.5)) return null;
  let back = Infinity;
  for (const u of [u0, uc, u1]) for (const s of segs) {
    if (RANK[s.r.kind] > 0 || s.r.kind === 'rail') continue;
    const m = dist(s.a, s.b);
    if (Math.abs(((s.b[0] - s.a[0]) * ux + (s.b[1] - s.a[1]) * uz) / m) < 0.9) continue;
    const hit = segX(at(u, road.hw), at(u, road.hw + 8), s.a, s.b);
    if (hit) back = Math.min(back, road.hw + hit[0] * 8 - s.hw - BEHIND);
  }
  const front = road.hw + SETBACK;
  if (back - front < SHALLOWEST) return null;
  const deep = Math.min(clamp(v1 - v0, SHALLOWEST, DEEPEST), back - front), near = clamp(v0, front, back - deep);
  const box = [at(u0, near), at(u1, near), at(u1, near + deep), at(u0, near + deep)];
  return area(box) * area(ring) < 0 ? box.reverse() : box;
}

export function preparePlanters(data: WorldData, _entries: Iterable<AssetEntry> | undefined, params: URLSearchParams) {
  if (params.has('raw') || (params.get('skip') ?? '').split(',').includes('planters') || !data.manifest || data.manifest.fixture || !data.props || !data.roads) return;
  const rings = new Map<Prop, XZ[]>();
  for (const p of data.props) { const r = ringOf(p); if (r && !isPlanter(p)) rings.set(p, r); }
  if (!rings.size) return;
  data.roads = trueStreet(data.roads);
  if (data.roads.some((r) => r?.id === STREET.ways[0])) {
    const known = [...rings.values()].map(centre), extra: Prop[] = [];
    for (const [w, e, z] of UNMAPPED) {
      if (known.some((c) => c[0] > w - 1 && c[0] < e + 1 && Math.abs(c[1] - z) < 4)) continue;
      const n = z - UNMAPPED_DEPTH / 2, s = z + UNMAPPED_DEPTH / 2, r: XZ[] = [[w, n], [e, n], [e, s], [w, s]];
      const p: Prop = { id: `planter:${w}_${z}`, kind: 'fence', at: r[0], points: [...r, r[0]], height: 0.5, tags: { fence_type: 'bars', material: 'concrete;metal' } };
      rings.set(p, r); extra.push(p);
    }
    data.props = [...data.props, ...extra];
  }
  const spots = [...rings.values()].map((r) => r[0]), close = (p: XZ, d: number) => spots.some((q) => Math.abs(q[0] - p[0]) < d && Math.abs(q[1] - p[1]) < d);
  const segs: Seg[] = [];
  for (const r of data.roads) {
    if (!r?.points || r.bridge || r.tunnel) continue;
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i];
      if (dist(a, b) > 0.5 && spots.some((q) => segDist(q[0], q[1], a, b) < 25)) segs.push({ r, a, b, hw: half(r) });
    }
  }
  const beds = (data.areas ?? []).filter((a) => a?.kind === 'garden' && a.polygon?.[0]?.length >= 3 && close(a.polygon[0][0], 20));
  const laid = new Map<Area, Area>(), added: Area[] = [];
  data.props = data.props.map((p) => {
    const r = rings.get(p), box = r && seat(r, segs);
    if (!r || !box) return p;
    const bed = beds.find((a) => !laid.has(a) && inRing(r, ...centre(a.polygon[0])));
    if (bed) laid.set(bed, { ...bed, polygon: [box], tags: { ...bed.tags, planter: 'yes' } }); else added.push({ id: `${p.id}#bed`, kind: 'garden', polygon: [box], tags: { planter: 'yes' } });
    return { ...p, at: box[0], points: [...box, box[0]], height: PLANTER_H, tags: { ...p.tags, planter: 'yes' } };
  });
  data.areas = [...(data.areas ?? []).map((a) => laid.get(a) ?? a), ...added];
}
