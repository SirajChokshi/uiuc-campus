import { SURF, at, shade, type Door, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TRIM: Surf = { s: SURF.plain, c: 0xefece4 };
const IRON: Surf = { s: SURF.metal, c: 0x26272a };

function leaf(k: MassSite, d: Door) {
  const e = d.wall.e, y = d.ground + d.rise, a = d.s - d.w / 2, b = d.s + d.w / 2, h = d.h, o = 0.105, f = 0.13;
  k.m.paint({ s: SURF.plain, c: shade(d.color, 0.78) }).wall(e, a, b, y, y + h, 0, 0, o);
  if (k.lod > 0) return;
  k.m.paint({ s: SURF.plain, c: d.color });
  const r = (s0: number, s1: number, y0: number, y1: number) => k.m.ebox(e, s0, s1, y + y0, y + y1, o, f);
  r(a, a + 0.13, 0, h); r(b - 0.13, b, 0, h);
  for (const [y0, y1] of [[0, 0.22], [0.88, 1.08], [h - 0.14, h]]) r(a + 0.13, b - 0.13, y0, y1);
  r(d.s - 0.06, d.s + 0.06, 0.22, 0.88); r(d.s - 0.06, d.s + 0.06, 1.08, h - 0.14);
  k.m.paint({ s: SURF.metal, c: 0xb8964e }).box(...at(e, b - 0.08, y + 0.95, f + 0.03), 0.06, 0.06, 0.06, e.tx, e.tz, 0);
}

function hood(k: MassSite, d: Door) {
  const e = d.wall.e, hw = d.w / 2 + 0.25, deep = 0.95, t = 0.07;
  const hi = Math.min(d.ground + d.rise + d.h + 0.3, k.top - 0.42), lo = hi - 0.16;
  const a = d.s - hw, b = d.s + hw;
  const q = (up: number) => [at(e, a, hi + up, 0), at(e, b, hi + up, 0), at(e, b, lo + up, deep), at(e, a, lo + up, deep)];
  k.m.paint(k.detail.style.roof).faceTo(q(t), e.nx * 0.3, 1, e.nz * 0.3);
  k.m.paint(TRIM).faceTo([at(e, a, lo, deep), at(e, b, lo, deep), at(e, b, lo + t, deep), at(e, a, lo + t, deep)], e.nx, 0, e.nz);
  if (k.lod === 2) return;
  k.m.faceTo(q(0), 0, -1, 0);
  for (const [s, g] of [[a, -1], [b, 1]]) k.m.faceTo([at(e, s, hi, 0), at(e, s, lo, deep), at(e, s, lo + t, deep), at(e, s, hi + t, 0)], e.tx * g, 0, e.tz * g);
  for (const s of [a + 0.07, b - 0.07]) {
    const under = (o: number) => hi + ((lo - hi) * o) / deep - 0.04;
    k.m.beam(at(e, s, under(0.04), 0.04), at(e, s, under(0.7), 0.7), 0.08);
    k.m.beam(at(e, s, lo - 0.6, 0.04), at(e, s, under(0.04), 0.04), 0.08);
    k.m.beam(at(e, s, lo - 0.52, 0.06), at(e, s, under(0.6), 0.6), 0.07);
  }
}

function lantern(k: MassSite, d: Door) {
  const e = d.wall.e, s = d.s + d.w / 2 + 0.45, y = d.ground + d.rise + 1.8;
  k.m.paint(IRON).ebox(e, s - 0.07, s + 0.07, y + 0.02, y + 0.3, 0, 0.05);
  k.m.ebox(e, s - 0.1, s + 0.1, y - 0.04, y + 0.01, 0.03, 0.24);
  for (const u of [-0.085, 0.085]) for (const o of [0.05, 0.225]) k.m.ebox(e, s + u - 0.012, s + u + 0.012, y, y + 0.3, o - 0.012, o + 0.012, 3);
  k.m.ebox(e, s - 0.008, s + 0.008, y, y + 0.3, 0.22, 0.235, 3);
  const [x, , z] = at(e, s, 0, 0.135);
  k.m.cyl(x, y + 0.36, z, 0.17, 0.02, 0.12, 4);
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  D.stoop(k, d, { width: 1.8, landing: 1.0, rails: 'none' });
  if (k.col) return;
  hood(k, d);
  if (k.lod === 2) return;
  leaf(k, d);
  if (k.lod === 0) lantern(k, d);
  D.surround(k, D.windows(k, d.wall), { casing: { width: 0.1, d: 0.04 }, sill: 'wood', head: false, color: TRIM });
}

export default {
  id: 'osm:way/898593794',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw: build,
  collide: build,
} satisfies Site;
