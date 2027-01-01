import { SURF, at, type Edge, type MeshBuf, type Site, type Surf } from './_api.ts';
type Q = [number, number];
const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const flat = (m: MeshBuf, e: Edge, p: Q[], o: number) => m.faceTo(p.map(([s, y]) => at(e, s, y, o)), e.nx, 0, e.nz);
const rect = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
function box(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, o0 = 0, back = false) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  m.faceTo([at(e, s0, y1, o0), at(e, s1, y1, o0), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  m.faceTo([at(e, s0, y0, o0), at(e, s0, y0, d), at(e, s0, y1, d), at(e, s0, y1, o0)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, o0), at(e, s1, y0, d), at(e, s1, y1, d), at(e, s1, y1, o0)], e.tx, 0, e.tz);
  if (back) m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o0), at(e, s0, y1, o0)], -e.nx, 0, -e.nz);
}
function course(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lod: number) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  if (lod) return;
  m.faceTo([at(e, s0, y1, 0), at(e, s1, y1, 0), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, 0), at(e, s1, y0, 0), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
}
function ring(m: MeshBuf, e: Edge, c: number, y: number, r0: number, r1: number, d: number, n: number, a0 = 0, a1 = Math.PI, sides = false, o0 = 0) {
  const P = (r: number, a: number): Q => [c + Math.cos(a) * r, y + Math.sin(a) * r];
  for (let i = 0; i < n; i++) {
    const u = a0 + ((a1 - a0) * i) / n, v = a0 + ((a1 - a0) * (i + 1)) / n, w = (u + v) / 2;
    flat(m, e, [P(r0, u), P(r1, u), P(r1, v), P(r0, v)], d);
    if (!sides) continue;
    for (const [r, k] of [[r1, 1], [r0, -1]]) {
      const A = P(r, u), B = P(r, v);
      m.faceTo([at(e, A[0], A[1], o0), at(e, B[0], B[1], o0), at(e, B[0], B[1], d), at(e, A[0], A[1], d)], e.tx * Math.cos(w) * k, Math.sin(w) * k, e.tz * Math.cos(w) * k);
    }
  }
}
const hash = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };


const DK = S(0x8a6650, SURF.brick3), TONES = [0xa88468, 0xc6aa8c, 0xa07a64, 0xc0a080];

export default {
  id: 'osm:way/402050790',
  keepCorrections: true,
  style(st) { st.bands = false; },
  draw(k) {
    const { m, lod, mass: q } = k, w = k.detail.walls.find((x) => x.e.nx < -0.9);
    if (!w) return;
    const e = w.e, wall = w.style.wall, top = k.top, L = e.len, panels = (w.fit?.panels ?? []).filter((p) => p.win);
    m.paint(DK);
    course(m, e, 0, L, top - 1.25, top - 0.75, 0.04, lod);
    course(m, e, -0.1, L + 0.1, top - 0.4, top - 0.2, 0.2, lod);
    m.paint(S(0x8f7a66, SURF.dressed));
    box(m, e, -0.2, L + 0.2, top - 0.2, top + 0.05, 0.35, -0.3);
    m.paint(wall);
    for (const [a, b] of [[5.0, 5.4], [10.6, 11.0], [15.4, 16]]) box(m, e, a, b, q.y0 - 0.5, top - 0.4, 0.12);
    box(m, e, 0, 0.6, q.y0 + 2.6, top - 0.4, 0.12);
    for (const p of panels) {
      const win = p.win!, c = p.a + p.bw / 2, r = win.w / 2, lo = p.base + win.sill, hi = lo + win.h;
      if (lod === 2) continue;
      const rise = Math.min(r, win.h * 0.4), R = (r * r + rise * rise) / (2 * rise), sp = hi - rise, cy = hi - R, A = Math.asin(r / R), n = lod ? 6 : 16;
      for (let i = 0; i < n; i++) {
        m.paint(lod ? DK : S(i % 2 ? 0xa27c62 : 0xc0a080));
        ring(m, e, c, cy, R, R + 0.32, 0.06, 1, Math.PI / 2 - A + (2 * A * i) / n, Math.PI / 2 - A + (2 * A * (i + 1)) / n, !lod);
      }
      m.paint(S(0xa27c62));
      for (const d of [-1, 1]) box(m, e, Math.min(c + d * r, c + d * (r + 0.2)), Math.max(c + d * r, c + d * (r + 0.2)), lo, sp, 0.06);
      m.paint(DK); box(m, e, c - r - 0.3, c + r + 0.3, lo - 0.15, lo, 0.12);
      if (Math.abs(c - 8) < 1) {
        k.signs.push({ text: 'ROSE BOWL', p: at(e, c, lo + 0.3, 0.12), nx: e.nx, nz: e.nz, w: 1.4, h: 0.3, fg: 0xff4a30, bg: 0x2a1c1a, serif: false, lit: true });
        if (!lod) { m.paint(S(0xb8b6ae)); box(m, e, c - 0.35, c + 0.35, lo + 0.8, lo + 1.2, 0.35); m.paint(S(0x77756f, SURF.louver)); rect(m, e, c - 0.3, c + 0.3, lo + 0.85, lo + 1.15, 0.36); }
      }
    }
    if (lod) return;
    const busy = (s0: number, s1: number, y: number) => (s1 > 5.0 && s0 < 11.0 && y < q.y0 + 4.3) || (s0 < 1.5 && y < q.y0 + 2.6) ||
      panels.some((p) => { const c = p.a + p.bw / 2, r = p.win!.w / 2 + 0.4, lo = p.base + p.win!.sill; return s1 > c - r && s0 < c + r && y > lo - 0.4 && y < lo + p.win!.h + 0.4; });
    for (let i = 0; i < 420; i++) {
      const s = 0.6 + hash(i) * 14.2, y = q.y0 + Math.floor(hash(i + 500) * 42) * 0.16, len = 0.35 + hash(i + 900) * 0.35;
      if (busy(s, s + len, y)) continue;
      m.paint(S(TONES[i % 4])); rect(m, e, s, s + len, y, y + 0.13, 0.015);
    }
  },
} satisfies Site;
