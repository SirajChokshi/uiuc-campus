import { tap } from '../../../cutover/envlink-tap.ts';
import * as THREE from 'three/webgpu';
import { abs, dot, float, normalView, positionViewDirection, smoothstep, uniform, uv, vec3 } from 'three/tsl';
import { yawForward } from '../../../core/geo.ts';
import type { Glows } from '../visuals.ts';

const UP = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3(), from = new THREE.Vector3(), one = new THREE.Vector3(), q = new THREE.Quaternion(), m = new THREE.Matrix4();
const MAX = 10;

export class Torches {
  readonly mesh: THREE.InstancedMesh;
  private glow = uniform(0.1);
  private n = 0;

  constructor(into: THREE.Object3D) {
    const cone = new THREE.CylinderGeometry(1, 0.05, 1, 12, 1, true).translate(0, 0.5, 0);
    const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false });
    const edge = abs(dot(normalView, positionViewDirection));
    mat.colorNode = vec3(1, 0.95, 0.82).mul(edge.mul(edge)).mul(smoothstep(float(1), float(0.1), uv().y)).mul(this.glow);
    this.mesh = new THREE.InstancedMesh(cone, mat, MAX);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false; this.mesh.count = 0; this.mesh.visible = false; this.mesh.renderOrder = 4;
    into.add(this.mesh);
  }

  begin(night: number) { this.n = 0; this.glow.value = 0.16 * night; }

  add(g: Glows, cam: THREE.Camera, id: number, x: number, y: number, z: number, yaw: number, t: number, night: number, ground: (x: number, z: number, y: number) => number, open: (ax: number, az: number, bx: number, bz: number) => boolean) {
    if (this.n >= MAX) return;
    const [fx, fz] = yawForward(yaw), [bx, bz] = yawForward(yaw + Math.sin(t * 1.3 + id * 2) * 0.35);
    from.set(x - fz * 0.25 + fx * 0.3, y + 1.2, z + fx * 0.25 + fz * 0.3);
    let reach = 7;
    while (reach > 2.5 && !open(x, z, x + bx * reach, z + bz * reach)) reach -= 2.25;
    const tx = x + bx * reach, tz = z + bz * reach, ty = ground(tx, tz, y) + (reach < 7 ? 0.6 : 0);
    dir.set(tx - from.x, ty - from.y, tz - from.z);
    const len = dir.length();
    tap.to?.beam('torch', id, from.x, from.y, from.z, tx, ty, tz, len * 0.22, night);
    this.mesh.setMatrixAt(this.n++, m.compose(from, q.setFromUnitVectors(UP, dir.normalize()), one.set(len * 0.22, len, len * 0.22)));
    g.addHalo(cam, from.x, from.y, from.z, 0.35, 1, 0.95, 0.85, 0.8 * night);
    if (reach === 7) g.addPool(tx, ty, tz, 5, 1, 0.95, 0.8, 0.35 * night);
  }

  end() { this.mesh.count = this.n; this.mesh.visible = this.n > 0; if (this.n) this.mesh.instanceMatrix.needsUpdate = true; }
}
