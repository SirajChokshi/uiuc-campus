import { SURF, at, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const BRICK: Surf = { s: SURF.brick, c: 0x8a4a3a };
const CAP: Surf = { s: SURF.concrete, c: 0xc9c4b8 };

function piers(k: MassSite) {
  const o = D.mainDoor(k), K = o?.cols;
  if (!o || o.kind !== 'porch' || !K || (k.lod > 1 && !k.col)) return;
  const e = o.wall.e, y = o.ground + o.rise, h = Math.max(0.22, K.r + 0.1);
  for (const s of K.at) {
    if (Math.abs(s - o.s) < o.w / 2 + h) continue;
    k.m.paint(BRICK).ebox(e, s - h, s + h, y, y + 0.85, K.out - h, K.out + h, 3);
    if (k.lod === 0 && !k.col) k.m.paint(CAP).ebox(e, s - h - 0.04, s + h + 0.04, y + 0.85, y + 0.93, K.out - h - 0.04, K.out + h + 0.04);
  }
  if (k.lod || k.col || o.rise <= 0.3) return;
  const a = Math.max(0, K.at[0] - K.r - 0.1) + 0.15, b = Math.min(e.len, K.at[K.at.length - 1] + K.r + 0.1) - 0.15, r = o.depth - 0.15, g = o.w / 2 + 0.45;
  k.m.paint(K.surf);
  for (const [s0, s1] of [[a, o.s - g], [o.s + g, b]]) for (let t = 0.425; t < s1 - s0; t += 0.35) {
    const s = s0 + t, q = [at(e, s - 0.022, y + 0.15, r), at(e, s + 0.022, y + 0.15, r), at(e, s + 0.022, y + 0.9, r), at(e, s - 0.022, y + 0.9, r)];
    k.m.faceTo(q, e.nx, 0, e.nz); k.m.faceTo(q, -e.nx, 0, -e.nz);
  }
}

function build(k: MassSite) {
  const door = D.mainDoor(k), front = D.frontWall(k);
  piers(k);
  D.entrance(k, door, { kind: 'casing' });
  D.eaves(k, D.outerWalls(k), { brackets: 'rafter', pitch: 1.2 });
  D.surround(k, D.windows(k, front), { head: 'cap', casing: 0.13, apron: true });
  D.surround(k, D.windows(k, D.outerWalls(k).filter((w) => w !== front)), { head: false, casing: false });
}

export default {
  id: 'osm:way/556890519',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw: build,
  collide: build,
} satisfies Site;
