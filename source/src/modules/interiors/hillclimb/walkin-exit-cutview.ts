
import type { Polygon } from '../../../core/data.ts';
import type { Quality } from '../../../core/types.ts';
import { inPoly } from '../geom.ts';
import { alongOf, asideOf, worldOf, type Axes } from './walkin-portal-scan.ts';

export const REACH = { far: 24, wide: 16, low: -8, high: 14 };
const SKIN = 0.15;
const PASSAGE = 4;
const WALL = 0.35;
export const CELL = 0.25;

export const BUDGET: Record<Quality, number> = { low: 60e3, medium: 120e3, high: 200e3, ultra: 300e3 };

const AIRY = /\b(porch|portico|stoop|patio|courtyard|terrace|open[- ]air|outdoors?|garden|yard|balcony)\b/i;
const INDOORS = /entrance|caf[eé]|lobby|vestibule|hall|corridor|gallery|room|office|shop|store/i;
export const airy = (kind = '') => AIRY.test(kind) && !INDOORS.test(kind);

export interface Taken { polygon: Polygon; lo: number; hi: number; kind?: string;   box?: number[]; open?: boolean }
type Levels = readonly { y?: number; h?: number; low?: number; rooms: readonly { room: { polygon: Polygon; kind?: string; use?: string; name?: string }; y: number; h: number }[] }[];
export const roomsOf = (levels: Levels): Taken[] =>
  levels.flatMap((l) => l.rooms.map((r) => ({ polygon: r.room.polygon, lo: Math.min(r.y, l.low ?? r.y), hi: Math.max(r.y + r.h, l.y !== undefined && l.h ? l.y + l.h : -Infinity), kind: `${r.room.kind ?? ''} ${r.room.use ?? ''} ${r.room.name ?? ''}` })));

export interface Mouth { s0: number; s1: number; front: number }

export interface Space { x0: number; z0: number; cell: number; w: number; h: number; data: Float32Array; at: [number, number] }

const NONE_LO = 1e9, NONE_HI = -1e9;

const isOpen = (r: Taken) => (r.open ??= airy(r.kind));
function boxOf(r: Taken) {
  if (r.box) return r.box;
  let a0 = Infinity, b0 = Infinity, a1 = -Infinity, b1 = -Infinity;
  for (const [x, z] of r.polygon[0]) { if (x < a0) a0 = x; if (x > a1) a1 = x; if (z < b0) b0 = z; if (z > b1) b1 = z; }
  return (r.box = [a0, b0, a1, b1]);
}
const holds = (r: Taken, x: number, z: number) => { const b = boxOf(r); return x >= b[0] && x <= b[2] && z >= b[1] && z <= b[3] && inPoly(r.polygon, x, z); };

export const startOf = (f: Axes, D: Mouth, rooms: readonly Taken[]): number => advance(starting(f, D, rooms), Infinity).value as number;
function* starting(f: Axes, D: Mouth, rooms: readonly Taken[]): Generator<void, number> {
  const mid = (D.s0 + D.s1) / 2;
  let from = D.front + SKIN, n = 0;
  for (const r of rooms) {
    if ((++n & 31) === 0) yield;
    if (!r.polygon?.[0] || r.polygon[0].length < 3 || r.lo - f.y > 1 || r.hi - f.y < 1.5 || isOpen(r)) continue;
    const inside = (a: number) => { const p = worldOf(f, a, mid, 0); return holds(r, p.x, p.z); };
    if (!inside(from) && !inside(from + 0.3)) continue;
    let a = from + 0.3;
    while (a < from + PASSAGE && inside(a)) a += 0.1;
    if (a < from + PASSAGE) from = a + SKIN;
  }
  return from;
}

export function advance<T>(steps: Generator<void, T>, ms: number): IteratorResult<void, T> {
  const t0 = performance.now();
  for (;;) {
    const r = steps.next();
    if (r.done || performance.now() - t0 >= ms) return r;
  }
}

export function spaceOf(f: Axes, D: Mouth, rooms: readonly Taken[], reach = REACH): Space { return advance(laying(f, D, rooms, reach), Infinity).value as Space; }

export function* laying(f: Axes, D: Mouth, rooms: readonly Taken[], reach = REACH): Generator<void, Space> {
  const mid = (D.s0 + D.s1) / 2, from = yield* starting(f, D, rooms);
  yield;
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const a of [from, from + reach.far]) for (const s of [mid - reach.wide, mid + reach.wide]) {
    const p = worldOf(f, a, s, 0);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); z0 = Math.min(z0, p.z); z1 = Math.max(z1, p.z);
  }
  x0 -= WALL; z0 -= WALL;
  const w = Math.ceil((x1 - x0 + WALL) / CELL), h = Math.ceil((z1 - z0 + WALL) / CELL), data = new Float32Array(w * h * 4);
  const lo = f.y + reach.low, hi = f.y + reach.high;
  for (let j = 0; j < h; j++) {
    const z = z0 + (j + 0.5) * CELL;
    for (let i = 0; i < w; i++) {
      const x = x0 + (i + 0.5) * CELL, a = alongOf(f, x, z) - from, s = asideOf(f, x, z) - mid, k = (j * w + i) * 4;
      const on = a >= 0 && a < reach.far && Math.abs(s) < reach.wide;
      data[k] = on ? lo : NONE_LO; data[k + 1] = on ? hi : NONE_HI; data[k + 2] = NONE_LO; data[k + 3] = NONE_HI;
    }
    if ((j & 7) === 7) yield;
  }
  const lane = (D.s1 - D.s0) / 2 + WALL, back = worldOf(f, from - SKIN - 0.3, mid, 0), pad = Math.ceil(WALL / CELL), xs: number[] = [];
  let idle = 0;
  for (const r of rooms) {
    if (++idle > 32) { idle = 0; yield; }
    const ring = r.polygon?.[0];
    if (!ring || ring.length < 3) continue;
    const r0 = r.lo - 0.5, r1 = r.hi + 0.5;
    if (r1 < lo || r0 > hi) continue;
    const [a0, b0, a1, b1] = boxOf(r);
    const i0 = Math.max(-pad, Math.floor((a0 - x0) / CELL) - pad), i1 = Math.min(w + pad, Math.floor((a1 - x0) / CELL) + pad);
    const j0 = Math.max(-pad, Math.floor((b0 - z0) / CELL) - pad), j1 = Math.min(h + pad, Math.floor((b1 - z0) / CELL) + pad);
    if (i0 > i1 || j0 > j1 || isOpen(r)) continue;
    const behind = holds(r, back.x, back.z);
    const cw = i1 - i0 + 1, ch = j1 - j0 + 1, row = new Uint8Array(cw * ch), core = behind ? new Uint8Array(cw * ch) : row;
    let any = false;
    for (let j = 0; j < ch; j++) {
      if ((j & 7) === 7) yield;
      const z = z0 + (j0 + j + 0.5) * CELL;
      xs.length = 0;
      for (const R of r.polygon) for (let q = 0, p = R.length - 1; q < R.length; p = q++) {
        const az = R[p][1], bz = R[q][1];
        if ((az > z) !== (bz > z)) { const ax = R[p][0]; xs.push(ax + ((R[q][0] - ax) * (z - az)) / (bz - az)); }
      }
      if (xs.length > 2) xs.sort((p, q) => p - q); else if (xs[0] > xs[1]) { const t = xs[0]; xs[0] = xs[1]; xs[1] = t; }
      for (let q = 0; q + 1 < xs.length; q += 2) {
        let e0 = Math.max(i0, Math.ceil((xs[q] - x0) / CELL - 0.5)), e1 = Math.min(i1, Math.floor((xs[q + 1] - x0) / CELL - 0.5));
        if (e0 > e1) continue;
        if (behind) {
          while (e0 <= e1 && alongOf(f, x0 + (e0 + 0.5) * CELL, z) < from) e0++;
          while (e1 >= e0 && alongOf(f, x0 + (e1 + 0.5) * CELL, z) < from) e1--;
          if (e0 > e1) continue;
        }
        row.fill(1, j * cw + Math.max(0, e0 - i0 - pad), j * cw + Math.min(cw, e1 - i0 + pad + 1));
        if (behind) core.fill(1, j * cw + e0 - i0, j * cw + e1 - i0 + 1);
        any = true;
      }
    }
    if (!any) continue;
    const u0 = Math.max(0, i0), u1 = Math.min(w - 1, i1), v0 = Math.max(0, j0), v1 = Math.min(h - 1, j1);
    for (let v = v0; v <= v1; v++) {
      if ((v & 7) === 7) yield;
      const n0 = Math.max(0, v - j0 - pad), n1 = Math.min(ch - 1, v - j0 + pad);
      for (let u = u0; u <= u1; u++) {
        if (behind && !core[(v - j0) * cw + u - i0] && Math.abs(asideOf(f, x0 + (u + 0.5) * CELL, z0 + (v + 0.5) * CELL) - mid) < lane) continue;
        for (let n = n0, c = u - i0; n <= n1; n++) if (row[n * cw + c]) {
          const k = (v * w + u) * 4;
          if (r0 < data[k + 2]) data[k + 2] = r0;
          if (r1 > data[k + 3]) data[k + 3] = r1;
          break;
        }
      }
    }
    yield;
  }
  const at = worldOf(f, from, mid, 0);
  return { x0, z0, cell: CELL, w, h, data, at: [at.x, at.z] };
}

export function stays(S: Space, x: number, y: number, z: number) {
  const i = Math.floor((x - S.x0) / S.cell), j = Math.floor((z - S.z0) / S.cell);
  if (i < 0 || j < 0 || i >= S.w || j >= S.h) return false;
  const k = (j * S.w + i) * 4, d = S.data;
  return y >= d[k] && y <= d[k + 1] && !(y >= d[k + 2] && y <= d[k + 3]);
}
