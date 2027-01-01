

type Has = (x: number, y: number, z: number) => boolean;
let held: { world: object; has: Has }[] = [];

export function goBelow(world: object, has: Has): () => void {
  const e = { world, has };
  held.push(e);
  return () => { held = held.filter((q) => q !== e); };
}

export function below(world: object, x?: number, y = 0, z = 0): boolean {
  for (let i = held.length - 1; i >= 0; i--) if (held[i].world === world && (x === undefined || held[i].has(x, y, z))) return true;
  return false;
}

interface Feet { feet: { x: number; y: number; z: number }; underground: boolean; floorAt(x: number, top: number, z: number, depth: number, mask?: number): { collider: unknown } | null }
interface World { tagOf(c: never): { kind: string } | undefined }
const STATIC = 2;

export function standsBelow(world: World, b: Feet, x = b.feet.x, y = b.feet.y, z = b.feet.z): boolean {
  if (!held.length || !below(world, x, y, z)) return false;
  const f = b.floorAt(x, y + 0.4, z, 2.4, STATIC);
  return !!f && !!world.tagOf(f.collider as never)?.kind.startsWith('interior');
}
