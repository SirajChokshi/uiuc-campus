import type { Any } from './api.ts';

export interface Garage { box: [number, number, number, number]; floors: Any[]; ways?: number[][] }
type V = { x: number; y: number; z: number };
const NONE: readonly Any[] = [];

export function floorsNear(list: readonly Garage[], gone: (g: Garage) => boolean) {
  return (x: number, z: number, r: number): readonly Any[] => {
    let out: Any[] | null = null;
    for (const g of list) {
      const b = g.box, dx = Math.max(b[0] - x, 0, x - b[2]), dz = Math.max(b[1] - z, 0, z - b[3]);
      if (dx * dx + dz * dz > r * r || gone(g)) continue;
      (out ??= []).push(...g.floors);
    }
    return out ?? NONE;
  };
}

export function shut(g: Garage, cast: (o: V, d: V, far: number) => boolean) {
  return g.floors.some((f, i) => f.bays.every((w: Any, k: number) => {
    const [x, z] = w.at, [dx, dz] = w.dir, y = (g.ways?.[i]?.[k] ?? f.floor) + 1.2;
    return cast({ x: x - dx * 1.5, y, z: z - dz * 1.5 }, { x: dx, y: 0, z: dz }, 1.5 + w.depth + 4);
  }));
}

export function serveGarages(B: Any, list: readonly Garage[], walled: (g: Garage) => boolean | undefined, closed: string[] = []) {
  if (!B || !list.length) return;
  const claimed = new Set<string>(), claim = B.claim, known = new Map<Garage, boolean>();
  B.claim = (id: string) => { claimed.add(id); return claim?.call(B, id); };
  B.garageFloors = floorsNear(list, (g) => {
    const id = g.floors[0].building;
    if (claimed.has(id)) return true;
    let s = known.get(g);
    if (s === undefined && (s = walled(g)) !== undefined) { known.set(g, s); if (s) closed.push(id); }
    return !!s;
  });
}
