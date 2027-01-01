import * as THREE from 'three/webgpu';

const DEPTHS = [4, 12, 30, 70, 160, 400, 1000];
const RIM = [[-1, -1], [0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0]];
const USE = 0.8;

const at = new THREE.Vector3();

export class CullSlack {
  private readonly was = new THREE.Frustum();
  private readonly eye = new THREE.Vector3();
  private readonly pose = new THREE.Matrix4();
  private readonly lens = new THREE.Matrix4();
  private readonly margin: number;
  private readonly spread: number;
  private held = false;

  constructor(margin: number, spread: number) { this.margin = margin; this.spread = spread; }

  keep(cam: THREE.Camera, view: THREE.Frustum) {
    this.was.copy(view); this.pose.copy(cam.matrixWorld); this.lens.copy(cam.projectionMatrix);
    this.eye.setFromMatrixPosition(cam.matrixWorld);
    this.held = true;
  }

  spent(cam: THREE.Camera) {
    if (!this.held) return false;
    const W = cam.matrixWorld, P = cam.projectionMatrix.elements;
    if (W.equals(this.pose) && cam.projectionMatrix.equals(this.lens)) return false;
    const planes = this.was.planes;
    for (const z of DEPTHS) for (const [u, v] of RIM) {
      at.set(((u + P[8]) / P[0]) * z, ((v + P[9]) / P[5]) * z, -z).applyMatrix4(W);
      const slack = (this.margin + this.spread * Math.hypot(at.x - this.eye.x, at.z - this.eye.z)) * USE;
      for (let i = 0; i < 4; i++) if (planes[i].distanceToPoint(at) < -slack) return true;
    }
    return false;
  }
}
