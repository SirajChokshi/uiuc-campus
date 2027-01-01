import type { Station } from '../fuel/plan.ts';
import { capOf, type Kit, type V } from '../infra/kit.ts';
import { area } from '../util.ts';
import { LINING, PRIMER, girdersOf, sinkOf } from './canopy-frame.ts';

export function ownCanopy(k: Kit, s: Station) {
  const r = s.roof, y = s.top - sinkOf(s), turn = area(r) > 0 ? 1 : -1;
  for (const t of capOf(r)) {
    const at = (h: number) => t.map((i) => [r[i][0], h, r[i][1]]) as [V, V, V];
    k.paint('matte', s.look.underside, 1, 0).tri(...at(s.under), [0, -1, 0]);
    k.paint('matte', 0xb8bbc0, 1, 0.2).tri(...at(y), [0, 1, 0]);
  }
  k.paint('painted', LINING, 1, 0.1);
  r.forEach(([x, z], i) => {
    const [u, v] = r[(i + 1) % r.length];
    k.faceTo([x, y, z], [u, y, v], [u, s.top, v], [x, s.top, z], -(v - z) * turn, 0, (u - x) * turn);
  });
  k.paint('painted', PRIMER, 1, 0.1);
  for (const g of girdersOf(s)) k.strut([g.a[0], y + g.h / 2, g.a[1]], [g.b[0], y + g.h / 2, g.b[1]], g.w, g.h);
}
