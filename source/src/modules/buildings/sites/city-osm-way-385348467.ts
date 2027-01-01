import { SURF, MODE, TRIM, at, edgeAB, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Win } from './_api.ts';
import type { Door, Model, Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const plain = (c: number): Surf => ({ s: SURF.plain, c });
function quad(m: MeshBuf, e: Edge, p: [number, number, number][], ds: number, dy: number, dout: number) {
  m.faceTo(p.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
function flat(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  quad(m, e, [[s0, y0, o], [s1, y0, o], [s1, y1, o], [s0, y1, o]], 0, 0, 1);
}
function slab(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) {
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d);
  else flat(k.m, e, s0, s1, y0, y1, d);
}
function light(k: MassSite, e: Edge, s: number, y0: number, w: number, h: number, win: Win, casing: Surf, o = 0, cw = 0.12) {
  const s0 = s - w / 2, s1 = s + w / 2, y1 = y0 + h, pad = 0.04;
  const W: Win = { ...win, mode: MODE.punched, group: 1, w, h, sill: pad, floorH: h + 2 * pad, trimBits: win.trimBits & TRIM.rail, band: 0, lift: 0, uneven: 0, fit: 0,
    recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed: win.seed === k.detail.style.win.seed ? 5 : win.seed };
  const id = k.kit.id(`city|${w}|${h}|${W.frame}|${W.cols}|${W.rows}|${W.trimBits}|${W.glass}`, W);
  k.m.paint(casing);
  if (k.lod === 0) {
    k.m.ebox(e, s0 - cw, s1 + cw, y1, y1 + cw * 1.2, o, o + 0.09);
    k.m.ebox(e, s0 - cw - 0.04, s1 + cw + 0.04, y0 - 0.1, y0, o, o + 0.13);
    k.m.ebox(e, s0 - cw, s0, y0, y1, o, o + 0.07, 3);
    k.m.ebox(e, s1, s1 + cw, y0, y1, o, o + 0.07, 3);
  } else flat(k.m, e, s0 - cw, s1 + cw, y0 - cw, y1 + cw, o + 0.02);
  k.m.paint(casing, id, w + 2 * pad).wall(e, s0, s1, y0, y1, pad, pad, o + 0.04);
}

type Q = [number, number, number];
const STONE: Surf = { s: SURF.dressed, c: 0xe2d8c2 }, PALE: Surf = { s: SURF.stucco, c: 0xd8ccb0 }, IRON = plain(0x1e1c1b);
const DARK = plain(0x4a3a32), GLASS: Surf = { s: SURF.glass, c: 0x2c3438 }, INLAY = plain(0x6f6c68), TIMBER = plain(0xe6dcc4);
const CX = 749.6, CZ = 828.0, RAD = 3.0;

const hash = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };
const brickOf = (k: MassSite): Surf => k.model.detail![k.model.masses.findIndex((q) => q.part === 4)].style.wall;
const roofOf = (k: MassSite): Surf => k.model.detail![k.model.masses.findIndex((q) => q.part === 1)].style.roof;
const face = (k: MassSite, nx: number, nz: number) => k.detail.walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9);

const shift = (w: Wall, o: number): Wall => ({ ...w, e: edgeAB(pt(w.e, 0, o), pt(w.e, w.e.len, o)), fit: undefined });
function patch(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, surf: Surf) {
  if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
  k.m.paint(surf);
  if (k.lod === 0) k.m.relief(e, s0, s1, y0, y1, d, true);
  else flat(k.m, e, s0, s1, y0, y1, d);
}
function glass(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, n: number, o = 0.03, gap = 0.1, back: Surf = STONE) {
  const win = k.model.detail![0].style.win;
  const cols = 2, rows = Math.max(2, Math.round(h / 0.4));
  if (k.lod === 2) { if (e.nz < 0.5 && e.nx > -0.9 || w < 0.8) return; k.m.paint(GLASS); flat(k.m, e, c - w / 2, c + w / 2, y0, y0 + h, o + 0.03); return; }
  if (k.lod === 1 && n > 1) { cols1(k, e, c, y0, w, h, n, o, win, back); return; }
  if (n > 1) { k.m.paint(back); flat(k.m, e, c - w / 2, c + w / 2, y0, y0 + h, o - 0.01); }
  const lw = Math.round(((w - gap * (n - 1)) / n) * 20) / 20, hh = Math.round(h * 20) / 20, pad = 0.04;
  const W: Win = { ...win, mode: MODE.punched, group: 1, w: lw, h: hh, sill: pad, floorH: hh + 2 * pad, trimBits: 0, band: 0, lift: 0, uneven: 0, fit: 0, cols, rows, barred: true,
    frame: 0xece6d8, recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed: 5 };
  const id = k.kit.id(`cn|${lw}|${hh}`, W);
  for (let i = 0; i < n; i++) {
    const m = c - w / 2 + lw / 2 + (n > 1 ? (i * (w - lw)) / (n - 1) : 0);
    k.m.paint(back, id, lw + 2 * pad).wall(e, m - lw / 2, m + lw / 2, y0, y0 + hh, pad, pad, o);
  }
}
function cols1(k: MassSite, e: Edge, c: number, y0: number, w: number, h: number, n: number, o: number, win: Win, back: Surf) {
  const lw = Math.round(w * 10) / 10, hh = Math.round(h * 10) / 10, pad = 0.04;
  const W: Win = { ...win, mode: MODE.punched, group: 1, w: lw, h: hh, sill: pad, floorH: hh + 2 * pad, trimBits: 0, band: 0, lift: 0, uneven: 0, fit: 0, cols: n * 2, rows: 4, barred: true,
    frame: 0xece6d8, recess: 0.1, base: undefined, deep: undefined, splay: undefined, slab: undefined, seed: 5 };
  k.m.paint(back, k.kit.id(`cm|${lw}|${hh}|${n}`, W), lw + 2 * pad).wall(e, c - lw / 2, c + lw / 2, y0, y0 + hh, pad, pad, o);
}
function ragged(k: MassSite, e: Edge, s: number, dir: number, y0: number, y1: number, lo: number, hi: number, d = 0.05, seed = 0) {
  const B = brickOf(k);
  if (k.lod) { const w = (lo + hi) / 2; patch(k, e, Math.min(s, s + dir * w), Math.max(s, s + dir * w), y0, y1, d, B); return; }
  const n = Math.max(1, Math.round((y1 - y0) / 0.3)), h = (y1 - y0) / n;
  for (let i = 0; i < n; i++) {
    const w = lo + (hi - lo) * (i % 2 ? 0.5 + 0.5 * hash(i + seed * 7.3 + s) : 0.45 * hash(i * 3.1 + seed + s));
    patch(k, e, Math.min(s, s + dir * w), Math.max(s, s + dir * w), y0 + i * h, y0 + (i + 1) * h, d, { s: B.s, c: shade(B.c, 0.86 + 0.26 * hash(i * 1.7 + seed)) });
  }
}
function brickWin(k: MassSite, w: Wall, c: number, y0: number, wd: number, h: number, n: number, j = 0.3) {
  const e = w.e, B = brickOf(k), a = c - wd / 2, b = c + wd / 2;
  glass(k, e, c, y0, wd, h, n, 0.03, 0.08, PALE);
  if (k.lod === 2) return;
  ragged(k, e, a, -1, y0 - 0.15, y0 + h, j, j + 0.22, 0.06, 1);
  ragged(k, e, b, 1, y0 - 0.15, y0 + h, j, j + 0.22, 0.06, 2);
  D.head(k, D.opening(w, a, b, y0, y0 + h, 0.03), { kind: 'soldier', h: 0.3, d: 0.08, ext: j, color: B });
  D.sill(k, D.opening(w, a, b, y0, y0 + h, 0.03), { kind: 'brick', h: 0.16, d: 0.1, ext: 0.05, color: B });
}
function stoneWin(k: MassSite, w: Wall, c: number, y0: number, wd: number, h: number, n: number, cw = 0.16) {
  glass(k, w.e, c, y0, wd, h, n);
  D.surround(k, D.opening(w, c - wd / 2, c + wd / 2, y0, y0 + h, 0.03), { casing: { width: cw, d: 0.08 }, head: { kind: 'stone', h: cw + 0.06, d: 0.1, ext: 0 }, sill: { kind: 'stone', h: 0.14, d: 0.12, ext: 0.04 }, color: STONE });
}
function checker(k: MassSite, e: Edge, c: number, top: number, slope: number, q: number, rows: number, vent = false) {
  const B = brickOf(k), m = k.m.paint(B), o = 0.04;
  if (k.lod === 2) { const y = top - 0.25 - rows * q, hw = (top - y) / slope - 0.2; m.paint({ s: B.s, c: 0xa08c74 }); quad(m, e, [[c - hw, y, o], [c + hw, y, o], [c, top - 0.3, o]], 0, 0, 1); return; }
  for (let r = 0; r < rows; r++) {
    const y1 = top - 0.25 - r * q, y0 = y1 - q;
    for (let i = -6; i <= 6; i++) {
      if ((i + r) & 1) continue;
      if (vent && i === 0 && r === rows - 1) continue;
      const lim = (y: number) => (top - y) / slope - 0.12;
      const x0 = i * q - q / 2, x1 = x0 + q;
      const cut = (x: number, y: number) => Math.max(-lim(y), Math.min(lim(y), x));
      const p: Q[] = [[c + cut(x0, y0), y0, o], [c + cut(x1, y0), y0, o], [c + cut(x1, y1), y1, o], [c + cut(x0, y1), y1, o]];
      if (p[1][0] - p[0][0] < 0.1) continue;
      quad(m, e, p, 0, 0, 1);
    }
  }
  if (vent && k.lod < 2) { m.paint({ s: SURF.louver, c: 0x3a302a }); flat(m, e, c - q / 2, c + q / 2, top - 0.25 - rows * q, top - 0.25 - (rows - 1) * q, o); }
}
function verge(k: MassSite, e: Edge, c: number, hw: number, y: number, top: number) {
  if (k.lod === 2) return;
  k.m.paint(DARK);
  for (const g of [-1, 1]) quad(k.m, e, [[c + g * hw, y, 0.06], [c, top + 0.05, 0.06], [c, top - 0.18, 0.06], [c + g * (hw - 0.1), y - 0.12, 0.06]], 0, 0, 1);
}
function dormer(k: MassSite, e: Edge, c: number, y: number, back: number, wd: number, h: number, rise: number, pitch: number, wall: Surf, key = true) {
  const m = k.m, a = c - wd / 2, b = c + wd / 2, o = -back, t = y + h, deep = -back - (h + rise) / pitch - 0.6, R = roofOf(k);
  m.paint(wall);
  quad(m, e, [[a, y - 0.4, o], [b, y - 0.4, o], [b, t, o], [c, t + rise, o], [a, t, o]], 0, 0, 1);
  for (const [s, g] of [[a, -1], [b, 1]]) quad(m, e, [[s, y - 0.4, o], [s, t, o], [s, t, deep], [s, y - 0.4, deep]], g, 0, 0);
  m.paint(R);
  for (const g of [-1, 1]) quad(m, e, [[c + g * (wd / 2 + 0.1), t - 0.12, o + 0.1], [c, t + rise + 0.06, o + 0.1], [c, t + rise + 0.06, deep], [c + g * (wd / 2 + 0.1), t - 0.12, deep]], g, 0.7, 0);
  const ww = wd * 0.5, wh = h * 0.72, wy = y + 0.25;
  glass(k, e, c, wy, ww, wh, 2, o + 0.03, 0.06, PALE);
  if (k.lod === 2) return;
  m.paint(STONE);
  flat(m, e, c - ww / 2 - 0.1, c + ww / 2 + 0.1, wy - 0.12, wy, o + 0.05);
  for (const g of [-1, 1]) flat(m, e, c + g * (ww / 2 + 0.05) - 0.05, c + g * (ww / 2 + 0.05) + 0.05, wy, wy + wh, o + 0.05);
  if (key) quad(m, e, [[c - 0.1, wy + wh + 0.05, o + 0.05], [c + 0.1, wy + wh + 0.05, o + 0.05], [c + 0.16, wy + wh + 0.6, o + 0.05], [c - 0.16, wy + wh + 0.6, o + 0.05]], 0, 0, 1);
}
function stack(k: MassSite, x: number, z: number, sx: number, sz: number, y0: number, y1: number) {
  const m = k.m, B = brickOf(k), sh = y1;
  m.paint(B).box(x, y0, z, sx, sh - y0, sz);
  if (k.lod < 2) m.paint(STONE).box(x, sh - 0.25, z, sx + 0.16, 0.25, sz + 0.16, 1, 0, 0);
  if (k.lod < 2) m.paint(B).box(x, y1, z, sx * 0.8, 0.5, sz * 0.8);
}

function westWing(k: MassSite) {
  const b = k.model.base, top = k.mass.y1, B = brickOf(k);
  const S = face(k, 0, 1), E = face(k, 1, 0), W = face(k, -1, 0), N = face(k, 0, -1);
  const door = k.doors[0];
  if (S) {
    const e = S.e, wall = k.detail.style.wall, pr = 0.45;
    k.m.paint(wall).ebox(e, 5.1, e.len, b - 0.6, top, 0, pr, 3);
    if (!k.col) {
      k.m.paint(B).ebox(e, 5.08, e.len + 0.02, b - 0.6, b + 0.8, 0, pr + 0.02, 3);
      k.m.paint(wall); quad(k.m, e, [[5.1, top, pr], [e.len, top, pr], [7.6, top + 3.6, pr]], 0, 0, 1);
      k.m.paint(roofOf(k));
      for (const g of [-1, 1]) quad(k.m, e, [[7.6 + g * 2.55, top - 0.05, pr + 0.08], [7.6, top + 3.66, pr + 0.08], [7.6, top + 3.66, -0.6], [7.6 + g * 2.55, top - 0.05, -0.6]], g, 0.7, 0);
    }
  }
  if (k.col) {
    if (door) for (const g of [-1, 1]) { const s = door.s + g * 1.45; k.m.ebox(door.wall.e, s - 0.4, s + 0.4, b - 0.5, b + 3, 0, 0.8, 1); }
    return;
  }
  if (S) {
    const F = shift(S, 0.45), e = F.e, c = 7.6, hw = 2.5, apex = top + 3.6, L = 5.1;
    checker(k, e, c, apex, 3.6 / hw, 0.62, 3);
    verge(k, e, c, hw, top, apex);
    brickWin(k, F, c, b + 1.3, 1.6, 1.6, 3);
    glass(k, e, c, b + 4.5, 1.5, 1.8, 3); glass(k, e, c, b + 7.7, 1.5, 1.8, 3);
    if (k.lod < 2) {
      for (const g of [-1, 1]) patch(k, e, c + g * 0.87 - 0.12, c + g * 0.87 + 0.12, b + 4.35, b + 9.7, 0.09, STONE);
      patch(k, e, c - 0.99, c + 0.99, b + 9.5, b + 9.75, 0.1, STONE);
      patch(k, e, c - 0.99, c + 0.99, b + 4.35, b + 4.5, 0.12, STONE);
      patch(k, e, c - 0.99, c + 0.99, b + 6.3, b + 6.45, 0.1, STONE);
      ragged(k, e, L, 1, b + 0.8, top, 0.35, 0.7, 0.06, 3);
      ragged(k, e, e.len, -1, b + 0.8, top, 0.35, 0.7, 0.06, 4);
      ragged(k, S.e, 0, 1, b + 0.8, top, 0.3, 0.6, 0.06, 5);
      patch(k, S.e, 0, L, b + 3.65, b + 3.95, 0.07, B);
      patch(k, e, L, e.len, b + 3.65, b + 3.95, 0.07, B);
    }
    for (const y of [4.7, 7.8]) stoneWin(k, S, 2.6, b + y, 1.3, 1.6, 2);
    brickWin(k, S, 2.6, b + 1.3, 1.3, 1.6, 2, 0.22);
  }
  if (E) {
    const e = E.e;
    for (const s of k.lod === 2 ? [2.2, 5.2] : [2.2, 5.2, 18.2, 22.0]) {
      brickWin(k, E, s, b + 1.3, 1.3, 1.6, 2, 0.2);
      for (const y of [4.7, 7.8]) stoneWin(k, E, s, b + y, 1.3, 1.6, 2, 0.12);
    }
    if (k.lod < 2) {
      ragged(k, e, 0, 1, b + 0.8, top, 0.35, 0.7, 0.06, 6);
      D.course(k, E, { y: b + 3.8, h: 0.3, d: 0.08, color: B });
    }
  }
  if (W) {
    const e = W.e, c = door ? door.s : 12.1, pitch = 4.7, ww = 1.6, wh = 1.95, y1 = b + 4.15, y2 = b + 7.45, hi = top - 0.3;
    const upright = (x: number, y0 = b + 3.95, yt = hi) => patch(k, e, x - 0.1, x + 0.1, y0, yt, 0.07, TIMBER);
    const beam = (x0: number, x1: number, y: number) => patch(k, e, x0, x1, y, y + 0.18, 0.07, TIMBER);
    for (let i = -2; i <= 2; i++) {
      const s = c + i * pitch;
      glass(k, e, s, y2, ww, wh, 3, 0.03, 0.06, PALE);
      if (!i) continue;
      glass(k, e, s, y1, ww, wh, 3, 0.03, 0.06, PALE);
      if (k.lod < 2) {
        for (const g of [-1, 1]) upright(s + g * (ww / 2 + 0.1));
        beam(s - ww / 2, s + ww / 2, y1 + wh); beam(s - ww / 2, s + ww / 2, y2 - 0.18);
        if (!k.lod) beam(s - ww / 2, s + ww / 2, (y1 + wh + y2) / 2 - 0.09);
      }
    }
    for (const g of [-1, 1]) glass(k, e, c + g * 1.45, b + 4.75, 0.95, 1.5, 2, 0.03, 0.06, PALE);
    const g0 = c - 2 * pitch - 1.1, g1 = c - pitch + 1.1;
    patch(k, e, g0 - 0.45, g1 + 0.45, b + 0.8, b + 3.65, 0.02, B);
    for (let i = 0; i < 4; i++) glass(k, e, g0 + 0.65 + (i * (g1 - g0 - 1.3)) / 3, b + 1.0, 1.3, 2.2, 2, 0.05, 0.06, PALE);
    for (const s of [c + 3.2, c + 5.2, c + 7.2]) brickWin(k, W, s, b + 1.2, 0.8, 1.7, 1, 0.2);
    brickWin(k, W, c + 2 * pitch + 0.2, b + 1.0, 1.5, 2.2, 2, 0.28);
    if (k.lod < 2) {
      for (const g of [-1, 1]) {
        upright(c + g * 2.05); upright(c + g * 0.9);
        k.m.paint(TIMBER);
        quad(k.m, e, [[c + g * 1.95, y2 + 0.1, 0.06], [c + g * 1.75, y2 + 0.1, 0.06], [c + g * 1.0, hi - 0.2, 0.06], [c + g * 1.2, hi - 0.2, 0.06]], 0, 0, 1);
      }
      beam(c - 2.05, c + 2.05, y2 - 0.18); beam(c - 2.05, c + 2.05, b + 6.3);
      D.course(k, W, { y: b + 3.8, h: 0.3, d: 0.08, color: B });
      D.quoins(k, W, { y0: b + 0.8, y1: top - 0.3, long: 0.7, short: 0.4, h: 0.45, color: B });
      D.eaves(k, W, { frieze: 0.3, color: 0xe6dcc4 });
    }
    if (door) westPorch(k, door);
  }
  if (N && k.lod === 0) {
    D.surround(k, D.windows(k, N), { casing: 0.12, head: 'stone', sill: 'stone', color: STONE });
    D.course(k, N, { y: b + 3.8, h: 0.3, d: 0.08, color: B });
  }
}

function westPorch(k: MassSite, o: Door) {
  const e = o.wall.e, c = o.s, b = k.model.base, y = o.ground + o.rise, m = k.m, B = brickOf(k), t = y + o.h + 0.45, d = 0.8, hw = 1.85, gr = 2.3;
  D.stoop(k, o, { width: 3.4, landing: 1.6, rails: 'none' });
  m.paint(B);
  for (const g of [-1, 1]) m.ebox(e, c + g * 1.45 - 0.4, c + g * 1.45 + 0.4, b - 0.5, t, 0, d, 3);
  m.ebox(e, c - hw, c + hw, y + o.h + 0.15, t, 0, d, 0);
  m.paint(k.detail.style.wall);
  quad(m, e, [[c - hw, t, d], [c + hw, t, d], [c, t + gr, d]], 0, 0, 1);
  m.paint(roofOf(k));
  for (const g of [-1, 1]) quad(m, e, [[c + g * (hw + 0.12), t - 0.1, d + 0.1], [c, t + gr + 0.06, d + 0.1], [c, t + gr + 0.06, 0], [c + g * (hw + 0.12), t - 0.1, 0]], g, 1, 0);
  if (k.lod < 2) {
    const f = edgeAB([e.a[0] + e.nx * d, e.a[1] + e.nz * d], [e.b[0] + e.nx * d, e.b[1] + e.nz * d]);
    checker(k, f, c, t + gr, gr / hw, 0.4, 4);
    for (const g of [-1, 1]) { m.paint(STONE); quad(m, e, [[c + g * hw, t, d + 0.06], [c, t + gr, d + 0.06], [c, t + gr - 0.25, d + 0.06], [c + g * (hw - 0.2), t, d + 0.06]], 0, 0, 1); }
    for (const g of [-1, 1]) glass(k, e, c + g * 0.85, y + 0.6, 0.3, o.h - 0.7, 1);
  }
}

function connector(k: MassSite) {
  const b = k.model.base, top = k.mass.y1, B = brickOf(k), pitch = 5.8 / 4.3;
  const S = face(k, 0, 1), N = face(k, 0, -1);
  if (S) {
    const e = S.e, s1 = 742.6 - 737, s2 = 745.5 - 737;
    glass(k, e, s1, b + 1.4, 2.2, 1.8, 4, 0.03, 0.14);
    brickWin(k, S, s2, b + 1.5, 0.6, 1.6, 1, 0.22);
    for (const s of [s1, s2]) { brickWin(k, S, s, b + 5.0, 1.1, 1.7, 2, 0.22); dormer(k, e, s, top + 0.45, 0.3, 1.9, 1.9, 1.6, pitch, B); }
    if (k.lod < 2) {
      D.surround(k, D.opening(S, s1 - 1.1, s1 + 1.1, b + 1.4, b + 3.2, 0.03), { casing: { width: 0.14, d: 0.08 }, head: { kind: 'stone', h: 0.35, d: 0.12, ext: 0.05 }, sill: 'stone', color: STONE });
      D.course(k, S, { y: b + 4.3, h: 0.28, d: 0.08, color: B });
      patch(k, e, 3.6, 10.2, b + 0.8, b + 1.25, 0.04, B);
    }
  }
  if (N) {
    if (k.lod < 2) for (const s of [753 - 743.2, 753 - 746.4]) dormer(k, N.e, s, top + 0.45, 0.3, 1.9, 1.9, 1.6, pitch, B, false);
    if (k.lod === 0) D.surround(k, D.windows(k, N), { casing: 0.14, head: 'soldier', sill: 'brick', color: B });
  }
}

function bow(k: MassSite, e: Edge, c: number) {
  const b = k.model.base, hw = 3.1, d = 1.5, R = (hw * hw + d * d) / (2 * d), A = Math.asin(hw / R), n = k.lod === 2 ? 3 : 5;
  const P = (i: number, grow = 0): [number, number] => { const t = -A + (2 * A * i) / n; return pt(e, c + (R + grow) * Math.sin(t), (R + grow) * Math.cos(t) - (R - d)); };
  const top = b + 3.9, B = brickOf(k), m = k.m;
  for (let i = 0; i < n; i++) {
    const f = edgeAB(P(i), P(i + 1));
    m.paint(B); flat(m, f, 0, f.len, b - 0.6, top, 0);
    if (k.col) continue;
    const mid = i > 0 && i < n - 1;
    if (k.lod < 2 && mid) {
      const w = f.len - 0.3;
      m.paint(STONE); flat(m, f, 0.12, f.len - 0.12, b + 1.05, b + 3.0, 0.02);
      glass(k, f, f.len / 2, b + 1.2, w - 0.12, 1.65, 2, 0.04, 0.16);
    } else if (k.lod === 2 && i === 1) glass(k, f, f.len / 2, b + 1.15, f.len - 0.4, 1.65, 1);
    if (k.lod < 2) {
      const g = edgeAB(P(i, 0.1), P(i + 1, 0.1));
      m.paint({ s: SURF.concrete, c: 0x6e6a64 }); flat(m, g, -0.01, g.len + 0.01, top - 0.15, top + 0.02, 0);
    }
  }
  if (!k.col) { m.paint({ s: SURF.concrete, c: 0x6e6a64 }); m.faceTo(Array.from({ length: n + 1 }, (_, i): P3 => { const p = P(i, k.lod < 2 ? 0.1 : 0); return [p[0], top + 0.02, p[1]]; }), 0, 1, 0); }
}
const pt = (e: Edge, s: number, o: number): [number, number] => [e.a[0] + e.tx * s + e.nx * o, e.a[1] + e.tz * s + e.nz * o];

function eastWing(k: MassSite) {
  const b = k.model.base, top = k.mass.y1, B = brickOf(k), m = k.m;
  const S = face(k, 0, 1), W = face(k, -1, 0);
  if (S) bow(k, S.e, 4.1);
  if (k.col) return;
  if (S) {
    const e = S.e, c = 4.1, apex = top + 5.8, w = 3.1, y0 = b + 4.15, y1 = b + 5.95, y2 = b + 6.85, y3 = b + 8.65;
    checker(k, e, c, apex, 5.8 / 4.1, 0.68, 4, true);
    verge(k, e, c, 4.1, top, apex);
    glass(k, e, c, y0, w, 1.8, 4, 0.03, 0.2); glass(k, e, c, y2, w, 1.8, 4, 0.03, 0.2);
    if (k.lod < 2) {
      patch(k, e, c - w / 2 - 0.15, c + w / 2 + 0.15, y1, y2, 0.04, STONE);
      for (const g of [-1, 1]) patch(k, e, c + g * (w / 2 + 0.08) - 0.08, c + g * (w / 2 + 0.08) + 0.08, y0 - 0.1, y3, 0.08, STONE);
      m.paint(STONE);
      const hw = w / 2 + 0.3;
      quad(m, e, [[c - hw, y3, 0.12], [c + hw, y3, 0.12], [c + hw - 0.2, y3 + 0.5, 0.12], [c, y3 + 0.75, 0.12], [c - hw + 0.2, y3 + 0.5, 0.12]], 0, 0, 1);
      quad(m, e, [[c - hw, y3, 0], [c + hw, y3, 0], [c + hw, y3, 0.12], [c - hw, y3, 0.12]], 0, -1, 0);
      m.paint(INLAY);
      for (let i = 0; i < 4; i++) { const x = c - w / 2 + 0.31 + i * ((w - 0.62) / 3), y = (y1 + y2) / 2; quad(m, e, [[x, y - 0.25, 0.08], [x + 0.25, y, 0.08], [x, y + 0.25, 0.08], [x - 0.25, y, 0.08]], 0, 0, 1); }
      ragged(k, e, 0, 1, b + 0.8, top, 0.45, 0.9, 0.06, 7);
      ragged(k, e, e.len, -1, b + 0.8, top, 0.45, 0.9, 0.06, 8);
      patch(k, e, 0, e.len, b + 0.8, b + 1.6, 0.04, B);
    }
  }
  if (W) {
    const s = 832.4 - 817;
    for (const y of [1.3, 4.4, 7.3]) stoneWin(k, W, s, b + y, 1.1, 1.5, 2, 0.12);
    if (k.lod < 2) ragged(k, W.e, W.e.len, -1, b + 0.8, top, 0.4, 0.75, 0.06, 9);
  }
  const E = face(k, 1, 0);
  if (E && k.lod < 2) {
    const e = E.e;
    patch(k, e, 0, 5.8, b + 0.8, b + 3.8, 0.02, B);
    patch(k, e, 0, 5.8, b + 3.8, b + 4.0, 0.1, STONE);
    for (const s of [1.75, 4.3]) {
      glass(k, e, s, b + 1.1, 2.0, 2.2, 3, 0.05, 0.1, PALE);
      for (const y of [4.6, 7.3]) stoneWin(k, E, s, b + y, 1.1, 1.5, 2, 0.12);
    }
    ragged(k, e, 0, 1, b + 4.0, top, 0.4, 0.75, 0.06, 10);
  }
  if (k.lod === 0) D.surround(k, D.windows(k, D.outerWalls(k)), { casing: 0.12, head: 'stone', sill: 'stone', color: STONE });
  const sh = b + 17.0;
  if (k.lod < 2) m.paint(STONE).box(752.7, sh - 0.2, 829.85, 1.76, 0.25, 1.46, 1, 0, 0);
  if (k.lod === 2) m.paint(B).box(752.7, sh, 829.85, 1.5, 2.3, 0.95);
  else for (const g of [-1, 1]) {
    m.paint(B).box(752.7 + g * 0.42, sh, 829.85, 0.68, 2.3, 0.95);
    if (k.lod < 2) m.paint({ s: B.s, c: shade(B.c, 0.85) }).box(752.7 + g * 0.42, sh + 1.8, 829.85, 0.8, 0.3, 1.09, 1, 0, 0);
  }
  stack(k, 750.7, 820.0, 1.1, 1.3, b + 8, b + 16.3);
}

function farWing(k: MassSite) {
  const b = k.model.base, top = k.mass.y1, B = brickOf(k), m = k.m, S = face(k, 0, 1);
  if (!S) return;
  const e = S.e, a = 4.1, z = e.len, d = 0.9, t = b + 4.0;
  m.paint(B).ebox(e, a, z, b - 0.6, t, 0, d, 1);
  if (k.col) { m.box(765.9, b - 0.6, 823.7, 0.9, 5, 1.8); return; }
  m.paint({ s: SURF.membrane, c: 0x5a5856 });
  quad(m, e, [[a - 0.0, t + 0.02, d + 0.1], [z + 0.1, t + 0.02, d + 0.1], [z + 0.1, t + 0.02, 0], [a, t + 0.02, 0]], 0, 1, 0);
  if (k.lod < 2) m.paint(STONE).ebox(e, a, z + 0.1, t - 0.2, t, d - 0.05, d + 0.1, 0);
  for (const s of [a + 1.85, a + 5.35]) {
    glass(k, e, s, b + 1.1, 2.5, 2.2, 3, d + 0.03, 0.12, PALE);
    glass(k, e, s, b + 4.6, 1.5, 2.2, 3, 0.03, 0.06, PALE);
    if (k.lod < 2) for (const g of [-1, 1]) patch(k, e, s + g * 0.85 - 0.1, s + g * 0.85 + 0.1, t, top - 0.3, 0.07, TIMBER);
    dormer(k, e, s - 0.3, top + 1.0, 0.8, 1.7, 1.7, 0.8, 5.4 / 4.3, PALE, false);
  }
  if (k.lod < 2) {
    patch(k, e, a, z, b + 6.8, b + 7.0, 0.07, TIMBER); patch(k, e, a, z, b + 4.42, b + 4.6, 0.07, TIMBER); patch(k, e, a, z, top - 0.3, top, 0.08, TIMBER);
    for (const x of [a + 0.3, a + 3.6, z - 0.3]) patch(k, e, x - 0.1, x + 0.1, t, top - 0.3, 0.07, TIMBER);
    for (const w of k.detail.walls) if (w !== S) {
      patch(k, w.e, 0, w.e.len, top - 0.3, top, 0.08, TIMBER);
      if (!k.lod) D.surround(k, D.windows(k, w), { casing: 0.12, head: false, sill: 'stone', color: TIMBER });
      const up = D.windows(k, w).filter((q) => q.y0 > t - 0.5);
      if (!up.length) continue;
      const lo = Math.min(...up.map((q) => q.y0)), hi = Math.max(...up.map((q) => q.y1));
      patch(k, w.e, 0, w.e.len, hi + 0.12, hi + 0.3, 0.06, TIMBER); patch(k, w.e, 0, w.e.len, lo - 0.34, lo - 0.16, 0.06, TIMBER);
      for (const q of up) for (const x of [q.s0 - 0.25, q.s1 + 0.25]) patch(k, w.e, x - 0.09, x + 0.09, lo - 0.6, top - 0.3, 0.06, TIMBER);
    }
  }
  stack(k, 766.0, 823.7, 1.0, 1.8, b - 0.6, b + 14.8);
}

function onTower(ang: number, r = RAD) {
  const nx = Math.cos(ang), nz = Math.sin(ang), tx = nz, tz = -nx, x = CX + nx * r, z = CZ + nz * r;
  return edgeAB([x - tx * 2, z - tz * 2], [x + tx * 2, z + tz * 2]);
}
function oval(k: MassSite, e: Edge, c: number, y: number, rx: number, ry: number, o: number, n: number) {
  quad(k.m, e, Array.from({ length: n }, (_, i): Q => [c + Math.cos((i / n) * 6.2832) * rx, y + Math.sin((i / n) * 6.2832) * ry, o]), 0, 0, 1);
}

function tower(k: MassSite) {
  const b = k.model.base, top = k.mass.y1, m = k.m, R = roofOf(k), n = [20, 12, 8][k.lod];
  m.paint(R);
  if (k.lod === 2) m.cyl(CX, top - 0.1, CZ, RAD + 0.3, 0.05, 6.5, n, false);
  else { m.cyl(CX, top - 0.1, CZ, RAD + 0.35, RAD - 0.15, 0.7, n, false); m.cyl(CX, top + 0.6, CZ, RAD - 0.15, 0.05, 5.8, n, false); }
  if (k.lod < 2) {
    m.paint(DARK).cyl(CX, top - 0.35, CZ, RAD + 0.3, RAD + 0.35, 0.25, n, false);
    m.faceTo(Array.from({ length: n }, (_, i): P3 => [CX + Math.cos((i / n) * 6.2832) * (RAD + 0.3), top - 0.35, CZ + Math.sin((i / n) * 6.2832) * (RAD + 0.3)]), 0, -1, 0);
    m.paint(IRON).cyl(CX, top + 6.2, CZ, 0.04, 0.03, 1.1, 4, false);
    m.box(CX, top + 7.0, CZ, 0.9, 0.06, 0.05);
    m.box(CX + 0.3, top + 7.0, CZ, 0.3, 0.3, 0.04);
  }
  const o = k.doors[0];
  if (!o) return;
  const p = at(o.wall.e, o.s, 0), ang = Math.atan2(p[2] - CZ, p[0] - CX), e = onTower(ang, RAD + 0.02), c = 2, y = o.ground + o.rise, hw = o.w / 2;
  const jw = 0.3, sp = y + o.h, out = 0.14;
  m.paint(STONE);
  for (const g of [-1, 1]) m.ebox(e, Math.min(c + g * hw, c + g * (hw + jw)), Math.max(c + g * hw, c + g * (hw + jw)), y - 0.3, sp, -0.4, out, 1);
  const arch: Q[] = [[c - hw - jw, sp, out], [c + hw + jw, sp, out], [c + hw + jw, sp + 0.15, out], [c + 0.62, sp + 0.45, out], [c + 0.25, sp + 0.62, out], [c, sp + 0.85, out], [c - 0.25, sp + 0.62, out], [c - 0.62, sp + 0.45, out], [c - hw - jw, sp + 0.15, out]];
  quad(m, e, arch, 0, 0, 1);
  if (k.lod < 2) for (let i = 1; i < arch.length; i++) {
    const A = arch[i], C = arch[(i + 1) % arch.length];
    quad(m, e, [A, C, [C[0], C[1], -0.4], [A[0], A[1], -0.4]], (A[0] + C[0]) / 2 - c, 0.5, 0);
  }
  if (k.lod < 2) { m.paint(plain(o.color)); quad(m, e, [[c - hw, sp, out + 0.02], [c + hw, sp, out + 0.02], [c + hw * 0.75, sp + 0.2, out + 0.02], [c, sp + 0.36, out + 0.02], [c - hw * 0.75, sp + 0.2, out + 0.02]], 0, 0, 1); }
  const u0 = sp + 1.3, u1 = u0 + 2.2, uw = 0.45;
  m.paint(STONE);
  quad(m, e, [[c - uw - 0.3, u0, 0.1], [c + uw + 0.3, u0, 0.1], [c + uw + 0.3, u1, 0.1], [c, u1 + 0.75, 0.1], [c - uw - 0.3, u1, 0.1]], 0, 0, 1);
  glass(k, e, c, u0 + 0.05, uw * 2, 2.2, 1, 0.13);
  const oy = u1 + 1.7, seg = k.lod ? 8 : 14;
  m.paint(STONE); oval(k, e, c, oy, 0.62, 0.8, 0.08, seg);
  if (k.lod < 2) flat(m, e, c - 0.1, c + 0.1, u1 + 0.6, oy - 0.7, 0.08);
  m.paint(GLASS); oval(k, e, c, oy, 0.4, 0.58, 0.11, seg);
  if (k.lod) return;
  m.paint(plain(0xece6d8));
  flat(m, e, c - 0.03, c + 0.03, oy - 0.58, oy + 0.58, 0.13);
  for (const g of [-0.2, 0.2]) flat(m, e, c - 0.38, c + 0.38, oy + g - 0.03, oy + g + 0.03, 0.13);
  const seg2 = 6, bw = 1.35, bd = 0.85;
  const B = (i: number, h: number): P3 => { const t = Math.PI * (i / seg2); return at(e, c - Math.cos(t) * bw, u0 + h, -0.3 + Math.sin(t) * (bd + 0.3)); };
  m.paint(IRON);
  m.faceTo(Array.from({ length: seg2 + 1 }, (_, i) => B(i, 0)), 0, 1, 0);
  m.faceTo(Array.from({ length: seg2 + 1 }, (_, i) => B(i, -0.08)), 0, -1, 0);
  for (let i = 0; i < seg2; i++) {
    m.beam(B(i, 0.9), B(i + 1, 0.9), 0.05);
    m.beam(B(i, -0.04), B(i + 1, -0.04), 0.1);
    for (let j = 0; j < 3; j++) m.beam(B(i + j / 3, 0), B(i + j / 3, 0.9), 0.03);
  }
  for (const i of [1, 5]) m.beam(B(i, -0.05), B(i < 3 ? 0 : 6, -0.9), 0.05);
}

function build(k: MassSite) {
  switch (k.mass.part) {
    case 0: westWing(k); break;
    case 1: if (!k.col) connector(k); break;
    case 2: eastWing(k); break;
    case 3: farWing(k); break;
    case 4: if (!k.col) tower(k); break;
  }
}

function ownCone(model: Model) {
  const d = model.detail?.[model.masses.findIndex((q) => q.part === 4)];
  if (d) d.roof = { ...d.roof, faces: [], eaves: [], ridges: [] };
  const f = model.detail?.[model.masses.findIndex((q) => q.part === 3)];
  if (!f || f.roof.faces.length !== 4) return;
  const r = f.roof, x1 = 765.6, run = 1.5, k = (r.top - r.eave) / 4.3;
  const move = (p: P3): P3 => p[1] > r.top - 0.1 && p[0] > 760 ? [x1 - run, p[1], p[2]] : p;
  f.roof = { ...r, faces: r.faces.map((q) => q.map(move)), ridges: r.ridges.map(([a, b]) => [move(a), move(b)]),
    heightAt: (x: number, z: number) => r.eave + Math.max(0, Math.min(z - 819.4, 828 - z, x - 754.3, ((x1 - x) * 4.3) / run)) * k };
}

export default {
  id: 'osm:way/385348467',
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'all', trim: true, bands: true, cornice: true, noSign: true }); ownCone(model); },
  draw: build,
  collide: build,
} satisfies Site;
