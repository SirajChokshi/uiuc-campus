import { SURF, at, edgeAB, type Edge, type MassSite, type Site, type Surf, type Wall, type P3 } from './_api.ts';
import * as D from './_city-0-kit.ts';

function timber(k: MassSite, w: Wall, t: Surf) {
  const y = k.model.base, m = k.m;
  const lite = k.lod > 0;
  {
    const e = { ...w.e }, a = y + 3.1, top = k.mass.y1;
    const wins = D.windows(k, w, { all: true }).filter((o) => o.y0 > a);
    for (const [s0, s1] of D.freeSpans(k, w, a + 0.5, top - 0.3, { least: 0.4 })) {
      m.paint(t).relief(e, s0, s1, a - 0.25, a + 0.12, 0.14, lite);
      m.relief(e, s0, s1, top - 0.28, top, 0.1, lite);
      const n = Math.max(1, Math.round((s1 - s0) / (lite ? 2.8 : 0.8)));
      for (let j = 0; j <= n; j++) {
        const s = Math.min(s1 - 0.1, Math.max(s0 + 0.1, s0 + ((s1 - s0) * j) / n));
        const o = wins.find((q) => s > q.s0 - 0.15 && s < q.s1 + 0.15);
        if (o) m.relief(e, s - 0.09, s + 0.09, a + 0.12, o.y0 - 0.05, 0.05, lite);
        else m.relief(e, s - 0.1, s + 0.1, a + 0.12, top - 0.28, 0.06, lite);
      }
    }
    if (!lite) for (const o of wins) {
      m.relief(e, o.s0 - 0.15, o.s1 + 0.15, o.y0 - 0.2, o.y0, 0.1, lite);
      m.relief(e, o.s0 - 0.15, o.s0, o.y0, o.y1, 0.08, lite); m.relief(e, o.s1, o.s1 + 0.15, o.y0, o.y1, 0.08, lite);
    }
  }
}

function build(k: MassSite) {
  const t = { s: SURF.wood, c: 0x7a2e26 }, y = k.model.base, m = k.m;
  if (!k.col && k.lod < 2) {
    const { f, c } = m;
    for (let v = m.nv - 1, miss = 0; v >= 0 && miss < 400; v--) {
      const x = f[v * 10];
      if (x < 840 || x > 870) { miss++; continue; }
      miss = 0;
      const j = v * 4, g = c[j + 1];
      if (c[j + 3] !== SURF.plain || g < 40 || g > 160) continue;
      const z = f[v * 10 + 2];
      if (z < 648 || z > 684 || Math.abs(c[j] - 0.72 * g) > 0.05 * g || Math.abs(c[j + 2] - 0.896 * g) > 0.05 * g) continue;
      c[j] = g * 0.79; c[j + 1] = g * 0.3; c[j + 2] = g * 0.25;
    }
  }
  if (k.mass.part === 5 && !k.col && k.lod < 2) {
    const top = y + 3.5, x0 = 844, x1 = 854.2, z0 = 665.9, z1 = 670;
    const sides: [Edge, number][] = [[edgeAB([x0, z1], [x1, z1]), 0], [edgeAB([x0, z0], [x0, z1]), 0]];
    for (const [e] of sides) {
      m.paint(t);
      if (k.lod) { m.wall(e, 0, e.len, top, top + 1.0, 0, 0, -0.1); continue; }
      m.ebox(e, 0, e.len, top - 0.3, top + 0.95, -0.16, -0.0, 1);
      for (let q = 0.4; q < e.len - 0.2; q += 1.4) m.ebox(e, q - 0.06, q + 0.06, top, top + 1.08, -0.18, 0.04, 1);
      m.ebox(e, -0.02, e.len + 0.02, top + 0.95, top + 1.03, -0.2, -0.04, 1);
    }
    m.paint({ s: SURF.shingle, c: 0x5a5560 });
    const o = 0.7, lo = top - 0.75;
    m.faceTo([[x0 - o, lo, z1 + o], [x1, lo, z1 + o], [x1, top - 0.3, z1], [x0, top - 0.3, z1]], 0, 1, 1);
    m.faceTo([[x0 - o, lo, z0], [x0 - o, lo, z1 + o], [x0, top - 0.3, z1], [x0, top - 0.3, z0]], -1, 1, 0);
    if (k.lod < 2) {
      m.paint(t);
      m.faceTo([[x0 - o, lo, z1 + o], [x1, lo, z1 + o], [x1, lo, z0], [x0 - o, lo, z0]], 0, -1, 0);
      m.wall(sides[0][0], -o, x1 - x0, lo - 0.14, lo, 0, 0, o); m.wall(sides[1][0], 0, z1 - z0 + o, lo - 0.14, lo, 0, 0, o);
      const r = edgeAB([x0, z0], [x1, z0]), hi = y + 6.2;
      m.paint({ s: SURF.stucco, c: 0xe8e2d2 }).wall(r, 0, r.len, top, hi, 0, 0, 0.03);
      m.paint(t);
      m.wall(r, 0, r.len, hi - 0.3, hi, 0, 0, 0.06);
      if (!k.lod) for (let q = 0.1; q < r.len; q += 1.0) m.relief(r, q - 0.1, q + 0.1, top, hi - 0.3, 0.08);
      const L = y + 5.9, a = 5.6, b = 6.9, f = 10.0;
      m.ebox(r, a, b, L - 0.15, L, 0, 1.1);
      m.ebox(r, a, b, L, L + 0.95, 1.0, 1.08, 1); m.ebox(r, a, a + 0.08, L, L + 0.95, 0.05, 1.0, 1);
      for (const o2 of [0.12, 1.04]) {
        if (k.lod) m.faceTo([at(r, b, L, o2), at(r, f, top, o2), at(r, f, top + 0.95, o2), at(r, b, L + 0.95, o2)], 0, 0, 1);
        else { m.beam(at(r, b, L - 0.1, o2), at(r, f, top, o2), 0.14); m.beam(at(r, b, L + 0.95, o2), at(r, f, top + 0.95, o2), 0.08); m.beam(at(r, b, L + 0.5, o2), at(r, f, top + 0.5, o2), 0.06); }
      }
      if (!k.lod) {
        for (let j = 1; j < 12; j++) { const q = b + ((f - b) * j) / 12, h = L - ((L - top) * j) / 12; m.ebox(r, q - 0.14, q + 0.14, h - 0.05, h, 0.12, 1.04); }
        for (const q of [a + 0.06, b - 0.06]) m.ebox(r, q - 0.06, q + 0.06, top, L - 0.15, 0.98, 1.1, 3);
      }
    }
    return;
  }
  if ((k.mass.part === 1 || k.mass.part === 2) && !k.col && k.lod < 2) {
    const w = k.detail.walls.find((q) => q.e.nz < -0.9);
    if (!w) return;
    const e = { ...w.e }, c = e.len / 2, a = c - 1.95, b = c + 1.95, top = k.mass.y1;
    const bar = (s0: number, s1: number, y0: number, y1: number, d = 0.46) => k.lod ? m.wall(e, s0, s1, y0, y1, 0, 0, d) : m.ebox(e, s0, s1, y0, y1, 0.38, d, 3);
    m.paint(t);
    if (k.lod) m.wall(e, a - 0.05, b + 0.05, y + 2.9, y + 3.25, 0, 0, 0.5); else m.ebox(e, a - 0.05, b + 0.05, y + 2.9, y + 3.25, 0, 0.5);
    bar(a, b, top - 0.35, top); bar(a, b, y + 4.0, y + 4.2);
    for (const s of [a + 0.1, b - 0.1]) bar(s - 0.1, s + 0.1, y + 3.25, top - 0.35);
    for (const s of [c - 0.75, c, c + 0.75]) bar(s - 0.08, s + 0.08, y + 3.25, y + 4.0);
    if (!k.lod) for (const s of [a + 0.15, b - 0.15]) m.beam(at(e, s, y + 2.3, 0.02), at(e, s, y + 2.92, 0.42), 0.16);
    for (const q of D.outerWalls(k, { min: 0.6 })) if (q !== w) timber(k, q, t);
    if (k.mass.part === 1) {
      const q = edgeAB([844, 653.2], [844, 665.9]), lo = y + 2.55, hi = y + 3.05, d = 0.8;
      m.paint(k.detail.style.roof).faceTo([at(q, 0, lo, d), at(q, q.len, lo, d), at(q, q.len, hi, 0), at(q, 0, hi, 0)], -1, 1, 0);
      m.paint(t).faceTo([at(q, 0, lo, d), at(q, q.len, lo, d), at(q, q.len, lo, 0), at(q, 0, lo, 0)], 0, -1, 0);
      m.faceTo([at(q, 0, lo, 0), at(q, 0, lo, d), at(q, 0, hi, 0)], 0, 0, -1);
      if (!k.lod) { m.ebox(q, 0, q.len, lo - 0.14, lo, d - 0.06, d); for (const s of [1.4, 6, 11]) m.beam(at(q, s, lo - 0.6, 0.02), at(q, s, lo, d - 0.15), 0.12); }
    }
    return;
  }
  if (k.mass.part === 0 && !k.col && k.lod < 2) {
    const e = edgeAB([849, 665.9], [854.2, 665.9]);
    for (const c of [1.25, 3.9]) {
      const dr = c < 2, o = dr ? -0.05 : -0.9, f = y + (dr ? 5.9 : 6.6), h = y + 8.1, pk = h + 0.75, hw = 0.7, bk = -4.5;
      m.paint(t).wall(e, c - hw, c + hw, f, h, 0, 0, o);
      m.faceTo([at(e, c - hw, h, o), at(e, c + hw, h, o), at(e, c, pk, o)], 0, 0, 1);
      for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * hw, f, o), at(e, c + sg * hw, f, bk), at(e, c + sg * hw, h, bk), at(e, c + sg * hw, h, o)], sg, 0, 0);
      if (dr) m.paint({ s: SURF.door, c: 0x3a2420 }).wall(e, c - 0.42, c + 0.42, f, h - 0.2, 0, 0, o + 0.03);
      else k.pane(e, c - 0.45, c + 0.45, f + 0.35, h - 0.15, o + 0.03, k.detail.style.win);
      m.paint(k.detail.style.roof);
      for (const sg of [-1, 1]) m.faceTo([at(e, c + sg * (hw + 0.12), h - 0.1, o + 0.12), at(e, c + sg * (hw + 0.12), h - 0.1, bk), at(e, c, pk + 0.04, bk), at(e, c, pk + 0.04, o + 0.12)], sg, 1, 0);
    }
  }
  if (k.mass.part === 0) {
    const e = edgeAB([855.9, 653.4], [849.1, 653.4]), br = { s: SURF.brick, c: 0x86503f }, cap = { s: SURF.dressed, c: 0xb8ae9c };
    const runs = [[-3.8, 0.4, 4.2, 4.55], [6.4, 10.6, 4.2, 4.55], [-3.8, -3.45, 0.9, 4.2], [10.25, 10.6, 0.9, 4.2]];
    if (k.col || k.lod < 2) for (const [a, b, o, q] of runs) {
      m.paint(br).ebox(e, a, b, y - 0.6, y + 0.75, o, q, 3);
      m.paint(cap).ebox(e, a - 0.04, b + 0.04, y + 0.75, y + 0.85, o - 0.04, q + 0.04);
    }
    if (k.col || k.lod < 2) { m.paint({ s: SURF.concrete, c: 0xa9a294 }).ebox(e, -3.45, 10.25, y - 0.6, y + 0.12, 0.9, 4.3, 1); m.ebox(e, -0.1, 6.9, y - 0.6, y + 0.12, -1.5, 0.9, 1); }
    if (!k.col && k.lod < 2) {
      const n = k.lod ? 5 : 16, G = (u: number, w: number): P3 => {
        const P = (v: number) => [852.5 - 24.6 * v * v, 649.2 - 9 * Math.sin(v * 1.9)];
        const [x, z] = P(u), [x2, z2] = P(u + 0.01), l = Math.hypot(x2 - x, z2 - z);
        const X = x - ((z2 - z) / l) * w, Z = z + ((x2 - x) / l) * w;
        return [X, k.groundY(X, Z) + 0.07, Z];
      };
      m.paint({ s: SURF.terracotta, c: 0x8c4e40 });
      for (let j = 0; j < n; j++) m.faceTo([G(j / n, -0.8), G(j / n, 0.8), G((j + 1) / n, 0.8), G((j + 1) / n, -0.8)], 0, 1, 0);
    }
    if (!k.col && k.lod < 2) {
      const win = k.detail.style.win;
      for (const [a, b, h] of [[3.3, 4.1, 1.2], [5.0, 6.2, 1.0]]) {
        m.paint(t).ebox(e, a - 0.1, b + 0.1, y + h - 0.1, y + 2.4, -1.5, -1.46, 3);
        k.pane(e, a, b, y + h, y + 2.3, -1.45, win);
        m.paint(t).ebox(e, (a + b) / 2 - 0.03, (a + b) / 2 + 0.03, y + h, y + 2.3, -1.46, -1.42, 3);
      }
      m.paint(t).ebox(e, 2.9, 4.5, y + 0.52, y + 0.6, -1.45, -1.0);
      m.ebox(e, 2.9, 4.5, y + 0.75, y + 1.0, -1.45, -1.4);
      for (const q of [2.95, 4.45]) m.ebox(e, q - 0.04, q + 0.04, y + 0.12, y + 0.8, -1.45, -1.0, 3);
      m.paint(t).ebox(e, -0.1, 6.9, y + 2.6, y + 3.0, -0.25, 0.14);
      for (const [a, sg] of [[0.15, 1], [6.65, -1]]) { m.ebox(e, a - 0.15, a + 0.15, y, y + 2.6, -0.25, 0.05, 3); m.beam(at(e, a, y + 1.9, -0.1), at(e, a + sg * 0.8, y + 2.65, -0.1), 0.16); }
    }
  }
  if (k.col || k.lod === 2 || k.mass.part === 5 || k.mass.part === 7 || (k.lod === 1 && k.mass.part > 2)) return;
  for (const w of D.outerWalls(k, { min: 0.6 })) timber(k, w, t);
}

export default {
  id: 'osm:way/387284200',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', cornice: true, bands: true, noSign: true }); },
  draw: build,
  collide: build,
} satisfies Site;
