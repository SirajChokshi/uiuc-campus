
import { inPolygon } from '../../../core/geo.ts';
import { gablesOf, heightOn, type GableEnd } from '../gable.ts';
import { pt2, type P3 } from '../mesh.ts';
import type { Door, Model } from '../model.ts';
import type { RoofPlan } from '../roof.ts';

interface Gablet { gap: number; th: number; rise: number }

const SOFFIT = 0.22, RAKE = 0.3;
const JAMB = 0.12, THIN = 0.1, LOW = 0.25;
const DEPTH = 1;

const gables = new WeakMap<RoofPlan, GableEnd[]>();
const fitted = new WeakMap<Door, Gablet | null>();

export function underEaves(m: Model, o: Door, g: Gablet): Gablet | null {
  let f = fitted.get(o);
  if (f === undefined) fitted.set(o, (f = fit(m, o, g)));
  return f;
}

function fit(m: Model, o: Door, g: Gablet): Gablet | null {
  const q = m.masses[o.mass], d = m.detail![o.mass], R = d.roof, e = o.wall.e, head = o.ground + o.rise + o.h;
  const peak = head + g.gap + g.th + g.rise, hw = o.w / 2 + 0.5, seat = o.seat ?? 0;
  if (peak < q.y1 - 1.2) return g;
  const along = (p: P3) => (p[0] - e.a[0]) * e.tx + (p[2] - e.a[1]) * e.tz, out = (p: P3) => (p[0] - e.a[0]) * e.nx + (p[2] - e.a[1]) * e.nz - seat;
  let ends = gables.get(R);
  if (!ends) gables.set(R, (ends = R.walls.length ? gablesOf(R) : []));
  const strips = R.eaves.filter(({ q: Q }) => Math.max(...Q.map(along)) > o.s - hw && Math.min(...Q.map(along)) < o.s + hw && Math.max(...Q.map(out)) > 0.05 && Math.min(...Q.map(out)) < DEPTH);

  const samples: [number, number][] = [];
  for (let i = -4; i <= 4; i++) {
    const u = (i / 4) * (hw - 0.02), s = o.s + u, [x, z] = pt2(e, s, seat - 0.2);
    let top = q.y1 + (R.shape === 'flat' ? d.style.parapet : 0);
    if (R.slab) top = Math.min(top, R.slab.y0);
    for (const G of ends) {
      if (G.e.nx * e.nx + G.e.nz * e.nz < 0.95 || Math.abs((x - G.e.a[0]) * G.e.nx + (z - G.e.a[1]) * G.e.nz) > 0.8) continue;
      const t = (x - G.e.a[0]) * G.e.tx + (z - G.e.a[1]) * G.e.tz;
      if (t >= G.s0 && t <= G.s1) top = Math.max(top, heightOn(G, t));
    }
    for (let k = 0; k < m.masses.length; k++) {
      const p = m.masses[k];
      if (p !== q && p.kind !== 'porch' && p.y0 <= q.y1 + 0.3 && p.y1 > top && inPolygon(p.poly, x, z)) top = p.y1;
    }
    for (const { q: [A, B, C, D], rake } of strips) {
      const a = along(A), b = along(B);
      if (Math.abs(b - a) < 0.05) continue;
      const t = (s - a) / (b - a);
      if (t < -0.02 || t > 1.02) continue;
      const inner = A[1] + (B[1] - A[1]) * t, outer = D[1] + (C[1] - D[1]) * t;
      top = Math.min(top, rake ? Math.min(inner, outer) - RAKE : outer - SOFFIT);
    }
    samples.push([1 - Math.abs(u) / hw, top - head]);
  }
  const room = (base: number) => Math.min(...samples.map(([k, c]) => (c - base) / Math.max(k, 0.05)));
  const flat = Math.min(...samples.map(([, c]) => c));
  if (room(g.gap + g.th) >= g.rise - 1e-6 && flat >= g.gap + g.th) return g;
  const th = Math.min(g.th, 0.12), gap = Math.max(JAMB, Math.min(g.gap, flat - th - 0.45)), rise = Math.min(g.rise, room(gap + th));
  if (rise >= LOW && flat >= gap + th) return { gap, th, rise };
  if (flat >= JAMB + THIN) { const t = Math.min(g.th, flat - JAMB); return { gap: Math.min(g.gap, flat - t), th: t, rise: 0 }; }
  return null;
}
