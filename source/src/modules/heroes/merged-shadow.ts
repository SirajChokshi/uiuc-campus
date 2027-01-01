import * as THREE from 'three/webgpu';

type Any = any;

const MOST = 80000;
let front: THREE.MeshBasicNodeMaterial | null = null;

const count = (g: THREE.BufferGeometry) => Math.floor(((g.index ?? g.attributes.position)?.count ?? 0) / 3) * 3;

export function plainCaster(o: THREE.Mesh) {
  const a = o as Any, m = o.material as Any, g = o.geometry as Any;
  return !a.isInstancedMesh && !a.isSkinnedMesh && !g.isInstancedBufferGeometry && !g.morphAttributes.position && !(a.count > 1)
    && g.drawRange.start === 0 && g.drawRange.count >= count(g)
    && !m.transparent && !m.alphaTest && !m.alphaHash && !m.alphaToCoverage && !m.displacementMap && m.shadowSide === null && m.allowOverride !== false
    && !m.alphaTestNode && !m.maskNode && !m.maskShadowNode && !m.castShadowNode && !m.castShadowPositionNode && !m.positionNode && !m.depthNode;
}

export interface MergedShadow {
  mesh: THREE.Mesh<THREE.InstancedBufferGeometry>;
  of: Set<THREE.Mesh>;
  dispose(): void;
}

export function mergeShadows(casters: readonly THREE.Mesh[], alone?: (o: THREE.Mesh) => boolean): MergedShadow | null {
  const of = casters.filter((o) => plainCaster(o) && !alone?.(o));
  if (of.length < 2 || of.reduce((n, o) => n + count(o.geometry) / 3, 0) > MOST) return null;

  let nv = 0, ni = 0;
  for (const o of of) { nv += o.geometry.attributes.position.count; ni += count(o.geometry) * ((o.material as THREE.Material).side === THREE.DoubleSide ? 2 : 1); }
  const pos = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let w = 0, i = 0;
  for (const o of of) {
    const a = o.geometry.attributes.position as THREE.BufferAttribute, src = o.geometry.index?.array, n = count(o.geometry), side = (o.material as THREE.Material).side, e = o.matrix.elements;
    const raw = a.array instanceof Float32Array && a.itemSize === 3 && a.isBufferAttribute ? a.array : null;
    for (let j = 0, k = w * 3; j < a.count; j++, k += 3) {
      const x = raw ? raw[j * 3] : a.getX(j), y = raw ? raw[j * 3 + 1] : a.getY(j), z = raw ? raw[j * 3 + 2] : a.getZ(j);
      pos[k] = e[0] * x + e[4] * y + e[8] * z + e[12]; pos[k + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; pos[k + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
    }
    const flip = o.matrix.determinant() < 0 !== (side === THREE.BackSide);
    for (let j = 0; j < n; j += 3) {
      const p = w + (src ? src[j] : j), q = w + (src ? src[j + 1] : j + 1), r = w + (src ? src[j + 2] : j + 2), second = flip ? r : q, third = flip ? q : r;
      idx[i++] = p; idx[i++] = second; idx[i++] = third;
      if (side === THREE.DoubleSide) { idx[i++] = p; idx[i++] = third; idx[i++] = second; }
    }
    w += a.count;
  }
  if (!i) return null;

  front ??= new THREE.MeshBasicNodeMaterial({ side: THREE.FrontSide });
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setIndex(new THREE.BufferAttribute(w < 65536 ? Uint16Array.from(idx) : idx, 1));
  g.computeBoundingBox(); g.computeBoundingSphere();
  g.instanceCount = 0;
  const mesh = new THREE.Mesh(g, front);
  mesh.name = 'shadow-merged'; mesh.castShadow = true; mesh.matrixAutoUpdate = false;
  mesh.raycast = () => {};
  mesh.onBeforeShadow = () => { g.instanceCount = 1; };
  mesh.onAfterShadow = () => { g.instanceCount = 0; };
  return { mesh, of: new Set(of), dispose() { mesh.removeFromParent(); g.dispose(); } };
}
