

const out = { halo: 2.6, glow: 1, pool: 14, wash: 0.12 };
const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function strobeGlow(night: number, dist: number) {
  const k = smooth(0.05, 0.65, night), near = k * (1 - smooth(30, 80, dist));
  out.halo = 2.6 - 0.5 * near; out.glow = 1 - 0.3 * near;
  out.pool = 14 - 2 * k; out.wash = 0.12 + night * (0.3 - 0.2 * k);
  return out;
}
