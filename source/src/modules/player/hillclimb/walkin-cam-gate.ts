

export interface P3 { x: number; y: number; z: number }
export type Cast = (from: P3, dir: P3, dist: number) => number;

export const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const ramp = (a: number, b: number, v: number) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class Frame {
  x: number; y: number; z: number; nx: number; nz: number;
  constructor(at: P3, nx: number, nz: number) { this.x = at.x; this.y = at.y; this.z = at.z; this.nx = nx; this.nz = nz; }
  along(x: number, z: number) { return (x - this.x) * this.nx + (z - this.z) * this.nz; }
  aside(x: number, z: number) { return (z - this.z) * this.nx - (x - this.x) * this.nz; }
  da(x: number, z: number) { return x * this.nx + z * this.nz; }
  ds(x: number, z: number) { return z * this.nx - x * this.nz; }
  wx(a: number, s: number) { return this.nx * a - this.nz * s; }
  wz(a: number, s: number) { return this.nz * a + this.nx * s; }
  put<T extends P3>(o: T, a: number, s: number, y: number): T { o.x = this.x + this.wx(a, s); o.y = y; o.z = this.z + this.wz(a, s); return o; }
}

export const PAD = 0.2;

export class Gate extends Frame {
  lo = -0.3; hi = 0.3;
  half = 0.6;
  top: number;
  inner: Cast;
  outer: Cast;
  private o: P3 = { x: 0, y: 0, z: 0 };
  private d: P3 = { x: 0, y: 0, z: 0 };

  constructor(at: P3, nx: number, nz: number, width: number, height: number, inner: Cast, outer: Cast) {
    super(at, nx, nz);
    this.half = Math.max(0.45, width / 2);
    this.top = at.y + height;
    this.inner = inner; this.outer = outer;
  }

  get lane() { return Math.max(0.15, this.half - PAD); }
  get lid() { return this.top - PAD; }

  private part(cast: Cast, from: P3, dir: P3, t0: number, t1: number) {
    if (t1 - t0 < 1e-3) return t1;
    const o = this.o; o.x = from.x + dir.x * t0; o.y = from.y + dir.y * t0; o.z = from.z + dir.z * t0;
    return t0 + cast(o, dir, t1 - t0);
  }

  clear: Cast = (from, dir, dist) => {
    if (dist <= 1e-4) return dist;
    const a = this.along(from.x, from.z), s = this.aside(from.x, from.z), va = this.da(dir.x, dir.z), vs = this.ds(dir.x, dir.z);
    const end = a + va * dist, lo = this.lo, hi = this.hi;
    if (a <= lo && end <= lo) return this.inner(from, dir, dist);
    if (a >= hi && end >= hi) return this.outer(from, dir, dist);
    const near = a <= lo ? this.inner : a >= hi ? this.outer : null, far = va > 0 ? this.outer : this.inner;
    let t = 0;
    if (near) {
      t = Math.min(dist, ((a <= lo ? lo : hi) - a) / va);
      const r = near(from, dir, t);
      if (r < t - 1e-3 || t >= dist) return r;
      if (Math.abs(s + vs * t) > this.half || from.y + dir.y * t > this.top) return this.part(near, from, dir, t, dist);
    } else if (Math.abs(s) > this.half + 0.1) return (a > (lo + hi) / 2 ? this.outer : this.inner)(from, dir, dist);
    const out = Math.abs(va) < 1e-6 ? dist : Math.min(dist, ((va > 0 ? hi : lo) - a) / va);
    const s0 = s + vs * t, y0 = from.y + dir.y * t, lim = Math.max(this.lane, Math.abs(s0) + 0.02), up = Math.max(this.lid, y0 + 0.02);
    let stop = out;
    if (vs > 1e-6) stop = Math.min(stop, (lim - s) / vs); else if (vs < -1e-6) stop = Math.min(stop, (-lim - s) / vs);
    if (dir.y > 1e-6) stop = Math.min(stop, (up - from.y) / dir.y);
    if (stop < out - 1e-4 || out >= dist) return Math.max(t, stop);
    return this.part(far, from, dir, out, dist);
  };

  spans(h: P3, dx: number, dz: number, margin = 0) {
    const a = this.along(h.x, h.z), b = a + this.da(dx, dz);
    return Math.min(a, b) < this.hi + margin && Math.max(a, b) > this.lo - margin;
  }

  route(h: P3, th: number, len: number, k: number, o: P3, most = Infinity) {
    const a = this.along(h.x, h.z), s = this.aside(h.x, h.z);
    const wx = Math.sin(th), wz = Math.cos(th), va = this.da(wx, wz), vs = this.ds(wx, wz);
    const sg = va >= 0 ? 1 : -1, face = sg > 0 ? this.lo : this.hi, back = sg > 0 ? this.hi : this.lo;
    const d0 = (face - a) * sg, d1 = (back - a) * sg;
    let na = va, ns = vs, L = len;
    if (d1 > 0) {
      const reachA = va * sg * len;
      const w = ramp(-2, -0.2, reachA - d0);
      if (w > 0) {
        const lane = this.lane * 0.8;
        let min = -Infinity, max = Infinity;
        for (let i = 0; i < 2; i++) {
          const dd = i ? d1 : d0;
          if (dd <= 0.02) continue;
          const q = Math.max(dd, 0.35);
          min = Math.max(min, Math.atan((-lane - s) / q)); max = Math.min(max, Math.atan((lane - s) / q));
        }
        if (min > max) min = max = Math.atan(-s / Math.max(0.6, d1));
        const t0 = Math.atan2(vs, va * sg), t1 = clamp(t0, min, max), t = lerp(t0, t1, w);
        na = sg * Math.cos(t); ns = Math.sin(t);
      }
      if (most < Infinity) L = Math.min(L, Math.max(0, d0 + most) / Math.max(0.3, na * sg));
    }
    if (d1 > -0.5 && k > 0) {
      const room = Math.max(0, this.lid - 0.08 - h.y), over = ramp(-1.5, 0, na * sg * L - d0);
      k = lerp(k, Math.min(k, room / Math.max(0.8, Math.min(L, Math.max(d1, 0.8) / Math.max(0.3, na * sg)))), over);
    }
    const n = Math.hypot(1, k), d = this.d;
    d.x = this.wx(na, ns) / n; d.y = k / n; d.z = this.wz(na, ns) / n;
    const r = this.clear(h, d, L * n);
    o.x = d.x * r; o.y = d.y * r; o.z = d.z * r;
    return r / n;
  }
}
