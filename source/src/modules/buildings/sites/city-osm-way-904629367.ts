import { SURF, at, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf1efe8 }, DECK: Surf = { s: SURF.plain, c: 0x7f8a94 }, STEP: Surf = { s: SURF.concrete, c: 0xa8a59e };
const ROOF: Surf = { s: SURF.shingle, c: 0x5a4f4c }, GLASS: Surf = { s: SURF.glass, c: 0x3b4650 };

const XW = 1322.5, XC = 1330.8, XE = 1333.0, ZN = -434.4, ZS = -422.5, DEP = 2.5, ZF = ZN - DEP;
const box = (k: MassSite, s: Surf, xa: number, xb: number, ya: number, yb: number, za: number, zb: number, open = 1) =>
  k.m.paint(s).box((xa + xb) / 2, ya, (za + zb) / 2, xb - xa, yb - ya, zb - za, 1, 0, open);

function roof(k: MassSite, lo: number, hi: number) {
  const v = 0.25, xe = XE + v, xw = XW - v, zn = ZF - v, zs = ZS + v;
  const P = (x: number, y: number, z: number): P3 => [x, y, z];
  const C = P(XC, hi, ZN), NE = P(xe, lo, zn), NW = P(xw, lo, zn), SE = P(xe, lo, zs), RW = P(xw + 2.4, hi, ZN), RS = P(XC, hi, zs - 2.2);
  k.m.paint(ROOF);
  k.m.faceTo([NE, NW, RW, C], 0, 1, -0.2);
  k.m.faceTo([NW, P(xw, lo, ZN), RW], -0.2, 1, 0);
  k.m.faceTo([SE, NE, C, RS], 0.2, 1, 0);
  k.m.faceTo([SE, P(XC, lo, zs), RS], 0, 1, 0.2);
  k.m.paint(WHITE);
  const t = lo - 0.14;
  k.m.faceTo([P(xw, t, zn), P(xe, t, zn), P(xe, t, ZN), P(xw, t, ZN)], 0, -1, 0);
  k.m.faceTo([P(XC, t, ZN), P(xe, t, ZN), P(xe, t, zs), P(XC, t, zs)], 0, -1, 0);
  const lip: [number, number, number, number, number, number][] = [[xw, zn, xe, zn, 0, -1], [xe, zn, xe, zs, 1, 0], [xe, zs, XC, zs, 0, 1], [xw, ZN, xw, zn, -1, 0]];
  for (const [x0, z0, x1, z1, nx, nz] of lip) k.m.faceTo([P(x0, t, z0), P(x1, t, z1), P(x1, lo, z1), P(x0, lo, z0)], nx, 0, nz);
  const c = lo - 0.42;
  box(k, WHITE, XW - 0.04, XE + 0.04, c, t, ZF - 0.04, ZN, 2);
  box(k, WHITE, XC, XE + 0.04, c, t, ZN, ZS + 0.04, 2);
  if (k.lod === 0) for (const s of D.spaced(XW + 0.2, XE - 0.2, 0.6)) box(k, WHITE, s - 0.06, s + 0.06, t - 0.1, t, ZF - 0.12, ZF - 0.04, 2);
}

function column(k: MassSite, x: number, z: number, f: number, c: number) {
  if (k.col || k.lod === 2) { k.m.paint(WHITE).box(x, f, z, 0.26, c - f, 0.26, 1, 0, 3); return; }
  k.m.paint(WHITE).cyl(x, f, z, 0.15, 0.12, c - f, k.lod ? 6 : 10, false);
  if (k.lod) return;
  k.m.cyl(x, f, z, 0.19, 0.17, 0.14, 10, true);
  k.m.cyl(x, c - 0.2, z, 0.12, 0.19, 0.1, 10, false);
  k.m.box(x, c - 0.1, z, 0.4, 0.1, 0.4, 1, 0, 2);
}

function porch(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const y = d.ground + d.rise, f = y + 0.015, lo = k.model.base + 3.5, c = lo - 0.42, dx = XC - d.s, sw = 0.9;
  D.steps(k, d.wall, { s0: d.s - sw, s1: d.s + sw, top: f, out: DEP, landing: 0, tread: 0.32, rails: 'none', color: STEP });
  box(k, DECK, XW, XE, f - 1.4, f, ZF, ZN);
  const z = ZF + 0.24, l = dx + sw + 0.2, r = dx - sw - 0.2, w = XW + 0.24;
  for (const x of [XE - 0.24, l, r, (r + w) / 2, w]) column(k, x, z, f, c);
  if (k.col) return;
  roof(k, lo, k.model.base + 4.45);
  if (k.lod === 2) return;
  const e = d.wall.e;
  for (const s of [d.s - d.w / 2 - 0.5, d.s + d.w / 2 + 0.16]) {
    k.m.paint(WHITE).wall(e, s - 0.06, s + 0.4, y + 0.7, y + d.h + 0.06, 0, 0, 0.03);
    k.m.paint(GLASS).wall(e, s, s + 0.34, y + 0.76, y + d.h, 0, 0, 0.05);
  }
  if (k.lod === 0) {
    k.m.paint(WHITE);
    for (let q = 0.5; q < DEP - 0.4; q += 0.3) k.m.ebox(e, e.len - 0.26, e.len - 0.22, f, c, q, q + 0.04, 3);
    for (let h = f + 0.25; h < c; h += 0.3) k.m.ebox(e, e.len - 0.25, e.len - 0.23, h, h + 0.04, 0.5, DEP - 0.4);
  }
}

const SHADE: Surf = { s: SURF.plain, c: 0xd9d6cd };
const F = 1, L = 2, R = 4, T = 8, U = 16, ALL = 31;

function blk(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number, f = ALL) {
  const m = k.m, P = (s: number, y: number, o: number) => at(e, s, y, o);
  if (f & F) m.wall(e, a, b, y0, y1, a, y0, d);
  if (f & L) m.faceTo([P(a, y0, 0), P(a, y0, d), P(a, y1, d), P(a, y1, 0)], -e.tx, 0, -e.tz);
  if (f & R) m.faceTo([P(b, y0, 0), P(b, y0, d), P(b, y1, d), P(b, y1, 0)], e.tx, 0, e.tz);
  if (f & T) m.faceTo([P(a, y1, 0), P(b, y1, 0), P(b, y1, d), P(a, y1, d)], 0, 1, 0);
  if (f & U) m.faceTo([P(a, y0, 0), P(b, y0, 0), P(b, y0, d), P(a, y0, d)], 0, -1, 0);
}

function modillion(k: MassSite, e: Edge, s: number, y: number, reach: number) {
  const w = 0.08, a = s - w, b = s + w, P = (q: number, h: number, o: number) => at(e, q, y - h, o);
  const prof: [number, number][] = [[0, 0.42], [0.16, 0.4], [0.3, 0.26], [0.48, 0.18], [reach, 0.15]];
  for (const [q, g] of [[a, -1], [b, 1]]) for (let i = 0; i < 4; i++) {
    const [o0, h0] = prof[i], [o1, h1] = prof[i + 1];
    k.m.faceTo([P(q, 0, o0), P(q, 0, o1), P(q, h1, o1), P(q, h0, o0)], e.tx * g, 0, e.tz * g);
  }
  for (let i = 0; i < 4; i++) { const [o0, h0] = prof[i], [o1, h1] = prof[i + 1]; k.m.faceTo([P(a, h0, o0), P(b, h0, o0), P(b, h1, o1), P(a, h1, o1)], e.nx * 0.4, -1, e.nz * 0.4); }
  blk(k, e, a, b, y - 0.15, y, reach, F);
}

function cornice(k: MassSite) {
  const y = k.model.base + 7.7;
  for (const w of k.detail.walls) {
    const e = w.e, n = e.len;
    if (k.lod === 2) continue;
    k.m.paint(WHITE);
    blk(k, e, -0.05, n + 0.05, y - 0.56, y + 0.2, 0.05, k.lod ? F : F | U);
    k.m.paint(SHADE);
    blk(k, e, -0.07, n + 0.07, y - 0.48, y - 0.36, 0.07, F);
    if (k.lod) continue;
    k.m.paint(WHITE);
    blk(k, e, -0.12, n + 0.12, y - 0.36, y - 0.31, 0.12, F | U);
    for (const s of D.spaced(0.3, n - 0.3, e.nz > 0.5 ? 1.6 : 1.0)) modillion(k, e, s, y + 0.02, 0.7);
    if (k.close) for (const s of D.spaced(0.05, n - 0.05, 0.24)) blk(k, e, s - 0.06, s + 0.06, y - 0.48, y - 0.36, 0.12, e.nz > 0.5 ? F : F | R | U);
    else for (const s of D.spaced(0.05, n - 0.05, 0.3)) blk(k, e, s - 0.07, s + 0.07, y - 0.48, y - 0.36, 0.1, F);
  }
}

function hoods(k: MassSite) {
  if (k.lod === 2) return;
  for (const o of D.windows(k, k.detail.walls)) {
    const e = o.wall.e, { s0, s1, y0, y1 } = o, c = (s0 + s1) / 2;
    k.m.paint(WHITE);
    if (o.width < 0.7) { blk(k, e, s0 - 0.1, s1 + 0.1, y1, y1 + 0.12, 0.08, k.lod ? F : F | T | U); blk(k, e, s0 - 0.08, s1 + 0.08, y0 - 0.1, y0, 0.08, k.lod ? F : F | T | U); continue; }
    const low = y1 < k.model.base + 3.5 && e.nz < -0.5, a = s0 - 0.26, b = s1 + 0.26, t = y1 + (low ? 0.2 : 0.24);
    if (k.lod) { blk(k, e, a, b, y1, t, 0.1, F); blk(k, e, s0 - 0.18, s1 + 0.18, y0 - 0.12, y0, 0.1, F); continue; }
    blk(k, e, s0 - 0.12, s0, y0, y1, 0.07, F | L | R);
    blk(k, e, s1, s1 + 0.12, y0, y1, 0.07, F | L | R);
    blk(k, e, s0 - 0.2, s1 + 0.2, y0 - 0.13, y0, 0.12, F | T | U);
    blk(k, e, a, b, y1, t, 0.14);
    blk(k, e, a, a + 0.16, y1 - 0.24, y1, 0.14, F | L | R | U);
    blk(k, e, b - 0.16, b, y1 - 0.24, y1, 0.14, F | L | R | U);
    if (low) continue;
    const P = (s: number, h: number, d: number) => at(e, s, t + h, d), d = 0.08;
    const crest: [number, number][] = [[a + 0.08, 0.02], [c - 0.3, 0.06], [c - 0.12, 0.15], [c + 0.12, 0.15], [c + 0.3, 0.06], [b - 0.08, 0.02]];
    for (let i = 0; i < 5; i++) {
      const [p, h] = crest[i], [q, j] = crest[i + 1];
      k.m.faceTo([P(p, 0, d), P(q, 0, d), P(q, j, d), P(p, h, d)], e.nx, 0, e.nz);
      k.m.faceTo([P(p, h, 0), P(q, j, 0), P(q, j, d), P(p, h, d)], 0, 1, 0);
    }
    if (k.close) {
      k.m.paint(SHADE);
      for (const g of [-1, 1]) { const x = c + g * 0.13; k.m.faceTo([0, 1, 2, 3, 4, 5].map((i) => P(x + Math.cos(i * 1.047) * 0.06, 0.08 + Math.sin(i * 1.047) * 0.06, d + 0.01)), e.nx, 0, e.nz); }
    }
  }
}

export default {
  id: 'osm:way/904629367',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', cornice: true, trim: true, drop: ['brackets'] }); },
  draw(k) {
    if (k.mass.part === 0) {
      porch(k);
      D.entrance(k, D.mainDoor(k), { kind: 'casing', head: 'plain', transom: 0.35, color: WHITE });
      cornice(k);
      hoods(k);
    } else if (k.mass.part === 2) {
      D.budget(k, [300, 80, 20]);
      D.surround(k, D.windows(k, D.wallsFacing(k, 'E'), { all: true }), { head: false, casing: 0.1, sill: 'wood', color: WHITE });
    } else {
      D.budget(k, [300, 60, 20]);
      const walls = D.outerWalls(k);
      if (k.mass.part === 1) D.eaves(k, walls, { frieze: 0.25, color: WHITE });
      D.surround(k, D.windows(k, walls), { head: 'stone', casing: false, sill: 'stone', color: WHITE });
    }
  },
  collide(k) { if (k.mass.part === 0) porch(k); },
} satisfies Site;
