import * as THREE from 'three/webgpu';
import type { Bounds } from '../../core/data.ts';
import type { Tris } from './built.ts';

export interface Piece { geo: THREE.BufferGeometry; m: THREE.Matrix4; name?: string; leaf?: boolean }

const LEAFY = /(?:^|[^a-z])(?:foliage|juniper|leaf|leaves|leafy|ivy|shrubs?|hedges?|bush(?:es)?|vegetation|vines?|needles)(?:[^a-z]|$)/i;
const NOT_LEAF = /door|gate|shutter|window|gold|^(?:emissive|window)_/i;
const SKIP = /^(?:collider|collision|shadow|caster|occluder)|(?:^|[^a-z])(?:decal|glow|halo|contact|wire|cable|string_?lights?)(?:[^a-z]|$)/i;
const LANDMARK_LEAF = 17;

export const isLeafy = (name: string, extras?: Record<string, unknown>) => (typeof extras?.foliage === 'boolean' ? extras.foliage : LEAFY.test(name) && !NOT_LEAF.test(name));

export interface Read { solid: Tris[]; leaf: Tris[]; box: Bounds; tris: number }

const cache = new WeakMap<THREE.BufferGeometry, { pos: ArrayLike<number>; stride: number; offset: number }>();
function positions(g: THREE.BufferGeometry) {
  const hit = cache.get(g);
  if (hit) return hit;
  const a = g.attributes.position as THREE.BufferAttribute | THREE.InterleavedBufferAttribute | undefined;
  if (!a?.array?.length || !a.count) return null;
  let r: { pos: ArrayLike<number>; stride: number; offset: number };
  const il = (a as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute ? (a as THREE.InterleavedBufferAttribute) : null;
  if (a.array instanceof Float32Array) r = { pos: a.array, stride: il ? il.data.stride : a.itemSize, offset: il ? il.offset : 0 };
  else {
    const f = new Float32Array(a.count * 3);
    for (let i = 0; i < a.count; i++) { f[i * 3] = a.getX(i); f[i * 3 + 1] = a.getY(i); f[i * 3 + 2] = a.getZ(i); }
    r = { pos: f, stride: 3, offset: 0 };
  }
  cache.set(g, r);
  return r;
}

export const empty = (): Read => ({ solid: [], leaf: [], box: { minX: Infinity, minZ: Infinity, maxX: -Infinity, maxZ: -Infinity }, tris: 0 });
const B = new THREE.Box3();

export function addPiece(out: Read, { geo, m, name = '', leaf }: Piece) {
  if (SKIP.test(name)) return;
  const p = positions(geo), idx = geo.index?.array ?? null;
  if (!p || (idx && !idx.length)) return;
  if (!geo.boundingBox) geo.computeBoundingBox();
  B.copy(geo.boundingBox!).applyMatrix4(m);
  const e = m.elements, flat = e[0] === 1 && e[5] === 1 && e[10] === 1 && !e[1] && !e[2] && !e[4] && !e[6] && !e[8] && !e[9] && !e[12] && !e[13] && !e[14];
  const t: Tris = { ...p, idx, m: flat ? null : Float64Array.from(e) };
  out.tris += (idx ? idx.length : p.pos.length / p.stride) / 3;
  const b = out.box;
  b.minX = Math.min(b.minX, B.min.x); b.minZ = Math.min(b.minZ, B.min.z); b.maxX = Math.max(b.maxX, B.max.x); b.maxZ = Math.max(b.maxZ, B.max.z);
  const srf = geo.attributes.srf?.array;
  if (srf?.length && idx) {
    let any = false;
    for (let i = 0; i < srf.length && !any; i += 4) any = srf[i] === LANDMARK_LEAF;
    if (any) {
      out.solid.push({ ...t, skip: (v) => srf[v * 4] === LANDMARK_LEAF });
      out.leaf.push({ ...t, skip: (v) => srf[v * 4] !== LANDMARK_LEAF });
      return;
    }
  }
  (leaf ?? isLeafy(name) ? out.leaf : out.solid).push(t);
}

export function readTree(root: THREE.Object3D, out = empty(), hidden = false): Read {
  root.updateWorldMatrix(true, true);
  const I = new THREE.Matrix4();
  const walk = (o: THREE.Object3D) => {
    if ((!o.visible && !hidden && o !== root) || SKIP.test(o.name) || o.layers.mask === 0) return;
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && !(o as THREE.SkinnedMesh).isSkinnedMesh && !(mesh.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) {
      const mat = (Array.isArray(mesh.material) ? mesh.material[0] : mesh.material) as THREE.Material | undefined;
      if (mat && mat.visible !== false && mat.colorWrite !== false && mat.blending !== THREE.AdditiveBlending) {
        const name = `${o.name} ${mat.name ?? ''}`, leaf = isLeafy(mat.name ?? '', mat.userData) || isLeafy(o.name, o.userData);
        const skip = SKIP.test(mat.name ?? '') || (mat.transparent && mat.opacity < 0.1);
        const im = o as THREE.InstancedMesh;
        if (!skip) {
          if (im.isInstancedMesh) for (let i = 0; i < Math.min(im.count, 4000); i++) { im.getMatrixAt(i, I); addPiece(out, { geo: mesh.geometry, m: I.premultiply(o.matrixWorld), name: '', leaf }); }
          else addPiece(out, { geo: mesh.geometry, m: o.matrixWorld, name: leaf ? '' : name.trim(), leaf });
        }
      }
    }
    for (const c of o.children) walk(c);
  };
  walk(root);
  return out;
}
