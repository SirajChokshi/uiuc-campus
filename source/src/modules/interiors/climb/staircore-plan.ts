import type { Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor, Spot } from '../api.ts';
import { around } from '../fix/cores-climb.ts';
import { area, inPoly, rectOf, type Rect } from '../geom.ts';
import type { HeroHop } from '../hero-spec.ts';
import { isCirculation } from '../kinds.ts';
import type { Plan } from '../plan.ts';
import { coreDoor } from './staircore-spec.ts';

export interface CoreLanding { id: string; hero: string; at: XZ; n: XZ; yaw: number; stand: XZ; width: number; walk?: boolean;   stair?: boolean }
export interface Cored {
  held: Polygon[];
  low: Polygon[]; high: Polygon[];
  ends?: CoreEnd[];
  doors: CoreLanding[];
  dropped: XZ[];
  rising: XZ[]; falling: XZ[];
  up: boolean; down: boolean;
}
export interface CoreEnd { outline: Polygon; ids: string[]; wells: Polygon[]; lands: Polygon[]; passes: boolean; was: { held: boolean; low: boolean; high: boolean } }
type Marked = InteriorFloor & { cored?: Cored };

export const coredOf = (f: InteriorFloor | undefined): Cored | undefined => (f as Marked | undefined)?.cored;
export const markCored = (f: InteriorFloor, c: Cored | undefined) => { if (c) (f as Marked).cored = c; else delete (f as Marked).cored; };
export const coresJoin = (f: InteriorFloor | undefined, dir: 'up' | 'down') => !!coredOf(f)?.[dir];
export const inCored = (f: InteriorFloor | undefined, [x, z]: XZ) => !!coredOf(f)?.held.some((p) => inPoly(p, x, z));
const near = (list: XZ[] | undefined, at: XZ) => !!list?.some((q) => Math.hypot(q[0] - at[0], q[1] - at[1]) < 2.5);
export const droppedAt = (f: InteriorFloor | undefined, at: XZ) => near(coredOf(f)?.dropped, at);
export const droppedUp = (f: InteriorFloor | undefined, at: XZ) => near(coredOf(f)?.rising, at);
export const droppedDown = (f: InteriorFloor | undefined, at: XZ) => near(coredOf(f)?.falling, at);

const same = (a: Polygon, b: Polygon) => a === b || JSON.stringify(a) === JSON.stringify(b);
const SLABS = ['held', 'low', 'high'] as const;

export function endCore(f: InteriorFloor, end: CoreEnd) {
  const c = coredOf(f);
  if (!c) return;
  const next = { ...c, ends: [...(c.ends ?? []), end] };
  for (const k of SLABS) next[k] = c[k].filter((p) => !same(p, end.outline));
  if (end.passes) for (const k of SLABS) next[k] = [...next[k], ...end.wells];
  markCored(f, next);
}

export function restoreEnds(f: InteriorFloor, left: readonly string[]) {
  const c = coredOf(f), gone = c?.ends?.filter((e) => !e.passes && !e.ids.some((id) => left.includes(id))) ?? [];
  if (!c || !gone.length) return;
  const next = { ...c, ends: c.ends!.filter((e) => !gone.includes(e)) };
  for (const k of SLABS) next[k] = [...c[k].filter((p) => !gone.some((e) => e.wells.some((w) => same(w, p)))), ...gone.filter((e) => e.was[k]).map((e) => e.outline)];
  markCored(f, next);
}

export const endsOn = (f: InteriorFloor | undefined): readonly CoreEnd[] => coredOf(f)?.ends ?? [];

function rects(p: Plan, poly: Polygon): Rect[] {
  const ring = p.frame.polyToLocal(poly)[0], box = rectOf(ring);
  if (Math.abs(area(ring)) > 0.97 * (box.x1 - box.x0) * (box.z1 - box.z0)) return [box];
  const n = Math.max(2, Math.ceil((box.x1 - box.x0) / 0.1)), d = (box.x1 - box.x0) / n, out: Rect[] = [];
  for (let i = 0; i < n; i++) {
    const x = box.x0 + (i + 0.5) * d, zs: number[] = [];
    ring.forEach((a, k) => {
      const b = ring[(k + 1) % ring.length];
      if ((a[0] > x) !== (b[0] > x)) zs.push(a[1] + ((b[1] - a[1]) / (b[0] - a[0])) * (x - a[0]));
    });
    zs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < zs.length; k += 2) if (zs[k + 1] > zs[k]) out.push({ x0: box.x0 + i * d, z0: zs[k], x1: box.x0 + (i + 1) * d, z1: zs[k + 1] });
  }
  return out;
}

export function keepEndLands(p: Plan, holes: Rect[]): Rect[] {
  const lands = endsOn(p.floor).flatMap((e) => e.lands.flatMap((l) => rects(p, l)));
  if (!lands.length) return holes;
  return holes.flatMap((h) => around(h, lands.filter((r) => r.x0 < h.x1 && r.x1 > h.x0 && r.z0 < h.z1 && r.z1 > h.z0)
    .map((r) => ({ x0: Math.max(h.x0, r.x0), z0: Math.max(h.z0, r.z0), x1: Math.min(h.x1, r.x1), z1: Math.min(h.z1, r.z1) }))));
}

export function coreHoles(p: Plan, roof: boolean): Rect[] {
  const c = coredOf(p.floor);
  return c ? keepEndLands(p, (roof ? c.high : c.low).flatMap((poly) => rects(p, poly))) : [];
}

export function coreStand(p: Plan, k: HeroHop | null | undefined): XZ | null {
  if (!coreDoor(k)) return null;
  const d = coredOf(p.floor)?.doors.find((q) => q.id === k!.id);
  if (!d) return null;
  const [x, z] = p.frame.toLocal(...d.stand), r = p.roomAt(x, z);
  const ok = (c: number) => p.free(c) && !!p.reach[c];
  let c = r >= 0 ? p.nearest(x, z, 1.2, (q) => ok(q) && p.cellRoom[q] === r) : -1;
  if (c < 0) c = p.nearest(x, z, 2, (q) => ok(q) && isCirculation(p.rooms[p.cellRoom[q]].kind));
  if (c < 0) return null;
  const own = p.grid.idx(x, z);
  return own === c ? [x, z] : p.pt(c);
}

export function coreArrival(l: { plan: Plan; y: number }, k: HeroHop | undefined): Spot | null {
  const s = coreStand(l.plan, k);
  return s && { at: l.plan.frame.toWorld(s[0], s[1]), y: l.y, yaw: coreDoor(k)!.yaw };
}

export function onCoreLanding(p: Plan, x: number, z: number, pad = 0) {
  const c = coredOf(p.floor);
  if (!c?.doors.length) return false;
  const [u, v] = p.frame.toWorld(x, z);
  return c.doors.some((d) => {
    const a = (u - d.at[0]) * d.n[0] + (v - d.at[1]) * d.n[1], s = Math.abs((v - d.at[1]) * d.n[0] - (u - d.at[0]) * d.n[1]);
    return a > -pad && a < 1.8 + pad && s < Math.max(0.8, d.width / 2 + 0.2) + pad;
  });
}
