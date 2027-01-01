import { SURF, pt2, type Edge, type MassSite, type Surf } from './_api.ts';
import { BRICK, COPPER, EAVE, IRON, LIME, NO, Pen, SLATE, VERD, WHITE, dim, paint } from './_materials-science-engineering-bu-kit.ts';

export interface Eave { e: Edge; s0: number; s1: number; x0: number; x1: number; y: number; drop: number; over: number }

export function eave(k: MassSite, E: Eave) {
  const P = new Pen(k, E.e), { s0, s1, y, drop, over } = E, a = s0 - E.x0, b = s1 + E.x1, lip = y - drop, low = lip - 0.32;
  P.poly([[s0, y, 0], [s1, y, 0], [b, lip, over], [a, lip, over]], 0, 1, 0, SLATE);
  P.on(EAVE).front(a, b, low, lip, over, 1, 0.92);
  P.on(EAVE, 0.8).quad([s0, low, 0], [s1, low, 0], [b, low, over], [a, low, over], 0, -1, 0, 0.7, 1);
  if (!E.x0) P.poly([[s0, y, 0], [s0, lip, over], [s0, low, over], [s0, low, 0]], -1, 0, 0, EAVE);
  if (!E.x1) P.poly([[s1, y, 0], [s1, lip, over], [s1, low, over], [s1, low, 0]], 1, 0, 0, EAVE);
  if (!P.near) return;
  const ends = (E.x0 ? 0 : 1) | (E.x1 ? 0 : 2), c0 = a - (E.x0 ? 0.06 : 0), c1 = b + (E.x1 ? 0.06 : 0), d0 = s0 - (E.x0 ? 0.25 : 0), d1 = s1 + (E.x1 ? 0.25 : 0);
  P.on(EAVE, 1.15);
  P.run(c0, c1, [[over - 0.01, lip - 0.16], [over + 0.06, lip - 0.08], [over + 0.06, lip + 0.01], [over - 0.05, lip + 0.03]], ends);
  P.on(EAVE, 1.05).run(d0, d1, [[0, low - 0.3], [0.18, low - 0.3], [0.28, low - 0.08], [0.28, low]], ends);
}

const roofY = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.detail.roof.heightAt(x, z) - k.model.base; };

export function dormer(k: MassSite, e: Edge, c: number, w: number, inset: number, h: number, n: number, hip: boolean) {
  const P = new Pen(k, e), o = -inset, a = c - w / 2, b = c + w / 2;
  const foot = Math.min(roofY(k, e, a, o), roofY(k, e, b, o)), top = foot + h;
  let back = o - 1;
  while (back > o - 9 && roofY(k, e, c, back) < top + 0.05) back -= 0.25;
  const side = dim(VERD, 0.85);
  P.poly([[a, foot - 0.5, o], [a, top, o], [a, top, back], [a, foot - 0.5, back]], -1, 0, 0, side);
  P.poly([[b, foot - 0.5, o], [b, top, o], [b, top, back], [b, foot - 0.5, back]], 1, 0, 0, side);
  P.on(VERD).front(a, b, foot - 0.5, top, o);
  const each = (w - 0.3) / n;
  for (let i = 0; i < n; i++) {
    const x0 = a + 0.15 + i * each + 0.08, x1 = x0 + each - 0.16, y0 = foot + 0.3, y1 = top - 0.15;
    if (P.far) { if (!i) P.glass(a + 0.2, b - 0.2, y0, y1, o + 0.08, 0x2c2e30, n, 1, 0.3); continue; }
    P.glass(x0, x1, y0, y1, o + 0.02, 0x3a3d3c, 1, 2, 0.3, i + Math.round(c));
    if (P.near) { P.o0 = o; P.on(dim(VERD, 1.1)); if (hip) P.frame(x0, x1, y0, y1, 0.08, 0.12); else P.rim(x0, x1, y0, y1, 0.08, 0.01); P.o0 = 0; }
  }
  const v = hip ? 0.35 : 0.25, A = a - v, B = b + v, F = o + v, T = top + 0.18, lip = dim(VERD, 1.12);
  P.on(lip).front(A, B, top, T, F);
  P.on(EAVE, 0.7).lid(A, B, top, o, F, -1);
  if (hip) {
    P.poly([[A, top, F], [A, T, F], [A, T, back], [A, top, back]], -1, 0, 0, lip);
    P.poly([[B, top, F], [B, T, F], [B, T, back], [B, top, back]], 1, 0, 0, lip);
  }
  if (P.near) {
    P.on(dim(VERD, 1.05)).box(a - 0.03, b + 0.03, foot + 0.16, foot + 0.23, o + 0.1, NO.top, o);
    if (P.fine && hip) for (let q = o - 0.45; q > back; q -= 0.45) { P.on(dim(VERD, 1.1)).cheek(a - 0.01, foot - 0.3, top, q - 0.03, q, -1, 1, 1); P.cheek(b + 0.01, foot - 0.3, top, q - 0.03, q, 1, 1, 1); }
  }
  if (hip) {
    const r = T + 0.7, R = F - 1.3, h2 = w / 2 - 1.1;
    let end = back; while (end > back - 4 && roofY(k, e, c, end) < r) end -= 0.25;
    P.poly([[A, T, F], [B, T, F], [c + h2, r, R], [c - h2, r, R]], 0, 1, 1, SLATE);
    P.poly([[A, T, F], [c - h2, r, R], [c - h2, r, end], [A, T, end]], -1, 1, 0, SLATE);
    P.poly([[B, T, F], [c + h2, r, R], [c + h2, r, end], [B, T, end]], 1, 1, 0, SLATE);
    P.poly([[c - h2, r, R], [c + h2, r, R], [c + h2, r, end], [c - h2, r, end]], 0, 1, 0, COPPER);
    if (P.near) for (const [p, q] of [[[A, T + 0.03, F], [B, T + 0.03, F]], [[A, T, F], [c - h2, r, R]], [[B, T, F], [c + h2, r, R]], [[c - h2, r, R], [c + h2, r, R]]]) P.beam(p, q, 0.1, VERD);
  } else {
    let end = back; while (end > back - 3 && roofY(k, e, c, end) < T + 0.35) end -= 0.25;
    end -= 0.25;
    P.poly([[A, T, F], [B, T, F], [B, T + 0.35, end], [A, T + 0.35, end]], 0, 1, 0, COPPER);
    P.poly([[A, top, F], [A, T, F], [A, T + 0.35, end], [A, top, end]], -1, 0, 0, lip);
    P.poly([[B, top, F], [B, T, F], [B, T + 0.35, end], [B, top, end]], 1, 0, 0, lip);
    if (P.near) {
      P.on(dim(VERD, 1.2)).front(A - 0.03, B + 0.03, T - 0.06, T + 0.03, F + 0.05);
      P.on(dim(VERD, 0.9)).lid(A, a, top, back, o, -1); P.lid(b, B, top, back, o, -1);
    }
  }
}

function house(P: Pen, s0: number, s1: number, o0: number, o1: number, top: number, surf: Surf, lid: Surf, over: number) {
  const low = P.k.mass.y1 - P.base - 0.2;
  P.poly([[s0, low, o1], [s1, low, o1], [s1, top, o1], [s0, top, o1]], 0, 0, 1, surf);
  P.poly([[s0, low, o0], [s1, low, o0], [s1, top, o0], [s0, top, o0]], 0, 0, -1, surf);
  P.poly([[s0, low, o0], [s0, low, o1], [s0, top, o1], [s0, top, o0]], -1, 0, 0, surf);
  P.poly([[s1, low, o0], [s1, low, o1], [s1, top, o1], [s1, top, o0]], 1, 0, 0, surf);
  const a = s0 - over, b = s1 + over, c = o0 - over, d = o1 + over, T = top + 0.18;
  P.poly([[a, T, c], [b, T, c], [b, T, d], [a, T, d]], 0, 1, 0, lid);
  P.poly([[a, top, c], [b, top, c], [b, top, d], [a, top, d]], 0, -1, 0, dim(EAVE, 0.8));
  const lip = dim(surf, 1.12);
  P.poly([[a, top, d], [b, top, d], [b, T, d], [a, T, d]], 0, 0, 1, lip);
  P.poly([[a, top, c], [b, top, c], [b, T, c], [a, T, c]], 0, 0, -1, lip);
  P.poly([[a, top, c], [a, top, d], [a, T, d], [a, T, c]], -1, 0, 0, lip);
  P.poly([[b, top, c], [b, top, d], [b, T, d], [b, T, c]], 1, 0, 0, lip);
}

const LOUVRE = paint(0x4a4d4f, SURF.louver), HOUSING = paint(0x6a6a6c), DECK = paint(0x4e4f52);

export function stackDormer(k: MassSite, e: Edge, c: number) {
  const P = new Pen(k, e), o = -0.5, back = -4.3, top = 17.5, half = 3.4, m = k.m, r = P.base + top + 0.18;
  house(P, c - half, c + half, back, o, top, VERD, COPPER, 0.4);
  if (!P.far) for (let i = 0; i < 4; i++) {
    const x = c + (i - 1.5) * 1.35, s0 = x - 0.45, s1 = x + 0.45, y0 = top - 1.3, y1 = top - 0.4;
    P.on(WHITE).rim(s0, s1, y0, y1, 0.1, o + 0.02);
    if (i % 2) P.glass(s0, s1, y0, y1, o + 0.04, WHITE.c, 1, 1, 0.2, i);
    else P.on(LOUVRE).front(s0, s1, y0, y1, o + 0.04);
  }
  for (const ds of [-1.9, 0.6]) {
    const [x, z] = pt2(e, c + ds, -2.6), n = k.lod ? 6 : 10;
    m.paint(WHITE).cyl(x, r - 0.1, z, 0.48, 0.48, 2.9, n, false);
    m.paint(paint(0x202224)).cyl(x, r + 2.7, z, 0.46, 0.46, 0.05, n);
    if (k.lod === 0) {
      m.paint(dim(WHITE, 0.7)).cyl(x, r + 2.1, z, 0.51, 0.51, 0.08, n, false);
      m.cyl(x, r, z, 0.66, 0.5, 0.35, n, false);
      if (k.close) {
        const [gx, gz] = pt2(e, c + (ds < 0 ? -half : half), -2.6);
        m.paint(IRON).beam([x, r + 2.1, z], [gx, r, gz], 0.025);
      }
    }
  }
}

export function plantHouse(k: MassSite, e: Edge, s0: number, s1: number) {
  const P = new Pen(k, e), o = -1.4, back = -6.6, top = 18.4, m = k.m;
  house(P, s0, s1, back, o, top, HOUSING, DECK, 0.12);
  if (!P.far) {
    const n = 7, each = (s1 - s0 - 0.4) / n;
    for (let i = 0; i < n; i++) { const a = s0 + 0.2 + i * each; P.on(LOUVRE).front(a + 0.12, a + each - 0.12, top - 2.1, top - 0.3, o + 0.03); }
  }
  const [x, z] = pt2(e, s0 - 0.9, -2.2), y = P.base + 14.6;
  m.paint(BRICK).box(x, y, z, 0.8, 3.3, 0.8);
  m.paint(LIME).box(x, y + 3.3, z, 0.95, 0.15, 0.95);
  if (!P.far) m.paint(BRICK).box(x, y + 3.45, z, 0.7, 0.4, 0.7);
}

const VENT = paint(0x5c6462, SURF.metal), PLANT = paint(0xa9aaa6, SURF.metal), STEEL = paint(0x9a9ea1, SURF.metal);
const GRILLE = paint(0x55585a, SURF.louver), DARK = paint(0x2a2c2e), DUCT = paint(0x8f9292, SURF.metal);

function mushroom(k: MassSite, x: number, y: number, z: number, h: number, surf: Surf) {
  const m = k.m, n = k.lod ? 5 : 8;
  m.paint(surf).box(x, y - 0.1, z, 0.7, h * 0.5 + 0.1, 0.7);
  m.cyl(x, y + h * 0.5, z, 0.27, 0.45, h * 0.22, n, false);
  m.cyl(x, y + h * 0.72, z, 0.45, 0.45, h * 0.13, n, false);
  m.cyl(x, y + h * 0.85, z, 0.45, 0.12, h * 0.18, n);
}

export function vent(k: MassSite, x: number, z: number, h = 1.3) {
  if (k.lod < 2) mushroom(k, x, k.detail.roof.heightAt(x, z) - 0.3, z, h, VENT);
}

const UNITS: [x: number, z: number, w: number, d: number, h: number, turned: boolean][] = [[88, -388, 4.4, 2.3, 1.6, false], [95.5, -384, 3.6, 2.2, 1.4, true], [100, -390, 2.6, 1.8, 1.2, false]];

export function plant(k: MassSite) {
  if (k.lod >= 2) return;
  const m = k.m, y = k.mass.y1, near = k.lod === 0;
  for (const [x, z, w, d, h, turned] of UNITS) {
    const ux = turned ? 0 : 1, uz = turned ? 1 : 0, W = w / 2, D = d / 2, lo = y + 0.3, hi = lo + h;
    const at = (a: number, o: number): [number, number] => [x + ux * a - uz * o, z + uz * a + ux * o];
    const box = (surf: Surf, a: number, o: number, y0: number, y1: number, sa: number, so: number) => { const [p, q] = at(a, o); m.paint(surf).box(p, y0, q, sa, y1 - y0, so, ux, uz); };
    if (near) box(dim(PLANT, 0.7), 0, 0, y - 0.1, lo, w - 0.2, d - 0.2);
    box(PLANT, 0, 0, near ? lo : y, hi, w, d);
    box(STEEL, -W - 0.35, 0, lo + 0.3, hi - 0.25, 0.7, 0.7);
    if (near) box(STEEL, -W - 0.45, 0, y - 0.1, lo + 0.3, 0.5, 0.7);
    const r = Math.min(D * 0.7, W * 0.3);
    for (let i = 0; i < 2; i++) {
      const [p, q] = at(W - 0.15 - r - i * (2 * r + 0.12), 0);
      m.paint(DARK).cyl(p, hi, q, r, r, 0.1, near ? 8 : 6);
    }
    if (!near) continue;
    const [a0, b0] = at(-W * 0.1, D + 0.01), [a1, b1] = at(W - 0.15, D + 0.01);
    m.paint(GRILLE).faceTo([[a0, lo + 0.15, b0], [a1, lo + 0.15, b1], [a1, hi - 0.15, b1], [a0, hi - 0.15, b0]], -uz, 0, ux);
  }
  for (let i = 0; i < 3; i++) {
    m.paint(GRILLE).box(85 + i * 1.5, y - 0.05, -381.5, 0.9, 0.87, 0.9);
    if (near) m.paint(DARK).cyl(85 + i * 1.5, y + 0.82, -381.5, 0.36, 0.36, 0.1, 6);
  }
  m.paint(WHITE).cyl(92.5, y - 0.1, -391.5, 0.13, 0.13, 2.75, 6, false);
  m.cyl(92.5, y + 2.6, -391.5, 0.3, 0.02, 0.25, 6, false);
  m.paint(STEEL).box(100.5, y - 0.1, -381, 0.4, 1.2, 0.5);
  m.box(100.9, y + 0.7, -381, 0.8, 0.4, 0.5, 1, 0, 0);
  m.box(101.1, y + 0.6, -381, 0.4, 0.1, 0.5, 1, 0, 2);
  mushroom(k, 91.5, y, -380, 0.8, STEEL);
  m.paint(DUCT).box(92.75, y + 0.5, -388, 5.1, 0.8, 0.9);
  m.box(95.3, y + 0.5, -386.9, 0.9, 0.8, 2.6);
  m.box(95.3, y - 0.1, -388, 0.7, 0.6, 0.7, 1, 0, 3);
}

export function plantSolid(k: MassSite) {
  for (const [x, z, w, d, h, turned] of UNITS) k.m.box(x, k.mass.y1, z, w, h + 0.3, d, turned ? 0 : 1, turned ? 1 : 0, 0);
}
