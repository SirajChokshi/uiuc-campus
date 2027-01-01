import type * as THREE from 'three/webgpu';
import type { Any } from './api.ts';


export type Side = 'inside' | 'outside' | 'both' | 'twice' | 'none';

export const isInside = (o: Any) => o.name === 'crowd:inside' || o.userData?.walkinInside === true;

export const isOwnCaster = (o: Any) => o.name === 'crowd' && o.isMesh === true && o.geometry?.attributes?.aPlace?.count === 2;

const listed = (spec: Any, root: Any) => { const i = spec?.interior; return !!i && (i === root || (Array.isArray(i) && i.includes(root))); };

export class Sides {
  private scene: THREE.Object3D;
  private body: () => THREE.Object3D | null | undefined;
  private one: Any = null;

  constructor(scene: THREE.Object3D, body: () => THREE.Object3D | null | undefined) { this.scene = scene; this.body = body; }

  get apart() {
    const one = this.one;
    if (one && one.parent === this.scene && isInside(one)) return true;
    const all = this.scene.children;
    this.one = null;
    for (let i = 0; i < all.length; i++) if (isInside(all[i])) { this.one = all[i]; return true; }
    return false;
  }

  side(root: Any, view?: Any): Side | undefined {
    if (!root) return undefined;
    if (isInside(root)) return 'inside';
    const u = root.userData;
    if (u?.walkinOutside === true) return 'outside';
    if (root.name !== 'crowd' || u?.walkinShared || u?.walkinLeaf) return undefined;
    const spec = view?.spec ?? view;
    if (listed(spec, root)) return undefined;
    if (isOwnCaster(root)) return this.own(spec);
    return this.apart ? 'outside' : undefined;
  }

  private own(spec: Any): Side {
    const b: Any = this.body();
    if (!b) return 'both';
    let root = b;
    while (root.parent && root.parent !== this.scene) root = root.parent;
    return spec?.side?.(b, root, false) ?? (isInside(root) ? 'inside' : root.userData?.walkinOutside === true ? 'outside' : 'both');
  }
}
