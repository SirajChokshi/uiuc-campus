
import * as THREE from 'three/webgpu';
import { idle, inSight, testable, type Batch } from '../core/batches.ts';
import type { Occlusion as Core } from '../core/occlusion.ts';
import type { Any } from './api.ts';
import type { Occlusion } from './portsight-walls.ts';

const sph = new THREE.Sphere(), box = new THREE.Box3(), asked = new Float64Array(6);

function bounds(o: Any) {
  let s: THREE.Sphere;
  if (o.boundingSphere !== undefined) { if (o.boundingSphere === null) o.computeBoundingSphere(); s = o.boundingSphere; }
  else { const g = o.geometry; if (g.boundingSphere === null) g.computeBoundingSphere(); s = g.boundingSphere; }
  const e = o.matrixWorld.elements, c = s.center;
  sph.center.set(e[0] * c.x + e[4] * c.y + e[8] * c.z + e[12], e[1] * c.x + e[5] * c.y + e[9] * c.z + e[13], e[2] * c.x + e[6] * c.y + e[10] * c.z + e[14]);
  const sx = e[0] * e[0] + e[1] * e[1] + e[2] * e[2], sy = e[4] * e[4] + e[5] * e[5] + e[6] * e[6], sz = e[8] * e[8] + e[9] * e[9] + e[10] * e[10];
  sph.radius = s.radius * Math.sqrt(sx > sy ? (sx > sz ? sx : sz) : sy > sz ? sy : sz);
  return sph;
}

function grow(a: THREE.Vector3, b: THREE.Vector3, m: number) {
  asked[0] = a.x - m; asked[1] = a.y - m; asked[2] = a.z - m; asked[3] = b.x + m; asked[4] = b.y + m; asked[5] = b.z + m;
}

export function blocked(O: Occlusion, o: Any, cam: THREE.Camera) {
  const g = o.geometry, m = o.material;
  if (o.userData.noOcclude || m.userData.noOcclude) return false;
  let hidden: boolean;
  const own = O.extra !== null ? O.extra.judge(o) : -1;
  if (own >= 0) hidden = own === 1;
  else if (testable(o as Batch)) hidden = inSight(o as Batch, O as unknown as Core, cam) === 0;
  else {
    if (!o.frustumCulled || g.isInstancedBufferGeometry) return false;
    const s = bounds(o);
    if (s.radius > 2500) return false;
    const G = g.boundingSphere ?? s;
    if (!g.boundingBox && g.attributes.position) g.computeBoundingBox();
    const B = g.boundingBox;
    if (!B || o.boundingSphere !== undefined || m.positionNode || g.morphAttributes.position || B.min.distanceTo(B.max) / 2 < G.radius - 0.05) grow(s.center, s.center, s.radius + 0.3);
    else { box.copy(B).applyMatrix4(o.matrixWorld); grow(box.min, box.max, 0.2); }
    hidden = O.hidesAt(asked, 0, -1);
  }
  if (hidden) O.stats.culled++;
  return hidden;
}

export function cullDraws(r: Any, scene: THREE.Scene, camera: THREE.Camera, O: Occlusion) {
  const pipe = r.drawingPipeline, project = pipe.project, push = pipe.pushRenderItem;
  const trimmed = new Set<Any>();
  let on = false;

  const keep = function (this: Any, list: Any, o: Any, g: Any, mat: Any, order: number, z: number, group: Any, clip: Any) {
    if (on && o.type === 'Mesh' && !(o.isInstancedMesh === true && o.count === 0) && !(g.isInstancedBufferGeometry === true && g.instanceCount === 0)) {
      const hidden = blocked(O, o, camera);
      if (o._batch?.moved) trimmed.add(o);
      if (hidden) return;
    }
    push.call(this, list, o, g, mat, order, z, group, clip);
  };

  pipe.project = function (o: Any, cam: Any, order: number, list: Any, clip: Any) {
    if (o !== scene || cam !== camera || on || clip?.shadowPass || r._precompilationState || r._renderObjectFunction) return project.call(this, o, cam, order, list, clip);
    O.stats.culled = O.stats.copies = 0;
    O.update(camera);
    if (!O.testing) {
      if (trimmed.size) { for (const b of trimmed) idle(b); trimmed.clear(); }
      return project.call(this, o, cam, order, list, clip);
    }
    on = true;
    const own = Object.hasOwn(pipe, 'pushRenderItem');
    pipe.pushRenderItem = keep;
    try { return project.call(this, o, cam, order, list, clip); } finally {
      on = false;
      if (own) pipe.pushRenderItem = push; else delete pipe.pushRenderItem;
    }
  };
}
