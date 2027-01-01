import * as THREE from 'three/webgpu';
import type { Fire, FireService } from '../api.ts';
import type { FireWorld } from '../layer.ts';
import { otherFire } from './light.ts';

const X = -561.9, Z = -268.8, NEAR = 90;
const CONE = 12;
const m4 = new THREE.Matrix4(), v = new THREE.Vector3();

function hideCones(root: THREE.Object3D, looked: WeakSet<THREE.BufferGeometry>, ground: number) {
  let foot = Infinity;
  root.traverse((o) => {
    const m = o as THREE.Mesh, g = m.geometry, srf = g?.attributes.srf as THREE.BufferAttribute | undefined, P = g?.attributes.position as THREE.BufferAttribute | undefined;
    if (!m.isMesh || !srf?.array || !P?.array || looked.has(g) || (m as THREE.InstancedMesh).isInstancedMesh) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    v.copy(g.boundingSphere!.center).applyMatrix4(m.matrixWorld);
    if (Math.hypot(v.x - X, v.z - Z) > g.boundingSphere!.radius + 1) return;
    looked.add(g);
    const list: number[] = [];
    let low = Infinity;
    for (let i = 0; i < P.count; i++) {
      if (Math.abs(srf.getZ(i) - CONE) > 0.1) continue;
      v.fromBufferAttribute(P, i).applyMatrix4(m.matrixWorld);
      if (Math.hypot(v.x - X, v.z - Z) > 0.4 || v.y < ground - 0.5 || v.y > ground + 2) continue;
      list.push(i);
      low = Math.min(low, v.y);
    }
    if (!list.length) return;
    const down = v.set(X, low, Z).applyMatrix4(m4.copy(m.matrixWorld).invert()).y;
    for (const i of list) P.setY(i, down);
    P.needsUpdate = true;
    foot = Math.min(foot, low);
  });
  return foot;
}

export class SceneryFires {
  private fire: Fire | null = null;
  private looked = new WeakSet<THREE.BufferGeometry>();
  private foot = NaN;
  private next = 0;

  step(fire: FireService, w: FireWorld, scene: THREE.Object3D) {
    const d = Math.hypot(X - w.cam.x, Z - w.cam.z);
    if (d > NEAR || w.indoors) { this.end(); return; }
    const root = scene.children.find((o) => o.name === 'dressing');
    const ground = w.ctx.services.world?.groundY?.(X, Z);
    if (!root?.visible || ground === undefined || !Number.isFinite(ground)) { this.end(); return; }
    if (d < 60 && w.time >= this.next) {
      const foot = hideCones(root, this.looked, ground);
      if (Number.isFinite(foot) && !(Math.abs(foot - this.foot) < 0.01)) { this.foot = foot; this.end(); }
      this.next = w.time + (Number.isFinite(this.foot) ? 2 : 0.5);
    }
    if (this.fire?.burning) return;
    const hid = Number.isFinite(this.foot), k = hid ? 1 : 1.3, y = hid ? this.foot : ground + 0.42;
    this.fire = otherFire(fire, 'firetable', { x: X, y, z: Z }, { width: 0.6 * k, length: 0.6 * k, height: 0.5 * k }, { owner: this, floor: y - 0.05 });
  }

  private end() { this.fire?.stop(true); this.fire = null; }
  clear() { this.fire = null; }
}
