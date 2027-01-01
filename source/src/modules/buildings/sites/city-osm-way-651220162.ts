import type { MassSite, Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  for (const d of k.doors) {
    D.stoop(k, d, { rails: 'none' });
    D.hood(k, d, { kind: 'gable', width: 2.2, depth: 1.1, y: D.entrance(k, d, { kind: 'casing', head: 'plain' }) ?? undefined, roof: 0x44474a });
  }
}

export default {
  id: 'osm:way/651220162',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all' }); },
  draw: build,
  collide: build,
} satisfies Site;
