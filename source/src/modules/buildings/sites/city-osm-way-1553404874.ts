
import { SURF, at, type Edge, type MassSite, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.metal, c: 0x6e4a3c };
const HOOD: Surf = { s: SURF.metal, c: 0x7a5444 };
const INSIDE: Surf = { s: SURF.plain, c: 0x4a352c };
const FRAME: Surf = { s: SURF.plain, c: 0x4a403a };
const GLASS: Surf = { s: SURF.glass, c: 0x5a6c78 };
const SASH: Surf = { s: SURF.plain, c: 0x8a8478 };
const STACK: Surf = { s: SURF.metal, c: 0x6a6c6e };
const CAP: Surf = { s: SURF.metal, c: 0x8c8e90 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d0 };

const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const quad = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, 0, 0, o);

function prism(k: MassSite, e: Edge, s0: number, s1: number, sec: [number, number][]) {
  const m = k.m, n = sec.length;
  const co = sec.reduce((t, p) => t + p[0], 0) / n, cy = sec.reduce((t, p) => t + p[1], 0) / n;
  m.faceTo(sec.map(([o, y]) => at(e, s0, y, o)), -e.tx, 0, -e.tz);
  m.faceTo(sec.map(([o, y]) => at(e, s1, y, o)), e.tx, 0, e.tz);
  for (let i = 0; i < n; i++) {
    const [o0, y0] = sec[i], [o1, y1] = sec[(i + 1) % n];
    if (o0 <= 0 && o1 <= 0) continue;
    const d = (o0 + o1) / 2 - co;
    m.faceTo([at(e, s0, y0, o0), at(e, s1, y0, o0), at(e, s1, y1, o1), at(e, s0, y1, o1)], e.nx * d, (y0 + y1) / 2 - cy, e.nz * d);
  }
}

function hood(k: MassSite, e: Edge, c: number, hw: number, y0: number, y1: number, d: number) {
  const m = k.m, a = c - hw, b = c + hw, lip = y1 - 0.18, face = y1 - 0.62, t = 0.09;
  m.paint(HOOD);
  if (k.lod === 2) { m.ebox(e, a, b, face, y1, 0, d); return; }
  prism(k, e, a, b, [[0, face], [d, face], [d, lip], [0, y1]]);
  for (const s of [a, b - t]) prism(k, e, s, s + t, [[0, y0], [d * 0.55, y0 + 0.25], [d, face], [0, face]]);
  if (k.lod) return;
  m.paint(INSIDE).faceTo([at(e, a + t, face - 0.01, 0), at(e, b - t, face - 0.01, 0), at(e, b - t, face - 0.01, d), at(e, a + t, face - 0.01, d)], 0, -1, 0);
  m.paint(TRIM).ebox(e, a - 0.03, b + 0.03, lip - 0.06, lip + 0.01, d - 0.05, d + 0.03);
  m.ebox(e, a - 0.02, b + 0.02, face - 0.02, face + 0.05, d - 0.05, d + 0.02);
}

function bay(k: MassSite, e: Edge) {
  const m = k.m, g = k.mass.y0, c = along(e, -1289, 2187.5), hw = 1.5, a = c - hw, b = c + hw;
  const y0 = g + 0.7, y1 = g + 2.4, o0 = 0.45, o1 = 0.85;
  const O = (y: number) => o0 + ((o1 - o0) * (y - y0)) / (y1 - y0);
  const F = (s0: number, s1: number, v0: number, v1: number, lift: number) =>
    m.faceTo([at(e, s0, v0, O(v0) + lift), at(e, s1, v0, O(v0) + lift), at(e, s1, v1, O(v1) + lift), at(e, s0, v1, O(v1) + lift)], e.nx, -0.3, e.nz);
  m.paint(SASH);
  prism(k, e, a, b, [[0, y0], [o0, y0], [o1, y1], [0, y1]]);
  m.paint(HOOD);
  prism(k, e, a - 0.1, b + 0.1, [[0, y1], [o1 + 0.12, y1], [o1 + 0.12, y1 + 0.16], [0, y1 + 0.4]]);
  m.paint(GLASS);
  F(a + 0.08, b - 0.08, y0 + 0.08, y1 - 0.08, 0.015);
  if (k.lod === 2) return;
  m.paint(SASH);
  for (let i = 1; i < 4; i++) { const s = a + (2 * hw * i) / 4; F(s - 0.04, s + 0.04, y0, y1, 0.03); }
  F(a, b, y0 + 1.1, y0 + 1.17, 0.035);
  if (k.lod) return;
  m.paint(GLASS);
  for (const [s, q] of [[a - 0.01, -1], [b + 0.01, 1]] as const)
    m.faceTo([at(e, s, y0 + 0.1, 0.06), at(e, s, y0 + 0.1, O(y0 + 0.1) - 0.07), at(e, s, y1 - 0.1, O(y1 - 0.1) - 0.07), at(e, s, y1 - 0.1, 0.06)], e.tx * q, 0, e.tz * q);
  m.paint(TRIM).ebox(e, a - 0.04, b + 0.04, y0 - 0.1, y0, 0, o0 + 0.04);
}

function stack(k: MassSite, x: number, z: number, h: number) {
  const r = k.detail.roof, y = r.top - ((r.top - r.eave) * Math.abs(z - 2206.85)) / 7.55, n = k.lod ? 5 : 10;
  k.m.paint(STACK).cyl(x, y - 0.2, z, 0.13, 0.13, h + 0.2, n, k.lod > 0);
  if (k.lod) return;
  k.m.paint(CAP).cyl(x, y - 0.2, z, 0.26, 0.15, 0.35, n, false);
  k.m.cyl(x, y + h + 0.08, z, 0.22, 0.03, 0.14, n, false);
  k.m.paint(STACK).cyl(x, y + h, z, 0.05, 0.05, 0.1, 4, false);
}

function trim(k: MassSite, e: Edge, eave: boolean, s0 = 0, s1 = e.len) {
  const m = k.m, g = k.mass.y0, top = k.detail.roof.eave;
  if (k.lod === 2) return;
  m.paint(TRIM);
  for (const [a, b] of [[s0 - 0.03, s0 + 0.16], [s1 - 0.16, s1 + 0.03]]) {
    if (k.lod) quad(k, e, a, b, g - 0.3, top, 0.04); else m.relief(e, a, b, g - 0.3, top, 0.04);
  }
  if (!eave) return;
  m.ebox(e, s0 - 0.25, s1 + 0.25, top - 0.26, top - 0.07, 0.22, 0.4);
  if (k.lod) return;
  for (const s of [s0 + 0.45, s1 - 0.45]) {
    m.relief(e, s - 0.05, s + 0.05, g, top - 0.55, 0.12);
    m.beam(at(e, s, top - 0.55, 0.06), at(e, s, top - 0.22, 0.3), 0.1);
  }
}

function casings(k: MassSite) {
  if (k.lod) return;
  k.m.paint(TRIM);
  for (const w of k.detail.walls) for (const p of w.fit?.panels ?? []) {
    if (!p.win || (k.mass.part === 1 && w.e.nx < -0.9)) continue;
    const c = (p.s0 + p.s1) / 2, a = c - p.win.w / 2, b = c + p.win.w / 2, y0 = p.base + p.win.sill, y1 = y0 + p.win.h, t = 0.08;
    k.m.relief(w.e, a - t, b + t, y1, y1 + t, 0.05);
    k.m.relief(w.e, a - t, b + t, y0 - t, y0, 0.07);
    k.m.relief(w.e, a - t, a, y0, y1, 0.05);
    k.m.relief(w.e, b, b + t, y0, y1, 0.05);
  }
  for (const o of k.doors) {
    const y = Math.min(o.ground + o.rise + o.h + 0.35, k.detail.roof.eave - 0.6);
    k.m.paint(FRAME).ebox(o.wall.e, o.s - 0.16, o.s + 0.16, y, y + 0.22, 0, 0.18);
    k.m.paint(LAMP); quad(k, o.wall.e, o.s - 0.13, o.s + 0.13, y + 0.02, y + 0.15, 0.19);
  }
}

export default {
  id: 'osm:way/1553404874',
  keepCorrections: true,
  draw(k) {
    const g = k.mass.y0;
    for (const w of k.detail.walls) {
      const e = w.e;
      if (k.mass.part === 1) {
        if (e.nz > 0.9) continue;
        trim(k, e, Math.abs(e.nx) > 0.9);
        if (e.nz < -0.9) bay(k, e);
        if (e.nx < -0.9) for (const z of [2191.8, 2196.2]) hood(k, e, along(e, -1296.7, z), 0.72, g + 1.45, g + 2.95, 0.95);
      } else {
        if (e.nz < -0.9) trim(k, e, true, 0, 11.6);
        else trim(k, e, e.nz > 0.9);
      }
    }
    if (k.mass.part === 0 && k.lod < 2) {
      for (const [x, z, h] of [[-1293.5, 2205.6, 1.1], [-1292, 2207.6, 0.9], [-1287.5, 2209.6, 1.0], [-1280.5, 2208.4, 0.8], [-1267, 2209, 1.0]]) stack(k, x, z, h);
    }
    casings(k);
  },
  collide(k) {
    if (k.mass.part !== 1) return;
    const w = k.detail.walls.find((q) => q.e.nz < -0.9);
    if (!w) return;
    const c = along(w.e, -1289, 2187.5);
    k.m.ebox(w.e, c - 1.5, c + 1.5, k.mass.y0 + 0.7, k.mass.y0 + 2.5, 0, 0.7);
  },
} satisfies Site;
