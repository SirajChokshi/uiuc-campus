

interface V3 { x: number; y: number; z: number }
interface Tree { x: number; z: number; radius: number; height: number }

const LOWEST = 0.12;
const FALL = 3;
const SLACK = 6;
const TURN = 0.26;
const MOVED = 0.9996;

export class CastView {
  private ex = 0; private ez = 0;
  private ax = 0; private az = 0; private bx = 0; private bz = 0;
  private kx = 0; private kz = 0;
  private wide = false;
  private lx = NaN; private ly = 0; private lz = 0;
  private list: { push(d: number, id: number): void } | null = null;
  private tree: Tree | null = null;

  offer(list: { push(d: number, id: number): void }, t: Tree) { this.list = list; this.tree = t; return this; }
  push(d: number, id: number) { const t = this.tree!; if (this.casts(t.x, t.z, t.radius, t.height)) this.list!.push(d, id); }

  stale(L: V3) { return !(L.x * this.lx + L.y * this.ly + L.z * this.lz > MOVED); }

  set(m: ArrayLike<number>, tx: number, ty: number, L: V3) {
    this.lx = L.x; this.ly = L.y; this.lz = L.z;
    this.ex = m[12]; this.ez = m[14];
    const up = Math.max(L.y, LOWEST);
    this.kx = -L.x / up; this.kz = -L.z / up;
    const yaw = Math.atan2(-m[10], -m[8]);
    let a = 0;
    for (let k = 0; k < 4; k++) {
      const u = k & 1 ? tx : -tx, v = k & 2 ? ty : -ty;
      const off = Math.atan2(m[2] * u + m[6] * v - m[10], m[0] * u + m[4] * v - m[8]) - yaw;
      a = Math.max(a, Math.abs(Math.atan2(Math.sin(off), Math.cos(off))));
    }
    a += TURN;
    this.wide = a > 1.55;
    this.ax = -Math.sin(yaw - a); this.az = Math.cos(yaw - a);
    this.bx = Math.sin(yaw + a); this.bz = -Math.cos(yaw + a);
  }

  casts(x: number, z: number, radius: number, height: number) {
    if (this.wide) return true;
    const px = x - this.ex, pz = z - this.ez, h = height + FALL, ox = this.kx * h, oz = this.kz * h, r = radius + SLACK;
    let t0 = 0, t1 = 1;
    let d = this.ax * px + this.az * pz + r, s = this.ax * ox + this.az * oz;
    if (s > 0) { if (d < 0) t0 = -d / s; } else if (s < 0) { if (d + s < 0) t1 = -d / s; } else if (d < 0) return false;
    d = this.bx * px + this.bz * pz + r; s = this.bx * ox + this.bz * oz;
    if (s > 0) { if (d < 0) t0 = Math.max(t0, -d / s); } else if (s < 0) { if (d + s < 0) t1 = Math.min(t1, -d / s); } else if (d < 0) return false;
    return t0 <= t1;
  }
}
