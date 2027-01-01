
export interface TripOut { x: number; z: number; hour?: number }

let out: TripOut | null = null;
const leaving = new Set<(t: TripOut) => void>();
let solidX = Infinity, solidZ = Infinity;

export function setOutFor(x: number, z: number, hour?: number) {
  const t: TripOut = { x, z, hour };
  out = t;
  for (const f of leaving) f(t);
  return () => { if (out === t) out = null; };
}
export const tripOut = () => out;
export function onSetOut(f: (t: TripOut) => void) { leaving.add(f); return () => { leaving.delete(f); }; }

export function groundStands(x: number, z: number) { solidX = x; solidZ = z; }
export const groundStandsAt = (x: number, z: number, r: number) => Math.hypot(x - solidX, z - solidZ) < r;
