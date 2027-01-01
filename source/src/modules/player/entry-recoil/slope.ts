import { Quaternion, Vector3 } from 'three/webgpu';
import type { Contact, Ground } from '../../characters/live.ts';
import { CHEST, HEAD, HIPS, type Rig, foot } from '../../characters/rig.ts';
import { clamp, ease } from './body.ts';

const UP = new Vector3(0, 1, 0), n = new Vector3(), q = new Quaternion(), c: Contact = { y: 0, nx: 0, ny: 1, nz: 0 };
const SPAN = 0.45, STEEPEST = 0.5, UNDER = [HIPS, CHEST, HEAD, foot(0), foot(1)], RING = [SPAN, 0, -SPAN, 0, 0, SPAN, 0, -SPAN], COUNT = UNDER.length + 4;

export class Slope {
  private gx = 0; private gz = 0; private up = 0;
  private on = false;
  private under = new Float64Array(COUNT * 3);

  reset() { this.gx = this.gz = this.up = 0; this.on = false; }

  lay(P: Rig, ground: Ground, x: number, y: number, z: number, yaw: number, S: number, dt: number) {
    const h = P.at[HIPS], k = ease(0.85, 0.35, h.y / P.rest[HIPS].y);
    if (k <= 0) { this.reset(); return; }
    const cs = Math.cos(yaw), sn = Math.sin(yaw);
    const at = (ox: number, oz: number) => {
      const px = h.x + ox, pz = h.z + oz;
      return ground(x + (px * cs + pz * sn) * S, y + this.up, z + (pz * cs - px * sn) * S, c) ? clamp((c.y - y) / S, -0.6, 0.6) : NaN;
    };
    const mid = at(0, 0);
    if (Number.isNaN(mid)) return;
    const hx = h.x, hz = h.z, S3 = this.under;
    let n0 = 0, mx = 0, mz = 0, my = 0;
    for (let i = 0; i < COUNT; i++) {
      const p = i < UNDER.length ? P.at[UNDER[i]] : null, o = (i - UNDER.length) * 2;
      const ox = p ? p.x - hx : RING[o], oz = p ? p.z - hz : RING[o + 1], y0 = i ? at(ox, oz) : mid;
      S3[i * 3] = ox; S3[i * 3 + 1] = oz; S3[i * 3 + 2] = y0;
      if (Number.isNaN(y0)) continue;
      n0++; mx += ox; mz += oz; my += y0;
    }
    mx /= n0; mz /= n0; my /= n0;
    let xx = 0.02, xz = 0, zz = 0.02, xy = 0, zy = 0;
    for (let i = 0; i < COUNT; i++) {
      const ox = S3[i * 3] - mx, oz = S3[i * 3 + 1] - mz, d = S3[i * 3 + 2] - my;
      if (Number.isNaN(d)) continue;
      xx += ox * ox; xz += ox * oz; zz += oz * oz; xy += ox * d; zy += oz * d;
    }
    const det = xx * zz - xz * xz;
    let gx = (xy * zz - zy * xz) / det, gz = (zy * xx - xy * xz) / det;
    const g = Math.hypot(gx, gz);
    if (g < 0.06) gx = gz = 0;
    else if (g > STEEPEST) { gx *= STEEPEST / g; gz *= STEEPEST / g; }
    const mean = my - gx * mx - gz * mz;
    let lift = 0;
    for (let i = 0; i < UNDER.length; i++) { const d = S3[i * 3 + 2] - mean - gx * S3[i * 3] - gz * S3[i * 3 + 1]; if (d > lift) lift = d; }
    const up = mean + Math.min(lift, 0.15) * 0.5;
    const r = this.on ? 1 - Math.exp(-10 * (dt || 0.1)) : 1;
    this.on = true;
    this.gx += (gx - this.gx) * r; this.gz += (gz - this.gz) * r; this.up += (up - this.up) * r;
    if (Math.hypot(this.gx, this.gz) < 0.01 && Math.abs(this.up) < 0.01) return;
    q.setFromUnitVectors(UP, n.set(-this.gx * k, 1, -this.gz * k).normalize());
    P.root.set(h.x, h.y + this.up * k, h.z).sub(P.rest[HIPS]);
    P.local[HIPS].premultiply(q);
    P.fk();
  }
}
