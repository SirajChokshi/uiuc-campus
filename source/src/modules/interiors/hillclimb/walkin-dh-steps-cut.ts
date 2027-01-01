
import * as THREE from 'three/webgpu';
import type { XZ } from '../../../core/data.ts';
import { carve, carving, prisms, type Carve } from '../carve.ts';
import { piece, readable, type Corner } from './walkin-leaf-cut.ts';
import { toWorld, type Frame, type Soup } from './walkin-sill-probe.ts';

export type Hole = [number, number, number, number, number, number];

export const ringOf = (f: Frame, H: Hole): XZ[] => [[H[0], H[2]], [H[3], H[2]], [H[3], H[5]], [H[0], H[5]]].map(([s, a]) => { const p = toWorld(f, s, 0, a); return [p.x, p.z] as XZ; });

export const localCut = (...L: Hole[]): Carve => carving(L.flatMap((H) => prisms([[[H[0], H[2]], [H[3], H[2]], [H[3], H[5]], [H[0], H[5]]]], H[1], H[4])))!;

interface Taken { src: THREE.Mesh; g: THREE.BufferGeometry; at: number[]; was: number[]; rest: THREE.Mesh | null }

export class Opening {
  private taken: Taken[] = [];
  private on = false;
  stuck = 0;

  constructor(S: Soup, H: Hole, skip: (m: THREE.Mesh, t: number) => boolean = () => false, more: Hole[] = []) {
    const C = localCut(H, ...more), by = new Map<number, { at: number[]; was: number[]; cut: Corner[] }>();
    for (let t = 0; t < S.n; t++) {
      const left = carve(C, S.t, t * 3, t * 3 + 1, t * 3 + 2);
      if (!left) continue;
      const i = S.src[t], src = S.srcs[i].mesh, g = src.geometry, at = S.at[t];
      if (skip(src, at / 3)) continue;
      if (!g.index || !readable(g) || g.groups.length > 1 || g.userData.saved || g.userData.ranges) { this.stuck++; continue; }
      let q = by.get(i);
      if (!q) by.set(i, (q = { at: [], was: [], cut: [] }));
      const I = g.index.array;
      q.at.push(at); q.was.push(I[at], I[at + 1], I[at + 2]);
      for (const F of left) for (let k = 1; k + 1 < F.length; k++) for (const c of [F[0], F[k], F[k + 1]]) q.cut.push({ t: at / 3, w: [1 - c[3] - c[4], c[3], c[4]] });
    }
    for (const [i, q] of by) {
      const src = S.srcs[i].mesh;
      let rest: THREE.Mesh | null = null;
      if (q.cut.length) {
        const geo = piece(src.geometry, [], q.cut), im = src as THREE.InstancedMesh;
        if (im.isInstancedMesh) { const r = new THREE.InstancedMesh(geo, src.material, 1), M = new THREE.Matrix4(); im.getMatrixAt(0, M); r.setMatrixAt(0, M); rest = r; }
        else rest = new THREE.Mesh(geo, src.material);
        rest.name = `steps-rest:${src.name}`;
        rest.userData = { walkinSill: true, walkinRest: true, stepsRest: true, noOcclude: true };
        rest.receiveShadow = src.receiveShadow; rest.castShadow = src.castShadow; rest.renderOrder = src.renderOrder; rest.layers.mask = src.layers.mask;
        rest.raycast = () => {};
        rest.matrixAutoUpdate = false;
        if (src.matrixAutoUpdate) src.updateMatrix();
        rest.matrix.copy(src.matrix);
      }
      this.taken.push({ src, g: src.geometry, at: q.at, was: q.was, rest });
    }
  }

  get count() { return this.taken.reduce((n, q) => n + q.at.length, 0); }

  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    for (const q of this.taken) {
      const ix = q.g.index!, I = ix.array as Uint16Array | Uint32Array | undefined;
      if (!I?.length) continue;
      for (let k = 0; k < q.at.length; k++) {
        const i = q.at[k];
        if (on) I[i + 1] = I[i + 2] = I[i];
        else if (I[i] === q.was[k * 3] && I[i + 1] === I[i]) { I[i + 1] = q.was[k * 3 + 1]; I[i + 2] = q.was[k * 3 + 2]; }
      }
      ix.clearUpdateRanges(); ix.needsUpdate = true;
      if (q.rest) {
        if (on && q.src.parent) { q.rest.material = q.src.material; q.src.parent.add(q.rest); q.rest.updateMatrixWorld(true); } else q.rest.removeFromParent();
      }
    }
  }

  dispose() { this.set(false); for (const q of this.taken) q.rest?.geometry.dispose(); this.taken = []; }
}
