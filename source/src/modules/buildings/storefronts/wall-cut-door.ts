
import type { Building, Business, Entrance, XZ } from '../../../core/data.ts';
import { inPolygon, yawForward } from '../../../core/geo.ts';
import { areaOf, convexPieces, type InsetVolume } from '../../../core/insets.ts';
import type { Interactions } from '../../../core/interactions.ts';
import type { V3 } from '../../../core/physics.ts';
import { wallCutsOf, type WallCut } from './wall-cut.ts';
import { touch, wayOf } from './wall-cut-walk.ts';

const IN = 0.5;
const NAMED = 6, ANY = 4;
const ACROSS = 4;
const DEPTH = 0.6, ENTRY = 0.3;

type Source = NonNullable<Parameters<typeof wallCutsOf>[0]> & { data?: { businesses?: readonly Business[] } };
export interface RecessSpot { at: XZ; radius: number; also: XZ[] }

const key = (s: unknown) => (typeof s === 'string' ? s.toLowerCase().replace(/[^a-z0-9]/g, '') : '');
const same = (a: Entrance, b: Entrance) => a === b || Math.hypot(a.at[0] - b.at[0], a.at[1] - b.at[1]) < 0.3;

function gap(r: readonly XZ[], [x, z]: XZ) {
  if (inPolygon([r as XZ[]], x, z)) return 0;
  let best = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const [ax, az] = r[j], dx = r[i][0] - ax, dz = r[i][1] - az, l = dx * dx + dz * dz;
    const k = l ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / l)) : 0;
    best = Math.min(best, Math.hypot(x - ax - k * dx, z - az - k * dz));
  }
  return best;
}
const middle = (v: InsetVolume): XZ => {
  const r = convexPieces(v.polygon).sort((a, b) => Math.abs(areaOf(b)) - Math.abs(areaOf(a)))[0] ?? v.polygon;
  return [r.reduce((s, p) => s + p[0], 0) / r.length, r.reduce((s, p) => s + p[1], 0) / r.length];
};

function owner(v: InsetVolume, c: XZ, y: number, doors: readonly Entrance[], shop: string, others: ReadonlySet<string>, rest: readonly InsetVolume[], deep: (o: InsetVolume, d: Entrance) => boolean) {
  const near = doors.flatMap((d) => {
    if (!d?.at || !Number.isFinite(d.yaw) || d.kind === 'garage') return [];
    const dy = (d as { doorY?: number }).doorY;
    if (typeof dy === 'number' && Math.abs(dy - y) > 2.5) return [];
    const [fx, fz] = yawForward(d.yaw);
    return Math.abs((c[0] - d.at[0]) * fx + (c[1] - d.at[1]) * fz) > ACROSS ? [] : [{ d, g: gap(v.polygon, d.at), n: key(d.name) }];
  }).sort((a, b) => a.g - b.g);
  if (near[0]?.g <= IN) return near[0].d;
  const free = near.filter((q) => !rest.some((o) => o !== v && gap(o.polygon, q.d.at) <= IN && deep(o, q.d)));
  return (free.find((q) => shop && q.n === shop && q.g <= NAMED) ?? free.find((q) => q.g <= ANY && !others.has(q.n)))?.d;
}

function spot(b: Building, v: InsetVolume, c: XZ, d: Entrance, least = DEPTH): RecessSpot | undefined {
  const [fx, fz] = yawForward(d.yaw), out = v.polygon.map(([x, z]) => (x - c[0]) * fx + (z - c[1]) * fz);
  const lo = Math.min(...out), hi = Math.max(...out), at = (o: number): XZ => [c[0] + fx * o, c[1] + fz * o];
  let mouth = hi;
  if (b.polygon?.[0]?.length && !inPolygon(b.polygon, ...at(hi))) while (mouth > lo && !inPolygon(b.polygon, ...at(mouth))) mouth -= 0.05;
  if (mouth - lo < least) return undefined;
  const front = at(mouth - Math.min(0.5, (mouth - lo) / 2)), side = v.polygon.map(([x, z]) => (x - c[0]) * fz - (z - c[1]) * fx);
  const half = (Math.max(...side) - Math.min(...side)) / 2;
  return { at: inPolygon([v.polygon], ...front) ? front : c, radius: Math.min(3, Math.max(1.5, mouth - lo + 0.5, half)), also: [c] };
}

function entries(vols: readonly InsetVolume[], portals: readonly XZ[]): InsetVolume[] | null {
  const way = vols.filter((v) => portals.some((q) => gap(v.polygon, q) <= IN));
  if (!way.length) return null;
  for (let i = 0; i < way.length; i++) for (const v of vols) if (!way.includes(v) && touch(way[i], v)) way.push(v);
  return way;
}

export function recessSpots(ctx: Source, b: Building, e: Entrance, y: number, doors: () => readonly Entrance[]): RecessSpot[] {
  const cuts = wallCutsOf(ctx).filter((c: WallCut) => c.building === b.id && wayOf(c));
  if (!cuts.length) return [];
  const all = doors(), list = all.some((d) => d?.at && same(d, e)) ? all : [...all, e];
  const here = (ctx.data?.businesses ?? []).filter((q) => q?.buildingId === b.id), out: RecessSpot[] = [];
  for (const c of cuts) {
    const shop = key(here.find((q) => q.id === c.shop)?.name), others = new Set(here.map((q) => key(q.name)).filter((n) => n && n !== shop));
    const vols = wayOf(c)!.volumes;
    const near = vols.filter((v) => v.bottom <= y + 1.5 && v.top >= y + 1.5), way = entries(near, c.portals);
    const found = way ?? (c.beside ? [] : near), least = way ? ENTRY : DEPTH;
    const level = near.filter((v) => c.offers.get(v) ?? found.includes(v)), mids = new Map(level.map((v) => [v, middle(v)]));
    const deep = (v: InsetVolume, d: Entrance) => !!spot(b, v, mids.get(v)!, d, least);
    for (const v of level) {
      const m = mids.get(v)!, d = owner(v, m, y, list, shop, others, level, deep);
      const s = d && same(d, e) ? spot(b, v, m, e, least) : undefined;
      if (s) out.push(s);
    }
  }
  return out;
}

interface Threshold { b: Building; e: Entrance; at: V3 }
const offered = new WeakSet<() => void>();

export function offerInRecesses<T extends Threshold>(ctx: Source & { interactions: Interactions }, shown: Map<T, () => void>, doors: (b: Building) => readonly Entrance[]) {
  if (!wallCutsOf(ctx).length) return;
  for (const [t, off] of shown) {
    if (offered.has(off)) continue;
    offered.add(off);
    const spots = recessSpots(ctx, t.b, t.e, t.at.y, () => doors(t.b)), item = spots.length ? ctx.interactions.at(t.at) : undefined;
    if (!item) continue;
    const more = spots.map(({ at: [x, z], radius, also }) => {
      const at: V3 = { x, y: t.at.y, z };
      return ctx.interactions.add({ ...item, at: () => at, radius, priority: (item.priority ?? 0) - 0.05, reach: item.reach ? { also: also.map(([ax, az]) => ({ x: ax, y: at.y, z: az })) } : item.reach });
    });
    const all = () => { off(); for (const f of more) f(); };
    offered.add(all);
    shown.set(t, all);
  }
}
