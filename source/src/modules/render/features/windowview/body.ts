import * as THREE from 'three/webgpu';
import type { WindowView } from '../../api.ts';
import type { Graph } from '../../features.ts';
import { T, If, type N } from '../../tsl.ts';
import { MOVER } from '../ao/tag.ts';
import { bodyShare, clearance, GIRTH, groundOf, STATURE, STRIDE, type Ground } from './stance.ts';

const PEOPLE = new Set(['character', 'crowd']);
const MARKED = 1 - (MOVER - 0.5) / 2048;

export function isPerson(b: N): boolean {
  const m = b.material;
  if (m.userData?.weather === 'moving' || b.object?.isSkinnedMesh) return true;
  for (let o = b.object; o; o = o.parent) if (PEOPLE.has(o.name)) return true;
  return false;
}

export function body() {
  const at: N = T.uniform(new THREE.Vector4(0, 0, 0, -1)).setGroup(T.renderGroup);
  const cache = new WeakMap<WindowView, Ground[]>(), feet = new THREE.Vector3();
  return {
    follow(v: WindowView | null, root: THREE.Object3D | null | undefined) {
      at.value.w = -1;
      if (!v || !root) return;
      let ground = cache.get(v);
      if (!ground) cache.set(v, (ground = groundOf(v)));
      const { x, y, z } = root.getWorldPosition(feet), d = clearance(ground, x, y, z);
      if (d > -GIRTH && d < STRIDE[1] + GIRTH / 2) at.value.set(x, y, z, bodyShare(d));
    },
    even(g: Graph, st: N, out: N) {
      const G = g.buf.indirect;
      if (!G) return out;
      If(at.w.greaterThanEqual(0), () => {
        const a = G.sample(st).a.toVar();
        If(a.greaterThan(0.75).and(a.lessThanEqual(MARKED)), () => {
          const q = g.S.world(g.S.at(st)).sub(at.xyz).toVar();
          If(T.length(q.xz).lessThan(GIRTH).and(q.y.greaterThan(-0.5)).and(q.y.lessThan(STATURE)), () => { out.assign(at.w); });
        });
      });
      return out;
    },
  };
}
