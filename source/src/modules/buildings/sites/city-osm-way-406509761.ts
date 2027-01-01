import { SURF, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WINGS = [edgeAB([830.9, 82.26], [826.9, 82.34]), edgeAB([827.0, 95.24], [831.0, 95.16])];
const STONE = { s: SURF.dressed, c: 0xcfc6b4 }, WHITE = { s: SURF.plain, c: 0xeeebe4 }, LEAD = { s: SURF.seam, c: 0x9a9892 };
function wing(k: MassSite, e: Edge) {
  const q = edgeAB(pt2(e, 0, -0.5), pt2(e, e.len, -0.5));
  const m = k.m, y = k.model.base, t = y + 2.95, L = e.len, d = 2.4, o = 0.75, st = k.detail.style, c = L / 2;
  if (k.col) { m.ebox(e, 0, L, y - 0.5, t, 0, d); return; }
  if (k.lod === 2) return;
  m.paint(st.wall).ebox(q, c - 0.6, c + 0.6, t, y + 8.7, 0.2, 0.9, 1);
  m.ebox(e, 0, L, y - 0.5, t, -0.1, d, 3);
  const a = t + 0.12, b = t + 0.95, r = 1.0;
  m.paint(WHITE).ebox(e, -o, L + o, t, a, -0.1, d + o);
  m.paint(st.roof);
  m.faceTo([at(e, -o, a, d + o), at(e, L + o, a, d + o), at(e, L - r, b, 0.9), at(e, r, b, 0.9)], e.nx, 2, e.nz);
  m.faceTo([at(e, r, b, 0.9), at(e, L - r, b, 0.9), at(e, L - r, b, -0.1), at(e, r, b, -0.1)], 0, 1, 0);
  for (const sg of [-1, 1]) { const s = sg < 0 ? -o : L + o, q = sg < 0 ? r : L - r; m.faceTo([at(e, s, a, -0.1), at(e, s, a, d + o), at(e, q, b, 0.9), at(e, q, b, -0.1)], e.tx * sg, 2, e.tz * sg); }
  m.paint({ s: st.wall.s, c: shade(st.wall.c, 0.82) });
  for (const h of k.lod ? [] : [7.3, 7.9, 8.45]) m.ebox(q, c - 0.65, c + 0.65, y + h, y + h + 0.14, 0.15, 0.95);
  m.paint({ s: SURF.concrete, c: 0x5e5a55 }).ebox(q, c - 0.66, c + 0.66, y + 8.7, y + 8.82, 0.14, 0.96);
  const win = { ...st.win, frame: 0xf2f0ea, cols: 1, rows: 1 };
  const pane = (f: Edge, q: number, hw: number, out: number, n: number) => {
    const y0 = y + 1.15, y1 = y + 2.6;
    m.paint(WHITE).wall(f, q - hw - 0.08, q + hw + 0.08, y0 - 0.08, y1 + 0.08, 0, 0, out + 0.03);
    k.pane(f, q - hw, q + hw, y0, y1, out + 0.05, win);
    if (k.lod) return;
    m.paint(WHITE);
    for (let j = 1; j < n; j++) { const s = q - hw + (2 * hw * j) / n; m.ebox(f, s - 0.04, s + 0.04, y0, y1, out, out + 0.08, 3); }
    m.ebox(f, q - hw, q + hw, y1 - 0.42, y1 - 0.36, out, out + 0.08);
    for (let j = 0; j < n; j++) { const s = q - hw + (2 * hw * (j + 0.5)) / n; m.wall(f, s - 0.02, s + 0.02, y0, y1, 0, 0, out + 0.07); }
    m.paint(STONE).ebox(f, q - hw - 0.14, q + hw + 0.14, y0 - 0.18, y0 - 0.08, out, out + 0.1);
  };
  pane(e, c, 0.6, d, 2);
  const A = pt2(e, 0, 0), Bp = pt2(e, 0, d), C = pt2(e, L, d), E = pt2(e, L, 0);
  pane(edgeAB(A, Bp), d / 2, 0.4, 0, 1); pane(edgeAB(C, E), d / 2, 0.4, 0, 1);
}
function bell(k: MassSite, e: Edge, c: number, y: number) {
  const m = k.m, hw = 1.08, d = 1.15;
  m.paint(WHITE).ebox(e, c - hw, c + hw, y, y + 0.2, 0, d);
  const R = k.lod ? [[hw, d, 0.2], [0.62, 0.5, 0.55], [0.42, 0.2, 1.45]] : [[hw, d, 0.2], [0.9, 0.95, 0.3], [0.7, 0.68, 0.5], [0.56, 0.46, 0.78], [0.47, 0.3, 1.1], [0.42, 0.2, 1.45]];
  m.paint(LEAD);
  for (let j = 0; j + 1 < R.length; j++) {
    const [w0, d0, h0] = R[j], [w1, d1, h1] = R[j + 1], y0 = y + h0, y1 = y + h1;
    m.faceTo([at(e, c - w0, y0, d0), at(e, c + w0, y0, d0), at(e, c + w1, y1, d1), at(e, c - w1, y1, d1)], e.nx, 0.6, e.nz);
    for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * w0, y0, 0), at(e, c + sg * w0, y0, d0), at(e, c + sg * w1, y1, d1), at(e, c + sg * w1, y1, 0)], e.tx * sg, 0.6, e.tz * sg);
  }
  m.faceTo([at(e, c - 0.42, y + 1.45, 0.2), at(e, c + 0.42, y + 1.45, 0.2), at(e, c + 0.42, y + 1.45, 0), at(e, c - 0.42, y + 1.45, 0)], 0, 1, 0);
  if (!k.lod) for (const sg of [-1, 1]) m.paint(WHITE).beam(at(e, c + sg * 0.8, y - 0.6, 0.02), at(e, c + sg * 0.8, y, 0.8), 0.1);
}

export default {
  id: 'osm:way/406509761',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  collide(k) {
    D.stoop(k, D.mainDoor(k), { width: 1.7, landing: 0.7, rails: 'none' });
    if (k.index === 0) for (const w of WINGS) wing(k, w);
    for (const o of k.doors) if (o.main) for (const sg of [-1, 1]) k.m.ebox(o.wall.e, o.s + sg * 1.52 - 0.42, o.s + sg * 1.52 + 0.42, k.model.base - 0.5, k.model.base + 4.75, 0, 0.85);
  },
  draw(k) {
    D.stoop(k, D.mainDoor(k), { width: 1.7, landing: 0.7, rails: 'none' });
    if (k.index === 0) for (const w of WINGS) wing(k, w);
    if (k.lod === 2) return;
    const m = k.m, wall = k.detail.style.wall, y0 = k.model.base;
    if (k.index === 0 && !k.lod) {
      const r = edgeAB([837.6, 88.1], [834.2, 88.1]);
      for (const [a, b] of [[1.2, 2.9], [4.3, 5.8]]) {
        m.paint(WHITE).wall(r, 1.07, 2.13, y0 + a - 0.08, y0 + b + 0.08, 0, 0, 0.03);
        k.pane(r, 1.15, 2.05, y0 + a, y0 + b, 0.05, { ...k.detail.style.win, frame: 0xf2f0ea });
        if (!k.lod) { m.paint(WHITE).wall(r, 1.58, 1.62, y0 + a, y0 + b, 0, 0, 0.07); m.wall(r, 1.15, 2.05, y0 + b - 0.45, y0 + b - 0.4, 0, 0, 0.07); }
      }
    }
    for (const o of k.doors) {
      if (!o.main) continue;
      const e = o.wall.e, fl = o.ground + o.rise, y = fl + o.h + 0.15, c = o.s;
      for (const s of [0.35, e.len - 0.35]) {
        m.paint(wall).relief(e, s - 0.35, s + 0.35, y0 - 0.5, k.mass.y1 - 0.3, k.lod ? 0.04 : 0.1, k.lod > 0);
        if (!k.lod) { m.paint(STONE).relief(e, s - 0.08, s + 0.08, y0 + 3.3, y0 + 3.8, 0.13, true);
        m.relief(e, s - 0.2, s + 0.2, y0 + 3.49, y0 + 3.63, 0.14, true); }
      }
      m.paint(WHITE);
      for (const sg of [-1, 1]) m.relief(e, c + sg * 0.58 - 0.08, c + sg * 0.58 + 0.08, fl, fl + o.h, 0.06, k.lod > 0);
      m.relief(e, c - 0.66, c + 0.66, fl + o.h, y, 0.06, k.lod > 0);
      bell(k, e, c, y);
      for (const sg of [-1, 1]) {
        const p = c + sg * 1.52, t = y0 + 4.75;
        m.paint(wall).relief(e, p - 0.42, p + 0.42, y0 - 0.5, t - 0.4, 0.85);
        m.paint(STONE).relief(e, p - 0.46, p + 0.46, t - 0.4, t - 0.26, 0.89);
        m.paint(wall).relief(e, p - 0.42, p + 0.42, t - 0.26, t - 0.1, 0.85);
        m.paint(STONE).ebox(e, p - 0.55, p + 0.55, t - 0.1, t + 0.04, 0, 0.98, k.lod ? 1 : 0);
        m.ebox(e, p - 0.15, p + 0.15, t + 0.04, t + 0.26, 0.32, 0.62, 3);
        m.ebox(e, p - 0.28, p + 0.28, t + 0.26, t + 0.6, 0.19, 0.75);
        if (!k.lod) {
          m.ebox(e, p - 0.21, p + 0.21, t + 0.04, t + 0.1, 0.26, 0.68, 1);
          m.ebox(e, p - 0.22, p + 0.22, t + 0.2, t + 0.26, 0.25, 0.69);
          m.ebox(e, p - 0.32, p + 0.32, t + 0.6, t + 0.67, 0.15, 0.79);
          m.relief(e, p + sg * 0.56 - 0.16, p + sg * 0.56 + 0.16, y - 0.05, y + 0.1, 0.06);
          m.relief(e, p + sg * 0.45 - 0.04, p + sg * 0.45 + 0.04, y - 0.3, y + 0.1, 0.06);
        }
      }
    }
  },
} satisfies Site;
