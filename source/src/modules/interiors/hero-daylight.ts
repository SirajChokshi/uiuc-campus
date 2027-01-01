
import type { Polygon } from '../../core/data.ts';
import { PRESETS, smooth, type WeatherParams } from '../render/weather.ts';
import type { Weather } from '../render/api.ts';
import { clamp, inPoly, rectOf, type Rect } from './geom.ts';
import type { HeroWindow } from './hero-spec.ts';

export type RGB = [number, number, number];
export const lum = (c: ArrayLike<number>) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const mixc = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const scale = (a: RGB, k: number): RGB => [a[0] * k, a[1] * k, a[2] * k];

type Sky = Pick<WeatherParams, 'cover' | 'gloom' | 'sun' | 'fog'>;
export const skyOf = (w: Weather | undefined): Sky => PRESETS[w ?? 'clear'] ?? PRESETS.clear;

const GLOW: RGB = [0.022, 0.026, 0.036];

export function daylight(y: number, w: Sky, shared?: { r: number; g: number; b: number }): { day: RGB; sun: number } {
  const sun = smooth(-0.01, 0.06, y) * smooth(0.15, 0.55, w.sun);
  if (shared) return { day: [shared.r + GLOW[0], shared.g + GLOW[1], shared.b + GLOW[2]], sun };
  const level = smooth(-0.2, 0.12, y) * lerp(0.62, 1, smooth(0.05, 0.5, y));
  const dull = lerp(1, 0.55, w.gloom) * lerp(1, 0.88, smooth(0.004, 0.02, w.fog));
  const warm = smooth(0.45, 0.08, y) * smooth(-0.04, 0.06, y) * w.sun * (1 - smooth(0.7, 1, w.cover));
  const dusk = smooth(0.06, -0.1, y);
  let tint = mixc([1, 1, 1], [1.16, 0.98, 0.78], warm * 0.6);
  tint = mixc(tint, [0.8, 0.96, 1.3], dusk);
  tint = scale(tint, (level * dull) / lum(tint));
  return { day: [tint[0] + GLOW[0], tint[1] + GLOW[1], tint[2] + GLOW[2]], sun };
}

export const TARGET = { lamps: 0.5, day: 0.7 };
export function calibrate(samples: [number, number][], q: number, target: number) {
  const s = samples.filter((e) => e[0] > 0.005 && e[1] > 0).sort((a, b) => a[0] - b[0]);
  const total = s.reduce((t, e) => t + e[1], 0);
  if (!total) return 1;
  let acc = 0;
  for (const [v, w] of s) if ((acc += w) >= total * q) return clamp(target / v, 0.2, 5);
  return 1;
}

export class Plan2 {
  readonly x0: number; readonly z0: number; readonly cell: number; readonly nx: number; readonly nz: number; readonly n: number;
  constructor(b: Rect, cells = 20000) {
    this.x0 = b.x0 - 1.5; this.z0 = b.z0 - 1.5;
    const w = b.x1 - b.x0 + 3, d = b.z1 - b.z0 + 3;
    this.cell = Math.max(0.4, Math.sqrt((w * d) / cells), Math.max(w, d) / 400);
    this.nx = Math.max(1, Math.ceil(w / this.cell)); this.nz = Math.max(1, Math.ceil(d / this.cell)); this.n = this.nx * this.nz;
  }
  x(k: number) { return this.x0 + ((k % this.nx) + 0.5) * this.cell; }
  z(k: number) { return this.z0 + (Math.floor(k / this.nx) + 0.5) * this.cell; }
  at(x: number, z: number) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); return i < 0 || j < 0 || i >= this.nx || j >= this.nz ? -1 : j * this.nx + i; }
  near(x: number, z: number) { return clamp(Math.floor((z - this.z0) / this.cell), 0, this.nz - 1) * this.nx + clamp(Math.floor((x - this.x0) / this.cell), 0, this.nx - 1); }
}

export interface FieldRoom { id: string; poly: Polygon }
export interface FieldData { base: number; lamps: Float32Array; day: Float32Array; flow: Float32Array; room: Int16Array; ids: string[]; measured: boolean }
export interface GatheredData { base: number; room: Int16Array; ids: string[]; measured: boolean; sumL: Float32Array; sumD: Float32Array; alone: FieldData }

export class FloorLight {
  readonly G: Plan2;
  readonly base: number;
  readonly lamps: Float32Array; readonly day: Float32Array;
  readonly flow: Float32Array;
  readonly room: Int16Array;
  private ids: string[];
  private sumL: Float32Array; private sumD: Float32Array;
  measured = false;

  constructor(G: Plan2, base: number, rooms: FieldRoom[], kept?: FieldData) {
    this.G = G; this.base = base;
    if (kept) {
      ({ lamps: this.lamps, day: this.day, flow: this.flow, room: this.room, ids: this.ids, measured: this.measured } = kept);
      this.sumL = this.sumD = new Float32Array(0);
      return;
    }
    this.ids = rooms.map((r) => r.id);
    this.lamps = new Float32Array(G.n * 3); this.day = new Float32Array(G.n * 3); this.flow = new Float32Array(G.n * 2);
    this.sumL = new Float32Array(G.n * 4); this.sumD = new Float32Array(G.n * 4); this.room = new Int16Array(G.n).fill(-1);
    const cuts: number[] = [];
    for (let i = rooms.length - 1; i >= 0; i--) {
      const poly = rooms[i].poly, ring = poly[0], b = rectOf(ring);
      const c0 = Math.max(0, Math.floor((b.x0 - G.x0) / G.cell)), c1 = Math.min(G.nx, Math.ceil((b.x1 - G.x0) / G.cell));
      for (let j = Math.max(0, Math.floor((b.z0 - G.z0) / G.cell)), j1 = Math.min(G.nz, Math.ceil((b.z1 - G.z0) / G.cell)); j < j1; j++) {
        const base = j * G.nx, z = G.z(base);
        cuts.length = 0;
        for (let e = 0, p = ring.length - 1; e < ring.length; p = e++) {
          const A = ring[e], B = ring[p];
          if (A[1] > z !== B[1] > z) cuts.push(((B[0] - A[0]) * (z - A[1])) / (B[1] - A[1]) + A[0]);
        }
        if (!cuts.length) continue;
        for (let c = c0; c < c1; c++) {
          const x = G.x(base + c);
          let hit = 0;
          for (let e = 0; e < cuts.length; e++) if (x < cuts[e]) hit ^= 1;
          if (hit && (poly.length === 1 || inPoly(poly, x, z))) this.room[base + c] = i;
        }
      }
    }
    const room = this.room;
    this.grow(room, 2, 0, (k, q) => { room[k] = room[q]; });
  }

  private grow(has: Int16Array | Uint8Array, passes: number, on: number, take: (k: number, from: number) => void) {
    const { nx, n } = this.G, was = has.slice();
    for (let p = 0; p < passes; p++) {
      if (p) was.set(has);
      let any = false;
      for (let j = 0, k = 0; k < n; j += nx) for (let c = 0; c < nx; c++, k++) {
        if (was[k] >= on) continue;
        const q = c > 0 && was[k - 1] >= on ? k - 1 : c < nx - 1 && was[k + 1] >= on ? k + 1 : k >= nx && was[k - nx] >= on ? k - nx : k + nx < n && was[k + nx] >= on ? k + nx : -1;
        if (q >= 0) { take(k, q); any = true; }
      }
      if (!any) return;
    }
  }

  add(x: number, z: number, w: number, lamps: ArrayLike<number>, day: ArrayLike<number> | null) {
    const k = this.G.at(x, z), o = k * 4, L = this.sumL, D = this.sumD;
    if (k < 0) return;
    this.measured = true;
    L[o] += lamps[0] * w; L[o + 1] += lamps[1] * w; L[o + 2] += lamps[2] * w; L[o + 3] += w;
    if (day) { D[o] += day[0] * w; D[o + 1] += day[1] * w; D[o + 2] += day[2] * w; D[o + 3] += w; }
  }

  get weight() { let w = 0; for (let k = 3; k < this.sumL.length; k += 4) w += this.sumL[k]; return w; }
  pooled(from: FloorLight[]): FloorLight {
    const f: FloorLight = Object.assign(Object.create(FloorLight.prototype), { ...this }, {
      lamps: new Float32Array(this.lamps.length), day: new Float32Array(this.day.length), flow: new Float32Array(this.flow.length),
      sumL: new Float32Array(this.sumL.length), sumD: new Float32Array(this.sumD.length), measured: from.some((o) => o.measured),
    });
    for (const o of from) for (let k = 0; k < f.sumL.length; k++) { f.sumL[k] += o.sumL[k]; f.sumD[k] += o.sumD[k]; }
    return f;
  }

  private spread(sum: Float32Array, out: Float32Array) {
    const G = this.G, n = G.n, nx = G.nx, room = this.room, R = this.ids.length + 1, has = new Uint8Array(n), avg = new Float64Array((R + 1) * 4);
    for (let k = 0; k < n; k++) {
      const o = k * 4, w = sum[o + 3];
      if (w <= 0) continue;
      has[k] = 1;
      const L = (sum[o] * 0.2126 + sum[o + 1] * 0.7152 + sum[o + 2] * 0.0722) / w, cap = L > 2.5 ? 2.5 / L : 1, a = (room[k] + 1) * 4;
      for (let c = 0; c < 3; c++) { const v = (sum[o + c] / w) * cap; out[k * 3 + c] = v; avg[a + c] += v; avg[R * 4 + c] += v; }
      avg[a + 3]++; avg[R * 4 + 3]++;
    }
    const steps = Math.max(2, Math.round(2.4 / G.cell));
    if (avg[R * 4 + 3] > 0) {
      const was = new Uint8Array(n);
      for (let p = 0; p < steps * 2; p++) {
        was.set(has);
        let any = false;
        for (let k = 0; k < n; k++) {
          if (was[k] || room[k] < 0) continue;
          const r = room[k], o = k * 3;
          let m = 0;
          for (let d = 0; d < 4; d++) {
            const q = d === 0 ? k - 1 : d === 1 ? k + 1 : d === 2 ? k - nx : k + nx;
            if (q < 0 || q >= n || !was[q] || room[q] !== r) continue;
            m++; out[o] += out[q * 3]; out[o + 1] += out[q * 3 + 1]; out[o + 2] += out[q * 3 + 2];
          }
          if (m) { out[o] /= m; out[o + 1] /= m; out[o + 2] /= m; has[k] = 1; any = true; }
        }
        if (!any) break;
      }
      for (let k = 0; k < n; k++) {
        const a = (room[k] + 1) * 4;
        if (!has[k] && room[k] >= 0 && avg[a + 3] > 0) { has[k] = 1; for (let c = 0; c < 3; c++) out[k * 3 + c] = avg[a + c] / avg[a + 3]; }
      }
      this.grow(has, 6, 1, (k, q) => { has[k] = 1; out[k * 3] = out[q * 3]; out[k * 3 + 1] = out[q * 3 + 1]; out[k * 3 + 2] = out[q * 3 + 2]; });
    }
    const all = Math.max(1, avg[R * 4 + 3]), r0 = avg[R * 4] / all, r1 = avg[R * 4 + 1] / all, r2 = avg[R * 4 + 2] / all;
    for (let k = 0; k < n; k++) if (!has[k]) { out[k * 3] = r0; out[k * 3 + 1] = r1; out[k * 3 + 2] = r2; }
    if (avg[R * 4 + 3] > 0) this.blur(out, 3, Math.max(1, Math.round(1 / G.cell)));
  }

  private blur(a: Float32Array, C: number, r: number) {
    const { nx, nz, n } = this.G, src = new Float32Array(n * C), room = this.room;
    for (let pass = 0; pass < 2; pass++) {
      const stride = pass ? nx : 1, len = pass ? nz : nx;
      src.set(a);
      for (let j = 0, k = 0; j < nz; j++) for (let c = 0; c < nx; c++, k++) {
        const i = pass ? j : c, id = room[k], end = k + Math.min(r, len - 1 - i) * stride;
        let s0 = 0, s1 = 0, s2 = 0, m = 0;
        for (let q = k - Math.min(r, i) * stride; q <= end; q += stride) {
          if (room[q] !== id) continue;
          const o = q * C;
          s0 += src[o]; s1 += src[o + 1]; if (C === 3) s2 += src[o + 2];
          m++;
        }
        const o = k * C;
        a[o] = s0 / m; a[o + 1] = s1 / m; if (C === 3) a[o + 2] = s2 / m;
      }
    }
  }

  finish(windows: HeroWindow[], estimate: boolean) {
    const G = this.G, n = G.n, weight = new Float32Array(n), est = new Float32Array(n);
    this.spread(this.sumL, this.lamps);
    this.spread(this.sumD, this.day);
    for (const w of windows) {
      const [x, z] = w.at, [fx, fz] = w.n ?? [0, 0];
      let r = this.ids.indexOf(w.room);
      for (let t = 0.3; r < 0 && w.n && t < 2; t += 0.3) { const k = G.at(x + fx * t, z + fz * t); if (k >= 0) r = this.room[k]; }
      const size = Math.min(4, Math.sqrt(w.w * w.h) / 1.6), reach = w.n ? Math.min(16, 5 + w.h * 3) : Math.max(w.w, w.h) / 2 + 4, span = reach + w.w / 2;
      const i0 = Math.max(0, Math.floor((x - span - G.x0) / G.cell)), i1 = Math.min(G.nx - 1, Math.floor((x + span - G.x0) / G.cell)), j1 = Math.min(G.nz - 1, Math.floor((z + span - G.z0) / G.cell));
      for (let j = Math.max(0, Math.floor((z - span - G.z0) / G.cell)); j <= j1; j++)
        for (let i = i0, row = j * G.nx, dz = G.z(row) - z; i <= i1; i++) {
          const k = row + i;
          if (w.n && r >= 0 && this.room[k] !== r) continue;
          const dx = G.x(i) - x;
          if (!w.n) {
            const d = Math.hypot(Math.max(0, Math.abs(dx) - w.w / 2), Math.max(0, Math.abs(dz) - w.h / 2));
            if (d < 4) est[k] += (1 - d / 4) ** 2 * 1.4;
            continue;
          }
          const along = dx * fx + dz * fz;
          if (along < -0.3) continue;
          const across = dx * fz - dz * fx, off = clamp(across, -w.w / 2, w.w / 2), ex = dx - fz * off, ez = dz + fx * off, d = Math.hypot(ex, ez);
          if (d > reach) continue;
          const v = size * (1 - d / reach) ** 2 / (1 + (d * d) / 8) * (0.4 + 0.6 * clamp(along / Math.max(d, 0.1), 0, 1));
          est[k] += v;
          if (d > 1e-3) { this.flow[k * 2] -= (ex / d) * v; this.flow[k * 2 + 1] -= (ez / d) * v; weight[k] += v; }
        }
    }
    if (windows.length) {
      for (let k = 0; k < n; k++) { const f = 1 / Math.max(weight[k], 0.08); this.flow[k * 2] *= f; this.flow[k * 2 + 1] *= f; }
      if (estimate) for (let k = 0; k < n; k++) {
        const v = 1.3 * (1 - Math.exp(-est[k] / 1.1));
        this.day[k * 3] = v * 0.94; this.day[k * 3 + 1] = v; this.day[k * 3 + 2] = v * 1.08;
      }
    } else {
      const L = new Float32Array(n);
      for (let k = 0; k < n; k++) L[k] = this.day[k * 3] * 0.2126 + this.day[k * 3 + 1] * 0.7152 + this.day[k * 3 + 2] * 0.0722;
      for (let k = G.nx; k < n - G.nx; k++) {
        if (k % G.nx === 0 || k % G.nx === G.nx - 1) continue;
        const gx = L[k + 1] - L[k - 1], gz = L[k + G.nx] - L[k - G.nx], f = (1.6 / (2 * G.cell)) / Math.max(L[k], 0.1), g = Math.hypot(gx, gz) * f, s = f * (g > 1 ? 1 / g : 1);
        this.flow[k * 2] = gx * s; this.flow[k * 2 + 1] = gz * s;
      }
    }
    this.blur(this.flow, 2, Math.max(1, Math.round(1 / G.cell)));
  }

  static gathered(G: Plan2, d: GatheredData): FloorLight {
    const f = new FloorLight(G, d.base, [], { base: d.base, room: d.room, ids: d.ids, measured: d.measured, lamps: new Float32Array(G.n * 3), day: new Float32Array(G.n * 3), flow: new Float32Array(G.n * 2) });
    f.sumL = d.sumL; f.sumD = d.sumD;
    return f;
  }
  samples() { const { base, room, ids, measured, sumL, sumD } = this; return { base, room, ids, measured, sumL, sumD }; }

  data(): FieldData { const { base, lamps, day, flow, room, ids, measured } = this; return { base, lamps, day, flow, room, ids, measured }; }

  at(x: number, z: number): { lamps: RGB; day: RGB } {
    const k = this.G.near(x, z) * 3, g = (a: Float32Array): RGB => [a[k], a[k + 1], a[k + 2]];
    return { lamps: g(this.lamps), day: g(this.day) };
  }
}
