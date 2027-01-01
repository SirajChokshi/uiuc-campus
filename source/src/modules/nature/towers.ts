
import type { HeroesService } from '../heroes/api.ts';
import type { AssetEntry } from '../../core/assets.ts';
import type { Area, Building, Polygon, Prop, XZ } from '../../core/data.ts';
import { groundFits } from '../../core/chapel-shape.ts';
import { boundsOf, inPolygon } from '../../core/geo.ts';
import { Grid, ringDist } from './site.ts';

interface Part { type?: string; center?: number[]; size?: number[]; radius?: number; height?: number; parts?: Part[] }
interface Spot { prop_id?: string; at?: number[]; yaw?: number }
const MARGIN = 1.5, ASSUMED = 6, TALL = 20, FAR = 25;

const isMast = (p: Prop | undefined): p is Prop => !!p?.at && !p.landmark && p.kind !== 'lamp' && (/^(mast|radio_mast)$/.test(p.kind) || (p.kind === 'tower' && !/bell|clock/.test(p.tags?.['tower:type'] ?? '')) || p.tags?.man_made === 'mast');
const ok = (v: unknown, n: number): v is number[] => Array.isArray(v) && v.length >= n && v.every(Number.isFinite);

function baseOf(e: AssetEntry): XZ[] {
  const col = (e.collider ?? {}) as Part, pts: XZ[] = [];
  for (const q of col.parts ?? [col]) {
    if (!q) continue;
    const round = q.type === 'cylinder' && (q.radius ?? 0) > 0, size = ok(q.size, 3) ? q.size : null;
    const h = (round ? q.height : size?.[1]) ?? 0;
    if (!(h > 0.1)) continue;
    const [x, y, z] = ok(q.center, 3) ? q.center : [0, h / 2, 0];
    if (y - h / 2 > 2 || Math.hypot(x, z) > FAR) continue;
    for (let k = 0; k < (round ? 8 : 4); k++) {
      if (round) pts.push([x + Math.cos(k * Math.PI / 4) * q.radius!, z + Math.sin(k * Math.PI / 4) * q.radius!]);
      else pts.push([x + (k & 1 ? 0.5 : -0.5) * size![0], z + (k & 2 ? 0.5 : -0.5) * size![2]]);
    }
  }
  return hull(pts);
}

function hull(pts: XZ[]): XZ[] {
  const s = [...pts].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (s.length < 3) return s;
  const half = (l: XZ[]) => {
    const o: XZ[] = [];
    for (const p of l) {
      while (o.length > 1) { const a = o[o.length - 2], b = o[o.length - 1]; if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-9) break; o.pop(); }
      o.push(p);
    }
    o.pop();
    return o;
  };
  return [...half(s), ...half(s.reverse())];
}

const ringAround = ([x, z]: XZ, r: number): XZ[] => Array.from({ length: 12 }, (_, k) => [x + Math.cos((k * Math.PI) / 6) * r, z + Math.sin((k * Math.PI) / 6) * r]);

type Test = (x: number, z: number) => boolean;

export function towerClearance(entries: Iterable<AssetEntry>, props: Prop[]): Test | undefined {
  const byId = new Map(props.map((p) => [p.id, p])), done = new Set<string>(), zones: { r: XZ[]; m: number; x: number; z: number; e: number }[] = [];
  const add = (r: XZ[], [x, z]: XZ, m: number) => { if (r.length >= 3) zones.push({ r, m, x, z, e: Math.max(...r.map((q) => Math.hypot(q[0] - x, q[1] - z))) + m }); };
  for (const e of entries) {
    const spots = e.extra?.placements as Spot[] | undefined;
    if (e.category !== 'props' || !Array.isArray(spots)) continue;
    const tags = e.tags ?? [], tall = (e.scale?.size_m?.[1] ?? 0) >= TALL && tags.some((t) => t === 'mast' || t === 'antenna' || t === 'pylon');
    let base: XZ[] | undefined;
    for (const s of spots) {
      const p = byId.get(s?.prop_id ?? '');
      if (!s || p?.landmark || !(tall || isMast(p))) continue;
      const at = (ok(s.at, 2) ? s.at : p?.at) as XZ | undefined;
      if (!at) continue;
      base ??= baseOf(e);
      const yaw = Number.isFinite(s.yaw) ? s.yaw! : p?.yaw ?? 0, c = Math.cos(yaw), n = Math.sin(yaw);
      if (p) done.add(p.id);
      if (base.length >= 3) add(base.map(([u, v]) => [at[0] + u * c + v * n, at[1] - u * n + v * c]), at, MARGIN);
      else add(ringAround(at, ASSUMED), at, 0);
    }
  }
  for (const p of props) if (isMast(p) && !done.has(p.id)) add(ringAround(p.at, (p.radius ?? 0) > 0 ? p.radius! + MARGIN : ASSUMED), p.at, 0);
  if (!zones.length) return undefined;
  return (x, z) => {
    for (const q of zones) if (Math.abs(x - q.x) < q.e && Math.abs(z - q.z) < q.e && (inPolygon([q.r], x, z) || (q.m > 0 && ringDist(q.r, x, z, q.m) < q.m))) return true;
    return false;
  };
}

const BESIDE = 5;

const isFloodlight = (p: Prop) => !!p.at && (p.tags?.['tower:type'] === 'lighting' || p.tags?.lamp_use === 'recreation' || p.kind === 'floodlight' || p.kind === 'light_mast');

function besideFloodlights(props: Prop[]): Test | undefined {
  const g = new Grid<XZ>(32);
  let any = false;
  for (const p of props) if (isFloodlight(p)) { const [x, z] = p.at; g.add(p.at, x - BESIDE, z - BESIDE, x + BESIDE, z + BESIDE); any = true; }
  return any ? (x, z) => g.at(x, z).some((q) => Math.hypot(q[0] - x, q[1] - z) < BESIDE) : undefined;
}

const STRAY = new Map<string, XZ[]>([['prop_art_startled', [[-815.9, -545.6]]]]);

const FELLED: { building: string; ring: XZ[] }[] = [
  { building: 'osm:way/207257564', ring: [[-1475, 682.5], [-1453, 682.5], [-1453, 690], [-1475, 690]] },
  { building: 'new:vetmed-cancer-care-clinic', ring: [[436, 1811], [476, 1811], [476, 1836], [436, 1836]] },
  { building: 'osm:way/138484201', ring: [[-156, 209.5], [-150, 209.5], [-150, 219], [-156, 219]] },
];

export function modelGround(entries: Iterable<AssetEntry>, props: Prop[], areas: Area[], buildings: Building[] = []) {
  const ids = new Set<string>(), stray: XZ[] = [];
  let claims: Set<string> | undefined;
  for (const e of entries) {
    const spots = e.extra?.placements as Spot[] | undefined;
    if (e.category !== 'props' || !Array.isArray(spots) || !(e.extra!.covers_areas || STRAY.has(e.id))) continue;
    claims ??= new Set(props.filter((p) => p.landmark).map((p) => p.id));
    if (!spots.some((s) => s && !claims!.has(s.prop_id ?? ''))) continue;
    for (const id of [e.extra!.covers_areas].flat()) if (typeof id === 'string') ids.add(id);
    stray.push(...(STRAY.get(e.id) ?? []));
  }
  const list = areas.filter((a) => ids.has(a.id) && a.polygon?.[0]?.length >= 3).map((a) => ({ poly: a.polygon, b: boundsOf(a.polygon[0]) }));
  const felled = FELLED.filter((f) => buildings.some((b) => b.id === f.building && groundFits(b))).map((f) => [f.ring]);
  const lit = besideFloodlights(props);
  if (!list.length && !stray.length && !felled.length && !lit) return {};
  const covered = list.length ? (x: number, z: number, r: number) => list.some(({ poly, b }) => x > b.minX - r && x < b.maxX + r && z > b.minZ - r && z < b.maxZ + r && (inPolygon(poly, x, z) || (r > 0 && ringDist(poly[0], x, z, r) < r))) : undefined;
  const crowds: Test = (x, z) => !!lit?.(x, z) || !!covered?.(x, z, 0) || stray.some((q) => Math.hypot(q[0] - x, q[1] - z) < 1) || felled.some((f) => inPolygon(f, x, z));
  return { covered, crowds };
}

export function withHeroes(heroes: HeroesService | undefined, patches: readonly { polygon: Polygon; clear: boolean }[] | undefined, treeless: Test | undefined, ground: { covered?: (x: number, z: number, r: number) => boolean; crowds?: Test }) {
  const c = heroes?.clearance;
  if (!c) return { treeless, ...ground };
  const { covered, crowds } = ground;
  return {
    crowds, gone: (id: string) => c.hides(id),
    treeless: (x: number, z: number) => !!treeless?.(x, z) || c.clears('trees', x, z),
    covered: (x: number, z: number, r: number) => !!covered?.(x, z, r) || c.clears('plants', x, z),
    patches: [...(patches ?? []), ...c.bare.map((ring) => ({ polygon: [ring], clear: true }))],
  };
}
