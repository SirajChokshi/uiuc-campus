
export const TURN: [number, number] = [0.2, 0.6];
export const SHINE: [number, number] = [0.65, 1];
export const MIRROR: [number, number] = [0.5, 1.5];

export function mirrorAt(deg: number) {
  const off = 1 - Math.cos((deg * Math.PI) / 180), t = Math.min(1, Math.max(0, (off - TURN[0]) / (TURN[1] - TURN[0]))), k = t * t * (3 - 2 * t);
  const at = ([a, b]: [number, number]) => a + (b - a) * k;
  return at(SHINE) * at(MIRROR);
}
