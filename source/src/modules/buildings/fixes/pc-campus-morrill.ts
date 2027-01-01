
import { SURF } from '../mesh.ts';
import type { Look, MassSite } from './pc-campus-site.ts';
import { Pen, baseUnder, plain } from './pc-campus-kit.ts';

export const MORRILL = 'osm:way/137759342';

function draw(k: MassSite) {
  if (k.lod > 1 || (k.lod === 1 && k.quality === 'low')) return;
  for (const w of k.detail.walls) for (const q of w.fit?.panels ?? []) {
    if (!q.win || !q.id) continue;
    const p = new Pen(k, w.e), over = k.model.masses.find((o) => !o.grounded && Math.abs(o.y0 - k.mass.y1) < 0.1 && Math.abs(o.box.minX - k.mass.box.minX) < 0.1);
    const top = over ? over.y1 - 0.4 : q.y1, metal = plain(q.win.frame, SURF.metal), step = k.lod ? 2 : 1, end = q.a + q.n * q.bw;
    p.paint(metal);
    for (let i = 0; i <= q.n; i += step) {
      const s = Math.min(end - 0.07, Math.max(q.a + 0.07, q.a + i * q.bw));
      p.rect(s - 0.07, s + 0.07, q.y0, top, 0.5);
      p.rim([s - 0.07, q.y0], [s - 0.07, top], 0, 0.5, -1, 0); p.rim([s + 0.07, q.y0], [s + 0.07, top], 0, 0.5, 1, 0);
    }
    if (over) p.block(q.a, end, top, over.y1 + 0.05, 0, 0.55, false);
  }
}

export const morrill: Look = {
  draw,
  arrange(_, m) { m.detail!.forEach((d, i) => { for (const w of d.walls) baseUnder(w.style.plinth, m.masses[i].y0, w); }); },
};
