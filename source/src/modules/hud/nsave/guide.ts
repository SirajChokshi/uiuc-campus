import type { Building, Entrance, XZ } from '../../../core/data.ts';
import type { Ctx } from '../../../core/types.ts';
import { cumulative, dist, isXZ } from '../util.ts';

interface Place { id: string; cat: string; name: string; at: XZ; building?: Building; indoor?: boolean; interior?: { doors: Entrance[]; tenant: boolean } }
interface Directory { spots: readonly Place[]; addInteriors?(): void; shopDoor?(s: Place): Entrance[] | undefined }
interface Ways { canEnter?(id: string): boolean; waysIn?(id: string, any?: boolean): Entrance[] | undefined }

const directories = new WeakMap<object, Directory>();
export function guideTo(route: object, places: { readonly spots: readonly Place[] }) { directories.set(route, places as Directory); }

const fold = (s = '') => s.toLowerCase().replace(/[^a-z0-9]/g, '');
const alike = (a: string | undefined, b: string) => { const x = fold(a), y = fold(b); return x.length > 3 && y.length > 3 && (x.startsWith(y) || y.startsWith(x)); };

function doorsOf(ctx: Ctx, D: Directory, s: Place): Entrance[] {
  if (s.interior?.doors?.length) return s.interior.tenant ? s.interior.doors : [];
  if (s.cat !== 'business' || s.indoor || !s.building) return [];
  if (D.shopDoor) return D.shopDoor(s) ?? [];
  const S = ctx.services, I = S.interiors as Ways | undefined, b = s.building;
  if (!I?.canEnter?.(b.id)) return [];
  const front = S.signage?.get?.(s.id.slice(2))?.door, from = isXZ(front) ? front : s.at;
  const ways = I.waysIn?.(b.id, true);
  const es = (ways?.length ? ways : S.buildings?.entrances(b) ?? b.entrances ?? []).filter((e) => isXZ(e?.at));
  const cost = (e: Entrance) => dist(e.at, from) - (alike(e.name, s.name) ? 15 : 0) - (e.main ? 2 : 0);
  return es.filter((e) => dist(e.at, from) < (alike(e.name, s.name) ? 30 : 18)).sort((p, q) => cost(p) - cost(q)).slice(0, 2);
}

export function ownDoor(ctx: Ctx, route: { name: string }, to: XZ): XZ | null {
  const D = directories.get(route);
  if (!D || !route.name) return null;
  try {
    D.addInteriors?.();
    const s = D.spots.find((q) => q.name === route.name && Math.abs(q.at[0] - to[0]) < 1 && Math.abs(q.at[1] - to[1]) < 1);
    const doors = s ? doorsOf(ctx, D, s).filter((e) => isXZ(e?.at)) : [];
    if (!doors.length) return null;
    if (!s!.interior || doors.length === 1) return doors[0].at;
    const p = ctx.services.player.position, me: XZ = [p.x, p.z];
    return doors.reduce((a, e) => (dist(e.at, me) + 20 < dist(a.at, me) ? e : a)).at;
  } catch { return null; }
}

const length = (from: XZ, r: XZ[], to: XZ) => { const c = cumulative([from, ...r, to]); return c[c.length - 1]; };

export function ridden(ctx: Ctx, from: XZ, to: XZ, road: XZ[]): XZ[] {
  const { player, world } = ctx.services, k = player?.vehicle?.kind;
  if ((k !== 'bike' && k !== 'scooter') || !world) return road;
  const path = (world.route(from, to, 'walk') ?? []).filter(isXZ);
  if (path.length < 2) return road;
  return road.length < 2 || length(from, path, to) < length(from, road, to) * 0.85 - 30 ? path : road;
}

export const astray = (mode: string) => (mode === 'drive' ? 16 : 15);
