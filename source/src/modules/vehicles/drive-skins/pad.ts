
import * as THREE from 'three';
import type { Skin } from '../material.ts';
import type { Part } from '../model.ts';
import { ragged } from './prints.ts';


type Any = any;

const STRIDE = 19, UV = 13;
const SLOP = 1e-4;

interface Pad { w: number; h: number; W: number; H: number }
const pads = new WeakMap<object, Pad>();
const stored = new WeakMap<object, Pad>();
const hooked = new WeakSet<object>();

export const isPadded = (source: object) => pads.has(source);
const up4 = (n: number) => Math.ceil(n / 4) * 4;
export const straight = (t: THREE.Texture) => !t.channel && t.matrixAutoUpdate && !t.rotation && !t.offset.x && !t.offset.y && t.repeat.x === 1 && t.repeat.y === 1;
const mapsOf = (s: Skin) => [s.map, s.orm, s.normal].filter((t): t is THREE.Texture => !!t);

export function padOn(r: Any): boolean {
  const be = r?.backend, u = be?.textureUtils, q = be?.device?.queue;
  if (!be?.isWebGPUBackend || !be.device?.features?.has?.('texture-compression-bc')) return false;
  if ([u?.createTexture, u?._copyImageToTexture, q?.copyExternalImageToTexture, be.get].some((f) => typeof f !== 'function')) return false;
  if (hooked.has(u)) return true;
  hooked.add(u);
  const make = u.createTexture, copy = u._copyImageToTexture;
  u.createTexture = function (t: Any, o: Any = {}) {
    const p = pads.get(t.source);
    if (!p || o.width !== p.w || o.height !== p.h) return make.call(this, t, o);
    o.width = p.W; o.height = p.H;
    if (o.levels > 1) o.levels = Math.floor(Math.log2(Math.max(p.W, p.H))) + 1;
    const out = make.call(this, t, o), g = be.get(t).texture;
    if (g) stored.set(g, p);
    return out;
  };
  u._copyImageToTexture = function (img: Any, g: Any, desc: Any, z: number, flip: boolean, pre: boolean, level = 0) {
    const p = stored.get(g);
    if (!p || level) return copy.call(this, img, g, desc, z, flip, pre, level);
    const put = (sx: number, sy: number, x: number, y: number, w: number, h: number) =>
      q.copyExternalImageToTexture({ source: img, origin: [sx, sy] }, { texture: g, origin: [x, y, z], premultipliedAlpha: pre }, [w, h]);
    try {
      put(0, 0, 0, 0, p.w, p.h);
      for (let x = p.w; x < p.W; x++) put(p.w - 1, 0, x, 0, 1, p.h);
      for (let y = p.h; y < p.H; y++) put(0, p.h - 1, 0, y, p.w, 1);
      for (let x = p.w; x < p.W; x++) for (let y = p.h; y < p.H; y++) put(p.w - 1, p.h - 1, x, y, 1, 1);
    } catch (err) { console.warn('[vehicles] cannot upload a texture', err); }
  };
  return true;
}

function verts(g: THREE.BufferGeometry): Float32Array | null {
  const a = g.attributes.uv as THREE.InterleavedBufferAttribute | undefined;
  return a?.isInterleavedBufferAttribute && a.data.stride === STRIDE && a.offset === UV && a.data.array instanceof Float32Array ? a.data.array : null;
}

function fits(lo: number, hi: number, n: number, grown: boolean, wrap: number) {
  if (!grown) return true;
  const edge = wrap === THREE.ClampToEdgeWrapping ? -SLOP : 1 / n;
  return lo >= edge && hi <= 1 - edge;
}

export function padLevel(parts: Part[]): number {
  const groups: { parts: Part[]; maps: Set<THREE.Texture>; sources: Set<object> }[] = [];
  for (const p of parts) {
    if (!p.skin) continue;
    const maps = mapsOf(p.skin), g = { parts: [p], maps: new Set(maps), sources: new Set<object>(maps.map((t) => t.source)) };
    for (let i = groups.length - 1; i >= 0; i--) {
      const o = groups[i];
      if (!maps.some((t) => o.sources.has(t.source))) continue;
      g.parts.push(...o.parts); for (const t of o.maps) g.maps.add(t); for (const s of o.sources) g.sources.add(s);
      groups.splice(i, 1);
    }
    groups.push(g);
  }
  let n = 0;
  for (const g of groups) {
    const maps = [...g.maps], size = maps[0].image as { width: number; height: number } | null;
    if (!size || !ragged(size.width, size.height)) continue;
    const { width: w, height: h } = size, W = up4(w), H = up4(h);
    if (!maps.every((t: Any) => t.image?.width === w && t.image.height === h && !t.flipY && straight(t) && !t.isDataTexture && !t.isCompressedTexture && !t.isCanvasTexture && !t.mipmaps.length)) continue;
    const bufs = g.parts.map((p) => verts(p.geo));
    if (bufs.some((b) => !b)) continue;
    let u0 = Infinity, v0 = Infinity, u1 = -Infinity, v1 = -Infinity;
    for (const b of bufs as Float32Array[]) for (let o = UV; o < b.length; o += STRIDE) {
      const u = b[o], v = b[o + 1];
      if (u < u0) u0 = u; if (u > u1) u1 = u; if (v < v0) v0 = v; if (v > v1) v1 = v;
    }
    if (!maps.every((t) => fits(u0, u1, w, W > w, t.wrapS) && fits(v0, v1, h, H > h, t.wrapT))) continue;
    for (const b of new Set(bufs as Float32Array[])) for (let o = UV; o < b.length; o += STRIDE) { b[o] *= w / W; b[o + 1] *= h / H; }
    for (const s of g.sources) pads.set(s, { w, h, W, H });
    n += g.sources.size;
  }
  return n;
}
