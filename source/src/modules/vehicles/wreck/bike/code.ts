export const T = {
  hubs: 4,
  axis: 5,
  wheels: 6,
  fork: 7,
  bars: 8,
  scuff: 9,
  lamps: 10,
  head: 11,
  tail: 12,
  size: 13,
  spots: 14,
} as const;

export const SPOTS = 6;
export function packSpot(x: number, y: number, z: number) {
  if (!(x > 0)) return 0;
  const q = (v: number, n: number) => Math.min(n, Math.max(0, Math.round(v)));
  return 1 + q(x / 0.01, 62) + 64 * (q(y / 0.012, 127) + 128 * q((z + 1.5) / 0.012, 255));
}

export const MOST = { fork: 0.5, aside: 0.22, twist: 0.5, droop: 0.26, stays: 0.12 } as const;
