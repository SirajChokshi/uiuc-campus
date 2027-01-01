import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { makeProp } from '../packs/story/props.ts';

const NAVY = '#2f6fd0', BRASS = '#ffcf33';
const box = (w: number, h: number, d: number, x: number, y: number, z: number, c: string) => {
  const g = new THREE.BoxGeometry(w, h, d).translate(x, y, z).toNonIndexed(), col = new THREE.Color(c), k = g.attributes.position.count, a = new Float32Array(k * 3);
  for (let i = 0; i < k; i++) a.set([col.r, col.g, col.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  g.deleteAttribute('uv');
  return g;
};

let cloth: THREE.BufferGeometry | undefined, skirt: THREE.BufferGeometry | undefined;
let sign: { geo: THREE.BufferGeometry; mat: THREE.Material } | null | undefined;
const mesh = (g: THREE.BufferGeometry) => {
  g.userData.shared = true;
  const m = new THREE.Mesh(g, (makeProp('cutout').children[0] as THREE.Mesh).material);
  m.castShadow = m.receiveShadow = true;
  return m;
};

function lettering() {
  if (sign !== undefined) return sign;
  const c = typeof document === 'undefined' ? null : document.createElement('canvas'), g = c?.getContext('2d');
  if (!c || !g) return (sign = null);
  c.width = 512; c.height = 180;
  g.fillStyle = NAVY; g.fillRect(0, 0, 512, 180);
  g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#ffffff'; g.font = '800 60px system-ui, sans-serif'; g.fillText('NETWORKING', 256, 66, 470);
  g.fillStyle = BRASS; g.font = '800 50px system-ui, sans-serif'; g.fillText('NETWORK™', 256, 130, 470);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  const geo = mergeGeometries([new THREE.PlaneGeometry(2.6, 0.92).rotateY(Math.PI).translate(0, -0.55, -0.07), new THREE.PlaneGeometry(2.6, 0.92).translate(0, -0.55, 0.07)])!;
  geo.userData.shared = true;
  return (sign = { geo, mat: new THREE.MeshStandardNodeMaterial({ map: t, roughness: 0.8 }) });
}

export function rivalBanner() {
  cloth ??= mergeGeometries([box(2.74, 1.1, 0.12, 0, -0.55, 0, NAVY), box(2.78, 0.08, 0.14, 0, -0.04, 0, BRASS), box(2.78, 0.08, 0.14, 0, -1.06, 0, BRASS)])!;
  const o = new THREE.Group();
  o.add(mesh(cloth));
  const s = lettering();
  if (s) o.add(new THREE.Mesh(s.geo, s.mat));
  return o;
}
export const HANG = new THREE.Vector3(0, 2.65, 0.6);

export function rivalSkirt() {
  skirt ??= mergeGeometries([box(1.88, 0.64, 0.04, 0, 0.47, -0.42, NAVY), box(1.89, 0.1, 0.05, 0, 0.32, -0.42, BRASS), box(1.86, 0.02, 0.8, 0, 0.782, 0, NAVY)])!;
  return mesh(skirt);
}
