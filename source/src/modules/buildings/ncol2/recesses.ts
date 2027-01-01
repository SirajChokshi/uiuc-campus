import { inPolygon } from '../../../core/geo.ts';
import { pt2 } from '../mesh.ts';
import type { City, Mass, Model } from '../model.ts';
import type { Panel } from '../place.ts';

const DEEP = 0.45, WIDE = 1.2, HEAD = 2.1, LIP = 0.4;

const within = (q: Mass, x: number, z: number) => x >= q.box.minX && x <= q.box.maxX && z >= q.box.minZ && z <= q.box.maxZ && inPolygon(q.poly, x, z);
const flush = (a: Panel, b: Panel) => Math.abs(a.depth - b.depth) < 0.05 && Math.abs(a.s0 - b.s0) < 0.05 && Math.abs(a.s1 - b.s1) < 0.05;

export function openRecesses(city: City, m: Model) {
  if (!m.b.panels || !m.detail) return;
  m.detail.forEach((d, i) => {
    const q = m.masses[i];
    if (!q.grounded || d.style.arch === 'parking' || d.style.arch === 'canopy') return;
    for (const w of d.walls) {
      const all = w.fit?.panels;
      if (!all?.length || w.arc) continue;
      for (const p of all) {
        if (p.entered || p.loft || p.depth > -DEEP + 1e-6 || p.s1 - p.s0 < WIDE || p.y0 > q.y0 + 0.01) continue;
        const tiers = [p];
        for (;;) {
          const up = all.find((o) => !tiers.includes(o) && !o.loft && flush(o, p) && Math.abs(o.y0 - tiers[tiers.length - 1].y1) < 0.05);
          if (!up) break;
          tiers.push(up);
        }
        const top = tiers[tiers.length - 1].y1;
        if (w.runs.some((r) => r.hide > q.y0 + 0.5 && r.s1 > p.s0 + 0.1 && r.s0 < p.s1 - 0.1)) continue;
        if (m.doors?.some((o) => o.wall === w && !o.seat && o.s + o.w / 2 > p.s0 && o.s - o.w / 2 < p.s1 && o.ground < top)) continue;
        const mid = pt2(w.e, (p.s0 + p.s1) / 2);
        const others = city.near(mid[0], mid[1], (p.s1 - p.s0) / 2 + 2).flatMap((o) => o.masses).filter((o) => o !== q && o.kind !== 'porch' && o.y0 < q.y0 + HEAD && o.y1 > q.y0 + 0.5);
        const n = Math.max(2, Math.ceil((p.s1 - p.s0) / 1));
        let ok = true;
        for (let k = 0; k <= n && ok; k++) {
          const s = p.s0 + 0.2 + ((p.s1 - p.s0 - 0.4) * k) / n;
          const g = city.groundY(...pt2(w.e, s, 0.3));
          if (p.y0 - g > LIP || top - Math.max(g, p.y0) < HEAD) ok = false;
          for (const o of [p.depth + 0.1, p.depth / 2, -0.1, 0.5]) {
            const [x, z] = pt2(w.e, s, o);
            if ((o < 0 && !within(q, x, z)) || others.some((b) => within(b, x, z))) ok = false;
          }
        }
        if (ok) for (const t of tiers) t.entered = true;
      }
    }
  });
}
