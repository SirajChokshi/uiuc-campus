import * as THREE from 'three/webgpu';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const CANOPIES = [0x1c1d21, 0x1c1d21, 0x1e3358, 0x1e3358, 0x2a2c31, 0x8e1f24, 0x24493a, 0x5b5f66, 0xd8641e, 0xc9a227, 0x6b2d5c, 0x3f7fa6].map((h) => new THREE.Color(h));

export function plainUmbrella() {
  const dome = new THREE.LatheGeometry([new THREE.Vector2(0.53, 0.8), new THREE.Vector2(0.4, 0.93), new THREE.Vector2(0.26, 1.01), new THREE.Vector2(0, 1.08)], 8);
  const under = dome.clone(), idx = under.index!.array as Uint16Array;
  for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]];
  under.computeVertexNormals();
  return mergeGeometries([dome, under, new THREE.CylinderGeometry(0.008, 0.008, 1.15, 5).translate(0, 0.52, 0), new THREE.CylinderGeometry(0.018, 0.018, 0.13, 6)]);
}

export const CANOPY = 0.48, RIM = 0.54;

export function fitUmbrella(g: THREE.BufferGeometry) {
  const P = g.attributes.position as THREE.BufferAttribute;
  let wide = 0, rim = Infinity;
  for (let i = 0; i < P.count; i++) wide = Math.max(wide, Math.hypot(P.getX(i), P.getZ(i)));
  if (wide < 0.1) return g;
  for (let i = 0; i < P.count; i++) if (Math.hypot(P.getX(i), P.getZ(i)) > wide * 0.8) rim = Math.min(rim, P.getY(i));
  const k = CANOPY / wide, hold = 0.08;
  if (!(rim > hold * 2)) return g;
  for (let i = 0; i < P.count; i++) {
    const x = P.getX(i), y = P.getY(i), z = P.getZ(i);
    if (y <= hold) continue;
    const t = Math.min(1, (y - hold) / (rim - hold)), w = 1 + (k - 1) * t;
    P.setXYZ(i, x * w, y < rim ? hold + (RIM - hold) * t : RIM + (y - rim) * k, z * w);
  }
  P.needsUpdate = true;
  return g;
}

export function shade(src: THREE.BufferGeometry) {
  const g = src.index ? src.toNonIndexed() : src, P = g.attributes.position, N = g.attributes.normal, n = P.count;
  const pos = new Float32Array(n * 3), nrm = new Float32Array(n * 3), col = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pos.set([P.getX(i), P.getY(i), P.getZ(i)], i * 3);
    if (N) nrm.set([N.getX(i), N.getY(i), N.getZ(i)], i * 3);
  }
  for (let i = 0; i + 2 < n; i += 3) {
    let far = 0, cx = 0, cz = 0, ny = 0;
    for (let j = i; j < i + 3; j++) { far = Math.max(far, Math.hypot(pos[j * 3], pos[j * 3 + 2])); cx += pos[j * 3]; cz += pos[j * 3 + 2]; ny += nrm[j * 3 + 1]; }
    const panel = Math.floor(((Math.atan2(cz, cx) + Math.PI) / (Math.PI * 2)) * 8) % 2;
    const s = far < 0.06 ? 0.3 : (ny < 0 ? 0.6 : 1) * (panel ? 0.86 : 1);
    col.fill(s, i * 3, i * 3 + 9);
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nrm, 3));
  out.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!N) out.computeVertexNormals();
  return out;
}

interface Lot { mesh: THREE.InstancedMesh; n: number }
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), q2 = new THREE.Quaternion(), sc = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);

export class Umbrellas {
  readonly object = new THREE.Group();
  private lots: Lot[];
  private view = new THREE.Frustum();
  private ball = new THREE.Sphere(new THREE.Vector3(), 1.2);
  private eye = new THREE.Vector3();
  private reach: number;

  constructor(near: THREE.BufferGeometry, far: THREE.BufferGeometry, reach: number, cap = 320) {
    this.reach = reach;
    this.object.name = 'crowd';
    const mat = new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.45, metalness: 0 });
    mat.name = 'umbrella'; mat.userData.weather = 'moving';
    this.lots = [near, far].map((g, i) => {
      const mesh = new THREE.InstancedMesh(g, mat, i ? cap : 48);
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(mesh.instanceMatrix.count * 3).fill(1), 3);
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); mesh.instanceColor.setUsage(THREE.DynamicDrawUsage);
      Object.assign(mesh, { name: 'umbrellas', count: 0, visible: false, frustumCulled: false, receiveShadow: true, matrixAutoUpdate: false });
      this.object.add(mesh);
      return { mesh, n: 0 };
    });
  }

  begin(cam: THREE.Camera) {
    for (const l of this.lots) l.n = 0;
    this.view.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse), cam.coordinateSystem);
    this.eye.setFromMatrixPosition(cam.matrixWorld);
  }

  add(at: THREE.Vector3, up: THREE.Vector3, yaw: number, size: number, open: number, show: number, color: THREE.Color) {
    const d = this.eye.distanceTo(at);
    if (d > this.reach) return;
    this.ball.center.copy(at).addScaledVector(up, RIM);
    if (!this.view.intersectsSphere(this.ball)) return;
    let l = this.lots[d < 22 ? 0 : 1];
    if (l.n >= l.mesh.instanceMatrix.count) l = this.lots[1];
    if (l.n >= l.mesh.instanceMatrix.count) return;
    q.setFromUnitVectors(UP, up).multiply(q2.setFromAxisAngle(UP, yaw));
    const wide = size * (0.14 + 0.86 * open) * show;
    l.mesh.setMatrixAt(l.n, m4.compose(at, q, sc.set(wide, size * (0.75 + 0.25 * open) * show, wide)));
    l.mesh.setColorAt(l.n++, color);
  }

  end() {
    for (const { mesh, n } of this.lots) {
      mesh.count = n; mesh.visible = n > 0;
      if (n) for (const a of [mesh.instanceMatrix, mesh.instanceColor!]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
    }
  }
  get drawn() { return this.lots[0].n + this.lots[1].n; }
}
