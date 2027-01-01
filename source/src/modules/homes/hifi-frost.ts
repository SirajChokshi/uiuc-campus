
export interface FrostSource {
  color: { r: number; g: number; b: number };
  opacity: number; transparent: boolean; roughness: number; transmission?: number;
}
export interface Frost {
  tint: [number, number, number];
  scatter: number;
  day: number; night: number;
  sheen: number;
}

const unit = (v: number, or: number) => (Number.isFinite(v) ? Math.min(1, Math.max(0, v)) : or);

export function frostOf(m: FrostSource): Frost {
  const t = unit(m.transmission ?? 0, 0), a = m.transparent ? unit(m.opacity, 1) : 1;
  const dense = t > 0 ? a * (1 - t * 0.5) : a;
  return {
    tint: [unit(m.color.r, 1), unit(m.color.g, 1), unit(m.color.b, 1)],
    scatter: 0.08 + 0.18 * dense,
    day: 0.2 - 0.1 * dense,
    night: 0.9 - 0.45 * dense,
    sheen: 1 - 0.8 * unit(m.roughness, 0.5),
  };
}
