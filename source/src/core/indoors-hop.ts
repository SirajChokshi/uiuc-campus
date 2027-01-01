

type Wait = (x: number, z: number) => Promise<void>;

export const HOP = 60;

const scenery = new WeakSet<Wait>();

export function outdoorScenery(f: Wait): Wait { scenery.add(f); return f; }
export const isOutdoorScenery = (f: Wait) => scenery.has(f);

let hopping = false;
export function asHop<T>(settle: () => T): T {
  hopping = true;
  try { return settle(); } finally { hopping = false; }
}
export const isHop = () => hopping;
