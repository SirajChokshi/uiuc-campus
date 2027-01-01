import * as THREE from 'three/webgpu';
import type { V3 } from '../../../../core/physics.ts';
import type { Ctx } from '../../../../core/types.ts';

const SIZE = 64;
const looks = new Map<string, THREE.MeshBasicNodeMaterial>();

const hash = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
function noise(x: number, y: number) {
  const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  const p = hash(i, j) + (hash(i + 1, j) - hash(i, j)) * a, q = hash(i, j + 1) + (hash(i + 1, j + 1) - hash(i, j + 1)) * a;
  return p + (q - p) * b;
}
const smooth = (a: number, b: number, v: number) => { const t = Math.max(0, Math.min(1, (v - a) / (b - a))); return t * t * (3 - 2 * t); };

function lookOf(kind: 'puff' | 'drop') {
  let m = looks.get(kind);
  if (m) return m;
  const data = new Uint8Array(SIZE * SIZE * 4);
  for (let j = 0; j < SIZE; j++) for (let i = 0; i < SIZE; i++) {
    const x = ((i + 0.5) / SIZE) * 2 - 1, y = ((j + 0.5) / SIZE) * 2 - 1, r = Math.hypot(x, y), k = (j * SIZE + i) * 4;
    let a: number, c: number;
    if (kind === 'puff') {
      const n = noise(x * 2.2 + 7, y * 2.2 + 3) * 0.6 + noise(x * 5 + 1, y * 5 + 9) * 0.4;
      a = smooth(1, 0.1, r + (n - 0.5) * 0.5) * smooth(1, 0.85, r) * (0.6 + n * 0.8);
      c = 1 - 0.45 * smooth(0.0, 0.6, r);
    } else {
      a = smooth(1, 0.45, Math.abs(x)) * smooth(1, 0.5, Math.abs(y));
      c = 1 - 0.6 * smooth(0.15, 0.5, Math.abs(x));
    }
    data[k] = data[k + 1] = data[k + 2] = Math.round(255 * c); data[k + 3] = Math.round(255 * Math.min(1, a));
  }
  const map = new THREE.DataTexture(data, SIZE, SIZE, THREE.RGBAFormat);
  map.magFilter = map.minFilter = THREE.LinearFilter; map.needsUpdate = true;
  m = new THREE.MeshBasicNodeMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  looks.set(kind, m);
  return m;
}

export const glowIn = (ctx: Ctx, lampsOn: boolean) => (lampsOn ? 0.9 : 0.9 - 0.75 * (ctx.services.env?.night ?? 0));

export class Sprites {
  readonly mesh: THREE.Mesh;
  private pos: THREE.BufferAttribute; private col: THREE.BufferAttribute;
  private n = 0; private max: number;
  private cam: THREE.Camera;
  private o: V3; private right = new THREE.Vector3(); private up = new THREE.Vector3(); private eye = new THREE.Vector3();

  constructor(ctx: Ctx, parent: THREE.Object3D, at: V3, kind: 'puff' | 'drop', max: number, name: string) {
    this.cam = ctx.camera; this.max = max; this.o = { x: at.x, y: at.y, z: at.z };
    const g = new THREE.BufferGeometry(), uv = new Float32Array(max * 8), idx = new Uint16Array(max * 6);
    for (let i = 0; i < max; i++) { uv.set([0, 0, 1, 0, 1, 1, 0, 1], i * 8); idx.set([0, 1, 2, 0, 2, 3].map((v) => v + i * 4), i * 6); }
    this.pos = new THREE.BufferAttribute(new Float32Array(max * 12), 3).setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(max * 16), 4).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.pos); g.setAttribute('color', this.col); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(new THREE.BufferAttribute(idx, 1)); g.setDrawRange(0, 0);
    const m = (this.mesh = new THREE.Mesh(g, lookOf(kind)));
    m.name = name; m.frustumCulled = false; m.castShadow = m.receiveShadow = false; m.renderOrder = 5; m.raycast = () => {};
    parent.updateWorldMatrix(true, false);
    new THREE.Matrix4().makeTranslation(at.x, at.y, at.z).premultiply(parent.matrixWorld.clone().invert()).decompose(m.position, m.quaternion, m.scale);
    parent.add(m);
  }

  begin() {
    this.n = 0;
    this.cam.updateMatrixWorld();
    const e = this.cam.matrixWorld.elements;
    this.right.set(e[0], e[1], e[2]); this.up.set(e[4], e[5], e[6]); this.eye.set(e[12], e[13], e[14]);
  }

  private quad(x: number, y: number, z: number, rx: number, ry: number, rz: number, ux: number, uy: number, uz: number, r: number, g: number, b: number, a: number) {
    if (this.n >= this.max || a <= 0.003) return;
    const P = this.pos.array as Float32Array, C = this.col.array as Float32Array, i = this.n++;
    x -= this.o.x; y -= this.o.y; z -= this.o.z;
    for (let k = 0; k < 4; k++) {
      const s = k === 1 || k === 2 ? 1 : -1, t = k > 1 ? 1 : -1, p = i * 12 + k * 3, c = i * 16 + k * 4;
      P[p] = x + rx * s + ux * t; P[p + 1] = y + ry * s + uy * t; P[p + 2] = z + rz * s + uz * t;
      C[c] = r; C[c + 1] = g; C[c + 2] = b; C[c + 3] = a;
    }
  }
  puff(x: number, y: number, z: number, size: number, spin: number, r: number, g: number, b: number, a: number) {
    const c = Math.cos(spin) * size, s = Math.sin(spin) * size, R = this.right, U = this.up;
    this.quad(x, y, z, R.x * c + U.x * s, R.y * c + U.y * s, R.z * c + U.z * s, U.x * c - R.x * s, U.y * c - R.y * s, U.z * c - R.z * s, r, g, b, a);
  }
  streak(x: number, y: number, z: number, dx: number, dy: number, dz: number, w: number, r: number, g: number, b: number, a: number) {
    const vx = this.eye.x - x, vy = this.eye.y - y, vz = this.eye.z - z;
    let rx = dy * vz - dz * vy, ry = dz * vx - dx * vz, rz = dx * vy - dy * vx;
    const l = Math.hypot(rx, ry, rz) || 1; rx *= w / l; ry *= w / l; rz *= w / l;
    this.quad(x, y, z, rx, ry, rz, dx, dy, dz, r, g, b, a);
  }
  flush() {
    this.mesh.geometry.setDrawRange(0, this.n * 6);
    this.pos.needsUpdate = this.col.needsUpdate = true;
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); }
}
