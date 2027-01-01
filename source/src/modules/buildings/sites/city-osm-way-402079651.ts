
import { SURF, at, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xfff6e2 };
const LINE: Surf = { s: SURF.plain, c: 0xf3e8d0 };
const BLIND: Surf = { s: SURF.plain, c: 0x6f6a62 };
const FRAME: Surf = { s: SURF.plain, c: 0x3a3432 };
const SEAM: Surf = { s: SURF.plain, c: 0x8a3c30 };
const LEDGE = 6.52, SILL = 8.85, TOP = 14.8, EAST = false;

function mould(b: MeshBuf, e: Edge, s0: number, s1: number, y: number, prof: number[][], lod: number, flat = 0.1) {
  b.paint(CREAM);
  const lo = prof[0][1], hi = prof[prof.length - 1][1];
  if (lod > 0) { b.wall(e, s0, s1, y + lo, y + hi, 0, 0, flat); return; }
  for (let i = 0; i < prof.length - 1; i++) {
    const [o0, v0] = prof[i], [o1, v1] = prof[i + 1];
    const dOut = o1 - o0, dUp = v1 - v0;
    b.paint(i % 2 ? LINE : CREAM);
    if (dOut === 0) b.wall(e, s0, s1, y + v0, y + v1, 0, 0, o0);
    else b.faceTo([at(e, s0, y + v0, o0), at(e, s1, y + v0, o0), at(e, s1, y + v1, o1), at(e, s0, y + v1, o1)], e.nx * dUp, -dOut, e.nz * dUp);
  }
  b.paint(CREAM);
  for (const [s, d] of [[s0, -1], [s1, 1]]) b.faceTo(prof.map(([o, v]) => at(e, s, y + v, o)), e.tx * d, 0, e.tz * d);
}
const steps = (v: number, n: number, h: number, d: number) => {
  const p = [[0, v]];
  for (let i = 1; i <= n; i++) { const o = (d * i) / n, a = v + ((i - 1) * h) / n; p.push([o, a + h / n * 0.3], [o, a + h / n]); }
  p.push([0, v + h]);
  return p;
};
const BAND = steps(-0.45, 3, 0.45, 0.14);
const SHOP = [[0, 0], [0.4, 0.06], [0.4, 0.18], [0.47, 0.22], [0.47, 0.34], [0.54, 0.38], [0.54, 0.5], [0, 0.5]];
const CORNICE = steps(-0.75, 4, 0.75, 0.3);

function arch(b: MeshBuf, e: Edge, c: number, hw: number, y0: number, y1: number, lod: number) {
  const n = lod ? 4 : 12, cy = y1 - hw, t = 0.13, d = 0.08;
  const P = (i: number, r: number, o: number): P3 => { const a = (i / n) * Math.PI; return at(e, c + Math.cos(a) * r, cy + Math.sin(a) * r, o); };
  b.paint(BLIND).faceTo(Array.from({ length: n + 1 }, (_, i) => P(i, hw + 0.02, 0.03)), e.nx, 0, e.nz);
  b.paint(FRAME).wall(e, c - hw, c + hw, cy - 0.06, cy + 0.02, 0, 0, 0.05);
  if (!lod) b.wall(e, c - hw, c + hw, y0 + 0.6, y0 + 0.68, 0, 0, 0.05);
  b.paint(CREAM);
  for (let i = 0; i < n; i++) {
    b.faceTo([P(i, hw, d), P(i + 1, hw, d), P(i + 1, hw + t, d), P(i, hw + t, d)], e.nx, 0, e.nz);
    if (lod) continue;
    const a = ((i + 0.5) / n) * Math.PI, u = Math.cos(a), v = Math.sin(a);
    b.faceTo([P(i, hw + t, 0), P(i + 1, hw + t, 0), P(i + 1, hw + t, d), P(i, hw + t, d)], e.tx * u, v, e.tz * u);
    b.faceTo([P(i, hw, -0.1), P(i + 1, hw, -0.1), P(i + 1, hw, d), P(i, hw, d)], -e.tx * u, -v, -e.tz * u);
  }
  if (lod) { b.wall(e, c - hw - t, c - hw, y0, cy, 0, 0, d); b.wall(e, c + hw, c + hw + t, y0, cy, 0, 0, d); return; }
  b.relief(e, c - hw - t, c - hw, y0, cy, d);
  b.relief(e, c + hw, c + hw + t, y0, cy, d);
  const k0 = y1 - 0.05, k1 = y1 + t + 0.1, kd = d + 0.05;
  b.faceTo([at(e, c - 0.07, k0, kd), at(e, c + 0.07, k0, kd), at(e, c + 0.11, k1, kd), at(e, c - 0.11, k1, kd)], e.nx, 0, e.nz);
  for (const s of [-1, 1]) b.faceTo([at(e, c + s * 0.07, k0, 0), at(e, c + s * 0.07, k0, kd), at(e, c + s * 0.11, k1, kd), at(e, c + s * 0.11, k1, 0)], e.tx * s, -0.2, e.tz * s);
  b.faceTo([at(e, c - 0.07, k0, 0), at(e, c + 0.07, k0, 0), at(e, c + 0.07, k0, kd), at(e, c - 0.07, k0, kd)], 0, -1, 0);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const w = D.wallsFacing(k, 'N')[0];
  if (!w) return;
  const b = k.m, e = w.e, L = e.len, lod = k.lod;
  const ext = (x: number): [number, number] => (EAST ? [-x, L] : [0, L + x]);
  mould(b, e, ...ext(0.14), SILL, BAND, lod);
  mould(b, e, ...ext(0.32), TOP, CORNICE, lod);
  mould(b, e, ...ext(0.05), LEDGE, SHOP, lod, 0.5);
  const side = D.wallsFacing(k, EAST ? 'E' : 'W')[0];
  if (side && lod < 2) {
    const f = side.e, a = EAST ? f.len - 0.7 : 0;
    mould(b, f, a, a + 0.7, SILL, BAND, lod);
    mould(b, f, a, a + 0.7, TOP, CORNICE, lod);
    b.paint(w.style.wall).relief(f, EAST ? f.len - 0.35 : 0, EAST ? f.len : 0.35, k.model.base, TOP - 0.8, 0.03, true);
  }
  if (lod === 2) return;
  const wins = D.windows(k, w, { all: true, where: (q) => q.y0 > SILL - 0.5 }).sort((m, n) => m.s - n.s);
  for (const q of wins) arch(b, e, q.s, q.width / 2, q.y0, q.y1, lod);
  if (!lod) {
    b.paint(SEAM);
    for (let i = 1; i < wins.length; i++) { const s = (wins[i - 1].s + wins[i].s) / 2; b.wall(e, s - 0.015, s + 0.015, SILL, TOP - 0.8, 0, 0, 0.012); }
  }
  const gx = 7.15;
  b.paint(CREAM).relief(e, gx - 1.6, gx + 1.6, k.model.base - 0.2, k.model.base + 0.75, 0.05, lod > 0);
}

export default {
  id: 'osm:way/402079651',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', bands: true, cornice: true });
    const st = model.detail?.[0]?.style;
    if (st?.ground) st.ground = { ...st.ground, frontOnly: true };
  },
  draw,
} satisfies Site;
