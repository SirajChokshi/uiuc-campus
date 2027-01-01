import type { Polygon } from '../../core/data.ts';
import { inPolygon } from '../../core/geo.ts';
import { GRAIN, Raster, hardGrounds, type HardRect } from '../../core/hard-ground.ts';
import { SURF, type MeshBuf } from './mesh.ts';
import type { Model } from './model.ts';

const FLAT = 0.82;
const TOP = 1.6;
const SUNK = -0.25;
const RAISED = 0.35;
const WIDE = 4;
const LEAST = 0.5;
const DECK = 4;
const LOW = 1, HELD = 2, UNDER = 3;

const SKIP = new Uint8Array(256);
for (const s of [SURF.foliage, SURF.glass, SURF.glass_grid, SURF.lamp, SURF.door, SURF.louver]) SKIP[s] = 1;

export class Footing {
  private t: number[] = [];
  private ground: (x: number, z: number) => number;
  private ceil: number;
  private top: number;
  private shell?: Polygon;
  private seen = new Map<number, number>();
  private hidden = new Map<number, boolean>();

  constructor(ground: (x: number, z: number) => number, ceil: number, top = TOP, shell?: Polygon) {
    this.ground = ground; this.ceil = ceil; this.top = top; this.shell = shell;
  }

  private at(x: number, z: number) {
    const i = Math.round(x), j = Math.round(z), k = (i + 8192) * 16384 + j + 8192;
    let y = this.seen.get(k);
    if (y === undefined) this.seen.set(k, (y = this.ground(i, j)));
    return y;
  }

  private buried(i: number, j: number) {
    const k = (i + 8192) * 16384 + j + 8192;
    let v = this.hidden.get(k);
    if (v === undefined) {
      const x = i * 2 - 1, z = j * 2 - 1, P = this.shell!;
      this.hidden.set(k, (v = inPolygon(P, x, z) && inPolygon(P, x + 4, z) && inPolygon(P, x, z + 4) && inPolygon(P, x + 4, z + 4)));
    }
    return v;
  }

  add(m: MeshBuf, from: number) {
    const f = m.f, idx = m.idx, c = m.c, ceil = this.ceil;
    for (let n = from; n + 2 < m.ni; n += 3) {
      const ia = idx[n], a = ia * 10, ay = f[a + 1], up = f[a + 4];
      if (ay > ceil || (up < 0.5 && up > -0.5) || SKIP[c[ia * 4 + 3]]) continue;
      const b = idx[n + 1] * 10, d = idx[n + 2] * 10;
      const ax = f[a], az = f[a + 2], bx = f[b], by = f[b + 1], bz = f[b + 2], cx = f[d], cy = f[d + 1], cz = f[d + 2];
      const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az;
      const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      if ((ny < 2e-3 && ny > -2e-3) || ny * ny < FLAT * FLAT * (nx * nx + ny * ny + nz * nz)) continue;
      const h = (ay + by + cy) / 3 - this.at((ax + bx + cx) / 3, (az + bz + cz) / 3);
      if (h > this.top || h < (up < 0 ? 0.2 : SUNK)) continue;
      if (this.shell) {
        const i0 = Math.floor(Math.min(ax, bx, cx) / 2), i1 = Math.floor(Math.max(ax, bx, cx) / 2), j0 = Math.floor(Math.min(az, bz, cz) / 2), j1 = Math.floor(Math.max(az, bz, cz) / 2);
        if (i1 - i0 < 4 && j1 - j0 < 4 && this.buried(i0, j0) && this.buried(i1, j0) && this.buried(i0, j1) && this.buried(i1, j1)) continue;
      }
      this.t.push(ax, az, bx, bz, cx, cz, up < 0 ? UNDER : h > RAISED ? HELD : LOW);
    }
  }

  outline(): HardRect[] {
    const t = this.t, N = t.length / 7, out: HardRect[] = [];
    if (!N) return out;
    const box = new Float64Array(N * 4), up = new Int32Array(N), owner = new Map<number, number>();
    const find = (i: number) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
    for (let i = 0; i < N; i++) {
      const o = i * 7;
      const x0 = (box[i * 4] = Math.min(t[o], t[o + 2], t[o + 4])), z0 = (box[i * 4 + 1] = Math.min(t[o + 1], t[o + 3], t[o + 5]));
      const x1 = (box[i * 4 + 2] = Math.max(t[o], t[o + 2], t[o + 4])), z1 = (box[i * 4 + 3] = Math.max(t[o + 1], t[o + 3], t[o + 5]));
      up[i] = i;
      if (!(x1 - x0 < 300 && z1 - z0 < 300)) { up[i] = -1; continue; }
      for (let u = Math.floor((x0 - 0.3) / 4); u <= Math.floor((x1 + 0.3) / 4); u++) for (let v = Math.floor((z0 - 0.3) / 4); v <= Math.floor((z1 + 0.3) / 4); v++) {
        const k = (u + 4096) * 8192 + v + 4096, had = owner.get(k);
        if (had === undefined) owner.set(k, i); else up[find(i)] = find(had);
      }
    }
    const groups = new Map<number, number[]>();
    for (let i = 0; i < N; i++) {
      if (up[i] < 0) continue;
      const r = find(i), g = groups.get(r);
      if (g) g.push(i); else groups.set(r, [i]);
    }
    const fill = (R: Raster, g: number[], kind: number, v = 1) => { for (const i of g) { const o = i * 7; if (t[o + 6] === kind) R.tri(t[o], t[o + 1], t[o + 2], t[o + 3], t[o + 4], t[o + 5], v); } };
    for (const g of groups.values()) {
      let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, under = false, held = false;
      for (const i of g) {
        const kind = t[i * 7 + 6];
        if (kind === UNDER) { under = true; continue; }
        if (kind === HELD) held = true;
        x0 = Math.min(x0, box[i * 4]); z0 = Math.min(z0, box[i * 4 + 1]); x1 = Math.max(x1, box[i * 4 + 2]); z1 = Math.max(z1, box[i * 4 + 3]);
      }
      if (!(x1 - x0 >= 0.4 && z1 - z0 >= 0.4 && x1 - x0 < 400 && z1 - z0 < 400)) continue;
      const R = new Raster(x0, z0, x1, z1);
      fill(R, g, LOW); fill(R, g, HELD);
      let floats: Uint8Array | undefined;
      if (under && held) {
        const F = new Raster(x0, z0, x1, z1), U = new Raster(x0, z0, x1, z1);
        fill(F, g, HELD); fill(F, g, LOW, 0); fill(U, g, UNDER);
        floats = F.bits;
        for (let p = 0; p < floats.length; p++) floats[p] &= U.bits[p];
      }
      if (tidy(R, floats)) R.rects(out);
    }
    return out;
  }
}

function sweep(src: Uint32Array, mid: Uint32Array, out: Uint32Array, S: number, h: number, k: number, grow: boolean, back: boolean) {
  for (let j = 0; j < h; j++) for (let w = 0, p = j * S; w < S; w++, p++) {
    const c = src[p];
    let v = c;
    if (back) {
      const o = w > 0 ? src[p - 1] : 0;
      for (let d = 1; d < k; d++) { const x = (c << d) | (o >>> (32 - d)); v = grow ? v | x : v & x; }
    } else {
      const o = w < S - 1 ? src[p + 1] : 0;
      for (let d = 1; d < k; d++) { const x = (c >>> d) | (o << (32 - d)); v = grow ? v | x : v & x; }
    }
    mid[p] = v;
  }
  const dir = back ? -S : S;
  for (let p = 0; p < mid.length; p++) {
    let v = mid[p];
    for (let d = 1; d < k; d++) { const q = p + d * dir, x = q >= 0 && q < mid.length ? mid[q] : 0; v = grow ? v | x : v & x; }
    out[p] = v;
  }
}

function tidy(R: Raster, floats?: Uint8Array) {
  const { w, h, bits } = R, S = (w >> 5) + 1, A = new Uint32Array(S * h), M = new Uint32Array(S * h), B = new Uint32Array(S * h);
  for (let j = 0; j < h; j++) for (let i = 0, p = j * w; i < w; i++, p++) if (bits[p] !== 0) A[j * S + (i >> 5)] |= 1 << (i & 31);
  sweep(A, M, B, S, h, 2, true, false);
  sweep(B, M, A, S, h, 2, false, true);
  sweep(A, M, B, S, h, WIDE, false, false);
  sweep(B, M, A, S, h, WIDE, true, true);
  bits.fill(0);
  let any = false;
  for (let j = 0; j < h; j++) for (let q = 0; q < S; q++) {
    let v = A[j * S + q];
    if (v === 0) continue;
    any = true;
    while (v !== 0) { bits[j * w + q * 32 + 31 - Math.clz32(v & -v)] = 1; v = (v & (v - 1)) >>> 0; }
  }
  if (!any) return false;
  const size = w * h, least = Math.ceil(LEAST / (GRAIN * GRAIN)), deck = Math.ceil(DECK / (GRAIN * GRAIN)), queue = new Int32Array(size);
  any = false;
  for (let s = 0; s < size; s++) {
    if (bits[s] !== 1) continue;
    let n = 0, held = 0;
    bits[s] = 2; queue[n++] = s;
    for (let head = 0; head < n; head++) {
      const p = queue[head];
      if (floats !== undefined) held += floats[p];
      if (bits[p - 1] === 1) { bits[p - 1] = 2; queue[n++] = p - 1; }
      if (bits[p + 1] === 1) { bits[p + 1] = 2; queue[n++] = p + 1; }
      if (bits[p - w] === 1) { bits[p - w] = 2; queue[n++] = p - w; }
      if (bits[p + w] === 1) { bits[p + w] = 2; queue[n++] = p + w; }
    }
    if (n < least || (n < deck && held > n / 2)) for (let q = 0; q < n; q++) bits[queue[q]] = 0;
    else any = true;
  }
  return any;
}

export interface Gathering { owner: string; doors: Footing; site?: Footing }

export function gather(model: Model, ground: (x: number, z: number) => number): Gathering | undefined {
  const owner = `b:${model.id}`;
  if (!hardGrounds.wants(owner)) return undefined;
  let hi = model.base, rise = 0;
  for (const o of model.doors ?? []) { hi = Math.max(hi, o.ground); rise = Math.max(rise, o.rise); }
  const top = Math.max(TOP, Math.min(rise + 0.2, 3));
  const g: Gathering = { owner, doors: new Footing(ground, hi + top + 1, top) };
  if (model.site) {
    const B = model.box, M = 20;
    for (const x of [B.minX - M, B.maxX + M]) for (const z of [B.minZ - M, B.maxZ + M]) hi = Math.max(hi, ground(x, z));
    g.site = new Footing(ground, hi + TOP + 2, TOP, model.b.polygon);
  }
  return g;
}

export function gathered(g: Gathering) {
  if (!hardGrounds.claim(g.owner)) return;
  hardGrounds.add(g.doors.outline(), false);
  if (g.site) hardGrounds.add(g.site.outline(), true);
}
