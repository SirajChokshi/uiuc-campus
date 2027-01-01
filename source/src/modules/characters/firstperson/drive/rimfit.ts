import type { Part, Rim } from './rim.ts';

const STRIDE = 19, HELM = 6, SECTION = 8;

export function tubeOf(parts: readonly Part[] | undefined, rim: Rim) {
  if (!parts?.length) return rim.tube;
  const l = Math.hypot(rim.axis[1], rim.axis[2]) || 1, ay = rim.axis[1] / l, az = rim.axis[2] / l, [cx, cy, cz] = rim.at;
  let r0 = Infinity, r1 = -Infinity, d0 = Infinity, d1 = -Infinity, n = 0;
  for (const q of parts) {
    const a = q.geo?.attributes?.position, b = a?.array;
    if (q.glass || !b || a!.data?.stride !== STRIDE) continue;
    for (let i = 0; i + STRIDE <= b.length; i += STRIDE) {
      if (Math.round(b[i + 18]) % SECTION !== HELM) continue;
      const x = Math.abs(b[i] - cx), y = b[i + 1] - cy, z = b[i + 2] - cz, v = y * az - z * ay, d = y * ay + z * az;
      if (v < x * 0.5 || v > x * 2.5 || Math.abs(d) > 0.05) continue;
      const r = Math.hypot(x, v);
      if (Math.abs(r - rim.r) > 0.035) continue;
      if (r < r0) r0 = r; if (r > r1) r1 = r; if (d < d0) d0 = d; if (d > d1) d1 = d; n++;
    }
  }
  if (n < 12) return rim.tube;
  const t = ((r1 - r0) + (d1 - d0)) / 4;
  return t > 0.008 && t < 0.03 ? Math.min(0.022, Math.max(0.013, t)) : rim.tube;
}
