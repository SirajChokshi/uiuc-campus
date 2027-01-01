
export const LEVELS = 10, DIRS = 12, STEP_Y = 0.5, Y0 = 0.3;

export interface Bark {
  f: Float32Array;
  n: number;
}
const ROW = DIRS + 2;

export function profile(levels: number[][], guess: number): Bark | null {
  const f = new Float32Array(LEVELS * ROW);
  let cx = 0, cz = 0, n = 0, prev = guess;
  for (let l = 0; l < levels.length; l++) {
    const S = levels[l], lim = Math.max(prev * 1.8, prev + 0.25);
    let mx = 0, mz = 0, w = 0;
    for (let i = 0; i < S.length; i += 4) {
      const x = (S[i] + S[i + 2]) / 2, z = (S[i + 1] + S[i + 3]) / 2, len = Math.hypot(S[i + 2] - S[i], S[i + 3] - S[i + 1]);
      if (Math.hypot(x - cx, z - cz) > lim) continue;
      mx += x * len; mz += z * len; w += len;
    }
    if (w < 0.1) break;
    mx /= w; mz /= w;
    const R: number[] = [];
    for (let d = 0; d < DIRS; d++) {
      const a = (d / DIRS) * Math.PI * 2, ux = Math.cos(a), uz = Math.sin(a);
      let best = Infinity;
      for (let i = 0; i < S.length; i += 4) {
        const ex = S[i + 2] - S[i], ez = S[i + 3] - S[i + 1], den = ux * ez - uz * ex;
        if (Math.abs(den) < 1e-9) continue;
        const ox = S[i] - mx, oz = S[i + 1] - mz, t = (ox * ez - oz * ex) / den, u = (ox * uz - oz * ux) / den;
        if (t > 0.01 && u >= -0.02 && u <= 1.02 && t < best) best = t;
      }
      R.push(best);
    }
    const ok = R.filter((r) => r < lim * 1.5).sort((a, b) => a - b);
    if (ok.length < DIRS * 0.75) break;
    const med = ok[ok.length >> 1];
    if (med < 0.06 || (l > 0 && med > prev * 1.5)) break;
    f[l * ROW] = mx; f[l * ROW + 1] = mz;
    for (let d = 0; d < DIRS; d++) f[l * ROW + 2 + d] = Math.min(med * 1.35, Math.max(med * 0.7, R[d] < Infinity ? R[d] : med));
    cx = mx; cz = mz; prev = med; n++;
  }
  return n >= 3 ? { f, n } : null;
}

export function barkAt(b: Bark, h: number, a: number, out: { x: number; z: number; r: number }) {
  const y = Math.min(b.n - 1, Math.max(0, (h - Y0) / STEP_Y)), l = Math.min(b.n - 2, Math.floor(y)), v = y - l;
  const q = ((((a / (Math.PI * 2)) % 1) + 1) % 1) * DIRS, d = Math.floor(q) % DIRS, e = (d + 1) % DIRS, u = q - Math.floor(q);
  const i = l * ROW, j = i + ROW, F = b.f;
  out.x = F[i] + (F[j] - F[i]) * v; out.z = F[i + 1] + (F[j + 1] - F[i + 1]) * v;
  const r0 = F[i + 2 + d] + (F[i + 2 + e] - F[i + 2 + d]) * u, r1 = F[j + 2 + d] + (F[j + 2 + e] - F[j + 2 + d]) * u;
  out.r = r0 + (r1 - r0) * v;
  return out;
}
export const barkTop = (b: Bark) => Y0 + (b.n - 1) * STEP_Y;
