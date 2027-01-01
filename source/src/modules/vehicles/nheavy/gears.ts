import { TUNES, type Tune } from '../handling/profiles.ts';
import { clamp } from '../drive/tune.ts';

interface Box { dip: number; len: number; peak: number; swell: number; scale: number }

const DIP = 0.12;
function shape(b: Box, x: number) {
  const cut = x < b.len ? Math.sin((Math.PI * x) / b.len) : 0;
  const u = clamp((x - b.len) / (1 - b.len), 0, 1);
  const band = u < b.peak ? u / b.peak : (1 - u) / (1 - b.peak);
  return (1 - b.dip * cut) * (1 + b.swell * (band - 0.5));
}

function box(dip: number, len = DIP, peak = 0.5, swell = 0.1): Box {
  const b = { dip, len, peak, swell, scale: 1 };
  let t = 0;
  for (let i = 0; i < 400; i++) t += 1 / shape(b, (i + 0.5) / 400);
  b.scale = t / 400;
  return b;
}

const BOXES = new Map<Tune, Box>([
  [TUNES.sedan, box(0.45)],
  [TUNES.hatchback, box(0.45, 0.12, 0.65, 0.14)],
  [TUNES.suv, box(0.4, 0.13, 0.4)],
  [TUNES.pickup, box(0.45, 0.14, 0.3, 0.14)],
  [TUNES.van, box(0.45, 0.16, 0.35)],
  [TUNES.sports, box(0.35, 0.07, 0.8, 0.16)],
  [TUNES.taxi, box(0.5, 0.14, 0.4)],
  [TUNES.police, box(0.4, 0.09, 0.6, 0.12)],
  [TUNES.ambulance, box(0.5, 0.16, 0.3, 0.14)],
  [TUNES.truck, box(0.55, 0.2, 0.3, 0.16)],
  [TUNES.firetruck, box(0.55, 0.2, 0.3, 0.16)],
  [TUNES.bus, box(0.5, 0.2, 0.3, 0.14)],
]);

export function geared(u: Tune, v: number, top: number) {
  const b = BOXES.get(u);
  if (!b || v <= 0) return 1;
  const x = Math.pow(v / top, 0.8) * 6.3, g = Math.floor(x);
  if (g < 1 || g > 4) return 1;
  return shape(b, x - g) * b.scale;
}
