import { SURF, at, type MassSite, type Site, type Surf } from './_api.ts';


const TIN: Surf = { s: SURF.plain, c: 0x6e3a30 };
const TIN2: Surf = { s: SURF.plain, c: 0x5a2e27 };
const LEAF: Surf = { s: SURF.plain, c: 0x84503f };
const HOOD: Surf = { s: SURF.brick, c: 0x7a4636 };
const STONE: Surf = { s: SURF.stone, c: 0xa89f90 };
const WOOD: Surf = { s: SURF.plain, c: 0x2a211c };
const AMBER: Surf = { s: SURF.glass, c: 0x8c6c3c };
const GREEN: Surf = { s: SURF.glass, c: 0x4a6450 };

function front(k: MassSite) {
  const w = k.detail.walls.find((q) => !q.ring && q.e.nx < -0.9);
  if (!w) return;
  const { m } = k, e = w.e, y = k.model.base, near = k.lod === 0, top = k.top - y;
  const box = (a: number, b: number, lo: number, hi: number, d: number) => (k.lod === 2 ? m.wall(e, a, b, y + lo, y + hi, a, lo, 0.1) : m.relief(e, a, b, y + lo, y + hi, d, !near));
  const poly = (p: [number, number][], o: number) => m.faceTo(p.map(([s, v]) => at(e, s, y + v, o)), e.nx, 0, e.nz);
  const n = near ? 8 : 4;
  const hood = (c: number, hw: number, crown: number, rise: number, t: number) => {
    const R = (hw * hw + rise * rise) / (2 * rise), cy = crown - R, A = Math.asin(Math.min(1, hw / R));
    const P = (i: number, r: number): [number, number] => { const a = Math.PI / 2 + A - (2 * A * i) / n; return [c + r * Math.cos(a), cy + r * Math.sin(a)]; };
    m.paint(HOOD);
    for (let i = 0; i < n; i++) {
      const a = P(i, R), b = P(i + 1, R), cc = P(i + 1, R + t), d = P(i, R + t);
      poly([a, b, cc, d], 0.1);
      if (near) {
        m.faceTo([at(e, d[0], y + d[1], 0), at(e, cc[0], y + cc[1], 0), at(e, cc[0], y + cc[1], 0.1), at(e, d[0], y + d[1], 0.1)], 0, 1, 0);
        m.faceTo([at(e, a[0], y + a[1], 0), at(e, b[0], y + b[1], 0), at(e, b[0], y + b[1], 0.1), at(e, a[0], y + a[1], 0.1)], 0, -1, 0);
      }
    }
    for (const i of [0, n]) { const p = P(i, R), q = P(i, R + t), dir = i ? 1 : -1; m.faceTo([at(e, p[0], y + p[1], 0), at(e, q[0], y + q[1], 0), at(e, q[0], y + q[1], 0.1), at(e, p[0], y + p[1], 0.1)], e.tx * dir, -0.5, e.tz * dir); }
  };

  const c0 = top - 1.25;
  m.paint(TIN); box(0, e.len, c0, top - 0.3, 0.12);
  m.paint(TIN2); box(-0.2, e.len + 0.2, top - 0.3, top + 0.05, 0.6);
  if (k.lod === 2) return;
  box(-0.1, e.len + 0.1, top - 0.45, top - 0.3, 0.35);
  box(0, e.len, c0 - 0.1, c0, 0.2);
  const nb = 6, step = (e.len - 0.4) / (nb - 1);
  for (let i = 0; i < nb; i++) {
    const c = 0.2 + i * step;
    m.paint(TIN2);
    box(c - 0.16, c + 0.16, c0 - 0.25, top - 0.3, 0.3);
    box(c - 0.16, c + 0.16, top - 0.7, top - 0.3, 0.52);
    if (i === nb - 1 || !near) continue;
    m.paint(LEAF);
    const a = c + 0.3, L = step - 0.6, q = 6;
    for (let j = 0; j < q; j++) {
      const s = a + ((j + 0.5) * L) / q, r = L / q / 2, v = c0 + 0.6;
      poly([[s - r, v], [s - r * 0.7, v - r * 0.9], [s, v - r * 1.5], [s + r * 0.7, v - r * 0.9], [s + r, v]], 0.14);
    }
  }
  m.paint(HOOD);
  box(0, e.len, c0 - 0.3, c0 - 0.1, 0.12);
  box(0, e.len, c0 - 0.62, c0 - 0.5, 0.06);
  if (near) for (let s = 0.1; s < e.len - 0.2; s += 0.36) m.relief(e, s, s + 0.2, y + c0 - 0.5, y + c0 - 0.3, 0.08, true);

  for (const p of w.fit?.panels ?? []) {
    if (!p.win) continue;
    const hw = p.win.w / 2, lo = p.base - y + p.win.sill, hi = lo + p.win.h, rise = Math.min(hw, p.win.h * 0.45);
    for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw;
      hood(c, hw, hi, rise, lo < 4 ? 0.3 : 0.22);
      m.paint(STONE); box(c - hw - 0.1, c + hw + 0.1, lo - 0.14, lo, 0.1);
    }
  }
  for (const o of k.doors) {
    if (o.wall !== w) continue;
    const c = o.s, hw = o.w / 2, lo = o.ground + o.rise + o.h - y, sp = lo + 0.45, mid = lo + 0.5;
    m.paint(WOOD); m.wall(e, c - hw, c + hw, y + lo, y + sp, c, lo, 0.02);
    poly(Array.from({ length: n + 1 }, (_, i): [number, number] => { const t = (Math.PI * i) / n; return [c + hw * Math.cos(t), sp + hw * Math.sin(t)]; }), 0.02);
    hood(c, hw, sp + hw, hw, 0.28);
    const q = near ? 4 : 2, r = 0.4;
    for (let j = 0; j < 4; j++) {
      m.paint(j % 2 ? GREEN : AMBER);
      const a0 = (j * Math.PI) / 2 + 0.08, a1 = ((j + 1) * Math.PI) / 2 - 0.08;
      poly([[c, mid], ...Array.from({ length: q + 1 }, (_, i): [number, number] => { const a = a0 + ((a1 - a0) * i) / q; return [c + r * Math.cos(a), mid + r * Math.sin(a)]; })], 0.035);
    }
    m.paint({ s: SURF.glass, c: 0x9a9488 }); poly([[c - 0.13, mid], [c, mid - 0.13], [c + 0.13, mid], [c, mid + 0.13]], 0.05);
  }
}

export default {
  id: 'osm:way/613809527',
  keepCorrections: true,
  style(st) { st.bands = false; st.cornice = 0; },
  draw: front,
} satisfies Site;
