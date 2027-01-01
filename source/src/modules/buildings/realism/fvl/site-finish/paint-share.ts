

export const PAINT = {
  pale: [0.6, 0.68],
  warm: [0.28, 0.38],
  grey: [0.05, 0.09],
  red: [8, 12],
  yellow: [50, 58],
} as const;

const sm = ([a, z]: readonly [number, number], x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (z - a))); return t * t * (3 - 2 * t); };

export function paintShare(c: number) {
  const r = ((c >> 16) & 255) / 255, g = ((c >> 8) & 255) / 255, b = (c & 255) / 255;
  if (r < Math.max(g, b)) return 1;
  const d = Math.max(r - Math.min(g, b), 1e-4), hue = (60 * (g - b)) / d;
  const l = r * 0.3 + g * 0.59 + b * 0.11, warm = (r - b) / Math.max(r, 0.01);
  const pale = sm(PAINT.pale, l) * (1 - sm(PAINT.warm, warm));
  const grey = 1 - sm(PAINT.grey, d / Math.max(r, 0.01));
  const off = Math.max(1 - sm(PAINT.red, hue), sm(PAINT.yellow, hue));
  return Math.max(pale, grey, off);
}

export const CHIPS = { full: 0.6, least: 0.06 } as const;

export const chipScale = (width: number) => CHIPS.full / Math.min(CHIPS.full, Math.max(CHIPS.least, width));
