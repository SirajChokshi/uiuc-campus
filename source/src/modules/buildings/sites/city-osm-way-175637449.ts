import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type Site, type Surf, type XZ } from './_api.ts';

const RAIL: Surf = { s: SURF.plain, c: 0x4a4642 };
const DECK: Surf = { s: SURF.stucco, c: 0xcfc6b6 };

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

export default {
  id: 'osm:way/175637449',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part !== 0) return;
    joints(k, [0.9, 2.3, 4.0, 5.4, 7.1, 8.5]);
    for (const [x, n] of [[594, -1], [604.8, 1]]) for (const f of [1, 2]) {
      const y = k.model.base + 3.1 * f;
      deck(k, [x, 79.75], [n, 0], 4.5, 2.0, y);
      deck(k, [x, 91], [n, 0], 8, 2.0, y);
    }
  },
} satisfies Site;
