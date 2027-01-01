
import type { AssetEntry } from '../../../core/assets.ts';
import type { XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward } from '../../../core/geo.ts';
import { hifiCap, texelsHeld } from '../../../core/hifi.ts';
import type { HeroLightmap } from '../api.ts';
import type { HeroSpec } from '../hero-spec.ts';

export type Crossing = 'direct' | 'guided' | 'loader';

export type Why =
  | 'no-exit' | 'sealed' | 'shifted' | 'blocked' | 'kind'
  | 'along' | 'through' | 'rise' | 'turn' | 'inner' | 'narrow';

export interface InteriorCost {
  downloadMB: number;
  triangles: number;
  textureMB: number;
  area: number;
}

export interface DoorwayFacts {
  along: number;
  through: number;
  rise: number;
  turn: number;
  width?: number;
  span?: number;
  kind?: string;
  authored?: boolean;
  sealed?: boolean;
  shifted?: boolean;
  blocked?: boolean;
  inner?: number;
  cost?: InteriorCost;
}

export interface Verdict {
  how: Crossing;
  why: Why[];
  huge: boolean;
}

export interface Limits { along: number; through: number; rise: number; turn: number; inner: number }

export const DIRECT: Limits = { along: 0.4, through: 1.25, rise: 0.3, turn: 15, inner: 1 };
export const GUIDED: Limits = { along: 2.5, through: 3, rise: 1, turn: 60, inner: 4.5 };
const NARROW = 0.65;
const BODY = 0.4;
const AWKWARD = new Set(['revolving', 'overhead']);

export const LOAD: Omit<InteriorCost, 'area'> = { textureMB: 360, triangles: 1_850_000, downloadMB: 27 };
const ALONE = 1.5;

export function loadOf(c: InteriorCost) {
  const a = c.textureMB / LOAD.textureMB, b = c.triangles / LOAD.triangles, d = c.downloadMB / LOAD.downloadMB;
  return Math.max((a + b + d) / 3, Math.max(a, b, d) / ALONE);
}
export const HUGE = 1;
export const isHuge = (c: InteriorCost | undefined) => !!c && loadOf(c) > HUGE;

const KEYS = ['along', 'through', 'rise', 'turn', 'inner'] as const;

export function classifyDoor(f: DoorwayFacts): Verdict {
  const huge = isHuge(f.cost), hard: Why[] = [];
  if (f.authored === false) hard.push('no-exit');
  if (f.shifted) hard.push('shifted');
  if (f.sealed) hard.push('sealed');
  if (f.blocked) hard.push('blocked');
  if (f.width !== undefined && f.width < NARROW) hard.push('narrow');
  const soft: Why[] = [];
  if (f.kind && AWKWARD.has(f.kind)) soft.push('kind');
  const slack = f.width && f.span ? Math.max(DIRECT.along, Math.max(0, f.span / 2 - BODY) + Math.max(0, f.width / 2 - BODY) - 0.2) : DIRECT.along;
  for (const k of KEYS) {
    const v = Math.abs(f[k] ?? 0);
    if (!(v <= (k === 'along' ? Math.max(GUIDED.along, slack) : GUIDED[k]))) hard.push(k);
    else if (v > (k === 'along' ? slack : DIRECT[k])) soft.push(k);
  }
  if (hard.length) return { how: 'loader', why: hard, huge };
  return soft.length ? { how: 'guided', why: soft, huge } : { how: 'direct', why: soft, huge };
}

export interface Side { at: XZ; y: number; yaw: number; width?: number;   ways?: readonly XZ[] }

export function measureDoor(outside: Side, inside: Side): Pick<DoorwayFacts, 'along' | 'through' | 'rise' | 'turn' | 'width' | 'span'> {
  let o = outside.at, i = inside.at;
  if (outside.ways?.length || inside.ways?.length) {
    let best = Infinity;
    for (const a of outside.ways?.length ? outside.ways : [outside.at]) for (const b of inside.ways?.length ? inside.ways : [inside.at]) {
      const d = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2;
      if (d < best) { best = d; o = a; i = b; }
    }
  }
  const [fx, fz] = yawForward(inside.yaw), dx = o[0] - i[0], dz = o[1] - i[1];
  const width = Math.min(outside.width || Infinity, inside.width || Infinity);
  return {
    along: dz * fx - dx * fz, through: dx * fx + dz * fz, rise: inside.y - outside.y,
    turn: (Math.abs(wrapAngle(outside.yaw - inside.yaw)) * 180) / Math.PI,
    ...(Number.isFinite(width) && { width }), ...(outside.width && inside.width && { span: Math.max(outside.width, inside.width) }),
  };
}


type Lod = NonNullable<AssetEntry['lods']>[number] & { release_bytes?: number; texels_at?: Record<string, number> };
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0);
const BC7 = 4 / 3;
const BAKE_MB = 9, LEVEL_MB = 15, SURFACE_MB = 4, SURFACE_DL = 0.49;
const PART_SHARE = 0.7;

const finest = (e: AssetEntry): Lod | undefined => {
  let best: Lod | undefined;
  for (const l of e.lods ?? []) if (l.path && (!best || l.level < best.level)) best = l;
  return best;
};
const bakes = (list: readonly HeroLightmap[]) => {
  let n = 0;
  for (const m of list) if (!m.vertex) n += (m.map ? 1 : 0) + (m.daylight?.map ? 1 : 0) + ((m as { night?: { map?: string } }).night?.map ? 1 : 0);
  return n;
};

export const floorArea = (spec: Pick<HeroSpec, 'levels'>) => {
  let a = 0;
  for (const l of spec.levels) for (const r of l.rooms) a += r.area;
  return a;
};

export function estimateCost(e: AssetEntry, spec: Pick<HeroSpec, 'levels' | 'lightmaps' | 'materials' | 'furniture' | 'parts'>, get: (id: string) => AssetEntry | undefined = () => undefined): InteriorCost {
  const l = finest(e), area = floorArea(spec);
  const main = num(l?.release_bytes) || num(l?.bytes) || num(e.extra?.release_bytes) || num(e.bytes);
  let more = 0, lit = bakes(spec.lightmaps);
  for (const p of spec.parts ?? []) { more += p.bytes; lit += bakes(p.lightmaps); }
  const grow = main > 0 ? 1 + (more / main) * PART_SHARE : 1, whole = num(e.extra?.release_bytes);
  let dl = (whole > main ? 0.93 * main + 0.79 * (whole - main) : main + more * PART_SHARE) / 1e6;
  let tris = (num(l?.triangles) || num(e.hifi?.triangles)) * grow;
  let tex = ((num(l?.texels) || num(e.hifi?.texels)) / 1e6) * BC7 * grow + (lit ? lit * BAKE_MB + spec.levels.length * LEVEL_MB : 0);
  const seen = new Set<string>();
  for (const m of spec.materials.values()) if (!seen.has(m.asset) && get(m.asset)) { seen.add(m.asset); tex += SURFACE_MB; dl += SURFACE_DL; }
  seen.clear();
  for (const f of spec.furniture) {
    const a = get(f.asset);
    if (!a) continue;
    const q = finest(a);
    tris += num(q?.triangles) || num(a.hifi?.triangles);
    if (seen.has(a.id)) continue;
    seen.add(a.id);
    dl += (num(q?.release_bytes) || num(a.extra?.release_bytes) || num(q?.bytes)) / 1e6;
    const px = q ? texelsHeld(q, hifiCap(a, 'ultra', q.path!, 1024)) : num(a.hifi?.texels);
    tex += (px / 1e6) * BC7 * (a.category === 'furniture' && !a.id.startsWith('furn_home_') ? 1 : 4);
  }
  return { downloadMB: dl, triangles: tris, textureMB: tex, area };
}
