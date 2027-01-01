import { type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xecebe6;
function build(k: MassSite) {
  const part = k.mass.part;
  D.budget(k, [1600, 200, 60]);
  if (part === 3) {
    const d = D.mainDoor(k);
    if (d) {
      const p = D.porch(k, d, { width: 2.8, depth: 1.6, roof: 'hip', rise: 0.4, posts: 'square', rail: 'none', height: 2.4, stair: 1.8, color: WHITE });
      if (!p) D.stoop(k, d, { width: 2.2, landing: 1.2 });
      D.entrance(k, d, { kind: 'casing', color: WHITE });
    }
  }
  if (k.col || k.lod > 1) return;
  if (part === 2 || part === 3) {
    const w = D.outerWalls(k);
    D.cornice(k, w, { kind: 'classic', h: 0.5, d: 0.4, color: WHITE });
    D.course(k, w, { y: k.model.base + 3.0, h: 0.22, d: 0.08, color: WHITE });
  }
  if (part === 0 || part === 4) D.eaves(k, D.outerWalls(k), { frieze: 0.3, color: WHITE });
}

export default {
  id: 'osm:way/897350789',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', cornice: true, bands: true }); },
  draw: build,
  collide: build,
} satisfies Site;
