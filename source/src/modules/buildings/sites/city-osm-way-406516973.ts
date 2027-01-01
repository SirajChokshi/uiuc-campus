import { SURF, at, edgeAB, type Door, type Edge, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xf2f0ea };
const DECK = { s: SURF.wood, c: 0x5f6e62 };
const SKIRT = { s: SURF.plain, c: 0x3f5a48 };
const ROOF = { s: SURF.membrane, c: 0x6c6e70 };

function returns(k: MassSite, e: Edge) {
  if (k.lod === 2) return;
  const b = k.m.paint(WHITE), y = k.mass.y1, s = e.len / 2, lite = k.lod > 0;
  b.relief(e, 0, s - 0.55, y - 0.3, y, 0.03, lite);
  b.relief(e, s + 0.55, e.len, y - 0.3, y, 0.03, lite);
  if (lite) return;
  b.ebox(e, -0.25, 0.8, y - 0.12, y + 0.04, 0, 0.28);
  b.ebox(e, e.len - 0.8, e.len + 0.25, y - 0.12, y + 0.04, 0, 0.28);
  const disc = (r: number, o: number) => b.faceTo(Array.from({ length: 12 }, (_, i) => at(e, s + r * Math.cos(i * Math.PI / 6), y + 1.85 + r * Math.sin(i * Math.PI / 6), o)), e.nx, 0, e.nz);
  disc(0.3, 0.03);
  b.paint({ s: SURF.glass, c: 0x3a444a }); disc(0.21, 0.045);
}

function front(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const e = d.wall.e, b = k.m, s = d.s, top = d.ground + d.rise, foot = d.ground - 0.5, ceil = top + 2.6;
  const a = s - 2.2, z = s + 2.2, out = 1.9, far = k.lod === 2 && !k.col;
  if (far) { b.paint(WHITE).wall(e, a - 0.05, z + 0.05, ceil, ceil + 0.4, 0, 0, out + 0.05); return; }
  b.paint(SKIRT).ebox(e, a, z, foot, top, 0, out, 1);
  b.paint(DECK).ebox(e, a - 0.02, z + 0.02, top - 0.05, top + 0.01, 0, out + 0.02, 1);
  b.paint(SKIRT);
  for (const i of [1, 2]) b.ebox(e, s - 1.4, s + 1.4, foot, top - (d.rise * i) / 3, out, out + 0.32 * i, 1);
  b.paint(WHITE);
  for (const p of [a + 0.18, z - 0.18]) {
    b.ebox(e, p - 0.13, p + 0.13, top, ceil, out - 0.31, out - 0.05, 3);
    if (k.lod === 0 && !k.col) {
      b.ebox(e, p - 0.16, p + 0.16, top, top + 0.28, out - 0.34, out - 0.02, 1);
      b.ebox(e, p - 0.16, p + 0.16, ceil - 0.14, ceil, out - 0.34, out - 0.02, 2);
    }
  }
  if (k.col) return;
  b.paint(WHITE).ebox(e, a - 0.05, z + 0.05, ceil, ceil + 0.3, 0, out + 0.05, 2);
  b.ebox(e, a - 0.13, z + 0.13, ceil + 0.28, ceil + 0.4, 0, out + 0.13, 2);
  b.paint(ROOF).faceTo([at(e, a - 0.13, ceil + 0.4, 0), at(e, z + 0.13, ceil + 0.4, 0), at(e, z + 0.13, ceil + 0.4, out + 0.13), at(e, a - 0.13, ceil + 0.4, out + 0.13)], 0, 1, 0);
}

const side = (d: Door) => !d.main && d.wall.e.nx > 0.9;

function porch(k: MassSite) {
  const d = k.doors.find(side);
  if (!d) return;
  const e = d.wall.e, top = d.ground + d.rise, foot = d.ground - 0.4, out = 2.0, len = 4.8;
  if (k.lod === 2 && !k.col) return;
  k.m.paint(SKIRT).ebox(e, 0, len, foot, top - 0.06, 0, out - 0.03, 3);
  k.m.paint(DECK).ebox(e, -0.03, len, top - 0.06, top, 0, out, 1);
  for (const i of [1, 2]) k.m.ebox(e, d.s - 0.7, d.s + 0.7, foot, top - (d.rise * i) / 3, out - 0.05, out + 0.3 * i, 1);
  const end = d.s - 0.95, o = out - 0.08, b = k.m.paint(WHITE);
  if (k.col) { b.ebox(e, 0, end, top, top + 0.75, o - 0.05, o); return; }
  if (k.lod > 0) { b.wall(e, 0, end, top + 0.1, top + 0.7, 0, 0, o); return; }
  for (const h of [0.15, 0.55]) b.ebox(e, 0, end, top + h, top + h + 0.07, o - 0.06, o - 0.02);
  for (let s = 0.05; s < end; s += 0.14) b.ebox(e, s, s + 0.08, top + 0.03, top + 0.75, o - 0.02, o, 1);
}

export default {
  id: 'osm:way/406516973',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', noSteps: 'all' }); },
  draw(k) {
    if (k.mass.part === 0) {
      front(k);
      returns(k, edgeAB([1067.6, -239], [1067.6, -244.6]));
      returns(k, edgeAB([1058.6, -244.6], [1058.6, -239]));
    } else if (k.mass.part === 1) {
      porch(k);
      if (k.lod === 2) return;
      k.m.paint(WHITE).ebox(edgeAB([1067.5, -234.2], [1067.5, -239]), 0, 4.8, k.model.base + 3.2, k.model.base + 3.37, -0.25, 0.02, 2);
    }
  },
  collide(k) { if (k.mass.part === 0) front(k); else if (k.mass.part === 1) porch(k); },
} satisfies Site;
