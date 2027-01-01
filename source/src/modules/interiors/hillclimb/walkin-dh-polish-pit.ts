import * as THREE from 'three/webgpu';
import type { Face, P3 } from './walkin-dh-look-shape.ts';
import { placed, toFrame, type Frame } from './walkin-sill-probe.ts';

export const OVER = 0.14;
const DEEP = 0.15;

export function jambs(hw: number, mouth: [number, number], a: number, lo: number, hi: number): Face[] {
  const out: Face[] = [], top = hi + 0.01, b = a - DEEP, k = [0.62, 0.62, 0.95, 0.95];
  const face = (n: P3, p: P3[], t = k) => out.push({ slot: 'cheek', n, p, k: t });
  for (const d of [-1, 1]) {
    const m = d < 0 ? Math.max(-hw, mouth[0]) : Math.min(hw, mouth[1]), e = d * hw;
    if ((e - m) * d < 0.03) continue;
    face([0, 0, -1], [[m, lo - 0.01, b], [e, lo - 0.01, b], [e, top, b], [m, top, b]]);
    face([-d, 0, 0], [[m, lo - 0.01, b], [m, lo - 0.01, a + 0.08], [m, top, a + 0.08], [m, top, b]]);
    face([0, 1, 0], [[m, top, b], [e, top, b], [e, top, a + 0.08], [m, top, a + 0.08]], [0.9, 0.9, 0.9, 0.9]);
  }
  return out;
}

export class Unshaded {
  private taken: { g: THREE.BufferGeometry; at: number[]; was: number[] }[] = [];
  private on = false;

  constructor(root: THREE.Object3D, f: Frame, H: readonly number[]) {
    const v = new THREE.Vector3();
    root.traverse((o) => {
      const g = (o as THREE.Mesh).geometry, P = g?.attributes?.position;
      if (o.name !== 'contact' || !(o as THREE.Mesh).isMesh || g.index || !(P?.array instanceof Float32Array)) return;
      const M = placed(o), at: number[] = [], was: number[] = [];
      for (let i = 0; i + 5 < P.count; i += 6) {
        let s0 = Infinity, s1 = -Infinity, a0 = Infinity, a1 = -Infinity, y = 0;
        for (let j = 0; j < 6; j++) {
          v.fromBufferAttribute(P, i + j).applyMatrix4(M);
          const [s, h, a] = toFrame(f, v.x, v.y, v.z);
          s0 = Math.min(s0, s); s1 = Math.max(s1, s); a0 = Math.min(a0, a); a1 = Math.max(a1, a); y = h;
        }
        if (y < H[1] || y > H[4] + 0.05) continue;
        const w = Math.min(s1, H[3]) - Math.max(s0, H[0]), l = Math.min(a1, H[5]) - Math.max(a0, H[2]);
        if (w <= 0 || l <= 0 || w * l < 0.25 * (s1 - s0) * (a1 - a0)) continue;
        at.push(i);
        for (let j = 0; j < 18; j++) was.push(P.array[i * 3 + j]);
      }
      if (at.length) this.taken.push({ g, at, was });
    });
  }

  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    for (const { g, at, was } of this.taken) {
      const P = g.attributes.position as THREE.BufferAttribute, A = P.array as Float32Array;
      at.forEach((i, n) => { for (let j = 0; j < 18; j++) A[i * 3 + j] = was[n * 18 + (on ? j % 3 : j)]; });
      P.clearUpdateRanges(); P.needsUpdate = true;
    }
  }
}

export const mouths = new WeakMap<object, [number, number]>();

const GONE = 1e-4;
const MARK = [0, 1, 2, 4, 5, 6, 8, 9, 10];

export class Unlaid {
  private taken: { m: THREE.InstancedMesh; was: Float32Array; off: Float32Array }[] = [];
  private on = false;

  constructor(root: THREE.Object3D, f: Frame, H: readonly number[], floor: number) {
    const box = new THREE.Box3(), M = new THREE.Matrix4(), v = new THREE.Vector3();
    root.traverse((o) => {
      const m = o as THREE.InstancedMesh, g = m.geometry, A = m.instanceMatrix?.array;
      if (!m.isInstancedMesh || !g || m.count < 1 || m.count > 2000 || !(A instanceof Float32Array)) return;
      if (!g.boundingBox) g.computeBoundingBox();
      const W = placed(m);
      for (let i = 0; i < m.count; i++) {
        m.getMatrixAt(i, M);
        box.copy(g.boundingBox!).applyMatrix4(M.premultiply(W));
        if (box.max.y - box.min.y > 0.08 || Math.abs(box.min.y - f.y - floor) > 0.1) continue;
        box.getCenter(v);
        const [s, , a] = toFrame(f, v.x, v.y, v.z), r = Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * 0.35;
        if (!(s > H[0] - r && s < H[3] + r && a > H[2] - r && a < H[5] + r)) continue;
        const was = A.slice(i * 16, i * 16 + 16), off = was.slice();
        for (const k of MARK) off[k] *= GONE;
        this.taken.push({ m, was, off });
      }
    });
  }

  set(on: boolean) {
    if (on === this.on) return;
    this.on = on;
    for (const { m, was, off } of this.taken) {
      const A = m.instanceMatrix.array as Float32Array, from = on ? was : off;
      for (let i = 0; i + 16 <= A.length; i += 16) {
        if (A[i + 12] !== from[12] || A[i + 13] !== from[13] || A[i + 14] !== from[14] || A[i] !== from[0]) continue;
        A.set(on ? off : was, i);
        m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.needsUpdate = true;
        break;
      }
    }
  }
}
