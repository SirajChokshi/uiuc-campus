
import * as THREE from 'three/webgpu';

export interface Tune {
  every: number;
  rest: number;
  age: number;
  widen: number;
  reach: number;
  across: number;
  sill: number;
  edge: number;
  settle: number;
}

export const TUNE: Tune = { every: 2, rest: 2, age: 0.12, widen: 0.1, reach: 0.35, across: 0.2, sill: 2, edge: 12, settle: 3 };

export class Pose {
  readonly at = new THREE.Vector3();
  readonly q = new THREE.Quaternion();
  tx = 1; ty = 1;
  copy(o: Pose) { this.at.copy(o.at); this.q.copy(o.q); this.tx = o.tx; this.ty = o.ty; return this; }
}

const v = new THREE.Vector3(), inv = new THREE.Quaternion(), rel = new THREE.Quaternion(), step = new THREE.Quaternion(), one = new THREE.Quaternion();
const EDGE = [[-1, -1], [1, -1], [-1, 1], [1, 1], [0, -1], [0, 1], [-1, 0], [1, 0]];

const ext = new Float64Array(2);
export function spill(kept: Pose, now: Pose, depth: number) {
  inv.copy(kept.q).invert();
  rel.multiplyQuaternions(inv, now.q);
  const ox = now.at.x - kept.at.x, oy = now.at.y - kept.at.y, oz = now.at.z - kept.at.z;
  v.set(ox, oy, oz).applyQuaternion(inv);
  const x = v.x, y = v.y, z = v.z;
  let mx = 0, my = 0;
  for (let i = 0; i < EDGE.length; i++) {
    v.set(EDGE[i][0] * now.tx * depth, EDGE[i][1] * now.ty * depth, -depth).applyQuaternion(rel);
    const w = -(v.z + z);
    if (w <= 1e-3) { ext[0] = ext[1] = Infinity; return Infinity; }
    mx = Math.max(mx, Math.abs(v.x + x) / w / kept.tx); my = Math.max(my, Math.abs(v.y + y) / w / kept.ty);
  }
  ext[0] = mx; ext[1] = my;
  return Math.max(mx, my);
}

export const shift = (m: THREE.Vector3, ty: number, sill: number) => (Math.hypot(m.x, m.y) + Math.max(0, -m.z) * ty) / sill / (2 * ty);

function ahead(out: Pose, from: Pose, a: Pose, b: Pose, k: number) {
  out.copy(from);
  out.at.x += (b.at.x - a.at.x) * k; out.at.y += (b.at.y - a.at.y) * k; out.at.z += (b.at.z - a.at.z) * k;
  step.copy(a.q).invert().premultiply(b.q);
  out.q.premultiply(rel.copy(one).slerp(step, k));
  return out;
}

export type Why = 'first' | 'due' | 'exit' | 'old' | 'moved' | 'turned' | 'settle' | 'changed';

const ease = (was: number, need: number) => { const w = need >= was ? need : Math.max(need, was - 0.01); return w < 0.001 ? 0 : w; };

export class Plan {
  tune: Tune;
  readonly kept = new Pose();
  used = 0;
  span = 0;
  valid = false;
  margin = Infinity;
  readonly swept = new THREE.Vector3();
  rim = Infinity;
  exact = false;
  ease = 1;
  look = 1;
  moving = false;
  private age = 0;
  private owed = 0;
  private credit = 0;
  private calm = 0;
  private last = new Pose();
  private prev = new Pose();
  private seen = 0;
  private wx = 0;
  private wy = 0;
  private next = new Pose();
  private mid = new Pose();

  constructor(tune: Tune = TUNE) { this.tune = { ...tune }; }

  drop(settle = this.tune.settle) { this.valid = false; this.owed = Math.max(this.owed, settle); this.seen = 0; this.wx = this.wy = 0; this.swept.set(0, 0, 0); this.credit = 0; this.moving = false; }

  follow(now: Pose, dt: number) {
    this.prev.copy(this.seen ? this.last : now);
    this.last.copy(now);
    this.seen++; this.again = 0;
    this.age += dt;
    this.calm = this.still() ? this.calm + 1 : 0;
  }

  repeats(now: Pose) { return this.valid && this.moving && this.owed === 0 && this.again < 4 && now.at.distanceToSquared(this.last.at) < 1e-12 && now.q.angleTo(this.last.q) < 1e-6 && now.ty === this.last.ty; }
  again = 0;

  private still() { return this.last.at.distanceToSquared(this.prev.at) < 1e-8 && this.last.q.angleTo(this.prev.q) < 1e-4; }

  judge(): Why | null {
    const T = this.tune, now = this.last;
    if (!this.valid) return 'first';
    if (this.owed > 0) return 'settle';
    if (this.used >= this.span) return this.ease < 1 && this.span === 0 ? 'exit' : 'due';
    if (this.age > T.age * 1.05) return 'old';
    v.subVectors(now.at, this.kept.at);
    const d = v.length();
    if (d > T.reach) return 'moved';
    if (d > 1e-3) {
      v.applyQuaternion(inv.copy(this.kept.q).invert());
      if (Math.hypot(v.x, v.y) > T.across) return 'moved';
      v.subVectors(now.at, this.kept.at);
      const len = this.swept.lengthSq();
      if (len > 0) v.addScaledVector(this.swept, -Math.min(1, Math.max(0, v.dot(this.swept) / len)));
      v.applyQuaternion(inv);
      if (this.exact) v.z = -Math.abs(v.z);
      if (shift(v, now.ty, Math.min(T.sill, Math.max(this.rim, 0.3))) > this.margin) return 'moved';
    }
    if (spill(this.kept, now, T.edge) > 1.0005 || (d > 1e-3 && spill(this.kept, now, 2000) > 1.0005)) return 'turned';
    return null;
  }

  private cycle() {
    const T = this.tune;
    if (this.owed > 1 || this.seen < 2) return 0;
    const every = 1 + (Math.max(1, this.calm > 3 ? T.rest : T.every) - 1) * this.ease;
    if (this.ease <= 0) { this.credit = 0; return 0; }
    this.credit += every - 1;
    const n = Math.floor(this.credit + 1e-6);
    this.credit -= n;
    return n;
  }

  room() {
    const T = this.tune, n = this.span;
    if (this.seen < 2 || !n) return 0;
    v.subVectors(this.last.at, this.prev.at).applyQuaternion(inv.copy(this.last.q).invert());
    v.multiplyScalar(n * 1.2);
    if (v.length() > T.reach) v.setLength(T.reach);
    return shift(v, this.last.ty, T.sill);
  }

  expect(out: THREE.Vector3) {
    const T = this.tune, n = this.span;
    out.set(0, 0, 0);
    if (this.seen < 2 || !n) return out;
    step.copy(this.prev.q).invert().premultiply(this.last.q);
    v.subVectors(this.last.at, this.prev.at);
    for (let i = 0; i < n; i++) out.add(v.applyQuaternion(step));
    out.multiplyScalar(1.15);
    if (out.lengthSq() < 1e-6) return out.set(0, 0, 0);
    if (out.length() > T.reach) out.setLength(T.reach);
    inv.copy(this.kept.q).invert();
    out.applyQuaternion(inv);
    const side = Math.hypot(out.x, out.y);
    if (side > T.across) { out.x *= T.across / side; out.y *= T.across / side; }
    return out.applyQuaternion(this.kept.q);
  }

  aim(): Pose {
    const T = this.tune, now = this.last, K = this.kept, n = (this.span = this.cycle());
    K.copy(now);
    let nx = 0, ny = 0;
    this.moving = this.owed <= 1 && this.seen >= 2 && this.calm < 8 && T.every > 1 && (this.ease > 0 || this.look > 0 || n > 0);
    const m = !this.moving || this.still() ? 0 : this.ease < 1 ? n : Math.max(n, Math.ceil(T.every - 1 - 1e-6));
    if (m > 0) {
      ahead(this.next, now, this.prev, now, m);
      ahead(this.mid, now, this.prev, now, m / 2);
      this.mid.at.copy(now.at);
      this.mid.tx = now.tx; this.mid.ty = now.ty;
      const reach = (from: Pose, lead: boolean) => {
        let x = 1, y = 1;
        const add = (p: Pose, d: number) => { spill(from, p, d); x = Math.max(x, ext[0]); y = Math.max(y, ext[1]); };
        if (lead) add(now, T.edge);
        add(this.next, T.edge); add(this.next, 2000);
        return [x - 1, y - 1];
      };
      const [lx, ly] = reach(this.mid, true), [sx, sy] = reach(now, false);
      if (Math.max(lx, ly) < Math.max(sx, sy)) { K.q.copy(this.mid.q); nx = lx; ny = ly; } else { nx = sx; ny = sy; }
      nx = nx * 1.1 + 0.002; ny = ny * 1.1 + 0.002;
      const most = Math.max(nx, ny);
      if (most > T.widen) {
        ahead(this.mid, now, this.prev, now, (m / 2) * (T.widen / most));
        K.q.copy(this.mid.q);
        nx = Math.min(nx, T.widen); ny = Math.min(ny, T.widen);
      }
    }
    this.wx = ease(this.wx, nx); this.wy = ease(this.wy, ny);
    if (this.ease <= 0 && !n) this.wx = this.wy = 0;
    K.tx = now.tx * (1 + this.wx); K.ty = now.ty * (1 + this.wy);
    return K;
  }

  get widened() { return Math.max(this.wx, this.wy); }

  drawn() { this.valid = true; this.used = 0; this.age = 0; if (this.owed > 0) this.owed--; }
  reused() { this.used++; }
}
