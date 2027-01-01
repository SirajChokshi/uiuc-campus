import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import { damp, ramp } from '../camrig/math.ts';

const FROM = 0.8, FULL = 1.8;
const MIDDLE = 0.9;
const KNEE = 0.45, FLOOR = 0.68;
const MOST = 0.4;
const HOLD = 0.5;

const mid = new THREE.Vector3(), inv = new THREE.Quaternion();

export class DropView {
  nod = 0;
  private at: V3 | null = null;
  private top = 0;
  private air = false;
  private hold = 0;
  private share = 0;

  reset() { this.nod = this.hold = this.share = 0; this.air = false; this.at = null; }

  track(at: V3 | undefined, grounded: boolean, free: boolean, dt: number) {
    if (!at) { this.reset(); return; }
    if (!this.at) this.top = at.y;
    this.at = at;
    this.air = free && !grounded;
    this.top = this.air ? Math.max(this.top, at.y) : at.y;
    const fell = this.air ? ramp(FROM, FULL, this.top - at.y) : 0;
    if (fell > 0) { this.share = Math.max(this.share, fell); this.hold = HOLD; }
    else if (free && this.hold > 0) this.hold -= dt;
    else this.share = this.hold = 0;
  }

  aim(cam: THREE.Camera, dt: number) {
    const at = this.at;
    if (!at || (!this.share && !this.nod)) return;
    let want = 0;
    if (this.share > 0) {
      mid.set(at.x, at.y + MIDDLE, at.z).sub(cam.position).applyQuaternion(inv.copy(cam.quaternion).invert());
      const far = -mid.z;
      if (far > 0.8) {
        const half = Math.tan(((cam as THREE.PerspectiveCamera).fov || 56) * Math.PI / 360);
        const below = Math.atan2(-mid.y, far), knee = Math.atan(KNEE * half), room = Math.atan(FLOOR * half) - knee;
        const over = below - knee;
        if (over > 0) want = Math.min(MOST, over - room * (1 - Math.exp(-over / room))) * this.share * ramp(0.8, 1.8, far);
      }
    }
    if (dt > 0) {
      this.nod += (want - this.nod) * damp(want > this.nod ? 40 : 7, dt);
      if (!want && this.nod < 1e-3) this.nod = 0;
    }
    if (this.nod) cam.rotateX(-this.nod);
  }
}
