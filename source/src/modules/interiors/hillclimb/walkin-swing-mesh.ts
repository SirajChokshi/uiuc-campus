import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Seated } from './walkin-swing-door.ts';

const THICK = 0.05;

function slab(w: number, h: number, glazed: boolean, low: number) {
  const box = (x0: number, y0: number, x1: number, y1: number) => new THREE.BoxGeometry(x1 - x0, y1 - y0, THICK).translate((x0 + x1) / 2, (y0 + y1) / 2, -THICK / 2);
  if (!glazed) return box(0, 0, w, h);
  const s = Math.min(0.12, w / 4), parts = [box(0, 0, s, h), box(w - s, 0, w, h), box(s, 0, w - s, low), box(s, h - 0.12, w - s, h), box(s, 0.99, w - s, 1.04)];
  const g = mergeGeometries(parts)!;
  for (const p of parts) p.dispose();
  return g;
}

export class Leaves {
  readonly root = new THREE.Group();
  readonly meshes: THREE.Mesh[] = [];
  private pivots: { o: THREE.Object3D; x: number; sgn: number }[] = [];
  private d: Seated;
  private mat: THREE.Material;

  constructor(d: Seated, world: THREE.Matrix4, parent: THREE.Object3D) {
    this.d = d;
    this.mat = new THREE.MeshStandardNodeMaterial({ color: d.color, roughness: 0.6, metalness: d.finish === 'glass' || d.finish === 'metal' ? 0.4 : 0 });
    this.root.name = 'walkin-leaf:swing'; this.root.userData.walkinLeaf = true;
    this.root.matrixAutoUpdate = false; this.root.matrix.copy(world);
    const hw = d.width / 2, n = d.kind === 'open' ? 0 : d.leaves, w = d.width / Math.max(1, n);
    for (let i = 0; i < n; i++) {
      const sgn = n === 2 ? (i ? 1 : -1) : d.hinge, o = new THREE.Object3D();
      const m = new THREE.Mesh(slab(w, d.height, d.finish === 'glass' || d.finish === 'glazed_wood', d.finish === 'glass' ? 0.25 : 0.95), this.mat);
      m.name = `walkin-leaf:swing-${i}`; m.userData.walkinLeaf = true; m.userData.noOcclude = true; m.raycast = () => {};
      m.scale.x = -sgn;
      o.position.x = sgn * hw; o.add(m); this.root.add(o);
      this.meshes.push(m); this.pivots.push({ o, x: sgn * hw, sgn });
    }
    parent.add(this.root);
    this.pose(0, 0);
  }

  pose(k: number, turn: number) {
    for (const p of this.pivots) {
      if (this.d.kind === 'sliding') p.o.position.x = p.x + p.sgn * k * (this.d.width / 2) * 0.95;
      else p.o.rotation.y = -p.sgn * k * turn;
    }
    this.root.updateMatrixWorld(true);
  }

  drop() {
    this.root.removeFromParent();
    for (const m of this.meshes) m.geometry.dispose();
    this.mat.dispose();
  }
}
