import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { packLayers } from '../slim/surfaces.ts';
import type { Assets } from '../../../core/assets.ts';
import type { Quality } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';
import type { EnvUniforms } from '../../render/api.ts';
import type { GroundDressing } from '../api.ts';
import { freeAfterUpload } from '../gpu-only.ts';
import { packTrail, readTrail } from '../hillclimb/ldworld-pack.ts';
import { splitRelief, type Tap } from '../hillclimb/ldnet-relief.ts';
import { hash2 } from '../util.ts';
import { markSoftTrails } from '../rendering/soft-ground.ts';
import { K, SURF, type SurfId } from './trails-mesh.ts';

type N = any;
const T = TSL as N;
const { Fn, If, float, vec2, vec3, vec4, mix, max, min, clamp, smoothstep, saturate, abs, fract, floor, length, normalize, texture, positionWorld, varying } = T;

interface Look { own?: string; lib: string; from?: SurfId; tile: number; con: number; chroma: number; rough: number; relief: number; vary: number; soft: number; grassy?: number }
const SRC: Record<SurfId, Look> = {
  grass: { lib: 'grass', tile: 1.6, con: 0.2, chroma: 0.7, rough: 0.9, relief: 0.9, vary: 0.9, soft: 0.8, grassy: 1 },
  turf: { lib: 'artificial_turf', tile: 1.4, con: 0.14, chroma: 0.4, rough: 0.9, relief: 0.8, vary: 0.35, soft: 0.5, grassy: 0.4 },
  court: { lib: 'asphalt', from: 'asphalt', tile: 1.3, con: 0.06, chroma: 0, rough: 0.72, relief: 0.5, vary: 0.3, soft: 0.2 },
  track: { lib: 'track', tile: 2, con: 0.08, chroma: 0, rough: 0.92, relief: 0.5, vary: 0.3, soft: 0.1 },
  clay: { own: 'infield', lib: 'dirt', tile: 2.6, con: 0.14, chroma: 0.4, rough: 0.96, relief: 1.1, vary: 0.8, soft: 0.8 },
  sand: { own: 'playsand', lib: 'sand', tile: 2.4, con: 0.1, chroma: 0.5, rough: 0.96, relief: 0.9, vary: 0.5, soft: 1 },
  asphalt: { lib: 'asphalt', tile: 2.1, con: 0.18, chroma: 0.4, rough: 0.9, relief: 1.0, vary: 0.7, soft: 0.6 },
  concrete: { lib: 'concrete', tile: 2, con: 0.08, chroma: 0.4, rough: 0.9, relief: 0.8, vary: 0.5, soft: 0.5 },
  trail: { own: 'trail', lib: 'dirt', tile: 2.2, con: 0.16, chroma: 0.6, rough: 0.96, relief: 1.1, vary: 0.9, soft: 1 },
  gravel: { own: 'crushed', lib: 'gravel', tile: 2, con: 0.18, chroma: 0.5, rough: 0.95, relief: 1.0, vary: 0.7, soft: 1 },
  wood: { own: 'timber', lib: 'wood', tile: 1.2, con: 0.2, chroma: 0.5, rough: 0.85, relief: 1, vary: 0.3, soft: 0.5 },
  grime: { own: 'rust', lib: 'concrete', tile: 1.2, con: 0.2, chroma: 0, rough: 0.6, relief: 1, vary: 0, soft: 0 },
  fabric: { lib: 'fabric', tile: 0.27, con: 0.12, chroma: 0, rough: 0.9, relief: 0.6, vary: 0.2, soft: 0.5 },
};
const SPREAD = 0.18;
const HOLD: Partial<Record<SurfId, number>> = { grass: 1, trail: 1, clay: 0.6, gravel: 0.6, sand: 0.4, wood: 0.3, concrete: 0.4, asphalt: 0.12 };
const dressRow = (s?: SurfId) => [s === 'grass' ? 1 : 0, s ? HOLD[s] ?? 0 : 0];
const LAYERS = SURF.filter((s) => !SRC[s].from);
const layerOf = (s: SurfId) => LAYERS.indexOf(SRC[s].from ?? s);

const MARKS: [number, SurfId, number, number, number, number, number, number][] = [
  [K.paint, 'concrete', 1.1, 0.25, 0.2, 0, 0.7, 0.1],
  [K.chalk, 'grass', 1.6, 0.8, 0.7, 0, 0.92, 0.4],
  [K.soft, 'concrete', 2, 1, 0.3, 2, 0.8, 0],
  [K.worn, 'asphalt', 2, 0.5, 0.6, 0, 0.8, 0.6],
  [K.grime, 'trail', 1.5, 1, 0.4, 1.2, 0.92, 0],
  [K.tape, 'fabric', 0.27, 0.3, 0.3, 0, 0.8, 0.15],
];

const FINISH: [SurfId, number, number, number, number, number, number, number][] = [
  ['grime', 0.8, 0.2, 0.15, 0.45, 0.1, 1, 1],
  ['grime', 0.5, 0.5, 0.3, 0.45, 0.7, 0.6, 0.6],
  ['grime', 1.0, 0.15, 0.1, 0.36, 0.8, 0, 0.6],
  ['wood', 1.2, 1.3, 1.0, 0.82, 0, 0, 0.7],
  ['fabric', 0.35, 0.3, 0.4, 0.5, 0, 0, 0.8],
  ['concrete', 1.2, 0.8, 0.8, 0.88, 0, 0, 1],
  ['grime', 0.6, 0.08, 0.1, 0.4, 0, 0, 0.8],
  ['track', 0.6, 0.4, 0.5, 0.9, 0, 0, 0.5],
  ['fabric', 0.27, 0.8, 0.6, 0.9, 0, 0, 0.4],
  ];

const GAIN = 0.85;
const RES: Record<Quality, number> = { low: 256, medium: 512, high: 512, ultra: 1024 };
const lin = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));
const enc = Uint8Array.from({ length: 2049 }, (_, i) => Math.round(Math.sqrt(i / 2048) * 255));
const q8 = (v: number) => enc[v <= 0 ? 0 : v >= 2 ? 2048 : (v * 1024) | 0];
const b8 = (v: number) => (v <= 0 ? 0 : v >= 255 ? 255 : v);

function pixels(t: THREE.Texture | null | undefined, n: number): Uint8Array | null {
  const img = t?.image as { data?: ArrayLike<number> & { BYTES_PER_ELEMENT?: number }; width: number; height: number } | undefined;
  if (!img?.width || (t as THREE.CompressedTexture).isCompressedTexture) return null;
  const out = new Uint8Array(n * n * 4);
  const d = img.data;
  if (d) {
    const w = img.width, h = img.height;
    if (d.length !== w * h * 4 || d.BYTES_PER_ELEMENT !== 1) return null;
    const k = Math.max(1, Math.min(4, Math.floor(w / n)));
    return readTrail(d as Uint8Array, w, h, n, k, out);
  }
  try {
    const c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.translate(0, n); g.scale(1, -1); g.imageSmoothingQuality = 'high';
    g.drawImage(img as unknown as CanvasImageSource, 0, 0, n, n);
    out.set(g.getImageData(0, 0, n, n).data);
    return out;
  } catch { return null; }
}

function noiseData(n: number) {
  const d = new Uint8Array(n * n * 4);
  const vn = (x: number, y: number, p: number, s: number) => {
    const fx = (x / n) * p, fy = (y / n) * p, i = Math.floor(fx), j = Math.floor(fy), u = fx - i, v = fy - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), h = (q: number, r: number) => hash2(q % p, r % p, s);
    return (h(i, j) * (1 - a) + h(i + 1, j) * a) * (1 - b) + (h(i, j + 1) * (1 - a) + h(i + 1, j + 1) * a) * b;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) for (let c = 0; c < 4; c++) {
    const v = c === 3 ? vn(x, y, 32, 40) * 0.45 + vn(x, y, 64, 41) * 0.35 + hash2(x, y, 42) * 0.2 : vn(x, y, 4, c + 50) * 0.42 + vn(x, y, 8, c + 60) * 0.28 + vn(x, y, 16, c + 70) * 0.18 + vn(x, y, 32, c + 80) * 0.12;
    d[(y * n + x) * 4 + c] = b8((v - 0.5) * 2.6 * 255 + 128);
  }
  return d;
}

async function packSurfaces(lib: MaterialsService, assets: Assets, n: number, aniso: number, grain: Uint8Array, own: boolean) {
  const px = n * n * 4, A = new Uint8Array(px * LAYERS.length), B = new Uint8Array(px * LAYERS.length);
  await Promise.all(LAYERS.map(async (id, li) => {
    const s = SRC[id], e = own && s.own ? assets.get(`mat_trails_${s.own}`) : undefined;
    let col: Uint8Array | null = null, nor: Uint8Array | null = null, rgh: Uint8Array | null = null, hc = 3, rc = 1, hgt: Uint8Array | null = null, turn = false;
    const maps = e && (e.lods?.find((l) => (l.resolution ?? 0) <= Math.max(512, n))?.maps ?? e.maps);
    if (maps?.basecolor && maps.packed && maps.roughness) {
      [col, nor, rgh] = (await Promise.all([maps.basecolor, maps.packed, maps.roughness].map((m) => assets.texture(m)))).map((t) => pixels(t, n));
      if (col) { hgt = nor; hc = 2; turn = id === 'wood'; }
    }
    if (!col) {
      const m = lib.get(lib.resolve(s.lib) ? s.lib : 'asphalt');
      col = pixels(m.map, n); nor = pixels(m.normalMap, n); rgh = hgt = pixels(m.roughnessMap, n); hc = 3; rc = 1;
    }
    const o = li * px, mean = [0, 0, 0];
    let mr = 0, cnt = 0, h0 = 255, h1 = 0;
    if (col) for (let i = 0; i < px; i += 28) {
      mean[0] += lin[col[i]]; mean[1] += lin[col[i + 1]]; mean[2] += lin[col[i + 2]]; mr += rgh ? rgh[i + rc] : 200; cnt++;
      if (hgt) { h0 = Math.min(h0, hgt[i + hc]); h1 = Math.max(h1, hgt[i + hc]); }
    }
    for (let c = 0; c < 3; c++) mean[c] = Math.max(0.005, mean[c] / Math.max(1, cnt));
    const ml = mean[0] * 0.3 + mean[1] * 0.6 + mean[2] * 0.1, hs = h1 - h0 > 8 ? 255 / (h1 - h0) : 0, k = s.chroma;
    mr = (mr / Math.max(1, cnt)) / 255;
    let sd = 0, sn = 0;
    if (col) for (let i = 0; i < px; i += 28) {
      const l = (lin[col[i]] * 0.3 + lin[col[i + 1]] * 0.6 + lin[col[i + 2]] * 0.1) / ml - 1; sd += l * l;
      if (nor) sn += ((nor[i] - 128) / 128) ** 2;
    }
    const kc = Math.min(6, SPREAD / Math.max(0.01, Math.sqrt(sd / Math.max(1, cnt)))), kn = Math.min(3, Math.max(0.5, 0.16 / Math.max(0.01, Math.sqrt(sn / Math.max(1, cnt))))), kx = k * Math.min(kc, 1.5);
    packTrail(A, B, o, n, col, nor, rgh, hgt, grain, rc, hc, turn, mean, ml, kc, kn, kx, mr, h0, hs);
  }));
  return { A: tiled(new THREE.DataArrayTexture(A, n, n, LAYERS.length), aniso), B: tiled(new THREE.DataArrayTexture(B, n, n, LAYERS.length), aniso) };
}
function tiled<X extends THREE.Texture>(t: X, aniso: number) {
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = aniso; t.needsUpdate = true;
  return t;
}

export interface TrailsMaterials { ground: THREE.Material; marks: THREE.Material; solid: THREE.Material; wire: THREE.Material;   pixel: { value: number }; dress(d: GroundDressing): void }

function blended(name: string) {
  const m = new THREE.MeshStandardNodeMaterial({ transparent: true, depthWrite: false });
  Object.assign(m, { name, blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor });
  return m;
}

export async function makeTrailsMaterials(lib: MaterialsService, assets: Assets, q: Quality, aniso: number, env?: EnvUniforms): Promise<TrailsMaterials> {
  const full = q !== 'low';
  const grain = noiseData(256), nz = tiled(new THREE.DataTexture(grain, 256, 256), 1);
  const { A, B } = await packSurfaces(lib, assets, RES[q] ?? 512, aniso, grain, full);
  packLayers(freeAfterUpload(A), Infinity); freeAfterUpload(B);
  const relief = full ? splitRelief(B, 'world.trails.relief') : null;
  relief?.pack();
  const pixel = T.uniform(0.0015).setGroup(T.renderGroup);
  const wet: N = env?.wetness ?? float(0), snow: N = env?.snow ?? float(0);

  const col = T.attribute('tcol', 'vec4'), aux = T.attribute('taux', 'vec4'), uvA = T.attribute('uv', 'vec2');
  const kindV = floor(col.a.mul(255).add(0.5));
  const linear = (k: number) => varying(T.pow(col.rgb, vec3(2.2)).mul(k));
  const decode = (c: N, k: N) => max(c.rgb.mul(c.rgb).mul(2).sub(1).mul(k).add(1), 0);
  const bump = (b: N, k: N) => { const xy = b.rg.mul(2).sub(1); return T.normalMap(vec3(b.rg, T.sqrt(max(float(1).sub(T.dot(xy, xy)), 0)).mul(0.5).add(0.5)), vec2(k, k)); };

  const SLOT = SURF.length;
  const rows0: THREE.Vector4[] = [], rows1: THREE.Vector4[] = [];
  for (const s of SURF) { const l = SRC[s]; rows0.push(new THREE.Vector4(1 / l.tile, layerOf(s), l.con / SPREAD, l.relief)); rows1.push(new THREE.Vector4(l.rough, l.vary, l.soft, l.grassy ?? 0)); }
  const G0 = T.uniformArray(rows0, 'vec4'), G1 = T.uniformArray(rows1, 'vec4');

  const w = positionWorld.xz;
  const rot = (p: N) => vec2(p.x.mul(0.8).sub(p.y.mul(0.6)), p.x.mul(0.6).add(p.y.mul(0.8)));
  const M1 = texture(nz, w.div(83)), M2 = texture(nz, rot(w).div(13.7)), M3 = texture(nz, w.div(3.1)), M4 = texture(nz, rot(w.yx).div(5.3));
  const code = floor(aux.w.div(4)), val = aux.w.sub(code.mul(4)).sub(1);
  const pullClip = (p: N, more: number) => {
    const mv = T.modelViewMatrix.mul(vec4(p, 1)).xyz, d = length(mv);
    const pull = min(code.div(8).mul(float(0.004).add(d.mul(0.0006)).add(max(d.sub(300), 0).mul(0.004))).add(more), d.mul(0.2));
    return T.cameraProjectionMatrix.mul(vec4(mv.mul(float(1).sub(pull.div(max(d, 0.01)))), 1));
  };
  const scan = (p0: N, st: N, loose: N = 1) => {
    const layer = T.int(floor(p0.y.add(0.5)));
    const at = (t: THREE.Texture, u: N) => texture(t, u).depth(layer);
    if (!full) return [at(A, st), at(B, st)];
    const k = M2.g.mul(5).add(M1.b.mul(6)), band = floor(k), seam = smoothstep(0.3, 0.7, fract(k)).mul(loose);
    const dx = st.dFdx(), dy = st.dFdy(), shift = (i: N) => st.add(T.sin(vec2(3.1, 7.3).mul(i)).mul(loose));
    const sa = shift(band), sb = shift(band.add(1));
    return [A, B].map((t) => Fn(() => {
      const gx = dx.toVar(), gy = dy.toVar(), ub = sb.toVar(), wt = seam.toVar();
      const read = (tap: Tap) => {
        const out = tap(sa, gx, gy).toVar();
        If(wt.greaterThan(0), () => { out.assign(mix(out, tap(ub, gx, gy), wt)); });
        return out;
      };
      return relief && t === B ? relief.pick(layer, read) : read((u, x, y) => at(t, u).grad(x, y));
    })());
  };
  const mottle = (k: N) => M1.r.sub(0.5).mul(0.3).add(M2.r.sub(0.5).mul(0.22)).add(M4.b.sub(0.5).mul(0.16)).mul(k).add(1);
  const etch = (b: N) => b.a.mul(0.3).add(0.85);

  const ground = new THREE.MeshStandardNodeMaterial({ metalness: 0 });
  ground.name = 'world.trails.ground';
  markSoftTrails(ground);
  {
    const gi = T.int(min(kindV, SLOT - 1)), p0 = varying(G0.element(gi)), p1 = varying(G1.element(gi)), wear = varying(val);
    const uv = T.uv(), [a, b] = scan(p0, uv.mul(p0.x));
    const tint = linear(GAIN), dry = saturate(smoothstep(0.5, 0.95, M1.g.mul(0.6).add(M2.b.mul(0.4)).add(wear.sub(0.5).mul(0.5))).mul(p1.w).mul(wear.add(0.3)));
    const pitch = max(aux.y, 0.5), on = T.step(0.1, aux.y);
    const sq = (x: N) => { const f = x.div(pitch), e = clamp(f.fwidth().mul(3), 0.06, 1); return smoothstep(e.negate(), e, T.sin(f.mul(Math.PI))); };
    const stripe = mix(sq(uv.x), abs(sq(uv.x).sub(sq(uv.y))), aux.z);
    const eye = normalize(T.cameraPosition.sub(positionWorld));
    const lean = smoothstep(0.95, 0.1, eye.y).mul(0.6).add(0.4);
    const mow = stripe.sub(0.5).mul(p1.w.mul(0.08).add(0.1)).mul(lean).mul(on).add(1);
    const scuff = smoothstep(0.65, 1.0, M2.r.mul(0.6).add(M4.g.mul(0.4))).mul(wear).mul(p1.w.oneMinus()).mul(0.7);
    let c = tint.mul(decode(a, p0.z)).mul(mottle(p1.y)).mul(mix(vec3(1), vec3(1.4, 1.08, 0.72), dry)).mul(mow).mul(etch(b).mul(0.6).add(0.4));
    c = mix(c, c.mul(1.22).add(0.012), scuff);
    ground.colorNode = clamp(c, 0, 1);
    ground.roughnessNode = clamp(p1.x.add(b.b.sub(0.5).mul(0.6)).add(M2.g.sub(0.5).mul(0.1)), 0.2, 1);
    ground.normalNode = bump(b, p0.w);
    ground.vertexNode = pullClip(T.positionLocal, 0);
  }

  const weatherCol = (c: N) => mix(c.mul(mix(1, 0.66, wet)), vec3(0.82, 0.85, 0.9), saturate(snow.mul(1.3)));
  let marksDressed: (d: GroundDressing) => void;
  const weatherRough = (r: N) => mix(mix(r, min(r, 0.36), wet.mul(0.85)), 0.75, snow);
  const buried = smoothstep(0.3, 0.8, snow).mul(0.85).oneMinus();

  const marks = blended('world.trails.marks');
  {
    const r0 = rows0.slice(), r1 = rows1.slice(), r2 = SURF.map((s) => new THREE.Vector4(1, 0, ...dressRow(s)));
    for (const [, s, tile, con, relief, soft, rough, erode] of MARKS) { r0.push(new THREE.Vector4(1 / tile, layerOf(s), con, relief)); r1.push(new THREE.Vector4(rough, 0.4, soft, 0)); r2.push(new THREE.Vector4(0, erode, 0, erode ? 0 : 0.5)); }
    const mi = T.int(clamp(kindV.sub(T.step(K.paint, kindV).mul(K.paint - SLOT)), 0, r0.length - 1));
    const p0 = varying(T.uniformArray(r0, 'vec4').element(mi)), p1 = varying(T.uniformArray(r1, 'vec4').element(mi)), p2 = varying(T.uniformArray(r2, 'vec4').element(mi));
    const half = length(aux.xy), toEye = T.cameraPosition.sub(T.positionLocal), dist = length(toEye);
    const line = T.step(1e-5, half), dir = vec3(aux.x, 0, aux.y).div(max(half, 1e-4));
    const face = T.dot(dir, toEye.div(max(dist, 0.01))), seen = T.sqrt(max(float(1).sub(face.mul(face)), 0.004));
    const grow = min(dist.mul(pixel).mul(1.3).div(seen).div(max(half, 1e-4)).add(1), 60);
    const pos = T.positionLocal.add(vec3(aux.x, 0, aux.y).mul(aux.z).mul(grow.sub(1)).mul(line));
    const L2 = varying(vec3(aux.z.mul(grow), saturate(val), line));
    const [a, b] = scan(p0, T.uv().mul(p0.x), p2.x);
    const across = L2.x, fw = max(across.fwidth(), 1e-4);
    const grit = M3.a.sub(0.5).add(M3.r.sub(0.5).mul(0.8));
    const erode = p2.y, close = smoothstep(0.5, 0.08, fw);
    const edge = float(1).sub(grit.add(0.25).mul(erode).mul(close).mul(0.9));
    const cover = mix(float(1), saturate(min(across.add(fw.mul(0.5)), edge).sub(max(across.sub(fw.mul(0.5)), edge.negate())).div(fw)), L2.z);
    const body = T.pow(cover, 0.75);
    const holes = smoothstep(0.45, 0.8, M3.a.mul(0.6).add(b.a.oneMinus().mul(0.4)).add(erode.sub(0.5).mul(0.6))).mul(erode).mul(0.8).mul(mix(float(0.5), float(1), smoothstep(0.1, 0.01, w.x.fwidth())));
    const v = L2.y;
    const ragged = M2.b.mul(0.35).add(M3.g.mul(0.3)).add(M3.a.mul(0.15)).add(b.a.mul(0.2));
    const broken = smoothstep(0.0, 0.6, v.mul(1.6).sub(ragged));
    const fadeSoft = v.mul(ragged.mul(1.2).add(0.4));
    const shape = mix(mix(v, min(broken, v.mul(1.6)), min(p1.z, 1)), saturate(fadeSoft), saturate(p1.z.sub(1)));
    const albedo = clamp(linear(GAIN).mul(decode(a, p0.z)).mul(mottle(p1.y)).mul(mix(float(1), etch(b).mul(0.6).add(0.4), p2.x)), 0, 1);
    marks.colorNode = weatherCol(albedo);
    marksDressed = (d) => { marks.colorNode = weatherCol(mix(albedo, clamp(d({ color: albedo, at: w }), 0, 1), p2.z)); marks.needsUpdate = true; };
    marks.opacityNode = saturate(shape.mul(body).mul(holes.oneMinus()).mul(buried));
    marks.roughnessNode = weatherRough(clamp(p1.x.add(b.b.sub(0.5).mul(0.5)), 0.2, 1));
    marks.metalness = 0;
    marks.normalNode = bump(b, p0.w);
    marks.vertexNode = pullClip(pos, 0.002);
  }

  const solid = new THREE.MeshStandardNodeMaterial();
  solid.name = 'world.trails.solid';
  {
    const f0 = T.uniformArray(FINISH.map((f) => new THREE.Vector4(1 / f[1], layerOf(f[0]), f[2], f[3])), 'vec4');
    const f1 = T.uniformArray(FINISH.map((f) => new THREE.Vector4(f[4], f[5], f[6], f[7])), 'vec4');
    const fi = T.int(clamp(kindV, 0, FINISH.length - 1)), p0 = varying(f0.element(fi)), p1 = varying(f1.element(fi));
    const layer = T.int(floor(p0.y.add(0.5))), st = T.uv().mul(p0.x);
    const a = texture(A, st).depth(layer), b = relief ? relief.at(layer, st) : texture(B, st).depth(layer);
    const P = positionWorld, n3 = vec2(P.x.add(P.z.mul(0.7)), P.y.add(P.z.mul(0.4)));
    const broad = texture(nz, n3.div(2.3)), streak = texture(nz, n3.mul(vec2(3.0, 0.35)));
    const age = aux.z;
    const splash = smoothstep(0.45, 0.0, aux.x.sub(broad.r.sub(0.5).mul(0.3))).mul(p1.w).mul(age.mul(0.8).add(0.2));
    const rust = smoothstep(0.78, 0.95, b.a.mul(0.55).add(broad.g.mul(0.45)).add(age.sub(0.5).mul(0.3)).add(splash.mul(0.1))).mul(p1.z).mul(age);
    let c = linear(1).mul(decode(a, p0.z)).mul(broad.b.sub(0.5).mul(0.25).mul(age.add(0.3)).add(1)).mul(streak.r.sub(0.5).mul(0.18).mul(age).add(1));
    c = mix(c, vec3(0.14, 0.06, 0.03), saturate(rust).mul(0.7));
    c = mix(c, vec3(0.2, 0.15, 0.1), splash.mul(0.6));
    solid.colorNode = clamp(c, 0, 1);
    solid.roughnessNode = clamp(p1.x.add(b.b.sub(0.5).mul(0.5)).add(broad.g.sub(0.5).mul(0.15)).add(rust.add(splash).mul(0.4)), 0.08, 1);
    solid.metalnessNode = p1.y.mul(saturate(rust.add(splash)).oneMinus());
    solid.normalNode = bump(b, p0.w);
    solid.aoNode = aux.y.mul(smoothstep(-0.05, 0.5, aux.x).mul(0.4).add(0.6));
  }

  const wire = blended('world.trails.wire');
  {
    wire.side = THREE.DoubleSide; wire.forceSinglePass = true;
    const pat = T.uniformArray([[1, 1, 1, 1], [0, 1, 1, 0], [0.6, 1, 1, 0], [0, 1, 0, 0], [0, 0, 1, 0]].map(([a, b, c, d]) => new THREE.Vector4(a, b, c, d)), 'vec4');
    const pat1 = varying(pat.element(T.int(clamp(kindV, 0, 4))));
    const pitch = max(aux.x, 0.005), uv = T.uv();
    const scale = T.sqrt(pat1.x.mul(pat1.x).add(1));
    const g1 = uv.x.add(uv.y.mul(pat1.x)).div(scale).div(pitch);
    const zig = abs(fract(g1.mul(2)).sub(0.5)).sub(0.25).mul(0.12).mul(pat1.w);
    const g2 = uv.y.sub(uv.x.mul(pat1.x)).div(scale).div(pitch).add(zig);
    const duty = clamp(aux.y.div(pitch), 0.005, 0.9);
    const family = (g: N) => {
      const f = max(g.fwidth().mul(1.5), 1e-4), x = g.add(duty.mul(0.5)), lo = x.sub(f.mul(0.5)), hi = x.add(f.mul(0.5));
      const area = (t: N) => floor(t).mul(duty).add(min(fract(t), duty));
      return area(hi).sub(area(lo)).div(f);
    };
    const strands = (g: N) => mix(saturate(family(g)), duty, smoothstep(0.12, 0.35, g.fwidth()));
    const c1 = strands(g1).mul(pat1.y), c2 = strands(g2).mul(pat1.z);
    const cover = float(1).sub(c1.oneMinus().mul(c2.oneMinus()));
    const nrm = T.normalViewGeometry, facing = abs(T.dot(nrm, T.positionViewDirection));
    const grazing = float(1).sub(T.pow(max(cover.oneMinus(), 0.001), float(1).div(max(facing, 0.25)).mul(aux.z.mul(1.15))));
    wire.colorNode = linear(1).mul(mix(1, 0.7, wet));
    wire.opacityNode = saturate(grazing);
    wire.roughness = 0.55; wire.metalness = 0;
    wire.normalNode = normalize(mix(T.normalView, T.cameraViewMatrix.mul(vec4(0, 1, 0, 0)).xyz, 0.55));
  }
  const dress = (d: GroundDressing) => {
    const table = T.uniformArray(SURF.map((s) => new THREE.Vector4(...dressRow(s))), 'vec4');
    const kind = varying(table.element(T.int(min(kindV, SLOT - 1))).xy);
    const base = ground.colorNode!;
    ground.colorNode = mix(base, clamp(d({ color: base, at: w }), 0, 1), kind.x);
    ground.needsUpdate = true;
    marksDressed(d);
  };
  return { ground, marks, solid, wire, pixel, dress };
}
