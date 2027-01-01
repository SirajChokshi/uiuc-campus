
import type { Grown } from './planting-grow.ts';

export const BROAD_KINDS = ['broad_shasta', 'broad_salvia', 'broad_cone'] as const;
export type BroadKind = (typeof BROAD_KINDS)[number];
type Source = 'drift_shasta' | 'drift_salvia' | 'drift_cone';

export const SOURCE: Record<BroadKind, Source> = { broad_shasta: 'drift_shasta', broad_salvia: 'drift_salvia', broad_cone: 'drift_cone' };
export const BROAD: Partial<Record<string, BroadKind>> = { drift_shasta: 'broad_shasta', drift_salvia: 'broad_salvia', drift_cone: 'broad_cone' };

export const WIDER = 1.6;
export const BROAD_SIZE: Record<BroadKind, [number, number, number]> = {
  broad_shasta: [1.35 * WIDER, 0.68, 1.35 * WIDER], broad_salvia: [1.25 * WIDER, 0.74, 1.25 * WIDER], broad_cone: [1.35 * WIDER, 0.76, 1.35 * WIDER],
};
export const isBroad = (k: string): k is BroadKind => Object.hasOwn(SOURCE, k);

export function settleBroad(models: { kind: string; ref: number }[]) {
  for (const m of models) if (isBroad(m.kind)) { const like = SOURCE[m.kind]; m.ref = models.find((o) => o.kind === like)?.ref ?? m.ref; }
}

const MOUNDS = [[0.6, 0.15, 1], [-0.5, 0.55, 0.92], [-0.4, -0.65, 0.86]];
const CARD = 1.32;

function relief(x: number, z: number) {
  let h = 0.75;
  for (const [mx, mz, k] of MOUNDS) h = Math.max(h, k * (1 - 0.22 * Math.min(1.4, Math.hypot(x - mx, z - mz))));
  return h;
}

export function broaden(m: Grown, R: number): Grown {
  const I = m.idx, P = m.pos, pos = Float32Array.from(P), done = new Uint8Array(P.length / 3);
  for (let t = 0; t < I.length;) {
    let lo = Math.min(I[t], I[t + 1], I[t + 2]), hi = Math.max(I[t], I[t + 1], I[t + 2]), e = t + 3;
    while (e < I.length) {
      const a = Math.min(I[e], I[e + 1], I[e + 2]);
      if (a > hi) break;
      lo = Math.min(lo, a); hi = Math.max(hi, I[e], I[e + 1], I[e + 2]); e += 3;
    }
    const shell = e - t > 24;
    let cx = 0, cy = 0, cz = 0, n = 0;
    for (let v = lo; v <= hi; v++) { cx += P[v * 3]; cy += P[v * 3 + 1]; cz += P[v * 3 + 2]; n++; }
    cx /= n; cy /= n; cz /= n;
    for (let v = lo; v <= hi; v++) {
      if (done[v]) continue;
      done[v] = 1;
      const x = P[v * 3], y = P[v * 3 + 1], z = P[v * 3 + 2];
      if (shell) {
        const k = relief((x * WIDER) / R, (z * WIDER) / R);
        pos[v * 3] = x * WIDER; pos[v * 3 + 1] = y * k; pos[v * 3 + 2] = z * WIDER;
      } else {
        const X = cx * WIDER, Z = cz * WIDER, k = relief(X / R, Z / R);
        pos[v * 3] = X + (x - cx) * CARD; pos[v * 3 + 1] = cy * k + (y - cy) * Math.min(CARD, 1.1); pos[v * 3 + 2] = Z + (z - cz) * CARD;
      }
    }
    t = e;
  }
  return { ...m, pos, nor: m.nor.slice(), uv: m.uv.slice(), tint: m.tint.slice(), look: m.look.slice(), idx: m.idx.slice() };
}
