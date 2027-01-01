import * as THREE from 'three/webgpu';

const SAMPLES = 1500;
const MIDDLE = 0.4;
const pick = (a: Float32Array, n: number, f: number) => a[Math.min(n - 1, Math.floor(n * f))];

export function measure(g: THREE.BufferGeometry): THREE.Vector3 | null {
  const { tint: W, crown: C } = g.attributes as Record<string, THREE.BufferAttribute | undefined>;
  if (!C?.array?.length || !W?.array?.length || W.itemSize < 4) return null;
  const stride = Math.max(1, Math.floor(W.count / SAMPLES)), os = new Float32Array(Math.ceil(W.count / stride));
  let n = 0;
  for (let i = 0; i < W.count; i += stride) {
    if (W.getW(i) < 0) continue;
    os[n] = C.getW(i);
    n++;
  }
  if (n < 8) return null;
  os.subarray(0, n).sort();

  const a = Math.min(0.3, Math.max(0, pick(os, n, 0.05) * 0.8));
  const b = Math.max(a + 0.5, Math.min(1, pick(os, n, 0.97)));
  const mid = Math.min(0.9, Math.max(0.05, (pick(os, n, 0.5) - a) / (b - a)));
  const e = Math.min(1.5, Math.max(0.35, Math.log(MIDDLE) / Math.log(mid))) ** 0.8;
  return new THREE.Vector3(a, 1 / (b - a), e);
}

type Img = { data?: Uint8Array; width: number; height: number };
function pixelsOf(t: THREE.Texture): Img | undefined {
  const mips = (t.mipmaps ?? []) as unknown as Img[];
  return mips.find((m) => m.width <= 512 && m.data?.length) ?? (t.image as Img | undefined);
}
export type Leaf = [number, number, number];
const LIN = Float32Array.from({ length: 256 }, (_, i) => { const v = i / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; });
const lum = (c: ArrayLike<number>) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];

export function leafColour(g: THREE.BufferGeometry, t: THREE.Texture | undefined): Leaf | null {
  const { uv: U, tint: W, crown: C } = g.attributes as Record<string, THREE.BufferAttribute | undefined>;
  const idx = g.index?.array;
  if (!U?.array?.length || !W?.array?.length || !idx?.length || !t || t.flipY || t.colorSpace !== THREE.SRGBColorSpace) return null;
  const img = pixelsOf(t);
  const px: unknown = img?.data;
  if (!img || !(px instanceof Uint8Array || px instanceof Uint8ClampedArray) || px.length !== img.width * img.height * 4) return null;
  const { width, height } = img, tris = Math.floor(idx.length / 3), count = Math.min(6000, tris * 6), sum: Leaf = [0, 0, 0];
  const open = C?.array?.length ? C : null;
  let n = 0, total = 0, s = 12345;
  const rnd = () => (s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296;
  for (let j = 0; j < count; j++) {
    const k = Math.floor(((j + rnd()) / count) * tris) * 3, a = idx[k], b = idx[k + 1], c = idx[k + 2];
    if (W.getW(a) < 0) continue;
    let p = rnd(), q = rnd();
    if (p + q > 1) { p = 1 - p; q = 1 - q; }
    const r = 1 - p - q;
    const u = U.getX(a) * p + U.getX(b) * q + U.getX(c) * r, v = U.getY(a) * p + U.getY(b) * q + U.getY(c) * r;
    const i = (Math.min(height - 1, Math.floor((v - Math.floor(v)) * height)) * width + Math.min(width - 1, Math.floor((u - Math.floor(u)) * width))) * 4;
    if (!(px[i + 3] >= 128)) continue;
    const w = open ? 0.05 + Math.max(0, open.getW(a)) ** 2 : 1;
    sum[0] += w * LIN[px[i]] * W.getX(a); sum[1] += w * LIN[px[i + 1]] * W.getY(a); sum[2] += w * LIN[px[i + 2]] * W.getZ(a);
    n++; total += w;
  }
  return n > 30 ? [sum[0] / total, sum[1] / total, sum[2] / total] : null;
}

const labF = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
export function chromaOf([r, g, b]: Leaf) {
  const x = labF((0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047), y = labF(0.2126 * r + 0.7152 * g + 0.0722 * b), z = labF((0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883);
  return Math.hypot(500 * (x - y), 200 * (y - z));
}

const LEAF_BAND = { light: [0.09, 0.11], chroma: [25, 30], back: 0.7 } as const;
export const KEEP = 0.87;
const within = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));
const into = (x: number, [lo, hi]: readonly [number, number]) => (within(x, lo, hi) / x) ** LEAF_BAND.back;

export function levelLeaf(c: Leaf): { gain: number; chroma: number } {
  const y = lum(c);
  if (!(y > 1e-3)) return { gain: 1, chroma: 1 };
  const warm = within((0.48 - c[2] / Math.max(c[1], 1e-3)) / 0.13, 0, 1) * within((c[1] / Math.max(c[0], 1e-3) - 1) / 0.2, 0, 1);
  const gain = within(into(y, LEAF_BAND.light), 0.65, 1.4);
  const C = Math.max(chromaOf([c[0] * gain, c[1] * gain, c[2] * gain]), 1);
  const chroma = within(into(C, LEAF_BAND.chroma) ** 1.25, 0.6, 1.15);
  return { gain, chroma: 1 + (chroma * KEEP - 1) * warm };
}
