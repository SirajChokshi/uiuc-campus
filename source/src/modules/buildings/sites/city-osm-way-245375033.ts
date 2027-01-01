import { SURF, at, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const SIDING: Surf = { s: SURF.siding, c: 0x93a6b4 };
const CAP: Surf = { s: SURF.plain, c: 0x6f8292 };
const WALK: Surf = { s: SURF.concrete, c: 0xa8a59e };

function paving(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const n = k.lod ? 1 : Math.max(1, Math.ceil(Math.max(x1 - x0, z1 - z0) / 4)), along = z1 - z0 > x1 - x0;
  const q = (i: number, j: number): P3 => {
    const t = i / n, x = along ? (j ? x1 : x0) : x0 + (x1 - x0) * t, z = along ? z0 + (z1 - z0) * t : j ? z1 : z0;
    return [x, k.groundY(x, z) + 0.07, z];
  };
  k.m.paint(WALK);
  for (let i = 0; i < n; i++) k.m.faceTo([q(i, 0), q(i, 1), q(i + 1, 1), q(i + 1, 0)], 0, 1, 0);
}

function build(k: MassSite) {
  if (k.col || k.lod === 2) return;
  const walls = D.outerWalls(k);
  D.eaves(k, walls, { frieze: 0, color: 0xc9c8c0 });
  if (k.mass.part !== 0) return;
  paving(k, 1132.4, -483.9, 1136.6, -456.5);
  paving(k, 1128.8, -458.3, 1132.4, -456.5);
  const front = walls.find((w) => w.e.nz > 0.9);
  if (!front) return;
  D.surround(k, D.windows(k, front), { sill: 'brick', head: { kind: 'soldier', h: 0.2 }, casing: false });
  const e = front.e;
  for (const b of front.fit?.balconies ?? []) {
    const top = b.y + 1.3;
    k.m.paint(SIDING).ebox(e, b.s0, b.s1, b.y - 0.4, top, -0.2, 0.05);
    if (k.lod) continue;
    k.m.paint(CAP).ebox(e, b.s0, b.s1, top, top + 0.07, -0.24, 0.09);
    k.m.faceTo([at(e, b.s0, b.y - 0.08, 0.06), at(e, b.s1, b.y - 0.08, 0.06), at(e, b.s1, b.y, 0.06), at(e, b.s0, b.y, 0.06)], e.nx, 0, e.nz);
    k.m.paint({ s: SURF.plain, c: 0x2c3034 }).wall(e, b.s0, b.s1, b.y + 0.05, b.y + 0.17, 0, 0, 0.06);
  }
  if (k.lod) return;
  k.m.paint({ s: SURF.lamp, c: 0xfff4e0 });
  for (let i = 0; i < 3; i++) { const y = k.model.base + i * 3.2 + 2.05; k.m.ebox(e, 7.75, 8.0, y, y + 0.25, -1.8, -1.6); }
  k.signs.push({ text: '506', p: at(e, 1.6, k.model.base + 3.0, 0.04), nx: e.nx, nz: e.nz, w: 0.5, h: 0.3, fg: 0x222222, bg: 0xe6e2d6, serif: false, lit: false });
}

export default {
  id: 'osm:way/245375033',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw: build,
} satisfies Site;
