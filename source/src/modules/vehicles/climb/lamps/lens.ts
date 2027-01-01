import * as THREE from 'three';
import { L } from '../../mesh.ts';



export interface Texels { raw: ArrayLike<number>; side: number }
export interface Lens {
  coloured: number;
  hue: [number, number, number];
  each: Float32Array | null;
}

const COLOURED = new Set<number>([L.tail, L.brake, L.left, L.right, L.emA, L.emB]);
const saturation = (r: number, g: number, b: number) => { const hi = Math.max(r, g, b); return hi > 0.02 ? (hi - Math.min(r, g, b)) / hi : 0; };

export const glowsColoured = (ch: number) => COLOURED.has(ch);

export function authoredHue(src: THREE.MeshStandardMaterial): [number, number, number] | null {
  const on = src.userData?.on_color as unknown;
  const c = Array.isArray(on) && on.length >= 3 && on.slice(0, 3).every((v) => typeof v === 'number') ? (on.slice(0, 3) as number[]) : src.emissive ? [src.emissive.r, src.emissive.g, src.emissive.b] : null;
  if (!c) return null;
  const hi = Math.max(c[0], c[1], c[2]);
  if (hi <= 0 || (hi - Math.min(c[0], c[1], c[2])) / hi < 0.5) return null;
  return [c[0] / hi, c[1] / hi, c[2] / hi];
}

export function readLens(geo: THREE.BufferGeometry, tex: Texels | null, lin: ArrayLike<number>, each: boolean, C?: THREE.BufferAttribute | THREE.InterleavedBufferAttribute): Lens | null {
  const U = geo.attributes.uv, I = geo.index, P = geo.attributes.position;
  if (!U || !tex) return null;
  const n = P.count, sum = new Float32Array(n * 3), bare = [0, 0, 0];
  let coloured = 0, seen = 0, lit = 0;
  const at = (u: number, v: number) => (Math.min(tex.side - 1, Math.floor((v - Math.floor(v)) * tex.side)) * tex.side + Math.min(tex.side - 1, Math.floor((u - Math.floor(u)) * tex.side))) * 4;
  const count = I ? I.count : n, stride = Math.max(1, Math.floor(count / 30000));
  for (let t = 0; t + 2 < count; t += 3 * stride) {
    const a = I ? I.getX(t) : t, b = I ? I.getX(t + 1) : t + 1, c = I ? I.getX(t + 2) : t + 2;
    for (let k = 0; k < 4; k++) {
      const wa = k === 0 ? 1 / 3 : k === 1 ? 0.6 : 0.2, wb = k === 0 ? 1 / 3 : k === 2 ? 0.6 : 0.2, wc = 1 - wa - wb;
      const q = at(U.getX(a) * wa + U.getX(b) * wb + U.getX(c) * wc, U.getY(a) * wa + U.getY(b) * wb + U.getY(c) * wc);
      const tint = (j: number) => (C ? C.getComponent(a, j) * wa + C.getComponent(b, j) * wb + C.getComponent(c, j) * wc : 1);
      const r = lin[tex.raw[q]] * tint(0), g = lin[tex.raw[q + 1]] * tint(1), bl = lin[tex.raw[q + 2]] * tint(2);
      seen++;
      if (r + g + bl > 0.01) lit++;
      const s = saturation(r, g, bl);
      if (s > 0.5) { coloured++; for (let j = 0; j < 3; j++) bare[j] += lin[tex.raw[q + j]]; }
      if (!each) continue;
      const w = s > 0.5 ? 2 : 0.5;
      for (let j = 0; j < 3; j++) { const v = lin[tex.raw[q + j]] * w; sum[a * 3 + j] += v * wa; sum[b * 3 + j] += v * wb; sum[c * 3 + j] += v * wc; }
    }
  }
  if (!seen || (!coloured && !lit)) return null;
  const hi = Math.max(bare[0], bare[1], bare[2]) || 1, plain = saturation(bare[0], bare[1], bare[2]) < 0.4;
  const hue: [number, number, number] = plain ? [1, 1, 1] : [Math.sqrt(bare[0] / hi), Math.sqrt(bare[1] / hi), Math.sqrt(bare[2] / hi)];
  if (each) for (let i = 0; i < n; i++) {
    const top = Math.max(sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]), s = saturation(sum[i * 3], sum[i * 3 + 1], sum[i * 3 + 2]);
    for (let j = 0; j < 3; j++) sum[i * 3 + j] = s > 0.4 ? sum[i * 3 + j] / top : 1;
  }
  return { coloured: coloured / (seen || 1), hue, each: each ? sum : null };
}

export function lensTint(albedo: THREE.Color, lens: Lens | null, src: THREE.MeshStandardMaterial): THREE.Color | null {
  const hue = lens && lens.coloured > 0.5 ? lens.hue : lens ? null : authoredHue(src);
  return hue && new THREE.Color(albedo.r * hue[0], albedo.g * hue[1], albedo.b * hue[2]);
}

export const authoredLens = (src: THREE.MeshStandardMaterial) => Array.isArray(src.userData?.on_color) || (!!src.emissive && src.emissive.r + src.emissive.g + src.emissive.b > 0);

export function hues(C: THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined, each: Float32Array, n: number) {
  const out = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) out[i * 3 + j] = each[i * 3 + j] * (C ? C.getComponent(i, j) : 1);
  return new THREE.BufferAttribute(out, 3);
}

export const isLens = (src: THREE.Material) => src.userData?.surface_class === 'lamp_lens' || /(^|_)lens(_|$)/.test(src.name);

function blankLens(): THREE.Texture {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 4;
  const g = cv.getContext('2d');
  if (g) { g.fillStyle = '#fff'; g.fillRect(0, 0, 4, 4); }
  const t = new THREE.CanvasTexture(cv);
  t.flipY = false; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export function coverBareLamps(scene: THREE.Object3D) {
  const made = new Map<THREE.Material, THREE.MeshStandardMaterial>(), was: [THREE.Mesh, THREE.Material][] = [];
  let blank: THREE.Texture | null = null;
  scene.traverse((o) => {
    const mesh = o as THREE.Mesh, src = mesh.material as THREE.MeshStandardMaterial;
    if (!mesh.isMesh || Array.isArray(src) || src.map || src.transparent || src.alphaTest || src.roughnessMap || src.normalMap || !src.name.startsWith('emissive_')) return;
    let m = made.get(src);
    if (!m) { m = src.clone(); m.map = blank ??= blankLens(); made.set(src, m); }
    was.push([mesh, src]);
    mesh.material = m;
  });
  return () => { for (const [mesh, src] of was) mesh.material = src; };
}
