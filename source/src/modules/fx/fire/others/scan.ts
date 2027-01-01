import type * as THREE from 'three/webgpu';
import { FLAME_A, isFlame } from '../../../interiors/int-interiors/flames.ts';
import { lightFixture } from './fixtures.ts';
import { lightAuthored } from './indoor.ts';
import { burns, isModelLight } from './models.ts';
import type { Attr } from './pieces.ts';

const SLICE = 1500, REST = 0.8;
const seen = new WeakMap<THREE.Object3D, THREE.BufferGeometry>();
const NONE: { dispose(): void }[] = [];

function look(o: THREE.Object3D) {
  const m = o as THREE.Mesh;
  if (!m.isMesh || Array.isArray(m.material) || !m.material) return;
  if (m.name === 'glow') { lightFixture(m); return; }
  const mat = m.material as THREE.MeshStandardMaterial;
  if (seen.get(m) === m.geometry || (m as THREE.SkinnedMesh).isSkinnedMesh) return;
  if (!isFlame(mat.name)) {
    if (!isModelLight(mat.name)) return;
    if (!burns(m)) { seen.set(m, m.geometry); return; }
  }
  const im = m as THREE.InstancedMesh;
  if (im.isInstancedMesh && !im.count) return;
  const tex = mat.emissiveMap?.name === 'neutral' ? null : mat.emissiveMap;
  if (mat.userData.flame && !m.geometry.attributes[FLAME_A]) { seen.set(m, m.geometry); return; }
  const U = tex ? (m.geometry.attributes[tex.channel ? `uv${tex.channel}` : 'uv'] as Attr | undefined) : null;
  if (tex && !U) return;
  const src = m.geometry;
  lightAuthored(m, NONE, U ?? null, !!m.geometry.attributes[FLAME_A]);
  seen.set(m, m.geometry);
  if (m.geometry !== src) m.geometry.addEventListener('dispose', () => seen.delete(m));
}

interface Reader { read(...a: unknown[]): Promise<{ group: THREE.Object3D }> }

export function watchAuthored(kit: object) {
  const k = kit as Reader, read = k.read;
  k.read = function (...a) {
    return read.apply(this, a).then((got) => { got.group.traverse(look); return got; });
  };
}

export class FlameScan {
  private stack: THREE.Object3D[] = [];
  private rest = 0;
  private inside = false;

  step(scene: THREE.Object3D, dt: number, inside: boolean) {
    if (inside !== this.inside) { this.inside = inside; this.stack.length = 0; this.rest = 0; }
    if (!this.stack.length) {
      if ((this.rest -= dt) > 0) return;
      this.stack.push(scene);
      this.rest = inside ? REST : REST * 5;
    }
    for (let i = 0; i < SLICE && this.stack.length; i++) {
      const o = this.stack.pop()!;
      if (o.name === 'fx' || o.name === 'character' || o.name === 'vehicles') continue;
      look(o);
      for (let k = 0; k < o.children.length; k++) this.stack.push(o.children[k]);
    }
  }
}
