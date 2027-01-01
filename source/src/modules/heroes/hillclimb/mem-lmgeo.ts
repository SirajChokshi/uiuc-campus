
import type * as THREE from 'three/webgpu';
import { codeGeometry, coding, startCoding } from '../../../core/slim/geometry.ts';

interface Hero {
  levels: readonly { path?: string }[];
  slots: ReadonlyMap<number, { p: { object: THREE.Object3D }; merged?: { mesh: THREE.Mesh } | null }>;
  proxy: THREE.Mesh | null;
}

const handed = new WeakSet<THREE.Object3D>();

function hand(o: THREE.Object3D | null | undefined) {
  if (!o || handed.has(o)) return;
  handed.add(o);
  o.traverse((c) => {
    const m = c as THREE.Mesh, g = m.geometry;
    if (m.isMesh && g && !(m as THREE.SkinnedMesh).isSkinnedMesh && !Object.keys(g.morphAttributes).length) codeGeometry(g);
  });
}

export function codeHeroes(renderer: THREE.WebGPURenderer, heroes: readonly Hero[]) {
  startCoding(renderer);
  if (!coding()) return;
  for (const h of heroes) {
    for (const [k, s] of h.slots) {
      if (!h.levels.some((o, i) => i !== k && o.path === h.levels[k].path)) hand(s.p.object);
      hand(s.merged?.mesh);
    }
    hand(h.proxy);
  }
}
