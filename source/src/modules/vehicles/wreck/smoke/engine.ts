
const clamp01 = (x: number) => (x > 0 ? (x < 1 ? x : 1) : 0);
const ramp = (a: number, b: number, x: number) => clamp01((x - a) / (b - a));

export type Layout = 'front' | 'rear' | 'floor';

export const WORN = 0.85;
const SQUARE = 1.25, CORNER = 0.95, AWAY = 0.55;

export const rearEngine = (kind: string, l: number, seat: number) => kind === 'bus' && seat + l / 2 < Math.max(1.5, l * 0.18);

export function layoutOf(kind: string, length: number, seatZ: number | undefined, electric: boolean): Layout {
  if (electric) return 'floor';
  if (rearEngine(kind, length, seatZ ?? -length / 2)) return 'rear';
  return 'front';
}

export function reach(layout: Layout, x: number, z: number, nx: number, nz: number, spread: number, w: number, l: number) {
  const hw = w / 2 || 1, hl = l / 2 || 1;
  const side = ramp(0.35, 0.75, Math.abs(nx)), end = 1 - side;
  if (layout === 'floor') {
    const between = 1 - ramp(0.45, 0.85, Math.abs(z) / hl);
    return end * 0.85 + side * (0.85 + 0.35 * between);
  }
  const way = layout === 'rear' ? 1 : -1, along = (z * way) / hl;
  const off = Math.max(0, Math.abs(x) - spread) / hw;
  const face = nz * way > 0 ? SQUARE - 0.3 * ramp(0.3, 0.9, off) : AWAY;
  const flank = AWAY + (CORNER - AWAY) * ramp(0.15, 0.6, along);
  return end * face + side * flank;
}

export function reachOfZones(layout: Layout, zones: ArrayLike<number>) {
  const nose = zones[0] + zones[1], tail = zones[2] + zones[3], fore = zones[4] + zones[6], aft = zones[5] + zones[7];
  const all = nose + tail + fore + aft;
  if (!(all > 0.01)) return WORN;
  if (layout === 'floor') return ((nose + tail) * 0.85 + (fore + aft) * 1.1) / all;
  const [near, by, far, off] = layout === 'rear' ? [tail, aft, nose, fore] : [nose, fore, tail, aft];
  return (near * SQUARE + by * 0.8 + (far + off) * AWAY) / all;
}

export function engineDamage(loss: number, weight: number) {
  if (!(loss > 0)) return 0;
  if (loss >= 1) return 1;
  if (weight >= 1) return Math.min(0.999, 1 - (1 - loss) ** weight);
  return loss * (weight + (1 - weight) * ramp(0.6, 0.97, loss));
}

export function weightFor(loss: number, e: number, otherwise: number) {
  if (!(loss > 0) || loss >= 1) return otherwise;
  let lo = 0, hi = 8;
  for (let i = 0; i < 24; i++) { const m = (lo + hi) / 2; if (engineDamage(loss, m) < e) lo = m; else hi = m; }
  return (lo + hi) / 2;
}
