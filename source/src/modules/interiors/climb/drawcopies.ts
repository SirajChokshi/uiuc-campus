
import * as THREE from 'three/webgpu';

const LEAST = 300, EACH = 12;
const MOST = 600;
const OWN = new Set(['bakelight', 'skylight']);

type Mat = THREE.MeshPhysicalNodeMaterial & { isMeshStandardMaterial?: boolean };
type Attr = THREE.InstancedBufferAttribute & { data?: THREE.InstancedInterleavedBuffer };

const proto = THREE.Object3D.prototype;

function sortable(m: Mat) {
  if (!m || Array.isArray(m) || !(m.isMeshStandardMaterial || m.isMeshStandardNodeMaterial)) return false;
  if (m.transparent || m.opacity < 1 || m.transmission > 0 || !m.depthWrite || !m.depthTest || m.blending !== THREE.NormalBlending) return false;
  if (m.userData.flame || m.userData.noOcclude) return false;
  return !m.positionNode && !m.vertexNode && !m.displacementMap && !m.transmissionNode && !m.backdropNode;
}

function lanes(m: THREE.InstancedMesh): Attr[] | null {
  const out = [m.instanceMatrix as Attr];
  if (m.instanceColor) out.push(m.instanceColor as Attr);
  const A = m.geometry.attributes as Record<string, Attr>;
  for (const k in A) {
    const a = A[k];
    if (a.data?.isInstancedInterleavedBuffer) return null;
    if (!a.isInstancedBufferAttribute) continue;
    if (!OWN.has(k)) return null;
    out.push(a);
  }
  return out.every((a) => a.array instanceof Float32Array && a.count >= m.count && a.meshPerAttribute === 1) ? out : null;
}

export function cullCopies(meshes: readonly THREE.Mesh[]): number {
  const users = new Map<ArrayBufferLike, number>(), found: [THREE.InstancedMesh, Attr[]][] = [];
  for (const o of new Set(meshes)) {
    const m = o as THREE.InstancedMesh;
    if (!m.isInstancedMesh) continue;
    for (const a of [m.instanceMatrix, m.instanceColor, ...Object.values(m.geometry.attributes)] as (Attr | null)[]) {
      if (a?.isInstancedBufferAttribute && a.array) users.set(a.array.buffer, (users.get(a.array.buffer) ?? 0) + 1);
    }
    const g = m.geometry;
    if (!m.parent || m.count < 2 || m.count > MOST || m.userData.reorder !== undefined || m.userData.noOcclude) continue;
    if (m.morphTexture || g.morphAttributes.position || !g.attributes.position || !m.frustumCulled) continue;
    if (m.onBeforeRender !== proto.onBeforeRender || m.onAfterRender !== proto.onAfterRender || m.onBeforeShadow !== proto.onBeforeShadow) continue;
    const tris = (g.index?.count ?? g.attributes.position.count) / 3;
    if (tris < EACH || tris * m.count < LEAST || !sortable(m.material as Mat)) continue;
    const l = lanes(m);
    if (l) found.push([m, l]);
  }
  let n = 0;
  for (const [m, l] of found) {
    if (l.some((a) => users.get(a.array.buffer) !== 1)) continue;
    m.userData.reorder = true; n++;
  }
  return n;
}
