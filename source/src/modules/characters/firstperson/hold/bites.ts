import * as THREE from 'three/webgpu';

export interface Cut { at: THREE.Vector3; axis: THREE.Vector3; r: number;   into: THREE.Vector3 }

export function bitten(whole: number, cuts: readonly Cut[], x: number, y: number, z: number) {
  let d = whole;
  for (let i = 0; i < cuts.length; i++) {
    const c = cuts[i], px = x - c.at.x, py = y - c.at.y, pz = z - c.at.z, a = px * c.axis.x + py * c.axis.y + pz * c.axis.z;
    const r2 = Math.max(0, px * px + py * py + pz * pz - a * a);
    d = Math.max(d, c.r - Math.sqrt(r2));
  }
  return d;
}

export function scallop(at: THREE.Vector3, axis: THREE.Vector3, out: THREE.Vector3, r: number): Cut[] {
  const side = new THREE.Vector3().crossVectors(axis, out).normalize();
  const into = out.clone().normalize().negate(), cut = (s: number, b: number, k: number): Cut => ({ at: at.clone().addScaledVector(side, s * r).addScaledVector(out, b * r), axis: axis.clone(), r: r * k, into });
  return [cut(0, 0, 1), cut(0.75, 0.35, 0.4), cut(-0.75, 0.35, 0.4)];
}

const STRIDE = 9;
function triangles(item: THREE.Object3D, inner: THREE.Matrix4, fine: number, cuts: Cut[]) {
  let mesh: THREE.Mesh | null = null, count = 0;
  const to = new THREE.Matrix4();
  const walk = (n: THREE.Object3D, m: THREE.Matrix4) => {
    if ((n as THREE.Mesh).isMesh) { count++; mesh = n as THREE.Mesh; to.copy(m); }
    for (const c of n.children) { if (c.matrixAutoUpdate) c.updateMatrix(); walk(c, new THREE.Matrix4().multiplyMatrices(m, c.matrix)); }
  };
  walk(item, inner);
  const M = mesh as THREE.Mesh | null, G = M?.geometry;
  if (count !== 1 || !G?.attributes.color || !G.attributes.normal || Array.isArray(M!.material)) return null;
  const P = G.attributes.position, N = G.attributes.normal, C = G.attributes.color, I = G.index, n = I ? I.count : P.count;
  if (n > 30000) return null;
  const nm = new THREE.Matrix3().getNormalMatrix(to), out: number[] = [];
  const touched = (a: number[], b: number[], c: number[]) => { for (const k of cuts) if (bitten(-1, [k], a[0], a[1], a[2]) > -0.01 || bitten(-1, [k], b[0], b[1], b[2]) > -0.01 || bitten(-1, [k], c[0], c[1], c[2]) > -0.01 || bitten(-1, [k], (a[0] + b[0] + c[0]) / 3, (a[1] + b[1] + c[1]) / 3, (a[2] + b[2] + c[2]) / 3) > -0.02) return true; return false; };
  const vert = (i: number) => {
    const j = I ? I.getX(i) : i, p = new THREE.Vector3().fromBufferAttribute(P, j).applyMatrix4(to), q = new THREE.Vector3().fromBufferAttribute(N, j).applyMatrix3(nm).normalize();
    return [p.x, p.y, p.z, q.x, q.y, q.z, C.getX(j), C.getY(j), C.getZ(j)];
  };
  const len = (a: number[], b: number[]) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  const mid = (a: number[], b: number[]) => a.map((v, i) => (v + b[i]) / 2);
  const split = (a: number[], b: number[], c: number[], depth: number) => {
    const ab = len(a, b), bc = len(b, c), ca = len(c, a), most = Math.max(ab, bc, ca);
    if (most <= fine || depth > 9 || (most < 0.03 && !touched(a, b, c))) { for (let i = 0; i < STRIDE; i++) out.push(a[i]); for (let i = 0; i < STRIDE; i++) out.push(b[i]); for (let i = 0; i < STRIDE; i++) out.push(c[i]); return; }
    if (most === ab) { const m = mid(a, b); split(a, m, c, depth + 1); split(m, b, c, depth + 1); }
    else if (most === bc) { const m = mid(b, c); split(a, b, m, depth + 1); split(a, m, c, depth + 1); }
    else { const m = mid(c, a); split(a, b, m, depth + 1); split(m, b, c, depth + 1); }
  };
  for (let i = 0; i + 2 < n; i += 3) split(vert(i), vert(i + 1), vert(i + 2), 0);
  return { data: new Float32Array(out), material: M!.material as THREE.Material };
}

const o = new THREE.Vector3(), rad = new THREE.Vector3();
function carve(c: Cut, v: THREE.Vector3, nrm: THREE.Vector3) {
  o.subVectors(v, c.at); o.addScaledVector(c.axis, -o.dot(c.axis));
  const r = o.length();
  if (r >= c.r) return false;
  if (r < 1e-5) o.copy(c.into); else o.divideScalar(r);
  v.addScaledVector(o, c.r - r);
  rad.copy(o).negate();
  nrm.copy(rad);
  return true;
}

export class Bites {
  readonly object = new THREE.Group();
  private stages: THREE.BufferGeometry[] = [];
  private mesh: THREE.Mesh;
  private hidden: THREE.Object3D[] = [];
  private shown = -1;

  private constructor(material: THREE.Material) {
    this.mesh = new THREE.Mesh(undefined, material);
    this.mesh.raycast = () => {}; this.mesh.castShadow = false;
    this.object.add(this.mesh); this.object.name = 'fp.bites';
  }

  static make(item: THREE.Object3D, inner: THREE.Matrix4, stages: Cut[][], flesh?: number): Bites | null {
    const T = triangles(item, inner, 0.005, stages.flat()), inside = flesh === undefined ? null : new THREE.Color(flesh);
    if (!T) return null;
    const B = new Bites(T.material), all: Cut[] = [], D = T.data, n = D.length / STRIDE;
    const v = new THREE.Vector3(), nr = new THREE.Vector3();
    for (const s of stages) {
      all.push(...s);
      const pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), col = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) {
        const o = i * STRIDE;
        v.fromArray(D, o); nr.fromArray(D, o + 3).normalize();
        let cut = false;
        for (let pass = 0; pass < 2; pass++) for (const c of all) if (carve(c, v, nr)) cut = true;
        v.toArray(pos, i * 3); nr.toArray(nor, i * 3);
        for (let k = 0; k < 3; k++) col[i * 3 + k] = cut ? D[o + 6 + k] * 0.85 : D[o + 6 + k];
        if (cut && inside) inside.toArray(col, i * 3);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
      g.computeBoundingSphere();
      B.stages.push(g);
    }
    return B;
  }

  show(item: THREE.Object3D, scene: THREE.Object3D, n: number, world: THREE.Matrix4) {
    if (n <= 0) { this.hide(); return; }
    if (!this.hidden.length) for (const c of item.children) if (c.visible) { c.visible = false; this.hidden.push(c); }
    if (this.object.parent !== scene) scene.add(this.object);
    const i = Math.min(n, this.stages.length) - 1;
    if (i !== this.shown) { this.mesh.geometry = this.stages[i]; this.shown = i; }
    world.decompose(this.object.position, this.object.quaternion, this.object.scale);
    this.object.visible = true;
    this.object.updateMatrixWorld(true);
  }
  hide() {
    for (const c of this.hidden) c.visible = true;
    this.hidden.length = 0;
    this.object.removeFromParent();
  }
}
