import * as THREE from 'three/webgpu';

interface P3 { x: number; y: number; z: number }
const EASE = 0.5;
const MOST = 0.6, MOST_TURN = 0.6, MOST_FOV = 20;

interface Indoor { frame(dt: number, s: unknown, cam: unknown, zoom: number, snap: boolean, ...rest: never[]): number }
const hooked = new WeakSet<object>();
export function settleOnEntry(I: object | undefined, now: () => boolean) {
  const C = I as Indoor | undefined;
  if (!C?.frame || hooked.has(C)) return;
  hooked.add(C);
  const frame = C.frame.bind(C);
  C.frame = (dt, s, cam, zoom, snap, ...rest) => frame(dt, s, cam, zoom, snap || now(), ...rest);
}

export class Threshold {
  private side: 'in' | 'out' | null = null;
  private off = new THREE.Vector3();
  private rot = new THREE.Quaternion();
  private fov = 0;
  private yaw = 0;
  private gap = new THREE.Vector3();
  private turn = new THREE.Quaternion();
  private wide = 0;
  private k = 0;
  private now = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private spin = new THREE.Quaternion();

  get fovWas() { return this.fov; }
  get was() { return this.side; }
  drop() { this.side = null; this.k = 0; }

  carry(cam: THREE.Camera, at: P3, side: 'in' | 'out' | null, yaw: number, fov: number, cut: boolean, dt: number) {
    if (!side) { this.drop(); return fov; }
    const now = this.now.set(cam.position.x - at.x, cam.position.y - at.y, cam.position.z - at.z);
    if (cut) this.k = 0;
    else if (this.side && this.side !== side) {
      this.spin.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw - this.yaw);
      this.q.copy(this.rot).premultiply(this.spin);
      this.gap.subVectors(this.off, now);
      this.turn.copy(cam.quaternion).invert().premultiply(this.q);
      this.wide = this.fov - fov;
      this.k = this.gap.length() < MOST && this.q.angleTo(cam.quaternion) < MOST_TURN && Math.abs(this.wide) < MOST_FOV ? 1 : 0;
    } else if (this.k > 0) this.k = Math.max(0, this.k - dt / EASE);
    if (this.k > 0) {
      const w = this.k * this.k * (3 - 2 * this.k);
      cam.position.addScaledVector(this.gap, w);
      cam.quaternion.premultiply(this.q.identity().slerp(this.turn, w));
      fov += this.wide * w;
    }
    this.side = side; this.yaw = yaw; this.fov = fov;
    this.off.set(cam.position.x - at.x, cam.position.y - at.y, cam.position.z - at.z);
    this.rot.copy(cam.quaternion);
    return fov;
  }
}
