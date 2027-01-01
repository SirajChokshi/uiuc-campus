import type { DrawnDoor, Storefront } from '../api.ts';
import { ChunkBuild } from '../build.ts';
import type { Fixture, Fixtures } from '../fixtures.ts';
import { paneAt, type Placed } from '../kit/place.ts';
import { num, shift, sliceX, vec } from '../kit/spec.ts';
import { frontPoint, type Frontage } from '../layout.ts';
import { clamp } from '../util.ts';

interface Span { u: number; w: number }
type Pane = Placed['glass'][number];

const isShop = (f: Frontage) => (f.mode === 'full' || f.mode === 'office') && f.index >= 0;
const mid = (g: Pane) => (g.u0 + g.u1) / 2;

function modelDoor(p: Placed, laid: Span | undefined): Span | undefined {
  const k = p.fx.kit!, x = (p.fx.entry.extra?.storefront ?? {}) as Record<string, unknown>;
  const along = (gx: number) => p.u0 + p.fit.at[0] - sliceX(k, gx, p.fit.sx);
  const said = k.doorX === undefined ? undefined : along(k.doorX), aim = said ?? laid?.u ?? (p.u0 + p.u1) / 2, usual = laid?.w ?? 1.12;

  let portal: Span | undefined;
  for (const q of (Array.isArray(x.portals) ? x.portals : []) as ({ at?: unknown; width?: unknown } | null)[]) {
    if (!q || !vec(q.at, 3)) continue;
    const [gx, gy] = shift(q.at, p.fx.pivot), u = along(gx), w = num(q.width);
    if (gy > 1 || u < p.u0 || u > p.u1 || (portal && Math.abs(portal.u - aim) <= Math.abs(u - aim))) continue;
    portal = { u, w: w !== undefined && w >= 0.5 ? clamp(w * p.fit.sx, 0.7, 3) : usual };
  }
  if (portal) return portal;
  if (said === undefined && !laid) return undefined;

  const leaves = p.glass.filter((g) => { const s = g.u1 - g.u0; return !g.yaw && s >= 0.5 && s <= 2.4 && g.v0 - p.v0 < 0.7 && g.v1 - g.v0 >= 1.45 && g.v1 - p.v0 > 1.8; }).sort((a, b) => a.u0 - b.u0);
  const doors: Pane[] = [];
  for (const g of leaves) {
    const o = doors[doors.length - 1];
    if (o && g.u0 - o.u1 < 0.35 && Math.abs(g.v0 - o.v0) < 0.05 && Math.abs(g.d - o.d) < 0.05 && g.u1 - o.u0 <= 2.4) doors[doors.length - 1] = { ...o, u1: g.u1 };
    else doors.push(g);
  }
  const best = doors.sort((a, b) => Math.abs(mid(a) - aim) - Math.abs(mid(b) - aim))[0];
  const own = best && Math.abs(mid(best) - aim) < (said === undefined ? 1.2 : 0.5) ? best : undefined;
  const here = own ?? (said !== undefined ? p.glass.find((g) => !g.yaw && g.u0 < said && g.u1 > said && g.v0 - p.v0 < 0.7 && g.u1 - g.u0 <= 3.2) : undefined) ?? paneAt(p, aim);
  const fits = here && here.v0 - p.v0 < 0.7 && here.u1 - here.u0 <= 3.2;
  return { u: said ?? (own ? mid(own) : aim), w: fits ? Math.max(0.9, here.u1 - here.u0) : usual };
}

const sharesFronts = (list?: Fixtures) => !!list?.all.some((fx) => !fx.oneOff && fx.kit?.type === 'storefront');

export function drawnDoorOf(main: Frontage, sides: Frontage[], ground: (x: number, z: number) => number, list?: Fixtures, shared = sharesFronts(list)): DrawnDoor {
  const modelled = (f: Frontage) => !!list && ((shared && list.kitted(f)) || !!list.pins.get(f)?.some((p) => p.fx.kit?.type === 'storefront'));
  const fixtures = list && { list, cost: (fx: Fixture) => (fx.kit?.type === 'storefront' ? 1 : 0) };
  const find = (f: Frontage): Span | undefined => {
    let out: Span | undefined;
    new ChunkBuild({ lod: 1, density: 20, ground, detail: 0, obstacles: () => [], fixtures: modelled(f) ? fixtures : undefined,
      doorway: (dL, dR, whole) => { const laid = dR > dL ? { u: (dL + dR) / 2, w: dR - dL } : undefined; out = whole ? modelDoor(whole, laid) : laid; } }).add(f, 0);
    return out;
  };
  const fronts = [main, ...sides].filter(isShop);
  let f = main, d: Span | undefined;
  for (const q of [...fronts.filter((q) => q.door >= 0), ...fronts.filter((q) => q.door < 0 && modelled(q))]) {
    d = find(q);
    if (d) { f = q; break; }
  }
  const handle = d && !f.side ? f.detail.exactBays?.handle : undefined;
  return { ...(handle ? { hinge: handle === 'left' ? 'right' as const : 'left' as const } : {}), drawn: !!d, at: frontPoint(f, d?.u ?? (f.door >= 0 ? f.door : f.width / 2), 0), yaw: f.yaw, width: d?.w ?? 0, front: { center: frontPoint(f, f.width / 2, 0), yaw: f.yaw, width: f.width } };
}

export function publishDoors(fronts: Frontage[], byId: Map<string, [Frontage, Storefront]>, ground: (x: number, z: number) => number, list?: Fixtures) {
  const sides = new Map<string, Frontage[]>();
  for (const f of fronts) {
    const main = byId.get(f.id)?.[0];
    if (!main || f === main || !isShop(f) || f.building?.id !== main.building?.id) continue;
    const l = sides.get(f.id);
    if (l) l.push(f); else sides.set(f.id, [f]);
  }
  const shared = sharesFronts(list);
  for (const [id, [main, s]] of byId) {
    let out: DrawnDoor | undefined, was = '';
    Object.defineProperty(s, 'drawnDoor', { configurable: true, get: () => {
      const rest = sides.get(id) ?? [], now = rest.reduce((k, f) => `${k},${f.door}`, `${main.door}`);
      if (!out || now !== was) { out = drawnDoorOf(main, rest, ground, list, shared); was = now; }
      return out;
    } });
  }
}
