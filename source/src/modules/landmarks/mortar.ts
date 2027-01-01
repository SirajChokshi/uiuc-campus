

const sm = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export const MORTAR = 0.32;

export function mortarMask(lin: Float32Array, mean: number[]): Float32Array | null {
  const n = lin.length / 3, red = mean[0] / Math.max(mean[2], 1e-6);
  if (red < 2.5) return null;
  const grey = new Float32Array(n), hist = new Uint32Array(64);
  for (let i = 0; i < n; i++) {
    const g = lin[i * 3 + 2] / Math.max(lin[i * 3], 0.05);
    grey[i] = g; hist[Math.min(63, (g * 20) | 0)]++;
  }
  const pct = (p: number) => { let t = 0; for (let k = 0; k < 64; k++) { t += hist[k]; if (t >= p * n) return (k + 0.5) / 20; } return 3.2; };
  const body = pct(0.5), joint = pct(0.93);
  if (joint - body < 0.4) return null;
  const lo = body + (joint - body) * 0.45, hi = body + (joint - body) * 0.95, m = new Float32Array(n);
  let sum = 0;
  for (let i = 0; i < n; i++) sum += (m[i] = sm(lo, hi, grey[i]));
  return sum / n > 0.35 ? null : m;
}
