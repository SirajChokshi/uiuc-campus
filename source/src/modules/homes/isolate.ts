import * as THREE from 'three/webgpu';
import type { Building } from '../../core/data.ts';
import { boundsOf } from '../../core/geo.ts';
import { GROUP, groups, RAPIER, refreshQueries } from '../../core/physics.ts';
import type { Ctx } from '../../core/types.ts';
import { toWorld2, type Frame2 } from './fit.ts';

export const TAG = 'home';

export function foreignColliders(ctx: Ctx, f: Frame2, y: number, h: number, inset = 0.3) {
  const [cx, cz] = toWorld2(f, f.w / 2, f.d / 2), out: RAPIER.Collider[] = [];
  const y0 = y + 0.35, y1 = y + Math.min(h, 2.4) - 0.2;
  const shape = new RAPIER.Cuboid(Math.max(0.1, f.w / 2 - inset), (y1 - y0) / 2, Math.max(0.1, f.d / 2 - inset));
  ctx.physics.world.intersectionsWithShape({ x: cx, y: (y0 + y1) / 2, z: cz }, { x: 0, y: Math.sin(f.yaw / 2), z: 0, w: Math.cos(f.yaw / 2) }, shape, (c) => {
    const tag = ctx.physics.tagOf(c)?.kind;
    if (tag !== TAG && tag !== 'ground' && !c.isSensor() && (!c.parent() || c.parent()!.isFixed())) out.push(c);
    return true;
  }, undefined, groups(GROUP.all, GROUP.static | GROUP.prop));
  return out;
}

export function foreignMeshes(ctx: Ctx, b: Building, f: Frame2, y: number, h: number, own: THREE.Object3D | null) {
  const bb = boundsOf(b.polygon[0]), [cx, cz] = toWorld2(f, f.w / 2, f.d / 2);
  const r = Math.min(f.w, f.d) / 2 - 0.3;
  const vol = new THREE.Box3(new THREE.Vector3(cx - r, y + 0.3, cz - r), new THREE.Vector3(cx + r, y + h - 0.4, cz + r));
  const limit = new THREE.Box3(new THREE.Vector3(bb.minX - 15, -1e4, bb.minZ - 15), new THREE.Vector3(bb.maxX + 15, 1e4, bb.maxZ + 15));
  const player = ctx.services.player.character.object, out: THREE.Object3D[] = [], box = new THREE.Box3();
  const visit = (o: THREE.Object3D) => {
    if (o === own || o === player || !o.visible || (o as THREE.Light).isLight) return;
    const m = o as THREE.Mesh;
    if (m.isMesh && m.geometry) {
      const im = o as THREE.InstancedMesh;
      if (im.isInstancedMesh) { im.computeBoundingBox(); box.copy(im.boundingBox!).applyMatrix4(o.matrixWorld); }
      else { if (!m.geometry.boundingBox) m.geometry.computeBoundingBox(); box.copy(m.geometry.boundingBox!).applyMatrix4(o.matrixWorld); }
      if (box.intersectsBox(vol) && box.min.x > limit.min.x && box.max.x < limit.max.x && box.min.z > limit.min.z && box.max.z < limit.max.z) out.push(o);
    }
    o.children.forEach(visit);
  };
  ctx.scene.updateMatrixWorld();
  ctx.scene.children.forEach(visit);
  return out;
}

export class Isolation {
  private cols: RAPIER.Collider[] = [];
  private meshes: THREE.Object3D[] = [];
  on = false;
  apply(cols: RAPIER.Collider[], meshes: THREE.Object3D[]) {
    if (this.on) return;
    this.on = true;
    this.cols = cols.filter((c) => c.isValid() && c.isEnabled()); this.cols.forEach((c) => c.setEnabled(false));
    this.meshes = meshes.filter((m) => m.visible); this.meshes.forEach((m) => (m.visible = false));
  }
  release() {
    if (!this.on) return;
    this.on = false;
    this.cols.forEach((c) => c.isValid() && c.setEnabled(true)); this.meshes.forEach((m) => (m.visible = true));
    this.cols = []; this.meshes = [];
  }
}

export function refresh(ctx: Ctx) {
  refreshQueries(ctx.physics);
}
