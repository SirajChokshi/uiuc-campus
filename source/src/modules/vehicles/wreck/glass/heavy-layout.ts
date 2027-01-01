
import type * as THREE from 'three';
import { pace, type Steps } from '../../dooranim/steps.ts';
import { markBars, nearScreen } from '../../drive-hitches/bars.ts';
import { Early } from '../../drive-hitches/early.ts';
import type { Model, Part } from '../../model.ts';
import { restoreAhead } from '../../packed.ts';
import { PANE } from '../../panes.ts';
import { FL, FRONT, REAR, RL } from './code.ts';
import { CELLS, codeCut, cutA, cutB, cutOf, PITCH_FROM, PITCH_STEP, Z_FROM, Z_STEP } from './heavy-code.ts';
import { layoutOf, type Layout, type Pane } from './layout.ts';

const STRIDE = 19, COL = 6, SURF = 9, UV = 13;

export interface Light extends Pane {
  cell: number;
  cuts: [number, number];
  cut: number;
  bit: number;
}

export interface Glazing {
  base: Layout;
  panes: Light[];
  screen: Pane | null;
  parts: number;
  bar: number;
  z0: number; pitch: number;
  rear: Light | null;
}

const cache = new WeakMap<Layout, Glazing>();

export function glazingOf(m: Model | undefined, spec: { w: number; h: number; l: number }): Glazing | null {
  const L = layoutOf(m, spec);
  if (!L) return null;
  let G = cache.get(L);
  if (!G) { const seat = m?.seat?.[2] ?? 0; cache.set(L, (G = early.take(L, String(seat), () => build(L, L.guessed ? [] : m!.lods[0], seat)))); }
  return G;
}

const early = new Early<Layout, Glazing>();
export function* glazingAhead(m: Model, spec: { w: number; h: number; l: number }): Steps {
  const L = layoutOf(m, spec);
  if (!L || L.guessed || cache.has(L)) return;
  const seat = m.seat?.[2] ?? 0, parts = m.lods[0];
  yield;
  yield* early.begin(L, String(seat), () => build(L, parts, seat));
}

const bufferOf = (p: Part) => {
  const at = p.geo.attributes.position as THREE.InterleavedBufferAttribute | undefined;
  return at?.isInterleavedBufferAttribute && at.data.stride === STRIDE && p.geo.index ? at : null;
};

function triangles(L: Layout, parts: Part[], bits: Map<Pane, number>) {
  const out = new Map<Pane, number[]>(L.panes.map((p) => [p, []]));
  for (const part of parts) {
    const at = part.glass && bufferOf(part);
    if (!at) continue;
    const b = at.data.array as Float32Array, I = part.geo.index!.array;
    let last: Pane | null = null;
    for (let t = 0; t + 2 < I.length; t += 3) {
      const o = I[t] * STRIDE, kind = b[o + COL];
      if (kind < 0.5) continue;
      const side = kind === PANE.side, hw = b[o + COL + 1], hh = b[o + COL + 2], mid = side ? b[o + 2] - b[o + UV] : b[o] - b[o + UV];
      const is = (p: Pane) => p.hw === hw && p.hh === hh && (side ? p.nx * b[o] > 0 && Math.abs(p.z - mid) < 0.01 : p.win === (kind === PANE.front ? FRONT : REAR) && Math.abs(p.x - mid) < 0.01);
      if (!last || !is(last)) last = L.panes.find(is) ?? null;
      if (!last) continue;
      const list = out.get(last)!;
      if (!list.length) bits.set(last, b[o + SURF]);
      for (let k = 0; k < 3; k++) { const v = I[t + k] * STRIDE; list.push(b[v + UV] / hw, b[v + UV + 1] / hh); }
    }
  }
  return out;
}

function* build(L: Layout, parts: Part[], seat: number): Steps<Glazing> {
  const bits = new Map<Pane, number>(), tris = triangles(L, parts, bits);
  const light = (p: Pane, win: number): Light => {
    const t = tris.get(p)!, s = t.length ? fit(t, p.hw, win === REAR) : { cuts: [0, 0] as [number, number], cut: 0 };
    return { ...p, win, cell: -1, bit: bits.get(p) ?? 0, ...s };
  };
  const rows = [-1, 1].map((sd) => L.panes.filter((p) => p.nx === sd).sort((a, b) => a.z - b.z));
  const screen = L.main[FRONT];
  let tail = -Infinity;
  for (const r of rows) for (const p of r) tail = Math.max(tail, p.z + p.hw);
  const back = L.main[REAR], rear = back && back.z > tail - 0.3 ? light(back, REAR) : null;


  const ends = rows.map((r) => {
    if (!r.length) return -Infinity;
    let k = 0;
    const leaf = (p: Pane) => p.hh > p.hw * 2.5;
    while (k + 1 < r.length && k < 2) {
      const p = r[k], n = r[k + 1], gap = n.z - n.hw - (p.z + p.hw);
      const pair = leaf(p) && leaf(n) && gap < 0.25;
      const vent = !L.guessed && gap < 0.2 && n.hw > p.hw * 1.3 && Math.abs(n.z - seat) < 0.5 && (p.hw < 0.3 || r.length <= 2);
      if (!pair && !vent) break;
      k++;
    }
    return r[k].z + r[k].hw;
  });
  const panes: Light[] = rear ? [rear] : [];
  const grid = gridFor(rows);
  for (let i = 0; i < rows.length; i++) {
    for (const p of rows[i]) {
      const fore = p.z < ends[i];
      const l = light(p, (fore ? FL : RL) + i);
      l.cell = i * CELLS + cellAt(p.z, grid.z0, grid.pitch);
      panes.push(l);
      if (pace(1) !== Infinity) yield;
    }
  }
  if (panes.length > 64) panes.length = 64;
  const [n, bar] = screen && !L.guessed ? yield* barsOf(screen, tris.get(screen)!, parts) : [1, 0];
  return { base: L, panes, screen, parts: n, bar, z0: grid.z0, pitch: grid.pitch, rear };
}

export const cellAt = (z: number, z0: number, pitch: number) => Math.min(CELLS - 1, Math.max(0, Math.floor((z - (Z_FROM + z0 * Z_STEP)) / (PITCH_FROM + pitch * PITCH_STEP))));

function gridFor(rows: Pane[][]) {
  let lo = Infinity, hi = -Infinity;
  for (const r of rows) for (const p of r) { lo = Math.min(lo, p.z); hi = Math.max(hi, p.z); }
  if (lo > hi) return { z0: 0, pitch: 0 };
  const span = hi - lo, edge = 0.03;
  const from = (z: number) => Math.min(2047, Math.max(0, Math.floor((z - Z_FROM) / Z_STEP)));
  let most = Math.max(span + 0.2, 1);
  for (const r of rows) for (let i = 1; i < r.length; i++) most = Math.min(most, 2 * (r[i].z - r[i - 1].z));
  for (let k = Math.min(1023, Math.floor((most - PITCH_FROM) / PITCH_STEP)); k >= 0; k -= 2) {
    const pitch = PITCH_FROM + k * PITCH_STEP;
    if (span + 2 * edge > pitch * CELLS) break;
    for (let s = 0; s < 16; s++) {
      const z0 = from(lo - edge - (s / 16) * pitch), o = Z_FROM + z0 * Z_STEP;
      let ok = true;
      for (const r of rows) {
        let last = -1;
        for (const p of r) {
          const f = (p.z - o) / pitch, c = Math.floor(f);
          if (c <= last || c >= CELLS || (f - c) * pitch < edge * 0.9 || (c + 1 - f) * pitch < edge * 0.9) { ok = false; break; }
          last = c;
        }
        if (!ok) break;
      }
      if (ok) return { z0, pitch: k };
    }
  }
  return { z0: from(lo - 0.05), pitch: Math.min(1023, Math.max(0, Math.ceil(((span + 0.1) / CELLS - PITCH_FROM) / PITCH_STEP))) };
}

const ROWS = 24;
function edges(t: number[]) {
  const lo = new Float32Array(ROWS).fill(9), hi = new Float32Array(ROWS).fill(-9);
  for (let i = 0; i < t.length; i += 6) for (let e = 0; e < 3; e++) {
    const A = i + e * 2, B = i + ((e + 1) % 3) * 2, va = t[A + 1], vb = t[B + 1];
    if (va === vb) continue;
    const r0 = Math.max(0, Math.ceil(((Math.min(va, vb) + 1) / 2) * ROWS - 0.5)), r1 = Math.min(ROWS - 1, Math.floor(((Math.max(va, vb) + 1) / 2) * ROWS - 0.5));
    for (let r = r0; r <= r1; r++) {
      const u = t[A] + ((t[B] - t[A]) * (((r + 0.5) / ROWS) * 2 - 1 - va)) / (vb - va);
      if (u < lo[r]) lo[r] = u;
      if (u > hi[r]) hi[r] = u;
    }
  }
  return { lo, hi };
}

function fit(t: number[], hw: number, both: boolean) {
  const { lo, hi } = edges(t), d = [new Float32Array(ROWS), new Float32Array(ROWS)];
  for (let r = 0; r < ROWS; r++) {
    const none = hi[r] < lo[r];
    d[0][r] = none ? 2 : lo[r] + 1; d[1][r] = none ? 2 : 1 - hi[r];
    if (both) d[0][r] = d[1][r] = Math.min(d[0][r], d[1][r]);
  }
  const slack = 0.01 / hw;
  const found: { code: number; gain: number }[] = [];
  for (let corner = 0; corner < 4; corner++) {
    if (both && corner & 1) continue;
    const e = d[corner & 1];
    if (e[corner & 2 ? ROWS - 2 : 1] * hw < 0.04) continue;
    let best = 0, code = 0;
    for (let j = 3; j < 32; j++) {
      const b = cutB(j);
      let a = 9;
      for (let r = 0; r < ROWS; r++) {
        const y = ((r + 0.5) / ROWS) * 2, k = 1 - (corner & 2 ? 2 - y : y) / b;
        if (k > 0.02) a = Math.min(a, (e[r] + slack) / k);
      }
      const i = Math.min(31, Math.floor(a / cutA(1)));
      if (i < 1) continue;
      const w = cutA(i), gain = (w * Math.min(b, 2) * (1 - Math.min(b, 2) / (2 * b))) / 2;
      if (gain > best) { best = gain; code = codeCut(corner, i, j); }
    }
    if (best * hw > 0.02) found.push({ code, gain: best });
  }
  found.sort((x, y) => y.gain - x.gain);
  const one = found[0];
  const two = one && !both ? found.find((f) => f !== one && ((f.code ^ one.code) & 1 || cutOf(f.code).b + cutOf(one.code).b <= 2.2)) : undefined;
  return { cuts: [one?.code ?? 0, two?.code ?? 0] as [number, number], cut: ((one?.gain ?? 0) + (two?.gain ?? 0)) / 2 };
}

const COLS = 128, BANDS = 12;
function* barsOf(p: Pane, t: number[], parts: Part[]): Steps<[number, number]> {
  if (p.hw < 0.7) return [1, 0];
  const glass = new Uint8Array(COLS * BANDS), solid = new Uint8Array(COLS * BANDS), depth = new Float32Array(COLS).fill(NaN);
  const col = (u: number) => ((u + 1) / 2) * COLS - 0.5, band = (v: number) => ((v + 1) / 2) * BANDS - 0.5;
  let l = 0, r = 0;
  const cross = (y: number, px: number, py: number, qx: number, qy: number) => {
    if ((py - y) * (qy - y) > 0 || py === qy) return;
    const x = px + ((qx - px) * (y - py)) / (qy - py);
    if (x < l) l = x; if (x > r) r = x;
  };
  const fill = (into: Uint8Array, ax: number, ay: number, bx: number, by: number, cx: number, cy: number) => {
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy))), y1 = Math.min(BANDS - 1, Math.floor(Math.max(ay, by, cy)));
    for (let y = y0; y <= y1; y++) {
      l = Infinity; r = -Infinity;
      cross(y, ax, ay, bx, by); cross(y, bx, by, cx, cy); cross(y, cx, cy, ax, ay);
      if (l > r) continue;
      const x0 = Math.ceil(l), x1 = Math.floor(r);
      for (let x = Math.max(0, x0); x <= Math.min(COLS - 1, x1); x++) into[y * COLS + x] = 1;
    }
  };
  for (let i = 0; i < t.length; i += 6) fill(glass, col(t[i]), band(t[i + 1]), col(t[i + 2]), band(t[i + 3]), col(t[i + 4]), band(t[i + 5]));

  const uy = p.by / p.hh, uz = p.bz / p.hh;
  const out = (b: Float32Array, o: number) => (b[o + 2] - p.z) * uy * -1 + (b[o + 1] - p.y) * uz;
  for (const part of parts) {
    const at = part.glass && bufferOf(part);
    if (!at) continue;
    const b = at.data.array as Float32Array, I = part.geo.index!.array;
    for (let i = 0; i < I.length; i++) {
      const o = I[i] * STRIDE;
      if (b[o + COL] !== PANE.front) continue;
      const x = Math.min(COLS - 1, Math.max(0, Math.round(col(b[o + UV] / p.hw)))), z = out(b, o);
      if (!(depth[x] >= z)) depth[x] = z;
    }
  }
  let prev = -1;
  for (let x = 0; x < COLS; x++) {
    if (Number.isNaN(depth[x])) continue;
    for (let k = prev + 1; k < x; k++) depth[k] = prev < 0 ? depth[x] : depth[prev] + ((depth[x] - depth[prev]) * (k - prev)) / (x - prev);
    prev = x;
  }
  if (prev < 0) return [1, 0];
  for (let k = prev + 1; k < COLS; k++) depth[k] = depth[prev];

  for (const part of parts) {
    if (part.glass || part.skin?.alphaTest) continue;
    const at = bufferOf(part);
    if (!at || !nearScreen(p, part.geo.boundingBox)) continue;
    yield* restoreAhead(at.data);
    const I = part.geo.index!.array;
    for (let i = 0, e; i + 2 < I.length; i = e) { e = Math.min(I.length, i + 3 * pace(8000)); markBars(solid, depth, p, at.data.array as Float32Array, I, i, e); yield; }
  }

  const B0 = 4, B1 = BANDS - 1;
  const share = (x: number, hit: (k: number) => boolean) => { let n = 0; for (let y = B0; y < B1; y++) if (hit(y * COLS + x)) n++; return n / (B1 - B0); };
  const barred = new Float32Array(COLS), open = new Float32Array(COLS);
  for (let x = 1; x < COLS - 1; x++) {
    barred[x] = share(x, (k) => !glass[k] || !!(solid[k] || solid[k - 1] || solid[k + 1]));
    open[x] = share(x, (k) => !!glass[k] && !solid[k]);
  }
  const wide = Math.max(4, Math.round((0.16 / (2 * p.hw)) * COLS));
  const clear = (x: number, dir: number) => { for (let i = 1; i <= wide; i++) if (open[x + dir * i] > 0.6) return true; return false; };
  const find = (want: number, range: number) => {
    let best = -1;
    for (let x = Math.max(wide, Math.round(want - range)); x <= Math.min(COLS - 1 - wide, want + range); x++) {
      if (barred[x] < 0.85) continue;
      let s = x, e = x;
      while (s > 1 && barred[s - 1] >= 0.85) s--;
      while (e < COLS - 2 && barred[e + 1] >= 0.85) e++;
      const m = (s + e) / 2;
      if (e - s <= wide + 2 && clear(s, -1) && clear(e, 1) && (best < 0 || Math.abs(m - want) < Math.abs(best - want))) best = m;
      x = e;
    }
    return best;
  };
  if (find(COLS / 2 - 0.5, COLS * 0.06) < 0) return [1, 0];
  const left = find(COLS * 0.2, COLS * 0.12);
  if (left >= 0) {
    const right = find(COLS - 1 - left, 3);
    if (right >= 0) return [4, (right - left) / COLS];
  }
  return [2, 0];
}
