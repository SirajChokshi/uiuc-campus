import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type XZ } from './_api.ts';

const RAIL: Surf = { s: SURF.plain, c: 0x4a4642 };
const DECK: Surf = { s: SURF.stucco, c: 0xdccbb0 };
const CORE: Surf = { s: SURF.stucco, c: 0xb8a08c };
const WOOD: Surf = { s: SURF.plain, c: 0x7a6a58 };

function rail(k: MassSite, e: Edge, y: number) {
  const m = k.m.paint(RAIL), L = e.len;
  const bar = (s0: number, s1: number, a: number, b: number) => {
    m.faceTo([at(e, s0, a), at(e, s1, a), at(e, s1, b), at(e, s0, b)], e.nx, 0, e.nz);
    m.faceTo([at(e, s0, a), at(e, s1, a), at(e, s1, b), at(e, s0, b)], -e.nx, 0, -e.nz);
  };
  if (k.lod > 1) return;
  const n = k.lod ? 3 : 6;
  for (let i = 1; i <= n; i++) { const h = y + (1.05 * i) / n; bar(0, L, h - (k.lod ? 0.12 : 0.06), h); }
  if (!k.lod) { const p = Math.max(1, Math.round(L / 1.8)); for (let i = 0; i <= p; i++) { const s = Math.min(L - 0.06, (L * i) / p); bar(s, s + 0.06, y, y + 1.05); } }
}

function deck(k: MassSite, c: XZ, n: XZ, w: number, d: number, y: number, open: [boolean, boolean] = [false, false]) {
  const t: XZ = [n[1], -n[0]], a: XZ = [c[0] - (t[0] * w) / 2, c[1] - (t[1] * w) / 2], b: XZ = [c[0] + (t[0] * w) / 2, c[1] + (t[1] * w) / 2];
  const e = edgeAB(a, b);
  k.m.paint(DECK).ebox(e, 0, w, y - 0.35, y, 0, d);
  rail(k, edgeAB(pt2(e, 0, d - 0.05), pt2(e, w, d - 0.05)), y);
  if (open[0]) rail(k, edgeAB(pt2(e, 0.05, 0), pt2(e, 0.05, d - 0.05)), y);
  if (open[1]) rail(k, edgeAB(pt2(e, w - 0.05, 0), pt2(e, w - 0.05, d - 0.05)), y);
}

function joints(k: MassSite, hs: number[]) {
  if (k.lod > 0) return;
  k.m.paint({ s: SURF.plain, c: 0x8c8478 });
  for (const w of k.detail.walls) for (const r of w.runs) for (const h of hs) {
    const y = k.model.base + h;
    if (r.hide < y) k.m.wall(w.e, r.s0, r.s1, y - 0.025, y + 0.025, 0, 0, 0.02);
  }
}

function lattice(k: MassSite) {
  const m = k.m, e = edgeAB([621.5, 67.4], [615.5, 67.5]), c = 3, hw = 2.0, y = k.top + 0.7, rise = 2.4;
  m.paint(CORE).ebox(e, c - hw, c + hw, k.mass.y1 - 0.2, y, -0.3, 0.02);
  m.paint(RAIL);
  const Q = (s: number, h: number): P3 => at(e, c + s, y + h, -0.1);
  const t = k.lod > 1 ? 0.2 : 0.12;
  m.beam(Q(-hw, 0), Q(0, rise), t); m.beam(Q(hw, 0), Q(0, rise), t);
  if (k.lod > 1) return;
  const n = k.lod ? 3 : 6;
  for (let i = 1 - n; i < n; i++) { const s = (hw * i) / n; m.beam(Q(s, 0), Q(s, rise * (1 - Math.abs(s) / hw)), 0.06); }
  for (let i = 1; i < n; i++) { const h = (rise * i) / n, s = hw * (1 - i / n); m.beam(Q(-s, h), Q(s, h), 0.06); }
}

function ramp(k: MassSite) {
  if (k.lod > 1) return;
  for (const x of [616.1, 620.9]) {
    const z0 = 67.3, z1 = 62.5, g0 = k.groundY(x, z0), g1 = k.groundY(x, z1);
    k.m.paint({ s: SURF.concrete, c: 0xb5b0a6 }).box(x, Math.min(g0, g1) - 0.5, (z0 + z1) / 2, 0.25, 0.8, z0 - z1);
    k.m.paint(WOOD).beam([x, g0 + 1.0, z0], [x, g1 + 0.9, z1], 0.1);
    if (!k.lod) for (let i = 0; i <= 3; i++) { const z = z0 + ((z1 - z0) * i) / 3, g = k.groundY(x, z); k.m.box(x, g, z, 0.1, 1.0, 0.1, 1, 0, 3); }
  }
}

const DECKS: [number, number, number, number, number][] = [
  [612.45, 75.6, -1, 3.0, 1.3], [613.65, 81.2, -1, 7.8, 1.3], [614.95, 88.8, -1, 7.0, 1.3], [614.25, 95.3, -1, 5.6, 1.2], [613.25, 99.3, -1, 2.0, 1.0],
  [625.4, 75.6, 1, 2.2, 1.2], [624.3, 79.5, 1, 5.6, 1.3], [623.3, 85.7, 1, 6.5, 1.3], [624.45, 93.2, 1, 8.3, 1.3], [625.8, 98.5, 1, 2.0, 1.5],
];

export default {
  id: 'osm:way/175637437',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    lattice(k);
    ramp(k);
    joints(k, [3.25, 6.65, 10.05]);
    for (const [x, z, n, w, d] of DECKS) for (const f of [1, 2]) deck(k, [x, z], [n, 0], w, d, k.model.base + 0.9 + 3.4 * f, [true, true]);
  },
} satisfies Site;
