import { Quaternion, Vector3 } from 'three/webgpu';
import { NB, type Rig } from '../rig.ts';

const q = new Quaternion();

function toVec(q: Quaternion, out: Float32Array, i: number, k = 1) {
  const s = q.w < 0 ? -1 : 1, x = q.x * s, y = q.y * s, z = q.z * s, n = Math.hypot(x, y, z);
  const f = (n < 1e-6 ? 2 : (2 * Math.atan2(n, Math.abs(q.w))) / n) * k;
  out[i] = x * f; out[i + 1] = y * f; out[i + 2] = z * f;
}
function fromVec(a: Float32Array, i: number) {
  const x = a[i], y = a[i + 1], z = a[i + 2], n = Math.hypot(x, y, z);
  if (n < 1e-6) return q.identity();
  const f = Math.sin(n / 2) / n;
  return q.set(x * f, y * f, z * f, Math.cos(n / 2));
}

const N = NB * 3 + 3;

export class Inertia {
  private c = new Float32Array(N * 6);
  private off = new Float32Array(N);
  private last = Array.from({ length: NB }, () => new Quaternion());
  private root = new Vector3();
  private speed = new Float32Array(N);
  private known = false;
  private t = 1; private T = 1;

  clear() { this.known = false; this.t = this.T = 1; this.speed.fill(0); }

  join(to: Rig, span: number, dt: number) {
    if (!this.known) return;
    for (let i = 0; i < NB; i++) toVec(q.copy(to.local[i]).invert().premultiply(this.last[i]), this.off, i * 3);
    this.off[NB * 3] = this.root.x - to.root.x; this.off[NB * 3 + 1] = this.root.y - to.root.y; this.off[NB * 3 + 2] = this.root.z - to.root.z;
    const T = (this.T = span), C = this.c;
    for (let i = 0; i < N; i++) {
      const unit = i < NB * 3 ? 1 : 0.25;
      const was = Math.max(-12 * unit, Math.min(12 * unit, this.speed[i])) * 0.5;
      const x = this.off[i] + was * dt;
      const acc = (-7 * x) / (T * T);
      const k = i * 6;
      C[k] = x; C[k + 1] = 0; C[k + 2] = acc / 2;
      C[k + 3] = -(3 * acc * T * T + 20 * x) / (2 * T ** 3);
      C[k + 4] = (3 * acc * T * T + 30 * x) / (2 * T ** 4);
      C[k + 5] = -(acc * T * T + 12 * x) / (2 * T ** 5);
    }
    this.t = -dt;
  }

  apply(r: Rig, dt: number) {
    if (this.t < this.T) {
      this.t += dt;
      if (this.t < this.T) {
        const t = this.t, C = this.c, O = this.off;
        for (let i = 0, k = 0; i < N; i++, k += 6) O[i] = C[k] + t * (C[k + 1] + t * (C[k + 2] + t * (C[k + 3] + t * (C[k + 4] + t * C[k + 5]))));
        for (let i = 0; i < NB; i++) r.local[i].premultiply(fromVec(O, i * 3));
        r.root.x += O[NB * 3]; r.root.y += O[NB * 3 + 1]; r.root.z += O[NB * 3 + 2];
      }
    }
    this.remember(r, dt);
  }

  private remember(r: Rig, dt: number) {
    if (this.known && dt > 1e-4) {
      for (let i = 0; i < NB; i++) toVec(q.copy(this.last[i]).invert().premultiply(r.local[i]), this.speed, i * 3, 1 / dt);
      this.speed[NB * 3] = (r.root.x - this.root.x) / dt; this.speed[NB * 3 + 1] = (r.root.y - this.root.y) / dt; this.speed[NB * 3 + 2] = (r.root.z - this.root.z) / dt;
    } else if (!this.known) this.speed.fill(0);
    for (let i = 0; i < NB; i++) this.last[i].copy(r.local[i]);
    this.root.copy(r.root); this.known = true;
  }
}
