import { SURF, at, type MassSite, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf2f0ea };
const AC: Surf = { s: SURF.louver, c: 0x8c8a84 };
const DARK: Surf = { s: SURF.plain, c: 0x4a4947 };
const PAVE: Surf = { s: SURF.concrete, c: 0x6a6b6c };
const DEP = 2.0, LEN = 20.5, WEST = 9.8, EAST = 27.6, PARK_W = 16.4, PARK_E = 32.0, BAYS = 4;

function build(k: MassSite) {
  if (k.mass.part !== 0) return;
  const w = D.wallsFacing(k, 'N')[0];
  if (!w) return;
  const b = k.m, e = w.e, L = e.len, y = k.model.base;
  const s0 = L - EAST, s1 = L - WEST, a = L - PARK_E, z = L - PARK_W, po = -0.2, roof = k.detail.style.roof;
  const posts = Array.from({ length: BAYS + 1 }, (_, i) => s0 + 0.15 + ((s1 - s0 - 0.3) * i) / BAYS);
  const low = [a + 0.2, ...posts.filter((s) => s < z - 0.5)];
  const inner = [low[1], low[2]];
  b.paint(WHITE);
  for (const s of low) b.ebox(e, s - 0.15, s + 0.15, y - 0.8, y + 2.8, po - 0.15, po + 0.15, 3);
  const far = k.lod === 2 && !k.col;
  if (!far) for (const s of inner) for (const o of [-7, -13.5, -LEN + 0.3]) b.ebox(e, s - 0.15, s + 0.15, y - 0.8, y + 2.8, o - 0.15, o + 0.15, 3);
  if (k.col) return;
  const g = (s: number, o: number) => { const [x, , zz] = at(e, s, 0, o); return at(e, s, k.groundY(x, zz) + 0.16, o); };
  b.paint(PAVE);
  const n = far ? 1 : 6;
  for (let i = 0; i < n; i++) {
    const u = a + ((z - a) * i) / n, v = a + ((z - a) * (i + 1)) / n;
    for (const [o0, o1] of far ? [[-0.5, 3.6]] : [[-0.5, 1.6], [1.6, 3.6]]) b.faceTo([g(u, o0), g(v, o0), g(v, o1), g(u, o1)], 0, 1, 0);
  }
  b.paint(WHITE);
  for (const s of far ? [] : posts) b.ebox(e, s - 0.09, s + 0.09, y + 3, y + 8.7, po - 0.09, po + 0.09, 3);
  b.ebox(e, s0, s1, y + 5.7, y + 6, -DEP, 0);
  b.ebox(e, a, s1, y + 2.68, y + 3.02, -0.3, -0.06);
  if (!far) b.ebox(e, a, z, y + 2.62, y + 3.0, -LEN - 0.04, -LEN + 0.3);
  if (!far) b.ebox(e, s0, s1, y + 8.5, y + 8.75, -0.3, 0.04);
  for (const f of [1, 2]) {
    const h = y + 3 * f;
    if (far) b.paint(WHITE).wall(e, s0, s1, h + 0.9, h + 1.05, 0, 0, po);
    else D.railing(k, w, { path: [[s0 + 0.15, h, po], [s1 - 0.15, h, po]], kind: 'picket', h: 1.05, pitch: 4.4, color: WHITE });
  }
  const wall = k.detail.style.wall, top = y + 9, slope = 3 / (LEN / 2);
  for (const [g0, g1, rise] of [[0.5, s0 - 0.2, 1.9], [s1 + 0.2, L - 0.5, 2.1]]) {
    const c = (g0 + g1) / 2, hw = (g1 - g0) / 2, k2 = rise / hw, ov = 0.55, ex = 0.35, t = 0.16;
    const back = -(rise + 0.4) / slope, pk = top + rise;
    b.paint(wall).faceTo([at(e, g0, top - 0.1), at(e, g1, top - 0.1), at(e, c, pk)], e.nx, 0, e.nz);
    for (const d of [-1, 1]) {
      const f = c + d * (hw + ex), fy = top - ex * k2;
      const q = (dy: number) => [at(e, f, fy + dy, ov), at(e, c, pk + dy, ov), at(e, c, pk + dy, back), at(e, f, fy + dy, back)];
      b.paint(roof).faceTo(q(t), e.tx * d * k2, 1, e.tz * d * k2);
      if (far) continue;
      b.paint(WHITE).faceTo(q(0), -e.tx * d * k2, -1, -e.tz * d * k2);
      b.faceTo([at(e, f, fy - 0.04, ov), at(e, c, pk - 0.04, ov), at(e, c, pk + t, ov), at(e, f, fy + t, ov)], e.nx, 0, e.nz);
    }
  }
  const lo = y + 2.45, hi = y + 3.2, out = 1.7, p = s0 - 3.6, q = s1 + 0.2;
  b.paint(roof).faceTo([at(e, p, lo, out), at(e, q, lo, out), at(e, q - 1, hi, -0.05), at(e, p + 1, hi, -0.05)], e.nx, 2, e.nz);
  b.faceTo([at(e, p, lo, out), at(e, p + 1, hi, -0.05), at(e, p, lo, 0)], -e.tx, 2, -e.tz);
  b.faceTo([at(e, q, lo, out), at(e, q - 1, hi, -0.05), at(e, q, lo, 0)], e.tx, 2, e.tz);
  if (far) return;
  b.paint(WHITE);
  b.faceTo([at(e, p, lo - 0.12, out), at(e, q, lo - 0.12, out), at(e, q, lo - 0.12, 0), at(e, p, lo - 0.12, 0)], 0, -1, 0);
  b.wall(e, p, q, lo - 0.12, lo + 0.02, 0, 0, out);
  b.faceTo([at(e, p, lo - 0.12, out), at(e, p, lo, out), at(e, p, lo, 0), at(e, p, lo - 0.12, 0)], -e.tx, 0, -e.tz);
  b.faceTo([at(e, q, lo - 0.12, out), at(e, q, lo, out), at(e, q, lo, 0), at(e, q, lo - 0.12, 0)], e.tx, 0, e.tz);
  const all = D.windows(k, w, { all: true });
  const back = all.filter((o) => o.s > s0 && o.s < s1), outer = all.filter((o) => o.s < s0 || o.s > s1);
  for (const f of [1, 2]) {
    const h = y + 3 * f, row = back.filter((o) => o.y0 > h && o.y0 < h + 2.5).map((o) => o.s).sort((m, n) => m - n);
    for (let i = 1; i < row.length; i++) {
      const c = (row[i - 1] + row[i]) / 2;
      const o = -DEP;
      b.paint(WHITE);
      if (k.lod) b.wall(e, c - 0.58, c + 0.58, h, h + 2.22, 0, 0, o + 0.03);
      else {
        b.ebox(e, c - 0.58, c - 0.46, h, h + 2.1, o, o + 0.1, 3);
        b.ebox(e, c + 0.46, c + 0.58, h, h + 2.1, o, o + 0.1, 3);
        b.ebox(e, c - 0.62, c + 0.62, h + 2.1, h + 2.24, o, o + 0.12);
      }
      b.paint({ s: SURF.plain, c: 0x9a9488 }).wall(e, c - 0.46, c + 0.46, h, h + 2.1, 0, 0, o + 0.05);
      if (k.lod) continue;
      b.paint({ s: SURF.plain, c: 0x878176 });
      for (const [y0, y1] of [[0.25, 0.95], [1.2, 1.9]]) b.wall(e, c - 0.3, c + 0.3, h + y0, h + y1, 0, 0, o + 0.07);
      b.paint(DARK).wall(e, c + 0.32, c + 0.4, h + 1.0, h + 1.08, 0, 0, o + 0.09);
    }
  }
  for (const o of outer) b.paint(k.lod ? DARK : AC).relief(e, o.s - 0.5, o.s + 0.5, o.y0 - 0.6, o.y0 - 0.18, 0.12, !!k.lod);
  D.casing(k, outer, { width: 0.1, closed: true, color: WHITE });
}

export default {
  id: 'osm:way/651220091',
  keepCorrections: true,
  arrange(city, model, reg) { for (const d of D.prepare(city, model, reg, { doors: 'main', bands: true })) d.color = 0xb9b4a8; },
  draw: build,
  collide: build,
} satisfies Site;
