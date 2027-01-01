
import type { AssetEntry } from '../../../core/assets.ts';
import type { Entrance, XZ } from '../../../core/data.ts';
import { wrapAngle, yawForward, yawFromDir } from '../../../core/geo.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroDoor } from '../../heroes/api.ts';
import { routeOf } from '../door-routes.ts';
import { nameMatch } from '../gen/storefronts.ts';
import { sealedIn } from '../hero-open.ts';
import { fittingOf, isOwnDoor, ownerOf, siteName } from '../hero-site.ts';
import { gap, levelOf, roomIn, type HeroExit, type HeroSpec } from '../hero-spec.ts';
import { ownersOf } from '../site-owner.ts';
import { doorY, doorstepFor } from '../threshold.ts';
import { declaredY, shiftOf, shiftOn } from './walkin-dh-deps.ts';
import { levelOff } from './walkin-dh-seat2-hook.ts';
import { fixedId } from './walkin-dh-pair.ts';
import { drawnAt, lendsTo, spotFor } from './walkin-dh-pair-drawn.ts';
import { dropOutside, resurveyed, surveyWith } from './walkin-dh-merge-live.ts';
import { measuredY, staleAt, stoopOf, witnessOf } from './walkin-dh-stoop.ts';
import { estimateCost, measureDoor, type DoorwayFacts, type InteriorCost, type Side } from './walkin-survey.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const is3 = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(fin);
const str = (v: unknown) => (typeof v === 'string' ? v : '');

export interface DoorSide extends Side { id?: string; kind?: string;   guessed?: boolean }
export type Source = 'model' | 'storefront' | 'shell' | 'record' | 'spot';

const SECOND = new Set(['also', 'shared', 'named', 'inside']);
const BEFORE = 0.5;
export const PORCH = 2.5;

const ahead = (at: XZ, yaw: number, d: number, side = 0): XZ => { const [fx, fz] = yawForward(yaw); return [at[0] + fx * d - fz * side, at[1] + fz * d + fx * side]; };
const turn = (a: number, b: number) => Math.abs(wrapAngle(a - b));

function side(at: XZ, y: number, yaw: number, width: unknown, p: Obj, id?: unknown): DoorSide {
  const o = Array.isArray(p.offsets) ? p.offsets.filter((n): n is number => fin(n) && Math.abs(n) < 20) : [];
  const w = fin(p.width) && p.width > 0 ? p.width : fin(width) && width > 0 ? width : undefined;
  return { at, y, yaw, ...(w && { width: w }), ...(o.length && { ways: o.map((n) => ahead(at, yaw, 0, -n)) }), ...((str(p.id) || str(id)) && { id: str(p.id) || str(id) }), ...(str(p.kind) && { kind: str(p.kind) }) };
}

function records(e: AssetEntry | undefined): Obj[] {
  const list = obj(e?.extra?.interior).exits, valid = (Array.isArray(list) ? list.map(obj) : []).filter((x) => Array.isArray(x.at) && (x.at.length === 2 || x.at.length === 3) && x.at.every(fin));
  return [...valid.filter((x) => x.main === true), ...valid.filter((x) => x.main !== true)];
}

export function insideOf(spec: HeroSpec, x: HeroExit, rec: Obj = {}, shift = shiftOn(spec, x.at?.level)): DoorSide {
  const p = obj(rec.portal);
  if (!is3(p.at) || gap([p.at[0], p.at[2]], x.at.at) > 3) return side(x.at.at, x.at.y, x.at.yaw, x.width, { ...p, offsets: undefined });
  const y = declaredY(p.at[1], x.at.y, spec.lift + levelOff(spec.origin, x.at.level), shift);
  return side([p.at[0], p.at[2]], y, fin(p.yaw) ? p.yaw : x.at.yaw, x.width, p);
}

interface Drawn extends DoorSide { rec: XZ; rough: boolean }

function modelDoors(ctx: Ctx, id: string, ground: (x: number, z: number) => number): Drawn[] {
  const H = ctx.services.heroes, out: Drawn[] = [];
  if (!H?.list) return out;
  const host = H.get(id);
  for (const h of H.list) {
    const s = h.spec, o = s.origin;
    if (!s.doors || !(h === host || s.inset?.building === id || s.buildings?.includes(id))) continue;
    for (const d of s.doors as (HeroDoor & { portal?: unknown; id?: unknown })[]) {
      if (d.building && d.building !== id && h !== host) continue;
      const p = obj(d.portal), rec: XZ = [o[0] + d.at[0], o[2] + d.at[d.at.length - 1]], at: XZ = is3(p.at) ? [p.at[0], p.at[2]] : rec;
      const y = is3(p.at) ? p.at[1] : d.at.length === 3 ? o[1] + d.at[1] : undefined;
      out.push({ ...side(at, y ?? ground(...at), fin(p.yaw) ? p.yaw : d.yaw ?? 0, d.width, p, d.id), rec, rough: !is3(p.at), ...(y === undefined && { guessed: true }) });
    }
  }
  return out;
}

const nearest = (s: Side, at: XZ) => (s.ways ? Math.min(gap(s.at, at), ...s.ways.map((w) => gap(w, at))) : gap(s.at, at));

interface Kept { cost: InteriorCost; recs: Obj[]; owners: string[]; doors: Map<HeroExit, { door: Entrance; s: Surveyed }>; shift: boolean; moved: number }
const kept = new WeakMap<HeroSpec, Kept>();

function keep(ctx: Ctx, spec: HeroSpec): Kept {
  let k = kept.get(spec);
  if (k) return k;
  const e = ctx.assets?.get?.(spec.id), F = fittingOf(spec), sh = obj(obj(e?.extra?.interior).portal).shift;
  k = {
    cost: e ? estimateCost(e, spec, (id) => ctx.assets.get(id)) : { downloadMB: 0, triangles: 0, textureMB: 0, area: 0 },
    recs: records(e), doors: new Map(), shift: is3(sh) && Math.hypot(...sh) > 0.5, moved: shiftOf(spec, e?.extra?.interior),
    owners: ownersOf(e, spec.b, siteName(spec), !!F?.only, ctx.data?.businesses ?? []),
  };
  kept.set(spec, k);
  return k;
}

export const costOf = (ctx: Ctx, spec: HeroSpec) => keep(ctx, spec).cost;

function outsideOf(ctx: Ctx, spec: HeroSpec, k: Kept, d: Entrance, x: HeroExit, inside: DoorSide, second: boolean): { s: DoorSide; source: Source; settled: boolean } {
  const S = ctx.services, id = ownerOf(spec, d) ?? spec.b.id, moved = doorstepFor(d), off = moved?.at ?? d.at, yaw = moved?.yaw ?? (fin(d.yaw) ? d.yaw : inside.yaw);
  const ground = (a: number, b: number) => { const g = S.world?.groundY(a, b); return fin(g) ? g : ctx.geo.height(a, b); };
  const floor = doorY(d) ?? ground(...off);
  const cost = (c: DoorSide & { rec?: XZ }) => second ? nearest(c, off)
    : Math.min(Math.min(nearest(c, off), c.rec ? gap(c.rec, off) : Infinity), nearest(c, inside.at) + 0.5) + (turn(c.yaw, yaw) > 1 && turn(c.yaw, inside.yaw) > 1 ? 6 : 0) + (Math.abs(c.y - floor) > 3 && Math.abs(c.y - inside.y) > 3 ? 6 : 0);
  const best = <T extends DoorSide>(list: T[], f: (c: T) => number = cost) => { let m: T | undefined, c = Infinity; for (const q of list) { const v = f(q); if (v < c) { c = v; m = q; } } return { m, c }; };

  const models = modelDoors(ctx, id, ground), spot = second ? undefined : spotFor(spec, x), lends = lendsTo(ctx, spec, x, d);
  if (spot) {
    const all: (DoorSide & { source: Source })[] = models.map((c) => ({ ...c, source: 'model' as const }));
    for (const f of S.signage?.forBuilding?.(id) ?? []) {
      if ((f.mode !== 'full' && f.mode !== 'office') || gap(f.door, spot.at) > f.width / 2 + 6) continue;
      const q = f.drawnDoor;
      if (q?.drawn) all.push({ at: q.at, y: f.y, yaw: q.yaw, width: q.width || undefined, source: 'storefront' });
    }
    const q = models.length ? null : S.buildings?.drawnLeaves?.(id, spot.at, spot.at);
    if (q) all.push({ at: q.at, y: q.y, yaw: q.yaw, width: q.width, source: 'shell' });
    const hit = drawnAt(all, spot.at, spot.y);
    if (hit) { const { source, ...c } = hit; return { s: c, source, settled: true }; }
    const y = spot.y ?? doorY(d);
    return { s: { at: spot.at, y: y ?? ground(...spot.at), yaw: inside.yaw, ...(inside.width && { width: inside.width }), ...(y === undefined && { guessed: true }) }, source: 'spot', settled: q !== undefined || !S.buildings?.drawnLeaves || isOwnDoor(d) };
  }
  if (models.length) {
    const named = inside.id ? models.find((c) => c.id === inside.id) : undefined;
    if (named && (second ? gap(named.at, off) <= 1.5 : Math.min(nearest(named, off), nearest(named, inside.at)) < 12)) return { s: named, source: 'model', settled: true };
    const { m, c } = best(lends ? models.filter((q) => lends(q.at)) : models);
    if (m && c < (second ? 2.5 : 6)) return { s: m, source: 'model', settled: true };
  }

  type Cand = DoorSide & { own: boolean; source: Source };
  const cands: Cand[] = [];
  for (const f of S.signage?.forBuilding?.(id) ?? []) {
    if ((f.mode !== 'full' && f.mode !== 'office') || !f.business) continue;
    const own = k.owners.includes(f.business.id) || [spec.layout.name, d.name].some((n) => nameMatch(n, f.business.name) >= 2 || nameMatch(n, f.business.brand) >= 2);
    if (!own && gap(f.door, off) > f.width / 2 + 6) continue;
    const q = f.drawnDoor;
    if (q?.drawn && (own || !lends || lends(q.at, f.business))) cands.push({ at: q.at, y: f.y, yaw: q.yaw, width: q.width || undefined, own, source: 'storefront' });
  }
  let settled = true;
  if (!isOwnDoor(d)) {
    const q = S.buildings?.doorSill?.(id, d);
    if (q) cands.push({ at: q.at, y: q.y, yaw: yawFromDir(q.face[0], q.face[1]), width: q.width, own: true, source: 'shell' });
    else if (q === undefined && S.buildings?.doorSill) settled = false;
  } else {
    const q = S.buildings?.drawnLeaves?.(id, inside.at, inside.at);
    if (q && !models.length && gap(q.at, inside.at) < 3 && (!lends || lends(q.at))) cands.push({ at: q.at, y: q.y, yaw: q.yaw, width: q.width, own: false, source: 'shell' });
  }
  const { m } = best(cands, (c) => cost(c) - (c.own ? 3 : 0));
  if (m && (cost(m) < 4 || (m.own && !second && Math.min(gap(m.at, off), gap(m.at, inside.at)) < 25 && (x === spec.exits[0] || m.source === 'shell')))) return { s: m, source: m.source, settled };
  const back = isOwnDoor(d) && gap(off, inside.at) < 3.5 ? inside.at : ahead(off, yaw, -BEFORE);
  return { s: { at: back, y: floor, yaw, ...(d.width && { width: d.width }), ...(doorY(d) === undefined && { guessed: true }) }, source: 'record', settled };
}

export interface Surveyed { outside: DoorSide; inside: DoorSide; source: Source; facts: DoorwayFacts;   settled: boolean }

export function surveyDoor(ctx: Ctx, spec: HeroSpec, x: HeroExit, d: Entrance): Surveyed {
  const k = keep(ctx, spec), had = k.doors.get(x);
  if (had?.door === d && !(staleAt(spec.id, x.id) && raw.get(had.s)?.outside !== had.s.outside)) return had.s;
  const i = spec.exits.indexOf(x), route = routeOf(spec, d), inside = insideOf(spec, x, i >= 0 ? k.recs[i] : undefined, k.moved + levelOff(spec.origin, x.at.level)), told = fixedId(spec, x);
  if (told !== undefined) { if (told) inside.id = told; else delete inside.id; }
  const second = !!route && SECOND.has(route.why), found = outsideOf(ctx, spec, k, d, x, inside, second), { source, settled } = found;
  let s = found.s;
  const baked = i >= 0 && !second && told === undefined && settled ? stoopOf(spec.id, x.id) : null, w = baked && witnessOf(baked);
  if (w && resurveyed(w, { source, settled, outside: s })) dropOutside(spec.id, x.id);
  const y = i >= 0 && !second && told === undefined && (source === 'storefront' || s.guessed) ? measuredY(spec.id, x.id, s.at, s.y, !!s.guessed) : undefined;
  if (y !== undefined) s = { ...s, y };
  const l = levelOf(spec, x.at.level);
  const m = measureDoor(s, inside);
  if (source === 'record' || source === 'spot') delete m.span;
  if ((s as Partial<Drawn>).rough && m.through > 0 && m.through <= 3) m.through = 0;
  if (s.guessed && m.rise > 0 && m.rise <= PORCH) m.rise = 0;
  const facts: DoorwayFacts = { ...m, kind: s.kind ?? inside.kind, authored: i >= 0, shifted: k.shift, cost: k.cost, sealed: !!l && sealedIn(l, roomIn(l, ...x.inside.at, x.inside.y)) };
  const out = { outside: s, inside, source, facts, settled };
  raw.set(out, { source, settled, outside: found.s });
  if (settled) k.doors.set(x, { door: d, s: out });
  return out;
}

const raw = new WeakMap<Surveyed, Pick<Surveyed, 'source' | 'settled' | 'outside'>>();
export function surveyedRaw(ctx: Ctx, spec: HeroSpec, x: HeroExit, d: Entrance) {
  const s = surveyDoor(ctx, spec, x, d);
  return raw.get(s) ?? s;
}
surveyWith(surveyedRaw);
