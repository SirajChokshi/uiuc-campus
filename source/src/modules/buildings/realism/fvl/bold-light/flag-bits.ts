

const STRIDE = 8, SKIN = 1, TOP = 32, TRIM = 128;

export const WORD = {
  shape: 0x7ff,
  scale: 0x7800,
  host: 0x8000,
  authored: 0x10000,
} as const;

export const STORED = { shape: 0x7ff & ~TOP, scale: 0x7800, host: TOP, authored: 0x8000 } as const;

export const WALLS = SKIN | TRIM;
export const KEPT = 0x7fff & ~TOP;
export const SHAPE = { top: TOP, trim: TRIM } as const;

const topOf = (f: number) => (f & TRIM) >> 2;

export const withHost = (f: number) => (f & ~TOP) | (topOf(f) ^ TOP);
export const hasHost = (f: number) => ((f ^ topOf(f)) & TOP) !== 0;

export function markAuthored(out: Int16Array, v0: number, v1: number) {
  for (let q = v0 * STRIDE + 6, e = v1 * STRIDE; q < e; q += STRIDE) if (out[q] & WALLS) out[q] |= STORED.authored;
}

export function unpackFlags(f: number) {
  return (f & KEPT) | topOf(f) | (hasHost(f) ? WORD.host : 0) | (f & STORED.authored ? WORD.authored : 0);
}
