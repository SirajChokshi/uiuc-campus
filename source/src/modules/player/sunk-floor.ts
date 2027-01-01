
export interface Sunk { x0: number; z0: number; x1: number; z1: number; lo: number; hi: number }

const floors = new WeakMap<object, Sunk[]>();

export function sink(physics: object, s: Sunk): () => void {
  const list = floors.get(physics) ?? [];
  list.push(s); floors.set(physics, list);
  return () => {
    const i = list.indexOf(s);
    if (i >= 0) list.splice(i, 1);
    if (!list.length && floors.get(physics) === list) floors.delete(physics);
  };
}

export function sunk(physics: object, x?: number, y = 0, z = 0): boolean {
  const list = floors.get(physics);
  return !!list && (x === undefined || list.some((s) => x > s.x0 && x < s.x1 && z > s.z0 && z < s.z1 && y > s.lo && y < s.hi));
}
