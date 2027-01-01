import * as THREE from 'three/webgpu';
import { ownOrder } from '../../../core/batches.ts';
import { cornerOf, dropRest, follow, piece, readable, rest, triCount } from '../hillclimb/walkin-leaf-cut.ts';
import { folded, onLeaf, type Fold } from './staircore-escape.ts';

type Any = THREE.Mesh & { isInstancedMesh?: boolean; isSkinnedMesh?: boolean; isBatchedMesh?: boolean };

const ONE = new THREE.Matrix4();

export class Folds {
  private seen = new WeakMap<THREE.Object3D, THREE.BufferGeometry>();
  private done = new Map<Any, { rest: THREE.BufferGeometry; was: THREE.BufferGeometry; sides: Any[]; undo: () => void; cut: number; copies?: { k: number; at: THREE.Matrix4; was: THREE.Matrix4 }[] }>();
  private list: Fold[];
  constructor(list: Fold[]) { this.list = list; }
  get cut() { let n = 0; for (const d of this.done.values()) n += d.cut; return n; }

  lacks(list: Fold[]) { return list.length !== this.list.length || list.some((f, k) => f !== this.list[k]); }
  set(list: Fold[]) { this.end(); this.list = list; }

  stale(root: THREE.Object3D) {
    if (!this.list.length) return false;
    let found = false, held = 0;
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as Any;
      if (found || !m.isMesh || m.name.endsWith(':clear') || m.name.startsWith('hinge:')) return;
      const d = this.done.get(m);
      if (d) held++;
      if (d ? !this.over(d, m) : !this.seen.has(m) && this.near(m).length > 0) found = true;
    });
    return found || held < this.done.size;
  }
  private over(d: { rest: THREE.BufferGeometry; was: THREE.BufferGeometry; copies?: { k: number; at: THREE.Matrix4; was: THREE.Matrix4 }[] }, m: Any) {
    if (d.copies) ownOrder(m);
    return d.copies ? d.copies.every(({ k, at }) => { (m as THREE.InstancedMesh).getMatrixAt(k, ONE); return ONE.equals(at); }) : m.geometry !== d.was;
  }

  private copies(m: THREE.InstancedMesh, had: { k: number; at: THREE.Matrix4; was: THREE.Matrix4 }[] = []) {
    const g = m.geometry;
    if (!g?.attributes.position || !m.count) return;
    if (!g.boundingBox) g.computeBoundingBox();
    const b = g.boundingBox!, c = b.getCenter(new THREE.Vector3()), size = b.getSize(new THREE.Vector3()), v = new THREE.Vector3(), a = new THREE.Matrix4();
    const back = m.matrixWorld.clone().invert(), copies = had.slice();
    ownOrder(m);
    for (let k = 0; k < m.count; k++) {
      m.getMatrixAt(k, a);
      const world = m.matrixWorld.clone().multiply(a);
      v.copy(c).applyMatrix4(world);
      const f = this.list.find((q) => onLeaf(q, v.x, v.y, v.z));
      if (!f || Math.max(size.x, size.z) * world.getMaxScaleOnAxis() > f.len + 0.3) continue;
      const [x, z] = folded(f, 0, 0), turn = new THREE.Matrix4().set(f.c, 0, -f.s, x, 0, 1, 0, 0, f.s, 0, f.c, z, 0, 0, 0, 1);
      m.setMatrixAt(k, back.clone().multiply(turn).multiply(world));
      const at = new THREE.Matrix4();
      m.getMatrixAt(k, at);
      copies.push({ k, at, was: a.clone() });
    }
    if (!copies.length) return;
    const told = () => { m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.needsUpdate = true; m.computeBoundingSphere(); };
    told();
    this.done.set(m, { rest: g, was: g, sides: [], copies, cut: copies.length * triCount(g), undo: () => {
      ownOrder(m);
      for (const { k, at, was } of copies) { m.getMatrixAt(k, a); if (a.equals(at)) m.setMatrixAt(k, was); }
      told();
    } });
  }

  add(root: THREE.Object3D) {
    if (!this.list.length) return;
    const todo: Any[] = [], held = new Set<Any>();
    root.updateMatrixWorld(true);
    root.traverse((o) => { if ((o as Any).isMesh) { held.add(o as Any); todo.push(o as Any); } });
    for (const [m, d] of this.done) if (!held.has(m)) { d.undo(); this.done.delete(m); }
    for (const m of todo) {
      if (m.name.startsWith('hinge:')) continue;
      const d = this.done.get(m);
      if (d && (d.copies ? this.over(d, m) : m.geometry === d.rest)) continue;
      if (d?.copies) {
        const a = new THREE.Matrix4(), kept = d.copies.filter(({ k, at }) => { (m as THREE.InstancedMesh).getMatrixAt(k, a); return a.equals(at); });
        this.done.delete(m);
        this.copies(m as THREE.InstancedMesh, kept);
        continue;
      }
      if (d) { d.undo(); this.done.delete(m); }
      this.mesh(m);
      this.seen.set(m, m.geometry);
    }
  }

  follow() {
    for (const d of this.done.values()) follow(d.rest);
    for (const [m, d] of this.done) for (const side of d.sides) side.material = m.material;
  }

  private near(m: Any) {
    const g = m.geometry;
    if (!g?.attributes.position || m.isSkinnedMesh || m.isBatchedMesh || Array.isArray(m.material) || m.name === 'casters') return [];
    if (!g.boundingBox) g.computeBoundingBox();
    const I = m.isInstancedMesh ? (m as THREE.InstancedMesh) : null, world = m.matrixWorld.clone();
    if (I && I.count !== 1) {
      if (!I.boundingBox) I.computeBoundingBox();
      const b = I.boundingBox!.clone().applyMatrix4(world);
      return this.list.filter((f) => b.max.y > f.lo && b.min.y < f.hi && b.max.x > f.a[0] - f.len - 0.1 && b.min.x < f.a[0] + f.len + 0.1 && b.max.z > f.a[1] - f.len - 0.1 && b.min.z < f.a[1] + f.len + 0.1);
    }
    if (I) { const a = new THREE.Matrix4(); I.getMatrixAt(0, a); world.multiply(a); }
    const b = g.boundingBox!.clone().applyMatrix4(world);
    return this.list.filter((f) => b.max.y > f.lo && b.min.y < f.hi && b.max.x > f.a[0] - f.len - 0.1 && b.min.x < f.a[0] + f.len + 0.1 && b.max.z > f.a[1] - f.len - 0.1 && b.min.z < f.a[1] + f.len + 0.1);
  }

  private mesh(m: Any) {
    const list = this.near(m);
    if (!list.length) return;
    if (m.isInstancedMesh && (m as THREE.InstancedMesh).count !== 1) { this.copies(m as THREE.InstancedMesh); return; }
    const g = m.geometry, I = m.isInstancedMesh ? (m as THREE.InstancedMesh) : null, world = m.matrixWorld.clone();
    if (I) { const a = new THREE.Matrix4(); I.getMatrixAt(0, a); world.multiply(a); }
    const extra: [string, THREE.BufferAttribute][] = [];
    let src = g;
    for (const [k, a] of Object.entries(g.attributes)) if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) extra.push([k, a as THREE.BufferAttribute]);
    if (extra.length) {
      src = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(g.attributes)) if (!(a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute) src.setAttribute(k, a);
      src.setIndex(g.index);
    }
    if (!readable(src)) return;
    const P = g.attributes.position, n = triCount(g), v = new THREE.Vector3(), gone = new Set<number>(), by = list.map(() => [] as number[]);
    const on = (k: number) => {
      v.fromBufferAttribute(P, cornerOf(g, k)).applyMatrix4(world);
      return list.findIndex((f) => onLeaf(f, v.x, v.y, v.z));
    };
    for (let t = 0; t < n; t++) {
      const k = on(t * 3);
      if (k < 0 || on(t * 3 + 1) !== k || on(t * 3 + 2) !== k) continue;
      gone.add(t);
      by[k].push(t);
    }
    if (!gone.size) return;
    const now = rest(src, gone);
    for (const [k, a] of extra) now.setAttribute(k, a);
    m.geometry = now;
    const sides: Any[] = [], undo = [() => { if (m.geometry === now) m.geometry = g; dropRest(now); }];
    this.done.set(m, { rest: now, was: g, sides, cut: gone.size, undo: () => { for (const u of undo.splice(0).reverse()) u(); } });
    const back = m.matrixWorld.clone().invert();
    list.forEach((f, k) => {
      if (!by[k].length) return;
      const h = piece(src, by[k]);
      for (const [a, e] of extra) h.setAttribute(a, e);
      const side = new THREE.Mesh(h, m.material);
      const [x, z] = folded(f, 0, 0), turn = new THREE.Matrix4().set(f.c, 0, -f.s, x, 0, 1, 0, 0, f.s, 0, f.c, z, 0, 0, 0, 1);
      side.name = `hinge:${m.name}`;
      side.castShadow = m.castShadow; side.receiveShadow = m.receiveShadow; side.renderOrder = m.renderOrder; side.layers.mask = m.layers.mask;
      side.matrixAutoUpdate = false;
      side.matrix.copy(back).multiply(turn).multiply(world);
      side.userData = { ...m.userData, noOcclude: true };
      sides.push(side);
      m.add(side);
      side.updateMatrixWorld(true);
      undo.push(() => {
        side.removeFromParent();
        for (const [a] of extra) h.deleteAttribute(a);
        h.dispose();
      });
    });
  }

  end() {
    for (const d of this.done.values()) d.undo();
    this.done.clear();
    this.seen = new WeakMap();
  }
}
