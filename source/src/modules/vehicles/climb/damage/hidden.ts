import type * as THREE from 'three';

const held = new WeakMap<THREE.Object3D, { node: THREE.Object3D; parent: THREE.Object3D }[]>();

export function withhold(scene: THREE.Object3D) {
  const found: { node: THREE.Object3D; parent: THREE.Object3D }[] = [];
  const walk = (o: THREE.Object3D) => {
    for (const c of o.children) if (c.userData?.hidden === true) found.push({ node: c, parent: o }); else walk(c);
  };
  walk(scene);
  if (!found.length) return;
  for (const { node } of found) node.removeFromParent();
  held.set(scene, found);
}

export function giveBack(scene: THREE.Object3D) {
  for (const { node, parent } of held.get(scene) ?? []) parent.add(node);
  held.delete(scene);
}

export const lampSource = (name: string) => name.replace(/_(hood|trunk|tailgate|bumper_[fr]|mirror_[lr])$/, '');
