
import * as THREE from 'three/webgpu';
import type { Hole } from './walkin-portal-fit.ts';
import type { Axes } from './walkin-portal-scan.ts';

const SLACK = 0.12, BEHIND = 0.3;
const MOST = 200000;

interface Seen { version: number;   cut: THREE.BufferGeometry | null }
interface Item { object: THREE.Object3D; geometry: THREE.BufferGeometry }

export function across(t: ArrayLike<number>, D: Hole) {
  const a0 = Math.min(t[0], t[3], t[6]), a1 = Math.max(t[0], t[3], t[6]);
  if (a0 < D.back - BEHIND || a1 > D.front + Math.max(0, D.cut) + 0.05) return false;
  const s0 = Math.min(t[1], t[4], t[7]), s1 = Math.max(t[1], t[4], t[7]), y0 = Math.min(t[2], t[5], t[8]), y1 = Math.max(t[2], t[5], t[8]);
  return s0 >= D.s0 - SLACK && s1 <= D.s1 + SLACK && y0 >= D.y0 - SLACK && y1 <= D.y1 + SLACK && y1 > D.y0 + 0.08;
}

function without(g: THREE.BufferGeometry, gone: readonly number[]) {
  const P = g.attributes.position, src = g.index?.array as Uint16Array | Uint32Array | undefined;
  const A = src ? src.slice() : P.count > 65535 ? new Uint32Array(P.count) : new Uint16Array(P.count);
  if (!src) for (let i = 0; i < A.length; i++) A[i] = i;
  for (const i of gone) A[i + 1] = A[i + 2] = A[i];
  const out = new THREE.BufferGeometry();
  out.name = g.name; out.userData = { ...g.userData, shared: true };
  for (const k in g.attributes) out.setAttribute(k, g.attributes[k]);
  out.setIndex(new THREE.BufferAttribute(A, 1));
  if (!g.boundingSphere) g.computeBoundingSphere();
  out.boundingSphere = g.boundingSphere; out.boundingBox = g.boundingBox;
  return out;
}
function free(g: THREE.BufferGeometry | null) {
  if (!g) return;
  for (const k of Object.keys(g.attributes)) g.deleteAttribute(k);
  g.dispose();
}

export class DoorGlass {
  private f: Axes; private D: Hole; private glassy: (m: THREE.Mesh) => boolean;
  private seen = new Map<THREE.BufferGeometry, Seen>();
  private kinds = new Map<THREE.Object3D, boolean>();
  private swapped: { it: Item; g: THREE.BufferGeometry }[] = [];
  private box = new THREE.Box3(); private near = new THREE.Box3(); private t = new Float64Array(9); private v = new THREE.Vector3();

  constructor(f: Axes, D: Hole, glassy: (m: THREE.Mesh) => boolean) {
    this.f = f; this.D = D; this.glassy = glassy;
    for (const a of [D.back - BEHIND, D.front + Math.max(0, D.cut)]) for (const s of [D.s0, D.s1]) for (const y of [D.y0, D.y1]) this.near.expandByPoint(this.v.set(f.x + f.nx * a - f.nz * s, f.y + y, f.z + f.nz * a + f.nx * s));
  }

  draw(items: readonly Item[], draw: () => void) {
    const S = this.swapped;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], m = it.object as THREE.Mesh;
      let k = this.kinds.get(m);
      if (k === undefined) this.kinds.set(m, (k = !!m.isMesh && !Array.isArray(m.material) && !!m.geometry && this.glassy(m)));
      if (!k || m.geometry !== it.geometry) continue;
      const g = m.geometry, cut = this.cutOf(m, g);
      if (!cut) continue;
      cut.drawRange.start = g.drawRange.start; cut.drawRange.count = g.drawRange.count;
      S.push({ it, g });
      m.geometry = it.geometry = cut;
    }
    try { draw(); } finally {
      for (const { it, g } of S) { (it.object as THREE.Mesh).geometry = g; it.geometry = g; }
      S.length = 0;
    }
  }

  private cutOf(m: THREE.Mesh, g: THREE.BufferGeometry) {
    const ver = g.index?.version ?? 0;
    let q = this.seen.get(g);
    if (q && q.version === ver) return q.cut;
    if (q) free(q.cut);
    this.seen.set(g, (q = { version: ver, cut: this.find(m, g) }));
    return q.cut;
  }

  dispose() { for (const q of this.seen.values()) free(q.cut); this.seen.clear(); this.kinds.clear(); }

  private find(m: THREE.Mesh, g: THREE.BufferGeometry): THREE.BufferGeometry | null {
    const P = g.attributes.position, idx = g.index?.array ?? null;
    if (!P?.array?.length || (g.index && !idx?.length) || (m as THREE.InstancedMesh).isInstancedMesh || (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry || g.groups.length > 1) return null;
    const n = idx ? idx.length : P.count;
    if (n > MOST * 3) return null;
    if (!g.boundingBox) g.computeBoundingBox();
    if (!this.box.copy(g.boundingBox!).applyMatrix4(m.matrixWorld).intersectsBox(this.near)) return null;
    const f = this.f, t = this.t, v = this.v, gone: number[] = [];
    for (let i = 0; i + 2 < n; i += 3) {
      let far = false;
      for (let k = 0; k < 3 && !far; k++) {
        v.fromBufferAttribute(P, idx ? idx[i + k] : i + k).applyMatrix4(m.matrixWorld);
        const dx = v.x - f.x, dz = v.z - f.z;
        t[k * 3] = dx * f.nx + dz * f.nz; t[k * 3 + 1] = dz * f.nx - dx * f.nz; t[k * 3 + 2] = v.y - f.y;
        far = !(t[k * 3] > this.D.back - BEHIND && t[k * 3] < this.D.front + Math.max(0, this.D.cut) + 0.05);
      }
      if (!far && across(t, this.D)) gone.push(i);
    }
    return gone.length ? without(g, gone) : null;
  }
}
