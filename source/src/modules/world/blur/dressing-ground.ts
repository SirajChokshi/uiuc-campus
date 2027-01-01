
import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import { keepTrying } from '../../../core/texture-retry.ts';
import type { Quality } from '../../../core/types.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { holdOnGpu, refill } from '../sparse-layers.ts';

type N = any;
const T = TSL as N;

const SIZE: Record<Quality, number> = { low: 0, medium: 0, high: 1024, ultra: 1024 };
const FADE: [number, number] = [14, 32];
const SOIL = 'mat_dirt_soil';
export const CELLS: readonly { span: number; grain: number }[] = [
  { span: 3.8, grain: 0.6 }, { span: 2.6, grain: 0 }, { span: 9, grain: 1 }, { span: 3, grain: 0.6 },
];
const TILE = 1.8;
export const repeats = (cell: number) => Math.max(1, Math.round(CELLS[cell].span / TILE));
const SPREAD = 0.3;
const LIN = Float32Array.from({ length: 256 }, (_, i) => Math.pow(i / 255, 2.2));

function blur(src: Float32Array, n: number, r: number) {
  const tmp = new Float32Array(n * n), out = new Float32Array(n * n), w = 2 * r + 1;
  const pass = (a: Float32Array, b: Float32Array, step: number, row: number) => {
    for (let j = 0; j < n; j++) {
      const o = j * row, at = (i: number) => a[o + (((i % n) + n) % n) * step];
      let s = 0;
      for (let i = -r; i <= r; i++) s += at(i);
      for (let i = 0; i < n; i++) { b[o + i * step] = s / w; s += at(i + r + 1) - at(i - r); }
    }
  };
  pass(src, tmp, 1, n); pass(tmp, out, n, 1);
  return out;
}

function* packing(albedo: ArrayLike<number>, normal: ArrayLike<number>, n: number, out: Uint8Array) {
  const L = new Float32Array(n * n), k = Math.max(1, n >> 6), m = n / k, C = new Float32Array(m * m), rows = 32;
  for (let y = 0; y < n; y++) {
    const r = Math.floor(y / k) * m;
    for (let x = 0; x < n; x++) {
      const i = y * n + x, l = (L[i] = LIN[albedo[i * 4]] * 0.3 + LIN[albedo[i * 4 + 1]] * 0.6 + LIN[albedo[i * 4 + 2]] * 0.1);
      C[r + Math.floor(x / k)] += l / (k * k);
    }
    if (y % rows === rows - 1) yield;
  }
  const B = blur(C, m, Math.max(1, m >> 4));
  let sq = 0;
  for (let y = 0; y < n; y++) {
    const fy = (y + 0.5) / k - 0.5, y0 = Math.floor(fy), v = fy - y0, r0 = ((y0 + m) % m) * m, r1 = ((y0 + 1) % m) * m;
    for (let x = 0; x < n; x++) {
      const fx = (x + 0.5) / k - 0.5, x0 = Math.floor(fx), u = fx - x0, c0 = (x0 + m) % m, c1 = (x0 + 1) % m;
      const mean = (B[r0 + c0] * (1 - u) + B[r0 + c1] * u) * (1 - v) + (B[r1 + c0] * (1 - u) + B[r1 + c1] * u) * v;
      const d = (L[y * n + x] = L[y * n + x] / Math.max(mean, 1e-3) - 1);
      sq += d * d;
    }
    if (y % rows === rows - 1) yield;
  }
  const gain = Math.min(4, SPREAD / Math.max(Math.sqrt(sq / L.length), 1e-3)) * 127.5;
  for (let i = 0; i < L.length; i++) {
    const o = i * 4;
    out[o] = normal[o]; out[o + 1] = normal[o + 1];
    out[o + 2] = Math.max(0, Math.min(255, Math.round(128 + L[i] * gain))); out[o + 3] = 255;
    if (i % (n * rows * 2) === n * rows * 2 - 1) yield;
  }
}

export function packGrain(albedo: ArrayLike<number>, normal: ArrayLike<number>, n: number): Uint8Array {
  const out = new Uint8Array(n * n * 4);
  for (const _ of packing(albedo, normal, n, out));
  return out;
}

async function packGently(albedo: ArrayLike<number>, normal: ArrayLike<number>, n: number) {
  const out = new Uint8Array(n * n * 4);
  let t = performance.now();
  for (const _ of packing(albedo, normal, n, out)) if (performance.now() - t > 3) { await new Promise((r) => setTimeout(r, 0)); t = performance.now(); }
  return out;
}

export interface GroundTaps { a: N; b: N; d: N }

export function groundGrain(lib: Partial<MaterialsService> | undefined, q: Quality, aniso: number) {
  const n = SIZE[q] ?? 0;
  if (!n || !lib?.surfacePixels) return { over: (t: GroundTaps, ..._: N[]) => t, load: () => {} };
  const px = new Uint8Array(n * n * 4);
  new Uint32Array(px.buffer).fill(0xff808080);
  const tex = new THREE.DataTexture(px, n, n);
  tex.name = 'world.infra.construction.grain';
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = aniso;
  tex.needsUpdate = true;
  holdOnGpu(tex);
  let asked = false;
  const load = () => {
    if (asked) return;
    asked = true;
    const get = async () => { const s = await lib.surfacePixels!(SOIL, { resolution: n, exact: true, strict: true }); return s.size === n ? packGently(s.albedo, s.normal, n) : undefined; };
    const put = (d: Uint8Array | undefined) => { if (d) refill(tex, d); };
    get().then(put, (e) => { console.warn('[infra] ground grain', e); keepTrying(get, put); });
  };
  const over = ({ a, b, d }: GroundTaps, cell: N, uv: N, plain: N): GroundTaps => {
    const pick = (f: (i: number) => number) => T.select(cell.lessThan(0.5), f(0), T.select(cell.lessThan(1.5), f(1), T.select(cell.lessThan(2.5), f(2), f(3))));
    const st = uv.mul(pick(repeats));
    const g = T.Fn(() => {
      const dx = st.dFdx().toVar(), dy = st.dFdy().toVar(), out = T.vec3(0).toVar();
      const near = T.oneMinus(T.smoothstep(FADE[0], FADE[1], T.length(T.positionView))).mul(T.oneMinus(plain)).mul(pick((i) => CELLS[i].grain)).toVar();
      T.If(near.greaterThan(0), () => {
        const k = near.mul(T.smoothstep(0.3, 0.7, d.g));
        out.assign(T.texture(tex, st).grad(dx, dy).rgb.sub(128 / 255).mul(2).mul(k));
      });
      return out;
    })().toVar();
    return {
      a: T.vec4(a.rgb.mul(g.z.add(1)), a.a),
      b: T.vec4(T.clamp(b.rg.add(g.xy.mul(0.6)), 0, 1), b.ba),
      d: T.vec4(T.clamp(d.r.add(g.z.mul(0.25).mul(T.step(1.5, cell).mul(T.step(cell, 2.5)))), 0, 1), d.gba),
    };
  };
  return { over, load };
}
