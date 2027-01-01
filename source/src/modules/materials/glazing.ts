import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../core/types.ts';
import type { EnvService } from '../render/api.ts';
import { behindGlass, farBehind } from './glazing-behind.ts';
import { keepTrying } from '../../core/texture-retry.ts';
import { uploadOnce } from './once.ts';

type N = any;
const T: N = TSL;
const { Fn, If, float, int, vec2, vec3, vec4, mix, max, min, abs, fract, floor, step, select, smoothstep, saturate, dot, normalize, cross, length, texture, luminance } = T;
type F = number | N;
const f = (v: F): N => (typeof v === 'number' ? float(v) : v);

export const GLAZING_ROOM = { office: 0, home: 1, shop: 2, hall: 3 } as const;
export type GlazingRoom = (typeof GLAZING_ROOM)[keyof typeof GLAZING_ROOM];

const FW = 256, FH = 192;
const STREET_W = 128, STREET_H = 32;

const shared = (v: unknown): N => T.uniform(v).setGroup(T.renderGroup);

export const glazingLights = {
  occupancy: shared(new THREE.Vector4(1, 1, 1, 1)) as THREE.UniformNode<'vec4', THREE.Vector4>,
  brightness: shared(1) as THREE.UniformNode<'float', number>,
  daytime: shared(0.5) as THREE.UniformNode<'float', number>,
  dirt: shared(1) as THREE.UniformNode<'float', number>,
};
const schedule = shared(new THREE.Vector4(1, 1, 1, 1));

export function occupancyAt(hour: number): [number, number, number, number] {
  const h = ((hour % 24) + 24) % 24;
  const curve = (k: number[]) => { const i = Math.floor(h); return k[i] + (k[(i + 1) % 24] - k[i]) * (h - i); };
  return CURVES.map(curve) as [number, number, number, number];
}
const CURVES = [
    [0.45, 0.35, 0.3, 0.3, 0.3, 0.35, 0.5, 0.8, 1.2, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.4, 1.3, 1.2, 1.1, 1, 0.95, 0.85, 0.7, 0.55],
    [0.7, 0.5, 0.35, 0.28, 0.25, 0.3, 0.45, 0.7, 0.7, 0.6, 0.5, 0.5, 0.5, 0.5, 0.5, 0.55, 0.7, 0.85, 0.95, 1, 1.05, 1.05, 1, 0.85],
    [0.6, 0.45, 0.35, 0.3, 0.3, 0.3, 0.45, 0.7, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.85, 0.75],
    [0.75, 0.7, 0.65, 0.65, 0.65, 0.7, 0.8, 0.9, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 1, 0.95, 0.9, 0.8],
];


interface Maps { layers: THREE.DataArrayTexture; noise: THREE.DataTexture; streetH: number; streetLod: number; ready: Promise<void> }

const CELL = [192, 128] as const, STREET_CELLS = [8, 3] as const, STREET_LOD = 4;
const cache = new Map<number, Maps>();

function filtered<X extends THREE.DataTexture | THREE.DataArrayTexture>(t: X, srgb: boolean): X {
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

async function decode(url: string, w: number, h: number) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`glazing: ${url} ${res.status}`);
  const bmp = await createImageBitmap(await res.blob());
  const g = new OffscreenCanvas(w, h).getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high'; g.drawImage(bmp, 0, 0, w, h); bmp.close();
  return g.getImageData(0, 0, w, h).data;
}

function noiseMap(n: number) {
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  const d = new Uint8Array(n * n * 4);
  const acc = new Float32Array(n * n);
  const layer = (cx: number, cy: number, amp: number) => {
    const L = Float32Array.from({ length: cx * cy }, rnd);
    for (let y = 0; y < n; y++) {
      const fy = (y / n) * cy, y0 = Math.floor(fy), y1 = (y0 + 1) % cy; let ty = fy - y0; ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < n; x++) {
        const fx = (x / n) * cx, x0 = Math.floor(fx), x1 = (x0 + 1) % cx; let tx = fx - x0; tx = tx * tx * (3 - 2 * tx);
        const a = L[y0 * cx + x0] + (L[y0 * cx + x1] - L[y0 * cx + x0]) * tx, b = L[y1 * cx + x0] + (L[y1 * cx + x1] - L[y1 * cx + x0]) * tx;
        acc[y * n + x] += (a + (b - a) * ty) * amp;
      }
    }
  };
  const spec: [number, number, number][][] = [
    [[4, 4, 0.5], [8, 8, 0.3], [16, 16, 0.2]],
    [[12, 12, 0.45], [24, 24, 0.35], [48, 48, 0.2]],
    [[48, 48, 0.5], [96, 96, 0.5]],
    [[40, 2, 0.6], [90, 4, 0.4]],
  ];
  spec.forEach((oct, c) => {
    acc.fill(0);
    for (const o of oct) layer(Math.min(o[0], n / 2), Math.min(o[1], n / 2), o[2]);
    for (let i = 0; i < n * n; i++) d[i * 4 + c] = Math.max(0, Math.min(255, (acc[i] - 0.5) * 2.1 * 255 + 128));
  });
  const t = filtered(new THREE.DataTexture(d, n, n), false);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function maps(scale: number): Maps {
  let m = cache.get(scale);
  if (m) return m;
  const w = FW * scale, h = FH * scale, sw = 1536 * scale, sh = 384 * scale, n = w * h;
  const rd = new Uint8Array(n * 4 * STREET_CELLS[0] * STREET_CELLS[1]), px32 = new Uint32Array(rd.buffer);
  const layers = filtered(new THREE.DataArrayTexture(rd, w, h, rd.length / (n * 4)), true);
  const load = () => decode(new URL('./glazing-street.webp', import.meta.url).href, sw, sh * 2);
  const fill = (b: Uint8ClampedArray) => {
    const b32 = new Uint32Array(b.buffer);
    const cw = CELL[0] * scale, ch = CELL[1] * scale, mx = (w - cw) / 2, my = (h - ch) / 2;
    for (let cy = 0; cy < STREET_CELLS[1]; cy++) for (let cx = 0; cx < STREET_CELLS[0]; cx++) for (let y = 0; y < h; y++) {
      const row = sh - 1 - Math.min(sh - 1, Math.max(0, cy * ch + y - my)), o = (cy * STREET_CELLS[0] + cx) * n + y * w;
      for (let x = 0; x < w; x++) {
        const i = row * sw + ((cx * cw + x - mx + sw) % sw);
        px32[o + x] = b32[i]; rd[(o + x) * 4 + 3] = b[(i + sw * sh) * 4];
      }
    }
    layers.needsUpdate = true;
    uploadOnce(layers);
  };
  const ready = load().then(fill, (e) => { console.warn(e); keepTrying(load, fill); });
  cache.set(scale, (m = { layers, noise: noiseMap(scale < 1 ? 128 : 256), streetH: sh, streetLod: STREET_LOD + Math.log2(scale), ready }));
  return m;
}


const hash3 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  const r = q.add(dot(q, q.yxz.add(33.33))).toVar();
  return fract(r.xxy.add(r.yxx).mul(r.zyx)).toVar();
};
export const glazingHash = hash3, glazingSchedule: N = schedule;
const byRoom = (k: N, v: readonly F[]): N => select(k.lessThan(0.5), f(v[0]), select(k.lessThan(1.5), f(v[1]), select(k.lessThan(2.5), f(v[2]), f(v[3]))));
const pick = (k: N, v: N): N => byRoom(k, [v.x, v.y, v.z, v.w]);

export interface GlazingPoint {
  at: N;
  size: N;
  roomAt?: N;
  roomSize?: N;
  windowId?: N;
  roomId?: N;
  room?: F;
  seed?: F;
  panes?: N;
  edge?: N;
  tint?: N;
  coating?: F;
  occupancy?: F;
  lit?: F;
  lampColor?: N;
  spanAt?: N;
  spanSize?: N;
  coverings?: F;
  dirt?: F;
  sunlight?: F;
  height?: F;
  facade?: N;
  position?: N;
  normal?: N;
  tangent?: N;
  view?: N;
  pixel?: N;
}

export interface GlazingSurface {
  color: N; roughness: N; metalness: N; emissive: N; ao: N; normal: N;
  spill: N;
}

export interface GlazingMaterialOptions {
  room?: GlazingRoom;
  cell?: [number, number];
  opening?: [number, number];
  sill?: number;
  bays?: number;
  tint?: THREE.ColorRepresentation;
  coating?: number;
  occupancy?: number;
  coverings?: number;
  dirt?: number;
  seed?: number;
}

export interface Glazing {
  readonly ready: Promise<void>;
  shade(p: GlazingPoint): GlazingSurface;
  distant(p: Pick<GlazingPoint, 'room' | 'tint' | 'coating' | 'occupancy' | 'lit' | 'lampColor' | 'normal'>): GlazingSurface;
  readonly noise: { data: Uint8Array; n: number };
  withNoise(at: (uv: N, level: N) => N): Glazing;
  material(o?: GlazingMaterialOptions): THREE.MeshStandardNodeMaterial;
}

const framed = (n: N): N => {
  const hz = length(n.xz);
  return select(hz.greaterThan(0.05), vec3(n.z, 0, n.x.negate()).div(max(hz, 0.05)), vec3(1, 0, 0)).toVar();
};

export function createGlazing(o: { env?: EnvService; quality?: Quality } = {}, hosted?: (uv: N, level: N) => N): Glazing {
  const q = o.quality ?? 'high', low = q === 'low', high = q === 'high' || q === 'ultra';
  const M = maps(low ? 0.25 : q === 'medium' ? 0.5 : 1);
  const noiseAt = (uv: N, level: N): N => (hosted ? hosted(uv, level) : texture(M.noise, uv).level(level));
  const U: N = o.env?.uniforms;
  const night: N = U?.night ?? float(0), sun: N = U?.sunDirection ?? vec3(0.48, 0.78, 0.4);
  const amb: N = U?.ambientColor ?? vec3(0.34, 0.36, 0.4), key: N = U?.lightColor ?? vec3(3.6, 3.4, 3.1);
  if (o.env) {
    const env = o.env;
    schedule.value.set(...occupancyAt(env.time));
    schedule.onRenderUpdate(() => schedule.value.set(...occupancyAt(env.time)));
  } else schedule.value.set(...occupancyAt(20));
  const share: N = vec4(schedule).mul(glazingLights.occupancy);
  const gain: N = float(glazingLights.brightness);

  const optics = (p: Partial<GlazingPoint>) => {
    const tint = vec3(p.tint ?? vec3(0.03, 0.042, 0.052)).toVar(), coat = saturate(f(p.coating ?? 0)).toVar();
    const lum = luminance(tint).max(0.004).toVar();
    const hue = tint.div(lum).clamp(0.5, 1.8).toVar();
    const f0 = mix(0.12, 0.17, coat).mul(lum.div(0.05).sqrt().clamp(0.85, 1.35));
    const f0c = mix(vec3(1), hue, mix(0.35, 0.6, coat)).mul(f0).min(0.4).toVar();
    const trans = mix(vec3(0.94, 1, 0.98), hue, mix(0.18, 0.4, coat)).mul(mix(0.8, 0.36, coat)).toVar();
    return { coat, f0c, trans };
  };
  const dusk = smoothstep(0.12, 0.6, night);
  const sky = mix(vec3(luminance(amb)), amb, 0.55);
  const lampOf = (k: N) => byRoom(k, [vec3(1, 0.86, 0.7), vec3(1, 0.68, 0.4), vec3(1, 0.8, 0.58), vec3(1, 0.84, 0.66)]);

  function distant(p: Parameters<Glazing['distant']>[0]): GlazingSurface {
    const k = f(p.room ?? 0).toVar(), { f0c, trans } = optics(p);
    const lit = (p.lit !== undefined ? f(p.lit) : saturate(f(p.occupancy ?? 0.4).mul(pick(k, share)))).toVar();
    const avg = farBehind(sky, vec3(p.lampColor ?? lampOf(k)));
    return {
      color: f0c.mul(0.8).toVar(), roughness: float(0.25).toVar(), metalness: float(1).toVar(), ao: float(0.7).toVar(),
      emissive: avg.day.mul(trans).mul(dusk.oneMinus()).add(avg.lamp.mul(lit).mul(dusk).mul(gain)).toVar(),
      normal: vec3(p.normal ?? T.normalWorldGeometry).toVar(), spill: vec3(0).toVar(),
    };
  }

  function shade(p: GlazingPoint): GlazingSurface {
    const P = vec3(p.position ?? T.positionWorld).toVar(), Ng = normalize(p.normal ?? T.normalWorldGeometry).toVar();
    const Tg = p.tangent ? vec3(p.tangent).toVar() : framed(Ng), Bg = cross(Ng, Tg).toVar();
    const V = vec3(p.view ?? normalize(P.sub(T.cameraPosition))).toVar();
    const at = vec2(p.at).toVar(), size = max(vec2(p.size), vec2(0.1)).toVar(), half = size.mul(0.5).toVar();
    const px = (p.pixel ? float(p.pixel) : max(T.fwidth(at.x), T.fwidth(at.y)).max(1e-4)).toVar();
    const rId = vec2(p.roomId ?? vec2(0)).toVar(), k = f(p.room ?? 0).toVar(), seed = f(p.seed ?? 0).toVar();
    const home = step(0.5, k).mul(step(k, 1.5)).toVar(), office = step(k, 0.5).toVar();
    const rSize = max(vec2(p.roomSize ?? size.add(vec2(1.6, 1.4))), vec2(0.5)).toVar();
    const rAt = vec2(p.roomAt ?? at.add(vec2(rSize.x.mul(0.5), half.y.add(0.9)))).toVar();
    const { coat, f0c, trans } = optics(p);

    const st = vec3(dot(sun, Tg), dot(sun, Bg), dot(sun, Ng)).toVar();
    const sunIn = max(st.z, 0).mul(f(p.sunlight ?? 1)).mul(smoothstep(0, 0.06, sun.y)).toVar();

    const so = fract(vec2(seed.mul(0.1371), seed.mul(0.2913))).mul(97).toVar();
    const b = hash3(so.add(11.3));
    const z = hash3(vec2(floor(rId.x.add(rId.y.mul(home)).div(mix(3, 2, home))), rId.y).add(so).add(5.1));
    const r1 = hash3(rId.add(so)), r2 = hash3(rId.mul(1.37).add(so.yx).add(23.7));
    const wid = (p.windowId !== undefined ? float(p.windowId) : float(0)).mul(vec2(5.3, 1.9)).toVar();
    const w1 = hash3(rId.mul(3.1).add(wid).add(so).add(41));

    const dist = max(length(P.sub(T.cameraPosition)), 1).toVar();
    const spS = (p.spanSize ? max(vec2(p.spanSize), vec2(0.1)) : size).toVar(), spAt = vec2(p.spanAt ?? at).toVar();
    const nightK = dusk.toVar();
    const pLit = saturate(f(p.occupancy ?? byRoom(k, [0.4, 0.5, 0.85, 0.4])).mul(pick(k, share)).mul(mix(1, 1.1, home))).toVar();
    const flatOn = fract(floor(rId.x.add(rId.y).div(2)).mul(0.618).add(rId.y.mul(0.414)).add(b.y).add(z.x.mul(0.15)));
    const roomOn = mix(r1.y, fract(rId.x.mul(0.414).add(rId.y.mul(0.732)).add(b.x).add(r1.y.mul(0.2))), home);
    const draw = select(fract(r1.z.mul(17.3).add(r2.y.mul(3.1))).lessThan(byRoom(k, [0.6, 0.5, 0.7, 0.8])), mix(z.x, flatOn, home), roomOn);
    const occupied = (p.lit !== undefined ? f(p.lit) : step(draw, pLit)).toVar();
    const wake = smoothstep(r1.z.mul(0.3).add(0.05), r1.z.mul(0.3).add(0.3), night).toVar();
    const dayside = occupied.mul(byRoom(k, [0.8, 0.15, 1, 1])).mul(glazingLights.daytime).min(1).mul(0.12);
    const on = max(occupied.mul(wake), dayside).toVar();
    const lampC = vec3(1).toVar();
    if (p.lampColor) lampC.assign(p.lampColor);
    else {
      const warm = mix(vec3(1, 0.58, 0.28), vec3(1, 0.8, 0.58), mix(z.z, r2.x, 0.3).mul(1.3).min(1));
      const cool = mix(vec3(1, 0.8, 0.6), vec3(0.9, 0.95, 1), saturate(b.z.mul(1.2).add(r2.x.sub(0.5).mul(0.5))));
      const led = fract(r2.y.mul(13.7).add(r1.y.mul(5.1))).toVar();
      const neon = select(led.lessThan(0.015), vec3(0.75, 0.55, 1), select(led.lessThan(0.03), vec3(0.55, 0.72, 1), vec3(1, 0.55, 0.55)));
      const homeC = select(led.lessThan(0.04), neon, select(z.z.greaterThan(0.8), vec3(0.86, 0.93, 1), mix(vec3(1, 0.68, 0.42), vec3(1, 0.86, 0.7), mix(z.z, r2.x, 0.5).mul(1.2).min(1))));
      lampC.assign(byRoom(k, [cool, homeC, mix(warm.add(vec3(0, 0.1, 0.12)), cool, step(0.5, b.z)), cool]));
    }

    const lowLamp = step(r2.z, mix(0.12, 0.25, home)).mul(office.add(home)).toVar();
    const steady = mix(0.7, 1.2, fract(r1.x.mul(7.31))).toVar();
    const inside = behindGlass({
      at: spAt, size: spS, px, id: rId, b, r1, r2, home, coverings: f(p.coverings ?? step(k, 1.5)),
      open: step(1.5, k), sky, key, sunIn, night: nightK, on, lamp: lampC, gain, steady, lowLamp,
    });

    const panes = max(vec2(p.panes ?? vec2(max(1, floor(size.x.div(1.6).add(0.5))), 1)), vec2(1)).toVar();
    const psize = size.div(panes).toVar();
    const pc = at.add(half).div(psize).toVar(), pid = floor(pc).clamp(vec2(0), panes.sub(1)).toVar(), pl = pc.sub(pid).clamp(0, 1).mul(2).sub(1).toVar();
    const ph = hash3(pid.add(wid.mul(1.3)).add(rId.mul(7.7)).add(so.yx).add(3.3));
    const fac = vec2(p.facade ?? rAt.add(rId.mul(rSize))).toVar();
    const nlod = T.log2(max(px.mul(256 / 3), 1)).toVar();
    const nz = noiseAt(fac.div(3).add(so), nlod).toVar();
    const keep = smoothstep(0.3, 0.08, px.div(min(psize.x, psize.y))).toVar();

    const tilt = mix(w1.yz, ph.xy, 0.45).sub(0.5).mul(mix(0.05, 0.025, coat)).toVar();
    if (!low) {
      tilt.addAssign(pl.mul(ph.z.sub(0.5)).mul(mix(0.015, 0.035, coat)));
      tilt.addAssign(nz.r.sub(0.5).mul(mix(0.006, 0.003, coat)));
    }
    tilt.mulAssign(keep);
    let drops: N = float(0);
    if (high && U?.rain) {
      const dr = float(0).toVar();
      If(U.rain.greaterThan(0.05).and(px.lessThan(0.006)), () => {
        const g = fac.mul(vec2(40, 22)), id = floor(g), h = hash3(id);
        const off = fract(g).sub(0.5).sub(h.xy.sub(0.5).mul(0.4));
        dr.assign(smoothstep(0.2, 0.1, length(off.mul(vec2(1, 1.4)))).mul(step(h.z, U.rain.mul(0.6))));
        tilt.addAssign(off.mul(dr).mul(1.5));
      });
      drops = dr;
    }
    const pn = normalize(Ng.add(Tg.mul(tilt.x)).add(Bg.mul(tilt.y))).toVar();

    const edge = (p.edge ? float(p.edge) : min(pl.x.abs().oneMinus().mul(psize.x), pl.y.abs().oneMinus().mul(psize.y)).mul(0.5)).max(0).toVar();
    const grime = f(p.dirt ?? byRoom(k, [0.45, 0.55, 0.35, 0.6])).mul(mix(1, 0.6, coat)).mul(ph.z.mul(0.8).add(0.6)).mul(glazingLights.dirt).toVar();
    const above = pl.y.add(1).mul(psize.y).mul(0.5), below = half.y.sub(at.y);
    const dirt = grime.mul(
      smoothstep(0.07, 0, edge).mul(nz.g.mul(0.7).add(0.3)).mul(0.5)
        .add(smoothstep(0.3, 0, above).mul(nz.g).mul(0.6))
        .add(smoothstep(0.6, 1, nz.a).mul(smoothstep(0.4, 0.8, nz.g)).mul(smoothstep(1.2, 0, below)).mul(0.3))
        .add(nz.r.mul(0.08)).add(low ? float(0) : smoothstep(0.7, 1, nz.b).mul(0.06)),
    ).clamp(0, 0.8).toVar();

    const ndv = max(dot(V, pn).negate(), 0).toVar();
    const fr = ndv.oneMinus().pow(4).mul(1.5).min(1).toVar();
    const F0 = f0c.mul(ph.y.mul(0.3).add(0.85).mul(mix(1, 0.6, dirt))).toVar();
    const fres = mix(F0, vec3(1), fr).toVar(), fr5 = ndv.oneMinus().pow(5).toVar();
    const R = T.reflect(V, pn).toVar();
    const h0 = max(p.height !== undefined ? f(p.height) : rAt.y, 0.5).toVar();

    const out = max(dot(R, Ng), 0.35).toVar();
    const far = mix(26, 36, b.x).toVar(), along = far.div(out).toVar();
    const sy = h0.add(R.y.mul(along)).toVar();
    const sx = dot(P, Tg).add(dot(R, Tg).mul(along)).add(dot(Ng, vec3(37, 0, 91))).add(b.z.mul(STREET_W));
    const tall = mix(0.95, 1.4, fract(b.y.mul(5.3))).toVar();
    const slod = T.log2(max(px.mul(along.div(dist).add(1)).mul(M.streetH / STREET_H), 1)).add(0.5);
    const st0 = vec2(fract(sx.div(STREET_W)), sy.div(tall.mul(STREET_H)).clamp(0.01, 0.99)).mul(vec2(...STREET_CELLS)).toVar();
    const sc = floor(st0).min(vec2(STREET_CELLS[0] - 1, STREET_CELLS[1] - 1)).toVar();
    const suv = st0.sub(sc).sub(0.5).mul(vec2(CELL[0] / FW, CELL[1] / FH)).add(0.5);
    const refl = texture(M.layers, suv).depth(int(sc.y.mul(STREET_CELLS[0]).add(sc.x).add(0.5))).level(slod.min(M.streetLod)).toVar();
    const ground = smoothstep(0.3, -0.3, sy).toVar();
    const block = max(refl.a, ground).toVar();
    const opp = vec3(sky).mul(1.4).add(vec3(key).mul(max(st.z.negate(), 0).mul(0.25).add(0.06))).mul(nightK.mul(0.85).oneMinus()).toVar();
    const groundC = mix(vec3(0.16, 0.155, 0.15), vec3(0.1, 0.13, 0.06), smoothstep(0.45, 0.6, nz.r.mul(0.3).add(b.x.mul(0.6))));
    const rl = luminance(refl.rgb).toVar();
    const seen = refl.rgb.div(rl.mul(1.0).add(0.62)).mul(refl.a).toVar();
    const scene = mix(mix(vec3(luminance(seen)), seen, 0.6), groundC, ground).mul(opp)
      .add(vec3(1, 0.7, 0.4).mul(nightK).mul(block).mul(0.004));
    const cuv = R.xz.div(max(R.y, 0).add(0.25)).mul(0.6);
    const cl = noiseAt(cuv, float(0.5)).toVar();
    const cloud = smoothstep(0.58, 0.72, cl.r.mul(0.6).add(cl.g.mul(0.3)).add(cl.b.mul(0.1))).mul(smoothstep(0.05, 0.25, R.y)).mul(block.oneMinus()).mul(nightK.oneMinus()).mul(0.6).toVar();
    const cloudC = vec3(luminance(sky)).mul(2.6).add(vec3(key).mul(0.2));
    const mirror = scene.add(cloudC.mul(cloud)).mul(fres);

    const adapt = mix(trans, mix(vec3(luminance(trans)), trans, 0.35).sqrt().mul(0.85), nightK);
    const passed = inside.mul(adapt).mul(luminance(fres).oneMinus()).mul(dirt.mul(0.6).oneMinus());
    const dust = vec3(0.5, 0.47, 0.42).mul(vec3(sky).mul(0.9).add(vec3(key).mul(sunIn).mul(0.25))).mul(dirt).mul(0.35)
      .add(vec3(sky).mul(drops).mul(0.3));
    return {

      color: fres.sub(fr5).div(fr5.oneMinus().max(0.05)).clamp(0, 1).mul(nightK.mul(0.6).oneMinus()).toVar(),
      roughness: mix(ph.x.mul(0.04).add(0.07), 0.4, dirt).add(keep.oneMinus().mul(0.06)).toVar(),
      metalness: float(1).toVar(),
      emissive: passed.add(mirror).add(dust).toVar(),
      ao: mix(block.oneMinus().mul(cloud.mul(0.6).oneMinus()), 0.55, nightK).toVar(),
      normal: pn,
      spill: lampC.mul(occupied.mul(wake)).mul(gain).mul(mix(steady, 0.5, lowLamp)).mul(0.3).toVar(),
    };
  }

  function material(mo: GlazingMaterialOptions = {}): THREE.MeshStandardNodeMaterial {
    const [cw, ch] = mo.cell ?? [3, 3.4], [ow, oh] = mo.opening ?? [cw, ch], sill = mo.sill ?? (ch - oh) / 2;
    const bays = mo.bays ?? (mo.opening ? 1 : Math.max(1, Math.round(4 / cw)));
    const shared = bays > 1 && !mo.opening;
    const outR = float(0).toVar('glzR'), outE = vec3(0).toVar('glzE'), outA = float(1).toVar('glzA'), outN = vec3(0, 0, 1).toVar('glzN');
    const tint = mo.tint === undefined ? undefined : new THREE.Color(mo.tint);
    const body = Fn(() => {
      const uv = T.uv().toVar(), cell = vec2(cw, ch), room = vec2(cw * bays, ch);
      const id = floor(uv.div(cell)).toVar(), rid = floor(uv.div(room)).toVar(), ra = uv.sub(rid.mul(room)).toVar();
      const px = max(T.fwidth(uv.x), T.fwidth(uv.y)).max(1e-4).toVar();
      const s = shade({
        ...(shared ? { spanAt: ra.sub(room.mul(0.5)), spanSize: room } : {}),
        at: uv.sub(id.mul(cell)).sub(vec2(cw / 2, sill + oh / 2)), size: vec2(ow, oh), roomAt: ra, roomSize: room, roomId: rid, windowId: id.x, panes: vec2(1, 1),
        room: mo.room, seed: mo.seed, coating: mo.coating, occupancy: mo.occupancy, coverings: mo.coverings, dirt: mo.dirt,
        tint: tint && vec3(tint.r, tint.g, tint.b), height: uv.y, facade: uv, pixel: px,
      });
      outR.assign(s.roughness); outE.assign(s.emissive); outA.assign(s.ao); outN.assign(s.normal);
      return vec4(s.color, 1);
    });
    const m = new THREE.MeshStandardNodeMaterial({ metalness: 1, roughness: 0.07 });
    m.name = 'glazing'; m.userData.weather = false;
    m.colorNode = body(); m.roughnessNode = outR; m.emissiveNode = outE; m.aoNode = outA;
    m.normalNode = T.transformNormalToView(outN);
    return m;
  }

  return { ready: M.ready, shade, distant, material, noise: { data: M.noise.image.data as Uint8Array, n: M.noise.image.width }, withNoise: (at) => createGlazing(o, at) };
}
