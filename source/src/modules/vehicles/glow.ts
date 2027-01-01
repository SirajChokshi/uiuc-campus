import * as THREE from 'three/webgpu';
import { abs, attribute, length, saturate, smoothstep, uv, vec2, vec3, vec4 } from 'three/tsl';
import { putMatrix } from './hillclimb/sccars-pose.ts';

class Quads {
  readonly mesh: THREE.InstancedMesh;
  private a: THREE.InstancedBufferAttribute;
  private n = 0;
  private cap: number;
  constructor(mat: THREE.Material, cap: number, parent: THREE.Object3D) {
    this.cap = cap;
    const g = new THREE.PlaneGeometry(1, 1);
    g.setAttribute('glow', (this.a = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage)));
    this.mesh = new THREE.InstancedMesh(g, mat, cap);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.renderOrder = 2; this.mesh.matrixAutoUpdate = false;
    parent.add(this.mesh);
  }
  add(m: THREE.Matrix4, r: number, g: number, b: number, kind: number) {
    if (this.n >= this.cap) return;
    putMatrix(m, this.mesh.instanceMatrix.array, this.n * 16);
    this.a.setXYZW(this.n++, r, g, b, kind);
  }
  flush() {
    this.mesh.count = this.n; this.mesh.visible = this.n > 0;
    if (this.n) { this.mesh.instanceMatrix.needsUpdate = true; this.a.needsUpdate = true; }
    this.n = 0;
  }
}

const m4 = new THREE.Matrix4(), loc = new THREE.Matrix4(), q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), p = new THREE.Vector3(), sc = new THREE.Vector3();

export class Glows {
  private add: Quads; private dark: Quads;
  constructor(parent: THREE.Object3D) {
    const a = attribute('glow', 'vec4'), c = uv().sub(0.5).mul(2);
    const am = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide });
    const radial = saturate(length(c).oneMinus()).pow(2.2);
    am.colorNode = vec4(a.xyz.mul(radial), 1);
    this.add = new Quads(am, 1024, parent);
    const dm = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 });
    const d = length(vec2(abs(c.x), abs(c.y)).sub(0.55).max(0)).div(0.45);
    dm.colorNode = vec4(vec3(0), 1);
    dm.opacityNode = smoothstep(1, 0, d).mul(a.x);
    this.dark = new Quads(dm, 768, parent);
    this.dark.mesh.renderOrder = 1;
  }
  private ground(base: THREE.Matrix4, x: number, y: number, z: number, w: number, l: number) {
    return m4.multiplyMatrices(base, loc.compose(p.set(x, y, z), q, sc.set(w, l, 1)));
  }
  shadow(base: THREE.Matrix4, w: number, l: number, k: number) { this.dark.add(this.ground(base, 0, 0.07, 0, w * 1.35, l * 1.2), k, 0, 0, 0); }
  patch(base: THREE.Matrix4, x: number, z: number, w: number, l: number, k: number) { this.dark.add(this.ground(base, x, 0.075, z, w, l), k, 0, 0, 0); }
  pool(base: THREE.Matrix4, x: number, z: number, s: number, r: number, g: number, b: number) { this.add.add(this.ground(base, x, 0.1, z, s, s), r, g, b, 0); }
  flare(pos: THREE.Vector3, cam: THREE.Quaternion, s: number, r: number, g: number, b: number) { this.add.add(m4.compose(pos, cam, sc.set(s, s, 1)), r, g, b, 0); }
  flush() { this.add.flush(); this.dark.flush(); }
}
