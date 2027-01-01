import { SURF, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const STONE: Surf = { s: SURF.dressed, c: 0xc4bba8 };
const BODY: Surf = { s: SURF.metal, c: 0x8e9294 };
const LID: Surf = { s: SURF.metal, c: 0x9da1a2 };
const GRILLE: Surf = { s: SURF.louver, c: 0x5c6063 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2c2e };
const CURB: Surf = { s: SURF.membrane, c: 0x2e2f31 };

type Box = [x0: number, z0: number, x1: number, z1: number];

function slab(k: MassSite, f: Surf, [x0, z0, x1, z1]: Box, y: number, h: number, open = 1) {
  k.m.paint(f).box((x0 + x1) / 2, y, (z0 + z1) / 2, x1 - x0, h, z1 - z0, 1, 0, open);
}
const grow = ([x0, z0, x1, z1]: Box, g: number): Box => [x0 - g, z0 - g, x1 + g, z1 + g];

function handler(k: MassSite, b: Box, y: number, h: number, fans = 0) {
  if (k.lod === 2) { slab(k, BODY, b, y, h); return; }
  const [x0, z0, x1, z1] = b;
  slab(k, CURB, grow(b, -0.1), y - 0.05, 0.35, 3);
  slab(k, BODY, b, y + 0.3, h - 0.3);
  if (k.lod === 0) {
    slab(k, LID, grow(b, 0.04), y + h - 0.06, 0.08, 0);
    const len = x1 - x0, n = Math.max(1, Math.round(len / 2.2));
    for (let i = 0; i < n; i++) {
      const a = x0 + (len * i) / n + 0.3, c = x0 + (len * (i + 1)) / n - 0.3;
      slab(k, GRILLE, [a, z0 - 0.03, c, z1 + 0.03], y + 0.6, Math.min(1.1, h - 1.0), 3);
    }
  }
  for (let i = 0; i < fans; i++) {
    const x = x1 - 0.8, z = z0 + ((z1 - z0) * (i + 0.5)) / fans;
    k.m.paint(DARK).cyl(x, y + h, z, 0.45, 0.45, 0.08, k.lod ? 6 : 12);
  }
}

function condenser(k: MassSite, x: number, z: number, y: number) {
  const b: Box = [x - 0.6, z - 0.6, x + 0.6, z + 0.6];
  if (k.lod === 2) return;
  slab(k, k.lod ? BODY : GRILLE, b, y + 0.15, 1.0);
  if (k.lod === 0) {
    slab(k, LID, grow(b, 0.03), y + 1.15, 0.06);
    slab(k, DARK, [x - 0.7, z - 0.45, x + 0.7, z + 0.45], y, 0.15, 3);
    k.m.paint(DARK).cyl(x, y + 1.2, z, 0.42, 0.42, 0.05, 12);
  }
}

function fan(k: MassSite, x: number, z: number, y: number) {
  if (k.lod === 2) return;
  if (k.lod === 1) { k.m.paint(LID).box(x, y, z, 0.7, 0.8, 0.7); return; }
  slab(k, CURB, [x - 0.4, z - 0.4, x + 0.4, z + 0.4], y, 0.35);
  k.m.paint(BODY).cyl(x, y + 0.35, z, 0.28, 0.28, 0.3, 10, false);
  k.m.paint(LID).cyl(x, y + 0.65, z, 0.3, 0.45, 0.3, 10);
}

function duct(k: MassSite, b: Box, y: number) {
  if (k.lod === 2) return;
  slab(k, LID, b, y + 0.25, 0.7, k.lod ? 1 : 0);
  if (k.lod) return;
  const [x0, z0, x1, z1] = b, alongX = x1 - x0 > z1 - z0, len = alongX ? x1 - x0 : z1 - z0, n = Math.max(1, Math.round(len / 1.8));
  for (let i = 0; i < n; i++) {
    const t = (len * (i + 0.5)) / n;
    slab(k, DARK, alongX ? [x0 + t - 0.1, z0, x0 + t + 0.1, z1] : [x0, z0 + t - 0.1, x1, z0 + t + 0.1], y, 0.25, 3);
  }
}

function plant(k: MassSite) {
  const y = k.mass.y1;
  handler(k, [579.8, 345.2, 586.6, 347.6], y, 2.3);
  handler(k, [586.8, 345.3, 589.6, 347.2], y, 1.8, 1);
  duct(k, [580.6, 347.6, 585.4, 348.6], y);
  handler(k, [591.4, 343.8, 594.8, 346.1], y, 1.5, 2);
  handler(k, [578.6, 361.0, 590.0, 363.1], y, 2.2);
  handler(k, [583.8, 359.6, 588.6, 361.0], y, 2.2);
  for (const [x, z] of [[582.5, 350.3], [585.0, 350.3], [582.5, 351.6], [585.0, 351.6], [583.7, 357.4], [583.7, 358.7], [585.2, 338.0]]) fan(k, x, z, y);
  for (const [x, z] of [[586.3, 368.2], [588.7, 368.2], [586.3, 370.7], [588.7, 370.7]]) condenser(k, x, z, y);
  if (k.lod < 2) {
    for (const [x0, x1] of [[579.6, 581.4], [586.2, 587.8]]) slab(k, BODY, [x0, 353.0, x1, 353.8], y, 0.5);
    slab(k, BODY, [573.8, 354.6, 575.2, 356.6], y, 0.6);
  }
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  if (!k.col) plant(k);
  const walls = D.outerWalls(k);
  const wins = D.windows(k, walls, { all: true });
  D.sill(k, wins, { kind: 'stone', h: 0.14, d: 0.12, ext: 0.08, color: STONE });
  D.head(k, wins, { kind: 'stone', h: 0.2, d: 0.06, ext: 0.08, color: STONE });
  for (const d of k.doors) if (d.leaf === 'glass') D.entrance(k, d, { kind: 'modern', head: 'plain', width: 0.14, d: 0.12, color: STONE });
}

export default {
  id: 'osm:way/1374194691',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw: build,
  collide: build,
} satisfies Site;
