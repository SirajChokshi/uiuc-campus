import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const BEAM: Surf = { c: 0x8d8c88, s: SURF.concrete }, SOFFIT: Surf = { c: 0x9a9893, s: SURF.concrete };
const LAMP: Surf = { c: 0xfff1d6, s: SURF.lamp };
const GUARD: Surf = { c: 0xc9a227, s: SURF.plain }, STOP: Surf = { c: 0xa9a69e, s: SURF.concrete };
const WALL_Z = -955;

function parking(k: MassSite) {
  const m = k.m, y = k.mass.y0, near = k.lod === 0;
  if (k.lod > 1) return;
  const quad = (c: Surf, x0: number, z0: number, x1: number, z1: number, h: number, up: number) =>
    m.paint(c).faceTo([[x0, h, z0], [x1, h, z0], [x1, h, z1], [x0, h, z1]] as P3[], 0, up, 0);
  quad(SOFFIT, -777.5, WALL_Z, -714.4, -943.5, y - 0.03, -1);
  quad(SOFFIT, -729.8, -943.5, -714.4, -939.0, y - 0.03, -1);
  quad(SOFFIT, -777.5, -943.5, -766.3, -930.2, y - 0.03, -1);
  m.paint(BEAM);
  for (const x of [-760.15, -752.05, -743.95, -735.85]) m.box(x, y - 0.45, -949.3, 0.5, 0.45, 11.4, 1, 0, 2);
  m.box(-722.1, y - 0.45, -945.8, 14.6, 0.45, 0.5, 1, 0, 2);
  m.box(-722.0, y - 0.45, -939.5, 14.6, 0.45, 0.5, 1, 0, 2);
  m.box(-714.75, y - 0.5, -947.1, 0.6, 0.5, 15.8, 1, 0, 2);
  m.paint(LAMP);
  for (let x = -764; x < -716; x += 8.1) for (const z of [-951.5, -946.5]) m.box(x, y - 0.14, z, 1.3, 0.11, 0.3, 1, 0, 2);
  m.box(-719, y - 0.14, -942.8, 1.3, 0.11, 0.3, 1, 0, 2);
  if (!near) return;
  const g = (x: number, z: number) => k.groundY(x, z) + 0.14;
  for (let i = 0; i <= 10; i++) {
    const x = -762.85 + i * 2.7;
    if (i < 10) m.paint(STOP).box(x + 1.35, g(x + 1.35, WALL_Z + 1) - 0.1, WALL_Z + 1, 1.7, 0.2, 0.2);
  }
  for (let i = 0; i <= 3; i++) {
    const x = -724.7 + i * 2.7;
    if (i < 3) m.paint(STOP).box(x + 1.35, g(x + 1.35, -940.8) - 0.1, -940.8, 1.7, 0.2, 0.2);
  }
  m.paint(GUARD);
  for (const [x, z] of [[-714.83, -945.8], [-714.77, -939.6], [-735.85, -943.9]]) { const b = k.groundY(x, z); m.box(x, b - 0.2, z, 0.76, 1.3, 0.76); }
}

export default {
  id: 'osm:way/911416469',
  keepCorrections: true,
  draw(k) { if (k.mass.part === 0) parking(k); },
} satisfies Site;
