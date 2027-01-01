// Schedules of lit windows and shop signs, after the game's materials/glazing.ts, heroes/windows.ts and
// signage/rendering/lightpop/hours-fade.ts.

// Share of the usual evening lights on at each hour: office, home, shop, hall.
//                       0    1    2    3    4    5    6    7    8    9   10   11   12   13   14   15   16   17   18   19   20   21   22   23
const CURVES = [
  /* office */ [0.45, 0.35, 0.3, 0.3, 0.3, 0.35, 0.5, 0.8, 1.2, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.3, 1.2, 1.1, 1, 0.95, 0.85, 0.7, 0.55],
  /* home   */ [0.7, 0.5, 0.35, 0.28, 0.25, 0.3, 0.45, 0.7, 0.7, 0.6, 0.5, 0.5, 0.5, 0.5, 0.5, 0.55, 0.7, 0.85, 0.95, 1, 1.05, 1.05, 1, 0.85],
  /* shop   */ [0.6, 0.45, 0.35, 0.3, 0.3, 0.3, 0.45, 0.7, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.85, 0.75],
  /* hall   */ [0.75, 0.7, 0.65, 0.65, 0.65, 0.7, 0.8, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.9, 0.8],
];
const wrap = (h) => ((h % 24) + 24) % 24;

/** Share of the usual evening lights still on at `hour`, per room kind. */
export function occupancyAt(hour) {
  const h = wrap(hour), i = Math.floor(h), t = h - i;
  return CURVES.map((k) => k[i] + (k[(i + 1) % 24] - k[i]) * t);
}

/** How much of a landmark's evening light remains at `hour`. */
export function landmarkAt(hour) {
  const h = wrap(hour);
  if (h >= 12 || h < 0.5) return 1;
  if (h < 2.5) return 1 - ((h - 0.5) / 2) * 0.55;
  // The game jumps back to 1 at 8:00, in daylight; ease it in case lamps burn in gloom.
  return h < 8 ? 0.45 : h < 9 ? 0.45 + (h - 8) * 0.55 : 1;
}

/** Hour counted on through the night, 12..36, so that closing times after midnight compare directly. */
export const evening = (hour) => { const h = wrap(hour); return h < 12 ? h + 24 : h; };

/**
 * Opening and closing hours of each shop kind (0 cafe, 1 restaurant, 2 bar, 3 retail, 4 clothes, 5 salon,
 * 6 office, 7 grocery, 8 home, 9 school): [open, earliest close, latest close], from signage/style.ts.
 */
export const HOURS = [[7, 20.5, 23], [11, 22, 26], [16, 26, 26.5], [10, 19.5, 23], [10, 19.5, 21], [10, 19.5, 21], [8.5, 17.5, 20], [7.5, 22, 25], [0, 40, 40], [0, 40, 40]];

/** Moves `v` toward `to` by at most `step`. */
export const approach = (v, to, step) => (v < to ? Math.min(to, v + step) : Math.max(to, v - step));
