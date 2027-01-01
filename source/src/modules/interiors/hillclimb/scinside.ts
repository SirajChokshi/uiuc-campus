
import type * as THREE from 'three/webgpu';
import { enclose } from '../../../core/enclosure-view.ts';
import type { Ctx } from '../../../core/types.ts';

export function shellOf(root: THREE.Object3D): THREE.Mesh[] {
  return root.children.filter((o): o is THREE.Mesh => (o as THREE.Mesh).isMesh === true && !(o as THREE.InstancedMesh).isInstancedMesh);
}

const builtIn = (scene: THREE.Scene) => scene.children.find((o) => o.name.startsWith('interior:') && o.userData.light) ?? null;

export function encloseFloors(ctx: Pick<Ctx, 'scene' | 'events'>) {
  const { scene, events } = ctx;
  let held: THREE.Object3D | null = null;
  const release = () => {
    if (!held) return;
    held.removeEventListener('removed', release);
    held = null;
    enclose(scene, null);
  };
  events.on('interior:floor', () => {
    const root = builtIn(scene);
    if (root === held) return;
    release();
    if (!root) return;
    held = root;
    root.addEventListener('removed', release);
    enclose(scene, root, shellOf(root), []);
  });
  events.on('interior:unload', release);
}
