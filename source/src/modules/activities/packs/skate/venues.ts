import type { Area, XZ } from '../../../../core/data.ts';
import { centroid, inPolygon, ringArea } from '../../../../core/geo.ts';
import { dist } from '../../graph.ts';
import { SOLEMN, UNSUITABLE } from '../../landmarks.ts';
import type { Sites } from '../../sites.ts';

export interface Venue { at: XZ; yaw: number; len: number; wid: number;   place: string }

export type ClutterNear = (p: XZ, r: number) => { x: number; z: number; r: number }[];

export const local = (o: XZ, yaw: number, along: number, across: number): XZ => {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  return [o[0] + fx * along - fz * across, o[1] + fz * along + fx * across];
};

export const offsets = (o: XZ, yaw: number, x: number, z: number): XZ => {
  const fx = -Math.sin(yaw), fz = -Math.cos(yaw), dx = x - o[0], dz = z - o[1];
  return [dx * fx + dz * fz, dz * fx - dx * fz];
};

function axis(ring: XZ[]) {
  let best = 0, yaw = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i], b = ring[(i + 1) % ring.length], l = dist(a, b);
    if (l > best) { best = l; yaw = Math.atan2(a[0] - b[0], a[1] - b[1]); }
  }
  return yaw;
}

const SIZES: [number, number][] = [[42, 22], [36, 18], [30, 14], [26, 12], [22, 10]];
type Patch = Omit<Venue, 'place'>;

function fit(sites: Sites, a: Area, clutterAt?: ClutterNear): Patch | null {
  const ring = a.polygon[0], c = centroid(ring), yaw = axis(ring), fx = -Math.sin(yaw), fz = -Math.cos(yaw);
  const U = ring.map((p) => (p[0] - c[0]) * fx + (p[1] - c[1]) * fz), V = ring.map((p) => (p[1] - c[1]) * fx - (p[0] - c[0]) * fz);
  const u0 = Math.min(...U), v0 = Math.min(...V), L = Math.max(...U) - u0, W = Math.max(...V) - v0;
  if (L * W < 250 || Math.max(L, W) > 400) return null;
  const g = Math.max(2, Math.sqrt((L * W) / 1500)), nu = Math.floor(L / g), nv = Math.floor(W / g);
  const clutter = clutterAt?.(c, Math.hypot(L, W) / 2) ?? [];
  const lot = a.kind === 'parking', roads = !lot && sites.geo.roadsNear(c[0], c[1], Math.hypot(L, W) / 2 + 10).length > 0;
  const pt = (i: number, j: number) => local(c, yaw, u0 + (i + 0.5) * g, v0 + (j + 0.5) * g);
  const S = new Int32Array((nu + 1) * (nv + 1)), row = nv + 1;
  for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) {
    const p = pt(i, j);
    const shut = !inPolygon(a.polygon, p[0], p[1]) || !!sites.solidAt(p[0], p[1]) || (roads && sites.onRoadway(p)) || clutter.some((o) => Math.hypot(o.x - p[0], o.z - p[1]) < o.r);
    S[(i + 1) * row + j + 1] = (shut ? 1 : 0) + S[i * row + j + 1] + S[(i + 1) * row + j] - S[i * row + j];
  }
  const ci = -u0 / g, cj = -v0 / g;
  for (const [len, wid] of SIZES) {
    let best: Patch | null = null, low = Infinity;
    for (const turn of [0, 1]) {
      const di = Math.ceil((turn ? wid : len) / g), dj = Math.ceil((turn ? len : wid) / g);
      const scan = [] as [number, number, number][];
      for (let i = 0; i + di <= nu; i++) for (let j = 0; j + dj <= nv; j++) {
        if (S[(i + di) * row + j + dj] - S[i * row + j + dj] - S[(i + di) * row + j] + S[i * row + j]) continue;
        scan.push([Math.hypot(i + di / 2 - ci, j + dj / 2 - cj), i, j]);
      }
      scan.sort((p, q) => p[0] - q[0]);
      for (const [d, i, j] of scan.slice(0, 4)) {
        if (d >= low) break;
        const at = pt(i + di / 2 - 0.5, j + dj / 2 - 0.5), h = turn ? yaw + Math.PI / 2 : yaw, y = sites.geo.height(at[0], at[1]);
        const ends = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([m, n]) => local(at, h, (m * len) / 2, (n * wid) / 2));
        if (sites.blocked(at, 3) || ends.some((e) => sites.blocked(e, 1) || Math.abs(sites.geo.height(e[0], e[1]) - y) > 1 || sites.fenced(at, e))) continue;
        low = d; best = { at, yaw: h, len, wid };
      }
    }
    if (best) return best;
  }
  return null;
}

function nameFor(sites: Sites, a: Area, at: XZ) {
  if (a.name) return `at ${a.name}`;
  const near = sites.buildingsAround(at, 0, 120, /./, 4, (b) => !!b.name && !SOLEMN.test(b.name) && !UNSUITABLE.test(b.name) && !/entrance|pavilion|gatehouse|apartments?$/i.test(b.name));
  const s = near.sort((p, q) => dist(p.at, at) - dist(q.at, at))[0];
  return s ? `by ${/^(Institute|Museum|Library|Quad)/.test(s.name) ? 'the ' : ''}${s.name.replace(/ \(.*\)$/, '')}` : '';
}

interface Found extends Patch { area: Area }

function areas(sites: Sites, kind: string, reach: number) {
  return (sites.data.areas ?? []).filter((a) => a.kind === kind && a.polygon?.[0]?.length > 2 && Math.abs(ringArea(a.polygon[0])) > 500
    && !SOLEMN.test(a.name ?? '') && !UNSUITABLE.test(a.name ?? '') && !/grass|dirt|gravel|compacted/.test(a.tags?.surface ?? ''))
    .map((a) => ({ a, c: centroid(a.polygon[0]), size: Math.abs(ringArea(a.polygon[0])) })).filter((q) => dist(q.c, sites.spawn) < reach && !sites.inVista(q.c));
}

export function findVenues(sites: Sites, big: boolean, clutter?: ClutterNear): { school: Venue; jam: Venue } {
  let list = areas(sites, 'plaza', big ? 1600 : 3000);
  if (list.length < 2) list = [...list, ...areas(sites, 'parking', big ? 1600 : 3000)];
  const seen = new Map<Area, Found | null>();
  const get = (a: Area) => { if (!seen.has(a)) { const p = fit(sites, a, clutter); seen.set(a, p && { ...p, area: a }); } return seen.get(a)!; };
  let school: Found | null = null, jam: Found | null = null, top = -Infinity;
  for (const q of [...list].sort((p, r) => dist(p.c, sites.spawn) - dist(r.c, sites.spawn)).slice(0, 10)) {
    const v = get(q.a);
    if (!v) continue;
    const k = (v.len >= 26 ? 600 : 0) + Math.min(v.len * v.wid, 400) + (q.a.name ? 400 : 0) - dist(v.at, sites.spawn);
    if (k > top) { top = k; school = v; }
  }
  const room = (v: Patch) => v.len * v.wid - dist(v.at, sites.spawn) * 0.2;
  const likely = (q: (typeof list)[number]) => dist(q.c, sites.spawn) * 2 - Math.min(q.size, 2500);
  for (const q of list.filter((q) => q.size > 1200 || !big).sort((p, r) => likely(p) - likely(r)).slice(0, 10)) {
    const v = school && q.a !== school.area && dist(q.c, school.at) > (big ? 200 : 40) ? get(q.a) : null;
    if (v && (!jam || room(v) > room(jam))) { jam = v; if (v.len >= 42) break; }
  }
  const done = (f: Found): Venue => ({ at: f.at, yaw: f.yaw, len: f.len, wid: f.wid, place: nameFor(sites, f.area, f.at) });
  const spare = (yaw: number, far: number): Venue => ({ at: sites.open(sites.outsideVista(sites.nearby(sites.spawn, far, far + 30, yaw)), 60, 6), yaw, len: 22, wid: 10, place: '' });
  const one = school ? done(school) : spare(1, 40);
  return { school: one, jam: jam ? done(jam) : school ? { ...one, yaw: one.yaw + Math.PI } : spare(-2, 90) };
}
