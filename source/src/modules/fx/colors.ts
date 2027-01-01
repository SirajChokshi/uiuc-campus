export type RGB = readonly [number, number, number];

export const C = {
  dust: [0.42, 0.34, 0.24], grassDust: [0.36, 0.3, 0.21], sand: [0.6, 0.5, 0.34], concrete: [0.5, 0.48, 0.45],
  smoke: [0.13, 0.13, 0.135], soot: [0.035, 0.033, 0.032], tire: [0.5, 0.5, 0.52], steam: [0.85, 0.86, 0.88],
  exhaust: [0.55, 0.56, 0.58], water: [0.7, 0.78, 0.85], snow: [0.9, 0.92, 0.95], spark: [1, 0.45, 0.1], fire: [1, 0.42, 0.1],
} satisfies Record<string, RGB>;

