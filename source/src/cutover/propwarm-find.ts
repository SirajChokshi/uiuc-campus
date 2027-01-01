import * as THREE from 'three/webgpu';
import type { Any } from './api.ts';


export const QUEST = /^quest:/;
export const MARKERS = 'activities';
export const GEAR = /^pastimes:/;

export interface Found { m: Any; far: number }

const ball = new THREE.Sphere();
const usable = (m: Any, cam: THREE.Camera) => !!m.isMesh && !m.isBatchedMesh && !m.isSkinnedMesh && !!m.material && !Array.isArray(m.material) &&
  m.material.visible !== false && m.material.colorWrite !== false && !!m.geometry?.attributes?.position && m.layers.test(cam.layers) &&
  !(m.isInstancedMesh && m.count === 0) && !(m.castShadow && !m.receiveShadow && !m.geometry.attributes.normal);

function gap(m: Any, eye: THREE.Vector3) {
  if (!m.frustumCulled) return 0;
  const g = m.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere();
  ball.copy((m.isInstancedMesh && m.boundingSphere) || g.boundingSphere).applyMatrix4(m.matrixWorld);
  return Math.max(0, ball.center.distanceTo(eye) - ball.radius);
}

export function propsOf(scene: THREE.Object3D, cam: THREE.Camera): Found[] {
  const out: Found[] = [], marks: Found[] = [], seen = new Set<string>(), eye = new THREE.Vector3().setFromMatrixPosition(cam.matrixWorld);
  for (const root of scene.children as Any[]) {
    if (root.name === MARKERS) {
      for (const m of root.children) if (!m.isInstancedMesh && usable(m, cam)) marks.push({ m, far: Infinity });
      continue;
    }
    if (!QUEST.test(root.name) || !root.visible) continue;
    root.updateMatrixWorld(true);
    root.traverseVisible((m: Any) => {
      if (!usable(m, cam)) return;
      const k = `${m.material.id}|${+!!m.receiveShadow}|${+!!m.isInstancedMesh}|${+!!m.instanceColor}|${Object.keys(m.geometry.attributes).join()}`;
      if (seen.has(k)) return;
      seen.add(k);
      out.push({ m, far: gap(m, eye) });
    });
  }
  return [...out.sort((a, b) => a.far - b.far), ...marks];
}

export function stageGear(world: Any): number {
  const all: Map<Any, Any> | undefined = world?.fixtures;
  if (!(all instanceof Map) || !all.size || typeof world.stage !== 'function' || typeof world.me !== 'function' || world.indoors?.()) return 0;
  const mine = new Map([...all].filter(([f]) => GEAR.test(f?.key ?? '')));
  if (!mine.size) return 0;
  const before = world.all?.size ?? 0;
  world.fixtures = mine;
  try { world.stage(world.me(), true); } finally {
    for (const [f, s] of mine) all.set(f, s);
    for (const [f] of all) if (GEAR.test(f?.key ?? '') && !mine.has(f)) all.delete(f);
    world.fixtures = all;
  }
  return (world.all?.size ?? 0) - before;
}
