import * as THREE from 'three/webgpu';
import type { AssetEntry } from '../../core/assets.ts';
import { yawForward } from '../../core/geo.ts';
import { readHifi } from './hifi-spec.ts';
import type { Copies, Glazed, Shape } from './sight-build.ts';

type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Mat = THREE.MeshPhysicalNodeMaterial;

export const SHELL = 0, OUTSIDE = 1, FURNISHING = 2, LEAF = 3;
export type Kind = typeof SHELL | typeof OUTSIDE | typeof FURNISHING | typeof LEAF;

export interface Part {
  o: THREE.Mesh;
  kind: Kind;
  floor: THREE.Object3D | null;
  leaf: THREE.Object3D | null;
  moves: boolean;
  inside: boolean;
}

const nameOf = (o: THREE.Object3D): string => o.userData.name ?? o.name;
const held = (a: Attr | null | undefined) => !!a && ((a as THREE.BufferAttribute).array ?? (a as THREE.InterleavedBufferAttribute).data?.array)?.length > 0;

export function partsOf(root: THREE.Object3D, floors: ReadonlySet<THREE.Object3D>, leaves: ReadonlySet<THREE.Object3D>, movers: ReadonlySet<THREE.Object3D>): Part[] {
  const out: Part[] = [];
  const walk = (o: THREE.Object3D, inside: boolean, kind: Kind, floor: THREE.Object3D | null, leaf: THREE.Object3D | null, moves: boolean) => {
    const n = nameOf(o);
    if (n.startsWith('shadow_')) return;
    if (n === 'interior') { inside = true; kind = FURNISHING; }
    if (floors.has(o)) floor = o;
    if (inside && /_shell|_ceiling/.test(n)) kind = SHELL;
    else if (inside && /_furniture/.test(n)) kind = FURNISHING;
    if (leaves.has(o)) { leaf = o; kind = LEAF; moves = true; }
    if (movers.has(o) || o.userData.static === false) moves = true;
    const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry | undefined;
    if (m.isMesh && g && m.count !== 0 && !g.isInstancedBufferGeometry && !(m as THREE.SkinnedMesh).isSkinnedMesh && !(m as THREE.BatchedMesh).isBatchedMesh
      && m.material && !Array.isArray(m.material) && held(g.attributes.position) && (!g.index || held(g.index)) && !g.morphAttributes.position) {
      out.push({ o: m, kind, floor, leaf, moves, inside });
    }
    for (const c of o.children) walk(c, inside, kind, floor, leaf, moves);
  };
  walk(root, false, OUTSIDE, null, null, false);
  return out;
}

const GAPPY = /(?<!reflect_)blind|louv|slats?($|_)|railing|balust|grill|grate|bars$|wire|(^|_)net(ting)?$|chain|lattice|trellis|curtain|drape/i;

export function blocks(o: THREE.Mesh) {
  const m = o.material as Mat, g = o.geometry;
  if (GAPPY.test(m.name)) return false;
  if (!(o.layers.mask & 1) || !o.frustumCulled) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || !m.depthWrite || !m.colorWrite || !m.depthTest || !m.visible) return false;
  if (m.blending !== THREE.NormalBlending || m.wireframe || m.alphaMap || m.displacementMap || m.transmission > 0 || m.stencilWrite) return false;
  if (m.maskNode || m.maskShadowNode || m.opacityNode || m.alphaTestNode || m.positionNode || m.vertexNode || m.depthNode || m.transmissionNode || m.backdropNode || m.fragmentNode || m.outputNode) return false;
  if (m.clippingPlanes?.length || m.depthFunc !== THREE.LessEqualDepth) return false;
  if (g.drawRange.start !== 0 || g.drawRange.count < (g.index ?? g.attributes.position).count) return false;
  if ((m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial) return !m.colorNode;
  return m.name === 'glass_frosted' || m.name === 'window_view';
}

export function windowsOf(extra: unknown, M: THREE.Matrix4): Glazed[] {
  if (!extra) return [];
  const c = new THREE.Vector3(), n = new THREE.Vector3();
  const { placement, windows } = extra as { placement?: unknown; windows?: unknown };
  return readHifi({ extra: { placement, windows } } as unknown as AssetEntry).windows.map((w) => {
    const [fx, fz] = yawForward(w.yaw);
    c.set(...w.p).applyMatrix4(M); n.set(fx, 0, fz).transformDirection(M);
    return { x: c.x, y: c.y, z: c.z, nx: n.x, nz: n.z, w: w.w, h: w.h };
  });
}

export function glazing(p: Part) {
  const m = p.o.material as THREE.Material, g = p.o.geometry;
  if (p.kind === FURNISHING || !m.transparent || (p.o as THREE.InstancedMesh).isInstancedMesh || /decal|weather|grime|stain|shadow|dirt/i.test(m.name)) return false;
  return (g.index ?? g.attributes.position).count <= 60000;
}

export function sizeOf(g: THREE.BufferGeometry) {
  const I = g.index, k = I?.array instanceof Uint16Array ? 2 : 4;
  return g.attributes.position.count * 12 + (I ? Math.ceil((I.count * k) / 4) * 4 : 0);
}

export function shapeOf(g: THREE.BufferGeometry, into?: ArrayBuffer, at = 0): Shape {
  const P = g.attributes.position as Attr, I = g.index, n = P.count;
  const plain = !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.itemSize === 3 && !P.normalized && P.array instanceof Float32Array;
  let pos: Float32Array, idx: Shape['idx'] = null;
  if (plain && !into) pos = (P.array as Float32Array).subarray(0, n * 3);
  else {
    pos = into ? new Float32Array(into, at, n * 3) : new Float32Array(n * 3);
    if (plain) pos.set((P.array as Float32Array).subarray(0, n * 3));
    else for (let i = 0, k = 0; i < n; i++, k += 3) { pos[k] = P.getX(i); pos[k + 1] = P.getY(i); pos[k + 2] = P.getZ(i); }
  }
  if (I) {
    const own = I.array instanceof Uint16Array || I.array instanceof Uint32Array;
    if (into) { idx = new (I.array instanceof Uint16Array ? Uint16Array : Uint32Array)(into, at + n * 12, I.count); idx.set(I.array.subarray(0, I.count)); }
    else idx = own ? (I.array as Uint16Array | Uint32Array) : Uint32Array.from(I.array);
  }
  return { pos, idx };
}

export function copiesOf(im: THREE.InstancedMesh): Copies | null {
  const g = im.geometry;
  if (im.count > 256 || !im.count) return null;
  if (!g.boundingBox) g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  return { box: [min.x, min.y, min.z, max.x, max.y, max.z], at: Float32Array.from(im.instanceMatrix.array.subarray(0, im.count * 16)), m: im.matrixWorld.elements.slice() };
}
