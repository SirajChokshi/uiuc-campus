


const CURVES = [
    [0.45, 0.35, 0.3, 0.3, 0.3, 0.35, 0.5, 0.8, 1.2, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.3, 1.2, 1.1, 1, 0.95, 0.85, 0.7, 0.55],
    [0.7, 0.5, 0.35, 0.28, 0.25, 0.3, 0.45, 0.7, 0.7, 0.6, 0.5, 0.5, 0.5, 0.5, 0.5, 0.55, 0.7, 0.85, 0.95, 1, 1.05, 1.05, 1, 0.85],
    [0.6, 0.45, 0.35, 0.3, 0.3, 0.3, 0.45, 0.7, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.85, 0.75],
    [0.75, 0.7, 0.65, 0.65, 0.65, 0.7, 0.8, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.9, 0.8],
];
const wrap = (h) => ((h % 24) + 24) % 24;

export function occupancyAt(hour) {
  const h = wrap(hour), i = Math.floor(h), t = h - i;
  return CURVES.map((k) => k[i] + (k[(i + 1) % 24] - k[i]) * t);
}

export function landmarkAt(hour) {
  const h = wrap(hour);
  if (h >= 12 || h < 0.5) return 1;
  if (h < 2.5) return 1 - ((h - 0.5) / 2) * 0.55;
  return h < 8 ? 0.45 : h < 9 ? 0.45 + (h - 8) * 0.55 : 1;
}

export const evening = (hour) => { const h = wrap(hour); return h < 12 ? h + 24 : h; };

export const HOURS = [[7, 20.5, 23], [11, 22, 26], [16, 26, 26.5], [10, 19.5, 23], [10, 19.5, 21], [10, 19.5, 21], [8.5, 17.5, 20], [7.5, 22, 25], [0, 40, 40], [0, 40, 40]];

export const approach = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
