
import type { AssetEntry } from '../../../../core/assets.ts';
import type { Road } from '../../../../core/data.ts';
import type { Edge, Graph } from '../../graph.ts';
import { ROAD_Y, type Street } from '../../layout.ts';
import type { Mesh } from '../../mesh.ts';
import { hashStr } from '../../util.ts';

export const DIR = 'modules/world/terrainfix/roads', NAME = 'aprons.json', FILE = `${DIR}/${NAME}`, VERSION = 1;

export interface Apron {
  hero: string; of: string;
  roads: string[];
  len: number; end: 0 | 1;
  surface: string;
  back: number[];
}
export interface Baked { version: number; stamp: string; aprons: Apron[] }

export function heroKey(e: AssetEntry) {
  const h = (e.extra?.hero ?? {}) as { origin?: number[] };
  return [e.extra?.revision ?? '', ...(h.origin ?? []).map((v) => Math.round(v * 100)), ...(e.lods ?? []).map((l) => l?.triangles ?? 0)].join('|');
}

export function freshAprons(b: Baked | null | undefined, heroes: readonly AssetEntry[], known: (building: string) => boolean): Apron[] {
  if (!b || b.version !== VERSION || !b.stamp || !Array.isArray(b.aprons)) return [];
  const by = new Map(heroes.map((e) => [e.id, e]));
  return b.aprons.filter((a) => {
    const e = a && by.get(a.hero), h = e?.extra?.hero as { buildings?: string | string[]; landmark?: string; standalone?: boolean } | undefined;
    return !!e && !!h && Array.isArray(a.roads) && Array.isArray(a.back) && a.back.length > 1 && heroKey(e) === a.of
      && ([h.buildings ?? []].flat().some(known) || !!h.landmark || h.standalone === true);
  });
}

export function withApronDrives(roads: Road[], aprons?: readonly Apron[]): Road[] {
  if (!aprons?.length) return roads;
  const by = new Map(aprons.flatMap((a) => a.roads.map((r) => [r, a] as const)));
  return roads.map((r) => { const a = by.get(r.id); return a ? { ...r, surface: a.surface, tags: { ...r.tags, service: 'driveway' } } : r; });
}

type DriveEnd = Pick<Apron, 'end' | 'back'>;
const ends = new WeakMap<Edge, DriveEnd>();

export const driveEnd = (e: Edge) => ends.get(e);
export function markDriveEnd(e: Edge, d: DriveEnd) { ends.set(e, d); }

export function markAprons(g: Graph, aprons?: readonly Apron[]) {
  for (const a of aprons ?? []) for (const e of g.byRoad.get(a.roads[0]) ?? []) if (e.road.id === a.roads[0] && Math.abs(e.line.len - a.len) < 0.5) ends.set(e, a);
}

export function paveToApron(g: Mesh, st: Street, s0: number, s1: number, bias: number) {
  const a = ends.get(st.e);
  if (!a) return false;
  g.use(st.s.layer, st.s.tint, 0.92 + (hashStr(st.e.road.name ?? st.e.road.id) % 16) / 100, bias);
  const e = st.e, L = e.line, n = a.back.length - 1, lift = ROAD_Y - 0.008, dir = a.end ? 1 : -1;
  const from = a.end ? s0 : s1, room = s1 - s0;
  const most = (a.end ? s1 > L.len - 0.01 : s0 < 0.01) ? Infinity : room;
  const reach = a.back.map((b) => Math.max(0, Math.min(most, (a.end ? L.len - b : b) * dir - from * dir)));
  const full = Math.min(...reach), at = (t: number, k: number) => {
    const s = from + dir * t, [px, pz, dx, dz] = L.at(s), o = ((2 * k) / n - 1) * e.hw, over = s - Math.min(L.len, Math.max(0, s));
    const x = px + dx * over - dz * o, z = pz + dz * over + dx * o;
    return [x, z, x, z, lift];
  };
  const quad = (p: number[][]) => g.drape(p);
  const stops = [0, ...L.s.map((s) => (s - from) * dir).filter((t) => t > 0.05 && t < full - 0.05), full].sort((p, q) => p - q);
  for (let i = 0; i + 1 < stops.length; i++) {
    const m = Math.ceil((stops[i + 1] - stops[i]) / 6);
    for (let j = 0; j < m; j++) {
      const t0 = stops[i] + ((stops[i + 1] - stops[i]) * j) / m, t1 = stops[i] + ((stops[i + 1] - stops[i]) * (j + 1)) / m;
      quad([at(t0, 0), at(t0, n), at(t1, n), at(t1, 0)]);
    }
  }
  for (let k = 0; k < n; k++) {
    let p = reach[k], q = reach[k + 1];
    if (Math.abs(p - q) > 2) p = q = Math.max(p, q);
    if (Math.max(p, q) - full < 0.02) continue;
    quad([at(full, k), at(full, k + 1), at(q, k + 1), at(p, k)]);
  }
  return true;
}
