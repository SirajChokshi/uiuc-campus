
const clamp01 = (x: number) => (x > 0 ? Math.min(1, x) : 0);

export const FAINTEST = 0.2;

export const depthOf = (u: number) => clamp01(1.05 * Math.pow(clamp01(u), 0.6));

export function spotDepth(took: number, all: number, base = 0) {
  const rest = Math.max(0, all - took), k = clamp01((took - 0.06) / 0.3), d = depthOf(took + 0.5 * rest * k);
  return clamp01(d + base * (1 - d) * 0.8);
}

export function blowFor(had: number, want: number) {
  if (!(want > had)) return 0;
  if (!(had > 0)) return clamp01(want);
  const a = (want - had) / (0.4 * (1 - 0.6 * had));
  return clamp01(a <= had ? a : (want - 0.4 * had) / (1 - 0.24 * had));
}

export interface Place { x: number; z: number; nx: number; nz: number; spread: number }

export function dentAt<T extends Place>(list: readonly T[] | undefined, p: Place): T | null {
  if (!list) return null;
  for (let i = 0; i < list.length; i++) {
    const d = list[i];
    if (d.nx * p.nx + d.nz * p.nz < 0.8) continue;
    const dx = p.x - d.x, dz = p.z - d.z;
    if (Math.abs(dx * d.nx + dz * d.nz) > 0.6 || Math.abs(dx * d.nz - dz * d.nx) > Math.max(0.35, Math.max(d.spread, p.spread) * 0.9)) continue;
    return d;
  }
  return null;
}

export function merged(had: number, a: number) {
  const hi = Math.max(had, a), lo = Math.min(had, a);
  return clamp01(hi + lo * 0.4 * (1 - 0.6 * hi));
}

export function zoneFor(had: number, want: number) {
  if (!(want > had)) return 0;
  const a = (want - had) / 0.35;
  return clamp01(a <= had ? a : want - 0.35 * had);
}
