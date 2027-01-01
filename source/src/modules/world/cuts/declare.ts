import type { AssetEntry } from '../../../core/assets.ts';
import type { Road, WorldData, XZ } from '../../../core/data.ts';
import { outlineOf } from '../grounds.ts';
import { bbox, cleanRing, dist, inRing } from '../util.ts';
import { isCut, type CutKind, type CutSpec, type CutY } from './spec.ts';

export interface Declared { id: string; cuts: CutSpec[]; owner?: string; drop?: string[] }

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj | undefined => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : undefined);
const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const pair = (v: unknown): v is number[] => Array.isArray(v) && v.length >= 2 && num(v[0]) && num(v[1]);
const R = (v: unknown): XZ[] => (Array.isArray(v) ? v.filter(pair).map((p): XZ => [p[0], p[1]]) : []);
const Y = (v: unknown): CutY | undefined => (num(v) || v === 'grade' ? v : undefined);

const KINDS: Record<string, CutKind> = { pit: 'pit', court: 'pit', courtyard: 'pit', well: 'pit', areaway: 'pit', cut: 'pit', stairs: 'stairs', stair: 'stairs', stairwell: 'stairs', steps: 'stairs', ramp: 'ramp', trench: 'ramp', tunnel: 'tunnel', underpass: 'tunnel', grade: 'grade', paving: 'grade' };
const WALLS = ['concrete', 'brick', 'stone', 'glazed', 'bank', 'none'], RAILS = ['rail', 'balustrade', 'parapet', 'none'], BUILDS = ['engine', 'model', 'floor'];
const pick = <T>(v: unknown, from: string[]) => (typeof v === 'string' && from.includes(v) ? (v as T) : undefined);

function readCut(o: Obj, id: string): CutSpec | null {
  const poly = cleanRing(R(o.polygon)), path = Array.isArray(o.path) ? o.path.filter(pair) : [];
  const c: CutSpec = { id: typeof o.id === 'string' && o.id ? o.id : id };
  const drop = [o.drop].flat().filter((s): s is string => typeof s === 'string' && !!s);
  if (drop.length) c.drop = drop;
  if (poly.length >= 3) c.polygon = poly;
  else if (path.length >= 2) { c.path = path.map((p) => { const y = Y(p[2]); return y === undefined ? [p[0], p[1]] : [p[0], p[1], y]; }); c.width = num(o.width) ? o.width : 3; }
  else return drop.length ? c : null;
  c.kind = KINDS[String(o.kind)] ?? (c.polygon ? 'pit' : 'ramp');
  const y = Y(o.y ?? o.floor_y), from = Y(o.from), to = Y(o.to);
  if (y !== undefined) c.y = y;
  else if (num(o.depth)) c.depth = o.depth;
  if (from !== undefined) c.from = from;
  if (to !== undefined) c.to = to;
  const by = o.built_by ?? o.floor_by ?? o.walls_by;
  c.build = pick(o.build, BUILDS) ?? (by === 'engine' ? 'engine' : typeof by === 'string' ? 'model' : 'engine');
  for (const k of ['railHeight', 'border'] as const) if (num(o[k])) c[k] = o[k];
  if (typeof o.surface === 'string') c.surface = o.surface;
  if (typeof o.drive === 'boolean') c.drive = o.drive;
  const wall = pick<CutSpec['wall']>(o.wall, WALLS), rail = pick<CutSpec['rail']>(o.rail, RAILS);
  if (wall) c.wall = wall;
  if (rail) c.rail = rail;
  if (Array.isArray(o.open)) c.open = o.open.map(R).filter((l) => l.length > 1);
  return c;
}

export const REACH = 200;

export function declaredBy(entries: Iterable<AssetEntry>): Declared[] {
  const out: Declared[] = [];
  for (const e of entries) {
    if (e.category !== 'homes' && e.category !== 'heroes') continue;
    const hero = e.category === 'heroes', id = hero ? e.id : `${e.id}/ground`, at = hero ? null : obj(e.extra?.placement)?.position;
    const O: XZ | null = Array.isArray(at) && num(at[0]) && num(at[2]) ? [at[0], at[2]] : null;
    const cuts = [e.extra?.ground].flat().filter(isCut).map((o, i) => readCut(obj(o)!, `${id}#${i}`)).filter((c): c is CutSpec => !!c && (!O || (c.polygon ?? c.path ?? []).every((p) => dist([p[0], p[1]], O) <= REACH)));
    const drop = cuts.flatMap((c) => c.drop ?? []);
    if (cuts.length) out.push({ id, cuts, owner: e.id, ...(drop.length ? { drop } : {}) });
  }
  return out;
}

export const shapeOf = (c: CutSpec): XZ[] => (c.polygon ? cleanRing(c.polygon) : c.path ? outlineOf({ path: c.path.map(([x, z]): XZ => [x, z]), width: c.width ?? 3 }) : []);

export function unsupported(c: CutSpec) {
  if (!c.kind || c.kind === 'grade') return '';
  return c.kind === 'tunnel' ? 'tunnels are not supported' : c.build === 'engine' || !c.build ? 'the model must draw it (`build` "floor" or "model")' : '';
}

export function sitesFor(d: WorldData, entries: Iterable<AssetEntry>): Declared[] {
  const out = declaredBy(entries);
  if (!out.length) return out;
  for (const s of out) for (const c of s.cuts) if (unsupported(c) && (c.polygon || c.path)) console.info(`[world] ${c.id}: ${unsupported(c)}`);
  for (let i = 0; i < out.length; i++) out[i] = { ...out[i], cuts: out[i].cuts.filter((c) => !unsupported(c)) };
  if (out.some((s) => s.drop?.length)) {
    const pieces = new Map<string, string[]>();
    for (const l of [d.roads ?? [], d.areas ?? [], d.props ?? []] as { id: string }[][]) for (const q of l) { const id = q?.id, k = typeof id === 'string' ? id.indexOf('#') : -1; if (k > 0) { const w = id.slice(0, k), p = pieces.get(w); if (p) p.push(id); else pieces.set(w, [id]); } }
    out.forEach((s, i) => { if (s.drop?.some((id) => pieces.has(id))) out[i] = { ...s, drop: s.drop.flatMap((id) => [id, ...(pieces.get(id) ?? [])]) }; });
  }
  const links = strayed(d.roads ?? [], out).filter((id) => !out.some((s) => s.drop?.includes(id)));
  if (links.length) out.push({ id: 'links', cuts: [], drop: links });
  return out;
}

function strayed(roads: Road[], sites: Declared[]): string[] {
  const open = sites.flatMap((s) => s.cuts.filter((c) => c.kind !== 'grade').map((c) => ({ pit: !!c.polygon && (c.kind ?? 'pit') === 'pit', r: shapeOf(c) }))).filter((o) => o.r.length > 2);
  const pits = open.filter((o) => o.pit).map((o) => ({ r: o.r, b: bbox(o.r) }));
  if (!pits.length) return [];
  const routes = open.filter((o) => !o.pit).map((o) => o.r);
  const out: string[] = [];
  for (const w of roads) {
    if (!(w.tags?.connector || w.id.startsWith('link:')) || !(w.points?.length > 1)) continue;
    const a = w.points[0], b = w.points[w.points.length - 1];
    const hit = pits.find(({ r, b: q }) => a[0] > q.minX - 40 && a[0] < q.maxX + 40 && a[1] > q.minZ - 40 && a[1] < q.maxZ + 40 && inRing(r, a[0], a[1]) !== inRing(r, b[0], b[1]));
    if (hit && !routes.some((r) => r.length > 2 && [a, b, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]].some((p) => inRing(r, p[0], p[1])))) out.push(w.id);
  }
  return out;
}
