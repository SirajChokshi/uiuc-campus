import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const TRIM: Surf = { s: SURF.plain, c: 0x7a2c3c };
const IRON: Surf = { s: SURF.metal, c: 0x2a2a2a };
type Prof = [number, number][];

function arc(k: MassSite, s0: number, s1: number, y: number, rise: number): Prof {
  const n = [14, 7, 4][k.lod], out: Prof = [];
  for (let i = 0; i <= n; i++) {
    const a = (Math.PI * i) / n;
    out.push([(s0 + s1) / 2 - (Math.cos(a) * (s1 - s0)) / 2, y + Math.sin(a) * rise]);
  }
  return out;
}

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

const RED: Surf = { s: SURF.plain, c: 0x9a3a2c };

function build(k: MassSite) {
  const e = edgeAB([1054, -504], [1054, -514.7]), south = edgeAB([1044.5, -504], [1054, -504]), y = k.model.base, b = k.m;
  crest(k, south, [[0, 4.7], [2.0, 4.7], ...arc(k, 2.0, 7.0, 4.7, 1.9).slice(1), [8.2, 4.7], [8.2, 5.25], [9.5, 5.25]], 0.16);
  crest(k, e, [[0, 5.25], [1.3, 5.25], [1.3, 4.7], [2.5, 4.7], ...arc(k, 2.5, 7.7, 4.7, 1.9).slice(1), [10.7, 4.7]], 0.16);
  rim(k, 4.7, (q) => q.nx > 0.9 || q.nz > 0.9, 0.14);
  if (k.lod === 2) return;
  b.paint(k.detail.style.wall).box(1053.36, k.mass.y1, -504.64, 1.24, 1.1, 1.24);
  b.paint(TRIM).box(1053.39, y + 5.09, -504.67, 1.38, 0.17, 1.38, 1, 0, 0);
  if (k.lod === 0) { b.ebox(e, 0.58, 0.72, y + 4.62, y + 4.76, 0, 0.28); b.ebox(south, 8.78, 8.92, y + 4.62, y + 4.76, 0, 0.28); }
  b.relief(e, 1.45, 2.55, y + 1.16, y + 1.3, 0.1, k.lod > 0); b.relief(south, 6.75, 7.85, y + 1.16, y + 1.3, 0.1, k.lod > 0);
  grille(k, e, 2.0, 1.1, 1.3);
  vent(k, south, 7.3);
}

function bay(k: MassSite) {
  const y = k.model.base, b = k.m;
  const front = edgeAB([1056.3, -507.4], [1056.3, -511.3]), left = edgeAB([1054, -507.4], [1056.3, -507.4]), right = edgeAB([1056.3, -511.3], [1054, -511.3]);
  if (k.lod === 2) { crest(k, left, [[0, 3.75], [2.3, 3.75]], 0.18); crest(k, front, [[0, 3.75], [3.9, 3.75]], 0.18); }
  else {
    crest(k, left, [[0, 3.75], [1.8, 3.75], [1.8, 4.0], [2.3, 4.0]], 0.18, (s) => s > 1.8);
    crest(k, front, [[0, 4.0], [0.5, 4.0], [0.5, 3.75], [3.9, 3.75]], 0.18, (s) => s < 0.5);
  }
  crest(k, right, [[0, 3.75], [2.3, 3.75]], 0.18);
  if (k.lod === 2) return;
  for (const [w, s, h] of [[front, 2.1, 1.5], [left, 1.0, 0.85], [right, 1.15, 0.85]] as [Edge, number, number][]) {
    frame(k, w, s, 2 * h, 1.2, 1.6, RED, 0.1);
    if (k.lod === 0) for (const d of [-1, 1]) b.paint(RED).relief(w, s + (d * h) / 3 - 0.05, s + (d * h) / 3 + 0.05, y + 1.2, y + 2.8, 0.04);
    b.paint(TRIM).relief(w, s - h - 0.12, s + h + 0.12, y + 1.04, y + 1.2, 0.12, k.lod > 0);
  }
}

export default {
  id: 'osm:way/904629574',
  keepCorrections: true,
  style(st) { st.trimGiven = false; },
  draw(k) { if (k.mass.part === 0) build(k); else if (k.mass.part === 1) bay(k); },
} satisfies Site;
