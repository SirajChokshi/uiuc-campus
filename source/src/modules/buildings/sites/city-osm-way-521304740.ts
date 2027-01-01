import { SURF, at, shade, type Edge, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const BRICK = paint(0xb9a184, SURF.brick3);
const FRAME = paint(0xcbb894);
const IRON = paint(0x2a2c2e, SURF.metal);
const METAL = 0x6e655c;
const STONE = paint(0x8f7a5c, SURF.block);

type Q = [number, number, number];
function quad(k: MassSite, e: Edge, q: Q[], n: Q) {
  k.m.faceTo(q.map(([s, y, o]) => at(e, s, y, o)), e.tx * n[0] + e.nx * n[2], n[1], e.tz * n[0] + e.nz * n[2]);
}

export default {
  id: 'osm:way/521304740',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSign: true }); },
  draw(k) {
    if (k.mass.part !== 0) return;
    const w = k.detail.walls.find((q) => q.e.nz > 0.7);
    if (!w) return;
    const door = D.mainDoor(k);
    D.stoop(k, door, { width: 1.2, rails: 'none', color: paint(0xc9c5bc, SURF.concrete) });
    D.entrance(k, door, { kind: 'casing', head: 'plain', width: 0.08, d: 0.05, color: FRAME });
    const e = w.e, m = k.m, y = k.model.base, L = e.len, top = k.top, near = k.lod === 0, siding = w.style.wall;
    const a = L * 0.13, b = L * 0.87, J = 0.12;
    const bar = (s0: number, s1: number, y0: number, y1: number, d = 0.05) => (k.lod ? m.wall(e, s0, s1, y0, y1, s0, y0, d) : m.relief(e, s0, s1, y0, y1, d));

    const up = top + 0.9, c0 = a + 0.4, c1 = b - 0.4;
    m.paint(siding);
    m.ebox(e, -0.03, a, top - 0.6, up, -0.5, 0.06, 1); m.ebox(e, b, L + 0.03, top - 0.6, up, -0.5, 0.06, 1);
    m.paint(BRICK);
    m.ebox(e, a, b, y + 11.0, top, -0.3, J, 1);
    m.ebox(e, a, c0, top, up, -0.5, J, 1); m.ebox(e, c1, b, top, up, -0.5, J, 1);
    m.ebox(e, a, a + 0.12, y - 0.3, y + 11.0, 0, J, 3); m.ebox(e, b - 0.12, b, y - 0.3, y + 11.0, 0, J, 3);
    m.paint(IRON);
    m.ebox(e, -0.08, c0 + 0.05, up, up + 0.1, -0.55, J + 0.06); m.ebox(e, c1 - 0.05, L + 0.08, up, up + 0.1, -0.55, J + 0.06);
    if (k.lod < 2) {
      for (const s of [c0 / 2, (c1 + L) / 2]) {
        const [x, , z] = at(e, s, 0, -0.2);
        m.paint(paint(0xd8d2c0, SURF.lamp)).cyl(x, up + 0.1, z, 0.07, 0.1, 0.18, 6, false);
        m.paint(IRON).cyl(x, up + 0.28, z, 0.13, 0.02, 0.1, 6, false);
      }
      m.paint(FRAME);
      m.ebox(e, -0.04, 0.05, y + 0.4, up, -0.06, 0.08, 3); m.ebox(e, L - 0.05, L + 0.04, y + 0.4, up, -0.06, 0.08, 3);
    }
    m.paint(IRON);
    if (k.lod < 2) m.ebox(e, c0, c1, up - 0.2, up - 0.14, -0.2, -0.14, 3);
    if (k.lod < 2) {
      const n = near ? 20 : 8;
      for (let i = 1; i < n; i++) { const s = c0 + ((c1 - c0) * i) / n; m.ebox(e, s - 0.015, s + 0.015, top, up - 0.2, -0.185, -0.155, 3); }
    }

    const hi = y + 3.9, lo0 = y + 2.85, lo1 = y + 3.45, out = 1.1, s0 = a, s1 = b;
    const roof: Q[] = [[s0, hi, 0], [s1, hi, 0], [s1, lo1, out], [s0, lo0, out]];
    m.paint(paint(METAL));
    quad(k, e, roof, [0, 1, 0.5]);
    m.paint(paint(shade(METAL, 0.6)));
    quad(k, e, roof.map(([s, h, o]): Q => [s, h - 0.1, o]), [0, -1, -0.5]);
    quad(k, e, [[s0, lo0 - 0.12, out], [s1, lo1 - 0.12, out], [s1, lo1, out], [s0, lo0, out]], [0, 0, 1]);
    quad(k, e, [[s0, hi - 0.12, 0], [s0, lo0 - 0.12, out], [s0, lo0, out], [s0, hi, 0]], [-1, 0, 0]);
    quad(k, e, [[s1, hi - 0.12, 0], [s1, lo1 - 0.12, out], [s1, lo1, out], [s1, hi, 0]], [1, 0, 0]);
    if (near) {
      m.paint(paint(shade(METAL, 0.8)));
      for (let i = 1; i < 8; i++) { const t = i / 8, s = s0 + (s1 - s0) * t; m.beam(at(e, s, hi + 0.02, 0), at(e, s, lo0 + (lo1 - lo0) * t + 0.02, out), 0.03); }
    }
    if (near) m.paint(paint(0x8a8478)).ebox(e, a + 0.13, a + 0.2, y + 0.9, lo0 + 0.6, 0.02, 0.09, 3);

    m.paint(STONE);
    m.ebox(e, 2.05, b + 0.05, y - 0.4, y + 0.7, 0, 0.6, 1);
    m.ebox(e, 0.05, 0.4, y - 0.4, y + 0.75, 0, 0.8, 1);
    if (k.lod === 2) return;
    m.paint(paint(0xa89878, SURF.concrete));
    m.ebox(e, 2.03, b + 0.07, y + 0.7, y + 0.76, 0, 0.62); m.ebox(e, 0.03, 0.42, y + 0.75, y + 0.81, 0, 0.82);

    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      const c = p.a + p.bw / 2, l = c - p.win.w / 2, r = c + p.win.w / 2, t = 0.04;
      for (let i = 0; i < p.rows; i++) {
        const y0 = p.base + i * p.win.floorH + p.win.sill, y1 = y0 + p.win.h, W = r - l, H = y1 - y0;
        const v = (f: number) => bar(l + W * f - t, l + W * f + t, y0, y1);
        const h = (f0: number, f1: number, g: number) => bar(l + W * f0, l + W * f1, y0 + H * g - t, y0 + H * g + t);
        m.paint(FRAME);
        bar(l - 0.06, r + 0.06, y0 - 0.06, y0 + t); bar(l - 0.06, r + 0.06, y1 - t, y1 + 0.06);
        bar(l - 0.06, l + t, y0, y1); bar(r - t, r + 0.06, y0, y1);
        if (W > 2) {
          const [p0, p1] = i ? [0.3, 0.84] : [0.16, 0.68];
          v(p0); v(p1); h(0, p0, 0.78); h(p0, p1, 0.22); h(p1, 1, 0.75);
        } else if (W > 1.2) { v(0.62); h(0, 1, 0.22); h(0, 1, 0.55); }
        D.sill(k, D.opening(w, l - 0.06, r + 0.06, y0 - 0.06, y1), { kind: 'brick', h: 0.16, d: 0.12, ext: 0.06, color: { s: BRICK.s, c: shade(BRICK.c, 0.92) } });
      }
    }
    if (door) {
      const y0 = door.ground + door.rise, hw = door.w / 2 - 0.17;
      m.paint(paint(0x262a2c, SURF.glass)).wall(e, door.s - hw, door.s + hw, y0 + 0.28, y0 + door.h - 0.15, 0, 0, 0.115);
    }
    D.casing(k, D.windows(k, D.wallsFacing(k, 'W')), { width: 0.1, d: 0.05, closed: true, color: FRAME });
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    const w = k.detail.walls.find((q) => q.e.nz > 0.7);
    D.stoop(k, D.mainDoor(k), { width: 1.2, rails: 'none' });
    if (w) k.m.ebox(w.e, 2.05, w.e.len * 0.87 + 0.05, k.model.base - 0.4, k.model.base + 0.7, 0, 0.6);
  },
} satisfies Site;
