import * as THREE from 'three/webgpu';
import { HDRLoader } from 'three/addons/loaders/HDRLoader.js';
import { earnedEdge } from '../modules/characters/spec.ts';
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js';
import type { AssetEntry } from './assets.ts';
import type { Quality } from './types.ts';

export interface HifiInfo {
  bytes: number;
  triangles?: number;
  texels?: number;
  anchors?: Record<string, [number, number, number, number]>;
}

type Lod = NonNullable<AssetEntry['lods']>[number];
export const isHifi = (e: AssetEntry | undefined) => e?.extra?.hifi === true;

const MASS = new Set(['props', 'furniture', 'vehicles', 'characters', 'vegetation']);
const adapts = (e: AssetEntry) => isHifi(e) && MASS.has(e.category) && !e.extra?.storefront && typeof e.extra?.kit !== 'object';

const chainOf = (e: AssetEntry) => (e.lods ?? []).filter((l): l is Lod & { path: string } => !!l.path).sort((a, b) => a.level - b.level);

export function levelWithin(e: AssetEntry, cap: number, otherwise = 0): number {
  if (!adapts(e)) return otherwise;
  const all = chainOf(e), c = all.filter((l) => l.level >= otherwise || l === all.at(-1));
  return (c.find((l) => (l.triangles ?? 0) <= cap) ?? c.at(-1))?.level ?? otherwise;
}

export function tiersOf(e: AssetEntry, near: number, mid: number, otherwise: number[]): number[] {
  if (!adapts(e)) return otherwise;
  const c = chainOf(e), t = (i: number) => c[i].triangles ?? 0, last = c.length - 1;
  if (last < 0) return otherwise;
  let a = c.findIndex((_, i) => t(i) <= near);
  if (a < 0) a = Math.max(0, last - 1);
  if (last - a < 2) return c.slice(a).map((l) => l.level);
  let b = c.findIndex((_, i) => i > a && i < last && t(i) <= mid);
  if (b < 0) b = last - 1;
  return [c[a].level, c[b].level, c[last].level];
}

export function mapsFor(e: AssetEntry, res: number, has: (m: Record<string, string>) => unknown): Record<string, string> | undefined {
  const lods = (e.lods ?? []).filter((l) => l.maps && has(l.maps)).sort((a, b) => (a.resolution || 1e9) - (b.resolution || 1e9) || a.level - b.level);
  return (lods.find((l) => (l.resolution || 1e9) >= res * 0.9) ?? lods[lods.length - 1])?.maps ?? (e.maps && has(e.maps) ? e.maps : undefined);
}

const CAPS: Record<string, number[]> = {
  props: [256, 512, 1024, 2048], site: [512, 1024, 2048, 4096], furniture: [256, 512, 1024, 2048], vegetation: [512, 1024, 1024, 2048],
  vehicles: [512, 1024, 1024, 2048], characters: [512, 1024, 1024, 2048], player: [512, 1024, 2048, 2048], storefronts: [256, 512, 1024, 2048],
  fixture: [256, 512, 1024, 2048],
};
const SHOWN: Record<string, number[]> = { props: [3e3, 12e3, 30e3, 60e3], site: [10e3, 60e3, 200e3, 400e3] };
const Q: Record<Quality, number> = { low: 0, medium: 1, high: 2, ultra: 3 };
export function hifiCap(e: AssetEntry, q: Quality, path: string, otherwise: number) {
  if (!isHifi(e)) return otherwise;
  const x = e.extra ?? {};
  const k = x.firstperson_arm ? 'player' : x.storefront && e.category === 'props' ? 'fixture' : e.category === 'props' && Array.isArray(x.placements) ? 'site' : e.category === 'characters' && (x.role ?? e.subcategory) === 'player' ? 'player' : e.category;
  const t = Q[q] ?? 2, cap = CAPS[k]?.[t];
  if (!cap) return otherwise;
  const c = chainOf(e), shown = SHOWN[k] ? Math.max(0, c.findIndex((l) => (l.triangles ?? 0) <= SHOWN[k][t])) : 0;
  const i = c.findIndex((l) => l.path === path) - shown;
  const edge = i > 0 && k !== 'vegetation' ? Math.max(Math.min(cap, 256), (k === 'site' ? CAPS.props[t] : cap) >> Math.min(i, 2)) : cap;
  return t >= 2 && e.category === 'characters' ? Math.max(edge, earnedEdge(e, c, i)) : edge;
}

export function texelsHeld(l: { texels?: number; texels_at?: Record<string, number> }, cap: number) {
  return l.texels_at?.[cap] ?? l.texels ?? 0;
}

const FLOAT = new Set(['position', 'normal', 'tangent', 'uv', 'uv1', 'color']);
function plain(g: THREE.BufferGeometry) {
  for (const [name, a] of Object.entries(g.attributes) as [string, THREE.BufferAttribute | THREE.InterleavedBufferAttribute][]) {
    const inter = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute;
    if (!FLOAT.has(name) || (!inter && a.array instanceof Float32Array)) continue;
    const out = new Float32Array(a.count * a.itemSize);
    for (let i = 0; i < a.count; i++) for (let k = 0; k < a.itemSize; k++) out[i * a.itemSize + k] = a.getComponent(i, k);
    g.setAttribute(name, new THREE.BufferAttribute(out, a.itemSize));
  }
  if (g.attributes.position && !g.attributes.normal) g.computeVertexNormals();
}

const mapsOf = (m: THREE.Material) => Object.values(m).filter((v): v is THREE.Texture => (v as THREE.Texture | null)?.isTexture === true);
const IDENT = new THREE.Matrix3();

function bakeTransforms(users: Map<THREE.BufferGeometry, Set<THREE.Material>>) {
  const owners = new Map<THREE.Texture, number>(), byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const [g, ms] of users) for (const m of ms) byMat.set(m, [...(byMat.get(m) ?? []), g]);
  for (const m of byMat.keys()) for (const t of new Set(mapsOf(m))) owners.set(t, (owners.get(t) ?? 0) + 1);
  for (const [m, gs] of byMat) {
    const s = m as THREE.MeshStandardMaterial, main = s.map ?? s.normalMap;
    if (!main) continue;
    const maps = [...new Set(mapsOf(m))];
    for (const t of maps) if (t.matrixAutoUpdate) t.updateMatrix();
    const key = main.channel ? `uv${main.channel}` : 'uv';
    if (key === 'uv' && main.matrix.equals(IDENT)) continue;
    if (!maps.every((t) => owners.get(t) === 1 && t.channel === main.channel && t.matrix.equals(main.matrix))) continue;
    if (!gs.every((g) => users.get(g)!.size === 1 && g.attributes[key])) continue;
    const v = new THREE.Vector2();
    for (const g of gs) {
      const a = g.attributes[key], out = new Float32Array(a.count * 2);
      for (let i = 0; i < a.count; i++) v.set(a.getX(i), a.getY(i)).applyMatrix3(main.matrix).toArray(out, i * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(out, 2));
    }
    for (const t of maps) { t.matrixAutoUpdate = true; t.offset.set(0, 0); t.repeat.set(1, 1); t.rotation = 0; t.channel = 0; t.updateMatrix(); }
  }
}

export function adapt(e: AssetEntry, root: THREE.Object3D) {
  if (!adapts(e)) return;
  const flattens = e.category === 'props' || e.category === 'vehicles' || e.category === 'vegetation';
  const odd: THREE.Object3D[] = [];
  root.traverse((o) => { if ((o as THREE.Light).isLight || (o as THREE.Camera).isCamera || ((o as THREE.InstancedMesh).isInstancedMesh && e.category !== 'characters')) odd.push(o); });
  for (const o of odd) {
    const g = new THREE.Group(), im = o as THREE.InstancedMesh, M = new THREE.Matrix4();
    g.name = o.name; g.userData = o.userData;
    g.position.copy(o.position); g.quaternion.copy(o.quaternion); g.scale.copy(o.scale);
    if (im.isInstancedMesh) for (let i = 0; i < im.count; i++) {
      const m = new THREE.Mesh(im.geometry, im.material);
      im.getMatrixAt(i, M); M.decompose(m.position, m.quaternion, m.scale);
      m.castShadow = im.castShadow; m.receiveShadow = im.receiveShadow;
      g.add(m);
    }
    for (const c of o.children.slice()) g.add(c);
    o.parent?.add(g); o.removeFromParent();
  }
  const meshes: THREE.Mesh[] = [], users = new Map<THREE.BufferGeometry, Set<THREE.Material>>();
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh || Array.isArray(m.material)) return;
    meshes.push(m); users.set(m.geometry, (users.get(m.geometry) ?? new Set()).add(m.material));
  });
  for (const g of users.keys()) plain(g);
  if (flattens) bakeTransforms(users);
  if (e.category !== 'characters') for (const mat of new Set(meshes.filter((m) => m.geometry.attributes.tangent).map((m) => m.material as THREE.MeshPhysicalMaterial))) {
    if (mat.normalScale) mat.normalScale.y *= -1;
    if (mat.clearcoatNormalScale) mat.clearcoatNormalScale.y *= -1;
  }
  for (const [g, ms] of users) if (!g.attributes.color && g.attributes.position && [...ms].some((m) => m.vertexColors)) g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
  root.updateMatrixWorld(true);
  for (const m of meshes) {
    const mat = m.material as THREE.MeshPhysicalMaterial, g = m.geometry;
    if (mat.transmission > 0) {
      mat.opacity = Math.min(mat.opacity, 1 - 0.7 * mat.transmission);
      mat.transmission = 0; mat.transmissionMap = null; mat.thickness = 0; mat.thicknessMap = null;
      mat.transparent = true; mat.depthWrite = false;
    }
    if (e.category !== 'characters' && g.attributes.tangent) g.deleteAttribute('tangent');
    if (e.category !== 'props') continue;
    for (const k of ['aoMap', 'emissiveMap', 'roughnessMap', 'metalnessMap', 'normalMap'] as const) if (mat[k]?.channel) mat[k] = null;
    if (m.matrixWorld.determinant() < 0 && g.index) {
      const c = g.clone(), I = c.index!, flip = !m.children.length && !(m as THREE.SkinnedMesh).isSkinnedMesh && m.matrixAutoUpdate;
      for (let i = 0; i + 2 < I.count; i += 3) { const b = I.getX(i + 1); I.setX(i + 1, I.getX(i + 2)); I.setX(i + 2, b); }
      if (flip) {
        for (const a of [c.attributes.position, c.attributes.normal]) for (let i = 0; i < a.count; i++) a.setX(i, -a.getX(i));
        c.computeBoundingBox(); c.computeBoundingSphere();
        m.scale.x *= -1; m.updateMatrixWorld(true);
      }
      m.geometry = c;
    }
  }
}

export function readHdri(bytes: ArrayBuffer, path: string): THREE.DataTexture {
  const d = (/\.exr$/i.test(path) ? new EXRLoader() : new HDRLoader()).setDataType(THREE.HalfFloatType).parse(bytes) as unknown as { width: number; height: number; data: Uint16Array; format?: THREE.PixelFormat; flipY?: boolean };
  const t = new THREE.DataTexture(d.data, d.width, d.height, d.format ?? THREE.RGBAFormat, THREE.HalfFloatType);
  t.colorSpace = THREE.LinearSRGBColorSpace; t.minFilter = t.magFilter = THREE.LinearFilter; t.generateMipmaps = false;
  t.flipY = !!d.flipY; t.mapping = THREE.EquirectangularReflectionMapping; t.needsUpdate = true;
  return t;
}
