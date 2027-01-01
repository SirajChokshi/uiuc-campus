import * as THREE from 'three/webgpu';
import type { Ctx } from '../core/types.ts';
import type { Any } from './api.ts';
import { drawable } from './exitwarm-build.ts';
import { STREET, bodyOf } from './exitwarm-find.ts';
import type { Wanted } from './tripcalm-hooks.ts';




export const NEAR = STREET + 1, AROUND = STREET + 2;
export const extra = (rank: number) => rank < 0 || rank > STREET;
const REACH = 100;
const MOST = 60;

const EFFECTS = new Set(['fx:sprites', 'fx:decals']);
const GEAR = /^(quest:|encounter$|story-set$)/;

const caster = (m: Any) => (m.castShadow && !m.receiveShadow) || (m.geometry.isInstancedBufferGeometry && m.geometry.instanceCount === 0 && m.castShadow && !m.geometry.attributes.normal);

const ball = new THREE.Sphere(), eye = new THREE.Vector3();
function gap(m: Any) {
  const g = m.geometry;
  if (!g.boundingSphere) g.computeBoundingSphere();
  if (m.isInstancedMesh && !m.boundingSphere) m.computeBoundingSphere();
  ball.copy((m.isInstancedMesh && m.boundingSphere) || g.boundingSphere).applyMatrix4(m.matrixWorld);
  return Math.max(0, Math.hypot(ball.center.x - eye.x, ball.center.z - eye.z) - ball.radius);
}

export function shellsOf(ctx: Ctx, homes: readonly Any[], home: Any): Any[] {
  const out: Any[] = [];
  for (const h of homes) {
    const o = h !== home && h.shown;
    if (!o || o === h.model || o.visible === false) continue;
    o.updateWorldMatrix(true, true);
    o.traverseVisible((m: Any) => { if (drawable(m, ctx.camera) && !caster(m)) out.push(m); });
  }
  return out;
}

export function gearAround(ctx: Ctx, at: { x: number; z: number }): Any[] {
  const out: { m: Any; d: number }[] = [];
  eye.set(at.x, 0, at.z);
  for (const root of ctx.scene.children as Any[]) {
    if (!root.visible || !GEAR.test(root.name)) continue;
    root.updateMatrixWorld(true);
    root.traverseVisible((m: Any) => {
      if (!drawable(m, ctx.camera) || caster(m)) return;
      const d = gap(m);
      if (d < REACH) out.push({ m, d });
    });
  }
  return out.sort((a, b) => a.d - b.d).slice(0, MOST).map((g) => g.m);
}

export function widen(ctx: Ctx, list: Wanted[], home: Any, homes: readonly Any[], lingers: boolean, samples: Iterable<Any> = []): Wanted[] {
  const out: Wanted[] = [], seen = { in: new Set<Any>(), out: new Set<Any>() };
  const add = (meshes: Any[], inside: boolean, rank: number) => {
    const had = inside ? seen.in : seen.out;
    for (const m of meshes) if (!had.has(m)) { had.add(m); out.push({ m, inside, rank }); }
  };
  const effects: Any[] = [], markers: Any[] = [];
  for (const root of ctx.scene.children as Any[]) {
    if (root.name === 'fx') { for (const m of root.children) if (EFFECTS.has(m.name) && drawable(m, ctx.camera)) effects.push(m); }
    else if (root.name === 'activities') root.traverse((m: Any) => { if (drawable(m, ctx.camera)) markers.push(m); });
  }
  const shells = shellsOf(ctx, homes, home);
  const sampled: Any[] = [];
  for (const root of samples) {
    root.updateMatrixWorld(true);
    root.traverseVisible((m: Any) => { if (drawable(m, ctx.camera) && !caster(m)) sampled.push(m); });
  }

  for (const w of list) add([w.m], w.inside, w.rank);
  add(bodyOf(ctx), false, NEAR);
  add(effects, false, NEAR);
  if (lingers) add(markers, true, NEAR);
  add(sampled, false, NEAR);
  add(shells, true, AROUND);
  add(shells, false, AROUND);
  add(gearAround(ctx, ctx.services.player?.position ?? ctx.camera.position), false, AROUND);
  add(markers, false, AROUND);
  return out.sort((a, b) => a.rank - b.rank);
}
