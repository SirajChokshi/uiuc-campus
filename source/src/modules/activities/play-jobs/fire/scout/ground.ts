import type { Area, Prop, XZ } from '../../../../../core/data.ts';
import { boundsOf, inPolygon, SpatialHash } from '../../../../../core/geo.ts';
import type { Services } from '../../../../../core/types.ts';
import { dist } from '../../../graph.ts';
import type { Sites } from '../../../sites.ts';
import { FLAT, gridOf, stands } from '../perf-play-jobs/grid.ts';

const bound = new WeakMap<Sites, Partial<Services>>();

export function bindLive(sites: Sites, services: Partial<Services> | undefined) { if (services) bound.set(sites, services); else bound.delete(sites); }

export function liveOf(sites: Sites): Partial<Services> | undefined {
  return bound.get(sites);
}

export function safely<T>(ask: () => T, or: T): T { try { return ask() ?? or; } catch { return or; } }

export interface Thing { x: number; z: number; r: number; kind: string; yaw?: number;   crown?: number }

const SIZE: [RegExp, number][] = [
  [/shelter|gazebo|kiosk|tower|pylon/, 2.5], [/fountain|statue|monument|sculpt|installation/, 1.5], [/dumpster|bike_share|motorcycle/, 1.5],
  [/rack|bench|picnic|planter|table|cabinet|gate|billboard/, 1.1], [/bin|trash|recycl|mailbox|grill|charg|phone|board|book/, 0.5],
];
const sizes = new Map<string, number>();
function sizeOf(kind: string) {
  let r = sizes.get(kind);
  if (r === undefined) sizes.set(kind, (r = SIZE.find(([re]) => re.test(kind))?.[1] ?? 0.3));
  return r;
}
export const pointBox = (x: number, z: number) => ({ minX: x, minZ: z, maxX: x, maxZ: z });

const thingOf = (p: Prop): Thing => {
  const [x, z] = p.at;
  if (p.kind === 'tree') return { x, z, r: Math.min(0.6, 0.25 + (p.height ?? 10) * 0.015), kind: 'tree', crown: Math.min(p.radius ?? 4, 9) };
  return { x, z, r: Math.min(p.radius ?? sizeOf(p.kind), 6), kind: p.kind, yaw: p.yaw };
};

export interface Ground {
  readonly things: SpatialHash<Thing>;
  hydrants: Thing[];
  stops: XZ[];
  crossings: SpatialHash<XZ>;
  soft: SpatialHash<Area>;
}

const grounds = new WeakMap<Sites, Ground>();

export function groundOf(sites: Sites): Ground {
  let g = grounds.get(sites);
  if (g) return g;
  let things: SpatialHash<Thing> | undefined;
  g = {
    get things() {
      if (!things) { things = new SpatialHash(24); for (const p of sites.data.props ?? []) if (stands(p)) things.insert(thingOf(p), pointBox(p.at[0], p.at[1])); }
      return things;
    },
    hydrants: [], stops: [], crossings: new SpatialHash(32), soft: new SpatialHash(64),
  };
  for (const p of sites.data.props ?? []) {
    if (!p?.at || p.kind === 'tree') continue;
    const [x, z] = p.at;
    if (/crossing/.test(p.kind)) { g.crossings.insert(p.at, pointBox(x, z)); continue; }
    if (!stands(p)) continue;
    if (/hydrant/.test(p.kind)) g.hydrants.push(thingOf(p));
    if (/shelter|bus_stop/.test(p.kind)) g.stops.push(p.at);
  }
  for (const s of sites.data.transit?.stops ?? []) if (s?.at) g.stops.push(s.at);
  for (const a of sites.data.areas ?? []) {
    if (!a.polygon?.[0] || a.polygon[0].length < 3) continue;
    if (/^(garden|pitch|track|water|construction|sand)$/.test(a.kind) || a.tags?.leisure === 'playground') g.soft.insert(a, boundsOf(a.polygon[0]));
  }
  grounds.set(sites, g);
  return g;
}

export function thingsNear(sites: Sites, [x, z]: XZ, r: number): Thing[] {
  const live = liveOf(sites), out: Thing[] = [];
  const trees = live?.nature?.treesNear ? safely(() => live.nature!.treesNear(x, z, r), null) : null;
  const props = live?.world?.propsNear ? safely(() => live.world!.propsNear!(x, z, r), null) : null;
  if (!trees || !props) gridOf(sites).each(x, z, r, (p) => {
    if ((p.kind === 'tree' ? trees : props) || Math.hypot(p.at[0] - x, p.at[1] - z) > r) return;
    out.push(thingOf(p));
  });
  for (const t of trees ?? []) out.push({ x: t.x, z: t.z, r: Math.max(0.3, t.trunk || 0.3), kind: 'tree', crown: t.radius });
  for (const p of props ?? []) if (!FLAT.test(p.kind)) out.push({ x: p.x, z: p.z, r: Math.min(p.radius ?? sizeOf(p.kind), 6), kind: p.kind, yaw: p.yaw });
  return out;
}

export const touches = (things: readonly Thing[], [x, z]: XZ, r: number) => things.some((t) => Math.abs(t.x - x) < r + t.r && Math.hypot(t.x - x, t.z - z) < r + t.r);

export const onSoft = (sites: Sites, [x, z]: XZ) => !!groundOf(sites).soft.at(x, z)?.some((a) => inPolygon(a.polygon, x, z));

export const nearStop = (sites: Sites, p: XZ, r: number) => groundOf(sites).stops.some((s) => Math.abs(s[0] - p[0]) < r && Math.abs(s[1] - p[1]) < r && dist(s, p) < r);

export function clearGround(sites: Sites, p: XZ, r: number): XZ | null {
  const things = thingsNear(sites, p, 12 + r);
  let spare: XZ | null = null;
  for (let k = 0; k < 28; k++) {
    const a = k * 2.4, d = k ? 0.8 + k * 0.32 : 0, q: XZ = k ? [p[0] + Math.cos(a) * d, p[1] + Math.sin(a) * d] : [p[0], p[1]];
    if (touches(things, q, r) || sites.blocked(q, r) || sites.onRoadway(q)) continue;
    if (k && sites.fenced(p, q)) continue;
    if (onSoft(sites, q) || nearStop(sites, q, 4)) { spare ??= q; continue; }
    return q;
  }
  return spare;
}
