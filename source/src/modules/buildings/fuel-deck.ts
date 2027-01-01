import { PIN, bandsOf } from '../world/fuel/look.ts';
import { place, type Station } from '../world/fuel/plan.ts';
import { SURF, at, shade, type MeshBuf } from './mesh.ts';
import type { Model } from './model.ts';
import { edgesOf } from './poly.ts';
import { canopyRoof, ceiling } from './storefronts/canopy-roof.ts';
import { bareCuts, fuelLettering } from './storefronts/fuel-lettering.ts';

export function fuelDeck(model: Model, s: Station, b: MeshBuf, lod: number) {
  const r = model.poly[0], { under: y0, top: y1, look } = s, { stripe, field } = bandsOf(look, y1 - y0);
  const edges = edgesOf(r);
  for (const e of edges) {
    const band = (c: number, a: number, z: number) => b.paint({ c, s: SURF.plain }).wall(e, 0, e.len, y0 + a, y0 + z, 0, a);
    const D = y1 - y0, run = (c: number, a: number, z: number) => { if (z - a > 1e-3) band(c, a, z); };
    if (!stripe) { band(look.fascia, 0, D); continue; }
    b.cuts = bareCuts(s, e);
    const pin = look.pinline !== undefined && look.stripeAt !== 'middle' ? PIN : 0;
    const a = look.stripeAt === 'top' ? stripe[0] - pin : stripe[0], z = look.stripeAt === 'bottom' ? stripe[1] + pin : stripe[1];
    run(look.fascia, 0, a); run(look.pinline ?? 0, a, stripe[0]); run(look.stripe, stripe[0], stripe[1]); run(look.pinline ?? 0, stripe[1], z); run(look.fascia, z, D);
    b.cuts = null;
  }
  fuelLettering(s, edges, b, lod);
  ceiling(b, look.underside).cap(model.poly, y0, true);
  canopyRoof(model, s, b, lod);
  if (lod >= 2) {
    b.paint({ c: look.column, s: SURF.plain });
    for (const i of s.islands) for (const c of i.columns) { const [x, z] = place(i, 0, c); b.box(x, model.base - 0.5, z, 0.5, y0 - model.base + 0.5, 0.5, 1, 0, 3); }
    return;
  }
  b.paint({ c: shade(look.fascia, 0.72), s: SURF.plain });
  b.sweep(r, [[0, y1 - 0.06], [0.03, y1 - 0.055], [0.03, y1], [-0.12, y1]]);
  if (lod > 0) return;
  b.paint({ c: shade(look.fascia, 0.86), s: SURF.plain });
  for (const e of edges) {
    const n = Math.round(e.len / 3);
    for (let i = 1; i < n; i++) { const u = (e.len * i) / n; b.wall(e, u - 0.008, u + 0.008, y0 + field[0], y1 - 0.06, 0, 0, 0.004); }
  }
  const e = edges.reduce((p, q) => (q.len > p.len ? q : p)), deep = Math.max(...r.map(([x, z]) => -((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz)));
  if (r.length > 6) return;
  ceiling(b, shade(look.underside, 0.82));
  for (let u = 0.6; u < e.len - 0.3; u += 0.6) b.faceTo([at(e, u, y0 - 0.006, -0.05), at(e, u + 0.02, y0 - 0.006, -0.05), at(e, u + 0.02, y0 - 0.006, 0.05 - deep), at(e, u, y0 - 0.006, 0.05 - deep)], 0, -1, 0);
}

export function fuelDeckShell(model: Model, s: Station, b: MeshBuf) {
  b.prism(model.poly[0], s.under, s.top);
  b.cap(model.poly, s.under, true);
}
