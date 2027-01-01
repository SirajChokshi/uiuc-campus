import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { packLayers } from './slim/surfaces.ts';
import type { Quality } from '../../core/types.ts';
import type { MaterialsService } from '../materials/api.ts';
import { LAYERS, SLAB } from './surfaces.ts';
import type { Bounds } from '../../core/data.ts';
import { TILE } from './build-chunk.ts';
import { freeAfterUpload } from './gpu-only.ts';
import { packGround, readGround } from './hillclimb/ldworld-pack.ts';
import { CHUNK, hash2 } from './util.ts';
import { markSoftLayers } from './rendering/soft-ground.ts';

type N = any;
const T = TSL as N;

const RES: Record<Quality, number> = { low: 256, medium: 512, high: 512, ultra: 1024 };

const toLin = (v: number) => Math.pow(v / 255, 2.2), toS = (v: number) => Math.min(255, Math.pow(Math.max(0, v), 1 / 2.2) * 255);
const lut = Float32Array.from({ length: 256 }, (_, i) => toLin(i)), same = Float32Array.from({ length: 256 }, (_, i) => i);
const back = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(toS(i / 4096)));

function read(t: THREE.Texture | null | undefined, n: number, srgb = false): Uint8Array | null {
  const img = t?.image as { data?: ArrayLike<number>; width: number; height: number } | undefined;
  if (!img || !img.width) return null;
  const out = new Uint8Array(n * n * 4).fill(255);
  if (img.data) {
    const w = img.width, h = img.height, d = img.data, ch = d.length / (w * h);
    if (ch < 3 || !(d instanceof Uint8Array || d instanceof Uint8ClampedArray)) return null;
    if (w === n && h === n && ch === 4) { out.set(d); return out; }
    return readGround(d, w, h, ch, n, out, srgb);
  }
  try {
    const cv = document.createElement('canvas'); cv.width = cv.height = n;
    const g = cv.getContext('2d', { willReadFrequently: true })!;
    g.translate(0, n); g.scale(1, -1);
    g.drawImage(img as unknown as CanvasImageSource, 0, 0, n, n);
    out.set(g.getImageData(0, 0, n, n).data);
    return out;
  } catch { return null; }
}

function tileNoise(n: number) {
  const d = new Uint8Array(n * n * 4);
  const vn = (x: number, y: number, p: number, s: number) => {
    const fx = (x / n) * p, fy = (y / n) * p, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    const h = (q: number, r: number) => hash2(q % p, r % p, s);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    const v = vn(x, y, 4, c) * 0.5 + vn(x, y, 8, c + 9) * 0.3 + vn(x, y, 16, c + 19) * 0.2;
    d[(y * n + x) * 4 + c] = Math.max(0, Math.min(255, (v - 0.5) * 2.2 * 255 + 128));
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

function jointAt(d: Uint8Array, n: number, c: number) {
  const half = n >> 1, col = new Float64Array(half);
  for (let y = 0; y < n; y += 2) for (let x = 0; x < n; x++) col[x % half] += d[(y * n + x) * 4 + c];
  let at = 0, best = Infinity;
  for (let x = 0; x < half; x++) { const v = col[(x + half - 1) % half] + col[x]; if (v < best) { best = v; at = x; } }
  return at;
}
function roll(d: Uint8Array, at: number, n: number, by: number) {
  if (!by) return;
  for (let y = at, end = at + n * n * 4; y < end; y += n * 4) { const head = d.slice(y, y + by * 4); d.copyWithin(y, y + by * 4, y + n * 4); d.set(head, y + (n - by) * 4); }
}

const LOOSE = new Set(['grass', 'asphalt', 'concrete', 'gravel', 'dirt', 'mulch', 'sand', 'turf', 'court', 'track']);

const MODE: Record<string, {
  recolor?: number; vary?: number; flat?: boolean; metal?: number; glow?: number;
  own?: string;
}> = {
  grass: { vary: 1 }, asphalt: { vary: 0.8 }, concrete: { vary: 0.5 }, sidewalk: { vary: 0.5 }, pavers: { vary: 0.5 }, pavers_grey: { recolor: 0x948e84, vary: 0.5 }, gravel: { vary: 0.7 }, dirt: { vary: 0.9 },
  mulch: { vary: 0.6 }, sand: { vary: 0.5 }, turf: { own: 'artificial_turf', recolor: 0x4c6a34, vary: 0.3 }, track: { own: 'track', recolor: 0xb4b4b4, vary: 0.25 }, cast: { own: 'cast_stone', vary: 0.3 },
  court: { recolor: 0xb4b4b4, vary: 0.25 }, crops: { recolor: 0x7a7444, vary: 1 },
  wood: { vary: 0.2 }, brick: { vary: 0.3 }, stone: { vary: 0.3 }, paint: { recolor: 0xd8d8d8, vary: 0.6 },
  solid: { flat: true }, metal: { flat: true, metal: 0.6 }, glow: { flat: true, glow: 1 }, glow_always: { flat: true, glow: 2 },
};

export interface WorldMaterials { far: THREE.Material; farWater: THREE.Material; cover: (i: number, j: number, on: boolean) => void; ground: THREE.Material; solid: THREE.Material; horizon: THREE.Material; water: THREE.Material; night: { value: number };   plain: { tex: THREE.Texture; params: THREE.Vector4[] } | null }

export const unpackRelief = (t: N): N => T.vec4(T.sRGBTransferOETF(t.rgb), t.a);

export function makeMaterials(lib: MaterialsService, q: Quality, aniso: number, bounds: Bounds): WorldMaterials {
  const n = RES[q] ?? 512, count = LAYERS.length, px = n * n * 4;
  const joined = q !== 'low', AB = new Uint8Array(joined ? px * count * 2 : 0);
  const A = joined ? AB.subarray(0, px * count) : new Uint8Array(px * count), B = joined ? AB.subarray(px * count) : new Uint8Array(px * count);
  const params: THREE.Vector4[] = [], params2: THREE.Vector4[] = [];
  const cache = new Map<string, { a: Uint8Array | null; nm: Uint8Array | null; o: Uint8Array | null; mean: number; ao: number; tile: [number, number]; col: THREE.Color; rough: number }>();
  for (const [li, l] of LAYERS.entries()) {
    let mode = MODE[l.id] ?? {}, key: string = l.key;
    const own = mode.own ? lib.info?.(mode.own) : undefined;
    if (own?.asset && own.key === l.key && own.asset !== lib.info(l.key).asset) {
      key = mode.own!;
      if (l.id !== 'track') mode = { vary: mode.vary };
    }
    let src = cache.get(key);
    if (!src) {
      const m = lib.get(key), info = lib.info?.(key);
      const a = read(m.map, n, true), nm = read(m.normalMap, n), o = read(m.roughnessMap, n);
      let mean = 0;
      if (a) { for (let i = 0; i < px; i += 16) mean += lut[a[i]] * 0.3 + lut[a[i + 1]] * 0.6 + lut[a[i + 2]] * 0.1; mean /= px / 16; }
      let ao = 0;
      if (o) { for (let i = 0; i < px; i += 16) ao += o[i]; ao /= (px / 16) * 255; }
      src = { a, nm, o, mean: Math.max(mean, 0.01), ao: Math.max(ao, 0.2), tile: info?.tileSize ?? [l.tile, l.tile], col: info?.color ?? m.color, rough: m.roughness };
      cache.set(key, src);
    }
    const base = li * px;
    const target = new THREE.Color(mode.recolor ?? (src.a ? 0xffffff : l.color));
    const tr = [target.r, target.g, target.b];
    let rawR = 0;
    if (src.o) { for (let i = 0; i < px; i += 64) rawR += src.o[i + 1]; rawR /= (px / 64) * 255; }
    const rk = rawR > 0.02 ? (mode.recolor ? l.rough : src.rough) / rawR : 1;
    packGround(A, B, base, n, src, l, key, mode, tr, rk);
    let tile = l.id === 'crops' ? [6, 6] : src.tile;
    if (l.id === 'sidewalk' && src.a) {
      const by = src.o ? jointAt(src.o, n, 3) : jointAt(src.a, n, 1);
      roll(A, base, n, by); roll(B, base, n, by);
      tile = [2 * SLAB, 2 * SLAB];
    }
    params.push(new THREE.Vector4(1 / tile[0], 1 / tile[1], mode.vary ?? 0, mode.metal ?? 0));
    params2.push(new THREE.Vector4(mode.glow === 1 ? 1 : 0, mode.glow === 2 ? 1 : 0, l.id === 'grass' ? 1 : 0, LOOSE.has(l.id) ? 1 : 0));
  }
  const arr = (d: Uint8Array, srgb: boolean) => {
    const t = new THREE.DataArrayTexture(d, n, n, d.length / px);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true;
    t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return packLayers(freeAfterUpload(t), joined ? count : srgb ? Infinity : 0);
  };
  const texA = arr(joined ? AB : A, true), texB = joined ? texA : arr(B, false), macro = tileNoise(256);
  const P = T.uniformArray(params, 'vec4'), P2 = T.uniformArray(params2, 'vec4');
  const night = T.uniform(0);

  const attr = T.attribute('wcol', 'vec4');
  const code = T.floor(attr.a.mul(255).add(0.5));
  const layer = T.floor(code.div(8).add(0.01)), bias = code.sub(layer.mul(8));
  const par = T.varying(P.element(T.int(layer))), par2 = T.varying(P2.element(T.int(layer)));
  const vLayer = T.int(T.floor(T.varying(layer).add(0.5)));
  const st = T.uv().mul(par.xy);
  const w = T.positionWorld.xz;
  const m1 = T.texture(macro, w.div(97)), m2 = T.texture(macro, T.vec2(w.x.mul(0.8).sub(w.y.mul(0.6)), w.x.mul(0.6).add(w.y.mul(0.8))).div(17.3));
  const sample = (tex: THREE.Texture, at: N, l: N = vLayer) => T.texture(tex, at).depth(l);
  const shuffle = q !== 'low';
  const k = m2.g.mul(5).add(m1.b.mul(6)), band = T.floor(k), seam = T.smoothstep(0.35, 0.65, T.fract(k));
  const dx = st.dFdx(), dy = st.dFdy(), shift = (i: N) => st.add(T.sin(T.vec2(3.1, 7.3).mul(i)).mul(par2.w));
  const sa = shift(band), sb = shift(band.add(1));
  const both = (tex: THREE.Texture, data = false) => {
    if (!shuffle) return sample(tex, st);
    return T.Fn(() => {
      const at = data ? vLayer.add(count).toVar() : vLayer;
      const gx = dx.toVar(), gy = dy.toVar(), ub = sb.toVar(), wt = T.select(par2.w.greaterThan(0.5), seam, 0).toVar();
      const out = sample(tex, sa, at).grad(gx, gy).toVar();
      T.If(wt.greaterThan(0), () => { out.assign(T.mix(out, sample(tex, ub, at).grad(gx, gy), wt)); });
      return data ? unpackRelief(out) : out;
    })();
  };
  const a = both(texA), b = both(texB, joined);
  const vary = m1.r.sub(0.5).mul(0.26).add(m2.g.sub(0.5).mul(0.16)).mul(par.z).add(1);
  const dry = T.mix(T.vec3(1), T.vec3(1.12, 1.02, 0.86), T.smoothstep(0.5, 0.9, m1.g.add(m2.b.sub(0.5).mul(0.4))).mul(par2.z));
  const tint = attr.rgb.mul(255 / 128);
  const col = a.rgb.mul(tint).mul(vary).mul(dry).mul(a.a.mul(0.5).add(0.5));
  const nxy = b.rg.mul(2).sub(1);
  const nrm = T.normalMap(T.vec3(b.rg, T.sqrt(T.max(T.float(1).sub(T.dot(nxy, nxy)), 0)).mul(0.5).add(0.5)), T.vec2(1, 1));

  const make = () => {
    const m = new THREE.MeshStandardNodeMaterial();
    m.colorNode = T.clamp(col, 0, 1);
    m.roughnessNode = T.clamp(b.b.add(m2.r.sub(0.5).mul(0.12).mul(par.z)), 0.05, 1);
    m.metalnessNode = par.w;
    m.normalNode = nrm;
    return m;
  };
  const ground = make();
  ground.name = 'world.ground';
  markSoftLayers(ground);
  const mv = T.modelViewMatrix.mul(T.vec4(T.positionLocal, 1)).xyz;
  const d = T.length(mv);
  const pull = T.min(bias.mul(T.float(0.004).add(d.mul(0.0006)).add(T.max(d.sub(300), 0).mul(0.004))), d.mul(0.2));
  const clip = T.cameraProjectionMatrix.mul(T.vec4(mv.mul(T.float(1).sub(pull.div(T.max(d, 0.01)))), 1));
  ground.vertexNode = clip;

  const solid = make();
  solid.name = 'world.solid';
  solid.emissiveNode = tint.mul(par2.x.mul(night).mul(6).add(par2.y.mul(night.mul(4).add(1.5))));

  const horizon = new THREE.MeshStandardNodeMaterial();
  horizon.name = 'world.horizon';
  const cell = T.floor(w.div(T.vec2(800, 400)));
  const hsh = T.fract(T.sin(T.dot(cell, T.vec2(12.9898, 78.233))).mul(43758.5453));
  const grass = new THREE.Color().copy(cache.get('grass')!.col);
  const g0 = T.vec3(grass.r, grass.g, grass.b);
  const field = T.mix(T.mix(g0.mul(T.vec3(0.8, 0.95, 0.7)), T.vec3(0.2, 0.16, 0.08), T.step(0.55, hsh)), T.vec3(0.11, 0.085, 0.06), T.step(0.82, hsh));
  const f = T.fract(w.div(1600)), edge = T.min(T.min(f.x, f.x.oneMinus()), T.min(f.y, f.y.oneMinus())).mul(1600);
  const away = T.smoothstep(0.0, 1.0, T.attribute('uv', 'vec2').x);
  horizon.colorNode = T.mix(T.mix(g0, field, away), T.vec3(0.12), T.step(edge, 5).mul(away)).mul(vary.mul(0.5).add(m2.g.mul(0.3)).add(0.35));
  horizon.roughness = 0.95;

  const mkWater = () => { const w = lib.clone('water'); w.userData.weather = false; w.normalScale.set(0.6, 0.6); return w; };
  const water = mkWater();

  const i0 = Math.floor(bounds.minX / CHUNK), j0 = Math.floor(bounds.minZ / CHUNK);
  const cw = Math.floor((bounds.maxX - 1) / CHUNK) - i0 + 1, chh = Math.floor((bounds.maxZ - 1) / CHUNK) - j0 + 1;
  const mask = new Uint8Array(cw * chh * 4), maskTex = new THREE.DataTexture(mask, cw, chh);
  maskTex.needsUpdate = true;
  const cover = (i: number, j: number, on: boolean) => { mask[((j - j0) * cw + i - i0) * 4] = on ? 255 : 0; maskTex.needsUpdate = true; };
  const c = T.attribute('wcell', 'float'), row = T.floor(c.div(TILE).add(0.01)), colm = c.sub(row.mul(TILE));
  const org = T.modelWorldMatrix.mul(T.vec4(0, 0, 0, 1)).xz.div(CHUNK).add(0.5);
  const hidden = T.texture(maskTex, T.vec2(colm.add(org.x).sub(i0).div(cw), row.add(org.y).sub(j0).div(chh))).level(0).r.greaterThan(0.5);
  const hide = (v: N) => T.select(hidden, T.vec4(2, 2, 2, 1), v);
  const far = make(); far.name = 'world.far'; markSoftLayers(far); far.vertexNode = hide(clip);
  const farWater = mkWater();
  farWater.vertexNode = hide(T.cameraProjectionMatrix.mul(T.vec4(mv, 1)));
  return { far, farWater, cover, ground, solid, horizon, water, night, plain: joined ? { tex: texA, params } : null };
}
