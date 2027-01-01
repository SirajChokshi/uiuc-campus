
import type * as THREE from 'three/webgpu';

type Hook = THREE.Object3D['onBeforeRender'];
interface Quiet { before: Hook; after: Hook; culled: boolean; exempt: unknown; hidden: THREE.Object3D[] }

const quiet = new WeakMap<THREE.Object3D, Quiet>();
function hush(this: THREE.Object3D) { (this as THREE.Mesh).count = 0; }
function speak(this: THREE.Object3D) { (this as THREE.Mesh).count = 1; }

export function hushMesh(m: THREE.Mesh) {
  if (quiet.has(m)) return;
  const hidden = m.children.filter((c) => c.visible);
  quiet.set(m, { before: m.onBeforeRender, after: m.onAfterRender, culled: m.frustumCulled, exempt: m.userData.noOcclude, hidden });
  for (const c of hidden) c.visible = false;
  m.onBeforeRender = hush; m.onAfterRender = speak;
  m.frustumCulled = false; m.userData.noOcclude = true;
}

export function unhush(m: THREE.Mesh) {
  const q = quiet.get(m);
  if (!q) return;
  quiet.delete(m);
  for (const c of q.hidden) c.visible = true;
  m.onBeforeRender = q.before; m.onAfterRender = q.after; m.frustumCulled = q.culled; m.count = 1;
  if (q.exempt === undefined) delete m.userData.noOcclude; else m.userData.noOcclude = q.exempt;
}
