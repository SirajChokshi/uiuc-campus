import { MODE, SURF, at, type Door, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ROOF: Surf = { s: SURF.seam, c: 0x7c3232 };
const FASCIA: Surf = { s: SURF.metal, c: 0x6e2a2c };
const SOFFIT: Surf = { s: SURF.panel, c: 0xd6d6d2 };
const TRIM: Surf = { s: SURF.panel, c: 0xc9cbcc };
const FRAME: Surf = { s: SURF.plain, c: 0xe6e5e0 };
const CAP: Surf = { s: SURF.concrete, c: 0xcfcac0 };
const BOARD: Surf = { s: SURF.plain, c: 0xf2f2f2 };
const DROP: Surf = { s: SURF.plain, c: 0xd42a30 };
const RAIL: Surf = { s: SURF.metal, c: 0xc8c8c4 };
const CONC: Surf = { s: SURF.concrete, c: 0xbdb8ae };
const GLASS: Surf = { s: SURF.glass, c: 0x2e3a44 };
const RISE = 1.05, THICK = 0.72, OUT = 1.15, SIDE = 0.8, BACK = 0.3;

function wallAt(k: MassSite, x: number, z: number, nx: number, nz: number) {
  let best: { e: Edge; s: number; d: number } | undefined;
  for (const { e } of k.detail.walls) {
    if (e.nx * nx + e.nz * nz < 0.9) continue;
    const s = (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz, d = Math.abs((x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz);
    if (s > 0 && s < e.len && (!best || d < best.d)) best = { e, s, d };
  }
  return best;
}

interface Glyphs { w: number; v: number[]; t: number[] }
const FINE: Glyphs = {"w":7.269,"v":[97,0,97,1000,307,1000,307,0,957,0,944,543,906,611,841,633,771,606,709,473,705,0,505,0,500,768,690,768,699,615,794,743,877,778,1027,764,1099,708,1139,615,1202,712,1277,765,1376,783,1502,749,1580,648,1600,575,1606,0,1408,0,1395,543,1356,611,1292,633,1196,577,1162,482,1155,0,2524,388,2490,170,2389,32,2317,-3,2178,-10,2089,21,1993,122,1997,-302,1798,-302,1792,768,1986,768,1994,643,2054,721,2136,769,2243,784,2395,738,2492,602,2317,388,2299,531,2246,617,2158,646,2069,615,1999,459,1999,305,2037,190,2109,130,2157,122,2246,152,2299,240,2863,-14,2736,13,2654,92,2627,217,2635,290,2661,351,2764,434,3095,466,3083,588,3048,637,2983,653,2902,628,2869,544,2661,554,2681,623,2764,724,2826,756,2991,782,3156,750,3260,656,3286,588,3301,159,3337,116,3402,118,3402,10,3274,-9,3191,8,3142,57,3116,137,3050,53,2966,3,3095,356,2918,346,2862,316,2835,233,2860,152,2957,128,3036,170,3085,252,3814,-14,3706,-3,3544,90,3460,265,3449,380,3492,596,3545,676,3618,735,3817,782,3902,775,4041,714,4130,600,4153,526,3952,516,3929,584,3883,630,3813,645,3727,617,3676,531,3659,388,3676,240,3728,152,3815,122,3883,138,3933,186,3958,265,4158,256,4102,115,4028,45,3930,1,4499,-13,4400,9,4337,73,4316,180,4316,633,4219,633,4219,768,4326,768,4388,948,4513,948,4513,768,4659,768,4659,633,4513,633,4513,234,4551,137,4667,135,4667,11,4782,0,4782,1000,4991,1000,4991,162,5528,162,5528,0,5674,906,5674,1053,5874,1053,5874,906,5674,0,5674,768,5874,768,5874,0,6312,633,6312,0,6114,0,6114,633,6001,633,6001,768,6114,768,6138,963,6212,1031,6337,1053,6463,1042,6463,913,6351,911,6312,828,6312,768,6463,768,6463,633,6877,-14,6770,-3,6610,88,6528,267,6517,388,6528,505,6612,680,6683,737,6879,782,7065,733,7132,672,7210,481,7219,346,6727,346,6745,221,6839,126,6948,129,7020,211,7208,194,7135,79,7024,9,6877,656,6768,608,6728,471,7026,471,6982,610],"t":[1,0,3,1,3,2,5,4,33,5,33,32,5,32,31,5,31,30,28,27,26,28,26,25,28,25,24,28,24,23,28,23,22,28,22,21,21,20,19,19,18,17,19,17,16,19,16,15,14,13,12,14,12,11,14,11,10,14,10,9,14,9,8,14,8,7,29,28,21,15,14,7,15,7,6,30,29,21,30,21,19,19,15,6,19,6,5,19,5,30,43,57,56,58,57,43,43,42,41,43,41,40,43,40,39,39,38,37,39,37,36,39,36,35,35,34,50,35,50,49,35,49,48,48,47,46,48,46,45,45,44,43,45,43,56,45,56,55,45,55,54,58,43,39,48,45,54,48,54,53,48,53,52,59,58,39,35,48,52,35,52,51,35,51,62,35,62,61,35,61,60,60,59,39,60,39,35,66,97,96,66,96,95,98,97,66,98,66,65,98,65,64,98,64,63,98,63,93,98,93,92,91,90,89,91,89,88,91,88,87,87,86,85,87,85,84,84,83,82,84,82,81,84,81,80,80,79,78,80,78,77,80,77,76,76,75,74,76,74,73,70,69,68,70,68,67,70,67,66,70,66,95,70,95,94,99,98,92,99,92,91,91,87,84,80,76,73,80,73,72,80,72,71,100,99,91,100,91,84,84,80,71,84,71,70,84,70,94,84,94,101,84,101,100,103,102,131,103,131,130,103,130,129,103,129,128,128,127,126,128,126,125,116,115,114,116,114,113,116,113,112,116,112,111,116,111,110,110,109,108,110,108,107,110,107,106,110,106,105,105,104,103,103,128,125,103,125,124,103,124,123,103,123,122,117,116,110,105,103,122,105,122,121,105,121,120,105,120,119,118,117,110,110,105,119,110,119,118,133,132,149,133,149,148,133,148,147,133,147,146,133,146,145,145,144,143,145,143,142,142,141,140,142,140,139,139,138,137,139,137,136,139,136,135,139,135,134,139,134,133,139,133,145,139,145,142,150,155,154,150,154,153,150,153,152,150,152,151,157,156,159,157,159,158,161,160,163,161,163,162,164,180,179,164,179,178,176,175,174,176,174,173,176,173,172,176,172,171,176,171,170,170,169,168,170,168,167,167,166,165,167,165,164,167,164,178,167,178,177,167,177,176,167,176,170,185,204,203,205,204,185,205,185,184,184,183,182,184,182,181,184,181,201,201,200,199,201,199,198,201,198,197,201,197,196,194,193,192,192,191,190,192,190,189,189,188,187,189,187,186,189,186,185,189,185,203,189,203,202,189,202,206,184,201,196,184,196,195,184,195,194,192,189,206,192,206,205,205,184,194,205,194,192]};
const BLUE: Surf = { s: SURF.plain, c: 0x3a4f9a };

function board(k: MassSite, x: number, z: number, nx: number, nz: number, w: number) {
  const hit = wallAt(k, x, z, nx, nz);
  if (!hit) return;
  const { e, s } = hit, m = k.m, y = k.model.base + 3.05, h = 1.5, hw = w / 2 + 0.08;
  m.paint(BOARD).relief(e, s - hw, s + hw, y, y + h, 0.1, k.lod === 2);
  if (k.lod === 2) return;
  const dir = e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1;
  const P = (u: number, v: number): P3 => at(e, s + dir * u, y + v, 0.12);
  const out = (p: P3[]) => m.faceTo(p, e.nx, 0, e.nz);
  if (k.lod) { m.paint(BLUE).wall(e, s - hw + 0.2, s + hw - 0.2, y + 0.2, y + 0.5, s, y, 0.12); m.paint(DROP).wall(e, s - 0.2, s + 0.2, y + 0.7, y + 1.25, s, y, 0.12); return; }
  const G = FINE, sc = (w - 0.2) / G.w;
  const V = (i: number) => P((G.v[2 * i] / 1000 - G.w / 2) * sc, 0.2 + (G.v[2 * i + 1] / 1000) * sc);
  m.paint(BLUE);
  for (let i = 0; i < G.t.length; i += 3) out([V(G.t[i]), V(G.t[i + 1]), V(G.t[i + 2])]);
  const cy = 0.95, r = 0.27, N = 20;
  const drop = (i: number, f: number, dx = 0, dy = 0): P3 => {
    const a = (i / N) * Math.PI * 2, u = Math.sin(a) * Math.sin(a / 2) ** 1.2 * 1.3, v = (Math.cos(a) + 1) / 2;
    return P(dx + u * r * f, cy + dy + (v * 2.7 - 1) * r * f);
  };
  m.paint(DROP);
  for (let i = 0; i < N; i++) out([drop(i, 1), drop(i + 1, 1), drop(i + 1, 0.76, 0, 0.01), drop(i, 0.76, 0, 0.01)]);
  const curl: P3[] = [];
  for (let i = 0; i <= N / 2; i++) { const a = Math.PI * (0.15 + (i / (N / 2)) * 1.1); curl.push(P(0.03 + Math.cos(a) * 0.17, cy + 0.02 + Math.sin(a) * 0.17)); }
  curl.push(P(0.02, cy - 0.02));
  for (let i = 0; i < curl.length - 2; i++) out([curl[curl.length - 1], curl[i], curl[i + 1]]);
}

function wedge(k: MassSite, x0: number, x1: number, z0: number, z1: number, b: number, t0: number, t1: number, alongX: boolean, surf: Surf, ends = true) {
  const m = k.m.paint(surf), T = (x: number, z: number) => (alongX ? (x === x0 ? t0 : t1) : z === z0 ? t0 : t1);
  const c = (x: number, z: number): P3 => [x, T(x, z), z], f = (x: number, z: number): P3 => [x, b, z];
  m.faceTo([c(x0, z0), c(x1, z0), c(x1, z1), c(x0, z1)], 0, 1, 0);
  if (ends || alongX) {
    m.faceTo([f(x0, z1), f(x1, z1), c(x1, z1), c(x0, z1)], 0, 0, 1);
    m.faceTo([f(x0, z0), f(x1, z0), c(x1, z0), c(x0, z0)], 0, 0, -1);
  }
  if (ends || !alongX) {
    m.faceTo([f(x0, z0), f(x0, z1), c(x0, z1), c(x0, z0)], -1, 0, 0);
    m.faceTo([f(x1, z0), f(x1, z1), c(x1, z1), c(x1, z0)], 1, 0, 0);
  }
}

const raised = (d: Door) => !d.main && d.wall.e.nz > 0.9 && d.rise > 0.2;

function stair(k: MassSite, solid: boolean) {
  const o = k.doors.find(raised);
  if (!o || (!solid && k.lod === 2)) return;
  const m = k.m, e = o.wall.e, z0 = e.a[1], xe = Math.max(e.a[0], e.b[0]), xw = Math.min(e.a[0], e.b[0]);
  const { plinth: red, wall: tan } = k.detail.style;
  const top = o.ground + o.rise, near = k.lod === 0;
  const t = 0.3, land = z0 + 1.45, xa = xw - 0.25, xb = xe - 0.26;
  const n = Math.max(3, Math.round((top - k.groundY((xa + xb) / 2, land + 1.8)) / 0.17)), tread = 0.34, zs = land + (n - 1) * tread;
  const gs = k.groundY((xa + xb) / 2, zs + 0.2), rise = (top - gs) / n;
  const xr = xw - 1.6, xend = xr - 12, gr = k.groundY(xend, z0 + 0.7);
  const foot = Math.min(gs, gr, o.ground) - 0.6, up = 0.85, split = top + 0.4;

  const wall = (x0: number, x1: number, za: number, zb: number, a: number, b: number, alongX: boolean) => {
    if (solid) return wedge(k, x0, x1, za, zb, foot, a, b, alongX, red);
    if (!near) return wedge(k, x0, x1, za, zb, foot, a + 0.1, b + 0.1, alongX, red);
    const sa = Math.min(a, split), sb = Math.min(b, split);
    wedge(k, x0, x1, za, zb, foot, sa, sb, alongX, red);
    if (a > sa || b > sb) {
      const L = alongX ? x1 - x0 : zb - za, u = (sa === a || sb === b) && a !== b ? ((split - a) / (b - a)) * L : L;
      const [p, q, ta, tb] = a < b && sa === a ? [u, L, split, b] : [0, u, a, a > b && sb === b ? split : b];
      if (alongX) wedge(k, x0 + p, x0 + q, za, zb, split, ta, tb, true, tan);
      else wedge(k, x0, x1, za + p, za + q, split, ta, tb, false, tan);
    }
    const g = 0.04, P = (x: number, y: number, z: number): P3 => [x, y, z];
    const X0 = x0 - g, X1 = x1 + g, Z0 = za - g, Z1 = zb + g;
    const Y = (x: number, z: number) => (alongX ? (x === X0 ? a : b) : z === Z0 ? a : b);
    const ring: [number, number][] = [[X0, Z0], [X1, Z0], [X1, Z1], [X0, Z1]];
    m.paint(CAP).faceTo(ring.map(([x, z]) => P(x, Y(x, z) + 0.1, z)), 0, 1, 0);
    for (let i = 0; i < 4; i++) {
      const [px, pz] = ring[i], [qx, qz] = ring[(i + 1) % 4];
      m.faceTo([P(px, Y(px, pz) - 0.02, pz), P(qx, Y(qx, qz) - 0.02, qz), P(qx, Y(qx, qz) + 0.1, qz), P(px, Y(px, pz) + 0.1, pz)], (px + qx) / 2 - (x0 + x1) / 2, 0, (pz + qz) / 2 - (za + zb) / 2);
    }
  };

  wedge(k, xr, xe, z0, land, foot, top, top, true, CONC);
  wedge(k, xend, xr, z0, land, foot, gr + 0.02, top, true, CONC);
  if (solid || !near) wedge(k, xa, xb, land, zs + tread, foot, top, gs, false, CONC);
  else for (let i = 1; i < n; i++) wedge(k, xa, xb, land + (i - 1) * tread, land + i * tread, foot, top - i * rise, top - i * rise, false, CONC);

  const hi = top + up, lo = gs + 0.75, zf = zs + 0.1;
  wall(xb, xe, z0, land, hi, hi, false);
  wall(xb, xe, land, zf, hi, lo, false);
  wall(xa - t, xa, land + t, zf, hi, lo, false);
  if (near) { wall(xb, xe, zf, zf + 0.35, lo, lo, false); wall(xa - t, xa, zf, zf + 0.35, lo, lo, false); }
  wall(xr, xa, land, land + t, hi, hi, true);
  wall(xend, xr, land, land + t, gr + 0.8, hi, true);
  wall(xr, xw, z0 - t, z0, hi, hi, true);
  wall(xend, xr, z0 - t, z0, gr + 0.8, hi, true);
  if (solid) return;
  m.paint(CONC);
  const walk = (x0: number, x1: number, za: number, zb: number) => {
    const N = 4, G = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.05, z];
    for (let i = 0; i < N; i++) { const a = za + ((zb - za) * i) / N, b = za + ((zb - za) * (i + 1)) / N; m.faceTo([G(x0, a), G(x1, a), G(x1, b), G(x0, b)], 0, 1, 0); }
  };
  walk(xa, xb, zs, -998.2);
  walk(xend - 1.5, xend, z0, -998.2);
  if (!near) return;

  m.paint(RAIL);
  const r = 0.045, h = 0.88, x = xb - 0.08;
  m.beam([x, top + h, land - 0.3], [x, top + h, land], r);
  m.beam([x, top + h, land], [x, gs + rise + h, zs], r);
  m.beam([x, gs + rise + h, zs], [x, gs + rise + h, zs + 0.3], r);
  for (const z of [z0 + 0.08, land - 0.08]) {
    m.beam([xw - 0.2, top + h, z], [xr, top + h, z], r);
    m.beam([xr, top + h, z], [xend + 0.2, gr + h, z], r);
  }
  const hw = o.w / 2, y1 = top + o.h;
  for (const [a, b] of [[0.06, o.s - hw - 0.04], [o.s + hw + 0.04, e.len - 0.06]]) {
    if (b - a < 0.15) continue;
    m.paint(FRAME).wall(e, a, b, top, y1 + 0.06, a, top, 0.03);
    m.paint(GLASS).wall(e, a + 0.05, b - 0.05, top + 0.1, y1, a, top, 0.045);
  }
}

function lamp(k: MassSite, x: number, z: number, nx: number, nz: number, y: number) {
  const hit = wallAt(k, x, z, nx, nz);
  if (!hit) return;
  const { e, s } = hit, Y = k.model.base + y;
  k.m.paint({ s: SURF.metal, c: 0x6a655e }).relief(e, s - 0.16, s + 0.16, Y, Y + 0.26, 0.2);
  k.m.paint({ s: SURF.lamp, c: 0xffe2b0 }).wall(e, s - 0.12, s + 0.12, Y + 0.03, Y + 0.14, s, Y, 0.21);
}

function mainBlock(k: MassSite) {
  board(k, -63.85, -1000.4, 1, 0, 2.9);
  board(k, -82.2, -1000.1, -1, 0, 2.6);
  stair(k, false);
  if (k.lod > 1) return;
  k.m.paint(FRAME);
  for (const w of D.windows(k, D.outerWalls(k, { min: 2.5 }))) {
    if (w.height < 1.5 || w.width < 1.7) continue;
    const y = w.y0 + w.height * 0.3;
    if (k.lod) k.m.wall(w.wall.e, w.s0, w.s1, y - 0.05, y + 0.05, w.s0, y, w.o + 0.03);
    else { const o = w.o - (w.win?.recess ?? 0.14) + 0.07; k.m.ebox(w.wall.e, w.s0, w.s1, y - 0.045, y + 0.045, o - 0.1, o); }
  }
  if (k.lod) return;
  lamp(k, -63.85, -1004.0, 1, 0, 3.65);
  lamp(k, -82.2, -1001.95, -1, 0, 3.65);
}

export default {
  id: 'osm:way/286198549',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSteps: raised });
    for (const w of model.detail?.[0].walls ?? []) for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      p.win = { ...p.win, h: 1.85, sill: 0.05 };
      p.id = city.addStyle(p.win);
    }
    model.detail?.forEach((d, i) => {
      const y = model.masses[i].y0 + d.style.plinthH + 0.1;
      if (d.style.plinthH > 0.15) for (const w of d.walls) for (const c of w.fit?.cuts ?? []) if (!c.coat && c.y0 > model.masses[i].y0 + 0.5 && c.y0 < y && c.y1 > y) c.y0 = y;
    });
  },
  collide(k: MassSite) { if (k.mass.part === 0) stair(k, true); },
  draw(k: MassSite) {
    if (k.mass.part === 0) return mainBlock(k);
    if (k.mass.part !== 1) return;
    const m = k.m, near = k.lod === 0, far = k.lod === 2;
    const e = k.detail.walls.find((w) => w.e.nz > 0.9)?.e, side = k.detail.walls.find((w) => w.e.nx > 0.9)?.e;
    if (!e || !side) return;
    const L = e.len, D = side.len, y0 = k.mass.y1, hw = L / 2, R = (hw * hw + RISE * RISE) / (2 * RISE);
    const Y = (s: number) => y0 + RISE - R + Math.sqrt(R * R - (s - hw) ** 2);
    const N = near ? 16 : far ? 5 : 10, P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
    const quad = (p: P3[], dx: number, dy: number, dz: number) => m.faceTo(p, dx, dy, dz);
    const brick = k.detail.style.wall;
    const back = -D - BACK;

    m.paint(brick);
    for (let i = 0; i < N; i++) {
      const a = (L * i) / N, b = (L * (i + 1)) / N;
      m.wall(e, a, b, y0, Y(a) + 0.02, a, y0, 0, Y(b) + 0.02);
      quad([P(a, y0, -D), P(b, y0, -D), P(b, Y(b) + 0.02, -D), P(a, Y(a) + 0.02, -D)], -e.nx, 0, -e.nz);
    }
    const s0 = -SIDE, s1 = L + SIDE;
    for (let i = 0; i < N; i++) {
      const a = s0 + ((s1 - s0) * i) / N, b = s0 + ((s1 - s0) * (i + 1)) / N, ya = Y(a), yb = Y(b);
      m.paint(ROOF); quad([P(a, ya + THICK, OUT), P(b, yb + THICK, OUT), P(b, yb + THICK, back), P(a, ya + THICK, back)], 0, 1, 0);
      m.paint(FASCIA);
      quad([P(a, ya, OUT), P(b, yb, OUT), P(b, yb + THICK, OUT), P(a, ya + THICK, OUT)], e.nx, 0, e.nz);
      quad([P(a, ya, back), P(b, yb, back), P(b, yb + THICK, back), P(a, ya + THICK, back)], -e.nx, 0, -e.nz);
      if (!far) { m.paint(SOFFIT); quad([P(a, ya, OUT), P(b, yb, OUT), P(b, yb, back), P(a, ya, back)], 0, -1, 0); }
    }
    m.paint(FASCIA);
    for (const [s, d] of [[s0, -1], [s1, 1]]) quad([P(s, Y(s), OUT), P(s, Y(s), back), P(s, Y(s) + THICK, back), P(s, Y(s) + THICK, OUT)], e.tx * d, 0, e.tz * d);

    const g0 = 0.55, g1 = L - 0.55, lo = k.mass.y0 + 4.2, n = 6, bw = (g1 - g0) / n, head = 0.5;
    const src = k.detail.walls.flatMap((w) => w.fit?.panels ?? []).find((p) => p.win)?.win ?? k.model.detail![0].style.win;
    const H = Math.round((y0 + RISE - lo) * 10) / 10 + 0.6;
    const win: Win = { ...src, mode: MODE.curtain, w: bw, h: H, sill: 0.3, floorH: H + 0.6, cols: 1, rows: 2, trimBits: 0, band: 0, lift: 0, frame: 0xe6e5e0, glass: 0x2e3a44, deep: undefined, splay: undefined, slab: undefined, base: undefined };
    const id = k.kit.id(`impactlife|${bw.toFixed(2)}|${H.toFixed(1)}`, win);
    const strip = (ed: Edge, a: number, b: number, l0: number, l1: number, t0: number, t1: number, o: number) => m.wall(ed, a, b, l0, t0, a - g0, l0 - lo + 0.3, o, t1, l1);
    for (let i = 0; i < N; i++) {
      const a = Math.max(g0, (L * i) / N), b = Math.min(g1, (L * (i + 1)) / N);
      if (b - a < 1e-3) continue;
      m.paint(TRIM, id, bw); strip(e, a, b, lo, lo, Y(a) - head, Y(b) - head, 0.08);
      m.paint(TRIM); strip(e, a, b, Y(a) - head, Y(b) - head, Y(a) + 0.02, Y(b) + 0.02, 0.1);
    }
    const d = 0.5, g = k.mass.y0, red = k.model.detail![0].style.plinth;
    const courses = [[g - 0.3, g + 0.8], [g + 2.75, g + 2.99]];
    for (const [a, b] of [[0, g0], [g1, L]]) {
      m.paint(brick, 0, g).relief(e, a, b, g + 0.8, y0, d, far);
      quad([P(a, y0, d), P(b, y0, d), P(b, Y(b) + 0.02, d), P(a, Y(a) + 0.02, d)], e.nx, 0, e.nz);
      const i = a === 0 ? b : a, sg = a === 0 ? 1 : -1;
      quad([P(i, y0, 0), P(i, y0, d), P(i, Y(i) + 0.02, d), P(i, Y(i) + 0.02, 0)], e.tx * sg, 0, e.tz * sg);
      const o = a === 0 ? a : b;
      quad([P(o, y0, 0), P(o, y0, d), P(o, Y(o) + 0.02, d), P(o, Y(o) + 0.02, 0)], -e.tx * sg, 0, -e.tz * sg);
      m.paint(red, 0, g);
      m.relief(e, a, b, g - 0.3, g + 0.8, d, far);
      if (!far) m.relief(e, a - 0.02, b + 0.02, g + 2.75, g + 2.99, d + 0.02);
    }
    m.paint(red, 0, g);
    if (!far) for (const [a, b] of courses) {
      m.relief(side, -0.5, 1.2, a, b, 0.03, far); m.relief(side, D - 0.8, D + 0.03, a, b, 0.03, far);
    }
    if (far) return;
    m.paint(TRIM).relief(e, g0, g1, lo - 0.1, lo + 0.18, 0.28);
    for (let i = 0; i < N; i++) {
      const a = Math.max(g0, (L * i) / N), b = Math.min(g1, (L * (i + 1)) / N);
      if (b - a < 1e-3) continue;
      strip(e, a, b, Y(a) - head, Y(b) - head, Y(a) + 0.02, Y(b) + 0.02, 0.3);
      quad([P(a, Y(a) - head, 0), P(b, Y(b) - head, 0), P(b, Y(b) - head, 0.3), P(a, Y(a) - head, 0.3)], 0, -1, 0);
    }
    if (!near) return;
    m.paint(FRAME);
    for (let i = 0; i <= n; i++) { const s = g0 + i * bw; m.relief(e, s - 0.05, s + 0.05, lo, Y(s) - head + 0.05, 0.13); }
  },
} satisfies Site;
