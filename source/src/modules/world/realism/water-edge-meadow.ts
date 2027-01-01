
import { waterY, type Zone } from '../areas.ts';
import { sideW } from '../layout.ts';
import { tintBytes, type Mesh } from '../mesh.ts';
import type { Model } from '../model.ts';
import { dressSlopes, slopeClump } from '../seams-open-meadow.ts';
import { L } from '../surfaces.ts';
import { CHUNK, clamp, hash2, lerp, noise, segDist, smooth } from '../util.ts';
import { SPECIES } from './water-edge-beds.ts';
import { watersOf, type Body, type Piece, type Waters } from './water-site.ts';

const CELL = 2;
const VERGE = 1.2;
const KEEP_PLANTS = 0.5, KEEP_STONES = 0.25;
const STRIDE = 9;

interface Field { b: Body; i0: number; j0: number; w: number; h: number; k: Float32Array; d: Float32Array;   ok: Uint8Array }
const fields = new WeakMap<Body, Field>();

const grassy = (q: Zone | undefined) => !q || (q.s.layer === L.grass && q.s.key === 'grass' && !q.hard && !q.patch && !q.water && q.a.kind !== 'garden');

function grow(W: Waters, b: Body): Field {
  const M = W.M, depth = b.meadow!, pad = depth * 1.3 + 4, bb = b.z.b;
  const i0 = Math.floor((bb.minX - pad) / CELL), j0 = Math.floor((bb.minZ - pad) / CELL);
  const w = Math.ceil((bb.maxX + pad) / CELL) - i0 + 1, h = Math.ceil((bb.maxZ + pad) / CELL) - j0 + 1;
  const k = new Float32Array(w * h), d = new Float32Array(w * h).fill(1e3), ok = new Uint8Array(w * h), gap = new Float32Array(w * h).fill(1e3);
  const each = (x0: number, z0: number, x1: number, z1: number, r: number, f: (n: number, x: number, z: number) => void) => {
    const a0 = Math.max(0, Math.ceil((Math.min(x0, x1) - r) / CELL) - i0), a1 = Math.min(w - 1, Math.floor((Math.max(x0, x1) + r) / CELL) - i0);
    const c0 = Math.max(0, Math.ceil((Math.min(z0, z1) - r) / CELL) - j0), c1 = Math.min(h - 1, Math.floor((Math.max(z0, z1) + r) / CELL) - j0);
    for (let c = c0; c <= c1; c++) for (let a = a0; a <= a1; a++) f(c * w + a, (i0 + a) * CELL, (j0 + c) * CELL);
  };
  for (const r of b.z.poly) for (let i = 0; i < r.length; i++) {
    const A = r[i], B = r[(i + 1) % r.length];
    each(A[0], A[1], B[0], B[1], pad, (n, x, z) => { d[n] = Math.min(d[n], segDist(x, z, A, B)); });
  }
  const X0 = i0 * CELL, Z0 = j0 * CELL, X1 = X0 + w * CELL, Z1 = Z0 + h * CELL;
  for (const { st, k: s } of M.L.cover.box(X0 - 8, Z0 - 8, X1 + 8, Z1 + 8)) {
    const e = st.e, half = e.hw + Math.max(sideW(st.side[0]), sideW(st.side[1]));
    each(e.line.p[s][0], e.line.p[s][1], e.line.p[s + 1][0], e.line.p[s + 1][1], half + 6, (n, x, z) => {
      if (d[n] < 1e3) gap[n] = Math.min(gap[n], e.line.probe(s, x, z).d - half);
    });
  }
  for (let c = 0; c < h; c++) for (let a = 0; a < w; a++) {
    const n = c * w + a;
    if (d[n] >= 1e3) continue;
    const x = (i0 + a) * CELL, z = (j0 + c) * CELL;
    if (gap[n] < 0) { ok[n] = 2; continue; }
    const wet = W.at(x, z);
    if (wet) { if (wet === b) { d[n] = -d[n]; ok[n] = 1; k[n] = 1; } continue; }
    const g = M.ground(x, z, -1e9);
    if (g.st || g.key !== 'grass' || !grassy(M.zones.at(x, z)) || M.F.inBuilding(x, z, 1) || W.channels?.gone(x, z)) continue;
    ok[n] = 1;
    const reach = depth * (0.75 + 0.5 * noise(x / 27, z / 27, 151));
    k[n] = Math.min(1 - smooth(reach - 2.5, reach + 0.5, d[n]), smooth(VERGE - 0.4, VERGE + 1.2, gap[n]));
  }
  const edge = k.slice(), open: number[] = [];
  for (let c = 1; c < h - 1; c++) for (let a = 1; a < w - 1; a++) {
    const n = c * w + a;
    if (d[n] < 0) { if (ok[n]) open.push(n); } else if (k[n] > 0 && (!ok[n - 1] || !ok[n + 1] || !ok[n - w] || !ok[n + w])) edge[n] = 0;
  }
  const out = new Float32Array(w * h);
  for (const n of open) out[n] = 1;
  while (open.length) {
    const n = open.pop()!, a = n % w;
    for (const q of [a > 0 ? n - 1 : -1, a < w - 1 ? n + 1 : -1, n - w, n + w]) if (q >= 0 && q < w * h && edge[q] > 0.05 && !out[q]) { out[q] = edge[q]; open.push(q); }
  }
  return { b, i0, j0, w, h, k: out, d, ok };
}

const has = (b: Body) => !!b.meadow && !b.hidden && !b.channel;
function fieldOf(W: Waters, b: Body) {
  let f = fields.get(b);
  if (!f) fields.set(b, (f = grow(W, b)));
  return f;
}

export function meadowAt(W: Waters, b: Body, x: number, z: number) {
  if (!has(b)) return 0;
  const F = fieldOf(W, b);
  const u = x / CELL - F.i0, v = z / CELL - F.j0, a = Math.floor(u), c = Math.floor(v);
  if (a < 0 || c < 0 || a >= F.w - 1 || c >= F.h - 1) return 0;
  const n = c * F.w + a, K = F.k;
  return lerp(lerp(K[n], K[n + 1], u - a), lerp(K[n + F.w], K[n + F.w + 1], u - a), v - c);
}

const tone = (x: number, z: number) => 0.88 + 0.18 * noise(x / 90, z / 90, 3) + 0.08 * noise(x / 23, z / 23, 4);

export const MEADOW_TINT = [1.12, 0.86, 0.66];

const tintOf = (base: ArrayLike<number>, x: number, z: number, k: number) => {
  const mottle = 0.9 + 0.2 * noise(x / 5, z / 5, 153);
  return [0, 1, 2].map((i) => lerp(base[i], Math.min(255, MEADOW_TINT[i] * 128 * mottle), k)) as [number, number, number];
};

export function meadowGround(g: Mesh, M: Model, x0: number, z0: number, x1: number, z1: number, lod: number) {
  const W = watersOf(M);
  if (!W.any) return;
  const bias = g.bias, step = lod ? 2 : 1, t = M.t;
  for (const b of W.bodies) {
    const q = b.z.b;
    if (!has(b) || q.maxX + 40 < x0 || q.minX - 40 >= x1 || q.maxZ + 40 < z0 || q.minZ - 40 >= z1) continue;
    const F = fieldOf(W, b);
    const ids = new Map<number, number>(), from = g.n;
    const vert = (a: number, c: number) => {
      const n = c * F.w + a;
      let v = ids.get(n);
      if (v !== undefined) return v;
      const x = (F.i0 + a) * CELL, z = (F.j0 + c) * CELL, k = F.k[n], q = M.zones.at(x, z), lawn = q && !q.water ? q : undefined;
      const base = lawn ? tintBytes(lawn.s.tint) : tintBytes(0xffffff, tone(x, z)), floor = t.at(x, z) + (lawn?.lift ?? 0);
      const swell = lod ? 0 : 0.06 * k * smooth(0.5, 4, F.d[n]) * (0.4 + 0.6 * hash2(F.i0 + a, F.j0 + c, 152));
      let y = floor + (lod ? 0.08 : 0.025) + swell;
      if (F.d[n] < 0) y = Math.min(y, waterY(F.b.z, t, x, z) - 0.02);
      if (F.ok[n] === 2) y = floor - 0.03;
      g.use(L.grass, 0xffffff, 1, 1);
      g.c = tintOf(base, x, z, k);
      v = g.gv(x, y, z);
      if (swell > 0) {
        const tilt = 0.2 * k;
        g.nor[v * 3] = clamp(g.nor[v * 3] + (hash2(F.i0 + a, F.j0 + c, 154) - 0.5) * tilt * 127, -127, 127);
        g.nor[v * 3 + 2] = clamp(g.nor[v * 3 + 2] + (hash2(F.i0 + a, F.j0 + c, 155) - 0.5) * tilt * 127, -127, 127);
      }
      ids.set(n, v);
      return v;
    };
    const sa = ((F.i0 % step) + step) % step, sc = ((F.j0 % step) + step) % step;
    for (let c = sc; c + step < F.h; c += step) for (let a = sa; a + step < F.w; a += step) {
      const x = (F.i0 + a) * CELL, z = (F.j0 + c) * CELL;
      if (x < x0 || x >= x1 || z < z0 || z >= z1) continue;
      const p = c * F.w + a, q = p + step, r = p + step * F.w, s = r + step;
      if (!F.ok[p] || !F.ok[q] || !F.ok[r] || !F.ok[s]) continue;
      if (Math.max(F.k[p], F.k[q], F.k[r], F.k[s]) <= 0.02) continue;
      if (Math.max(F.d[p], F.d[q], F.d[r], F.d[s]) < 0) continue;
      const A = vert(a, c), B = vert(a + step, c), C = vert(a, c + step), D = vert(a + step, c + step);
      g.up(A, C, B); g.up(B, C, D);
    }
    if (b.z.seat) dressSlopes(g, M, b, from, (x, z) => meadowAt(W, b, x, z), tintOf);
  }
  g.bias = bias;
}

export function meadowCell(g: Mesh, M: Model, i: number, j: number, lod: number) {
  if (lod > 1) return;
  const B = M.input.bounds, FAR = 1e6;
  meadowGround(g, M, i === Math.floor(B.minX / CHUNK) ? -FAR : i * CHUNK, j === Math.floor(B.minZ / CHUNK) ? -FAR : j * CHUNK,
    i === Math.floor((B.maxX - 1) / CHUNK) ? FAR : (i + 1) * CHUNK, j === Math.floor((B.maxZ - 1) / CHUNK) ? FAR : (j + 1) * CHUNK, lod);
}

function thin(list: number[], from: number, keep: number) {
  let to = from, gone = 0;
  for (let o = from; o < list.length; o += STRIDE) {
    if (hash2(Math.round(list[o] * 16), Math.round(list[o + 2] * 16), 156) >= keep) { gone++; continue; }
    if (to !== o) for (let i = 0; i < STRIDE; i++) list[to + i] = list[o + i];
    to += STRIDE;
  }
  list.length = to;
  return gone;
}

export function spreadMeadow(W: Waters, p: Piece, plants: number[], p0: number, stones: number[], s0: number, R: () => number, blocked: (x: number, z: number, r: number) => boolean) {
  const b = p.body, depth = b.meadow;
  if (!depth) return;
  thin(stones, s0, KEEP_STONES);
  let budget = thin(plants, p0, KEEP_PLANTS);
  const M = W.M;
  for (let tries = budget * 5; budget > 0 && tries > 0; tries--) {
    const f = R(), o = lerp(1.2, depth * 1.2, R()), side = (R() - 0.5) * o * 0.6;
    const x = lerp(p.ax, p.bx, f) - p.nx * o - p.nz * side, z = lerp(p.az, p.bz, f) - p.nz * o + p.nx * side;
    const k = meadowAt(W, b, x, z);
    if (k < 0.6 || R() > 0.4 + 0.8 * smooth(0.35, 0.65, noise(x / 7, z / 7, 157)) || W.at(x, z) || blocked(x, z, 0.8)) continue;
    const bloom = noise(x / 9, z / 9, 158) + (R() - 0.5) * 0.4 > 0.62;
    const q = M.zones.at(x, z);
    plants.push(x, M.t.at(x, z) + (q?.lift ?? 0) + 0.02, z, R() * 6.28, 1.0 + R() * 0.5, 1, bloom ? SPECIES.bloom : SPECIES.prairie, R(), -1e3);
    budget--;
  }
  const c = slopeClump(W, p);
  if (c && !blocked(c[0], c[2], 0.8) && meadowAt(W, b, c[0], c[2]) >= 0.6) plants.push(c[0], c[1] + 0.02, c[2], R() * 6.28, 0.9 + R() * 0.4, 1, noise(c[0] / 9, c[2] / 9, 158) > 0.62 ? SPECIES.bloom : SPECIES.prairie, R(), -1e3);
}
