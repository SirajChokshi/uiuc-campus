
import * as THREE from 'three/webgpu';
import { outlook } from '../core/outlook.ts';
import type { Any } from './api.ts';
import { BODIES, BODY } from './inreuse-wgsl.ts';

const REACH = 100;
const MOST = 1.5;
const SHIFT = 0.03;
const NEAR = 40;

interface Car { v: Any; x: number; y: number; z: number; yaw: number; d: number; central: boolean }

const A = new THREE.Matrix4(), B = new THREE.Matrix4(), M = new THREE.Matrix4(), N = new THREE.Matrix4(), p = new THREE.Vector3();
const pose = (m: THREE.Matrix4, x: number, y: number, z: number, yaw: number) => m.makeRotationY(yaw).setPosition(x, y, z);
function rows(U: Float32Array, o: number, m: THREE.Matrix4) {
  const e = m.elements;
  for (let r = 0; r < 3; r++) { U[o + r * 4] = e[r]; U[o + r * 4 + 1] = e[4 + r]; U[o + r * 4 + 2] = e[8 + r]; U[o + r * 4 + 3] = e[12 + r]; }
}
const shown = (v: Any) => !!v.size && !!v.object && v.object.visible !== false && !v.sheltered && (outlook.life === null || outlook.life.draws(v));
const at = (v: Any): THREE.Vector3 => v.object.position;

export class Cars {
  private list: Car[] = [];
  private n = 0;
  full = false;

  life() { return outlook.life; }

  clear() { for (let i = 0; i < this.n; i++) this.list[i].v = null; this.n = 0; this.full = false; }

  note(all: readonly Any[], view: THREE.Matrix4, tx: number) {
    this.clear();
    for (let i = 0; i < all.length; i++) {
      const v = all[i];
      if (!(Math.abs(v.speed) > 0.2) || !shown(v)) continue;
      const q = at(v);
      p.copy(q).applyMatrix4(view);
      const d = -p.z, r = v.size.z;
      if (d < -r || d > REACH || Math.abs(p.x) - r > d * tx + r) continue;
      let k = this.n;
      if (k === BODIES) { if (Math.max(d, this.list[k - 1].d) < NEAR) this.full = true; if (d >= this.list[k - 1].d) continue; k--; } else this.n++;
      const c = (this.list[k] ??= { v: null, x: 0, y: 0, z: 0, yaw: 0, d: 0, central: false });
      while (k > 0 && this.list[k - 1].d > d) { this.list[k] = this.list[k - 1]; k--; }
      this.list[k] = c;
      c.v = v; c.x = q.x; c.y = q.y; c.z = q.z; c.yaw = v.yaw; c.d = d; c.central = d > 2 && Math.abs(p.x) < d * tx && Math.abs(p.y) < d * tx * 0.7;
    }
  }

  holds() {
    if (this.full) return false;
    for (let i = 0; i < this.n; i++) {
      const c = this.list[i], q = at(c.v);
      if (c.d > NEAR * 1.5 || !c.central || !shown(c.v)) continue;
      const gone = Math.hypot(q.x - c.x, q.z - c.z);
      if (gone > MOST || gone > c.d * SHIFT) return false;
    }
    return true;
  }

  fill(U: Float32Array, from: number, now: THREE.Matrix4, was: THREE.Matrix4, tx: number, ty: number) {
    let n = 0;
    const back = N.copy(now).invert();
    for (let i = 0; i < this.n; i++) {
      const c = this.list[i], v = c.v, q = at(v);
      const gone = Math.hypot(q.x - c.x, q.y - c.y, q.z - c.z);
      if (gone < 0.002 || gone > MOST || gone < c.d * 0.0015 || !shown(v)) continue;
      const ex = v.size.x / 2 + 0.25, ey = v.size.y / 2 + 0.2, ez = v.size.z / 2 + 0.3, lift = v.size.y / 2;
      pose(A, q.x, q.y, q.z, v.yaw); pose(B, c.x, c.y, c.z, c.yaw);
      let x0 = 1, y0 = 1, x1 = 0, y1 = 0, whole = false;
      for (const m of [A, B]) for (let k = 0; k < 8; k++) {
        p.set(k & 1 ? ex : -ex, lift + (k & 2 ? ey : -ey), k & 4 ? ez : -ez).applyMatrix4(m).applyMatrix4(now);
        if (p.z > -0.1) { whole = true; continue; }
        const sx = (p.x / -p.z / tx) * 0.5 + 0.5, sy = 0.5 - (p.y / -p.z / ty) * 0.5;
        x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
      }
      if (whole) { x0 = y0 = 0; x1 = y1 = 1; }
      if (x1 < 0 || y1 < 0 || x0 > 1 || y0 > 1) continue;
      const o = from + n++ * BODY * 4;
      p.set(q.x, q.y + lift, q.z).applyMatrix4(now);
      U[o] = ex; U[o + 1] = ey; U[o + 2] = ez; U[o + 3] = Math.max(1, -p.z);
      U[o + 4] = x0; U[o + 5] = y0; U[o + 6] = x1; U[o + 7] = y1;
      rows(U, o + 8, M.copy(A).invert().premultiply(B).premultiply(was).multiply(back));
      rows(U, o + 20, M.makeTranslation(0, -lift, 0).multiply(A.copy(B).invert()).multiply(B.copy(was).invert()));
    }
    return n;
  }
}
