import { type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

function build(k: MassSite) {
  const door = D.mainDoor(k); const front = D.frontWall(k);
  if (k.mass.part === 1 && !k.col) {
    const y = k.mass.y1; k.m.paint(k.detail.style.roof);
    for (const x of [993.55, 998.5]) k.m.faceTo([[x, y, 548.1], [x, y, 544.4], [996.0, y + 1.8, 544.4], [996.0, y + 1.8, 548.1]], 0, 1, 0);
  }
  if (!D.porch(k, door, { width: 10.4, depth: 2.3, posts: 'square', roof: 'hip', spacing: 3.4, rail: 'bars' })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing', transom: 0.3 });
  D.head(k, D.windows(k, front), { kind: 'cap' });
}

export default {
  id: 'osm:way/897350674',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
