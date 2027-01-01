
import type { MeshBuf, Surf } from '../../../mesh.ts';
import type { Edge } from '../../../poly.ts';
import { aoLen } from '../../facades-mesh.ts';

export type Pt = readonly [number, number, number?];

export const NO_TOP = 1, NO_BOTTOM = 2, OPEN = 3;

export class Lathe {
  m!: MeshBuf;
  e!: Edge;
  private s0 = 0; private o0 = 0; private cs = 1; private co = 0;
  shade: ((s: number, y: number, o: number) => number) | null = null;
  along = false;
  shift = 0;
  far = false;

  on(m: MeshBuf, e: Edge) { this.m = m; this.e = e; this.shade = null; this.along = false; this.shift = 0; return this.frame(0, 0, 1, 0); }
  frame(s: number, o: number, ds = 1, dout = 0) { this.s0 = s; this.o0 = o; this.cs = ds; this.co = dout; return this; }
  paint(f: Surf, tag = 0, ground = 0) { this.m.paint(f, tag, ground); return this; }

  v(u: number, y: number, w: number, nu: number, ny: number, nw: number, ao = 1, tu?: number, tv?: number) {
    const e = this.e, cs = this.cs, co = this.co;
    const s = this.s0 + cs * u - co * w, o = this.o0 + co * u + cs * w;
    const ns = cs * nu - co * nw, no = co * nu + cs * nw;
    const k = aoLen(this.shade ? ao * this.shade(s, y, o) : ao);
    const x = e.a[0] + e.tx * s + e.nx * o, z = e.a[1] + e.tz * s + e.nz * o;
    const nx = e.tx * ns + e.nx * no, nz = e.tz * ns + e.nz * no;
    if (tu === undefined) {
      if (this.along) { tu = u + this.shift; tv = (Math.abs(ny) > 0.7 ? w : y) + this.shift * 0.37; }
      else {
        const h = Math.hypot(nx, nz), tx = h > 0.05 ? nz / h : 1, tz = h > 0.05 ? -nx / h : 0;
        tu = x * tx + z * tz; tv = x * ny * tz + y * (nz * tx - nx * tz) - z * ny * tx;
      }
    }
    return this.m.v(x, y, z, nx * k, ny * k, nz * k, tu, tv!);
  }

  tri(a: number, b: number, c: number) {
    const f = this.m.f, i = a * 10, j = b * 10, k = c * 10;
    const ux = f[j] - f[i], uy = f[j + 1] - f[i + 1], uz = f[j + 2] - f[i + 2], vx = f[k] - f[i], vy = f[k + 1] - f[i + 1], vz = f[k + 2] - f[i + 2];
    const d = (uy * vz - uz * vy) * (f[i + 3] + f[j + 3] + f[k + 3]) + (uz * vx - ux * vz) * (f[i + 4] + f[j + 4] + f[k + 4]) + (ux * vy - uy * vx) * (f[i + 5] + f[j + 5] + f[k + 5]);
    if (d < 0) this.m.tri(a, c, b); else this.m.tri(a, b, c);
  }
  q(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  quad(p: ArrayLike<number>, nu: number, ny: number, nw: number, a = 1, b = a) {
    this.q(this.v(p[0], p[1], p[2], nu, ny, nw, a), this.v(p[3], p[4], p[5], nu, ny, nw, a), this.v(p[6], p[7], p[8], nu, ny, nw, b), this.v(p[9], p[10], p[11], nu, ny, nw, b));
  }

  box(u0: number, u1: number, y0: number, y1: number, w0: number, w1: number, open = 0, a0 = 1, a1 = a0) {
    if (u1 - u0 < 1e-4 || y1 - y0 < 1e-4 || w1 - w0 < 1e-4) return;
    this.quad([u0, y0, w1, u1, y0, w1, u1, y1, w1, u0, y1, w1], 0, 0, 1, a0, a1);
    this.quad([u1, y0, w0, u0, y0, w0, u0, y1, w0, u1, y1, w0], 0, 0, -1, a0, a1);
    this.quad([u1, y0, w1, u1, y0, w0, u1, y1, w0, u1, y1, w1], 1, 0, 0, a0, a1);
    this.quad([u0, y0, w0, u0, y0, w1, u0, y1, w1, u0, y1, w0], -1, 0, 0, a0, a1);
    if (!(open & NO_TOP)) this.quad([u0, y1, w1, u1, y1, w1, u1, y1, w0, u0, y1, w0], 0, 1, 0, a1);
    if (!(open & NO_BOTTOM)) this.quad([u0, y0, w0, u1, y0, w0, u1, y0, w1, u0, y0, w1], 0, -1, 0, a0 * 0.8);
  }

  stack(cu: number, cw: number, prof: readonly Pt[], chamfer = 0, open = OPEN, du = 0) {
    const n = prof.length;
    for (let k = 0; k < n - 1; k++) {
      const [r0, y0, a0 = 1] = prof[k], [r1, y1, a1 = 1] = prof[k + 1], dr = r1 - r0, dy = y1 - y0, l = Math.hypot(dr, dy);
      if (l < 1e-5) continue;
      const nh = dy / l, ny = -dr / l, dim = ny < -0.3 ? 0.82 : 1;
      const A = ring(r0, chamfer, du), B = ring(r1, chamfer, du);
      for (let i = 0; i < A.length; i++) {
        const j = (i + 1) % A.length, ex = A[j][0] - A[i][0], ez = A[j][1] - A[i][1], el = Math.hypot(ex, ez) || 1;
        const fu = (ez / el) * nh, fw = (-ex / el) * nh;
        this.quad([cu + A[i][0], y0, cw + A[i][1], cu + A[j][0], y0, cw + A[j][1], cu + B[j][0], y1, cw + B[j][1], cu + B[i][0], y1, cw + B[i][1]], fu, ny, fw, a0 * dim, a1 * dim);
      }
    }
    const lid = ([r, y, a = 1]: Pt, d: number) => {
      const R = ring(r, chamfer, du), i0 = this.m.nv;
      for (const [u, w] of R) this.v(cu + u, y, cw + w, 0, d, 0, d < 0 ? a * 0.8 : a);
      for (let i = 1; i < R.length - 1; i++) this.tri(i0, i0 + i, i0 + i + 1);
    };
    if (!(open & NO_TOP)) lid(prof[n - 1], 1);
    if (!(open & NO_BOTTOM)) lid(prof[0], -1);
  }

  turn(cu: number, cw: number, prof: readonly Pt[], sides = 12, crease = 0.6) {
    const N = bends(prof, crease);
    let prev = -1;
    for (let k = 0; k < prof.length - 1; k++) {
      const row = (i: number, [nr, ny]: [number, number]) => {
        const [r, y, a = 1] = prof[i], i0 = this.m.nv, dim = 1 - Math.max(0, -ny) * 0.2;
        for (let t = 0; t <= sides; t++) {
          const g = (t / sides) * Math.PI * 2, c = Math.cos(g), s = Math.sin(g), arc = g * Math.max(r, 0.03);
          this.v(cu + c * r, y, cw + s * r, c * nr, ny, s * nr, a * dim, this.along ? y + this.shift : arc, this.along ? arc : y);
        }
        return i0;
      };
      const lo = prev >= 0 && N[k - 1][1] === N[k][0] ? prev : row(k, N[k][0]);
      prev = row(k + 1, N[k][1]);
      for (let t = 0; t < sides; t++) this.q(lo + t, lo + t + 1, prev + t + 1, prev + t);
    }
  }

  run(u0: number, u1: number, sec: readonly Pt[], closed = true, caps = true, rise = 0) {
    if (u1 - u0 < 1e-4) return;
    const P = closed ? [...sec, sec[0]] : sec, N = bends(P, 0.75), slope = rise / (u1 - u0), lean = 1 / Math.hypot(1, slope);
    for (let k = 0; k < P.length - 1; k++) {
      const [wa, ya, a0 = 1] = P[k], [wb, yb, a1 = 1] = P[k + 1], [[na, ma], [nb, mb]] = N[k];
      const dim = (m: number) => 1 - Math.max(0, -m) * 0.22;
      const V = (u: number, w: number, y: number, nw: number, ny: number, a: number) => this.v(u, y, w, -ny * slope * lean, ny * lean, nw, a * dim(ny));
      this.q(V(u0, wa, ya, na, ma, a0), V(u1, wa, ya + rise, na, ma, a0), V(u1, wb, yb + rise, nb, mb, a1), V(u0, wb, yb, nb, mb, a1));
    }
    if (!caps) return;
    let cw = 0, cy = 0;
    for (const [w, y] of sec) { cw += w / sec.length; cy += y / sec.length; }
    for (const [u, d, up] of [[u0, -1, 0], [u1, 1, rise]]) {
      const c = this.v(u, cy + up, cw, d, 0, 0, 0.85);
      for (const [w, y] of sec) this.v(u, y + up, w, d, 0, 0, 0.9);
      for (let i = 0; i < sec.length; i++) this.tri(c, c + 1 + i, c + 1 + ((i + 1) % sec.length));
    }
  }

  band(A: readonly Pt[], B: readonly Pt[], t: number, ao = 1, ends = false) {
    const h = t / 2, n = A.length;
    for (const d of [1, -1]) {
      const i0 = this.m.nv;
      for (let i = 0; i < n; i++) { this.v(A[i][0], A[i][1], d * h, 0, 0, d, ao * (A[i][2] ?? 1)); this.v(B[i][0], B[i][1], d * h, 0, 0, d, ao * (B[i][2] ?? 1)); }
      for (let i = 0; i < n - 1; i++) this.q(i0 + i * 2, i0 + i * 2 + 1, i0 + i * 2 + 3, i0 + i * 2 + 2);
    }
    const edge = (P: readonly Pt[], Q: readonly Pt[]) => {
      const i0 = this.m.nv;
      for (let i = 0; i < n; i++) {
        const p = P[Math.max(0, i - 1)], q = P[Math.min(n - 1, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1;
        let nu = (q[1] - p[1]) / l, ny = -(q[0] - p[0]) / l;
        if (nu * (P[i][0] - Q[i][0]) + ny * (P[i][1] - Q[i][1]) < 0) { nu = -nu; ny = -ny; }
        const a = ao * (P[i][2] ?? 1) * (1 - Math.max(0, -ny) * 0.2);
        this.v(P[i][0], P[i][1], h, nu, ny, 0, a); this.v(P[i][0], P[i][1], -h, nu, ny, 0, a);
      }
      for (let i = 0; i < n - 1; i++) this.q(i0 + i * 2, i0 + i * 2 + 1, i0 + i * 2 + 3, i0 + i * 2 + 2);
    };
    edge(A, B); edge(B, A);
    if (ends) for (const [i, j] of [[0, 1], [n - 1, n - 2]]) {
      const du = A[i][0] - A[j][0], dy = A[i][1] - A[j][1], l = Math.hypot(du, dy) || 1;
      this.quad([A[i][0], A[i][1], h, B[i][0], B[i][1], h, B[i][0], B[i][1], -h, A[i][0], A[i][1], -h], du / l, dy / l, 0, ao * 0.9);
    }
  }
}

function ring(r: number, c: number, du: number): [number, number][] {
  const a = r + du, b = r, k = Math.min(c, r * 0.5);
  if (k <= 0) return [[-a, -b], [a, -b], [a, b], [-a, b]];
  return [[-a + k, -b], [a - k, -b], [a, -b + k], [a, b - k], [a - k, b], [-a + k, b], [-a, b - k], [-a, -b + k]];
}

function bends(P: readonly Pt[], crease: number): [[number, number], [number, number]][] {
  const seg: [number, number][] = [];
  for (let k = 0; k < P.length - 1; k++) {
    const x = P[k + 1][0] - P[k][0], y = P[k + 1][1] - P[k][1], l = Math.hypot(x, y) || 1;
    seg.push([y / l, -x / l]);
  }
  const joint = seg.map((a, k): [number, number] | null => {
    const b = seg[k + 1];
    if (!b || a[0] * b[0] + a[1] * b[1] < crease) return null;
    const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1;
    return [x / l, y / l];
  });
  return seg.map((a, k) => [joint[k - 1] ?? a, joint[k] ?? a]);
}

export function wrap(L: Lathe, a: number, b: number, d: number, sec: readonly Pt[]) {
  const N = bends(sec, 0.75);
  const at = (i: number, o: number): [number, number] => [[a - o, 0], [a - o, d + o], [b + o, d + o], [b + o, 0]][i] as [number, number];
  const dir = [[-1, 0], [0, 1], [1, 0]];
  for (let side = 0; side < 3; side++) {
    const [ds, dout] = dir[side];
    for (let k = 0; k < sec.length - 1; k++) {
      const V = (i: number, p: Pt, [no, ny]: [number, number]) => {
        const [s, o] = at(i, p[0]), root = i === 0 || i === 3 ? 0.8 : 1;
        return L.v(s, p[1], o, ds * no, ny, dout * no, (p[2] ?? 1) * root * (1 - Math.max(0, -ny) * 0.22), L.along ? (side === 1 ? s : o) : undefined, p[1] + p[0]);
      };
      L.q(V(side, sec[k], N[k][0]), V(side + 1, sec[k], N[k][0]), V(side + 1, sec[k + 1], N[k][1]), V(side, sec[k + 1], N[k][1]));
    }
  }
}
