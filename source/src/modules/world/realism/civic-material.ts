import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';
import type { Quality } from '../../../core/types.ts';
import { layerWriter } from '../sparse-layers.ts';
import type { MaterialsService } from '../../materials/api.ts';
import { hash2, rng } from '../util.ts';
import { F } from './civic-kit.ts';
import { surfaceLayers } from '../../../core/hillclimb/mem/tmaps-layers.ts';

type N = any;
const T = TSL as N;

type Tex = 'smooth' | 'metal' | 'galv' | 'cast' | 'concrete' | 'stone' | 'wood' | 'pole' | 'cloth' | 'punched' | 'mesh' | 'led' | 'water';
const TEXS: Tex[] = ['smooth', 'metal', 'galv', 'cast', 'concrete', 'stone', 'wood', 'pole', 'cloth', 'punched', 'mesh', 'led', 'water'];
const WOODEN = new Set<Tex>(['wood', 'pole']);

type Look = [Tex, number, number, number, number, number, number?];
const LOOK: Record<keyof typeof F, Look> = {
  coat: ['smooth', 0.5, 0.1, 0.7, 1, 0.2], gloss: ['smooth', 0.36, 0, 0.7, 1, 0.15], galv: ['galv', 0.55, 0.65, 0.5, 0.8, 0.4], steel: ['metal', 0.34, 0.8, 0.5, 0.5, 0.25],
  concrete: ['concrete', 0.88, 0, 1.4, 1.3, 0.9], stone: ['stone', 0.8, 0, 1.2, 1.1, 0.8], wood: ['wood', 0.72, 0, 0.8, 0.8, 1.2], pole: ['pole', 0.92, 0, 1.0, 1.2, 1.8],
  plastic: ['smooth', 0.46, 0, 0.5, 0.6, 0.2], rubber: ['cast', 0.8, 0, 0.4, 0.5, 0.5], cloth: ['cloth', 0.9, 0, 0.2, 0, 0.8], glow: ['smooth', 0.25, 0, 1, 0, 0, 1], beacon: ['smooth', 0.2, 0, 1, 0, 0, 2],
  glass: ['smooth', 0.08, 0.2, 1, 0, 0], punched: ['punched', 0.52, 0.75, 0.0508, 0.8, 1.4], mesh: ['mesh', 0.6, 0.05, 0.12, 0.4, 1], iron: ['cast', 0.55, 0.25, 0.3, 1, 0.5],
  bronze: ['smooth', 0.45, 0.75, 0.8, 0.8, 0.25], water: ['water', 0.08, 0.3, 2.2, 0, 0.15], led: ['led', 0.18, 0.1, 0.1, 0, 0.5, 1], vinyl: ['smooth', 0.4, 0, 0.6, 0.6, 0.2],
};

function vnoise(out: Float32Array, n: number, px: number, py: number, seed: number, w: number) {
  const L = new Float32Array(px * py), C0 = new Int32Array(n), C1 = new Int32Array(n), A = new Float32Array(n);
  for (let i = 0; i < L.length; i++) L[i] = hash2(i % px, Math.floor(i / px), seed) * w;
  for (let x = 0; x < n; x++) { const fx = (x / n) * px, i = Math.floor(fx), u = fx - i; C0[x] = i % px; C1[x] = (i + 1) % px; A[x] = u * u * (3 - 2 * u); }
  for (let y = 0; y < n; y++) {
    const fy = (y / n) * py, j = Math.floor(fy), v = fy - j, b = v * v * (3 - 2 * v), r0 = (j % py) * px, r1 = ((j + 1) % py) * px, o = y * n;
    for (let x = 0; x < n; x++) {
      const c0 = C0[x], c1 = C1[x], a = A[x], t = L[r0 + c0] + (L[r0 + c1] - L[r0 + c0]) * a, d = L[r1 + c0] + (L[r1 + c1] - L[r1 + c0]) * a;
      out[o + x] += t + (d - t) * b;
    }
  }
}
function fbm(n: number, px: number, py: number, seed: number, oct = 4) {
  const out = new Float32Array(n * n);
  let tot = 0; const list: number[][] = [];
  for (let o = 0, w = 0.5; o < oct && px <= n / 2 && py <= n / 2; o++, px *= 2, py *= 2, w *= 0.5) { list.push([px, py, seed + o * 17, w]); tot += w; }
  for (const [x, y, s, w] of list) vnoise(out, n, x, y, s, w / tot);
  return out;
}

type Layer = Uint8Array;
const byte = (v: number) => (v < 0 ? 0 : v > 255 ? 255 : v);

function pixels(t: THREE.Texture | null | undefined, n: number): Uint8ClampedArray | null {
  const img = t?.image as { data?: ArrayLike<number>; width: number; height: number } | undefined;
  if (!img?.data || img.width < 64) return null;
  const { data: d, width: w, height: h } = img, ch = d.length / (w * h);
  if (ch < 3 || !(d instanceof Uint8Array || d instanceof Uint8ClampedArray)) return null;
  const out = new Uint8ClampedArray(n * n * 4).fill(255), k = Math.max(1, Math.min(4, Math.floor(w / n)));
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const sx = Math.floor(((x + 0.5) / n) * w - k / 2 + 0.5), sy = Math.floor(((y + 0.5) / n) * h - k / 2 + 0.5), o = (y * n + x) * 4;
    for (let c = 0; c < 3; c++) { let s = 0; for (let a = 0; a < k; a++) for (let b = 0; b < k; b++) s += d[((((sy + a + h) % h) * w) + ((sx + b + w) % w)) * ch + c]; out[o + c] = s / (k * k); }
  }
  return out;
}

function fromLib(lib: MaterialsService, key: string, n: number, grain: boolean, contrast = 1): Layer | null {
  if (!lib?.get) return null;
  const m = lib.get(key), a = pixels(m.map, n), nm = pixels(m.normalMap, n), r = pixels(m.roughnessMap, n);
  if (!a) return null;
  const L = new Float32Array(n * n);
  let mean = 0, rm = 0;
  for (let i = 0; i < n * n; i++) { L[i] = Math.pow((a[i * 4] * 0.3 + a[i * 4 + 1] * 0.6 + a[i * 4 + 2] * 0.1) / 255, 2.2) * (r ? 0.6 + (0.4 * r[i * 4]) / 255 : 1); mean += L[i]; if (r) rm += r[i * 4 + 1]; }
  mean = Math.max(1e-3, mean / (n * n)); rm /= n * n;
  let turn = false;
  if (grain) { let gx = 0, gy = 0; for (let y = 0; y < n - 1; y++) for (let x = 0; x < n - 1; x++) { const i = y * n + x; gx += Math.abs(L[i] - L[i + 1]); gy += Math.abs(L[i] - L[i + n]); } turn = gx > gy; }
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = turn ? x * n + y : y * n + x, o = (y * n + x) * 4;
    out[o] = byte(128 * (1 + (Math.min(2.5, L[i] / mean) - 1) * contrast));
    out[o + 1] = nm ? nm[i * 4 + (turn ? 1 : 0)] : 128; out[o + 2] = nm ? nm[i * 4 + (turn ? 0 : 1)] : 128;
    out[o + 3] = r ? byte(128 + (r[i * 4 + 1] - rm) * 1.5) : 128;
  }
  return out;
}

function synth(n: number, H: Float32Array, C: Float32Array, R: Float32Array, depth: number): Layer {
  const out = new Uint8Array(n * n * 4);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const i = y * n + x, dx = (H[y * n + ((x + 1) % n)] - H[y * n + ((x + n - 1) % n)]) * depth * (n / 256), dy = (H[((y + 1) % n) * n + x] - H[((y + n - 1) % n) * n + x]) * depth * (n / 256), l = Math.hypot(dx, dy, 1);
    out[i * 4] = byte(128 * C[i]); out[i * 4 + 1] = 128 - (127 * dx) / l; out[i * 4 + 2] = 128 - (127 * dy) / l; out[i * 4 + 3] = byte(128 + 510 * R[i]);
  }
  return out;
}
type Fields = [Float32Array, Float32Array, Float32Array];
const fields = (n: number, f: (x: number, y: number, i: number) => [number, number, number]): Fields => {
  const H = new Float32Array(n * n), C = new Float32Array(n * n), R = new Float32Array(n * n);
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { const i = y * n + x, v = f(x / n, y / n, i); H[i] = v[0]; C[i] = v[1]; R[i] = v[2]; }
  return [H, C, R];
};
const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function spangle(n: number) {
  const g = 12, R = rng(11), P = Array.from({ length: g * g }, () => [R(), R(), R()]);
  return fields(n, (x, y) => {
    const fx = x * g, fy = y * g, i = Math.floor(fx), j = Math.floor(fy);
    let d1 = 9, d2 = 9, v = 0;
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      const p = P[((j + b + g) % g) * g + ((i + a + g) % g)], d = Math.hypot(i + a + p[0] - fx, j + b + p[1] - fy);
      if (d < d1) { d2 = d1; d1 = d; v = p[2]; } else if (d < d2) d2 = d;
    }
    const e = ss(0, 0.06, d2 - d1);
    return [v * 0.3 + e * 0.3, 0.93 + v * 0.12, (v - 0.5) * 0.12];
  });
}
function grain(n: number, coarse: boolean) {
  const a = fbm(n, 2, coarse ? 24 : 32, 71, 3), b = fbm(n, 4, 6, 72, 3), c = coarse ? fbm(n, 3, 20, 73, 2) : null, R = rng(5);
  return fields(n, (_x, y, i) => {
    const ring = 0.5 + 0.5 * Math.sin((y * (coarse ? 30 : 40) + b[i] * 6 + a[i] * 3) * Math.PI * 2);
    const crack = c ? 1 - ss(0, 0.018, Math.abs(c[i] - 0.5)) : 0, br = c && b[i] > 0.42 ? crack : 0, s = R() * 0.04;
    return coarse ? [a[i] * 1.5 + ring * 0.3 - br * 1.5, (0.75 + a[i] * 0.45 + ring * 0.1 + s) * (1 - br * 0.6), (a[i] - 0.5) * 0.1] : [a[i] + ring * 0.4, 0.78 + a[i] * 0.35 + ring * 0.12 + s, (ring - 0.5) * 0.08];
  });
}
function speckle(n: number, seed: number, amt: number, p = 16) {
  const a = fbm(n, p, p, seed, 4), R = rng(seed);
  return fields(n, (_x, _y, i) => { const s = R() - 0.5; return [a[i] + s * 0.15, 1 + (a[i] - 0.5) * amt + s * amt * 0.3, (a[i] - 0.5) * 0.2]; });
}

function layer(t: Tex, lib: MaterialsService, n: number, cache: Map<string, Layer | null>): Layer {
  const own = (k: string) => (lib.info?.(k)?.asset === k || (lib.info?.(k)?.asset && !k.startsWith('mat_') && lib.info(k).asset !== lib.info(lib.info(k).key).asset) ? k : undefined);
  const get = (keys: (string | undefined)[], c = 1) => { for (const k of keys) if (k) { if (!cache.has(k)) cache.set(k, fromLib(lib, k, n, WOODEN.has(t), c)); const l = cache.get(k); if (l) return l; } return null; };
  const small = Math.min(n, 256);
  switch (t) {
    case 'smooth': return grow(synth(small, ...speckle(small, 3, 0.05, 32), 0.8), small, n);
    case 'cast': return grow(synth(small, ...speckle(small, 8, 0.14, 32), 1.6), small, n);
    case 'metal': return get(['steel'], 0.8) ?? grow(synth(small, ...speckle(small, 4, 0.1), 0.5), small, n);
    case 'galv': return grow(synth(small, ...spangle(small), 0.3), small, n);
    case 'concrete': return get(['concrete'], 1) ?? grow(synth(small, ...speckle(small, 5, 0.5, 8), 2), small, n);
    case 'stone': return get([own('mat_limestone_trim'), own('cast_stone'), 'concrete'], 1) ?? grow(synth(small, ...speckle(small, 6, 0.3, 8), 1), small, n);
    case 'wood': return get(['wood'], 1.2) ?? grow(synth(small, ...grain(small, false), 0.6), small, n);
    case 'pole': return synth(n, ...grain(n, true), 1.6);
    case 'cloth': { const m = 128; return grow(synth(m, ...fields(m, (x, y) => { const u = Math.floor(x * 32), v = Math.floor(y * 32), w = (u + v) % 2 ? Math.sin(((x * 32) % 1) * Math.PI) : Math.sin(((y * 32) % 1) * Math.PI); return [w, 0.85 + w * 0.25, 0]; }), 0.8), m, n); }
    case 'punched': {
      const m = 64, S = spangle(m);
      return grow(synth(m, ...fields(m, (x, y, i) => { const d = Math.hypot(((x * 2) % 1) - 0.5, y - 0.5) * 0.0254, hole = 1 - ss(0.005, 0.0062, d); return [-hole, S[1][i] * (1 - hole * 0.95), hole * 0.2]; }), 3), m, n);
    }
    case 'mesh': { const m = 128; return grow(synth(m, ...fields(m, (x, y) => { const a = Math.abs((((x * 3 + y * 6) % 1) + 1) % 1 - 0.5), b = Math.abs(((((x * 3 - y * 6) % 1) + 1) % 1) - 0.5), s = 1 - ss(0.08, 0.16, Math.min(0.5 - a, 0.5 - b)); return [s, 0.3 + s * 0.7, (1 - s) * 0.2]; }), 3), m, n); }
    case 'led': { const m = 128; return grow(synth(m, ...fields(m, (x, y) => { const d = Math.hypot((x * 4) % 1 - 0.5, (y * 4) % 1 - 0.5), s = 1 - ss(0.2, 0.34, d); return [s * 0.4, 0.45 + s * 1.5, 0]; }), 1), m, n); }
    case 'water': { const f = fbm(small, 6, 8, 31, 3); return grow(synth(small, ...fields(small, (_x, _y, i) => [f[i], 1, 0]), 6), small, n); }
    default: { const never: never = t; return never; }
  }
}
function grow(l: Layer, m: number, n: number): Layer {
  if (m === n) return l;
  if (n === m * 2) {
    const out = new Uint8Array(n * n * 4), W = m * 4;
    for (let y = 0; y < m; y++) {
      const r0 = y * W, r1 = ((y + 1) % m) * W, o0 = y * W * 4, o1 = o0 + W * 2;
      for (let x = 0; x < m; x++) {
        const i = x * 4, j = ((x + 1) % m) * 4, o = x * 8;
        for (let c = 0; c < 4; c++) {
          const a = l[r0 + i + c], b = l[r0 + j + c], d = l[r1 + i + c], e = l[r1 + j + c];
          out[o0 + o + c] = a; out[o0 + o + 4 + c] = (a + b) >> 1; out[o1 + o + c] = (a + d) >> 1; out[o1 + o + 4 + c] = (a + b + d + e) >> 2;
        }
      }
    }
    return out;
  }
  const out = new Uint8Array(n * n * 4), s = m / n, I = new Int32Array(n), J = new Int32Array(n), U = new Float32Array(n);
  for (let x = 0; x < n; x++) { const f = Math.max(0, (x + 0.5) * s - 0.5), i = Math.floor(f); I[x] = i * 4; J[x] = ((i + 1) % m) * 4; U[x] = f - i; }
  for (let y = 0; y < n; y++) {
    const r0 = I[y] * m, r1 = J[y] * m, v = U[y];
    for (let x = 0, o = y * n * 4; x < n; x++, o += 4) {
      const i = I[x], j = J[x], u = U[x];
      for (let c = 0; c < 4; c++) { const t = l[r0 + i + c] + (l[r0 + j + c] - l[r0 + i + c]) * u, d = l[r1 + i + c] + (l[r1 + j + c] - l[r1 + i + c]) * u; out[o + c] = t + (d - t) * v; }
    }
  }
  return out;
}

function weather(n = 256) {
  const a = fbm(n, 4, 4, 101, 5), b = fbm(n, 16, 16, 102, 4), c = fbm(n, 48, 3, 103, 3), d = fbm(n, 48, 48, 104, 3);
  const st = (f: Float32Array, i: number) => byte(((f[i] - 0.5) * 3 + 0.5) * 255), o = new Uint8Array(n * n * 4);
  for (let i = 0; i < n * n; i++) { o[i * 4] = st(a, i); o[i * 4 + 1] = st(b, i); o[i * 4 + 2] = st(c, i); o[i * 4 + 3] = st(d, i); }
  const t = new THREE.DataTexture(o, n, n);
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.anisotropy = 4; t.needsUpdate = true;
  return t;
}

export interface CivicMaterial {
  mat: THREE.MeshStandardNodeMaterial; night: N;
  need: (fins: Iterable<number>) => void;
}

export function civicMaterial(lib: MaterialsService, q: Quality): CivicMaterial {
  const n = q === 'medium' ? 256 : 512, px = n * n * 4, cache = new Map<string, Layer | null>();
  const tex = new THREE.DataArrayTexture(new Uint8Array(px * TEXS.length), n, n, TEXS.length);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 8; tex.needsUpdate = true;

  const looks = (Object.keys(F) as (keyof typeof F)[]).sort((a, b) => F[a] - F[b]).map((k) => LOOK[k]);
  const made = new Set<number>();
  const write = surfaceLayers(tex, layerWriter<Layer>(tex, (i, [d]) => { (tex.image.data as Uint8Array).set(d, i * px); tex.addLayerUpdate(i); tex.needsUpdate = true; }), 'civic');
  const need = (fins: Iterable<number>) => {
    for (const f of fins) {
      const i = TEXS.indexOf(looks[f][0]);
      if (made.has(i)) continue;
      made.add(i); write(i, [layer(TEXS[i], lib, n, cache)]);
    }
  };
  const A = T.uniformArray(looks.map((l) => new THREE.Vector4(TEXS.indexOf(l[0]), l[1], l[2], 1 / l[3])), 'vec4');
  const B = T.uniformArray(looks.map((l) => new THREE.Vector4(l[4], l[5], l[6] === 1 ? 1 : 0, l[6] === 2 ? 1 : 0)), 'vec4');

  const col = T.attribute('ccol', 'vec4'), aux = T.attribute('caux', 'vec4');
  const id = T.int(T.floor(aux.x.mul(255).add(0.5)));
  const a = T.varying(A.element(id)), b = T.varying(B.element(id));
  const lay = T.int(T.floor(a.x.add(0.5)));
  const uv = T.uv(), s = T.texture(tex, uv.mul(a.w)).depth(lay);
  const W = weather();
  const up = T.normalWorldGeometry.y, hgt = aux.z.mul(2.0), age = b.x, wp = T.positionWorld;
  const flat = T.step(0.7, T.abs(up)), fall = T.mix(T.vec2(wp.x.add(wp.z), wp.y), wp.xz.mul(1.3), flat);
  const w1 = T.texture(W, fall.mul(0.37)), w2 = T.texture(W, uv.mul(1.9).add(0.37));
  const tint = T.pow(col.rgb, T.vec3(2.2)), ao = col.a;
  const glow = b.z.add(b.w);

  const foot = T.smoothstep(0.0, 0.5, hgt.add(w1.r.sub(0.5).mul(0.3)).add(w2.a.sub(0.5).mul(0.12))).oneMinus();
  const wall = T.smoothstep(0.5, 0.9, T.abs(up)).oneMinus();
  const streak = T.smoothstep(0.6, 1.0, w1.b.mul(0.7).add(w1.r.mul(0.3))).mul(wall).mul(0.14);
  const dust = T.smoothstep(0.6, 0.95, up).mul(w1.r.mul(0.1).add(0.04));
  const dirt = T.clamp(foot.mul(0.38).add(streak).add(T.smoothstep(0.3, 0.8, ao).oneMinus().mul(0.15)).mul(age), 0, 0.7);
  const painted = T.step(a.z, 0.4).mul(T.step(a.y, 0.6)).mul(T.step(0.4, age));
  const chip = T.smoothstep(0.66, 0.74, aux.y.mul(w2.g.mul(0.5).add(w2.a.mul(0.5))).add(w1.g.sub(0.5).mul(0.3)).mul(painted.mul(0.5).add(0.45)).mul(T.step(0.4, age)));
  const wearCol = T.mix(tint.mul(1.25).add(0.03), T.vec3(0.12, 0.11, 0.1), painted);
  const base = tint.mul(s.r.mul(255 / 128)).mul(aux.w.sub(0.5).mul(T.select(b.y.greaterThan(1.1), 0.2, 0.04)).add(1)).mul(w1.r.sub(0.5).mul(0.1).mul(age).add(1));
  const dirty = T.mix(T.mix(base, T.vec3(0.32, 0.3, 0.27), T.clamp(dust.mul(age), 0, 0.4)), wearCol, chip);
  const albedo = T.mix(dirty, T.vec3(0.07, 0.058, 0.045), dirt);
  const rough = T.clamp(a.y.add(s.a.sub(0.5).mul(0.5)).add(w1.r.sub(0.5).mul(0.14)).add(w2.r.sub(0.5).mul(0.1)).add(dirt.mul(0.4)).add(dust.mul(age).mul(0.5)).sub(chip.mul(0.1)), 0.06, 1);

  const night: N = T.uniform(0);
  const m = new THREE.MeshStandardNodeMaterial();
  m.name = 'world.civic';
  const lensCol = T.mix(T.vec3(0.42, 0.42, 0.4), tint, 0.45).mul(s.r.mul(255 / 128)).mul(T.smoothstep(0.0, 0.2, T.max(tint.r, tint.b)).mul(0.85).add(0.08));
  const g = T.step(0.5, glow);
  m.colorNode = T.clamp(T.mix(albedo.mul(ao.mul(0.35).add(0.65)), lensCol, g), 0, 1);
  m.aoNode = ao;
  m.roughnessNode = T.mix(rough, a.y, g);
  m.metalnessNode = T.mix(a.z, 0.6, chip.mul(painted)).mul(dirt.oneMinus());
  const nxy = s.gb.mul(2).sub(1);
  m.normalNode = T.normalMap(T.vec3(s.gb, T.sqrt(T.max(T.float(1).sub(T.dot(nxy, nxy)), 0)).mul(0.5).add(0.5)), T.vec2(b.y, b.y));
  const facing = T.max(T.dot(T.normalView, T.positionViewDirection), 0).mul(0.6).add(0.4);
  m.emissiveNode = tint.mul(s.r.mul(255 / 128)).mul(facing).mul(b.z.mul(night).mul(4.5).add(b.w.mul(night.mul(3).add(0.9))));
  return { mat: m, night, need };
}
