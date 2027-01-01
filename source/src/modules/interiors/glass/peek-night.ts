
import type { HeroLightmap } from '../api.ts';
import type { Steps } from '../hero-pace.ts';
import { dimmed, lum, type AfterDark, type RGB } from '../int-interiors/after-dark.ts';
import { blank, layout, tileOf, type Pixels, type Use } from './peek-large.ts';

type Dim = Pick<AfterDark, 'keep' | 'tinted'>;

export interface Night {
  map: Pixels;
  gain: number;
  keep: RGB;
  tinted: boolean;
}

export const nightScale = (l: HeroLightmap, files: Record<string, string>) => (l.night?.map && files[l.night.map] ? Math.max(0, l.night.scale ?? l.scale ?? 1) : 0);

export const nightShare = (part: number) => Math.min(0.3, Math.max(0.08, 0.3 * part));

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const ENC = Uint8Array.from({ length: 4096 }, (_, i) => { const x = i / 4095; return Math.round(255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055)); });
const enc = (v: number) => ENC[Math.round(Math.min(1, Math.max(0, v)) * 4095)];

export const fixedMode = (k: number) => 1 + (k - 1) * 0.8;
export const MODE_SCALE = 0.8;

const GAP = 2;

export class NightMap {
  readonly map: Pixels; readonly slots: ReturnType<typeof layout>['slots'];
  readonly back: [number, number]; readonly none: [number, number];
  private top: number; private nx: number; private nz: number; private f: number; private gw: number; private gh: number;
  constructor(uses: Use[], texels: number, nx: number, nz: number) {
    const L = layout(uses, texels);
    this.slots = L.slots; this.top = L.H + GAP; this.nx = nx; this.nz = nz;
    this.f = Math.max(1, Math.ceil(nx / 512));
    this.gw = Math.ceil(nx / this.f); this.gh = Math.ceil(nz / this.f);
    this.map = blank(Math.max(L.W, this.gw + 12), this.top + Math.max(this.gh, 3) + GAP);
    const spot = (x: number): [number, number] => [(x + 0.5) / this.map.w, (this.top + 1.5) / this.map.h];
    this.back = spot(this.gw + 3); this.none = spot(this.gw + 8);
  }
  tile(i: number) { return tileOf(this.slots[i], this.map.w, this.map.h); }
  at(x: number, z: number): [number, number] {
    const u = Math.min(this.gw - 0.5, Math.max(0.5, x / this.f)), v = Math.min(this.gh - 0.5, Math.max(0.5, z / this.f));
    return [u / this.map.w, (this.top + v) / this.map.h];
  }
  read(u: number, v: number): RGB {
    const { w, h, px } = this.map, i = (Math.min(h - 1, Math.max(0, Math.floor(v * h))) * w + Math.min(w - 1, Math.max(0, Math.floor(u * w)))) * 4;
    return [LIN[px[i]], LIN[px[i + 1]], LIN[px[i + 2]]];
  }
  private put(x: number, y: number, c: ArrayLike<number>) {
    const o = (y * this.map.w + x) * 4, px = this.map.px;
    px[o] = enc(c[0]); px[o + 1] = enc(c[1]); px[o + 2] = enc(c[2]); px[o + 3] = 255;
  }
  fill(d: Float32Array, back: ArrayLike<number>) {
    for (let j = 0; j < this.gh; j++) for (let i = 0; i < this.gw; i++) {
      const c = [0, 0, 0];
      let n = 0;
      for (let z = j * this.f; z < Math.min(this.nz, (j + 1) * this.f); z++) for (let x = i * this.f; x < Math.min(this.nx, (i + 1) * this.f); x++, n++) for (let q = 0; q < 3; q++) c[q] += d[(z * this.nx + x) * 3 + q];
      this.put(i, this.top + j, c.map((v) => v / n));
    }
    for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) this.put(this.gw + 2 + x, this.top + y, back);
  }
}

export class NightSamples {
  s: number[] = [];
  add(cell: number, w: number, alb: number, l: ArrayLike<number>, n: ArrayLike<number>) { this.s.push(cell, w, alb, l[0], l[1], l[2], n[0], n[1], n[2]); }
}
const W = 9;

export function settle(S: NightSamples, d: Dim) {
  const c: RGB = [0, 0, 0], s = S.s;
  let day = 0, night = 0;
  for (let i = 0; i < s.length; i += W) {
    const l = [s[i + 3], s[i + 4], s[i + 5]], w = s[i + 1] * s[i + 2];
    dimmed(d, l, 1, c);
    day += lum(l) * w; night += lum([c[0] + s[i + 6], c[1] + s[i + 7], c[2] + s[i + 8]]) * w;
  }
  return day > 0 && night > 0 ? Math.min(2, Math.max(0.6, (day / night) ** 0.6)) : 1;
}

export function* spread(S: NightSamples, cells: number): Steps<{ d: Float32Array; mean: RGB }> {
  const d = new Float32Array(cells * 3), n = new Float32Array(cells), mean: RGB = [0, 0, 0], s = S.s;
  let all = 0;
  for (let i = 0; i < s.length; i += W) {
    const c = s[i], w = s[i + 1];
    for (let j = 0; j < 3; j++) { d[c * 3 + j] += s[i + 6 + j] * w; mean[j] += s[i + 6 + j] * w; }
    n[c] += w; all += w;
  }
  for (let j = 0; j < 3; j++) mean[j] = all ? mean[j] / all : 0;
  yield;
  for (let c = 0; c < cells; c++) for (let j = 0; j < 3; j++) d[c * 3 + j] = n[c] > 0 ? d[c * 3 + j] / n[c] : mean[j];
  return { d, mean };
}
