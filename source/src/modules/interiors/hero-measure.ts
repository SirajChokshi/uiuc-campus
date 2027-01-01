import { Unpacker, type Flat, type Indices, type Series, type Shape } from './hero-arrays.ts';
import type { Rect } from './geom.ts';
import { FloorLight, Plan2, TARGET, calibrate, lum, type FieldData, type FieldRoom, type GatheredData, type RGB } from './hero-daylight.ts';
import { refile, type RefileSpec } from './hero-refile.ts';
import type { HeroWindow } from './hero-spec.ts';

export interface Texels { px: Uint8ClampedArray; w: number; h: number; lut: Float32Array }
export interface LayerRef { map: number; v: number; k: number;   each: boolean }
export interface PartRef extends Shape { l: number; at: Float64Array; copies: number[]; lamps: LayerRef; day: LayerRef | null }
export interface FloorRef { y: number; low: number; h: number; rooms: FieldRoom[]; windows: HeroWindow[]; estimate: boolean }
export interface LightJob {
  box: Rect; exp: number; day: boolean; stride: number; layers: { normalize: boolean; day: number; lamps: number };
  floors: FloorRef[]; parts: PartRef[]; maps: Texels[]; series: Series[]; index: Indices[];
    refile?: RefileSpec;
    gather?: boolean;
}
export interface LightOut { floors: FieldData[]; gain: { lamps: number; day: number }[]; gathered?: GatheredData[] }

export const planOf = (box: Rect, floors: number) => new Plan2(box, Math.max(4000, Math.min(20000, 80000 / floors)));

const S = 12;
interface Layer { map: Texels | null; v: Flat; k: number; copy: number }
type Sink = (buf: Float64Array, end: number) => void;

const PS = new Float64Array(300), PU = new Float64Array(300);
for (let j = 0; j < 300; j++) { let s = (j * 0.7548777 + 0.5) % 1, u = (j * 0.5698403 + 0.5) % 1; if (s + u > 1) { s = 1 - s; u = 1 - u; } PS[j] = s; PU[j] = u; }

class Samples {
  a = new Float64Array(S * 4096); n = 0; sink: Sink | null;
  constructor(sink: Sink | null) { this.sink = sink; }
  flush() { if (this.sink && this.n) { this.sink(this.a, this.n); this.n = 0; } }
  more(extra: number) {
    if (this.sink) { this.flush(); return this.a; }
    const b = new Float64Array(Math.max(this.a.length * 2, this.n + extra * S));
    b.set(this.a.subarray(0, this.n));
    return (this.a = b);
  }
}

function read(L: Layer, a: number, b: number, c: number, r: number, s: number, t: number, o: Float64Array, at: number) {
  const V = L.v, m = L.map;
  if (m) {
    const p = a * 2, q = b * 2, d = c * 2, w = m.w, h = m.h;
    const u = V[p] * r + V[q] * s + V[d] * t, v = V[p + 1] * r + V[q + 1] * s + V[d + 1] * t;
    const i = (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))) * 4;
    o[at] = m.lut[m.px[i]]; o[at + 1] = m.lut[m.px[i + 1]]; o[at + 2] = m.lut[m.px[i + 2]];
    return;
  }
  const k = L.k;
  if (L.copy >= 0) { const p = L.copy * 3; o[at] = V[p] * k; o[at + 1] = V[p + 1] * k; o[at + 2] = V[p + 2] * k; return; }
  const p = a * 3, q = b * 3, d = c * 3;
  o[at] = (V[p] * r + V[q] * s + V[d] * t) * k; o[at + 1] = (V[p + 1] * r + V[q + 1] * s + V[d + 1] * t) * k; o[at + 2] = (V[p + 2] * r + V[q + 2] * s + V[d + 2] * t) * k;
}

function measure(out: Samples, P: Flat, ix: Indices, e: Float64Array, m: number, stride: number, spread: number, fixed: number, floors: FloorLight[], rl: Layer, rd: Layer | null) {
  const T = ix.length / 3;
  const e0 = e[m], e1 = e[m + 1], e2 = e[m + 2], e3 = e[m + 3], e4 = e[m + 4], e5 = e[m + 5], e6 = e[m + 6], e7 = e[m + 7], e8 = e[m + 8], e9 = e[m + 9], e10 = e[m + 10], e11 = e[m + 11], e12 = e[m + 12], e13 = e[m + 13], e14 = e[m + 14], e15 = e[m + 15];
  const affine = e3 === 0 && e7 === 0 && e11 === 0 && e15 === 1 && Math.abs(e12) + Math.abs(e13) + Math.abs(e14) < 1e5;
  const most = e0 * e0 + e1 * e1 + e2 * e2 + e4 * e4 + e5 * e5 + e6 * e6 + e8 * e8 + e9 * e9 + e10 * e10, least = affine && most > 0 ? (0.98 / most) ** 2 : 0;
  let buf = out.a, o = out.n, left = 0;
  for (let t = 0; t < T; t++) {
    const skip = left !== 0;
    if (++left === stride) left = 0;
    const i = t * 3, a = ix[i], q = ix[i + 1], c = ix[i + 2], p0 = a * 3, p1 = q * 3, p2 = c * 3;
    const x0 = P[p0], y0 = P[p0 + 1], z0 = P[p0 + 2], x1 = P[p1], y1 = P[p1 + 1], z1 = P[p1 + 2], x2 = P[p2], y2 = P[p2 + 1], z2 = P[p2 + 2];
    if (skip) {
      const ux = x2 - x1, uy = y2 - y1, uz = z2 - z1, vx = x0 - x1, vy = y0 - y1, vz = z0 - z1;
      const cx = uy * vz - uz * vy, cy = uz * vx - ux * vz, cz = ux * vy - uy * vx;
      if (cx * cx + cy * cy + cz * cz < least) continue;
    }
    let w0 = 1, w1 = 1, w2 = 1;
    if (!affine) { w0 = 1 / (e3 * x0 + e7 * y0 + e11 * z0 + e15); w1 = 1 / (e3 * x1 + e7 * y1 + e11 * z1 + e15); w2 = 1 / (e3 * x2 + e7 * y2 + e11 * z2 + e15); }
    const ax = (e0 * x0 + e4 * y0 + e8 * z0 + e12) * w0, ay = (e1 * x0 + e5 * y0 + e9 * z0 + e13) * w0, az = (e2 * x0 + e6 * y0 + e10 * z0 + e14) * w0;
    const bx = (e0 * x1 + e4 * y1 + e8 * z1 + e12) * w1, by = (e1 * x1 + e5 * y1 + e9 * z1 + e13) * w1, bz = (e2 * x1 + e6 * y1 + e10 * z1 + e14) * w1;
    const cx = (e0 * x2 + e4 * y2 + e8 * z2 + e12) * w2, cy = (e1 * x2 + e5 * y2 + e9 * z2 + e13) * w2, cz = (e2 * x2 + e6 * y2 + e10 * z2 + e14) * w2;
    const ux = cx - bx, uy = cy - by, uz = cz - bz, vx = ax - bx, vy = ay - by, vz = az - bz;
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    const len = Math.sqrt(nx * nx + ny * ny + nz * nz), area = len / 2;
    if (area < 1e-6 || (skip && area < 0.5)) continue;
    const inv = 1 / (len || 1);
    nx *= inv; ny *= inv; nz *= inv;
    const n = Math.max(1, Math.min(300, Math.round(area / spread))), w = (area * (area < 0.5 ? stride : 1)) / n;
    if (o + n * S > buf.length) { out.n = o; buf = out.more(n); o = out.n; }
    for (let j = 0; j < n; j++, o += S) {
      const s = n === 1 ? 1 / 3 : PS[j], u = n === 1 ? 1 / 3 : PU[j];
      const r = 1 - s - u, y = ay * r + by * s + cy * u + ny * 0.1;
      let f = fixed;
      if (f < 0) { f = 0; while (f + 1 < floors.length && y > floors[f + 1].base) f++; }
      buf[o] = f; buf[o + 1] = ax * r + bx * s + cx * u + nx * 0.3; buf[o + 2] = y; buf[o + 3] = az * r + bz * s + cz * u + nz * 0.3; buf[o + 4] = w;
      read(rl, a, q, c, r, s, u, buf, o + 5);
      if (rd) read(rd, a, q, c, r, s, u, buf, o + 8); else buf[o + 8] = buf[o + 9] = buf[o + 10] = 0;
      buf[o + 11] = ny;
    }
  }
  out.n = o;
}

export function measureLight(J: LightJob): LightOut {
  const { floors, gain } = gatherLight(J), L = J.floors, exp = J.exp;
  const settle = (f: FloorLight, i: number) => {
    f.finish(L[i].windows, L[i].estimate);
    if (L[i].estimate) for (let k = 0; k < f.day.length; k++) f.day[k] *= gain[i].day * exp * 0.6;
    return f.data();
  };
  if (J.gather) return { floors: [], gain, gathered: floors.map((f, i) => ({ ...f.samples(), alone: settle(f.pooled(f.measured ? [f] : []), i) })) };
  return { floors: floors.map(settle), gain };
}

export function gatherLight(J: LightJob) {
  const L = J.floors, G = planOf(J.box, L.length), U = new Unpacker(J.series, J.index), { exp, day: hasDay, layers } = J;
  const floors = L.map((l) => new FloorLight(G, Math.min(l.low, l.y) - 0.3, l.rooms));
  let gain = L.map(() => ({ lamps: layers.lamps, day: layers.day }));
  const low = L.map((l) => l.low - l.y - 0.5), high = L.map((l) => Math.max(2.6, Math.min(l.h, 6)));
  const cl: RGB = [0, 0, 0], cd: RGB = [0, 0, 0];
  const sink = (): Sink => {
    const kl = gain.map((g) => g.lamps * exp), kd = gain.map((g) => g.day * exp);
    return (buf, end) => {
      for (let i = 0; i < end; i += S) {
        const f = buf[i], up = buf[i + 2] - L[f].y;
        if (up < low[f] || up > high[f]) continue;
        const a = kl[f], d = kd[f];
        cl[0] = buf[i + 5] * a; cl[1] = buf[i + 6] * a; cl[2] = buf[i + 7] * a;
        if (hasDay) { cd[0] = buf[i + 8] * d; cd[1] = buf[i + 9] * d; cd[2] = buf[i + 10] * d; }
        floors[f].add(buf[i + 1], buf[i + 3], buf[i + 4] * (buf[i + 11] < -0.5 ? 0.3 : 1), cl, hasDay ? cd : null);
      }
    };
  };

  const move = (buf: Float64Array, counted?: Float64Array) => {
    if (J.refile) refile(buf, S, J.refile, floors, counted).forEach((f, t) => { if (f >= 0) gain[t] = { ...gain[f] }; });
  };
  const own = new Float64Array(L.length), stray: number[] = [];
  const stream = (): Sink => {
    const put = sink();
    if (!J.refile) return put;
    return (buf, end) => {
      for (let i = 0; i < end; i += S) {
        const f = buf[i], up = buf[i + 2] - L[f].y;
        if (up < low[f] || up > high[f]) for (let k = 0; k < S; k++) stray.push(buf[i + k]);
        else if (G.at(buf[i + 1], buf[i + 3]) >= 0) own[f] += buf[i + 4];
      }
      put(buf, end);
    };
  };
  const got = new Samples(layers.normalize ? null : stream()), spread = G.cell * G.cell * 2;
  const layer = (r: LayerRef, copy: number): Layer => ({ map: r.map >= 0 ? J.maps[r.map] : null, v: U.f(r.v), k: r.k, copy: r.each ? copy : -1 });
  for (const p of J.parts) {
    const P = U.f(p.p), ix = U.i(p);
    p.copies.forEach((copy, n) => measure(got, P, ix, p.at, n * 16, J.stride, spread, p.l, floors, layer(p.lamps, copy), p.day && layer(p.day, copy)));
  }
  if (layers.normalize) {
    const buf = got.a, end = got.n, ql = L.map(() => [] as [number, number][]), qd = L.map(() => [] as [number, number][]);
    for (let i = 0; i < end; i += S) {
      const f = floors[buf[i]], k = G.at(buf[i + 1], buf[i + 3]);
      if (k < 0 || f.room[k] < 0) continue;
      ql[buf[i]].push([lum(buf.subarray(i + 5, i + 8)), buf[i + 4]]);
      qd[buf[i]].push([lum(buf.subarray(i + 8, i + 11)), buf[i + 4]]);
    }
    gain = L.map((_, i) => ({ lamps: calibrate(ql[i], 0.6, TARGET.lamps) * layers.lamps, day: calibrate(qd[i], 0.85, TARGET.day) * layers.day }));
    move(buf.subarray(0, end));
    sink()(buf, end);
  } else {
    got.flush();
    if (stray.length) { const buf = Float64Array.from(stray); move(buf, own); sink()(buf, buf.length); }
  }

  return { floors, gain, G };
}
