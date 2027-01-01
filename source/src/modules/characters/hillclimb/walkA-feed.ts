import type * as THREE from 'three/webgpu';
import type { Anim } from '../api.ts';
import { FarPace, type Paced } from './farwalk-pace.ts';

export interface Rows {
  n: number; list: Int32Array; id: Int32Array;
  x: Float64Array; y: Float64Array; z: Float64Array;
  gx: Float32Array; gz: Float32Array; until: Float64Array; clock: number; yaw: Float32Array; v: Float32Array; mode: Uint8Array; dist: Float32Array; pose: Anim[];
}
interface Body { x: number; y: number; z: number; yaw: number; d: number; seen?: boolean; fed?: number; m: { model: unknown; guise?: unknown } }
interface Host { set(id: number, x: number, y: number, z: number, yaw: number, anim: Anim, speed: number): void }

const WAIT = 2, STAY = 3;
const gait = (v: number): Anim => (v < 0.25 ? 'idle' : v < 2.3 ? 'walk' : v < 5 ? 'run' : 'sprint');
const pose = (R: Rows, r: number, m: number, v: number): Anim => (m === STAY || (m === WAIT && v < 0.25) ? R.pose[r] : gait(v));

export class Feed<B extends Body> {
  rows: Rows | null = null;
  private host: Host; private all: readonly (B | undefined)[];
  private motion = new FarPace();
  private asked: (Anim | undefined)[] = []; private pace: number[] = []; private frame = 0;
  constructor(host: Host, all: readonly (B | undefined)[]) { this.host = host; this.all = all; }

  take(r: number) {
    const R = this.rows!, id = R.id[r], w = this.all[id]; if (!w) return;
    w.fed = r; this.motion.take(w as Paced, r); this.send(r, id);
    this.asked[id] = undefined;
  }
  give(r: number) {
    const R = this.rows!, id = R.id[r], w = this.all[id];
    if (!w) return;
    this.send(r, id); w.fed = undefined;
  }
  private send(r: number, id: number) {
    const R = this.rows!, m = R.mode[r], v = m === STAY ? 0 : R.v[r], an = pose(R, r, m, v);
    this.asked[id] = an; this.pace[id] = v;
    const b = Math.max(0, R.until[r] - R.clock);
    this.host.set(id, R.x[r] - R.gx[r] * b, R.y[r], R.z[r] - R.gz[r] * b, R.yaw[r], an, v);
  }
  update() {
    const R = this.rows; if (!R) return;
    for (let k = this.frame++ & 3; k < R.n; k += 4) {
      const r = R.list[k], id = R.id[r];
      if (id < 0) continue;
      const m = R.mode[r], v = m === STAY ? 0 : R.v[r], an = pose(R, r, m, v);
      if (an !== this.asked[id] || Math.abs(v - this.pace[id]) > 0.08) this.send(r, id);
      else if (R.dist[r] < 120) { const w = this.all[id]!; w.x = R.x[r]; w.y = R.y[r]; w.z = R.z[r]; w.yaw = R.yaw[r]; }
    }
  }
  animate(list: readonly B[], dt: number, cam: THREE.Camera) {
    if (this.rows) this.motion.step(list as readonly Paced[], dt, cam, this.rows.id.length, this.all as readonly (Paced | undefined)[]);
  }
  gather(frustum: THREE.Frustum, eye: THREE.Vector3, far: number, reach: number, out: B[], dress: (w: B) => void) {
    const R = this.rows; if (!R) return;
    const P = frustum.planes, ex = eye.x, ey = eye.y, ez = eye.z, far2 = far * far, now = R.clock;
    for (let k = 0; k < R.n; k++) {
      const r = R.list[k], id = R.id[r];
      if (id < 0) continue;
      let x = R.x[r], z = R.z[r]; const y = R.y[r] + 0.9, b = R.until[r] - now;
      if (b > 0) { x -= R.gx[r] * b; z -= R.gz[r] * b; }
      const d2 = (x - ex) ** 2 + (y - ey) ** 2 + (z - ez) ** 2;
      if (d2 >= far2) continue;
      let seen = true;
      for (let p = 0; p < 6; p++) { const q = P[p], n = q.normal; if (n.x * x + n.y * y + n.z * z + q.constant < -1.8) { seen = false; break; } }
      const d = Math.sqrt(d2);
      if (!seen && d >= reach) continue;
      const w = this.all[id];
      if (!w || (!seen && !w.m.model && d >= 15)) continue;
      w.x = x; w.y = R.y[r]; w.z = z; w.yaw = R.yaw[r]; w.d = d; w.seen = seen;
      if (w.m.guise) dress(w);
      out.push(w);
    }
  }
}
