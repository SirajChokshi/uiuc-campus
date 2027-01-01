import type { AssetEntry } from '../../core/assets.ts';
import type { Home, Provenance } from '../../core/data.ts';
import type { HomeStyle } from './api.ts';
import type { Act } from './plan.ts';

type Obj = Record<string, unknown>;
export type P3 = [number, number, number];
export const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const strs = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(strs) : []);

export function keysOf(h: Home, style: HomeStyle | null): string[] {
  return [...new Set([h.id, style, h.interiorId, h.buildingId].filter((k): k is string => typeof k === 'string' && k.length > 1).map((k) => k.toLowerCase()))];
}
const word = (hay: string, k: string) => new RegExp(`(^|[^a-z0-9])${k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9])`).test(hay);

export function matchScore(e: AssetEntry, keys: string[], homeId: string): number {
  if (!e || e.category !== 'homes' || !/\.(glb|gltf)$/i.test(e.path ?? '')) return 0;
  const x = obj(e.extra);
  const fields = ['home', 'homeId', 'home_id', 'homeKey', 'key', 'slug', 'style', 'interiorId', 'interior_id', 'buildingId', 'building_id', 'address'];
  const named = fields.flatMap((f) => [...strs(e[f]), ...strs(x[f])]).map((s) => s.toLowerCase());
  const id = String(e.id).toLowerCase(), rest = [e.name, e.subcategory, e.path, ...strs(e.tags)].filter(Boolean).join(' ').toLowerCase();
  let s = 0;
  if (named.includes(homeId.toLowerCase())) s = 6;
  else if (keys.some((k) => named.some((n) => n === k || word(n, k)))) s = 5;
  else if (keys.some((k) => word(id, k))) s = 4;
  else if (keys.some((k) => word(rest, k))) s = 3;
  if (!s) return 0;
  const kind = `${id} ${e.subcategory ?? ''} ${strs(e.tags).join(' ')} ${x.kind ?? ''} ${x.role ?? ''}`.toLowerCase();
  if (/exterior|facade|shell_out|outside/.test(kind) && !/interior/.test(kind)) return 0;
  if (/collider|collision/.test(kind)) return 0;
  const lod = /lod[_-]?(\d)/.exec(id); if (lod) s -= Number(lod[1]) * 0.1;
  if (/interior|apartment|unit|room|full|scene/.test(kind)) s += 0.5;
  return s;
}

export function findModel(entries: Iterable<AssetEntry>, h: Home, style: HomeStyle | null): AssetEntry | undefined {
  const keys = keysOf(h, style), vol = (e: AssetEntry) => (e.scale?.size_m ?? [0, 0, 0]).reduce((a, b) => a * b, 1);
  let best: AssetEntry | undefined, bs = 0;
  for (const e of entries) {
    const s = matchScore(e, keys, h.id);
    if (s > bs || (s === bs && s > 0 && best && vol(e) > vol(best))) { best = e; bs = s; }
  }
  return best;
}

export interface Spot { act: Act; x: number; z: number; label?: string;   target: P3; yaw?: number }

export function point(v: unknown): P3 | null {
  if (Array.isArray(v) && v.every(num)) return v.length === 3 ? [v[0], v[1], v[2]] : v.length === 2 ? [v[0], 0, v[1]] : null;
  const o = obj(v);
  if (num(o.x) && num(o.z)) return [o.x, num(o.y) ? o.y : 0, o.z];
  for (const k of ['at', 'pos', 'position', 'center', 'stand', 'use', 'point', 'xyz', 'location', 'translation']) if (o[k] !== undefined) { const p = point(o[k]); if (p) return p; }
  return null;
}
export function readProvenance(e: AssetEntry): Provenance | undefined {
  const x = obj(e.extra), r = obj(e.provenance ?? x.provenance ?? obj(x.home).provenance ?? e.reference);
  if (!Object.keys(r).length) return undefined;
  return { status: r.status === 'verified' || r.status === 'sourced' ? 'verified' : 'inferred', sources: [] };
}
