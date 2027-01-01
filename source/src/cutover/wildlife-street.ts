

import type * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import { cut, type Any } from './api.ts';
import { drawsStreet } from './port-street.ts';

const ROOTS = new Set(['squirrels', 'wildlife']);
const G = globalThis as Any;

export const isWildlife = (o: { name: string }) => ROOTS.has(o.name);

export function anyShown(root: THREE.Object3D, sees: (x: number, y: number, z: number) => boolean) {
  if (!root.visible) return false;
  for (const o of root.children as THREE.Mesh[]) {
    const g = o.geometry as THREE.InstancedBufferGeometry | undefined, A = g?.attributes.iA as THREE.InterleavedBufferAttribute | undefined;
    if (!o.visible || !A || !g!.instanceCount) continue;
    const D = A.data.array, s = A.data.stride, B = g!.attributes.iB as THREE.InterleavedBufferAttribute | undefined;
    for (let i = 0, n = Math.min(g!.instanceCount, D.length / s); i < n; i++) {
      const k = i * s;
      if (B && (root.name === 'squirrels' ? D[k + 5] <= 0 : D[k + 6] <= 0)) continue;
      if (sees(D[k], D[k + 1], D[k + 2])) return true;
    }
  }
  return false;
}

export function cameraOutside(env: Any) {
  const v = G.__door?.view;
  return v?.live ? v.eye === 'outside' : !(env.indoors ?? env.inside);
}

export function routeWildlife(ctx: Ctx, I: Any, env: Any) {
  const r: Any = ctx.renderer, pipe = r.drawingPipeline, project = pipe?.project, sight = I?.sight, pass = I?.street, C = G.__compose;
  if (typeof project !== 'function' || typeof pass !== 'function' || !sight || typeof C?.hdr !== 'function' || typeof env?.asOutdoors !== 'function') return false;
  const { scene, camera } = ctx, stats = (cut.notes.wildlifeStreet = { on: true, shared: 0, alone: 0, hidden: 0 });
  const roots: THREE.Object3D[] = [];
  const note = (e: { child: THREE.Object3D }) => { if (isWildlife(e.child) && !roots.includes(e.child)) roots.push(e.child); };
  for (const child of scene.children) note({ child });
  scene.addEventListener('childadded', note);
  scene.addEventListener('childremoved', (e) => { const i = roots.indexOf(e.child); if (i >= 0) roots.splice(i, 1); });
  let alone = false, walking = false;

  const sees = (x: number, y: number, z: number) => {
    const e = camera.matrixWorld.elements;
    if ((x - e[12]) * e[8] + (y - e[13]) * e[9] + (z - e[14]) * e[10] > 2) return false;
    const v = sight.view;
    if (v?.active && !v.sees(x, z, 1)) return false;
    return !(sight.walled && sight.walls?.occ?.hidesBox?.(x - 0.5, y - 0.2, z - 0.5, x + 0.5, y + 0.6, z + 0.5));
  };
  const shown = () => { for (let i = 0; i < roots.length; i++) if (anyShown(roots[i], sees)) return true; return false; };

  const add = (self: Any, cam: Any, L: Any, clip: Any) => {
    for (const q of roots) {
      if (!q.visible || !q.layers.test(cam.layers)) continue;
      for (const c of q.children as THREE.Mesh[]) {
        const g = c.geometry as THREE.InstancedBufferGeometry | undefined;
        if (clip?.shadowPass ? c.castShadow : g?.instanceCount !== 0) project.call(self, c, cam, q.renderOrder, L, clip);
      }
    }
  };

  pipe.project = function (o: Any, cam: Any, order: Any, L: Any, clip: Any) {
    if (o === scene) {
      if ((!sight.street && !alone) || !roots.length || !stats.on) return project.call(this, o, cam, order, L, clip);

      if (alone) { for (const q of scene.children) if ((q as Any).isLight) project.call(this, q, cam, order, L, clip); }
      else { walking = true; try { project.call(this, o, cam, order, L, clip); } finally { walking = false; } }
      add(this, cam, L, clip);
      return;
    }
    if (o.parent === scene && stats.on && (walking || sight.apart || (env.housed && C.on)) && isWildlife(o)) return;
    return project.call(this, o, cam, order, L, clip);
  };

  I.street = (h: Any) => {
    const n = I.stats?.street;
    pass.call(I, h);
    if (!stats.on || !C.on || !shown()) return;
    if (I.stats?.street !== n) { stats.shared++; return; }
    if (!cameraOutside(env) && !drawsStreet()) { stats.hidden++; return; }
    stats.alone++;
    const link = (I.E ?? cut.engine)?.app?.envlink;
    C.ground = I.ground;
    alone = true;
    try { env.asOutdoors(() => C.hdr(h), link?.active && link.apply ? () => link.apply(link) : undefined); } finally { alone = false; }
  };
  return true;
}
