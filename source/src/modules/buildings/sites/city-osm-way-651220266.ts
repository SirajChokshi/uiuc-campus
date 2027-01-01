import { SURF, at, edgeAB, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const CREAM = S(0xe6e0cc), TRIM = S(0xeee8d8), ROOF = S(0x857c74, SURF.shingle), FRAME = S(0x6e7478), STONE = S(0xcfc6b4, SURF.stone);
const X0 = 1581.7, ZS = -1018.2, G0 = 1586.8, G1 = 1601.2, GF = -1016.2, H = 4.4, GC = (G0 + G1) / 2, HALF = (G1 - G0) / 2, GR = 2.7, PE = G0 + 1.6, PX = G0 + 1.1;

const box = (k: MassSite, x0: number, x1: number, z0: number, z1: number, h0: number, h1: number, open = 1) =>
  k.m.box((x0 + x1) / 2, k.model.base + h0, (z0 + z1) / 2, x1 - x0, h1 - h0, z1 - z0, 1, 0, open);

function porch(k: MassSite) {
  const m = k.m, y = k.model.base, zf = GF + 0.7, top = 3.3;
  m.paint(TRIM); box(k, X0 - 0.2, PE, ZS, zf, top, top + 0.36, 0);
  m.paint(ROOF);
  const lo = y + top + 0.36, hi = y + H - 0.15;
  const a: P3 = [X0 - 0.3, lo, zf + 0.1], b: P3 = [PE + 0.1, lo, zf + 0.1], c: P3 = [PE - 0.9, hi, GF], d: P3 = [X0 + 1.2, hi, ZS], e: P3 = [X0 - 0.3, lo, ZS];
  const f: P3 = [G0, hi, GF], g: P3 = [G0, hi, ZS], h: P3 = [PE + 0.1, lo, GF];
  m.faceTo([a, b, c, f], 0, 1, 0.3); m.faceTo([a, f, g, d], 0, 1, 0.3); m.faceTo([e, a, d], -0.3, 1, 0); m.faceTo([b, h, c], 0.3, 1, 0);
  if (k.lod > 1) return;
  for (const x of [X0 + 0.3, PX]) {
    m.paint(CREAM);
    m.cyl(x, y, zf - 0.3, 0.2, 0.18, top, k.lod ? 6 : 12, false);
    if (!k.lod) { box(k, x - 0.27, x + 0.27, zf - 0.57, zf - 0.03, -0.5, 0.35); box(k, x - 0.26, x + 0.26, zf - 0.56, zf - 0.04, top - 0.15, top, 2); }
  }
  if (!k.lod) {
    m.paint(S(0xd8d0ba)); box(k, X0 - 0.12, PE - 0.08, ZS, zf - 0.08, top - 0.08, top, 2);
    m.paint(S(0xb9b5ac, SURF.concrete)); box(k, X0, G0, ZS, zf, -0.5, 0.08); box(k, G0, PE, GF, zf, -0.5, 0.08);
  }
}

function gable(k: MassSite) {
  const m = k.m, y = k.model.base, main = k.model.detail![0].roof, pitch = (main.top - y - H) / ((ZS + 1033.3) / 2), tip = ZS - GR / pitch;
  const P = (x: number, h: number, z: number): P3 => [x, y + h, z];
  m.paint(ROOF);
  m.faceTo([P(G0, H, ZS + 0.05), P(GC, H + GR, ZS + 0.05), P(GC, H + GR, tip)], 0, 1, 0);
  m.faceTo([P(G1, H, ZS + 0.05), P(GC, H + GR, ZS + 0.05), P(GC, H + GR, tip)], 0, 1, 0);
  if (k.lod > 1) return;
  const e = edgeAB([G0, GF], [G1, GF]);
  const oct = (r: number, o: number, h: number) => Array.from({ length: 8 }, (_, i) => at(e, HALF + r * Math.cos((i + 0.5) * Math.PI / 4), y + h + r * Math.sin((i + 0.5) * Math.PI / 4), o));
  const A = oct(0.5, 0.08, H + 1.45), B = oct(0.5, 0, H + 1.45);
  m.paint(S(0xc9bd9e)).faceTo(A, 0, 0, 1);
  if (!k.lod) {
    for (let i = 0; i < 8; i++) { const j = (i + 1) % 8, t = (i + 1) * Math.PI / 4; m.faceTo([A[i], A[j], B[j], B[i]], Math.cos(t), Math.sin(t), 0); }
    m.paint(S(0xddd2b6)).faceTo(oct(0.34, 0.1, H + 1.45), 0, 0, 1);
  }
  m.paint(TRIM);
  for (const s of [-1, 1]) {
    const x = GC + s * (HALF + 0.45), lo = H - (0.45 * GR) / HALF;
    m.faceTo([P(x, lo + 0.04, GF + 0.45), P(GC, H + GR + 0.04, GF + 0.45), P(GC, H + GR - 0.26, GF + 0.45), P(x, lo - 0.26, GF + 0.45)], 0, 0, 1);
    if (!k.lod) m.faceTo([P(x, lo - 0.26, GF + 0.45), P(GC, H + GR - 0.26, GF + 0.45), P(GC, H + GR - 0.26, GF), P(x, lo - 0.26, GF)], 0, -1, 0);
  }
  m.paint(S(0xecdcab, SURF.stucco)).wall(e, 0, 2 * HALF, y + 3.8, y + H + 0.02, 0, 0, 0.03);
  if (k.lod) return;
  const s0 = HALF - 6.5, s1 = HALF + 6.5, y0 = y + 0.9, y1 = y + 3.8;
  m.paint(TRIM).relief(e, s0 - 0.12, s1 + 0.12, y1 + 0.05, y1 + 0.2, 0.08, true);
  m.paint(FRAME);
  for (let i = 0; i <= 10; i++) { const s = s0 + i * 1.3; m.relief(e, s - 0.05, s + 0.05, y0, y1, 0.1, true); }
  for (const h of [y0, y1 - 0.75, y1]) m.relief(e, s0 - 0.05, s1 + 0.05, h - 0.05, h + 0.05, 0.1, true);
  m.paint(STONE).relief(e, s0 - 0.15, s1 + 0.15, y0 - 0.17, y0 - 0.05, 0.16);
}

export default {
  id: 'osm:way/651220266',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', trim: true }); },
  draw(k) {
    if (k.mass.part === 0) {
      porch(k);
      D.entrance(k, D.mainDoor(k), { kind: 'modern', transom: 0.45, color: FRAME });
      D.eaves(k, D.outerWalls(k), { frieze: 0.25, color: TRIM });
      D.surround(k, D.windows(k, D.outerWalls(k)), { sill: { kind: 'stone', color: STONE }, head: 'soldier', casing: false });
    } else if (k.mass.part === 1) gable(k);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    for (const x of [X0 + 0.3, PX]) box(k, x - 0.2, x + 0.2, GF + 0.2, GF + 0.6, -0.5, 3.3);
  },
} satisfies Site;
