import * as THREE from 'three/webgpu';
import type { XZ } from '../../../../core/data.ts';

type V = [number, number, number];
const col = new THREE.Color(), m4 = new THREE.Matrix4(), n3 = new THREE.Matrix3(), v3 = new THREE.Vector3(), q4 = new THREE.Quaternion(), eu = new THREE.Euler();

class Shape {
  private p: number[] = []; private n: number[] = []; private c: number[] = [];
  add(g: THREE.BufferGeometry, color: string, at: V, rot: V = [0, 0, 0]) {
    const geo = g.index ? g.toNonIndexed() : g;
    m4.compose(new THREE.Vector3(...at), q4.setFromEuler(eu.set(...rot)), new THREE.Vector3(1, 1, 1));
    n3.getNormalMatrix(m4); col.set(color);
    const P = geo.attributes.position, N = geo.attributes.normal;
    for (let i = 0; i < P.count; i++) {
      v3.fromBufferAttribute(P, i).applyMatrix4(m4); this.p.push(v3.x, v3.y, v3.z);
      v3.fromBufferAttribute(N, i).applyMatrix3(n3).normalize(); this.n.push(v3.x, v3.y, v3.z);
      this.c.push(col.r, col.g, col.b);
    }
    geo.dispose(); g.dispose();
    return this;
  }
  box(c: string, x: number, y: number, z: number, w: number, h: number, d: number, rot?: V) { return this.add(new THREE.BoxGeometry(w, h, d), c, [x, y + h / 2, z], rot); }
  cone(c: string, y: number, r0: number, r1: number, h: number, x = 0, z = 0) { return this.add(new THREE.CylinderGeometry(r1, r0, h, 16), c, [x, y + h / 2, z]); }
  done() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeBoundingSphere(); g.userData.shared = true;
    return g;
  }
}

const ORANGE = '#f2641a', NAVY = '#1b3460', WHITE = '#f2efe8';

const SHAPES = {
  cone: (b: Shape) => {
    b.box('#26272a', 0, 0, 0, 0.42, 0.04, 0.42).cone(ORANGE, 0.04, 0.16, 0.11, 0.24).cone(WHITE, 0.28, 0.11, 0.08, 0.14).cone(ORANGE, 0.42, 0.08, 0.065, 0.07).cone(WHITE, 0.49, 0.065, 0.045, 0.1).cone(ORANGE, 0.59, 0.045, 0.03, 0.09);
  },
  flyer: (b: Shape) => {
    b.box('#ffe14d', 0, -0.8, 0, 1.15, 1.6, 0.1).box('#e8433f', 0, 0.25, 0, 0.9, 0.38, 0.14);
    for (const y of [-0.05, -0.28]) b.box('#2b2d42', 0, y, 0, 0.8, 0.1, 0.14);
    b.box('#2b2d42', -0.15, -0.51, 0, 0.5, 0.1, 0.14);
  },
  pennant: (b: Shape) => {
    b.box('#f2efe8', -0.95, -0.85, 0, 0.14, 1.7, 0.14);
    const flag = new THREE.Shape([new THREE.Vector2(-0.9, -0.75), new THREE.Vector2(1.1, 0), new THREE.Vector2(-0.9, 0.75)]);
    b.add(new THREE.ExtrudeGeometry(flag, { depth: 0.2, bevelEnabled: false }), '#ff7a1a', [0, 0.05, -0.1]);
    b.box('#1f3a73', -0.75, -0.65, 0, 0.26, 1.4, 0.26);
  },
  postcard: (b: Shape) => {
    b.box('#fff6e3', 0, -0.55, 0, 1.7, 1.1, 0.1).box('#8c4fc4', -0.42, -0.42, 0, 0.7, 0.84, 0.14).box('#f7c04a', -0.42, -0.05, 0, 0.36, 0.36, 0.17).box('#e8433f', 0.58, 0.12, 0, 0.26, 0.3, 0.14);
    for (const y of [-0.12, -0.32]) b.box('#2b2d42', 0.35, y, 0, 0.6, 0.07, 0.14);
  },
  snack: (b: Shape) => {
    b.box('#ef3b5b', 0, -0.62, 0, 1.05, 1.24, 0.42).box('#ffd23f', 0, 0.62, 0, 1.15, 0.16, 0.16).box('#ffd23f', 0, -0.78, 0, 1.15, 0.16, 0.16);
    b.box('#fff1b8', 0, -0.3, 0, 0.6, 0.6, 0.48, [0, 0, Math.PI / 4]);
  },
  roofSign: (b: Shape) => {
    b.box('#30333a', 0, -0.02, 0, 0.9, 0.05, 0.3);
    b.box(WHITE, 0, 0.03, 0, 1.05, 0.3, 0.16);
    for (const s of [1, -1]) b.box('#d8261f', -0.36, 0.07, s * 0.082, 0.22, 0.22, 0.01).box(WHITE, -0.34, 0.12, s * 0.088, 0.1, 0.11, 0.01).box(NAVY, 0.12, 0.17, s * 0.082, 0.6, 0.07, 0.01).box(NAVY, 0.12, 0.07, s * 0.082, 0.6, 0.05, 0.01);
  },
};

const floatPose = new THREE.Object3D();
let mat: THREE.MeshStandardNodeMaterial | undefined;
const cache = new Map<string, THREE.BufferGeometry>();
export type PropName = keyof typeof SHAPES;
export type Haul = 'flyer' | 'pennant' | 'postcard' | 'snack';
const material = () => {
  if (!mat) { mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.05 }); mat.userData.weather = 'moving'; mat.userData.shared = true; }
  return mat;
};
const geo = (k: PropName) => { let g = cache.get(k); if (!g) { const b = new Shape(); SHAPES[k](b); cache.set(k, (g = b.done())); } return g; };

export function prop(k: PropName, shadows = true) {
  const m = new THREE.Mesh(geo(k), material());
  m.name = `roadtrips-${k}`; m.castShadow = shadows; m.receiveShadow = true;
  return m;
}
export function many(k: PropName, n: number, shadows = true) {
  const m = new THREE.InstancedMesh(geo(k), material(), n);
  m.name = `roadtrips-${k}s`; m.castShadow = shadows; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
  return m;
}
export function floatAt(m: THREE.InstancedMesh, i: number, x: number, y: number, z: number, yaw: number, scale: number) {
  floatPose.position.set(x, y, z); floatPose.rotation.y = yaw; floatPose.scale.setScalar(scale); floatPose.updateMatrix();
  m.setMatrixAt(i, floatPose.matrix); m.instanceMatrix.needsUpdate = true;
}
export class Paint {
  readonly mesh: THREE.Mesh;
  private mat = new THREE.MeshBasicNodeMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
  private pos: number[] = []; private cols: number[] = [];
  private key = ''; private o = new THREE.Vector3();
  private ground: (x: number, z: number) => number;
  private lift = 0.08;

  constructor(ground: (x: number, z: number) => number) {
    this.ground = ground;
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), this.mat);
    this.mesh.name = 'roadtrips-paint'; this.mesh.renderOrder = 9; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }
  set gain(v: number) { this.mat.opacity = v; }
  hide() { this.mesh.visible = false; }

  draw(key: string, at: XZ, fn: (p: Paint) => void) {
    this.mesh.visible = true;
    if (key === this.key) return;
    this.key = key;
    this.o.set(at[0], this.ground(at[0], at[1]), at[1]);
    this.pos = []; this.cols = [];
    fn(this);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.cols, 4));
    this.mesh.geometry.dispose(); this.mesh.geometry = g;
    this.mesh.position.copy(this.o);
  }
  wall(a: XZ, b: XZ, h: number, color: string, alpha: number) {
    col.set(color);
    const ya = this.ground(a[0], a[1]) - this.o.y, yb = this.ground(b[0], b[1]) - this.o.y;
    const P = [[a[0], ya, a[1], alpha], [b[0], yb, b[1], alpha], [b[0], yb + h, b[1], 0], [a[0], ya + h, a[1], 0]];
    for (const i of [0, 1, 2, 0, 2, 3]) { this.pos.push(P[i][0] - this.o.x, P[i][1], P[i][2] - this.o.z); this.cols.push(col.r, col.g, col.b, P[i][3]); }
  }
  halo(at: XZ, yaw: number, w: number, l: number, h: number, color: string, alpha: number) {
    const P = frame(at, yaw), c = [P(-l / 2, -w / 2), P(l / 2, -w / 2), P(l / 2, w / 2), P(-l / 2, w / 2)];
    c.forEach((p, i) => this.wall(p, c[(i + 1) % 4], h, color, alpha));
  }
  quad(c: XZ[], color: string, a: number) {
    col.set(color);
    for (const i of [0, 1, 2, 0, 2, 3]) {
      const [x, z] = c[i];
      this.pos.push(x - this.o.x, this.ground(x, z) - this.o.y + this.lift, z - this.o.z);
      this.cols.push(col.r, col.g, col.b, a);
    }
  }
  rect(at: XZ, yaw: number, f0: number, f1: number, r0: number, r1: number, color: string, a: number) {
    const P = frame(at, yaw), n = Math.max(1, Math.ceil(Math.max(f1 - f0, r1 - r0) / 2.5)), alongF = f1 - f0 > r1 - r0;
    for (let i = 0; i < n; i++) {
      const [a0, a1] = alongF ? [f0 + ((f1 - f0) * i) / n, f0 + ((f1 - f0) * (i + 1)) / n] : [f0, f1], [b0, b1] = alongF ? [r0, r1] : [r0 + ((r1 - r0) * i) / n, r0 + ((r1 - r0) * (i + 1)) / n];
      this.quad([P(a0, b0), P(a0, b1), P(a1, b1), P(a1, b0)], color, a);
    }
  }
  box(at: XZ, yaw: number, w: number, l: number, color: string, t = 0.14, fill = 0.16) {
    const hw = w / 2, hl = l / 2;
    this.rect(at, yaw, -hl + t, hl - t, -hw + t, hw - t, color, fill);
    this.rect(at, yaw, hl - t, hl, -hw, hw, color, 0.95); this.rect(at, yaw, -hl, -hl + t, -hw, hw, color, 0.95);
    this.rect(at, yaw, -hl + t, hl - t, -hw, -hw + t, color, 0.95); this.rect(at, yaw, -hl + t, hl - t, hw - t, hw, color, 0.95);
  }
  chevron(at: XZ, yaw: number, f: number, s: number, color: string, a = 0.9) {
    const P = frame(at, yaw);
    for (const k of [1, -1]) this.quad([P(f + s * 0.6, 0), P(f - s * 0.3, k * s), P(f - s * 0.75, k * s), P(f + s * 0.15, 0)], color, a);
  }
  dispose() { this.mesh.removeFromParent(); this.mesh.geometry.dispose(); this.mat.dispose(); }
}
const frame = (at: XZ, yaw: number) => { const s = Math.sin(yaw), c = Math.cos(yaw); return (f: number, r: number): XZ => [at[0] - s * f + c * r, at[1] - c * f - s * r]; };
