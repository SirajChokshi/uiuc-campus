import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xecebe6 };
const GREEN: Surf = { s: SURF.panel, c: 0x5f7d68 };
const DARK: Surf = { s: SURF.metal, c: 0x3e322d };
const CONC: Surf = { s: SURF.concrete, c: 0xa8a49c };
const AC: Surf = { s: SURF.plain, c: 0xd6d5cf };
const GRILLE: Surf = { s: SURF.louver, c: 0x8d8f8e };
const VENT: Surf = { s: SURF.metal, c: 0x2c2d2f };

function draw(k: MassSite) {
  const w = k.detail.walls.find((w) => w.side === 'SW');
  if (!w?.fit) return;
  const e: Edge = w.e, m = k.m, st = k.detail.style, g = k.mass.y0, top = k.mass.y1, L = e.len;
  const P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  const quad = (a: number, b: number, y0: number, y1: number, o: number) => m.wall(e, a, b, y0, y1, a, y0, o);
  const box = (a: number, b: number, y0: number, y1: number, d: number) => (k.lod ? quad(a, b, y0, y1, d) : m.relief(e, a, b, y0, y1, d));
  const panels = w.fit.panels, flat = panels.filter((p) => p.win && !p.depth).sort((a, b) => a.s0 - b.s0);

  for (let i = 0; i + 1 < flat.length; i += 2) {
    const A = flat[i], B = flat[i + 1], v = A.win!;
    const a = A.s0, b = B.s1, c = (a + b) / 2, y0 = A.base + v.sill, y1 = y0 + v.h, foot = g + 0.12;
    m.paint(GREEN); quad(a, b, foot, A.base + 0.01, 0.02);
    if (k.lod === 2) continue;
    m.paint(CONC); box(a, b, g - 0.5, foot, 0.05);
    m.paint(WHITE);
    box(a - 0.07, a + 0.03, foot, y1 + 0.08, 0.06); box(b - 0.03, b + 0.07, foot, y1 + 0.08, 0.06);
    box(a - 0.07, b + 0.07, y1, y1 + 0.1, 0.06); box(a, b, y0 - 0.08, y0, 0.06);
    box(c - 0.09, c + 0.09, y0, y1, 0.06); box(c - 0.04, c + 0.04, foot, y0 - 0.08, 0.05);
    const inner = i % 4 === 0 ? B : A, s = (inner.s0 + inner.s1) / 2;
    m.paint(AC).ebox(e, s - 0.3, s + 0.3, y0 + 0.04, y0 + 0.44, 0, 0.36);
    m.paint(GRILLE); quad(s - 0.25, s + 0.25, y0 + 0.09, y0 + 0.39, 0.37);
    if (k.lod === 0) { m.paint(DARK).ebox(e, s - 0.02, s + 0.02, y0 - 0.12, y0 + 0.04, 0, 0.3); }
  }
  const doors = [...k.doors].sort((a, b) => a.s - b.s);
  if (k.lod < 2) {
    m.paint(DARK);
    for (const j of [1, 5]) if (flat[j + 1]) { const s = (flat[j].s1 + flat[j + 1].s0) / 2; box(s - 0.05, s + 0.05, g - 0.3, top - 0.1, 0.1); }
    if (doors.length === 4) { const s = (doors[1].s + doors[2].s) / 2; box(s - 0.05, s + 0.05, g - 0.3, top - 0.1, 0.1); }
  }
  if (k.lod < 2) for (const o of doors) {
    const a = o.s - o.w / 2, b = o.s + o.w / 2, y = o.ground + o.rise, t = y + o.h;
    const bar = (p: number, q: number, lo: number, hi: number, d = 0.16) => (k.lod ? quad(p, q, lo, hi, d) : m.ebox(e, p, q, lo, hi, 0.1, d));
    m.paint(WHITE);
    bar(a, a + 0.11, y, t); bar(b - 0.11, b, y, t); bar(a + 0.11, b - 0.11, t - 0.12, t);
    bar(a + 0.11, b - 0.11, y, y + 0.55, 0.15); bar(a + 0.11, b - 0.11, y + 1.25, y + 1.33, 0.15);
    box(a - 0.13, a, y, t, 0.19); box(b, b + 0.13, y, t, 0.19); box(a - 0.13, b + 0.13, t, t + 0.13, 0.19);
    if (k.lod === 0) {
      m.paint(DARK).ebox(e, b - 0.17, b - 0.13, y + 0.95, y + 1.12, 0.15, 0.21);
      m.paint(CONC).relief(e, a - 0.35, b + 0.35, y - 0.6, y + 0.07, 0.9);
    }
  }
  const ov = 0.45, roof = k.detail.roof;
  const H = (s: number, o: number) => { const [x, z] = pt2(e, s, o); return roof.heightAt(x, z); };
  const slope = H(L / 2, -2) - H(L / 2, -1), eave = H(L / 2, 0) + 0.02;
  for (const p of panels) {
    if (p.depth <= 0 || !p.win) continue;
    const left = p.s0 < L / 2, d = p.depth, sg = left ? -1 : 1;
    const U = (u: number, y: number, o: number) => P(left ? u : L - u, y, o);
    const w0 = p.s1 - p.s0, u0 = -ov, u1 = w0 + 0.15, out = d + ov, y = eave - slope * d;
    const A = U(u0, y, out), B = U(u1, y, out), C = U(u1, eave + slope * 0.4, -0.4), Dp = U(u0 + out + 0.4, eave + slope * 0.4, -0.4), F = U(u0, y, -0.4);
    m.paint(st.roof).faceTo([A, B, C, Dp], e.nx, 3, e.nz);
    m.faceTo([A, Dp, F], e.tx * sg, 3, e.tz * sg);
    const dn = (q: P3): P3 => [q[0], q[1] - 0.16, q[2]];
    m.paint(st.trim).faceTo([A, B, dn(B), dn(A)], e.nx, 0, e.nz);
    m.faceTo([A, F, dn(F), dn(A)], e.tx * sg, 0, e.tz * sg);
    m.faceTo([B, C, dn(C), dn(B)], -e.tx * sg, 0, -e.tz * sg);
    if (k.lod === 2) continue;
    m.faceTo([dn(A), dn(B), U(u1, y - 0.16, -0.4), dn(F)], 0, -1, 0);
    const sp = left ? p.s1 + 0.1 : p.s0 - 0.1;
    m.paint(DARK); box(sp - 0.05, sp + 0.05, g - 0.3, top - 0.1, 0.1);
    if (k.lod === 0) {
      const c = p.a + p.bw / 2, v = p.win, sill = p.base + v.sill;
      m.paint({ s: SURF.stone, c: shade(0xc8c2b6, 1) }).ebox(e, c - v.w / 2 - 0.08, c + v.w / 2 + 0.08, sill - 0.1, sill, d, d + 0.08);
    }
  }
  if (k.lod < 2) {
    m.paint(VENT);
    for (const [s, o] of [[2.2, -1.6], [L - 2.2, -1.6], [9.5, -3.4], [11.5, -3.6], [15.5, -3.5], [17.5, -3.3]]) {
      const y = H(s, o); m.ebox(e, s - 0.2, s + 0.2, y - 0.15, y + 0.22, o - 0.2, o + 0.2, 1);
    }
    if (k.lod === 0) for (const [s, o] of [[8.6, -3.2], [16.6, -3.2], [3.6, -0.6], [L - 3.6, -0.6]]) { const [x, z] = pt2(e, s, o); m.cyl(x, H(s, o) - 0.1, z, 0.06, 0.06, 0.55, 6); }
  }
}

export default { id: 'osm:way/174717485', keepCorrections: true, draw } satisfies Site;
