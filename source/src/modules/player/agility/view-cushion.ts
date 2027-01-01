import * as THREE from 'three/webgpu';
import type { V3 } from '../../../core/physics.ts';
import type { Clear } from '../camrig/boom.ts';
import { clamp, ramp } from '../camrig/math.ts';
import { dropOf } from './view-frame.ts';

const FREE = 60;
const W = 10, MOST = 0.45;
const ahead = new THREE.Vector3(), to = new THREE.Vector3();

export class Cushion {
  x = 0; z = 0;
  private ux = 0; private uz = 0;
  private lx = 0; private lz = 0;
  private vx = 0; private vz = 0;
  private seen = 0;
  private share = 1;
  private dt = 0;
  private from = { x: 0, y: 0, z: 0 };
  private dir = { x: 0, y: 0, z: 0 };
  private ox = 0; private oz = 0; private rx = 0; private rz = 0;

  reset() { this.ox = this.oz = this.x = this.z = this.ux = this.uz = this.vx = this.vz = this.seen = 0; this.share = 1; }

  update(at: V3, dt: number, on: boolean) {
    this.dt = dt;
    if (dt <= 0) return;
    const mx = at.x - this.lx, mz = at.z - this.lz;
    this.lx = at.x; this.lz = at.z;
    if (mx * mx + mz * mz > 4 || dt > 0.1) { this.x = this.z = this.ux = this.uz = 0; this.seen = 0; return; }
    const vx = mx / dt, vz = mz / dt, jx = vx - this.vx, jz = vz - this.vz, j = Math.hypot(jx, jz);
    this.vx = vx; this.vz = vz;
    if (this.seen < 2) { this.seen++; return; }
    const free = FREE * Math.max(dt, 1 / 60) + (dt > 0.025 ? 0.6 : 0);
    if (on && j > free) {
      const k = ((j - free) / j) * (0.6 + 0.4 * ramp(free, free * 3, j)) + (free / j) * 0.6 * ramp(free * 1.5, free * 4, j);
      this.ux -= jx * k; this.uz -= jz * k;
    }
    if (!this.x && !this.z && !this.ux && !this.uz) return;
    const n = Math.max(1, Math.ceil(dt * 120 - 1e-6)), h = dt / n;
    for (let i = 0; i < n; i++) {
      const w = W + 8 * ramp(0.2, MOST, Math.hypot(this.x, this.z));
      this.ux -= (w * w * this.x + 2 * w * this.ux) * h; this.uz -= (w * w * this.z + 2 * w * this.uz) * h;
      this.x += this.ux * h; this.z += this.uz * h;
    }
    const l = Math.hypot(this.x, this.z);
    if (l > MOST) {
      const nx = this.x / l, nz = this.z / l, out = this.ux * nx + this.uz * nz;
      this.x = nx * MOST; this.z = nz * MOST;
      if (out > 0) { this.ux -= out * nx; this.uz -= out * nz; }
    } else if (l < 1e-3 && Math.abs(this.ux) + Math.abs(this.uz) < 0.02) this.x = this.z = this.ux = this.uz = 0;
  }

  carry(root: V3, sx: number, sz: number, share: number, clear: Clear) {
    this.rx = root.x + sx; this.rz = root.z + sz; this.ox = this.oz = 0;
    const n = Math.hypot(this.x, this.z);
    this.share = n < 1e-4 ? share : this.share + clamp(share - this.share, -4 * this.dt, 2 * this.dt);
    const l = n * this.share;
    if (l < 1e-4) return;
    const f = this.from, d = this.dir;
    f.x = root.x; f.y = root.y; f.z = root.z;
    d.x = this.x / n; d.z = this.z / n;
    const m = clear(f, d, l);
    if (m < l) {
      const k = m / l, out = this.ux * d.x + this.uz * d.z;
      this.x *= k; this.z *= k;
      if (out > 0) { this.ux -= out * d.x; this.uz -= out * d.z; }
    }
    this.ox = d.x * m; this.oz = d.z * m;
    root.x += this.ox; root.z += this.oz;
  }

  aim(cam: THREE.Camera) {
    if (this.ox || this.oz) this.slide(cam);
    dropOf(cam)?.aim(cam, this.dt);
  }

  private slide(cam: THREE.Camera) {
    const c = cam.position, f = cam.getWorldDirection(ahead), flat = f.x * f.x + f.z * f.z;
    if (flat < 0.04) return;
    const t = ((this.rx - c.x) * f.x + (this.rz - c.z) * f.z) / flat;
    if (t < 0.5) return;
    cam.lookAt(to.set(c.x + f.x * t + this.ox, c.y + f.y * t, c.z + f.z * t + this.oz));
  }
}
