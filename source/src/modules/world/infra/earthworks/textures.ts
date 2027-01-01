import * as THREE from 'three/webgpu';
import { dropFinal } from '../../../../core/hillclimb/mem/pix-drop.ts';
import type { AssetEntry, Assets } from '../../../../core/assets.ts';
import type { Quality } from '../../../../core/types.ts';
import type { MaterialsService } from '../../../materials/api.ts';
import { assemble, chain, meanOf, run, type PackJob, type Packed } from '../../realism/ground-pack.ts';
import { SLICES, canCompress, pick, sizeFor } from '../../realism/ground-textures.ts';
import { hash2, rng } from '../../util.ts';
import { after, retryDelay } from '../../../../core/texture-retry.ts';

export type RGB = [number, number, number];
const RETRIES = 4;
type Layered = THREE.CompressedArrayTexture | THREE.DataArrayTexture;
type Px = { data?: Uint8Array; width: number; height: number } | undefined;

function pixels(t: THREE.Texture | null | undefined, n: number): Uint8Array | null {
  const img = t?.image as Px;
  if (!img?.data || img.data.length !== img.width * img.height * 4) return null;
  const w = img.width, h = img.height, out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = (((y * h) / n | 0) * w + ((x * w) / n | 0)) * 4, o = (y * n + x) * 4;
    out[o] = img.data[i]; out[o + 1] = img.data[i + 1]; out[o + 2] = img.data[i + 2]; out[o + 3] = 255;
  }
  return out;
}

export function worldTone(lib: MaterialsService, key: string): RGB {
  const m = lib.get(key);
  const a = (m.map?.image as Px)?.data, o = (m.roughnessMap?.image as Px)?.data;
  if (!a?.length) { const c = lib.info?.(key)?.color ?? m.color; return [c.r * 0.92, c.g * 0.92, c.b * 0.92]; }
  const c = meanOf(a);
  let ao = 1, mean = 1;
  if (o?.length) { ao = 0; for (let i = 0; i < o.length; i += 64) ao += o[i]; mean = ao / (o.length / 64) / 255; ao = Math.max(0.2, mean); }
  const k = 0.5 + 0.5 * Math.min(1, mean / ao);
  return [c[0] * k, c[1] * k, c[2] * k];
}

function flatBlock(r: number, g: number, b: number, a: number) {
  const c = ((r >> 3) << 11) | ((g >> 2) << 5) | (b >> 3), o = new Uint8Array(16);
  o[0] = o[1] = a; o[8] = o[10] = c & 255; o[9] = o[11] = c >> 8;
  return o;
}
const fill = (d: Uint8Array, unit: ArrayLike<number>) => { d.set(unit); for (let k = unit.length; k < d.length; k *= 2) d.copyWithin(k, 0, Math.min(k, d.length - k)); };
const mapsFor = (e: AssetEntry, n: number) => {
  const l = (e.lods ?? []).filter((q) => q.maps?.basecolor && q.resolution).sort((p, q) => p.resolution! - q.resolution!);
  return (l.find((q) => q.resolution! >= n) ?? l[l.length - 1])?.maps ?? e.maps!;
};

export interface Surface {
  ids: string[]; ground: string;
  key: string;
  tone: RGB; match: number;
  tile?: number;
}

export const findScan = (s: Pick<Surface, 'ids' | 'ground'>, assets: Assets, lib: MaterialsService) => {
  const own = s.ids.map((id) => assets.get(id)).find((x) => x?.maps?.basecolor);
  if (own) return { e: own, own: true };
  const spec = SLICES.find((q) => q.id === s.ground), f = spec && pick(spec, assets, lib);
  return f ? { e: f.entry, own: false } : null;
};

export class Stack {
  n: number; A: Layered; B: Layered; bc3: boolean;
  found: ({ e: AssetEntry; own: boolean } | null)[];
  private list: Surface[]; private assets: Assets; private lib: MaterialsService; private r: THREE.WebGPURenderer;
  constructor(r: THREE.WebGPURenderer, q: Quality, aniso: number, assets: Assets, lib: MaterialsService, list: Surface[]) {
    this.r = r; this.list = list; this.assets = assets; this.lib = lib;
    this.found = list.map((s) => findScan(s, assets, lib));
    this.bc3 = this.found.every(Boolean) && canCompress(r);
    const n = (this.n = sizeFor(q, this.bc3)), count = list.length;
    const make = (srgb: boolean) => {
      const px = list.map((s) => { const c = new THREE.Color().setRGB(...s.tone).convertLinearToSRGB(); return srgb ? [c.r * 255, c.g * 255, c.b * 255, 128].map((v) => Math.min(255, v + 4) | 0) : [235, 128, 255, 128]; });
      let t: Layered;
      if (this.bc3) {
        const mips = [];
        for (let s = n; s >= 1; s >>= 1) {
          const len = Math.max(1, s >> 2) ** 2 * 16, data = new Uint8Array(len * count);
          px.forEach(([a, b, c, d], i) => fill(data.subarray(i * len, (i + 1) * len), flatBlock(a, b, c, d)));
          mips.push({ data, width: s, height: s });
        }
        t = new THREE.CompressedArrayTexture(mips, n, n, count, THREE.RGBA_S3TC_DXT5_Format, THREE.UnsignedByteType);
        t.generateMipmaps = false;
      } else {
        const len = n * n * 4, data = new Uint8Array(len * count);
        px.forEach((p, i) => fill(data.subarray(i * len, (i + 1) * len), p));
        t = new THREE.DataArrayTexture(data, n, n, count); t.generateMipmaps = true;
      }
      Object.assign(t, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: aniso });
      if (srgb) t.colorSpace = THREE.SRGBColorSpace;
      t.needsUpdate = true;
      return t;
    };
    this.A = make(true); this.B = make(false);
  }
  private put(i: number, color: Uint8Array[], relief: Uint8Array[]) {
    for (const [t, levels] of [[this.A, color], [this.B, relief]] as const) {
      if (this.bc3) levels.forEach((d, k) => (t.mipmaps[k] as unknown as { data: Uint8Array }).data.set(d, i * d.length));
      else (t.image as { data: Uint8Array }).data.set(levels[0], i * levels[0].length);
      t.addLayerUpdate(i); t.needsUpdate = true;
    }
  }

  async load(got: (i: number, tile: number, mean: RGB) => void) {
    let w: Worker | null = null;
    try { w = new Worker(new URL('../../realism/ground-worker.ts', import.meta.url), { type: 'module' }); } catch {   }
    const pack = (job: PackJob) => (w ? new Promise<Packed>((ok, no) => {
      w!.onmessage = (ev) => (ev.data.err ? no(new Error(ev.data.err)) : ok(ev.data.p));
      w!.onerror = (ev) => { ev.preventDefault(); w?.terminate(); w = null; run(job).then(ok, no); };
      w!.postMessage({ id: 0, job });
    }) : run(job));
    const get = async (p?: string) => { if (!p) return undefined; const r = await this.assets.fetch(p); return r.ok ? r.arrayBuffer() : undefined; };
    const todo = this.list.map((_, i) => ({ i, tries: 0 }));
    for (let k = 0; k < todo.length; k++) {
      const { i, tries } = todo[k], s = this.list[i], f = this.found[i];
      if (tries > (todo[k - 1]?.tries ?? 0)) await new Promise<void>((ok) => { after(retryDelay(tries - 1), ok); });
      try {
        if (f) {
          const m = mapsFor(f.e, this.n), blue = f.e.extra?.orm_blue === 'height';
          const [color, normal, orm, height] = await Promise.all([m.basecolor, m.normal, m.orm, blue ? undefined : m.height].map(get));
          if (!color) throw new Error(`missing ${m.basecolor}`);
          const whole = s.match >= 1;
          const p = await pack({ size: this.n, bc3: this.bc3, color, normal, orm, height, blueHeight: blue, target: whole ? s.tone : undefined, flatten: 0.6 });
          this.put(i, p.color, p.relief);
          got(i, s.tile ?? f.e.scale?.tile_size_m?.[0] ?? 2, p.mean);
        } else {
          const m = this.lib.get(s.key), color = pixels(m.map, this.n);
          if (!color) continue;
          const orm = pixels(m.roughnessMap, this.n);
          const a = assemble(color, pixels(m.normalMap, this.n), orm, null, { size: this.n, blueHeight: false, target: s.tone, flatten: 0.5 }), c = chain(a.A, a.B, this.n, false);
          this.put(i, c.color, c.relief);
          got(i, s.tile ?? this.lib.info?.(s.key)?.tileSize?.[0] ?? 3, a.mean);
        }
      } catch (e) { console.warn('[infra] earthworks', e); if (f && tries < RETRIES) todo.push({ i, tries: tries + 1 }); }
    }
    (w as Worker | null)?.terminate();
    dropFinal(this.r, this.A); dropFinal(this.r, this.B);
  }
}

export async function atlasFrom(assets: Assets, e: AssetEntry, w: number) {
  const r = await assets.fetch(mapsFor(e, w).basecolor);
  if (!r.ok) return null;
  const h = w / 2, bmp = await createImageBitmap(await r.blob(), { resizeWidth: w, resizeHeight: h, resizeQuality: 'high', imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.drawImage(bmp, 0, 0); bmp.close();
  return bleed(new Uint8Array(g.getImageData(0, 0, w, h).data.buffer), w, h);
}

function bleed(d: Uint8Array, w: number, h: number) {
  let r = 0, g = 0, b = 0, c = 0;
  for (let i = 0; i < d.length; i += 36) if (d[i + 3] > 200) { r += d[i]; g += d[i + 1]; b += d[i + 2]; c++; }
  c ||= 1;
  for (let i = 0; i < d.length; i += 4) {
    const a = d[i + 3] / 255;
    if (a > 0.6) continue;
    d[i] = d[i] * a + (r / c) * (1 - a); d[i + 1] = d[i + 1] * a + (g / c) * (1 - a); d[i + 2] = d[i + 2] * a + (b / c) * (1 - a);
  }
  return mipped(d, w, h);
}

function mipped(d: Uint8Array, w: number, h: number) {
  const mips = [{ data: d, width: w, height: h }];
  const cover = (a: Uint8Array, k: number) => { let c = 0, n = 0; for (let i = 3; i < a.length; i += 4 * 7) { n++; if (a[i] * k >= 110) c++; } return c / n; };
  const want = cover(d, 1);
  while (h > 2) {
    const p = mips[mips.length - 1].data, W = w >> 1, H = h >> 1, o = new Uint8Array(W * H * 4);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 4; c++) {
      const i = (y * 2 * w + x * 2) * 4 + c;
      o[(y * W + x) * 4 + c] = (p[i] + p[i + 4] + p[i + w * 4] + p[i + w * 4 + 4]) >> 2;
    }
    w = W; h = H;
    let k = 1;
    for (let s = 0; s < 6 && cover(o, k) < want * 0.92; s++) k *= 1.12;
    if (k > 1) for (let i = 3; i < o.length; i += 4) o[i] = Math.min(255, o[i] * k);
    mips.push({ data: o, width: w, height: h });
  }
  while (w > 1 || h > 1) { w = Math.max(1, w >> 1); h = Math.max(1, h >> 1); mips.push({ data: new Uint8Array(w * h * 4), width: w, height: h }); }
  const t = new THREE.DataTexture(d, mips[0].width, mips[0].height);
  t.mipmaps = mips as unknown as THREE.CompressedTextureMipmap[];
  t.generateMipmaps = false; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export function paintedAtlas(c = 256) {
  const W = c * 4, H = c * 2, cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true })!, R = rng(5);
  const col = (h: number, s: number, l: number) => `hsl(${h},${s}%,${l}%)`;
  for (let k = 0; k < 8; k++) {
    g.save(); g.translate((k % 4) * c, (k >> 2) * c); g.scale(c / 256, c / 256);
    const blade = (x: number, hue: number, len: number) => {
      const u = (x - 128) / 70, bx = x, tx = x + u * 50 + (R() - 0.4) * 30, ty = 252 - len * (0.5 + R() * 0.5) * (1 - Math.abs(u) * 0.4);
      g.strokeStyle = col(hue + R() * 15, 35, 22 + R() * 22); g.lineWidth = 2.5 + R() * 2;
      g.beginPath(); g.moveTo(bx, 254); g.quadraticCurveTo(bx, (254 + ty) / 2, tx, ty); g.stroke();
    };
    const leaf = (x: number, y: number, hue: number, l: number) => { g.fillStyle = col(hue, 35, l); g.beginPath(); g.ellipse(x, y, 9, 5, R() * 3.14, 0, 6.3); g.fill(); };
    if (k < 5) for (let i = 0; i < 130; i++) blade(128 + (R() + R() - 1) * 70, k === 2 ? 38 : 65, k === 1 ? 230 : k > 2 ? 130 : 180);
    if (k === 3 || k === 4) for (let i = 0; i < 6; i++) {
      const tx = 60 + R() * 136, ty = 40 + R() * 70;
      g.strokeStyle = col(70, 30, 25); g.lineWidth = 3; g.beginPath(); g.moveTo(128, 252); g.lineTo(tx, ty); g.stroke();
      for (let j = 2; j < 8; j++) leaf(128 + ((tx - 128) * j) / 8 + (j % 2 ? 8 : -8), 252 + ((ty - 252) * j) / 8, 80, 28);
      g.fillStyle = k === 3 ? '#b8962c' : '#bfbaa8'; for (let j = 0; j < 20; j++) g.fillRect(tx + (R() - 0.5) * 26, ty + (R() - 0.5) * 20, 4, 4);
    }
    if (k >= 5) {
      if (k === 5) { g.strokeStyle = '#4a3c2e'; g.lineWidth = 3; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(128, 252); g.lineTo(50 + i * 26, 120); g.stroke(); } }
      for (let i = 0; i < 500; i++) { const a = R() * 6.28, r = Math.sqrt(R()) * 100, y = 128 + Math.sin(a) * r * (k === 5 ? 0.75 : 1); leaf(128 + Math.cos(a) * r, y, k === 7 && R() < 0.4 ? 30 : 80, 12 + i / 22 - (y - 128) / 10); }
    }
    g.restore();
  }
  const src = g.getImageData(0, 0, W, H).data, d = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) d.set(src.subarray(y * W * 4, (y + 1) * W * 4), (H - 1 - y) * W * 4);
  return bleed(d, W, H);
}
