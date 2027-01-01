import { mixc, type MassSite, type Model, type Site, type Surf, type Wall } from './_api.ts';

interface Slot { s0: number; s1: number; y0: number; y1: number; depth: number; surf: Surf }
const slots = new WeakMap<Wall, Slot[]>();

function take(_city: unknown, model: Model) {
  for (const d of model.detail ?? []) for (const w of d.walls) {
    const fit = w.fit;
    if (!fit?.bands.length) continue;
    const thin = (b: Slot) => b.y1 - b.y0 < 0.12 && b.s1 - b.s0 < 1.5;
    const mine = fit.bands.filter(thin);
    if (!mine.length) continue;
    fit.bands = fit.bands.filter((b) => !thin(b));
    slots.set(w, mine.sort((a, b) => a.s0 - b.s0 || a.y0 - b.y0));
  }
}

function vents(k: MassSite) {
  if (k.lod === 2) return;
  const { m } = k, y = k.mass.y0;
  for (const w of k.detail.walls) {
    const list = slots.get(w);
    if (!list) continue;
    const e = w.e;
    for (let i = 0; i < list.length; i++) {
      const b = list[i];
      if (k.lod === 0) { m.paint(b.surf, 0, k.gr).wall(e, b.s0, b.s1, b.y0, b.y1, b.s0, b.y0 - y, b.depth); continue; }
      let j = i;
      while (j + 1 < list.length && Math.abs(list[j + 1].s0 - b.s0) < 0.01) j++;
      const top = list[j].y1, fill = list.slice(i, j + 1).reduce((a, q) => a + q.y1 - q.y0, 0) / (top - b.y0);
      const coat = w.fit?.cuts.findLast((c) => c.coat && c.s0 <= b.s0 && c.s1 >= b.s1 && c.y0 <= b.y0 && c.y1 >= top)?.coat ?? w.style.wall;
      m.paint({ s: b.surf.s, c: mixc(coat.c, b.surf.c, Math.min(1, fill + 0.1)) }, 0, k.gr).wall(e, b.s0, b.s1, b.y0, top, b.s0, b.y0 - y, 0.04);
      i = j;
    }
  }
}

export default { id: 'osm:way/284559548', keepCorrections: true, arrange: take, draw: vents } satisfies Site;
