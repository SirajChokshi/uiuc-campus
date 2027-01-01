import type { Polygon, XZ } from '../../../core/data.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const str = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const size = (v: unknown) => typeof v === 'number' && Number.isFinite(v) && v >= 0;
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && v.every((n) => typeof n === 'number' && Number.isFinite(n));
const ids = (v: unknown) => (Array.isArray(v) ? [...new Set(v.map(str).filter(Boolean))] : []);

export interface WingCost { draws: number; triangles: number; textureMB: number }
export const WING_LIMIT = { draws: 280, triangles: 2000000 };
export const ATRIUM = 'atrium';
export const MAIN = 'main';

export interface Wing {
  wing: string;
  rooms: string[];
  sees: string[] | null;
  cost: WingCost | null;
  together: string;
  outline: Polygon | null;
  core: boolean;
}

export function readCost(v: unknown): WingCost | null {
  const o = obj(v);
  return size(o.draws) && size(o.triangles) ? { draws: o.draws as number, triangles: o.triangles as number, textureMB: size(o.textureMB) ? (o.textureMB as number) : 0 } : null;
}

function outlineOf(v: unknown): Polygon | null {
  if (!Array.isArray(v)) return null;
  const rings = (is2(v[0]) ? [v] : v) as unknown[];
  return rings.length && rings.every((r) => Array.isArray(r) && r.length >= 3 && r.every(is2)) ? (rings as Polygon) : null;
}

export function readWing(p: Obj, id: string, levels: readonly number[]): Wing | null {
  const wing = str(p.wing), rooms = ids(p.rooms);
  if (!wing && !rooms.length && p.core !== true) return null;
  const named = wing || id;
  return {
    wing: named, rooms, sees: Array.isArray(p.sees) ? ids(p.sees).filter((q) => q !== id) : null, cost: readCost(p.cost),
    together: str(p.together), outline: outlineOf(p.outline),
    core: p.core === true || (p.core !== false && levels.length > 1 && /^cores?$/i.test(named)),
  };
}

export function ownerOf(q: Obj): { part?: string; room?: string } {
  const part = str(q.part), room = str(q.roomId) || str(q.room);
  return { ...(part && { part }), ...(room && { room }) };
}

export const sumCost = (list: Iterable<WingCost>): WingCost => {
  const out = { draws: 0, triangles: 0, textureMB: 0 };
  for (const c of list) { out.draws += c.draws; out.triangles += c.triangles; out.textureMB += c.textureMB; }
  return out;
};
export const fitsWings = (c: WingCost) => c.draws <= WING_LIMIT.draws && c.triangles <= WING_LIMIT.triangles;
