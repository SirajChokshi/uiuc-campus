
import type * as THREE from 'three/webgpu';
import { occlusion } from '../../core/occlusion.ts';
import type { Pane } from './hifi-panes.ts';
import { HomeSight } from './sight.ts';

const under = (o: THREE.Object3D, top: THREE.Object3D) => { for (let n: THREE.Object3D | null = o; n; n = n.parent) if (n === top) return true; return false; };

function wallsOf(cam: THREE.Camera, home: THREE.Object3D) {
  const w = occlusion(cam)?.extra;
  return w instanceof HomeSight && w.root && under(w.root, home) ? w : null;
}

export function paneHidden(cam: THREE.Camera, home: THREE.Object3D, p: Pane) {
  const w = wallsOf(cam, home);
  if (!w) return false;
  for (let d = 0; d < 3; d++) {
    const r = (Math.abs(p.u[d]) * p.w + Math.abs(p.v[d]) * p.h) / 2 + 0.05, c = p.c[d] + p.n[d] * 0.05;
    pane[d] = c - r; pane[d + 3] = c + r;
  }
  return w.hides(pane, 0);
}
const pane = new Float64Array(6);
