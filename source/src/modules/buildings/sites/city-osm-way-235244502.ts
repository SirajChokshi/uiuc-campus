import { SURF, at, type Edge, type MassSite, type Site, type Surf, type Wall } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const WHITE = sf(SURF.plain, 0xe9e8e3), GALV = sf(SURF.plain, 0xa3a8ab), DARK = sf(SURF.plain, 0x34373a), STEEL = sf(SURF.plain, 0x80858a);
const ground = (k: MassSite, e: Edge, s: number) => { const p = at(e, s, 0, 0.5); return k.groundY(p[0], p[2]); };
function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d = 0.04) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else k.m.wall(e, s0, s1, y0, y1, 0, 0, d + 0.04);
}
function vent(k: MassSite, x: number, z: number) {
  if (k.lod === 2) return;
  const y = k.detail.roof.heightAt(x, z), n = k.lod ? 5 : 10;
  k.m.paint(GALV).cyl(x, y - 0.3, z, 0.26, 0.26, 0.75, n, false);
  k.m.cyl(x, y + 0.45, z, 0.45, 0.06, 0.28, n, false);
  if (!k.lod) k.m.paint(DARK).cyl(x, y + 0.33, z, 0.28, 0.28, 0.12, n, false);
}
function corners(k: MassSite, w: Wall, c: Surf = WHITE) {
  if (k.lod) return;
  const e = w.e, y = k.mass.y1;
  k.m.paint(c);
  for (const r of w.runs) {
    if (r.hide > y - 1) continue;
    if (r.s0 < 0.05) k.m.relief(e, 0, 0.14, k.mass.foot - 0.3, y, 0.03);
    if (r.s1 > e.len - 0.05) k.m.relief(e, e.len - 0.14, e.len, k.mass.foot - 0.3, y, 0.03);
  }
}

export default {
  id: 'osm:way/235244502',
  draw(k) {
    const m = k.m, top = k.mass.y1;
    for (const w of k.detail.walls) {
      const e = w.e;
      corners(k, w);
      const o = k.doors.find((d) => d.wall === w && d.w > 3);
      if (o) {
        const y = o.ground + o.rise, s0 = o.s - o.w / 2, s1 = o.s + o.w / 2, h = y + o.h;
        m.paint(WHITE);
        strip(k, e, s0 - 0.15, s1 + 0.15, h, h + 0.2, 0.12);
        if (k.lod < 2) {
          for (const s of [s0 - 0.08, s1 + 0.08]) strip(k, e, s - 0.08, s + 0.08, y - 0.3, h, 0.1);
          m.paint(STEEL); strip(k, e, 0.3, e.len - 0.3, h + 0.25, h + 0.37, 0.14);
        }
      }
      if (Math.abs(e.nz) > 0.9 && k.lod < 2) {
        m.paint(sf(SURF.louver, 0x8d9092)); strip(k, e, e.len / 2 - 0.5, e.len / 2 + 0.5, top + 0.15, top + 0.65, 0.05);
      }
      if (k.lod === 0 && Math.abs(e.nx) > 0.9) {
        m.paint(sf(SURF.plain, 0xc4c6c3));
        for (let s = 2.48; s < e.len - 1; s += 2.48) m.relief(e, s - 0.05, s + 0.05, k.mass.foot - 0.3, top, 0.04, true);
        m.paint(WHITE).relief(e, 0, e.len, k.model.base + 0.9, k.model.base + 1.0, 0.05);
      }
    }
  },
} satisfies Site;
