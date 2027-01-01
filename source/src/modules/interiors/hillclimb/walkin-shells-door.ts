import type { AssetEntry } from '../../../core/assets.ts';
import type { Building, Entrance, XZ } from '../../../core/data.ts';
import { yawForward } from '../../../core/geo.ts';
import { exteriorOf } from '../../../core/portal-doors.ts';
import { surveyed } from '../../../core/portal-survey.ts';
import type { Ctx } from '../../../core/types.ts';
import type { HeroDoor, HeroInfo, HeroSpec } from '../../heroes/api.ts';
import type { LandmarkInfo } from '../../landmarks/api.ts';
import type {} from '../../buildings/api.ts';
import type {} from '../../signage/api.ts';
import { nearestEdge } from '../geom.ts';
import { doorY } from '../threshold.ts';

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const fin = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const is3 = (v: unknown): v is [number, number, number] => Array.isArray(v) && v.length === 3 && v.every(fin);
const gap = (a: readonly number[], b: readonly number[]) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export interface Exterior {
  id: string;
  hero?: HeroInfo;
  mark?: LandmarkInfo;
  ids: string[];
  tags: Set<string>;
}

export function exteriorFor(ctx: Pick<Ctx, 'services'>, b: Building): Exterior | null {
  const S = ctx.services, hero = S.heroes?.get?.(b.id), mark = S.landmarks?.get?.(b.id);
  if (!hero && !mark && !b.landmark) return null;
  const ids = new Set([b.id]), tags = new Set([b.id]);
  for (const id of hero?.spec?.buildings ?? []) ids.add(id);
  let more: readonly string[] = [];
  try { more = (mark && S.landmarks?.buildings?.(b.id)) || []; } catch {   }
  for (const id of more) ids.add(id);
  if (mark?.buildingId) ids.add(mark.buildingId);
  for (const id of ids) tags.add(id);
  for (const k of [hero?.id, hero?.landmark, mark?.key, b.landmark]) if (typeof k === 'string' && k) tags.add(k);
  return { id: b.id, hero, mark, ids: [...ids], tags };
}

export type Source = 'measured' | 'model' | 'shop' | 'seen' | 'record';

export interface Drawn {
  x: number; z: number; nx: number; nz: number; width: number;
  y?: number;
  source: Source;
  kind?: string;
}

const BEFORE = 0.5;
const LISTED = 2.5;

function modelOf(ctx: Pick<Ctx, 'services' | 'assets'>, b: Building, X: Exterior): { id?: string; spec?: HeroSpec } {
  if (X.hero?.spec) return { id: X.hero.id, spec: X.hero.spec };
  let e: AssetEntry | undefined;
  try { e = exteriorOf(ctx.assets?.entries, b); } catch { e = undefined; }
  return e ? { id: e.id, spec: e.extra?.hero as HeroSpec } : {};
}

function listed(spec: HeroSpec | undefined, asset: string | undefined, b: Building, e: Entrance): Drawn | null {
  const o = spec?.origin;
  if (!spec || !Array.isArray(spec.doors) || !is3(o)) return null;
  const [nx, nz] = yawForward(e.yaw), given = doorY(e);
  let best: HeroDoor | null = null, low = LISTED;
  for (const d of spec.doors) {
    if (!Array.isArray(d?.at) || (d.building && d.building !== b.id)) continue;
    const three = d.at.length >= 3, at: XZ = [o[0] + d.at[0], o[2] + (d.at as number[])[three ? 2 : 1]];
    let c = gap(at, e.at);
    if (c > 0.05) {
      if (fin(d.yaw)) { const [fx, fz] = yawForward(d.yaw); if (fx * nx + fz * nz < 0.7) continue; }
      if (three && given !== undefined && Math.abs(o[1] + d.at[1] - given) > 1.2) continue;
      c += 0.5;
    }
    if (c < low) { low = c; best = d; }
  }
  if (!best) return null;
  const d = best, three = d.at.length >= 3, rec: XZ = [o[0] + d.at[0], o[2] + (d.at as number[])[three ? 2 : 1]];
  const p: Obj = { ...surveyed(asset, rec), ...obj((d as { portal?: unknown }).portal) };
  const yaw = fin(p.yaw) ? p.yaw : fin(d.yaw) ? d.yaw : e.yaw, [fx, fz] = yawForward(yaw);
  let [x, z] = rec, y = three ? o[1] + d.at[1] : given;
  const placed = is3(p.at) && gap([p.at[0], p.at[2]], rec) < 3;
  if (placed) { const q = p.at as number[]; x = q[0]; z = q[2]; y = q[1]; }
  else if (fin(p.inset) && Math.abs(p.inset) < 4) { x -= fx * p.inset; z -= fz * p.inset; }
  const offs = Array.isArray(p.offsets) ? p.offsets.filter((n): n is number => fin(n) && Math.abs(n) < 20) : [];
  if (offs.length) { const s = offs.reduce((m, n) => (Math.abs(n) < Math.abs(m) ? n : m)); x += fz * s; z -= fx * s; }
  const width = fin(p.width) && p.width > 0 ? p.width : fin(d.width) && d.width > 0 ? d.width : e.width ?? 1.6;
  return { x, z, nx: fx, nz: fz, width, ...(y !== undefined && { y }), source: placed || fin(p.width) ? 'measured' : 'model', ...(typeof p.kind === 'string' && { kind: p.kind }) };
}

function shop(ctx: Pick<Ctx, 'services'>, b: Building, e: Entrance, at: XZ): Drawn | null {
  const [nx, nz] = yawForward(e.yaw);
  let best: Drawn | null = null, low = 2.5;
  try {
    for (const f of ctx.services.signage?.forBuilding?.(b.id) ?? []) {
      if (f.mode !== 'full' && f.mode !== 'office') continue;
      const d = f.drawnDoor;
      if (!d?.drawn || !d.at || !fin(d.yaw)) continue;
      const [fx, fz] = yawForward(d.yaw), g = gap(d.at, at);
      if (g < low && fx * nx + fz * nz > 0.8) { low = g; best = { x: d.at[0], z: d.at[1], nx: fx, nz: fz, width: d.width || e.width || 1.6, source: 'shop' }; }
    }
  } catch {   }
  return best;
}

export function drawnFor(ctx: Pick<Ctx, 'services' | 'assets'>, b: Building, X: Exterior, e: Entrance, at: XZ = e.at): Drawn {
  const M = modelOf(ctx, b, X), own = listed(M.spec, M.id, b, e);
  if (own) return own;
  const y = doorY(e), front = shop(ctx, b, e, at);
  if (front) return y === undefined ? front : { ...front, y };
  const [nx, nz] = yawForward(e.yaw);
  let back = BEFORE;
  if (X.mark && !X.hero && b.polygon?.[0]?.length) {
    const q = nearestEdge(b.polygon, at[0], at[1]), t = (at[0] - q.x) * nx + (at[1] - q.z) * nz;
    if (-(q.nx * nx + q.nz * nz) > 0.9 && q.d < 1.6 && t > -0.2 && t < 1.5) back = Math.max(0, t);
  }
  return { x: at[0] - nx * back, z: at[1] - nz * back, nx, nz, width: Math.min(e.width ?? (e.main ? 1.8 : 1.4), 3), ...(y !== undefined && { y }), source: 'record' };
}
