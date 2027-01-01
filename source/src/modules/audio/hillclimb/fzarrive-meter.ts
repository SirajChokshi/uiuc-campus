import { clamp, TAU } from '../dsp.ts';

export interface Level { l: number; pk: number }

export function meter(channels: Float32Array[], rate: number, whole: boolean): Level {
  const w = (TAU * clamp(120, 15, rate * 0.45)) / rate, c = Math.cos(w), al = Math.sin(w) / (2 * 0.6), a0 = 1 + al;
  const b0 = (1 + c) / 2 / a0, b1 = -(1 + c) / a0, b2 = b0, a1 = (-2 * c) / a0, a2 = (1 - al) / a0;
  const half = Math.round(rate * 0.1) >> 1;
  let l = 0, pk = 0;
  for (const b of channels) {
    let z1 = 0, z2 = 0, total = 0, acc = 0, prev = 0, mx = 0, p = 0;
    for (let i = 0, n = b.length; i < n;) {
      const end = Math.min(n, i + half);
      for (; i < end; i++) {
        const x = b[i], y = b0 * x + z1;
        z1 = b1 * x - a1 * y + z2;
        z2 = b2 * x - a2 * y;
        const e = y * y;
        total += e; acc += e;
        const v = x < 0 ? -x : x;
        if (v > p) p = v;
      }
      if (i % half === 0) { mx = Math.max(mx, acc + prev); prev = acc; acc = 0; }
    }
    mx = Math.max(mx, acc + prev);
    l = Math.max(l, Math.max(0, Math.sqrt(whole ? total / b.length : mx / (half * 2))));
    pk = Math.max(pk, p);
  }
  return { l, pk };
}

export const gainFor = ({ l, pk }: Level, level: number) => (l < 1e-5 ? 0 : clamp(Math.min(level / l, 1.2 / pk), 0.05, 6));
