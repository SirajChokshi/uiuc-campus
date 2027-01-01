export const FIRST = 57;
export const RANGE = {
  relax: [57, 1],
  correct: [58, 8],
  hair: [66, 8],
  helpers: [74, 20],
  folds: [94, 8],
  runtime: [102, 18],
  hands: [120, 8],
  deform: [76, 18],
  loose: [102, 18],
  face: [58, 5],
} as const;
export type LaneName = keyof typeof RANGE;
export const TOTAL = 128;
