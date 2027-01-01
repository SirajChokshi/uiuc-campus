import type { Polygon } from '../../../core/data.ts';
import { edgeDist, inPoly, polyArea, rectOf } from '../geom.ts';
import type { HeroRoom } from '../hero-spec.ts';
import { Partition } from '../partition.ts';

const CELL = 0.25, SAMPLES = [[0.5, 0.5], [0.15, 0.15], [0.85, 0.15], [0.15, 0.85], [0.85, 0.85]];
const UNDER = 0.3;
const HEAD = 1.8;
const STEP = 0.8;
const COVER = 0.8, FOUND = 0.4;
const LEAST = 3, SHARE = 0.15, SCRAP = 0.25;
const BAND = 0.2;

interface Grid { x0: number; z0: number; nx: number; nz: number; inside: Uint8Array; y: Float32Array; Q: Partition }
export interface Raked {
  deep: Polygon[];
  over: { poly: Polygon; lo: number }[];
}
interface Noted { n: number; v: ArrayLike<number> | null; i: ArrayLike<number> | null; grids: Map<HeroRoom, Grid | null>; cuts: Map<HeroRoom, Map<string, Raked | null>> }
const noted = new WeakMap<object, Noted>();

export function noteRake(spec: object, v: ArrayLike<number>, i: ArrayLike<number>) {
  if (!i.length || noted.get(spec)?.n === i.length) return;
  noted.set(spec, { n: i.length, v, i, grids: new Map(), cuts: new Map() });
}
export const hasRake = (spec: object) => noted.has(spec);
export function readRakes(spec: object, rooms: { r: HeroRoom; lo: number; hi: number; top: number; below: { poly: Polygon; hi: number }[] }[]) {
  const k = noted.get(spec);
  if (!k?.v) return;
  for (const { r, lo, hi, top, below } of rooms) gridOf(k, r, lo, hi, top, below);
  k.v = k.i = null;
}

function gridOf(k: Noted, r: HeroRoom, lo: number, hi: number, top: number, below: { poly: Polygon; hi: number }[] = []) {
  if (k.grids.has(r)) return k.grids.get(r)!;
  const g = k.v && k.i ? read(k.v, k.i, r.room.polygon, lo, Math.min(hi - HEAD, top), below) : null;
  k.grids.set(r, g);
  return g;
}

function read(v: ArrayLike<number>, idx: ArrayLike<number>, poly: Polygon, lo: number, top: number, below: { poly: Polygon; hi: number }[]): Grid | null {
  const b = rectOf(poly[0]), nx = Math.max(1, Math.ceil((b.x1 - b.x0) / CELL)), nz = Math.max(1, Math.ceil((b.z1 - b.z0) / CELL));
  const y = new Float32Array(nx * nz).fill(Infinity), inside = new Uint8Array(nx * nz), from = new Float32Array(nx * nz).fill(lo - UNDER);
  for (let k = 0; k < nx * nz; k++) {
    const x = b.x0 + ((k % nx) + 0.5) * CELL, z = b.z0 + (Math.floor(k / nx) + 0.5) * CELL;
    for (const q of below) if (q.hi + 0.05 > from[k] && q.hi < lo && (inPoly(q.poly, x, z) || edgeDist(q.poly, x, z) < CELL)) from[k] = q.hi + 0.05;
  }
  for (let t = 0; t + 2 < idx.length; t += 3) {
    const p = idx[t] * 3, q = idx[t + 1] * 3, s = idx[t + 2] * 3;
    const x0 = Math.max(b.x0, Math.min(v[p], v[q], v[s])), x1 = Math.min(b.x1, Math.max(v[p], v[q], v[s]));
    const z0 = Math.max(b.z0, Math.min(v[p + 2], v[q + 2], v[s + 2])), z1 = Math.min(b.z1, Math.max(v[p + 2], v[q + 2], v[s + 2]));
    if (x0 > x1 || z0 > z1 || Math.max(v[p + 1], v[q + 1], v[s + 1]) < lo - UNDER || Math.min(v[p + 1], v[q + 1], v[s + 1]) > top) continue;
    const ux = v[q] - v[p], uy = v[q + 1] - v[p + 1], uz = v[q + 2] - v[p + 2], wx = v[s] - v[p], wy = v[s + 1] - v[p + 1], wz = v[s + 2] - v[p + 2];
    const det = ux * wz - uz * wx, l = Math.hypot(uy * wz - uz * wy, det, ux * wy - uy * wx);
    if (l < 1e-6 || Math.abs(det) / l < 0.6) continue;
    for (let j = Math.max(0, Math.floor((z0 - b.z0) / CELL)); j <= Math.min(nz - 1, Math.floor((z1 - b.z0) / CELL)); j++) {
      for (let i = Math.max(0, Math.floor((x0 - b.x0) / CELL)); i <= Math.min(nx - 1, Math.floor((x1 - b.x0) / CELL)); i++) {
        for (const [a, c] of SAMPLES) {
          const dx = b.x0 + (i + a) * CELL - v[p], dz = b.z0 + (j + c) * CELL - v[p + 2];
          const m = (dx * wz - dz * wx) / det, n = (ux * dz - uz * dx) / det;
          if (m < -1e-6 || n < -1e-6 || m + n > 1 + 1e-6) continue;
          const h = v[p + 1] + uy * m + wy * n, k = j * nx + i;
          if (h >= from[k] && h <= top && h < y[k]) y[k] = h;
        }
      }
    }
  }
  let all = 0, found = 0, lowest = Infinity;
  for (let k = 0; k < nx * nz; k++) {
    if (!inPoly(poly, b.x0 + ((k % nx) + 0.5) * CELL, b.z0 + (Math.floor(k / nx) + 0.5) * CELL)) continue;
    inside[k] = 1; all++;
    if (y[k] < Infinity) { found++; lowest = Math.min(lowest, y[k]); }
  }
  if (!all || found < all * COVER || lowest > lo + FOUND) return null;
  const cuts = (a: number, n: number) => Array.from({ length: n - 1 }, (_, k) => a + (k + 1) * CELL);
  const g: Grid = { x0: b.x0, z0: b.z0, nx, nz, inside, y, Q: new Partition(poly, cuts(b.x0, nx), cuts(b.z0, nz)) };
  const seen = new Uint8Array(nx * nz), todo: number[] = [];
  for (let k = 0; k < nx * nz; k++) if (inside[k] && y[k] <= lo + FOUND) { seen[k] = 1; todo.push(k); }
  for (let t = 0; t < todo.length; t++) for (const o of around(g, todo[t], 2)) {
    if (seen[o] || !inside[o] || Math.abs(y[o] - y[todo[t]]) > STEP) continue;
    seen[o] = 1; todo.push(o);
  }
  for (let k = 0; k < nx * nz; k++) if (inside[k] && !seen[k]) y[k] = Infinity;
  return g;
}

function around(g: Grid, k: number, reach = 1) {
  const i = k % g.nx, j = Math.floor(k / g.nx), out: number[] = [];
  for (let b = Math.max(0, j - reach); b <= Math.min(g.nz - 1, j + reach); b++) for (let a = Math.max(0, i - reach); a <= Math.min(g.nx - 1, i + reach); a++) {
    if ((a !== i || b !== j) && (reach === 1 || Math.abs(a - i) + Math.abs(b - j) <= reach)) out.push(b * g.nx + a);
  }
  return out;
}

function groups(g: Grid, on: (k: number) => boolean) {
  const seen = new Uint8Array(g.nx * g.nz), out: number[][] = [];
  for (let k = 0; k < seen.length; k++) {
    if (seen[k] || !on(k)) continue;
    const list = [k];
    seen[k] = 1;
    for (let t = 0; t < list.length; t++) {
      const q = list[t], i = q % g.nx;
      for (const o of [i ? q - 1 : -1, i < g.nx - 1 ? q + 1 : -1, q - g.nx, q + g.nx]) {
        if (o < 0 || o >= seen.length || seen[o] || !on(o)) continue;
        seen[o] = 1; list.push(o);
      }
    }
  }
  return out;
}

export function rakeOf(spec: object, r: HeroRoom, lo: number, hi: number, top: number, clear: number, held: Polygon[]): Raked | null {
  const k = noted.get(spec);
  if (!k) return null;
  const g = gridOf(k, r, lo, hi, top);
  if (!g) return null;
  const key = `${clear.toFixed(2)} ${held.length}`, cuts = k.cuts.get(r) ?? new Map<string, Raked | null>();
  k.cuts.set(r, cuts);
  if (!cuts.has(key)) cuts.set(key, split(g, clear, held));
  return cuts.get(key)!;
}

function split(g: Grid, clear: number, held: Polygon[]): Raked | null {
  const { nx, nz, inside, y } = g, n = nx * nz, deep = new Uint8Array(n);
  const at = (k: number): [number, number] => [g.x0 + ((k % nx) + 0.5) * CELL, g.z0 + (Math.floor(k / nx) + 0.5) * CELL];
  const up = (k: number) => y[k] >= clear && y[k] < Infinity;
  for (let k = 0; k < n; k++) {
    if (!inside[k]) continue;
    const [x, z] = at(k);
    if (held.some((p) => inPoly(p, x, z)) || (y[k] < clear)) deep[k] = 1;
    else if (y[k] === Infinity) {
      const near = around(g, k, 2).filter((o) => inside[o] && y[o] < Infinity);
      if (!near.length || !near.every(up)) deep[k] = 1;
    }
  }
  const high = new Uint8Array(n);
  for (let k = 0; k < n; k++) if (inside[k] && !deep[k] && !around(g, k).some((o) => deep[o])) high[k] = 1;
  for (const list of groups(g, (k) => !!high[k])) if (list.length * CELL * CELL < LEAST) for (const k of list) high[k] = 0;
  if (high.reduce((s, q) => s + q, 0) < SHARE * inside.reduce((s, q) => s + q, 0) || !high.includes(1)) return null;
  const label = new Int32Array(n).fill(-1), lows = new Map<number, number>();
  for (let k = 0; k < n; k++) {
    if (!inside[k]) continue;
    if (!high[k]) { label[k] = 0; continue; }
    const h = y[k] < Infinity ? y[k] : Math.min(...around(g, k, 2).filter((o) => inside[o]).map((o) => y[o]));
    const band = 1 + Math.floor((h - clear) / BAND);
    label[k] = band;
    lows.set(band, Math.min(lows.get(band) ?? Infinity, h));
  }
  const cell = (x: number, z: number) => {
    const i = Math.min(nx - 1, Math.max(0, Math.floor((x - g.x0) / CELL))), j = Math.min(nz - 1, Math.max(0, Math.floor((z - g.z0) / CELL))), k = j * nx + i;
    if (label[k] >= 0) return label[k];
    const near = around(g, k).map((o) => label[o]).filter((q) => q >= 0);
    return near.length ? Math.min(...near) : 0;
  };
  const parts = g.Q.merge(g.Q.pieces.map((q) => cell(q.cx, q.cz))), over: Raked['over'] = [];
  for (const [band, list] of parts) if (band > 0) for (const poly of list) over.push({ poly, lo: lows.get(band)! });
  const all = parts.get(0) ?? [];
  for (const poly of all) if (polyArea(poly) < SCRAP) over.push({ poly, lo: clear });
  return { deep: all.filter((q) => polyArea(q) >= SCRAP).sort((a, b) => polyArea(b) - polyArea(a)), over: over.sort((a, b) => a.lo - b.lo) };
}
