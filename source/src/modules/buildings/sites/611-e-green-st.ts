
import { site } from '../realism/mf-site-kit.ts';
import { front } from './_611-e-green-st-front.ts';
import { cutDoors, rear, roof, wearRear } from './_611-e-green-st-rear.ts';
import { frontWear, west } from './_611-e-green-st-sides.ts';

export default site({
  id: 'osm:way/265508797',
  far: true,
  arrange(city, model) {
    for (const d of model.detail ?? []) for (const w of d.walls) for (const p of w.fit?.panels ?? []) {
      if (p.win && p.depth < 0) { p.win = { ...p.win, h: p.win.floorH, sill: 0 }; p.id = city.addStyle(p.win); }
    }
    cutDoors(model);
  },
  draw: wearRear,
  build(k) {
    if (k.raw.col) { rear(k); return; }
    const w = k.wall('front');
    if (!w) return;
    frontWear(k.raw, w);
    front(k, w);
    if (k.lod === 2) return;
    const side = k.wall('W');
    if (side) west(k.raw, side, k.masses[0].finish);
    rear(k);
    roof(k, w);
  },
});
