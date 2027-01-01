import * as THREE from 'three/webgpu';
import { readKept } from '../../../core/kept-images.ts';
import { calibrateLit, type Look } from '../hero-light.ts';

type Lit = THREE.MeshStandardNodeMaterial & { look?: Look; heroFill: number; heroGain: THREE.Vector2; heroSky: THREE.Texture | null };
export type Sample = (u: number, v: number) => number;
export type Reader = (t: THREE.Texture, v0: number, v1: number) => Promise<Sample | null>;

const LIN = Float32Array.from({ length: 256 }, (_, i) => (i <= 10 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));

export const readRows: Reader = async (t, v0, v1) => {
  if (typeof document === 'undefined') return null;
  const done = await readKept(t.source).catch(() => null);
  if (!done) return null;
  try {
    const img = t.image as ImageBitmap | undefined;
    if (!img?.width || !img.height) return null;
    const y0 = Math.max(0, Math.floor(v0 * img.height) - 1), rows = Math.min(img.height, Math.ceil(v1 * img.height) + 1) - y0;
    if (rows <= 0) return null;
    const k = Math.min(1, Math.sqrt(4e6 / (img.width * rows))), w = Math.max(1, Math.round(img.width * k)), h = Math.max(1, Math.round(rows * k)), full = img.height;
    const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
    const g = cv.getContext('2d', { willReadFrequently: true });
    if (!g) return null;
    g.drawImage(img, 0, y0, img.width, rows, 0, 0, w, h);
    const px = g.getImageData(0, 0, w, h).data, srgb = t.colorSpace === THREE.SRGBColorSpace, f = (i: number) => (srgb ? LIN[i] : i / 255);
    cv.width = cv.height = 0;
    return (u, v) => {
      const x = Math.min(w - 1, Math.max(0, Math.floor(u * w))), y = Math.min(h - 1, Math.max(0, Math.floor(((v * full - y0) / rows) * h))), i = (y * w + x) * 4;
      return 0.2126 * f(px[i]) + 0.7152 * f(px[i + 1]) + 0.0722 * f(px[i + 2]);
    };
  } catch { return null; } finally { done(); }
};

export const uvOf = (g: THREE.BufferGeometry, t: THREE.Texture) => g.attributes[t.channel ? `uv${t.channel}` : 'uv'];

export function meanLight(g: THREE.BufferGeometry, t: THREE.Texture, at: Sample) {
  const P = g.attributes.position, U = uvOf(g, t), ix = g.index, n = ix ? ix.count : P.count;
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  let sum = 0, area = 0;
  for (let i = 0; i + 2 < n; i += 3) {
    const i0 = ix ? ix.getX(i) : i, i1 = ix ? ix.getX(i + 1) : i + 1, i2 = ix ? ix.getX(i + 2) : i + 2;
    a.fromBufferAttribute(P, i0); b.fromBufferAttribute(P, i1).sub(a); c.fromBufferAttribute(P, i2).sub(a);
    b.cross(c);
    const s = b.length();
    if (!(s > 0) || b.y < -0.5 * s) continue;
    sum += s * at((U.getX(i0) + U.getX(i1) + U.getX(i2)) / 3, (U.getY(i0) + U.getY(i1) + U.getY(i2)) / 3); area += s;
  }
  return area ? sum / area : 0;
}

export function scalable(m: THREE.Material) {
  const l = (m as Lit).look?.layers;
  return !!l && l.from === 'map' && !!(m as Lit).lightMap;
}
export const skyOf = (m: THREE.Material) => ((m as Lit).look?.layers?.day === 'map' && (m as Lit).heroGain.y > 0 ? (m as Lit).heroSky : null);

type Field = { isTexture?: boolean; clone?: () => Field } | null | undefined;
let known: [object, object] | undefined;
const standard = (m: THREE.Material) => (known ??= [new THREE.MeshStandardNodeMaterial(), new THREE.MeshPhysicalNodeMaterial()])[(m as THREE.MeshPhysicalNodeMaterial).isMeshPhysicalNodeMaterial ? 1 : 0];

export function gained(m: THREE.Material, lamps: number, day: number) {
  const s = m as Lit, c = s.clone() as Lit, from = s as unknown as Record<string, Field>, to = c as unknown as Record<string, Field>;
  for (const k of Object.keys(s)) {
    if (k === '_listeners' || Object.hasOwn(standard(s), k)) continue;
    const a = from[k];
    to[k] = a && !a.isTexture && typeof a.clone === 'function' ? a.clone() : a;
  }
  calibrateLit(c, s.heroGain.x * lamps, s.heroGain.y * day, s.heroSky);
  return c as THREE.Material;
}

export function shadowsOnly(m: THREE.InstancedMesh) {
  const n = m.count;
  let casting = false;
  m.raycast = () => {};
  m.onBeforeShadow = () => { casting = true; m.count = n; };
  m.onAfterShadow = () => { casting = false; };
  m.onBeforeRender = () => { if (!casting) m.count = 0; };
  m.onAfterRender = () => { m.count = n; };
}
