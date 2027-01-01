import * as THREE from 'three/webgpu';
import { Enclosure, ShellBuilder, type Shell } from './enclosure.ts';
import { enteredWalls } from './seamless/outlook-arrival.ts';


type Attr = THREE.BufferAttribute | THREE.InterleavedBufferAttribute;
type Mat = THREE.MeshPhysicalNodeMaterial;

const MOST = 14000;
const LEAST = 4e-4;
const COPIES = 16, SMALLEST = 1.2;
const SLICE = 1.5, SETTLE = 20;
const CHUNK = 30000;

function opaque(o: THREE.Mesh) {
  const m = o.material as Mat, g = o.geometry as THREE.InstancedBufferGeometry;
  if (!m || Array.isArray(m) || g.isInstancedBufferGeometry || (o as THREE.SkinnedMesh).isSkinnedMesh || (o as THREE.BatchedMesh).isBatchedMesh) return false;
  if (m.transparent || m.opacity < 1 || m.alphaTest > 0 || m.alphaHash || m.alphaToCoverage || !m.depthWrite || !m.colorWrite || !m.depthTest || !m.visible) return false;
  if (m.blending !== THREE.NormalBlending || m.wireframe || m.alphaMap || m.displacementMap || m.transmission > 0) return false;
  if (m.maskNode || m.opacityNode || m.positionNode || m.vertexNode || m.transmissionNode || m.backdropNode || m.fragmentNode) return false;
  if (g.morphAttributes.position || !g.attributes.position || g.drawRange.start !== 0 || g.drawRange.count < (g.index ?? g.attributes.position).count) return false;
  return (m as unknown as THREE.MeshStandardMaterial).isMeshStandardMaterial === true && !m.clippingPlanes?.length;
}

function within(o: THREE.Object3D, root: THREE.Object3D) {
  for (let n: THREE.Object3D | null = o; n; n = n.parent) { if (!n.visible) return false; if (n === root) return true; }
  return false;
}

export function* gather(root: THREE.Object3D, parts: readonly THREE.Mesh[], most = MOST): Generator<void, Shell> {
  root.updateWorldMatrix(true, true);
  const B = new ShellBuilder(), M = new THREE.Matrix4(), I = new THREE.Matrix4();
  const list = parts.filter((o) => opaque(o) && within(o, root));
  for (const o of list) {
    const g = o.geometry, P = g.attributes.position as Attr, idx = g.index?.array ?? null, im = o as THREE.InstancedMesh;
    const copies = im.isInstancedMesh ? im.count : 1;
    if (!copies || !P.array?.length || (idx && !idx.length)) continue;
    if (im.isInstancedMesh) {
      if (!g.boundingSphere) g.computeBoundingSphere();
      im.getMatrixAt(0, I);
      if (copies > COPIES || g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis() * I.getMaxScaleOnAxis() < SMALLEST) continue;
    }
    const side = (o.material as THREE.Material).side, L = new Float32Array(P.count * 3), W = new Float32Array(P.count * 3);
    if (P.array instanceof Float32Array && !(P as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute && P.itemSize === 3) L.set(P.array.subarray(0, P.count * 3));
    else for (let i = 0; i < P.count; i++) { L[i * 3] = P.getX(i); L[i * 3 + 1] = P.getY(i); L[i * 3 + 2] = P.getZ(i); }
    const n = idx ? idx.length : P.count;
    for (let c = 0; c < copies; c++) {
      if (im.isInstancedMesh) { im.getMatrixAt(c, I); M.multiplyMatrices(o.matrixWorld, I); } else M.copy(o.matrixWorld);
      const e = M.elements, flip = (M.determinant() < 0) !== (side === THREE.BackSide), two = side === THREE.DoubleSide;
      for (let i = 0; i < L.length; i += 3) {
        const x = L[i], y = L[i + 1], z = L[i + 2];
        W[i] = e[0] * x + e[4] * y + e[8] * z + e[12]; W[i + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; W[i + 2] = e[2] * x + e[6] * y + e[10] * z + e[14];
      }
      for (let i = 0; i + 2 < n; i += 3) {
        const a = (idx ? idx[i] : i) * 3, p = (idx ? idx[i + 1] : i + 1) * 3, q = (idx ? idx[i + 2] : i + 2) * 3, b = flip ? q : p, d = flip ? p : q;
        B.add(W[a], W[a + 1], W[a + 2], W[b], W[b + 1], W[b + 2], W[d], W[d + 1], W[d + 2], two, LEAST);
        if (i % CHUNK === CHUNK - 3) yield;
      }
    }
    yield;
  }
  return B.build(most);
}

interface Kept { key: string; view: Enclosure }

export class Enclosed {
  enabled = true;
  private root: THREE.Object3D | null = null;
  private levels: readonly THREE.Object3D[] = [];
  private key = '';
  private job: Generator<void, Shell> | null = null;
  private view: Enclosure | null = null;
  private kept = new WeakMap<THREE.Object3D, Kept[]>();
  private wait = 0;
  private last = 0;
  private normals = new Float64Array(12);

  set(root: THREE.Object3D | null, parts: readonly THREE.Mesh[] = [], levels: readonly THREE.Object3D[] = []) {
    const key = root ? levels.map((l) => (l.visible ? 1 : 0)).join('') : '';
    if (root === this.root && key === this.key) return;
    this.root = root; this.key = key; this.levels = levels; this.view = null; this.job = null;
    if (!root) return;
    this.wait = SETTLE; enteredWalls(this);
    this.view = this.kept.get(root)?.find((k) => k.key === key)?.view ?? null;
    if (!this.view) this.job = gather(root, parts);
  }

  get tris() { return this.view?.shell.tris ?? 0; }

  work(all = false) {
    if (!this.root) return;
    const t = performance.now();
    if (!all && t - this.last < 4) return;
    this.last = t;
    if (this.wait > 0 && !all) this.wait--;
    while (this.job) {
      const r = this.job.next();
      if (r.done) {
        this.job = null; this.view = new Enclosure(r.value);
        this.kept.set(this.root!, [...(this.kept.get(this.root!) ?? []).slice(-3), { key: this.key, view: this.view }]);
      }
      if (!all && performance.now() - t > SLICE) break;
    }
    if (all) this.wait = 0;
  }

  get occupied() { return this.root !== null; }

  steady(v: Enclosure) {
    if (!this.enabled || v !== this.view || !this.root || !shown(this.root)) return false;
    for (let i = 0; i < this.levels.length; i++) if ((this.key.charCodeAt(i) === 49) !== this.levels[i].visible) return false;
    return true;
  }

  at(eye: THREE.Vector3, frustum: THREE.Frustum): Enclosure | null {
    if (!this.enabled || !this.root) return null;
    if (this.job || this.wait > 0) this.work();
    const v = this.view;
    if (!v || this.wait > 0 || !v.shell.tris || !this.steady(v)) return null;
    const b = v.shell.box;
    if (eye.x < b[0] || eye.x > b[3] || eye.y < b[1] || eye.y > b[4] || eye.z < b[2] || eye.z > b[5]) return null;
    v.place(eye.x, eye.y, eye.z);
    for (let i = 0; i < 4; i++) frustum.planes[i].normal.toArray(this.normals, i * 3);
    v.face(this.normals);
    return v;
  }
}

function shown(o: THREE.Object3D) {
  let n = o;
  for (; n.parent; n = n.parent) if (!n.visible) return false;
  return (n as THREE.Scene).isScene === true;
}

const hosts = new WeakMap<THREE.Scene, Enclosed>();
export const hostEnclosure = (scene: THREE.Scene, e: Enclosed) => void hosts.set(scene, e);

export function enclose(scene: THREE.Scene, root: THREE.Object3D | null, parts?: readonly THREE.Mesh[], levels?: readonly THREE.Object3D[]) {
  hosts.get(scene)?.set(root, parts, levels);
}
