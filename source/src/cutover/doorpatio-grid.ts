import type { Polygon, XZ } from '../core/data.ts';
import { EVERYTHING, PROPS } from '../core/intrusion.ts';
import type { Space } from './doorpatio-space.ts';

const MOST = 384, LEAST = 0.25;
export const GROUND = 0, HELD = 2, ROOM = 4, GROWTH = 6;
const STRIDE = 8;
const SHIELDED = [[ROOM, PROPS], [GROWTH, EVERYTHING]];
const OVER = 1.5, SKY = 1e3;

export interface Grid { x0: number; z0: number; cell: number; w: number; h: number;   data: Float32Array; grid: Float32Array; box: number[] }

type Ring = readonly XZ[];

function blank(n: number, unit: number[]) {
  const a = new Float32Array(n);
  a.set(unit);
  for (let k = unit.length; k < n; k *= 2) a.copyWithin(k, 0, Math.min(k, n - k));
  return a;
}

const xs: number[] = [];
export function fill(G: Pick<Grid, 'x0' | 'z0' | 'cell' | 'w' | 'h'>, poly: readonly Ring[], f: (from: number, to: number) => void) {
  let z0 = Infinity, z1 = -Infinity;
  for (const p of poly[0]) { if (p[1] < z0) z0 = p[1]; if (p[1] > z1) z1 = p[1]; }
  const inv = 1 / G.cell, j0 = Math.max(0, Math.ceil((z0 - G.z0) * inv - 0.5)), j1 = Math.min(G.h - 1, Math.floor((z1 - G.z0) * inv - 0.5));
  for (let j = j0; j <= j1; j++) {
    const z = G.z0 + (j + 0.5) * G.cell;
    let m = 0;
    for (const r of poly) for (let i = 0, k = r.length - 1; i < r.length; k = i++) {
      const a = r[k], b = r[i];
      if (a[1] > z !== b[1] > z) {
        const x = a[0] + ((z - a[1]) * (b[0] - a[0])) / (b[1] - a[1]);
        let q = m++;
        while (q > 0 && xs[q - 1] > x) { xs[q] = xs[q - 1]; q--; }
        xs[q] = x;
      }
    }
    for (let n = 0; n + 1 < m; n += 2) {
      const i0 = Math.max(0, Math.ceil((xs[n] - G.x0) * inv - 0.5)), i1 = Math.min(G.w - 1, Math.floor((xs[n + 1] - G.x0) * inv - 0.5));
      if (i1 >= i0) f(j * G.w + i0, j * G.w + i1 + 1);
    }
  }
}

export function cellAt(G: Grid, x: number, z: number) {
  const i = Math.floor((x - G.x0) / G.cell), j = Math.floor((z - G.z0) / G.cell);
  return i < 0 || j < 0 || i >= G.w || j >= G.h ? -1 : j * G.w + i;
}
export const within = (G: Grid, ch: number, x: number, y: number, z: number) => {
  const c = cellAt(G, x, z);
  return c >= 0 && y >= G.grid[c * STRIDE + ch] && y <= G.grid[c * STRIDE + ch + 1];
};

export function gridOf(S: Pick<Space, 'cells' | 'held' | 'ground'>, terrain: (x: number, z: number) => number, spare?: (box: number[]) => ArrayLike<number>, mask = true): Grid {
  const box = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity];
  const grow = (r: Ring, lo: number, hi: number) => {
    for (const [x, z] of r) { box[0] = Math.min(box[0], x); box[2] = Math.min(box[2], z); box[3] = Math.max(box[3], x); box[5] = Math.max(box[5], z); }
    box[1] = Math.min(box[1], lo); box[4] = Math.max(box[4], hi);
  };
  const rooms = S.cells.filter((c) => c.polygon?.[0]?.length > 2);
  for (const c of rooms) grow(c.polygon[0], c.bottom, c.top);
  for (const v of S.held) grow(v.polygon, v.bottom, v.top);
  for (const p of S.ground) grow(p.ring, p.lo, p.hi);
  if (box[0] > box[3]) box.splice(0, 6, 0, 0, 0, 0, -1, 0);
  const pad = 1, x0 = box[0] - pad, z0 = box[2] - pad, W = box[3] - x0 + pad, D = box[5] - z0 + pad;
  const cell = Math.max(LEAST, Math.max(W, D) / MOST), w = Math.max(1, Math.ceil(W / cell)), h = Math.max(1, Math.ceil(D / cell));
  const grid = blank(w * h * STRIDE, [1e4, -1e4]), data = blank(w * h * 4, [1e4, -1e4, 0, 0]);
  const G: Grid = { x0, z0, cell, w, h, data, grid, box };
  const put = (a: Float32Array, stride: number, ch: number, from: number, to: number, lo: number, hi: number) => {
    for (let o = from * stride + ch, e = to * stride; o < e; o += stride) { if (lo < a[o]) a[o] = lo; if (hi > a[o + 1]) a[o + 1] = hi; }
  };
  const paint = (poly: readonly Ring[], ch: number, lo: number, hi: number) => fill(G, poly, (i, e) => put(grid, STRIDE, ch, i, e, lo, hi));

  const L = 8, lw = Math.ceil(w / L) + 1;
  let lat: Float32Array | null = null;
  const under = (i: number) => {
    lat ??= new Float32Array(lw * (Math.ceil(h / L) + 1)).fill(NaN);
    const a = Math.round((i % w) / L), b = Math.round(Math.floor(i / w) / L), k = b * lw + a;
    if (lat[k] !== lat[k]) lat[k] = terrain(x0 + a * L * cell, z0 + b * L * cell);
    return lat[k];
  };
  let masks = false;
  for (const p of S.ground) fill(G, [p.ring], (i, e) => {
    put(grid, STRIDE, GROUND, i, e, p.lo, p.hi);
    if (!mask && !p.alone) return;
    masks = true;
    if (p.hi >= SKY) for (let c = i; c < e; c++) put(data, 4, 0, c, c + 1, p.lo, under(c) + OVER);
    else put(data, 4, 0, i, e, p.lo, p.hi);
    for (let c = i; c < e; c++) data[c * 4 + 2] = 1;
  });
  for (const v of S.held) paint([v.polygon], HELD, v.bottom, v.top);

  const shield: { poly: Polygon; lo: number; hi: number; keeps: number }[] = [];
  for (const c of rooms) {
    const k = c.keeps ?? 0;
    if (k) shield.push({ poly: c.polygon, lo: c.bottom, hi: c.top, keeps: k });
    const props = (k & PROPS) !== PROPS, growth = (k & EVERYTHING) !== EVERYTHING;
    if (props || growth) fill(G, c.polygon, (i, e) => {
      if (props) put(grid, STRIDE, ROOM, i, e, c.bottom - 0.2, c.top);
      if (growth) put(grid, STRIDE, GROWTH, i, e, c.bottom - 0.2, c.top);
    });
  }
  for (const s of shield) fill(G, s.poly, (i, e) => {
    for (let c = i; c < e; c++) for (const [ch, kind] of SHIELDED) {
      const o = c * STRIDE + ch;
      if ((s.keeps & kind) !== kind || grid[o] > grid[o + 1]) continue;
      if (s.lo <= grid[o] + 0.5 && s.hi >= grid[o + 1] - 0.5) { grid[o] = 1e4; grid[o + 1] = -1e4; }
      else if (s.lo <= grid[o] + 0.5 && s.hi > grid[o]) grid[o] = s.hi;
      else if (s.hi >= grid[o + 1] - 0.5 && s.lo < grid[o + 1]) grid[o + 1] = s.lo;
    }
  });

  const spared = masks && spare ? spare([box[0], box[2], box[3], box[5]]) : [];
  for (let b = 0; b + 5 < spared.length; b += 6) {
    const i0 = Math.max(0, Math.floor((spared[b] - x0) / cell)), i1 = Math.min(w - 1, Math.floor((spared[b + 3] - x0) / cell));
    const j0 = Math.max(0, Math.floor((spared[b + 2] - z0) / cell)), j1 = Math.min(h - 1, Math.floor((spared[b + 5] - z0) / cell));
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const o = (j * w + i) * 4;
      if (data[o + 2] && spared[b + 1] <= data[o + 1] && spared[b + 4] >= data[o]) data[o + 2] = 0;
    }
  }
  return G;
}
