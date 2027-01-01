import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const WHITE = sf(SURF.plain, 0xe9e8e3), GALV = sf(SURF.plain, 0xa3a8ab), STEEL = sf(SURF.plain, 0x80858a);
function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d = 0.04) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d); else k.m.wall(e, s0, s1, y0, y1, 0, 0, d + 0.04);
}
function bin(k: MassSite, x: number, z: number, to: P3, r = 1.15, col = false) {
  const m = k.m, g = k.groundY(x, z);
  if (col) { m.cyl(x, g - 0.5, z, r, r, 5, 6); return; }
  if (k.lod === 2) {
    m.paint(GALV).cyl(x, g + 1.6, z, r, r, 2.7, 5, false);
    m.cyl(x, g + 4.3, z, r, 0, 0.9, 5, false);
    m.paint(STEEL).box(x, g - 0.5, z, r, 2.2, r, 1, 0, 3);
    return;
  }
  const n = [12, 8][k.lod];
  m.paint(GALV).cyl(x, g + 2.1, z, r, r, 2.2, n, false);
  m.paint(sf(SURF.plain, 0xb9bdc0)).cyl(x, g + 4.3, z, r + 0.03, 0.28, 0.75, n, true);
  m.paint(sf(SURF.plain, 0x9a9fa2)).cyl(x, g + 0.85, z, 0.18, r, 1.25, n, false);
  const l = r * 0.68;
  m.paint(STEEL);
  for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) m.box(x + a * l, g - 0.5, z + b * l, 0.1, 2.8, 0.1, 1, 0, 3);
  m.paint(GALV).beam([x, g + 0.9, z], to, 0.14);
  if (k.lod) return;
  m.paint(sf(SURF.concrete, 0xa9a69d)).box(x, g - 0.6, z, r * 2.3, 0.72, r * 2.3);
  m.paint(sf(SURF.plain, 0x92979a));
  for (const h of [2.8, 3.55]) m.cyl(x, g + h, z, r + 0.02, r + 0.02, 0.06, n, false);
  m.paint(STEEL);
  for (const [a, b, c, d] of [[1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1], [-1, 1, 1, 1]]) m.beam([x + a * l, g + 0.2, z + b * l], [x + c * l, g + 1.9, z + d * l], 0.04);
}
function corners(k: MassSite, w: Wall, c: Surf = WHITE) {
  if (k.lod) return;
  const e = w.e, y = k.mass.y1;
  k.m.paint(c);
  for (const r of w.runs) {
    if (r.hide > y - 1) continue;
    if (r.s0 < 0.05) k.m.relief(e, 0, 0.14, k.mass.foot - 0.3, y, 0.03);
    if (r.s1 > e.len - 0.05) k.m.relief(e, e.len - 0.14, e.len, k.mass.foot - 0.3, y, 0.03);
  }
}

const RUST = [0x7d665c, 0x75605a, 0x86736a, 0x9d9a96, 0x948f8a].map((c) => sf(SURF.seam, c));
const hash = (i: number) => { const v = Math.sin(i * 127.1 + 3.7) * 43758.5453; return v - Math.floor(v); };
const lerp = (a: P3, b: P3, t: number, up: number): P3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t + up, a[2] + (b[2] - a[2]) * t];

function rust(k: MassSite) {
  const n = [44, 20, 6][k.lod], up = [0.02, 0.04, 0.08][k.lod];
  k.detail.roof.faces.forEach((f, fi) => {
    if (f.length !== 4) return;
    const hi = f.filter((p) => p[1] > k.mass.y1 + 0.8).sort((a, b) => a[0] - b[0]), lo = f.filter((p) => p[1] <= k.mass.y1 + 0.8).sort((a, b) => a[0] - b[0]);
    if (hi.length !== 2) return;
    for (let i = 0; i < n; i++) {
      const t0 = i / n, t1 = (i + 1) / n, bare = 0.12 + 0.55 * Math.max(0, 1 - t0 / 0.35) + 0.15 * Math.sin(t0 * 17 + fi);
      const rows = k.lod === 2 ? 1 : 2, cut = 0.3 + 0.4 * hash(fi * 90 + i);
      for (let j = 0; j < rows; j++) {
        const h = 0.6 * hash(fi * 500 + i) + 0.4 * hash(fi * 700 + i * 7 + j), col = h < bare ? 3 + (i % 2) : Math.floor(hash(fi * 300 + i + j * 0.5) * 3);
        const a = j ? cut : 0, b = j || rows === 1 ? 1 : cut;
        const A = lerp(hi[0], hi[1], t0, 0), B = lerp(lo[0], lo[1], t0, 0), C = lerp(hi[0], hi[1], t1, 0), D = lerp(lo[0], lo[1], t1, 0);
        k.m.paint(RUST[col]).faceTo([lerp(A, B, a, up), lerp(A, B, b, up), lerp(C, D, b, up), lerp(C, D, a, up)], 0, 1, 0);
      }
    }
  });
}

function feed(k: MassSite, col = false) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9);
  if (!w) return;
  const c = w.e.len / 2, p = at(w.e, c, 0, 2.3);
  bin(k, p[0], p[2], at(w.e, c, k.mass.y1 - 0.6, 0), 1.0, col);
}

export default {
  id: 'overture:-795_1906',
  draw(k) {
    rust(k);
    feed(k);
    for (const w of k.detail.walls) {
      const e = w.e, cut = w.fit?.cuts[0];
      if (e.nz > 0.9 && cut) {
        const y = Math.max(cut.y1, k.model.base + 2.5), top = Math.min(y, k.mass.y1 - 0.2);
        k.m.paint(sf(SURF.plain, 0x2e2b28)).wall(e, cut.s0, cut.s1, k.model.base - 0.5, y, 0, 0, -4.4);
        if (k.lod < 2) {
          k.m.paint(sf(SURF.plain, 0x45403b));
          k.m.faceTo([at(e, cut.s0 + 0.05, k.model.base - 0.5, -0.1), at(e, cut.s0 + 0.05, k.model.base - 0.5, -4.4), at(e, cut.s0 + 0.05, y, -4.4), at(e, cut.s0 + 0.05, y, -0.1)], e.tx, 0, e.tz);
          k.m.faceTo([at(e, cut.s1 - 0.05, k.model.base - 0.5, -0.1), at(e, cut.s1 - 0.05, k.model.base - 0.5, -4.4), at(e, cut.s1 - 0.05, y, -4.4), at(e, cut.s1 - 0.05, y, -0.1)], -e.tx, 0, -e.tz);
        }
        k.m.paint(sf(SURF.metal_corrugated, 0xcfd0cc));
        strip(k, e, cut.s0 - (cut.s1 - cut.s0) - 0.1, cut.s0 - 0.1, k.model.base + 0.1, top, 0.12);
        if (!k.lod) k.m.paint(STEEL).relief(e, cut.s0 - (cut.s1 - cut.s0) - 0.3, cut.s1 + 0.2, top + 0.02, top + 0.14, 0.16);
      }
      corners(k, w);
    }
  },
  collide(k) { feed(k, true); },
} satisfies Site;
