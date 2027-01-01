
import { occludeBySecond } from '../hillclimb/mem-inside-occlusion.ts';
import * as THREE from 'three/webgpu';
import { clearGlass, coated } from '../ewperf/variants.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
export interface Part { geo: THREE.BufferGeometry; mat: THREE.Material }

const SLOTS = ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'] as const;
const OTHER = ['alphaMap', 'bumpMap', 'displacementMap', 'lightMap', 'envMap'] as const;

function pixel(rgba: number[], srgb: boolean, channel = 0) {
  const t = new THREE.DataTexture(new Uint8Array(rgba), 1, 1, THREE.RGBAFormat);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.channel = channel; t.needsUpdate = true; t.name = 'neutral';
  return t;
}
let fills: { color: THREE.Texture; data: THREE.Texture; flat: THREE.Texture; open: THREE.Texture } | undefined;
const neutral = () => (fills ??= { color: pixel([255, 255, 255, 255], true), data: pixel([255, 255, 255, 255], false), flat: pixel([128, 128, 255, 255], false), open: pixel([255, 255, 255, 255], false, 1) });

const plainMap = (t: THREE.Texture | null, most = 0) => !t || (t.channel <= most && t.type === THREE.UnsignedByteType && t.magFilter === THREE.LinearFilter && t.minFilter === THREE.LinearMipmapLinearFilter && !(t as THREE.CompressedTexture).isCompressedTexture);
const plainAttr = (a: Attr | undefined, n: number) => !a || (!(a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && a.itemSize === n);

export function fits(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[]): mat is THREE.MeshStandardMaterial {
  const m = mat as THREE.MeshStandardMaterial, A = geo.attributes;
  if (Array.isArray(mat) || (m.type !== 'MeshStandardMaterial' && !coated(m)) || m.transparent || m.alphaTest > 0 || m.flatShading || m.wireframe || m.normalMapType !== THREE.TangentSpaceNormalMap) return false;
  if (!A.position || !A.normal || !geo.index || A.tangent || Object.keys(geo.morphAttributes).length) return false;
  if (!plainAttr(A.position, 3) || !plainAttr(A.normal, 3) || !plainAttr(A.uv, 2) || !plainAttr(A.uv1, 2)) return false;
  if (A.color && ((A.color as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute || A.color.itemSize < 3)) return false;
  if (OTHER.some((k) => m[k]) || !SLOTS.every((k) => plainMap(m[k])) || !plainMap(m.aoMap, 1)) return false;
  if (!A.uv && (m.aoMap || SLOTS.some((k) => m[k]))) return false;
  return m.aoMap?.channel !== 1 || !!A.uv1;
}

function floats(a: Attr | undefined, n: number, count: number): THREE.BufferAttribute {
  if (a && a.array instanceof Float32Array && !a.normalized) return a as THREE.BufferAttribute;
  const out = new Float32Array(count * n);
  if (a) {
    const src = a.array, k = !a.normalized ? 1 : src instanceof Uint16Array ? 1 / 65535 : src instanceof Uint8Array ? 1 / 255 : 0;
    if (k) for (let i = 0; i < out.length; i++) out[i] = src[i] * k;
    else for (let i = 0; i < count; i++) for (let c = 0; c < n; c++) out[i * n + c] = a.getComponent(i, c);
  }
  return new THREE.BufferAttribute(out, n);
}

function colors(a: Attr | undefined, count: number): THREE.BufferAttribute {
  if (a && a.array instanceof Uint8Array && a.normalized && a.itemSize === 4) return a as THREE.BufferAttribute;
  const out = new Uint8Array(count * 4).fill(255);
  if (a) for (let i = 0; i < count; i++) for (let c = 0; c < a.itemSize && c < 4; c++) out[i * 4 + c] = Math.round(Math.min(1, Math.max(0, a.getComponent(i, c))) * 255);
  return new THREE.BufferAttribute(out, 4, true);
}

const moved = new WeakMap<THREE.Texture, THREE.Texture>();
function second(t: THREE.Texture) {
  if (t.channel === 1) return t;
  let c = moved.get(t);
  if (!c) {
    const v = t.source.version, made = (c = t.clone());
    (t.source as { version: number }).version = v; made.channel = 1;
    moved.set(t, made);
    t.addEventListener('dispose', () => made.dispose());
  }
  return c;
}

const made = new WeakMap<THREE.BufferGeometry, Map<THREE.Material, Part>>();

export function uniformPart(geo: THREE.BufferGeometry, mat: THREE.Material): Part {
  let by = made.get(geo);
  const hit = by?.get(mat);
  if (hit) return hit;
  if (!fits(geo, mat)) {
    if (!clearGlass(geo, mat)) return { geo, mat };
    const g = new THREE.BufferGeometry(), A = geo.attributes, m = mat.clone();
    for (const k in A) g.setAttribute(k, A[k]);
    g.setAttribute('color', colors(mat.vertexColors ? A.color : undefined, A.position.count));
    g.setIndex(geo.index);
    g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
    g.userData = { ...geo.userData };
    geo.addEventListener('dispose', () => g.dispose());
    m.vertexColors = true;
    mat.addEventListener('dispose', () => m.dispose());
    return hold(geo, mat, { geo: g, mat: m });
  }
  const A = geo.attributes, n = A.position.count, F = neutral();
  const g = new THREE.BufferGeometry(), uv = floats(A.uv, 2, n);
  g.setAttribute('position', floats(A.position, 3, n));
  g.setAttribute('normal', floats(A.normal, 3, n));
  g.setAttribute('uv', uv);
  const uv1 = mat.aoMap?.channel === 1 ? floats(A.uv1, 2, n) : new THREE.BufferAttribute(mat.aoMap ? (uv.array as Float32Array).slice() : new Float32Array(n * 2), 2);
  g.setAttribute('uv1', uv1);
  g.setAttribute('color', colors(mat.vertexColors ? A.color : undefined, n));
  g.setIndex(geo.index);
  g.boundingSphere = geo.boundingSphere; g.boundingBox = geo.boundingBox;
  g.userData = { ...geo.userData };
  geo.addEventListener('dispose', () => g.dispose());

  const m = mat.clone();
  m.vertexColors = true;
  m.map = mat.map ?? F.color;
  m.roughnessMap = mat.roughnessMap ?? F.data;
  m.metalnessMap = mat.metalnessMap ?? F.data;
  m.emissiveMap = mat.emissiveMap ?? F.color;
  m.aoMap = occludeBySecond(m, mat.aoMap ?? F.open) ?? (mat.aoMap ? second(mat.aoMap) : F.open);
  if (!mat.normalMap) { m.normalMap = F.flat; m.normalScale.set(0, 0); }
  mat.addEventListener('dispose', () => m.dispose());
  return hold(geo, mat, { geo: g, mat: m });
}

function hold(geo: THREE.BufferGeometry, mat: THREE.Material, part: Part) {
  let by = made.get(geo);
  if (!by) made.set(geo, (by = new Map()));
  by.set(mat, part);
  return part;
}
