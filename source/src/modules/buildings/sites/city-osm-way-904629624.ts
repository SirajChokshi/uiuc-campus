import { SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';
const TRIM: Surf = { s: SURF.plain, c: 0xa88a58 };
const IRON: Surf = { s: SURF.metal, c: 0x6a3a2c };
type Prof = [number, number][];

function crest(k: MassSite, e: Edge, p: Prof, cap = 0.1, wall: Surf = k.detail.style.wall) {
  const b = k.m, y0 = k.model.base, lo = k.mass.y1 - 0.02, t = 0.3, f = 0.012, c = 0.03;
  const Q = (q: P3[], x: number, y: number, z: number) => b.faceTo(q, x, y, z);
  for (let i = 0; i < p.length - 1; i++) {
    const [s0, h0] = p[i], [s1, h1] = p[i + 1], a = y0 + h0, d = y0 + h1;
    if (s1 - s0 < 1e-3) {
      const g = d > a ? -1 : 1;
      b.paint(wall); Q([at(e, s0, Math.min(a, d), f), at(e, s0, Math.min(a, d), -t), at(e, s0, Math.max(a, d), -t), at(e, s0, Math.max(a, d), f)], e.tx * g, 0, e.tz * g);
      continue;
    }
    b.paint(wall);
    Q([at(e, s0, lo, f), at(e, s1, lo, f), at(e, s1, d, f), at(e, s0, a, f)], e.nx, 0, e.nz);
    if (k.lod < 2) Q([at(e, s0, lo, -t), at(e, s1, lo, -t), at(e, s1, d, -t), at(e, s0, a, -t)], -e.nx, 0, -e.nz);
    b.paint(TRIM);
    Q([at(e, s0, a - cap, f + c), at(e, s1, d - cap, f + c), at(e, s1, d, f + c), at(e, s0, a, f + c)], e.nx, 0, e.nz);
    if (k.lod < 2) Q([at(e, s0, a, f + c), at(e, s1, d, f + c), at(e, s1, d, -t), at(e, s0, a, -t)], 0, 1, 0);
  }
  if (k.lod === 2) return;
  b.paint(wall);
  for (const [i, g] of [[0, -1], [p.length - 1, 1]]) {
    const [s, h] = p[i];
    Q([at(e, s, lo, f), at(e, s, lo, -t), at(e, s, y0 + h, -t), at(e, s, y0 + h, f)], e.tx * g, 0, e.tz * g);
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

const GREEN: Surf = { s: SURF.plain, c: 0x2f6a58 }, WHITE: Surf = { s: SURF.plain, c: 0xeeeee6 };

function awning(k: MassSite, e: Edge, s0: number, s1: number) {
  const b = k.m, y = k.model.base, hi = y + 3.45, lo = y + 3.0, d = 2.0, n = [14, 8, 1][k.lod];
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, c = s0 + ((s1 - s0) * (i + 1)) / n;
    b.paint(i % 2 ? WHITE : GREEN);
    const q: P3[] = [at(e, a, hi, 0), at(e, c, hi, 0), at(e, c, lo, d), at(e, a, lo, d)];
    const v: P3[] = [at(e, a, lo, d), at(e, c, lo, d), at(e, c, lo - 0.28, d), at(e, a, lo - 0.28, d)];
    b.faceTo(q, 0, 1, 0); b.faceTo(v, e.nx, 0, e.nz);
    if (k.lod < 2) { b.faceTo(q, 0, -1, 0); b.faceTo(v, -e.nx, 0, -e.nz); }
  }
  b.paint(GREEN);
  for (const [s, g] of [[s0, -1], [s1, 1]]) {
    const q: P3[] = [at(e, s, hi, 0), at(e, s, lo, d), at(e, s, lo - 0.28, d), at(e, s, lo - 0.28, 0)];
    b.faceTo(q, e.tx * g, 0, e.tz * g);
    if (k.lod < 2) b.faceTo(q, -e.tx * g, 0, -e.tz * g);
  }
  if (k.lod < 2) for (const s of [s0 + 0.1, s1 - 0.1]) b.paint(IRON).beam(at(e, s, y - 0.2, d - 0.1), at(e, s, lo, d - 0.1), 0.05);
}

function build(k: MassSite) {
  const e = edgeAB([1054.3, -488.1], [1054.3, -498.8]), south = edgeAB([1044.7, -488.1], [1054.3, -488.1]), y = k.model.base, b = k.m;
  D.stoop(k, D.mainDoor(k), { rails: 'none', color: 0x9a6a58 });
  awning(k, south, 4.6, 9.2);
  crest(k, e, [[0, 5.1], [1.0, 5.1], [1.0, 4.7], [9.9, 4.7], [9.9, 5.0], [10.7, 5.0]], 0.08);
  crest(k, south, [[0, 4.7], [9.6, 4.7]], 0.08);
  rim(k, 4.7, (q) => q.nx > 0.9 || q.nz > 0.9);
  stack(k, 1049.9, -488.6, 0.8, 6.3);
  if (k.lod === 2) return;
  b.paint(k.detail.style.wall).relief(e, 0, 1.0, y - 0.3, y + 5.02, 0.1, k.lod > 0); k.m.relief(e, 9.9, 10.7, y - 0.3, y + 4.92, 0.1, k.lod > 0);
  b.paint(TRIM);
  for (const h of [3.6, 4.0, 4.4]) b.relief(e, 1.0, 9.9, y + h, y + h + 0.13, 0.04, true);
  b.relief(e, 1.0, 1.12, y + 3.6, y + 4.53, 0.045, true); k.m.relief(e, 9.78, 9.9, y + 3.6, y + 4.53, 0.045, true);
  if (k.lod === 0) b.paint(WHITE).ebox(south, 4.6, 6.9, y - 0.3, y + 1.3, 1.75, 1.95);
  grille(k, e, 3.7, 1.8, 1.3);
  grille(k, e, 8.1, 1.0, 1.3);
  vent(k, e, 3.7);
}

export default {
  id: 'osm:way/904629624',
  keepCorrections: true,
  style(st) { st.trimGiven = false; },
  arrange(city, model, reg) { D.prepare(city, model, reg); },
  draw(k) { if (k.mass.part === 0) build(k); },
  collide(k) { if (k.mass.part === 0) D.stoop(k, D.mainDoor(k)); },
} satisfies Site;
