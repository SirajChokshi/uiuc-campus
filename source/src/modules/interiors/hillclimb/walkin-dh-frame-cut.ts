
import * as THREE from 'three/webgpu';
import { carve, carving, prisms, type Carve } from '../carve.ts';
import { piece, readable, type Attr, type Corner } from './walkin-leaf-cut.ts';
import type { Axes } from './walkin-portal-scan.ts';

export function prism(ring: [number, number][], a0: number, a1: number): Carve {
  return carving(prisms([ring.map(([s, y]) => [s, y] as [number, number])], a0, a1))!;
}

interface Taken { at: number[]; was: number[]; rest: THREE.BufferGeometry | null; mesh: THREE.Mesh | null }

const NONE: Taken = { at: [], was: [], rest: null, mesh: null };

export class Breach {
  private f: Axes; private C: Carve;
  private box: number[];
  private meshes: THREE.Mesh[];
  private done = new Map<THREE.BufferGeometry, Taken>();
  private live: { m: THREE.Mesh; g: THREE.BufferGeometry; T: Taken }[] = [];
  private on = false;
  count = 0;

  constructor(f: Axes, ring: [number, number][], a0: number, a1: number, meshes: THREE.Mesh[]) {
    this.f = f; this.C = prism(ring, a0, a1); this.meshes = meshes;
    this.box = [this.C.all.x0, this.C.all.z0, a0, this.C.all.x1, this.C.all.z1, a1];
  }

  also(list: Iterable<THREE.Mesh>) { for (const m of list) if (!this.meshes.includes(m)) this.meshes.push(m); }

  private take(m: THREE.Mesh, g: THREE.BufferGeometry): Taken {
    let T = this.done.get(g);
    if (T) return T;
    this.done.set(g, (T = this.work(m, g)));
    this.count += T.at.length;
    return T;
  }

  private work(m: THREE.Mesh, g: THREE.BufferGeometry): Taken {
    const I = g.index?.array as Uint16Array | Uint32Array | undefined;
    if (!I?.length || !readable(g) || g.groups.length > 1 || g.userData.saved || g.userData.ranges) return NONE;
    const P = g.attributes.position as Attr, f = this.f, e = m.matrixWorld.elements, ox = e[12] - f.x, oy = e[13] - f.y, oz = e[14] - f.z;
    const A0 = e[0] * f.nx + e[2] * f.nz, A1 = e[4] * f.nx + e[6] * f.nz, A2 = e[8] * f.nx + e[10] * f.nz, A3 = ox * f.nx + oz * f.nz;
    const S0 = e[2] * f.nx - e[0] * f.nz, S1 = e[6] * f.nx - e[4] * f.nz, S2 = e[10] * f.nx - e[8] * f.nz, S3 = oz * f.nx - ox * f.nz;
    const il = P as THREE.InterleavedBufferAttribute, raw = P.array instanceof Float32Array && !P.normalized ? P.array : null;
    const st = il.isInterleavedBufferAttribute ? il.data.stride : P.itemSize, off = il.isInterleavedBufferAttribute ? il.offset : 0;
    const [s0, y0, a0, s1, y1, a1] = this.box, v = new Float64Array(9);
    const at: number[] = [], was: number[] = [], cut: Corner[] = [];
    for (let i = 0; i + 2 < I.length; i += 3) {
      const i0 = I[i], i1 = I[i + 1], i2 = I[i + 2];
      if (i0 === i1 || i1 === i2 || i0 === i2) continue;
      if (raw) {
        const p = i0 * st + off, d0 = A0 * raw[p] + A1 * raw[p + 1] + A2 * raw[p + 2] + A3;
        if (d0 < a0 || d0 > a1) {
          const q = i1 * st + off, r = i2 * st + off, d1 = A0 * raw[q] + A1 * raw[q + 1] + A2 * raw[q + 2] + A3, d2 = A0 * raw[r] + A1 * raw[r + 1] + A2 * raw[r + 2] + A3;
          if (d0 < a0 ? d1 < a0 && d2 < a0 : d1 > a1 && d2 > a1) continue;
        }
      }
      for (let c = 0; c < 3; c++) {
        const k = I[i + c];
        let x: number, y: number, z: number;
        if (raw) { const p = k * st + off; x = raw[p]; y = raw[p + 1]; z = raw[p + 2]; } else { x = P.getX(k); y = P.getY(k); z = P.getZ(k); }
        v[c * 3] = S0 * x + S1 * y + S2 * z + S3; v[c * 3 + 1] = A0 * x + A1 * y + A2 * z + A3; v[c * 3 + 2] = e[1] * x + e[5] * y + e[9] * z + oy;
      }
      if ((v[0] < s0 && v[3] < s0 && v[6] < s0) || (v[0] > s1 && v[3] > s1 && v[6] > s1) || (v[2] < y0 && v[5] < y0 && v[8] < y0) || (v[2] > y1 && v[5] > y1 && v[8] > y1)) continue;
      if (Math.max(v[2], v[5], v[8]) < y0 + 0.05) continue;
      const left = carve(this.C, v, 0, 1, 2);
      if (!left) continue;
      at.push(i); was.push(i0, i1, i2);
      for (const F of left) for (let k = 1; k + 1 < F.length; k++) for (const c of [F[0], F[k], F[k + 1]]) cut.push({ t: i / 3, w: [1 - c[3] - c[4], c[3], c[4]] });
    }
    if (!at.length) return NONE;
    return { at, was, rest: cut.length ? piece(g, [], cut) : null, mesh: null };
  }

  *prepare(): Generator<void, void> {
    for (const m of this.meshes) { m.updateWorldMatrix(true, false); this.take(m, m.geometry); yield; }
  }

  private put(m: THREE.Mesh) {
    const g = m.geometry, T = this.take(m, g);
    if (!T.at.length) return;
    const ix = g.index!, I = ix.array as Uint16Array | Uint32Array;
    for (const i of T.at) I[i + 1] = I[i + 2] = I[i];
    ix.clearUpdateRanges(); ix.needsUpdate = true;
    if (T.rest && m.parent) {
      const r = (T.mesh ??= new THREE.Mesh(T.rest, m.material));
      r.material = m.material; r.name = `frame-rest:${m.name}`;
      r.userData = { walkinSill: true, walkinRest: true, noOcclude: true };
      r.receiveShadow = m.receiveShadow; r.castShadow = false; r.renderOrder = m.renderOrder; r.layers.mask = m.layers.mask;
      r.raycast = () => {}; r.matrixAutoUpdate = false;
      if (m.matrixAutoUpdate) m.updateMatrix();
      r.matrix.copy(m.matrix);
      m.parent.add(r); r.updateMatrixWorld(true);
    }
    this.live.push({ m, g, T });
  }

  private lift() {
    for (const { g, T } of this.live) {
      const ix = g.index!, I = ix.array as Uint16Array | Uint32Array | undefined;
      T.mesh?.removeFromParent();
      if (!I?.length) continue;
      for (let k = 0; k < T.at.length; k++) { const i = T.at[k]; if (I[i] === T.was[k * 3] && I[i + 1] === I[i]) { I[i + 1] = T.was[k * 3 + 1]; I[i + 2] = T.was[k * 3 + 2]; } }
      ix.clearUpdateRanges(); ix.needsUpdate = true;
    }
    this.live = [];
    this.seen.clear();
  }
  private seen = new Map<THREE.Mesh, THREE.BufferGeometry>();

  set(on: boolean) {
    if (on && this.on) {
      let same = true;
      for (const m of this.meshes) if (m.parent && this.seen.get(m) !== m.geometry) { same = false; break; }
      if (same) { for (const { m, T } of this.live) if (T.mesh && T.mesh.material !== m.material) T.mesh.material = m.material; return; }
      this.lift();
    } else if (on === this.on) return;
    this.on = on;
    if (!on) { this.lift(); return; }
    const once = new Set<THREE.BufferGeometry>();
    for (const m of this.meshes) {
      if (!m.parent) continue;
      this.seen.set(m, m.geometry);
      if (once.has(m.geometry)) continue;
      once.add(m.geometry);
      this.put(m);
    }
  }

  dispose() {
    this.set(false);
    for (const T of this.done.values()) T.rest?.dispose();
    this.done.clear(); this.meshes = [];
  }
}
