import type { Area, Road, WorldData, XZ } from '../../../../core/data.ts';
import { SpatialHash, boundsOf, ringArea } from '../../../../core/geo.ts';
import type { RGB } from '../../atmosphere.ts';
import type { Palette } from './albedo.ts';
import type { City } from './city.ts';
import { CELL, WIDE } from './grid.ts';
import type { Mass } from './masses.ts';
import { Spans } from './spans.ts';

interface Patch { a: Area; size: number; spans: Spans | null; c: RGB | null }
interface Way { r: Road; half: number; c: RGB | null }
interface Stroke {
  w: Way; ax: number; az: number; bx: number; bz: number; minX: number; maxX: number; minZ: number; maxZ: number;
  runs: Int32Array | null;
}

export class Surfaces {
  readonly floor = new Float32Array(WIDE * WIDE * 3);
  readonly wall = new Float32Array(WIDE * WIDE * 3);
  private areas = new SpatialHash<Patch>(128);
  private roads = new SpatialHash<Stroke>(64);
  private tints = new WeakMap<Mass, [RGB, RGB]>();
  private pal: Palette;

  constructor(data: Pick<WorldData, 'areas' | 'roads'>, pal: Palette) {
    this.pal = pal;
    for (const a of data.areas ?? []) if (a.polygon?.[0]?.length > 2) this.areas.insert({ a, size: Math.abs(ringArea(a.polygon[0])), spans: null, c: null }, boundsOf(a.polygon[0]));
    for (const r of data.roads ?? []) {
      if (r.tunnel) continue;
      const w: Way = { r, half: Math.max(r.width || 2, 1.5) / 2, c: null };
      for (let i = 0; i + 1 < r.points.length; i++) {
        const a: XZ = r.points[i], b: XZ = r.points[i + 1], box = boundsOf([a, b]);
        this.roads.insert({ w, ax: a[0], az: a[1], bx: b[0], bz: b[1], minX: box.minX, maxX: box.maxX, minZ: box.minZ, maxZ: box.maxZ, runs: null }, box);
      }
    }
  }

  *paint(city: City) {
    const { g } = city, half = (WIDE * CELL) / 2, cx = g.x0 + half, cz = g.z0 + half, F = this.floor, W = this.wall;
    const lawn = this.pal.ground('grass');
    F[0] = lawn[0]; F[1] = lawn[1]; F[2] = lawn[2];
    for (let k = 3; k < F.length; k *= 2) F.copyWithin(k, 0, Math.min(k, F.length - k));
    yield;
    let n = 0;
    for (const p of this.areas.query(cx, cz, half).sort((p, q) => q.size - p.size)) {
      const c = (p.c ??= this.pal.area(p.a.kind)), S = (p.spans ??= new Spans(p.a.polygon));
      if (S.cut(g)) for (let r = 0; r < S.count; r += 2) fill(F, S.runs[r], S.runs[r + 1], c);
      if ((++n & 3) === 3) yield;
    }
    const ways = this.roads.query(cx, cz, half + 10);
    for (let i = 0; i < ways.length; i += 512) { this.pave(ways, i, Math.min(ways.length, i + 512), g.x0, g.z0); yield; }
    const list = city.masses, tints = new Float32Array(list.length * 6 + 6);
    for (let m = 0; m < list.length; m++) {
      let t = this.tints.get(list[m]);
      if (!t) this.tints.set(list[m], (t = [this.pal.wall(list[m].wall), this.pal.roof(list[m].roof)]));
      const o = m * 6 + 6; tints[o] = t[0][0]; tints[o + 1] = t[0][1]; tints[o + 2] = t[0][2]; tints[o + 3] = t[1][0]; tints[o + 4] = t[1][1]; tints[o + 5] = t[1][2];
    }
    yield;
    tint(city, tints, F, W, 0, (WIDE * WIDE) >> 1); yield;
    tint(city, tints, F, W, (WIDE * WIDE) >> 1, WIDE * WIDE);
  }

  private pave(ways: Stroke[], from: number, to: number, x0: number, z0: number) {
    const F = this.floor, ci = x0 / CELL, cj = z0 / CELL, fixed = Number.isInteger(ci) && Number.isInteger(cj);
    for (let i = from; i < to; i++) {
      const s = ways[i], w = s.w, r = w.half, edge = WIDE * CELL + r;
      if (s.maxX < x0 - r || s.minX > x0 + edge || s.maxZ < z0 - r || s.minZ > z0 + edge) continue;
      const c = (w.c ??= this.pal.road(w.r));
      if (fixed) lay(F, (s.runs ??= cover(s, r, 0, 0, -Infinity, Infinity)), ci, cj, c);
      else lay(F, cover(s, r, x0, z0, 0, WIDE - 1), 0, 0, c);
    }
  }
}

function fill(F: Float32Array, from: number, to: number, c: RGB) {
  const r = c[0], g = c[1], b = c[2];
  for (let k = from * 3, e = to * 3; k < e; k += 3) { F[k] = r; F[k + 1] = g; F[k + 2] = b; }
}


function tint({ owner, solid }: City, tints: Float32Array, F: Float32Array, W: Float32Array, from: number, to: number) {
  for (let k = from; k < to; k++) {
    const o = owner[k];
    if (o === 0) continue;
    const t = o * 6, f = k * 3;
    W[f] = tints[t]; W[f + 1] = tints[t + 1]; W[f + 2] = tints[t + 2];
    if (solid[k] !== 0) { F[f] = tints[t + 3]; F[f + 1] = tints[t + 4]; F[f + 2] = tints[t + 5]; }
  }
}

function cover(s: Stroke, r: number, gx: number, gz: number, min: number, max: number): Int32Array {
  const { ax, az, bx, bz } = s;
  const dx = bx - ax, dz = bz - az, len2 = dx * dx + dz * dz || 1e-6, r2 = r * r;
  const u0 = Math.max(min, Math.floor((s.minX - r - gx) / CELL)), u1 = Math.min(max, Math.floor((s.maxX + r - gx) / CELL));
  const v0 = Math.max(min, Math.floor((s.minZ - r - gz) / CELL)), v1 = Math.min(max, Math.floor((s.maxZ + r - gz) / CELL));
  const reach = Math.abs(dz) > 1e-3 ? r * Math.sqrt(len2 / (dz * dz)) + CELL : Infinity, slope = dx / dz;
  const out: number[] = [];
  for (let j = v0; j <= v1; j++) {
    const pz = gz + (j + 0.5) * CELL - az;
    let a = u0, b = u1;
    if (reach < Infinity) {
      const mid = ax + pz * slope - gx;
      a = Math.max(u0, Math.floor((mid - reach) / CELL)); b = Math.min(u1, Math.floor((mid + reach) / CELL));
    }
    let first = NaN, last = NaN;
    for (let i = a; i <= b; i++) {
      const px = gx + (i + 0.5) * CELL - ax;
      const t = Math.min(1, Math.max(0, (px * dx + pz * dz) / len2)), ex = px - dx * t, ez = pz - dz * t;
      if (ex * ex + ez * ez <= r2) {
        if (i === last + 1) last = i;
        else { if (!Number.isNaN(first)) out.push(j, first, last + 1); first = last = i; }
      }
    }
    if (!Number.isNaN(first)) out.push(j, first, last + 1);
  }
  return Int32Array.from(out);
}

function lay(F: Float32Array, R: Int32Array, ci: number, cj: number, c: RGB) {
  const r = c[0], g = c[1], b = c[2];
  for (let o = 0; o < R.length; o += 3) {
    const j = R[o] - cj;
    if (j < 0 || j >= WIDE) continue;
    const a = Math.max(0, R[o + 1] - ci), e = Math.min(WIDE, R[o + 2] - ci);
    for (let k = (j * WIDE + a) * 3, end = (j * WIDE + e) * 3; k < end; k += 3) { F[k] = r; F[k + 1] = g; F[k + 2] = b; }
  }
}
