
import type { Business, Entrance, Polygon, XZ } from '../../../core/data.ts';
import type { InteriorFloor } from '../api.ts';
import { edgeDist, inPoly, inRect, rectOf, type Rect } from '../geom.ts';

const held = new Map<string, { ids: Set<string>; of?: object; list?: object }>();

const NOBODY = { id: '', name: '', category: 'apartments', storefront: 'mobile', at: [0, 0] } as unknown as Business;

export function holdOut(building: string, ids: Iterable<string>) {
  const s = new Set(ids);
  if (s.size) held.set(building, { ids: s }); else held.delete(building);
}

export const keptOut = (building: string | undefined, id: string | undefined) => !!building && !!id && !!held.get(building)?.ids.has(id);

export function tenantsBeside<T extends { id: string }>(building: string | undefined, here: T[]): T[] {
  const h = held.size && building ? held.get(building) : undefined;
  if (!h) return here;
  if (h.of !== here) { h.of = here; h.list = here.map((t) => (h.ids.has(t.id) ? (NOBODY as unknown as T) : t)); }
  return h.list as T[];
}

export interface GivenUp { building: string; floor: Polygon[]; doors: XZ[];   shops?: string[] }
type Marked = InteriorFloor & { givenUp?: GivenUp };

export const givenUp = (f: InteriorFloor | undefined): GivenUp | undefined => (f as Marked | undefined)?.givenUp;
export const markGivenUp = (f: InteriorFloor, g: GivenUp) => { (f as Marked).givenUp = g; };

export const counterKeptOut = (L: { floors?: InteriorFloor[] }, a: { type: string; id: string }) => a.type === 'shop' && Array.isArray(L?.floors) && !!givenUp(L.floors[0])?.shops?.includes(a.id);

export const partedFloor = (L: { floors?: InteriorFloor[] }, level: number) => Array.isArray(L?.floors) && !!givenUp(L.floors.find((f) => f?.level === level))?.floor.length;

const boxes = new WeakMap<GivenUp, Rect[]>();
export function inGivenUp(g: GivenUp, x: number, z: number, pad = 0) {
  let B = boxes.get(g);
  if (!B) boxes.set(g, (B = g.floor.map((p) => rectOf(p[0]))));
  return g.floor.some((p, i) => inRect(B[i], x, z, pad) && (inPoly(p, x, z) || (pad > 0 && edgeDist(p, x, z) < pad)));
}

export function besideGivenUp(f: InteriorFloor | undefined, open: (x: number, z: number) => boolean, ents: Entrance[]): [(x: number, z: number) => boolean, Entrance[]] {
  const g = givenUp(f);
  if (!g) return [open, ents];
  const rest = ents.filter((e) => !g.doors.some((d) => Math.hypot(d[0] - e.at[0], d[1] - e.at[1]) < 0.5));
  return [(x, z) => !inGivenUp(g, x, z, 0.3) && open(x, z), rest.length ? rest : ents];
}

interface Side { a: XZ; dx: number; dz: number; len: number; left: number; right: number }
export function streetWalls<W extends Side>(p: { floor: InteriorFloor; frame: { toWorld(x: number, z: number): XZ } }, walls: W[]): W[] {
  const g = givenUp(p.floor);
  if (!g?.floor.length) return walls;
  const out = walls.filter((w) => {
    const sg = w.left >= 0 ? 1 : -1;
    return [0.25, 0.5, 0.75].every((t) => !inGivenUp(g, ...p.frame.toWorld(w.a[0] + w.dx * w.len * t + w.dz * sg * 0.8, w.a[1] + w.dz * w.len * t - w.dx * sg * 0.8)));
  });
  return out.length ? out : walls;
}
