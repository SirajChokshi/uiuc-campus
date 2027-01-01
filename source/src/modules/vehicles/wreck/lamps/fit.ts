import { LIT, litNear } from '../../drive-hitches/lit.ts';
import { L, type P3 } from '../../mesh.ts';
import type { Model } from '../../model.ts';

export interface Fit { x0: number; x1: number; y0: number; y1: number; z: number; deep: number;   pts?: number[] }

const fits = new WeakMap<Model, [Fit, Fit]>();

export const guess = (at: ArrayLike<number>): Fit => ({ x0: Math.max(0.05, at[0] - 0.17), x1: at[0] + 0.17, y0: at[1] - 0.08, y1: at[1] + 0.08, z: at[2], deep: 0.3 });

function measure(m: Model, front: boolean, lit: number[] | null): Fit {
  const at: P3 = front ? m.head : m.tail, sg = front ? -1 : 1;
  if (!lit) return guess(at);
  const f: Fit = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity, z: -Infinity, deep: 0 };
  let inner = Infinity;
  const pts: number[] = [];
  const scan = (main: boolean, pad: number) => {
    const b0 = f.x0 - pad, b1 = f.x1 + pad, c0 = f.y0 - pad, c1 = f.y1 + pad;
    for (let o = 0; o < lit.length; o += LIT) {
      const x = lit[o], y = lit[o + 1], z = lit[o + 2], ch = lit[o + 3];
      if (main) {
        if (front ? ch !== L.head && ch !== L.drl : ch !== L.tail && ch !== L.brake) continue;
        if (Math.abs(y - at[1]) > 0.3 || Math.abs(x - at[0]) > 0.45) continue;
        pts.push(y, z);
      } else {
        if (ch > L.right && ch < L.drl) continue;
        if (x < b0 || x > b1 || y < c0 || y > c1) continue;
      }
      if (x < f.x0) f.x0 = x; if (x > f.x1) f.x1 = x;
      if (y < f.y0) f.y0 = y; if (y > f.y1) f.y1 = y;
      if (z > f.z) f.z = z; if (z < inner) inner = z;
    }
  };
  scan(true, 0);
  if (f.x1 < f.x0) return guess(at);
  scan(false, 0.06);
  return { x0: f.x0, x1: Math.max(f.x1, f.x0 + 0.06), y0: f.y0, y1: Math.max(f.y1, f.y0 + 0.05), z: f.z * sg, deep: f.z - inner, pts };
}

export function fitOf(m: Model): [Fit, Fit] {
  let f = fits.get(m);
  if (!f) {
    const parts = m.lods?.[1] ?? m.lods?.[0], lit = parts ? litNear(parts, m.head[2], m.tail[2]) : null;
    fits.set(m, (f = [measure(m, true, lit?.[0] ?? null), measure(m, false, lit?.[1] ?? null)]));
  }
  return f;
}

export function shareIn(f: Fit, high: number, deep: number, hl: number) {
  const pts = f.pts;
  if (!pts?.length) return (f.y0 + f.y1) / 2 <= high && hl - Math.abs(f.z) <= deep ? 1 : 0;
  let n = 0;
  for (let i = 0; i < pts.length; i += 2) if (pts[i] <= high && hl - pts[i + 1] <= deep) n++;
  return n / (pts.length / 2);
}
