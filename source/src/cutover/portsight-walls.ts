
import * as THREE from 'three/webgpu';
import type { Enclosure } from '../core/enclosure.ts';
import { Enclosed } from '../core/enclosure-view.ts';
import type { Beside } from '../core/occlusion.ts';

const vp = new THREE.Matrix4();

export class Occlusion {
  enabled = true;
  active = false;
  revision = 0;
  readonly enclosed: Enclosed;
  room: Enclosure | null = null;
  beside: Beside | null = null;
  extra: Beside | null = null;
  readonly frustum = new THREE.Frustum();
  readonly eye = new THREE.Vector3();
  stats = { tris: 0, culled: 0, copies: 0 };
  witness = -1;
  allowed: () => boolean = () => true;
  readonly portsight = true;
  testing = false;
  culledElsewhere: () => boolean = () => false;
  private extraRev = -1;
  private last = new THREE.Matrix4();
  private planes = new Float64Array(24);
  private asked = new Float64Array(6);

  constructor(enclosed = new Enclosed()) { this.enclosed = enclosed; }

  hold(_during?: (() => boolean) | null) {}
  look(cam: THREE.Camera) { this.update(cam); }

  off() {
    this.room = null; this.extra = null; this.testing = false;
    if (this.active) { this.active = false; this.revision++; }
  }

  update(cam: THREE.Camera) {
    if (!this.enabled) { this.off(); return; }
    if (this.enclosed.occupied) { this.inside(cam); return; }
    if (this.room) this.off();
    const B = this.beside;
    if (!B || !this.allowed()) { this.off(); return; }
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const same = vp.equals(this.last);
    if (!same || !this.extra) this.aim(cam);
    const was = this.active;
    this.active = false;
    const on = B.aim(cam, this.eye, this.frustum);
    this.active = was;
    if (!on) { this.off(); return; }
    if (this.extra !== B || B.revision !== this.extraRev || !same) this.revision++;
    this.extra = B; this.extraRev = B.revision; this.last.copy(vp);
    this.active = this.testing = true;
  }

  private aim(cam: THREE.Camera) {
    this.eye.setFromMatrixPosition(cam.matrixWorld);
    const F = this.frustum.setFromProjectionMatrix(vp, cam.coordinateSystem, cam.reversedDepth), P = this.planes;
    for (let i = 0; i < 6; i++) { const p = F.planes[i]; P[i * 4] = p.normal.x; P[i * 4 + 1] = p.normal.y; P[i * 4 + 2] = p.normal.z; P[i * 4 + 3] = p.constant; }
  }

  private inside(cam: THREE.Camera) {
    if (this.extra) this.off();
    vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const was = this.room;
    if (was !== null && vp.equals(this.last) && this.enclosed.steady(was)) return;
    this.aim(cam);
    const room = this.enclosed.at(this.eye, this.frustum);
    if (!room) { this.off(); this.stats.tris = 0; return; }
    this.room = room; this.active = true; this.last.copy(vp); this.revision++;
    this.stats.tris = room.shell.tris;
  }

  hidesBox(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    if (!this.active) return false;
    const A = this.asked;
    A[0] = x0; A[1] = y0; A[2] = z0; A[3] = x1; A[4] = y1; A[5] = z1;
    return this.hidesAt(A, 0, -1);
  }

  hidesAt(A: Float64Array | Float32Array, o: number, _hint?: number) {
    if (this.room) return this.room.hides(A[o], A[o + 1], A[o + 2], A[o + 3], A[o + 4], A[o + 5]);
    return this.extra !== null && this.extra.hides(A, o);
  }

  hides(x: number, y: number, z: number, r: number) { return this.hidesBox(x - r, y - r, z - r, x + r, y + r, z + r); }

  outside(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) {
    const P = this.planes;
    for (let i = 0; i < 24; i += 4) {
      const x = P[i], y = P[i + 1], z = P[i + 2];
      if (x * (x > 0 ? x1 : x0) + y * (y > 0 ? y1 : y0) + z * (z > 0 ? z1 : z0) + P[i + 3] < 0) return true;
    }
    return false;
  }
}

const views = new WeakMap<THREE.Camera, Occlusion>();
export const bindOcclusion = (cam: THREE.Camera, o: Occlusion) => void views.set(cam, o);

export function hideBeside(camera: THREE.Camera, walls: Beside | null, was?: Beside) {
  const o = views.get(camera);
  if (!o || (!walls && was && o.beside !== was)) return;
  o.beside = walls;
}

export function occlusion(cam: THREE.Camera): Occlusion | null {
  const o = views.get(cam);
  if (!o) return null;
  o.look(cam);
  return o.testing || (o.room !== null && o.culledElsewhere()) ? o : null;
}

export const wallsBeside = (_host?: Enclosed): Enclosed | undefined => undefined;
