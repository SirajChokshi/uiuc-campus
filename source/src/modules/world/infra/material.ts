import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { packLayers } from '../slim/surfaces.ts';
import type { AssetEntry, Assets } from '../../../core/assets.ts';
import type { Quality } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { freeWhenDone, pixelsIn } from '../gpu-only.ts';
import { packInfra, readInfra } from '../hillclimb/ldworld-pack.ts';
import { splitRelief, type Tap } from '../hillclimb/ldnet-relief.ts';
import { hash2 } from '../util.ts';
import { BALLAST_LAYER, loadBallast } from '../terrainfix/bridges/ballast.ts';
import type { LayerDef } from './layer.ts';

type N = any;
const T = TSL as N;

const RES: Record<Quality, number> = { low: 128, medium: 512, high: 512, ultra: 1024 };
const LUT = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const BACK = Uint8Array.from({ length: 4097 }, (_, i) => Math.round(Math.pow(i / 4096, 1 / 2.2) * 255));
const enc = (v: number) => BACK[Math.round(Math.max(0, Math.min(1, v)) * 4096)];

interface Src { a: Uint8ClampedArray | null; n: Uint8ClampedArray | null; o: Uint8ClampedArray | null; tile: [number, number]; mean: number; orm: boolean}

async function load(assets: Assets, path: string | undefined, n: number): Promise<Uint8ClampedArray | null> {
  if (!path) return null;
  try {
    const r = await assets.fetch(path);
    if (!r.ok) return null;
    const bmp = await createImageBitmap(await r.blob(), { resizeWidth: n, resizeHeight: n, resizeQuality: 'high', imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const g = new OffscreenCanvas(n, n).getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bmp, 0, 0); bmp.close();
    return g.getImageData(0, 0, n, n).data;
  } catch { return null; }
}

function resample(t: THREE.Texture | null | undefined, n: number): Uint8ClampedArray | null {
  const img = t?.image as { data?: Uint8Array; width: number; height: number } | undefined;
  if (!img?.data || img.data.length !== img.width * img.height * 4) return null;
  const out = new Uint8ClampedArray(n * n * 4);
  return readInfra(img.data, img.width, img.height, n, out);
}

function noiseTex(n: number) {
  const d = new Uint8Array(n * n * 4);
  const vn = (x: number, y: number, px: number, py: number, s: number) => {
    const fx = (x / n) * px, fy = (y / n) * py, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (q: number, r: number) => hash2(q % px, r % py, s);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const o = (y * n + x) * 4, f = (px: number, py: number, s: number, k: number) => ((vn(x, y, px, py, s) * 0.5 + vn(x, y, px * 2, py * 2, s + 1) * 0.3 + vn(x, y, px * 4, py * 4, s + 2) * 0.2 - 0.5) * k + 0.5) * 255;
    d[o] = f(4, 4, 3, 2.2); d[o + 1] = f(8, 8, 11, 2.2);
    d[o + 2] = (vn(x, y, 48, 2, 21) * 0.5 + vn(x, y, 96, 4, 22) * 0.3 + vn(x, y, 12, 2, 23) * 0.2 - 0.5) * 600 + 128;
    d[o + 3] = f(16, 16, 31, 2.6);
  }
  const t = new THREE.DataTexture(d, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}

const scanOf = (assets: Assets, l: LayerDef) => [`infra_mat_${l.id}`, ...(l.scans ?? [])].map((id) => assets.get(id)).find((x) => x?.maps?.basecolor);

function measure(s: Omit<Src, 'mean'>, px: number): Src {
  let mean = 0;
  if (s.a) { for (let i = 0; i < px; i += 16) mean += LUT[s.a[i]] * 0.3 + LUT[s.a[i + 1]] * 0.6 + LUT[s.a[i + 2]] * 0.1; mean /= px / 16; }
  return { ...s, mean: Math.max(mean, 0.01) };
}

function pack(l: LayerDef, s: Src, own: boolean, A: Uint8Array, B: Uint8Array, at: number, px: number) {
  const rc = s.o && !s.orm ? 0 : 1;
  let mr = 0, ma = 0;
  if (s.o) { for (let i = 0; i < px; i += 64) { mr += s.o[i + rc]; ma += s.o[i]; } mr /= (px / 64) * 255; ma /= (px / 64) * 255; }
  const rough = l.rough ?? (mr || 0.8), rk = mr > 0.02 && !(own && l.rough === undefined) ? rough / mr : mr > 0.02 ? 1 : 0;
  const c = l.recolor ?? 0, tintable = c >= 0xc0c0c0 && (c & 255) === c >> 16;
  const recolor = own && !tintable ? undefined : l.recolor;
  const target = new THREE.Color(recolor ?? l.color ?? 0x888888), contrast = l.contrast ?? 0.6;
  const flat = !!l.glow;
  packInfra(A, B, at, px, s, own, flat, recolor, target, contrast, ma, rc, rk, rough, l.metal);
  return l.tile && s.a && !own && l.id === 'ballast' ? [l.tile, l.tile] : s.tile;
}

export function infraMaterial(defs: LayerDef[], lib: MaterialsService, assets: Assets, q: Quality, aniso: number) {
  const n = RES[q] ?? 512, px = n * n * 4, count = defs.length;
  const P1: THREE.Vector4[] = [], P2: THREE.Vector4[] = [], P3: THREE.Vector4[] = [];
  const arr = (srgb: boolean) => {
    const t = new THREE.DataArrayTexture(new Uint8Array(px * count), n, n, count);
    t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso;
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.needsUpdate = true;
    return t;
  };
  const TA = arr(true), TB = arr(false), relief = q === 'low' ? null : splitRelief(TB, 'world.infra.relief');
  const mem = new Map<string, Src>();
  for (const [li, l] of defs.entries()) {
    let s = mem.get(l.key);
    if (!s) {
      const m = lib.get(l.key);
      mem.set(l.key, (s = measure({ a: resample(m.map, n), n: resample(m.normalMap, n), o: resample(m.roughnessMap, n), tile: lib.info?.(l.key)?.tileSize ?? [l.tile ?? 2, l.tile ?? 2], orm: true }, px)));
    }
    const tile = pack(l, s, false, pixelsIn(TA), pixelsIn(TB), li * px, px);
    P1.push(new THREE.Vector4(1 / tile[0], 1 / tile[1], l.vary ?? 0.3, l.loose ? 1 : 0));
    P2.push(new THREE.Vector4(l.age === 'grime' || l.age === undefined ? 1 : l.age === 'rust' ? 0.5 : 0, l.age === 'rust' ? 1 : 0, l.glow === 1 ? 1 : 0, l.glow === 2 ? 1 : 0));
    P3.push(new THREE.Vector4(l.bump ?? 1, 0, 0, 0));
  }
  mem.clear();
  const macro = noiseTex(256), night = T.uniform(0);
  const U1 = T.uniformArray(P1, 'vec4'), U2 = T.uniformArray(P2, 'vec4'), U3 = T.uniformArray(P3, 'vec4');

  const make = (name: string) => {
    const attr = T.attribute('wcol', 'vec4');
    const code = T.floor(attr.a.mul(255).add(0.5)), layer = T.floor(code.div(8).add(0.01)), wear = code.sub(layer.mul(8)).div(7);
    const li = T.int(layer), p1 = T.varying(U1.element(li)), p2 = T.varying(U2.element(li)), bump = T.varying(U3.element(li).x);
    const depth = T.int(T.floor(T.varying(layer).add(0.5)));
    const uv = T.uv(), st = uv.mul(p1.xy), w = T.positionWorld;
    const wa = T.vec2(w.x.add(w.z.mul(0.73)), w.y.add(w.z.mul(0.61)).sub(w.x.mul(0.37)));
    const m1 = T.texture(macro, wa.div(61)), m2 = T.texture(macro, wa.div(7.3));
    const tap = (t: THREE.Texture, at: N) => T.texture(t, at).depth(depth);
    let a: N, b: N;
    if (q === 'low') { a = tap(TA, st); b = tap(TB, st); }
    else {
      const k = m2.g.mul(4).add(m1.r.mul(6)), band = T.floor(k), seam = T.smoothstep(0.35, 0.65, T.fract(k)), dx = st.dFdx(), dy = st.dFdy();
      const shift = (i: N) => st.add(T.sin(T.vec2(3.1, 7.3).mul(i)).mul(p1.w));
      const both = (t: THREE.Texture, r: typeof relief = null) => T.Fn(() => {
        const gx = dx.toVar(), gy = dy.toVar(), ub = shift(band.add(1)).toVar(), wt = T.select(p1.w.greaterThan(0.5), seam, 0).toVar();
        const read = (at: Tap) => {
          const out = at(shift(band), gx, gy).toVar();
          T.If(wt.greaterThan(0), () => { out.assign(T.mix(out, at(ub, gx, gy), wt)); });
          return out;
        };
        return r ? r.pick(depth, read) : read((u, x, y) => tap(t, u).grad(x, y));
      })();
      a = both(TA); b = both(TB, relief);
    }
    const tint = attr.rgb.mul(255 / 128);
    const vary = m1.r.sub(0.5).mul(0.3).add(m2.r.sub(0.5).mul(0.2)).mul(p1.z).add(1);
    let col: N = a.rgb.mul(tint).mul(vary).mul(a.a.mul(0.6).add(0.4));
    let rough: N = b.b.add(m2.g.sub(0.5).mul(0.15).mul(p1.z)), metal: N = b.a;
    if (q !== 'low') {
      const up = T.abs(T.normalWorldGeometry.y), wall = T.smoothstep(0.75, 0.4, up);
      const g = T.normalWorldGeometry, along = T.dot(w.xz, T.normalize(T.vec2(g.z, g.x.negate()).add(1e-4)));
      const streak = T.texture(macro, T.vec2(along.div(6.1), w.y.div(11).add(m1.r))).b.mul(0.65).add(T.texture(macro, T.vec2(along.div(13.7).add(0.37), w.y.div(7))).b.mul(0.5)), cavity = a.a.oneMinus();
      const fall = T.texture(macro, T.vec2(along.div(23), w.y.div(16))).g;
      const amount = wear.mul(p2.x);
      const runs = T.smoothstep(T.float(0.95).sub(amount.mul(0.5)), T.float(1.4).sub(amount.mul(0.4)), streak.mul(0.6).add(fall.mul(0.55))).mul(wall);
      const patches = T.smoothstep(T.float(1.1).sub(amount.mul(0.7)), T.float(1.5).sub(amount.mul(0.6)), m2.r.add(m1.g).mul(0.6).add(cavity));
      const grime = T.clamp(runs.mul(0.6).add(patches.mul(0.5)).mul(T.min(amount.mul(2), 1)), 0, 1);
      col = col.mul(T.mix(T.vec3(1), T.vec3(0.5, 0.46, 0.4), grime));
      const fine = T.texture(macro, wa.div(1.9)).a;
      const r = wear.mul(p2.y);
      const rust = T.smoothstep(0, 0.25, fine.mul(0.45).add(m2.g.mul(0.45)).add(streak.mul(wall).mul(0.22)).add(r.mul(0.7)).sub(1.05)).mul(T.min(r.mul(6), 1));
      col = T.mix(col, T.mix(T.vec3(0.05, 0.025, 0.014), T.vec3(0.17, 0.075, 0.035), fine.mul(0.8)), rust.mul(0.85));
      rough = T.mix(rough.add(grime.mul(0.1)), 0.9, rust); metal = metal.mul(rust.oneMinus());
    }
    const nxy = b.rg.mul(2).sub(1);
    const m = new THREE.MeshStandardNodeMaterial();
    m.name = name;
    m.colorNode = T.clamp(col, 0, 1);
    m.roughnessNode = T.clamp(rough, 0.05, 1);
    m.metalnessNode = metal;
    m.normalNode = T.normalMap(T.vec3(b.rg, T.sqrt(T.max(T.float(1).sub(T.dot(nxy, nxy)), 0)).mul(0.5).add(0.5)), T.vec2(bump, bump));
    const soft = T.step(0.95, wear).mul(0.8).oneMinus();
    m.emissiveNode = tint.mul(p2.z.mul(night).mul(6).add(p2.w.mul(night.mul(4).add(1.5)))).mul(soft);
    return m;
  };
  const fetchOne = async (e: AssetEntry): Promise<Src | null> => {
    const m = [...(e.lods ?? [])].filter((x) => x.maps?.basecolor && (x.resolution ?? 0) >= n).sort((x, y) => x.resolution! - y.resolution!)[0]?.maps ?? e.maps!, orm = m.orm ?? m.arm;
    const [a, nm, o] = await Promise.all([load(assets, m.basecolor, n), load(assets, m.normal ?? m.normal_gl ?? m.nor_gl, n), load(assets, orm ?? m.roughness, n)]);
    return a && measure({ a, n: nm, o, tile: e.scale?.tile_size_m ?? [2, 2], orm: !!orm }, px);
  };
  const done = [freeWhenDone(TA), freeWhenDone(TB)];
  let refining: Promise<void> | null = null;
  const refine = () => (refining ??= (async () => {
    const by = new Map<AssetEntry, number[]>(), bi = q === 'low' ? -1 : defs.findIndex((l) => l.id === BALLAST_LAYER);
    const baked = bi < 0 ? Promise.resolve(false) : loadBallast(n).then((s) => {
      if (!s) return false;
      const t = pack(defs[bi], measure(s, px), true, pixelsIn(TA), pixelsIn(TB), bi * px, px); P1[bi].x = 1 / t[0]; P1[bi].y = 1 / t[1];
      return true;
    });
    defs.forEach((l, i) => { const e = q === 'low' || l.glow ? undefined : scanOf(assets, l); if (e) by.set(e, [...(by.get(e) ?? []), i]); });
    const queue = [...by];
    await Promise.all([0, 1, 2].map(async () => {
      for (let j = queue.shift(); j; j = queue.shift()) {
        const [e, list] = j, s = await fetchOne(e);
        if (s) for (const i of list) { if (i === bi && await baked) continue; const t = pack(defs[i], s, e.id === `infra_mat_${defs[i].id}`, pixelsIn(TA), pixelsIn(TB), i * px, px); P1[i].x = 1 / t[0]; P1[i].y = 1 / t[1]; }
      }
    }));
    if ((await baked) || by.size) TA.needsUpdate = TB.needsUpdate = true;
    for (const f of done) f();
    packLayers(TA); relief?.pack();
  })().catch((e) => console.warn('[infra] scans', e)));
  return { solid: make('world.infra'), night, refine, bytes: Math.round((px * count * 2 * 4) / 3) };
}
