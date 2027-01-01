
import type { Station } from '../../world/fuel/plan.ts';
import { LINING, PRIMER, RIM, girdersOf, sinkOf } from '../../world/storefronts/canopy-frame.ts';
import { SURF, shade, type MeshBuf, type P3 } from '../mesh.ts';
import type { Model } from '../model.ts';
import { CEILING_TAG } from './canopy-tag.ts';

export const ceiling = (b: MeshBuf, c: number) => b.paint({ c, s: SURF.plain }, CEILING_TAG);

export function canopyRoof(model: Model, s: Station, b: MeshBuf, lod: number) {
  const roof = model.detail![0].style.roof, r = model.poly[0];
  if (lod >= 2) { b.paint(roof).cap(model.poly, s.top); return; }
  const y = s.top - sinkOf(s);
  b.paint({ c: shade(roof.c, 0.92), s: roof.s }).cap(model.poly, y);
  b.paint({ c: LINING, s: SURF.plain }).sweep(r, [[-RIM, s.top], [-RIM, y]]);
  if (lod === 0) b.paint({ c: shade(LINING, 0.7), s: SURF.plain }).sweep(r, [[-RIM - 0.01, y + 0.14], [-RIM - 0.01, y]]);

  for (const g of girdersOf(s, r)) {
    const dx = g.b[0] - g.a[0], dz = g.b[1] - g.a[1], len = Math.hypot(dx, dz), ux = dx / len, uz = dz / len;
    const cx = (g.a[0] + g.b[0]) / 2, cz = (g.a[1] + g.b[1]) / 2;
    if (lod > 0) { b.paint({ c: PRIMER, s: SURF.plain }).box(cx, y, cz, len, g.h, g.w, ux, uz); continue; }
    const t = 0.045;
    b.paint({ c: shade(PRIMER, 0.78), s: SURF.plain }).box(cx, y + t, cz, len, g.h - 2 * t, 0.06, ux, uz, 3);
    b.paint({ c: PRIMER, s: SURF.plain });
    b.box(cx, y, cz, len, t, g.w, ux, uz);
    b.box(cx, y + g.h - t, cz, len, t, g.w, ux, uz, 0);
    if (!g.main) continue;
    const n = Math.max(2, Math.round(len / 2.4));
    b.paint({ c: shade(PRIMER, 0.9), s: SURF.plain });
    for (let i = 1; i < n; i++) {
      const k = (len * i) / n;
      b.box(g.a[0] + ux * k, y + t, g.a[1] + uz * k, 0.03, g.h - 2 * t, g.w - 0.04, ux, uz, 3);
    }
    const side = (p: [number, number], o: number): P3 => [p[0] - uz * o, y + 0.008, p[1] + ux * o], o = g.w / 2 + 0.12;
    b.paint({ c: shade(roof.c, 0.72), s: roof.s }).faceTo([side(g.a, -o), side(g.b, -o), side(g.b, o), side(g.a, o)], 0, 1, 0);
  }
}
