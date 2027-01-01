
export interface FurnKeep {
  holds(x: number, y: number, z: number): boolean;
  off(x: number, y: number, z: number): { x: number; z: number } | null;
}

export const furnKeep = new WeakMap<object, FurnKeep>();
const all = new WeakMap<object, Set<FurnKeep>>();

class Joined implements FurnKeep {
  readonly set = new Set<FurnKeep>();
  holds(x: number, y: number, z: number) { for (const q of this.set) if (q.holds(x, y, z)) return true; return false; }
  off(x: number, y: number, z: number) { for (const q of this.set) if (q.holds(x, y, z)) return q.off(x, y, z); return null; }
}

export function addFurnKeep(world: object, k: FurnKeep) {
  let l = all.get(world);
  if (!l) {
    const j = new Joined();
    all.set(world, (l = j.set));
    furnKeep.set(world, j);
  }
  l.add(k);
  let mine: FurnKeep | null = k;
  return () => { if (mine) l.delete(mine); mine = null; };
}

export function furnAhead(world: object, f: { x: number; y: number; z: number }, dx: number, dz: number, at: number, over: number) {
  const k = furnKeep.get(world);
  if (!k) return false;
  for (const d of [at, at + 0.1, at + 0.25]) if (k.holds(f.x + dx * d, f.y + over, f.z + dz * d)) return true;
  return false;
}
