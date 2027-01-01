import * as THREE from 'three/webgpu';
import * as TSL from 'three/tsl';

export type N = any;
export const T: N = TSL;
export const { If, float, int, vec2, vec3, vec4, ivec2, mix, max, min, clamp, smoothstep, saturate, dot, exp, pow, abs, fract, floor, sin, cos, length, normalize, texture, select, step, cross, reflect } = T;

export const lum = (c: N): N => dot(c, vec3(0.2126, 0.7152, 0.0722));
export const grey = (c: N, keep: N | number): N => mix(vec3(lum(c)), c, keep);
export const v3 = (c: readonly number[]): N => vec3(c[0], c[1], c[2]);
export const fade = (a: N | number, b: N | number, x: N): N => smoothstep(a, b, x).oneMinus();
export const uf = (v = 0): N => T.uniform(v).setGroup(T.renderGroup);
export const u3 = (x = 0, y = 0, z = 0): N => T.uniform(new THREE.Vector3(x, y, z)).setGroup(T.renderGroup);
export const peak = (c: N): N => max(c.r, max(c.g, c.b));
export const low = (c: N): N => min(c.r, min(c.g, c.b));
export const sq = (x: N): N => x.mul(x);
export const roll = (c: N, knee: N | number): N => { const x = lum(c).div(knee); return c.mul(T.inverseSqrt(x.mul(x).add(1))); };

export const hash3 = (p: N): N => {
  const q = fract(vec3(p.x, p.y, p.x).mul(vec3(0.1031, 0.103, 0.0973))).toVar();
  q.addAssign(dot(q, q.yxz.add(33.33)));
  return fract(q.xxy.add(q.yxx).mul(q.zyx));
};

export const line = (d: N, w: N, px: N): N => {
  const k = max(float(w), px.mul(0.35)).toVar(), f = max(px.mul(1.3), 0.0008).toVar();
  const c = saturate(min(d.add(f.mul(0.5)), k).sub(max(d.sub(f.mul(0.5)), k.negate())).div(f));
  return c.mul(float(w).div(k).sqrt()).mul(fade(0.5, 1.5, px));
};

export const green = (c: N): N => {
  const g = max(c.g, 0.004).reciprocal();
  return smoothstep(-0.1, 0.12, c.g.sub(c.r).mul(g)).mul(smoothstep(0.12, 0.4, c.g.sub(c.b).mul(g)));
};

export const unpack = (v: N): N => {
  const a = v.div(256), b = floor(a).div(256);
  const c = vec3(fract(a), fract(b), floor(b).div(256)).mul(256 / 255).toVar();
  return c.mul(c);
};

export const tangent = (n: N): N => {
  const h = length(n.xz);
  return select(h.greaterThan(0.05), vec3(n.z, 0, n.x.negate()).div(max(h, 0.05)), vec3(1, 0, 0));
};

export const NOISE = 256;
export function noiseTexture(): THREE.DataTexture {
  const n = NOISE, d = new Uint8Array(n * n * 4), acc = new Float32Array(n * n);
  let s = 12345;
  const rnd = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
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
  const oct: number[][][] = [[[4, 4, 0.5], [8, 8, 0.3], [16, 16, 0.2]], [[12, 12, 0.45], [24, 24, 0.35], [48, 48, 0.2]], [[64, 64, 0.45], [128, 128, 0.55]], [[40, 3, 0.6], [90, 6, 0.4]]];
  oct.forEach((o, c) => {
    acc.fill(0);
    for (const [x, y, a] of o) layer(x, y, a);
    for (let i = 0; i < n * n; i++) d[i * 4 + c] = Math.max(0, Math.min(255, (acc[i] - 0.5) * 2.1 * 255 + 128));
  });
  return mipped(d, n, n, false, true);
}

export function streetTexture(img?: ArrayLike<number> | null): THREE.DataTexture {
  const w = 768, h = 192, d = new Uint8Array(w * h * 4);
  if (img && img.length >= 1536 * 768 * 4) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const o = (y * 2 * 1536 + x * 2) * 4, k = (y * w + x) * 4;
      for (let c = 0; c < 3; c++) d[k + c] = (img[o + c] + img[o + 4 + c] + img[o + 6144 + c] + img[o + 6148 + c]) >> 2;
      d[k + 3] = img[o + 1536 * 384 * 4];
    }
  } else {
    for (let x = 0; x < w; x++) {
      const b = Math.floor(x / 96), r = Math.sin(b * 91.7) * 0.5 + 0.5, top = (8 + 16 * r) * 6, wall = r > 0.5 ? [150, 90, 70] : [190, 180, 160];
      for (let y = 0; y < top; y++) d.set([...((x % 18) > 5 && (x % 18) < 13 && (y % 21) > 6 && (y % 21) < 17 ? [60, 66, 72] : wall), 255], ((h - 1 - y) * w + x) * 4);
    }
  }
  return mipped(d, w, h, true, false);
}

function mipped(px: Uint8Array, w: number, h: number, srgb: boolean, wrapV: boolean) {
  const t = new THREE.DataTexture(px, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  t.wrapS = THREE.RepeatWrapping; t.wrapT = wrapV ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

export interface Env {
    sun: N;
    light: N;
    amb: N;
  time: N;
    ground: N;
}

export interface Frag {
  P: N; N: N; V: N; dist: N;
    foot: N; px: N;
  uv: N; dx: N; dy: N; px3: N; py3: N;
    col: N;
    aux: N;
  tint: N; row: N; extra: N;
  k: N[];
  tex: N;
  has(bit: number): N;
  rec(k: number): N;
  noise(uv: N, scale: number): N;
  env: Env; street: THREE.Texture;
  albedo: N; alpha: N; normal: N; ao: N; rough: N; metal: N; emissive: N;
  glass: N; foliage: N; sun: N; fill: N; wrap: N; spec: N; cell: N;
}
