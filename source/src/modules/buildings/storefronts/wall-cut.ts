
import type { Bounds, Building } from '../../../core/data.ts';
import { areaOf, clipTriangles, InsetCut, Insets, readInset, type Clipped, type InsetVolume } from '../../../core/insets.ts';
import { doorsOnWall, placedDoors, said, settleWays, wayOf } from './wall-cut-walk.ts';

export const MOST_AREA = 60, MOST_HEIGHT = 12, MOST_VOLUMES = 8;
const NEAR = 30;

export class WallCut extends InsetCut {
  shop?: string;
  portals: [number, number][] = [];
  beside = false;
  offers = new Map<InsetVolume, boolean>();
}

interface Entry { id: string; extra?: Record<string, unknown> }
interface Source {
  assets?: { find?(category: string): readonly unknown[] } | null;
  config?: { params?: URLSearchParams };
  data?: { buildings?: readonly { id: string; entrances?: readonly { at: [number, number] }[] }[] };
  geo?: { height(x: number, z: number): number };
}
const known = new WeakMap<object, WallCut[]>();

export function wallCutsOf(ctx: Source | null | undefined): readonly WallCut[] {
  if (!ctx?.assets?.find) return [];
  const had = known.get(ctx.assets);
  if (had) return had;
  const list: WallCut[] = [];
  if (!ctx.config?.params?.get('skip')?.split(',').includes('signage')) {
    let ids: Set<string> | undefined;
    for (const e of ctx.assets.find('storefronts') as readonly Entry[]) {
      const x = e.extra?.storefront as { type?: string; wall_cut?: unknown } | undefined;
      if (!x?.wall_cut || x.type !== 'storefront') continue;
      const say = (s: string) => console.warn(`fixture ${e.id}: wall_cut: ${s}`);
      const s = readInset(x.wall_cut, say);
      if (!s) continue;
      ids ??= ctx.data?.buildings && new Set(ctx.data.buildings.map((b) => b.id));
      if (ids && !ids.has(s.building)) { say(`no building ${s.building}`); continue; }
      const volumes = s.volumes.filter((v) => Math.abs(areaOf(v.polygon)) <= MOST_AREA && v.top - v.bottom <= MOST_HEIGHT).slice(0, MOST_VOLUMES);
      if (volumes.length < s.volumes.length) say(`${s.volumes.length - volumes.length} volumes over the limits ignored`);
      if (!volumes.length) continue;
      const cut = new WallCut(e.id, { building: s.building, host: null, volumes }, [0, 0, 0], [], true), geo = ctx.geo;
      settleWays(cut, e.extra!, geo && ((px, pz) => geo.height(px, pz)), ctx.data?.buildings?.find((b) => b.id === s.building)?.entrances);
      const shop = (e.extra!.placements as { business_id?: unknown }[] | undefined)?.[0]?.business_id;
      if (typeof shop === 'string') cut.shop = shop;
      cut.portals = placedDoors(e.extra!);
      cut.beside = doorsOnWall(e.extra!);
      const walked = wayOf(cut)?.volumes ?? [];
      said(e.extra!, walked, 'door').forEach((on, i) => { if (on !== undefined) cut.offers.set(walked[i], on); });
      list.push(cut);
    }
  }
  known.set(ctx.assets, list);
  return list;
}

export function withWallCuts(ctx: Source, id: string, cuts: InsetCut[]): InsetCut[] {
  const own = wallCutsOf(ctx).filter((c) => c.building === id);
  return own.length ? [...cuts, ...own] : cuts;
}

class BuildingCuts extends Insets {
  private base: Insets;
  constructor(base: Insets, own: readonly WallCut[]) { super([...base.list, ...own]); this.base = base; }
  near(b: Bounds, pad = 0) { return [...this.base.near(b, pad), ...super.near(b, pad).filter((c) => c instanceof WallCut)]; }
  cuts(x: number, y: number, z: number, pad = 0) { return this.base.cuts(x, y, z, pad) || this.list.some((c) => c instanceof WallCut && c.has(x, y, z, pad)); }
}

export function buildingCuts(ctx: Source, base: Insets, guard?: { useGenerated(solid: (x: number, y: number, z: number) => Building | null): void }, solid?: (x: number, y: number, z: number) => Building | null): Insets {
  const own = wallCutsOf(ctx);
  if (!own.length) return base;
  if (guard && solid) guard.useGenerated((x, y, z) => (own.some((c) => wayOf(c)?.has(x, y + 1, z)) ? null : solid(x, y, z)));
  return new BuildingCuts(base, own);
}

export const cutsFor = (cuts: InsetCut[], id: string) => (cuts.some((c) => c instanceof WallCut && c.building !== id) ? cuts.filter((c) => !(c instanceof WallCut) || c.building === id) : cuts);

export function clipSpans(cuts: readonly InsetCut[], pos: ArrayLike<number>, stride: number, idx: ArrayLike<number>, spans: readonly (readonly [string, number, number])[]): Clipped | null {
  if (!cuts.some((c) => c instanceof WallCut) || spans.every(([id]) => cuts.every((c) => !(c instanceof WallCut) || c.building === id))) return clipTriangles(cuts, pos, stride, idx, spans.map(([, a, b]) => [a, b] as const));
  const base = Math.floor(pos.length / stride), out: Clipped = { idx: [], base, adds: [], runs: [], ranges: [] };
  let hit = false;
  for (const [id, a, b] of spans) {
    const mine = cutsFor(cuts as InsetCut[], id), start = out.idx.length;
    const c = mine.length ? clipTriangles(mine, pos, stride, idx, [[a, b]], undefined, base + out.adds.length / 5) : null;
    if (c) {
      hit = true;
      for (const v of c.idx) out.idx.push(v);
      for (const v of c.adds) out.adds.push(v);
      for (const r of c.runs) out.runs.push({ cut: r.cut, start: start + r.start, end: start + r.end });
    } else for (let i = a; i + 2 < b; i += 3) out.idx.push(idx[i], idx[i + 1], idx[i + 2]);
    out.ranges.push([start, out.idx.length]);
  }
  return hit ? out : null;
}

interface Drawn { fx: { id: string }; list: readonly { x: number; z: number }[] }

export function followFronts(assets: object, drawn: readonly Drawn[]) {
  const own = known.get(assets);
  if (own) for (const c of own) {
    const b = c.bounds;
    c.set(drawn.some((m) => m.fx.id === c.id && m.list.some((s) => Math.hypot(Math.max(b.minX - s.x, 0, s.x - b.maxX), Math.max(b.minZ - s.z, 0, s.z - b.maxZ)) <= NEAR)));
  }
}

interface Ground extends Source { geo: { buildingAt(x: number, z: number): { id: string } | null | undefined; height(x: number, z: number): number } }
export function inWallCut(ctx: Ground, [x, z]: readonly [number, number]) {
  const cuts = wallCutsOf(ctx);
  if (!cuts.length) return false;
  const b = ctx.geo.buildingAt(x, z);
  return !!b && cuts.some((c) => c.building === b.id && wayOf(c)?.has(x, ctx.geo.height(x, z) + 1, z));
}
