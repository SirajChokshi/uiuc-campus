
export const EVEN = {
  shade: 0.5,
  dim: 0.15,
  calm: 0.04,
  wisp: 0.65,
  thin: 1.7,
};

const mix = (a: number, b: number, t: number) => a + (b - a) * t;

export function evenLevel(p: number, blue: number, gain = 1): number {
  const over = Math.max(p - 1, 0), under = Math.min(p - 1, 0);
  const cloud = (1 + over + under * EVEN.shade) * gain;
  const sky = 1 + Math.max(over - EVEN.calm, 0) * EVEN.wisp + under * EVEN.dim;
  return mix(cloud, sky, blue);
}

export function evenShare(level: number, blue: number, own: number): number {
  return Math.max(Math.min(mix(own, 1, blue), Math.max(level, 1) ** -EVEN.thin), own);
}
