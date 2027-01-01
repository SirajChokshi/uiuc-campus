import type { Polygon, XZ } from '../../../core/data.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.filter((q): q is Obj => !!q && typeof q === 'object') : []);
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const str = (v: unknown) => (typeof v === 'string' ? v.trim() : fin(v) ? String(v) : '');
const strs = (v: unknown) => [v].flat().map(str).filter(Boolean);
const is2 = (v: unknown): v is XZ => Array.isArray(v) && v.length === 2 && fin(v[0]) && fin(v[1]);
const poly = (v: unknown): Polygon | null => {
  if (!Array.isArray(v)) return null;
  const rings = (is2(v[0]) ? [v] : v) as unknown[];
  return rings.length && rings.every((r) => Array.isArray(r) && r.length >= 3 && r.every(is2)) ? (rings as Polygon) : null;
};

export interface DrawnRoom { id: string; kind: string; name?: string; number?: string; unit?: string; polygon: Polygon }
export interface DrawnOpening { at: XZ; width: number;   sized?: true; height?: number; kind: 'door' | 'open' | 'window' | 'exit'; between?: string[] }
export interface DrawnLink { kind: 'stairs' | 'elevator' | 'ramp'; at: XZ; yaw: number }
export interface Drawn { level: number; y?: number; height?: number; rooms: DrawnRoom[]; openings: DrawnOpening[]; links: DrawnLink[] }
export interface Mirror { axis: 'x' | 'z';   floors: number[] | null }
export interface More { numbers: Map<string, string>; only: string[]; mirror: Mirror | null; plan: Drawn[] }

const opt = <T extends object>(o: T): T => { for (const k of Object.keys(o) as (keyof T)[]) if (o[k] === undefined || o[k] === '') delete o[k]; return o; };

function drawn(o: Obj): Drawn | null {
  if (!fin(o.level)) return null;
  const seen = new Set<string>(), rooms: DrawnRoom[] = [];
  list(o.rooms).forEach((r, i) => {
    const p = poly(r.polygon), id = str(r.id) || `p${i}`;
    if (!p || seen.has(id)) return;
    seen.add(id);
    rooms.push(opt({ id, kind: str(r.kind) || 'office', name: str(r.name), number: str(r.number), unit: str(r.unit), polygon: p }));
  });
  if (!rooms.length) return null;
  const openings = list(o.openings).flatMap((q): DrawnOpening[] => {
    if (!is2(q.at)) return [];
    const kind = q.kind === 'window' || q.kind === 'open' || q.kind === 'exit' ? q.kind : 'door', between = strs(q.between);
    return [opt({ at: q.at, width: fin(q.width) && q.width > 0 ? q.width : kind === 'window' ? 1.5 : 1.2, sized: fin(q.width) && q.width > 0 ? true : undefined, height: fin(q.height) && q.height > 0 ? q.height : undefined, kind, between: between.length ? between : undefined })];
  });
  const links = list(o.links).flatMap((q): DrawnLink[] => (is2(q.at) ? [{ kind: q.kind === 'elevator' || q.kind === 'ramp' ? q.kind : 'stairs', at: q.at, yaw: fin(q.yaw) ? q.yaw : 0 }] : []));
  return opt({ level: o.level, y: fin(o.y) ? o.y : undefined, height: fin(o.height) && o.height > 0 ? o.height : undefined, rooms, openings, links });
}

const axisOf = (v: unknown): 'x' | 'z' | null => (v === 'x' || v === true ? 'x' : v === 'z' ? 'z' : null);

function mirrorOf(f: Obj): Mirror | null {
  const v = f.mirror, whole = axisOf(v);
  if (whole) return { axis: whole, floors: null };
  if (Array.isArray(v)) { const floors = v.filter(fin); return floors.length ? { axis: 'x', floors } : null; }
  const o = obj(v), given = [o.floors ?? o.levels ?? o.level ?? o.floor].flat().filter(fin);
  if (given.length) return { axis: axisOf(o.axis ?? o.along ?? o.dir) ?? 'x', floors: given };
  const keyed = Object.entries(o).filter(([k, a]) => fin(+k) && axisOf(a));
  if (keyed.length) return { axis: axisOf(keyed[0][1])!, floors: keyed.map(([k]) => +k) };
  const each = list(f.floors).filter((q) => fin(q.level) && axisOf(q.mirror));
  return each.length ? { axis: axisOf(each[0].mirror)!, floors: each.map((q) => q.level as number) } : null;
}

export function readMore(f: Obj): More | null {
  const numbers = new Map<string, string>();
  for (const o of list(f.rooms)) if (o.close !== true && str(o.number)) for (const id of strs(o.id)) numbers.set(id, str(o.number));
  const only = strs(f.only), mirror = mirrorOf(f), plan = list(f.plan).map(drawn).filter((d): d is Drawn => !!d);
  return numbers.size || only.length || mirror || plan.length ? { numbers, only, mirror, plan } : null;
}
