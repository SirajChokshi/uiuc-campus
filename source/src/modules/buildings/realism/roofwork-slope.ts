import { Surveys } from '../hillclimb/mem-bheap-cache.ts';
import type { XZ } from '../../../core/data.ts';
import type { P3 } from '../mesh.ts';
import type { RoofPlan } from '../roof.ts';
import { newell } from './roofwork-kit.ts';

export interface Slope {
  pts: P3[];
  n: P3;
  t: P3; b: P3;
  o: number;
  uv: [number, number][];
  box: [number, number, number, number];
  g: number;
}

export function slopeOf(pts: P3[]): Slope | undefined {
  let [nx, ny, nz] = newell(pts);
  const l = Math.hypot(nx, ny, nz);
  if (l < 0.02) return undefined;
  const k = (ny < 0 ? -1 : 1) / l;
  nx *= k; ny *= k; nz *= k;
  const h = Math.hypot(nx, nz);
  if (h <= 0.06 || ny < 0.15) return undefined;
  const t: P3 = [nz / h, 0, -nx / h], b: P3 = [ny * t[2], nz * t[0] - nx * t[2], -ny * t[0]];
  const q = pts;
  const box: Slope['box'] = [Infinity, Infinity, -Infinity, -Infinity];
  const uv = q.map((p): [number, number] => {
    box[0] = Math.min(box[0], p[0]); box[1] = Math.min(box[1], p[2]); box[2] = Math.max(box[2], p[0]); box[3] = Math.max(box[3], p[2]);
    return [p[0] * t[0] + p[2] * t[2], p[0] * b[0] + p[1] * b[1] + p[2] * b[2]];
  });
  const p = q[0];
  return { pts: q, n: [nx, ny, nz], t, b, o: nx * p[0] + ny * p[1] + nz * p[2], uv, box, g: 0 };
}
export const yOn = (s: { n: P3; o: number }, x: number, z: number) => (s.o - s.n[0] * x - s.n[2] * z) / s.n[1];

export function holds(s: Slope, x: number, z: number) {
  if (x < s.box[0] - 1e-3 || x > s.box[2] + 1e-3 || z < s.box[1] - 1e-3 || z > s.box[3] + 1e-3) return false;
  let pos = false, neg = false;
  for (let i = 0; i < s.pts.length; i++) {
    const a = s.pts[i], b = s.pts[(i + 1) % s.pts.length], c = (b[0] - a[0]) * (z - a[2]) - (b[2] - a[2]) * (x - a[0]);
    if (c > 1e-5) pos = true; else if (c < -1e-5) neg = true;
    if (pos && neg) return false;
  }
  return true;
}

export interface Fold { a: P3; b: P3; s: Slope; o: Slope;   into: XZ; valley: boolean }

export interface Survey { slopes: Slope[]; folds: Fold[] }

const cache = new Surveys<Survey>();

export function survey(plan: RoofPlan): Survey {
  const hit = cache.get(plan);
  if (hit) return hit;
  const R = cache.source(plan);
  const slopes: Slope[] = [];
  const add = (f: P3[]) => {
    const s = slopeOf(f);
    if (!s) return;
    const twin = slopes.find((o) => o.n[0] * s.n[0] + o.n[1] * s.n[1] + o.n[2] * s.n[2] > 0.9995 && Math.abs(yOn(o, s.pts[0][0], s.pts[0][2]) - s.pts[0][1]) < 0.02);
    s.g = twin ? twin.g : slopes.length;
    slopes.push(s);
  };
  R.faces.forEach(add);
  const body = slopes.length;
  for (const e of R.eaves) add(e.q);
  const folds: Fold[] = [];
  if (R.shape !== 'round' && R.variant !== 'conical' && R.variant !== 'sawtooth' && slopes.length < 700) {
    const raw: Fold[] = [];
    for (let i = 0; i < body; i++) {
      const s = slopes[i];
      const P = s.pts, cx = P.reduce((a, p) => a + p[0], 0) / P.length, cz = P.reduce((a, p) => a + p[2], 0) / P.length;
      for (let k = 0; k < P.length; k++) {
        const a = P[k], b = P[(k + 1) % P.length], dx = b[0] - a[0], dz = b[2] - a[2], L = Math.hypot(dx, dz);
        if (L < 0.3) continue;
        const mx = (a[0] + b[0]) / 2, mz = (a[2] + b[2]) / 2, my = yOn(s, mx, mz);
        let ix = -dz / L, iz = dx / L;
        if ((cx - mx) * ix + (cz - mz) * iz < 0) { ix = -ix; iz = -iz; }
        const e = 0.12, ox = mx - ix * e, oz = mz - iz * e;
        const o = slopes.find((q) => holds(q, ox, oz));
        if (!o || o.g <= s.g) continue;
        if (Math.abs(yOn(o, mx, mz) - my) > 0.08 || Math.abs(yOn(o, a[0], a[2]) - yOn(s, a[0], a[2])) > 0.1 || Math.abs(yOn(o, b[0], b[2]) - yOn(s, b[0], b[2])) > 0.1) continue;
        if (o.n[0] * s.n[0] + o.n[1] * s.n[1] + o.n[2] * s.n[2] > 0.998) continue;
        raw.push({ a, b, s, o, into: [ix, iz], valley: yOn(o, ox, oz) > yOn(s, ox, oz) });
      }
    }
    const groups = new Map<string, Fold[]>();
    for (const f of raw) { const k = `${f.s.g}_${f.o.g}_${f.valley}`; const l = groups.get(k); if (l) l.push(f); else groups.set(k, [f]); }
    for (const l of groups.values()) {
      const { a, b } = l[0], L = Math.hypot(b[0] - a[0], b[2] - a[2]), ux = (b[0] - a[0]) / L, uz = (b[2] - a[2]) / L;
      const T = (p: P3) => (p[0] - a[0]) * ux + (p[2] - a[2]) * uz;
      for (const f of l) if (T(f.b) < T(f.a)) [f.a, f.b] = [f.b, f.a];
      l.sort((p, q) => T(p.a) - T(q.a));
      let cur = l[0];
      for (const f of l.slice(1)) {
        if (T(f.a) < T(cur.b) + 0.1) { if (T(f.b) > T(cur.b)) cur.b = f.b; } else { folds.push(cur); cur = f; }
      }
      folds.push(cur);
    }
  }
  const out = { slopes, folds };
  cache.set(plan, out);
  return out;
}
