import { site, type SiteKit } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import { serviceDoor } from '../realism/mf-craft-garage.ts';
import { carve } from '../realism/mf-craft-windows-core.ts';
import { MODE, SURF, material, mixc, type P3, type Surf } from './_api.ts';
import { fitOf } from '../realism/mf-craft-garage-core.ts';
import { Pen, dim, hash, surf } from './_601-south-wright-street-pen.ts';

const block = (c: string) => material('concrete_block_painted', c, surf(SURF.block, 0xc4bdae));
let TILE = surf(SURF.block, 0xf4f4f2), COBALT = surf(SURF.block, 0x2a3fb0), CREAM = surf(SURF.block, 0xd9d0bc);
const STRIPES = [0xb23c3c, 0xe4e3de, 0x2450a4];
const CAP = surf(SURF.metal, 0x4a3a34), ALU = 0xc4c8cc, FRAME = surf(SURF.metal, 0xc8ccd0);
const ZINC = surf(SURF.metal, 0xa3a8ab), IRON = surf(SURF.metal, 0x3e3834), CONC = surf(SURF.concrete, 0x9d998f);
const SOFFIT = surf(SURF.plain, 0xe6e2d8), BARE = surf(SURF.plain, 0x57483f), SLATE = 0x46536a;


const PLINTH = 0.45, SILL = 1.35, HEAD = 2.72, F0 = 2.95, F1 = 4.55, FD = 0.3, SKIN = 0.1, CORNER = 1.3;
const COURSE = 0.135, KU = (1.6256 / 8) / 0.4, KV = (1.6256 / 24) / COURSE;
const spread = (a: number, b: number, gap: number) => { const n = Math.max(1, Math.round((b - a) / gap)); return Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n); };

function tile(p: Pen, f: Surf, a: number, b: number, y0: number, y1: number, o = SKIN, lo = 1, hi = 1) {
  if (b - a < 1e-3) return;
  if (p.lod) { p.tiled(f, a, b, y0, y1, o, KU, KV, lo, hi, SILL); return; }
  const deep = f === COBALT, swing = deep ? 0.12 : 0.03;
  p.glaze(f, spread(a, b, p.close ? 0.8 : 1.6), spread(y0, y1, 0.7), o, KU, KV, SILL, (s, y) => {
    const w = Math.sin(s * 1.3 + y * 2.1) * 0.6 + Math.sin(s * 3.1 - y * 1.7) * 0.4;
    return [(lo + ((hi - lo) * (y - y0)) / (y1 - y0)) * (1 + swing * w), (deep ? 0.02 : 0.06) + 0.04 * w, 0.06 * Math.sin(s * 0.9 + 1)];
  });
}

function courses(p: Pen, a: number, b: number, o: number) {
  tile(p, COBALT, a, b, -0.5, PLINTH, o, 0.85, 1);
  tile(p, TILE, a, b, PLINTH, SILL - COURSE, o, 0.95, 1);
  tile(p, COBALT, a, b, SILL - COURSE, SILL, o, 0.97, 1.05);
}

const BOARD = 0.25;
const wear = (s: number) => Math.max(Math.exp(-(((s - 7.6) / 1.7) ** 2)), 0.55 * Math.exp(-(((s - 4.1) / 1.1) ** 2)), 0.6 * Math.exp(-(((s - 10.4) / 0.8) ** 2)), 0.5 * Math.exp(-(((s - 15.2) / 0.7) ** 2)));

function flake(p: Pen, u: number, w: number, h: number, id: number, o: number, f: Surf) {
  const n = p.close ? 6 : 4, flip = hash(id, 17) < 0.5, slant = 0.3 + 0.7 * hash(id, 18);
  let drift = 0.6 + 0.4 * hash(id, 19);
  const top: number[] = [];
  for (let j = 0; j <= n; j++) {
    drift = Math.min(1.15, Math.max(0.35, drift + (hash(id, 20 + j) - 0.5) * 0.7));
    const t = (flip ? n - j : j) / n;
    top.push(F0 + h * drift * (1 - slant * t * t));
  }
  for (let j = 0; j < n; j++) {
    const a = u + (w * j) / n, b = u + (w * (j + 1)) / n;
    p.poly(f, [[a, F0, o], [b, F0, o], [b, top[j + 1], o], [a, top[j], o]], [0, 0, 1]);
  }
}

function fascia(p: Pen, a: number, b: number, first: number) {
  const w = BOARD, d = p.lod === 2 ? 0.05 : FD, n = Math.round((b - a) / w);
  for (let i = 0; i < n; i++) {
    const id = first + i, c = STRIPES[(id + 6) % 3], s = a + i * w, e = s + w;
    if (p.lod) { p.face(surf(SURF.plain, c), s, e, F0, F1, d); continue; }
    const q = hash(id, 4), k = wear(s + w / 2), fade = 0.05 + q * 0.12 + k * 0.3 * (0.4 + hash(id, 5));
    const f = surf(SURF.plain, mixc(c, 0xc9c3b8, fade));
    p.tiled(f, s, e, F0, F1, d, 1, 1, 0.9 - 0.16 * k, 1.03);
    const r = hash(id, 12);
    if (r < k * 0.85 - 0.1 || r > 0.98) {
      const size = 0.04 + 0.2 * k * (0.25 + 1.1 * hash(id, 15) ** 1.5), fw = w * (0.25 + 0.75 * Math.min(1, hash(id, 14) * 0.8 + k * 0.4));
      const u = s + (w - fw) * (hash(id, 13) < 0.5 ? 0 : 1);
      flake(p, Math.max(s, u - 0.02), Math.min(w, fw + 0.04) - (u - 0.02 < s ? 0.02 : 0), size * 1.5 + 0.03, id + 50, d + 0.004, surf(SURF.plain, mixc(c, 0xcfc8ba, 0.55)));
      flake(p, u + 0.01, fw - 0.03, size, id + 100, d + 0.008, dim(BARE, 0.8 + 0.5 * hash(id, 16)));
    }
    if (p.close) p.face(dim(f, 0.78), s, s + 0.01, F0, F1, d + 0.002);
  }
  if (p.lod === 2) return;
  p.lid(SOFFIT, a, b, F0, 0, FD, -1);
  if (!p.lod) for (let s = a + 0.6; s < b - 0.1; s += 0.6) p.lid(dim(SOFFIT, 0.62), s, s + 0.02, F0 - 0.006, SKIN, FD, -1);
  p.box(CAP, a, b, F1, F1 + 0.08, -0.05, FD + 0.03, 'lr');
}

function unparapet(p: Pen) {
  const L = p.len, top = p.w.top, crown = p.w.crown, a = 0.4, b = L - 0.4;
  if (crown - top < 0.1) return;
  carve(p.m, p.e, { s0: a, s1: b, y0: top + p.Y, y1: crown + 0.3 + p.Y }, -0.5, 0.15);
  p.side(surf(SURF.plain, 0xcfc8b6), a, top, crown + 0.02, -0.36, 0.06, 1);
  p.side(surf(SURF.plain, 0xbdb7aa), b, top, crown + 0.02, -0.36, 0.06, -1);
  p.box(CAP, a, b, top - 0.02, top + 0.04, -0.45, 0.02, 'blrk');
}

function north(p: Pen) {
  const L = p.len, start = CORNER, end = L, W = 3.0, pitch = 3.4, first = 2.3;
  const skin = p.lod === 2 ? 0.03 : SKIN;
  unparapet(p);
  p.k.standIn('jerusalem-restaurant', () => {
    const pier = 0.55, f = 0.3;
    p.tiled(CREAM, 0, pier, -0.5, F0, skin, 1.6, 2.6);
    courses(p, pier, start, skin);
    tile(p, TILE, pier, start, SILL, F0, skin);
    fascia(p, f, start, -4);
    if (p.lod < 2) { p.side(surf(SURF.plain, STRIPES[2]), f, F0, F1, 0, FD, -1); p.side(CAP, f, F1, F1 + 0.08, 0, FD + 0.03, -1); }
  });
  courses(p, start, end, skin);
  tile(p, TILE, start, end, HEAD, F0, skin, 0.95, 0.72);
  let s = start;
  for (let i = 0; i < 5; i++) {
    const a = first + i * pitch, b = a + W, c = a + W / 2;
    tile(p, TILE, s, a, SILL, HEAD, skin);
    s = b;
    p.pane(a, b, SILL, HEAD, p.lod === 2 ? 0.05 : 0.02, ALU);
    if (p.lod === 2) continue;
    p.side(TILE, a, SILL, HEAD, 0, SKIN, 1); p.side(TILE, b, SILL, HEAD, 0, SKIN, -1);
    p.lid(dim(TILE, 0.8), a, b, HEAD, 0, SKIN, -1);
    p.box(FRAME, a - 0.02, b + 0.02, SILL - 0.025, SILL + 0.025, 0.02, SKIN + 0.03, 'b');
    p.bar(FRAME, c - 0.025, c + 0.025, SILL, HEAD, 0.02, 0.06);
    if (p.lod) continue;
    const t = 0.045;
    const lip = 0.035, lf = SKIN + 0.012;
    p.face(FRAME, a - lip, b + lip, HEAD, HEAD + lip, lf);
    p.face(FRAME, a - lip, a, SILL + 0.025, HEAD, lf); p.face(FRAME, b, b + lip, SILL + 0.025, HEAD, lf);
    p.bar(FRAME, a, b, HEAD - t, HEAD, 0.02, 0.06);
    p.bar(FRAME, a, a + t, SILL, HEAD, 0.02, 0.058); p.bar(FRAME, b - t, b, SILL, HEAD, 0.02, 0.058);
    p.face(FRAME, a, b, SILL + 0.025, SILL + 0.06, 0.055);
  }
  tile(p, TILE, s, end, SILL, HEAD, skin);
  if (p.lod < 2) {
    p.side(TILE, start, -0.5, F0, 0, SKIN, -1);
    p.side(TILE, end, -0.5, F0, 0, SKIN, 1);
  }
  const stop = start + Math.floor((end - start) / BOARD + 1e-6) * BOARD;
  fascia(p, start, stop, 0);
  if (p.lod === 2) return;
  const last = surf(SURF.plain, STRIPES[(Math.round((stop - start) / BOARD) - 1) % 3]);
  p.side(surf(SURF.plain, STRIPES[0]), start, F0, F1, 0, FD, -1);
  p.side(last, stop, F0, F1, 0, FD, 1);
  p.side(CAP, stop, F1, F1 + 0.08, 0, FD + 0.03, 1);
  p.side(CAP, start, F1, F1 + 0.08, 0, FD + 0.03, -1);
  if (p.lod) return;
  const x = start + 0.45, o = SKIN + 0.02;
  p.box(ZINC, x - 0.065, x + 0.065, 0.6, F0, o, o + 0.1, 'tb');
  p.box(IRON, x - 0.085, x + 0.085, -0.3, 0.62, SKIN, o + 0.13, 'b');
  p.box(dim(IRON, 1.2), x - 0.1, x + 0.1, 0.56, 0.66, SKIN, o + 0.145);
  if (p.close) {
    for (const d of [-0.03, 0.03]) p.face(dim(ZINC, 0.78), x + d - 0.008, x + d + 0.008, 0.66, F0, o + 0.104);
    for (const h of [1.5, 2.4]) p.box(dim(ZINC, 0.8), x - 0.09, x + 0.09, h, h + 0.04, SKIN, o + 0.11);
  }
}

function south(p: Pen) {
  const L = p.len, top = p.w.crown;
  if (p.lod) return;
  p.box(surf(SURF.metal, 0x8f959c), 0.3, L - 0.6, top - 0.75, top - 0.55, 0, 0.18);
  P.conduit(p.w, [[L - 1.0, top - 0.8], [L - 1.0, 3.3], [L - 1.3, 3.0], [L - 1.3, 2.2]], { box: true });
  P.conduit(p.w, [[L - 1.3, 2.9], [L - 6, 2.9]]);
  p.box(FRAME, L - 0.2, L - 0.02, -0.4, top - 0.4, 0, 0.02, 'tb');
}

const LEAVES = [0x7d6a58, 0x73787e, 0x8a8c86, 0x6c756c];

const DUCT = 2.75;

function stained(p: Pen, doors: number[]) {
  const L = p.len, top = p.w.crown - 0.2, gap = p.close ? 0.7 : 1.3;
  const keys = doors.flatMap((c) => [c - 0.9, c + 0.9, c + 1.5, c + 2.1]).sort((a, b) => a - b);
  const xs = [0.1];
  for (const k of [...keys, L - 0.1]) {
    const a = xs[xs.length - 1], n = Math.max(1, Math.ceil((k - a) / gap));
    if (k - a < 0.08) continue;
    for (let j = 1; j <= n; j++) xs.push(a + ((k - a) * j) / n);
  }
  const ys = p.close ? [-0.3, 0.3, 0.7, 1.2, 1.8, 2.7, 3.6, 4.2, top] : [-0.3, 0.5, 1.4, 2.7, 3.8, top];
  p.skin(p.w.finish, xs, ys, 0.006, 0x3a2c20, (s, y) => {
    const n = 0.5 + 0.5 * Math.sin(s * 1.7 + Math.sin(s * 0.6) * 2);
    let t = 0.06 + 0.45 * Math.max(0, 1 - y / (0.6 + 0.5 * n)) + 0.18 * n * Math.max(0, 1 - (top - y) / 1.2);
    for (const c of doors) {
      t += 0.3 * Math.max(0, 1 - Math.abs(s - c - 1.5) / 0.7) * Math.max(0, 1 - Math.abs(y - DUCT) / 1.2);
      t += 0.35 * Math.max(0, 1 - Math.abs(s - c) / 1.3) * Math.max(0, 1 - Math.abs(y - 1.1) / 0.9);
    }
    return t;
  });
}

function runs(p: Pen, x: number, y: number, half: number, len: number, seed: number) {
  const f = p.w.finish, n = p.close ? 6 : 4, dark = surf(f.s, mixc(f.c, 0x2a1d12, 0.5)), mid = surf(f.s, mixc(f.c, 0x2a1d12, 0.3));
  p.skin(f, [x - half - 0.08, x - half * 0.5, x + half * 0.5, x + half + 0.08], [y - 0.45, y - 0.15, y + 0.05], 0.012, 0x2a1d12,
    (s, h) => (Math.abs(s - x) > half || h < y - 0.4 ? 0.1 : 0.55));
  for (let i = 0; i < n; i++) {
    const c = x + half * ((2 * (i + 0.2 + 0.6 * hash(seed, i))) / n - 1), w = 0.015 + 0.03 * hash(seed, i + 10);
    const l = len * (0.25 + 0.75 * hash(i, seed)), b = (hash(seed + 3, i) - 0.5) * 0.06, o = 0.016 + (i % 2) * 0.003, k = y - l * 0.5;
    p.poly(dark, [[c - w, y, o], [c + w, y, o], [c + b + w * 0.55, k, o], [c + b - w * 0.55, k, o]], [0, 0, 1]);
    p.poly(mid, [[c + b - w * 0.55, k, o], [c + b + w * 0.55, k, o], [c + b * 0.5, y - l, o]], [0, 0, 1]);
  }
}

function duct(p: Pen, x: number, seed: number) {
  const up = p.w.crown + 0.45, h = 0.26, a = x - h, b = x + h, y = DUCT, o0 = 0.16, o1 = 0.56, m = 0.18, side = dim(ZINC, 0.93), band = dim(ZINC, 0.7);
  runs(p, x, y - 0.25, 0.3, seed > 10 ? 0.8 : 2.0, seed);
  p.box(band, a - 0.07, b + 0.07, y - 0.3, y + 0.3, 0, 0.04, 'b');
  p.box(ZINC, a, b, y - 0.22, y + 0.22, 0.04, o1 - m, 'lrb');
  p.lid(dim(ZINC, 0.8), a, b, y - 0.22, 0.04, o1 - m, -1);
  p.poly(dim(ZINC, 0.9), [[a, y - 0.22, o1 - m], [b, y - 0.22, o1 - m], [b, y - 0.22 + m, o1], [a, y - 0.22 + m, o1]], [0, -1, 1]);
  p.box(ZINC, a, b, y - 0.22 + m, up - m, o0, o1, 'tblrk');
  const crown = up + 0.4;
  p.poly(ZINC, [[a, crown - m, o1], [b, crown - m, o1], [b, crown, o1 - m], [a, crown, o1 - m]], [0, 1, 1]);
  p.face(ZINC, a, b, up - m, crown - m, o1);
  p.lid(ZINC, a, b, crown, -1.2, o1 - m); p.lid(dim(ZINC, 0.8), a, b, up, -0.8, o0, -1);
  p.box(side, a, b, p.w.top, crown, -1.2, -0.8, 'tk');
  const outline: [number, number][] = [[y - 0.22, 0.04], [y - 0.22, o1 - m], [y - 0.22 + m, o1], [y + 0.22, o1], [y + 0.22, 0.04]];
  const bend: [number, number][] = [[up, o0], [up, o1], [crown - m, o1], [crown, o1 - m], [crown, o0]];
  for (const [s, d] of [[a, -1], [b, 1]]) {
    p.poly(side, outline.map(([v, o]) => [s, v, o] as P3), [d, 0, 0]);
    p.side(side, s, y + 0.22, up, o0, o1, d);
    p.poly(side, bend.map(([v, o]) => [s, v, o] as P3), [d, 0, 0]);
    p.side(side, s, up, crown, -0.8, o0, d);
  }
  for (const v of [3.5, 4.5]) {
    p.box(band, a - 0.02, b + 0.02, v, v + 0.05, o0, o1 + 0.02, 'b');
    p.box(IRON, a - 0.16, b + 0.16, v - 0.05, v, 0, o1 - 0.1, 'b');
    for (const s of [a - 0.1, b + 0.1]) p.poly(IRON, [[s, v - 0.05, 0], [s, v - 0.05, 0.4], [s, v - 0.4, 0]], [s < x ? -1 : 1, 0, 0]);
    for (const s of [a - 0.1, b + 0.1]) p.poly(IRON, [[s, v - 0.05, 0], [s, v - 0.05, 0.4], [s, v - 0.4, 0]], [s < x ? 1 : -1, 0, 0]);
  }
}

function caged(p: Pen, c: number, y: number) {
  const glow = surf(SURF.lamp, 0xfff0d0), w = 0.17, h = 0.11;
  p.box(IRON, c - w - 0.03, c + w + 0.03, y - h - 0.03, y + h + 0.03, 0, 0.05, '');
  p.box(glow, c - w, c + w, y - h, y + h, 0.05, 0.15);
  const wire = surf(SURF.plain, 0x2b2a29);
  for (const d of [-0.085, 0, 0.085]) p.face(wire, c + d - 0.011, c + d + 0.011, y - h, y + h, 0.16);
  p.face(wire, c - w, c + w, y - 0.011, y + 0.011, 0.163);
  for (const [s, d] of [[c - w - 0.008, -1], [c + w + 0.008, 1]]) p.side(wire, s, y - 0.011, y + 0.011, 0.05, 0.16, d);
}

function rear(p: Pen) {
  const doors = [0, 1, 2, 3].map((i) => 3.6 + i * 6.5);
  if (!p.lod) stained(p, doors);
  doors.forEach((c, i) => {
    const g = p.ground(c);
    serviceDoor(p.w, c, { kind: i === 2 ? 'lite' : i === 1 ? 'louvre' : 'steel', surf: surf(SURF.metal, LEAVES[i]), flip: i % 2 === 1, lamp: false, solid: false, y: g, o: 0.01, text: i === 3 ? 'STAFF ONLY' : undefined });
    if (p.lod) return;
    const x = c + 1.5, face = 0.06;
    caged(p, c, g + 2.5);
    if (i % 2) p.w.castLight(c, g + 2.35, 0.8, { color: 0xffd29a, intensity: 1, range: 7 });
    p.box(surf(SURF.metal, 0x8d8a84), c - 0.5, c + 0.5, g + 0.03, g + 0.065, 0.02, 0.2, 'b');
    p.lid(surf(SURF.concrete, 0x6f6a62), c - 0.35, c + 0.3, g + 0.048, 0.2, 0.75);
    if (i !== 1) p.tiled(surf(SURF.metal, 0x8f9294), c - 0.43, c + 0.43, g + 0.08, g + 0.36, face + 0.008, 1, 1, 0.6, 0.95);
    if (i % 2) duct(p, x, i * 7);
    else { P.vent(p.w, x, 3.1, { kind: 'hood', width: 0.7, h: 0.6, o: 0.01 }); runs(p, x, 2.85, 0.28, 1.5, i * 7 + 1); }
    if (i < 3) P.meter(p.w, c + 2.8, g + 1.5, { kind: i % 2 ? 'gas' : 'electric', count: 2, ground: g, o: 0.01 });
  });
  if (!p.lod) for (const s of [1.4, 14.8]) P.downspout(p.w, s, { y1: p.w.crown - 0.1, kind: 'box' });
}

function roof(k: SiteKit, y: number) {
  if (k.lod === 2) return;
  k.box(dim(CONC, 0.9), -168.9, -428.4, y - 0.05, y + 0.25, 20, 0.3, 0);
  P.rooftopUnit(k, -163.2, -433.2, { width: 2.4, depth: 1.3, h: 0.8, y, duct: false, surf: surf(SURF.metal, 0x8d9496) });
  P.rooftopUnit(k, -171, -412, { width: 2.4, depth: 1.4, h: 1.0, y });
  if (k.lod) return;
  for (const [x, z] of [[-167.1, -431.9], [-171.9, -430.3], [-169.7, -429.2], [-173.9, -425.2], [-175.5, -411.5]]) P.roofVent(k, x, z, { kind: 'mushroom', y, h: 0.7 });
  for (const [x, z] of [[-169.1, -421], [-167.4, -420.6], [-165.1, -417.8]]) P.condenser(k, x, z, { y });
  P.roofVent(k, -173.9, -422.5, { kind: 'gooseneck', y, h: 0.8 });
  P.roofVent(k, -176.5, -416, { kind: 'stack', y, h: 1.4 });
}

export default site({
  id: 'osm:way/562609202',
  far: true,
  style(st, { side }) {
    st.feat = new Set([...st.feat, 'no_clutter', 'no_cornice']);
    st.bands = false; st.cornice = 0;
    if (!side) { st.wall = block('#dcd3bd'); st.trim = surf(SURF.plain, 0xcfc8b6); return; }
    st.wall = side === 'S' ? surf(SURF.plain, SLATE) : block(side === 'N' ? '#dcd3bd' : '#c4bdae');
    st.trim = surf(SURF.plain, side === 'S' ? SLATE : 0xbdb7aa);
    st.win = { ...st.win, mode: MODE.none, cols: 1, rows: 1, trimBits: 0, group: 1, uneven: 0 };
    st.ground = st.top = st.second = undefined;
    st.plinthH = 0;
  },
  arrange(_city, model) {
    (model.detail ?? []).forEach((d, i) => {
      d.elements = undefined;
      for (const w of d.walls) if (w.e.nz < -0.9) {
        const y = model.masses[i].y1 + d.style.parapet;
        fitOf(w).crests.push({ kind: 'raised', s0: 0.4, s1: w.e.len - 0.4, y, rise: 0, steps: 0, surf: CAP, cap: CAP, window: false, back: 0 });
      }
    });
  },
  build(k: SiteKit) {
    if (k.raw.col) return;
    TILE = k.surf('brick_gloss', '#f6f6f4'); COBALT = k.surf('brick_gloss', '#263a9e'); CREAM = k.surf('concrete_block_painted', '#d9d0bc');
    const n = k.wall('N'), s = k.wall('S'), w = k.wall('W');
    if (n) north(new Pen(k, n));
    if (s) south(new Pen(k, s));
    if (w) rear(new Pen(k, w));
    if (n) roof(k, n.top);
  },
});
