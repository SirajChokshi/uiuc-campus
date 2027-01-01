type P3 = { x: number; y: number; z: number };
type Spot = P3 & { yaw: number };

const FRESH = 0.15, NEAR = 1.6;

let drawn: { v: object; at: Spot; time: number } | null = null;

export const noteStood = (v: object, at: Spot, time: number) => { drawn = { v, at, time }; };

export function setOff<T extends P3>(v: object, from: T, time: number): P3 | T {
  const d = drawn;
  if (!d || d.v !== v || !(time - d.time <= FRESH) || time < d.time) return from;
  const gap = Math.hypot(d.at.x - from.x, d.at.z - from.z);
  return gap > 0.08 && gap < NEAR ? { x: d.at.x, y: from.y, z: d.at.z } : from;
}
