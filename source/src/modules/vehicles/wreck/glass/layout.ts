import type * as THREE from 'three';
import { fitPanes, PANE } from '../../panes.ts';
import type { Model, Part } from '../../model.ts';
import { FL, FR, FRONT, INSET, REAR, RL, RR } from './code.ts';

const STRIDE = 19, COL = 6, SURF = 9, UV = 13;

export interface Pane {
  x: number; y: number; z: number;
  ax: number; az: number; by: number; bz: number;
  hw: number; hh: number;
  nx: number; nz: number;
  door: boolean;
  win: number;
  inset: [number, number, number, number];
}

export interface Layout {
  panes: Pane[];
  main: (Pane | null)[];
  split: number;
  row: boolean;
  guessed: boolean;
  z0: number; z1: number; y0: number; y1: number; x1: number;
}

const cache = new WeakMap<Part[], Layout | null>();
const guesses = new WeakMap<object, Layout>();

export function layoutOf(m: Model | undefined, spec: { w: number; h: number; l: number }): Layout | null {
  if (!m) return guess(spec);
  if (m.trailer || m.spec?.two) return null;
  const parts = m.lods?.[0];
  if (!parts) return null;
  let L = cache.get(parts);
  if (L === undefined) cache.set(parts, (L = measure(parts, m.seat?.[2] ?? 0)));
  if (L) return L;
  const st = m.stream?.state;
  return st === 'idle' || st === 'loading' ? guess(spec) : null;
}

export const forget = (parts: Part[]) => { cache.delete(parts); };

interface Raw { kind: number; mid: number; hw: number; hh: number; door: boolean; verts: number[]; tris: number[]; b: Float32Array }

function measure(parts: Part[], seat: number): Layout | null {
  const raws: Raw[] = [];
  for (const p of parts) {
    if (!p.glass) continue;
    const at = p.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined, idx = p.geo.index?.array;
    if (!at?.isInterleavedBufferAttribute || at.data.stride !== STRIDE || !idx) continue;
    fitPanes(p.geo);
    const b = at.data.array as Float32Array, seen = new Uint8Array(at.count);
    let last: Raw | null = null;
    const mine: Raw[] = [];
    for (let t = 0; t + 2 < idx.length; t += 3) {
      const i = idx[t];
      const o = i * STRIDE, kind = b[o + COL];
      if (kind < 0.5) continue;
      const side = kind === PANE.side, mid = side ? b[o + 2] - b[o + UV] : b[o] - b[o + UV], hw = b[o + COL + 1], hh = b[o + COL + 2];
      const same = (r: Raw) => r.kind === kind && Math.abs(r.mid - mid) < 0.01 && Math.abs(r.hw - hw) < 0.005 && Math.abs(r.hh - hh) < 0.005 && (!side || r.b[r.verts[0]] * b[o] > 0);
      if (!last || !same(last)) {
        last = mine.find(same) ?? null;
        if (!last) mine.push((last = { kind, mid, hw, hh, door: side && b[o + SURF] > 3, verts: [], tris: [], b }));
      }
      if (side) last.tris.push(o, idx[t + 1] * STRIDE, idx[t + 2] * STRIDE);
      for (let k = 0; k < 3; k++) if (!seen[idx[t + k]]) { seen[idx[t + k]] = 1; last.verts.push(idx[t + k] * STRIDE); }
    }
    raws.push(...mine);
  }
  if (!raws.length) return null;

  let split = -Infinity;
  for (const sd of [-1, 1]) {
    const row = raws.filter((r) => r.kind === PANE.side && r.b[r.verts[0]] * sd > 0).sort((a, b) => a.mid - b.mid);
    if (!row.length) continue;
    let k = row.findIndex((r) => r.door);
    if (k < 0) k = 0;
    const next = row[k + 1];
    if (next && row[k].hw < 0.25 && next.hw > row[k].hw * 1.4 && Math.abs(next.mid - seat) < 0.45) k++;
    split = Math.max(split, row[k].mid + 0.06);
  }
  if (split === -Infinity) split = seat + 0.3;

  const panes = raws.map((r) => paneOf(r, split));
  return gather(panes, split, false);
}

function paneOf({ kind, mid, hw, hh, door, verts, tris, b }: Raw, split: number): Pane {
  const side = kind === PANE.side;
  let n = 0, sv = 0, svv = 0, sy = 0, sz = 0, svy = 0, svz = 0, sx = 0;
  for (const o of verts) {
    const v = b[o + UV + 1], y = b[o + 1], z = b[o + 2];
    n++; sv += v; svv += v * v; sy += y; sz += z; svy += v * y; svz += v * z; sx += b[o];
  }
  const den = svv - (sv * sv) / n;
  let uy = den > 1e-6 ? (svy - (sv * sy) / n) / den : 1, uz = side || den <= 1e-6 ? 0 : (svz - (sv * sz) / n) / den;
  const len = Math.hypot(uy, uz) || 1; uy /= len; uz /= len;
  const y = (sy - uy * sv) / n, z = side ? mid : (sz - uz * sv) / n, x = side ? sx / n : mid;
  const left = x < 0;
  const win = kind === PANE.front ? FRONT : kind === PANE.rear ? REAR : door || mid < split ? (left ? FL : FR) : left ? RL : RR;
  const inset: Pane['inset'] = side ? outline(b, tris, hw, hh) : [0, 0, 0, 0];
  return {
    x, y, z, ax: side ? 0 : hw, az: side ? hw : 0, by: uy * hh, bz: uz * hh, hw, hh,
    nx: side ? Math.sign(x) : 0, nz: side ? 0 : kind === PANE.front ? -1 : 1, door, win,
    inset,
  };
}

const CUTS = [-0.7, -0.35, 0, 0.35, 0.7], lo = new Float32Array(5), hi = new Float32Array(5);
function outline(b: Float32Array, tris: number[], hw: number, hh: number): Pane['inset'] {
  lo.fill(9); hi.fill(-9);
  for (let t = 0; t < tris.length; t += 3) for (let e = 0; e < 3; e++) {
    const A = tris[t + e], B = tris[t + ((e + 1) % 3)];
    const va = b[A + UV + 1] / hh, vb = b[B + UV + 1] / hh;
    if (va === vb) continue;
    for (let k = 0; k < 5; k++) {
      const f = (CUTS[k] - va) / (vb - va);
      if (f < 0 || f > 1) continue;
      const u = (b[A + UV] + (b[B + UV] - b[A + UV]) * f) / hw;
      if (u < lo[k]) lo[k] = u; if (u > hi[k]) hi[k] = u;
    }
  }
  for (let k = 0; k < 5; k++) if (hi[k] <= lo[k]) return [0, 0, 0, 0];
  const edge = (e: Float32Array, sd: number) => {
    const d = (k: number) => 1 - e[k] * sd, slope = (d(4) - d(0)) / 1.4;
    let foot = d(0) - slope * 0.3, top = d(4) + slope * 0.3;
    let over = 0;
    for (let k = 0; k < 5; k++) over = Math.max(over, foot + (top - foot) * (CUTS[k] * 0.5 + 0.5) - d(k));
    foot -= over; top -= over;
    return [Math.min(1, Math.max(0, foot / INSET)), Math.min(1, Math.max(0, top / INSET))];
  };
  const [f0, t0] = edge(lo, -1), [f1, t1] = edge(hi, 1);
  return [t0, t1, f0, f1];
}

function gather(panes: Pane[], split: number, guessed: boolean): Layout {
  const main: (Pane | null)[] = [null, null, null, null, null, null];
  let z0 = Infinity, z1 = -Infinity, y0 = Infinity, y1 = -Infinity, x1 = 0, r0 = Infinity, r1 = -Infinity;
  for (const p of panes) {
    const m = main[p.win];
    if (!m || p.hw * p.hh > m.hw * m.hh) main[p.win] = p;
    const dz = Math.abs(p.az) + Math.abs(p.bz);
    z0 = Math.min(z0, p.z - dz); z1 = Math.max(z1, p.z + dz);
    y0 = Math.min(y0, p.y - p.by); y1 = Math.max(y1, p.y + p.by);
    x1 = Math.max(x1, Math.abs(p.x) + p.ax);
    if (p.win >= RL) { r0 = Math.min(r0, p.z); r1 = Math.max(r1, p.z); }
  }
  return { panes, main, split, row: r1 - r0 > 2.2 || [RL, RR].some((i) => panes.filter((p) => p.win === i && p.hw > 0.25).length > 1), guessed, z0, z1, y0, y1, x1 };
}

function guess(spec: { w: number; h: number; l: number }): Layout {
  let L = guesses.get(spec);
  if (L) return L;
  const { w, h, l } = spec, y = h * 0.8, hh = h * 0.13;
  const mk = (win: number, x: number, z: number, hw: number): Pane => {
    const side = win >= FL;
    return { x, y, z, ax: side ? 0 : hw, az: side ? hw : 0, by: hh, bz: 0, hw, hh, nx: side ? Math.sign(x) : 0, nz: side ? 0 : win === FRONT ? -1 : 1, door: win === FL || win === FR, win, inset: [0, 0, 0, 0] };
  };
  const x = w * 0.4, s = Math.min(0.45, l * 0.09);
  L = gather([mk(FRONT, 0, -l * 0.17, w * 0.38), mk(REAR, 0, l * 0.3, w * 0.33), mk(FL, -x, -l * 0.06, s), mk(FR, x, -l * 0.06, s), mk(RL, -x, l * 0.14, s), mk(RR, x, l * 0.14, s)], l * 0.04, true);
  guesses.set(spec, L);
  return L;
}
