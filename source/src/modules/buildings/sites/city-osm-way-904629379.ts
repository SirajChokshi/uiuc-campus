import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0x2c4f4c };
const IRON: Surf = { s: SURF.metal, c: 0x2a2c2c };
type Prof = [number, number][];

function crest(k: MassSite, e: Edge, p: Prof, cap = 0.1, bare?: (s: number) => boolean) {
  const wall = k.detail.style.wall, b = k.m, y0 = k.model.base, lo = k.mass.y1 - 0.02, t = 0.3, f = 0.045, c = 0.03, foot = lo - 0.16;
  const Q = (q: P3[], x: number, y: number, z: number) => b.faceTo(q, x, y, z);
  for (let i = 0; i < p.length - 1; i++) {
    const [s0, h0] = p[i], [s1, h1] = p[i + 1], a = y0 + h0, d = y0 + h1;
    if (s1 - s0 < 1e-3) {
      const g = d > a ? -1 : 1;
      b.paint(wall); Q([at(e, s0, Math.min(a, d), f), at(e, s0, Math.min(a, d), -t), at(e, s0, Math.max(a, d), -t), at(e, s0, Math.max(a, d), f)], e.tx * g, 0, e.tz * g);
      continue;
    }
    b.paint(wall);
    Q([at(e, s0, foot, f), at(e, s1, foot, f), at(e, s1, d, f), at(e, s0, a, f)], e.nx, 0, e.nz);
    if (k.lod < 2) Q([at(e, s0, lo, -t), at(e, s1, lo, -t), at(e, s1, d, -t), at(e, s0, a, -t)], -e.nx, 0, -e.nz);
    if (bare?.((s0 + s1) / 2)) { if (k.lod < 2) Q([at(e, s0, a, f), at(e, s1, d, f), at(e, s1, d, -t), at(e, s0, a, -t)], 0, 1, 0); continue; }
    b.paint(TRIM);
    Q([at(e, s0, a - cap, f + c), at(e, s1, d - cap, f + c), at(e, s1, d, f + c), at(e, s0, a, f + c)], e.nx, 0, e.nz);
    if (k.lod < 2) Q([at(e, s0, a, f + c), at(e, s1, d, f + c), at(e, s1, d, -t), at(e, s0, a, -t)], 0, 1, 0);
  }
  if (k.lod === 2) return;
  b.paint(wall);
  for (const [i, g] of [[0, -1], [p.length - 1, 1]]) {
    const [s, h] = p[i];
    Q([at(e, s, foot, f), at(e, s, foot, -t), at(e, s, y0 + h, -t), at(e, s, y0 + h, f)], e.tx * g, 0, e.tz * g);
  }
}

function grille(k: MassSite, e: Edge, s: number, w: number, sill: number) {
  if (k.lod === 2) return;
  const b = k.m.paint(IRON), y = k.model.base + sill - 0.5, o = 0.16;
  if (k.lod === 1) { b.faceTo([at(e, s - w / 2, y + 0.3, o), at(e, s + w / 2, y + 0.3, o), at(e, s + w / 2, y + 0.4, o), at(e, s - w / 2, y + 0.4, o)], e.nx, 0, e.nz); return; }
  b.ebox(e, s - w / 2, s + w / 2, y + 0.36, y + 0.4, o - 0.03, o);
  b.ebox(e, s - w / 2, s + w / 2, y, y + 0.04, 0, o);
  const n = Math.round(w / 0.16);
  for (let i = 0; i <= n; i++) { const x = s - w / 2 + (w * i) / n; b.ebox(e, x - 0.012, x + 0.012, y, y + 0.4, o - 0.025, o, 3); }
}

function frame(k: MassSite, e: Edge, s: number, w: number, sill: number, h: number, paint: Surf = TRIM, t = 0.1) {
  if (k.lod === 2) return;
  const b = k.m.paint(paint), y = k.model.base + sill, a = s - w / 2, z = s + w / 2;
  b.relief(e, a - t, z + t, y + h, y + h + t, 0.05, k.lod > 0);
  b.relief(e, a - t - 0.04, z + t + 0.04, y - t, y, 0.09, k.lod > 0);
  if (k.lod > 0) return;
  b.relief(e, a - t, a, y, y + h, 0.05);
  b.relief(e, z, z + t, y, y + h, 0.05);
}

function vent(k: MassSite, e: Edge, s: number) {
  if (k.lod > 0) return;
  const y = k.model.base + 0.25;
  k.m.paint({ s: SURF.glass, c: 0x4a5056 }).relief(e, s - 0.35, s + 0.35, y, y + 0.42, 0.02);
}

function rim(k: MassSite, h: number, skip: (e: Edge) => boolean, cap = 0.08) {
  for (const w of k.detail.walls) if (!w.ring && !skip(w.e)) crest(k, w.e, [[0, h], [w.e.len, h]], cap);
}

function stack(k: MassSite, x: number, z: number, w: number, top: number, wall: Surf = k.detail.style.wall) {
  const y = k.mass.y1, h = k.model.base + top - y;
  k.m.paint(wall).box(x, y, z, w, h, w);
  if (k.lod < 2) k.m.paint({ s: SURF.concrete, c: 0x6e6862 }).box(x, y + h, z, w + 0.1, 0.1, w + 0.1);
}

function shallow(k: MassSite, s0: number, s1: number, y: number, rise: number): Prof {
  const n = [10, 6, 3][k.lod], out: Prof = [];
  for (let i = 0; i <= n; i++) { const t = (2 * i) / n - 1; out.push([s0 + ((s1 - s0) * i) / n, y + rise * (1 - t * t)]); }
  return out;
}

function build(k: MassSite) {
  const e = edgeAB([1053.4, -473.5], [1053.4, -483.8]), y = k.model.base, b = k.m;
  const A = [2.9, 5.3, 7.6, 9.8], H = [4.95, 4.9, 4.85];
  const p: Prof = [[0, 5.0], [2.9, 5.0]];
  for (let i = 0; i < 3; i++) p.push(...shallow(k, A[i], A[i + 1], H[i], 0.38));
  p.push([9.8, 4.75], [10.3, 4.75]);
  crest(k, e, p, 0.13);
  rim(k, 4.75, (q) => q.nx > 0.9, 0.12);
  stack(k, 1049.5, -474.3, 0.8, 6.6);
  if (k.lod === 2) return;
  b.paint(TRIM);
  A.forEach((s, i) => b.relief(e, s - 0.06, s + 0.06, y + 3.6, y + (i ? H[i - 1] : 5.0), 0.07, true));
  grille(k, e, 5.9, 1.7, 1.3);
  grille(k, e, 8.9, 1.0, 1.3);
  vent(k, e, 8.9);
}

function bay(k: MassSite) {
  const y = k.model.base, b = k.m, lite = k.lod > 0;
  const front = edgeAB([1054.8, -473.5], [1054.8, -476.4]), side = edgeAB([1053.4, -473.5], [1054.8, -473.5]), back = edgeAB([1054.8, -476.4], [1053.4, -476.4]);
  for (const w of [front, side, back]) crest(k, w, [[0, 4.75], [w.len, 4.75]], 0.1);
  if (k.lod === 2) return;
  b.paint(k.detail.style.wall);
  for (const w of [front, side, back]) b.relief(w, w === side ? 0 : -0.1, w === back ? w.len : w.len + 0.1, y + 4.4, y + 4.55, 0.1, lite);
  const white: Surf = { s: SURF.plain, c: 0xe8e4da };
  frame(k, front, 1.45, 2.1, 1.4, 1.7, white, 0.08);
  b.paint(TRIM).relief(front, 0.28, 2.62, y + 1.24, y + 1.4, 0.13, lite);
  vent(k, front, 1.45);
}

export default {
  id: 'osm:way/904629379',
  keepCorrections: true,
  style(st) { st.trimGiven = false; },
  draw(k) { if (k.mass.part === 0) build(k); else if (k.mass.part === 1) bay(k); },
} satisfies Site;
