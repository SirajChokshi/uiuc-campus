import { SURF, at, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TAN: Surf = { s: SURF.plain, c: 0xb5a283 };
const RUST: Surf = { s: SURF.plain, c: 0x8a4a3a };
const ROOF: Surf = { s: SURF.shingle, c: 0x6f7073 };
const LATTICE: Surf = { s: SURF.plain, c: 0xcfc8b6 };
const DARK: Surf = { s: SURF.plain, c: 0x6a6256 };

function span(d: Door): [number, number] {
  const r = d.wall.runs.find((q) => d.s >= q.s0 && d.s <= q.s1) ?? d.wall.runs[0];
  return [r.s0, r.s1];
}

function hood(k: MassSite, e: Edge, c: number, y: number, hw: number) {
  const m = k.m, a = c - hw, b = c + hw, D = 0.55;
  m.paint(TAN).ebox(e, a, b, y, y + 0.16, 0, D);
  m.paint(ROOF).faceTo([at(e, a - 0.05, y + 0.16, D + 0.05), at(e, b + 0.05, y + 0.16, D + 0.05), at(e, b - 0.3, y + 0.42, 0), at(e, a + 0.3, y + 0.42, 0)], 0, 1, 0);
  m.faceTo([at(e, a - 0.05, y + 0.16, D + 0.05), at(e, a + 0.3, y + 0.42, 0), at(e, a - 0.05, y + 0.16, 0)], 0, 1, 0);
  m.faceTo([at(e, b + 0.05, y + 0.16, D + 0.05), at(e, b - 0.3, y + 0.42, 0), at(e, b + 0.05, y + 0.16, 0)], 0, 1, 0);
  if (k.lod > 0) return;
  m.paint(RUST).wall(e, a, b, y + 0.04, y + 0.1, 0, 0, D + 0.005);
  for (const s of [a + 0.12, b - 0.12]) {
    m.paint(TAN).relief(e, s - 0.06, s + 0.06, y - 0.6, y, 0.1);
    m.beam(at(e, s, y - 0.5, 0.08), at(e, s, y, D - 0.1), 0.09);
  }
}

function dress(k: MassSite, d: Door) {
  const m = k.m, e = d.wall.e, K = d.cols;
  if (!K) return;
  const [a, b] = span(d), y = d.ground + d.rise, D = d.depth, cy = d.fit?.ceiling ?? y + 3;
  const runs: [number, number][] = [[a + 0.2, d.s - d.w / 2 - 0.45], [d.s + d.w / 2 + 0.45, b - 0.2]];
  for (const [s0, s1] of runs) {
    if (s1 - s0 < 0.6) continue;
    m.paint(LATTICE).wall(e, s0, s1, d.ground + 0.08, y - 0.18, 0, 0, D + 0.01);
    if (k.lod === 0) {
      m.paint(DARK);
      for (let s = s0 + 0.15; s < s1 - 0.1; s += 0.2) m.wall(e, s, s + 0.07, d.ground + 0.16, y - 0.26, 0, 0, D + 0.02);
    }
  }
  const open = e.nz < 0 ? a : b, sg = e.nz < 0 ? -1 : 1;
  m.paint(LATTICE).faceTo([at(e, open + sg * 0.01, d.ground + 0.08, 0.3), at(e, open + sg * 0.01, d.ground + 0.08, D - 0.3), at(e, open + sg * 0.01, y - 0.18, D - 0.3), at(e, open + sg * 0.01, y - 0.18, 0.3)], e.tx * sg, 0, e.tz * sg);
  if (k.lod > 0) return;
  m.paint(DARK);
  for (let o = 0.42; o < D - 0.4; o += 0.2) {
    const q = open + sg * 0.02;
    m.faceTo([at(e, q, d.ground + 0.16, o), at(e, q, d.ground + 0.16, o + 0.07), at(e, q, y - 0.26, o + 0.07), at(e, q, y - 0.26, o)], e.tx * sg, 0, e.tz * sg);
  }
  m.paint(DARK);
  for (let o = 0.42; o < D - 0.4; o += 0.2) {
    const q = open + sg * 0.02;
    m.faceTo([at(e, q, d.ground + 0.16, o), at(e, q, d.ground + 0.16, o + 0.07), at(e, q, y - 0.26, o + 0.07), at(e, q, y - 0.26, o)], e.tx * sg, 0, e.tz * sg);
  }
  m.paint(RUST).ebox(e, a, b, cy - 0.3, cy - 0.22, D - 0.2, D - 0.1);
  for (const s of K.at) {
    m.paint(RUST).ebox(e, s - 0.11, s + 0.11, y + 1.0, y + 1.12, K.out - 0.11, K.out + 0.11, 3);
    m.paint(TAN);
    for (const q of [-1, 1]) if (s + q * 0.5 > a && s + q * 0.5 < b) m.beam(at(e, s, cy - 0.6, K.out), at(e, s + q * 0.5, cy, K.out), 0.07);
  }
}

export default {
  id: 'osm:way/626446449',
  keepCorrections: true,
  arrange(_city, model) {
    for (const d of model.doors ?? []) {
      if (d.kind !== 'porch' || !d.cols) continue;
      const [a, b] = span(d), l = d.s - d.w / 2 - 0.5, r = d.s + d.w / 2 + 0.5;
      const posts = [a + 0.2, b - 0.2];
      for (const p of [l, r]) if (p > a + 0.8 && p < b - 0.8) posts.push(p);
      if (l - a > 4) posts.push((a + l) / 2);
      if (b - r > 4) posts.push((b + r) / 2);
      d.cols.at = posts.sort((p, q) => p - q);
      d.cols.out = d.depth - 0.15;
      d.fit = { ceiling: Math.min(d.fit?.ceiling ?? 99, d.ground + d.rise + d.h + 0.15), beam: 0.22, pitch: 0.3, gable: 0 };
    }
  },
  draw(k) {
    if (k.lod === 2) return;
    const { m, detail, mass } = k;
    for (const w of detail.walls) {
      const e = w.e;
      for (const p of w.fit?.panels ?? []) {
        if (!p.win || p.blank) continue;
        const c = (p.s0 + p.s1) / 2, sill = p.base + p.win.sill, hw = p.win.w / 2;
        hood(k, e, c, sill + p.win.h + 0.12, hw + 0.25);
        m.paint(TAN).relief(e, c - hw, c + hw, mass.y0 + 0.95, sill - 0.12, 0.04);
        if (k.lod === 0) for (const q of [-0.5, 0.5]) m.paint(RUST).wall(e, c + q * hw - hw * 0.38, c + q * hw + hw * 0.38, mass.y0 + 1.05, sill - 0.22, 0, 0, 0.05);
      }
      if (k.lod === 0) for (const r of w.runs) {
        if (r.clear < 1) continue;
        if (r.s0 < 0.05) m.paint(TAN).relief(e, 0, 0.18, mass.y0 + 0.9, mass.y1 - 0.4, 0.04);
        if (r.s1 > e.len - 0.05) m.paint(TAN).relief(e, e.len - 0.18, e.len, mass.y0 + 0.9, mass.y1 - 0.4, 0.04);
      }
      for (const dm of w.fit?.dormers ?? []) {
        const o = -dm.inset;
        m.paint(TAN).ebox(e, dm.s0 - 0.08, dm.s1 + 0.08, dm.head - 0.12, dm.head, o - 0.05, o + 0.1);
        if (k.lod === 0) for (const s of [dm.s0 + 0.1, dm.s1 - 0.1]) m.ebox(e, s - 0.1, s + 0.1, dm.y - 0.2, dm.head, o - 0.05, o + 0.06);
      }
    }
    for (const d of k.doors) {
      if (d.kind === 'porch') dress(k, d);
      else if (d.kind === 'canopy') {
        const e = d.wall.e, y = d.shade ? d.shade.y + d.shade.fascia : d.ground + d.rise + d.h + 0.65, c = d.s;
        for (const q of [-1, 1]) {
          const f: P3[] = [at(e, c + q * 1.1, y, 0), at(e, c + q * 1.1, y, 1.3), at(e, c, y + 0.6, 1.3), at(e, c, y + 0.6, 0)];
          m.paint(ROOF).faceTo(f, 0, 1, 0);
        }
        m.paint(detail.style.wall).faceTo([at(e, c - 1.0, y, 1.2), at(e, c + 1.0, y, 1.2), at(e, c, y + 0.6, 1.2)], e.nx, 0, e.nz);
      }
    }
  },
} satisfies Site;
