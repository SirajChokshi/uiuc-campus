import { SURF, at, pt2, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = 0xf1efe9, DEPTH = 2.3, WALK = 6.5;

function build(k: MassSite) {
  if (k.mass.kind !== 'main') return;
  const door = D.mainDoor(k);
  if (!door) return;
  if (!D.porch(k, door, { s0: 0.15, s1: 6.75, depth: DEPTH, height: 2.45, roof: 'hip', rise: 0.55, posts: 'square', spacing: 4, rail: 'picket', stair: 1.7, color: WHITE })) D.stoop(k, door);
  D.entrance(k, door, { kind: 'casing', width: 0.12, color: WHITE });
  if (k.col || k.lod > 1) return;
  const e = door.wall.e, n = k.lod ? 1 : 3, from = DEPTH + 0.3;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, door.s + s, o); return at(e, door.s + s, k.groundY(x, z) + 0.05, o); };
  k.m.paint({ s: SURF.concrete, c: 0xaaa59b });
  for (let i = 0; i < n; i++) {
    const a = from + ((WALK - from) * i) / n, b = from + ((WALK - from) * (i + 1)) / n;
    k.m.faceTo([P(-0.7, a), P(0.7, a), P(0.7, b), P(-0.7, b)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/904628567',
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main' });
    for (const d of model.doors ?? []) if (d.main) d.rise = model.base + 0.45 - d.ground;
  },
  draw: build,
  collide: build,
} satisfies Site;
