import { SURF, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WOOD = { c: 0x7c6c50, s: SURF.wood };
const RAIL = { c: 0x85745a, s: SURF.wood };

function build(k: MassSite) {
  D.stoop(k, D.mainDoor(k), { width: 1.9, landing: 1.0, rails: 'both', rail: 'picket', railColor: RAIL, color: WOOD, nosing: true, replaceRails: true });
}

export default {
  id: 'osm:way/904629473',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw: build,
  collide: build,
} satisfies Site;
