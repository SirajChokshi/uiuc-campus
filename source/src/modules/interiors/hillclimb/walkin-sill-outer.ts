import * as THREE from 'three/webgpu';
import { holeOf, outer, type Axes } from '../../../core/hillclimb/walkin-leaf-outer.ts';
import type { Doorway, WalkIn } from './walkin-api.ts';
import type { Shown } from './walkin-sill.ts';
import { OUTER, type Region, type Soup } from './walkin-sill-probe.ts';

export function shownOutside(w: WalkIn): Shown | null {
  const c = w.now, P = outer.peers, seen = c && P?.seen();
  if (!c || !P || !seen?.gate) return null;
  const now = seen.gate, d = c.door, f: Axes = { x: d.at.x, y: d.at.y, z: d.at.z, nx: d.nx, nz: d.nz };
  const g = P.gate?.(d) ?? now;
  if (g.nx * f.nx + g.nz * f.nz < 0.95) return null;
  const H = holeOf(g, f), inside = seen.eyeInside;
  return {
    door: d, load: c.load, of: d, key: inside ? 'in' : 'out',
    cut: { x: f.x, z: f.z, nx: f.nx, nz: f.nz, s0: H.s0, s1: H.s1, lo: f.y + H.y0, hi: f.y + H.y1, back: H.back - 0.4, front: H.front + Math.max(0, H.cut) },
    split: inside ? undefined : { back: H.back, lined: (g.deep ?? 0) > 0.01 }, inside,
    on: inside || ((now.show ?? 1) > 0.5 && (now.cut ?? 0.1) >= 0),
  };
}

export const facesReady = (d: Doorway): boolean => outer.peers?.sillReady?.(d) !== 'wait';

let stand: THREE.Mesh | null = null;
export function fillOutside(S: Soup, d: Doorway, f: Axes, R: Region) {
  stand ??= new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial());
  const src = S.srcs.push({ mesh: stand, kind: OUTER, M: new THREE.Matrix4() }) - 1;
  outer.peers?.sill?.(d, f, R, (v, k) => S.add(v, k, src, 0));
}
