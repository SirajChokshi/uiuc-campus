import type { MeshBuf, Surf } from '../mesh.ts';
import type { Edge } from '../poly.ts';
import { face4, len3, plainBuf } from './fvl/save-geo/pen.ts';

export const aoLen = (ao: number) => 0.5 + 0.5 * (ao < 0 ? 0 : ao > 1 ? 1 : ao);

export type Sec = [number, number];

export const L = 1, R = 2, B = 4, T = 8, ALL = 15;

export class Pen {
  m!: MeshBuf;
  e!: Edge;
  du = 0; dv = 0;
  grid = false;
  macro: ((s: number, y: number) => number) | null = null;
  reach = Infinity;
  member = 0; memberBay = 0;
  private whole: MeshBuf | null = null;

  on(m: MeshBuf, e: Edge) { this.m = m; this.e = e; this.whole = this.v === Pen.prototype.v && this.quad === Pen.prototype.quad && plainBuf(m) ? m : null; this.macro = null; this.reach = Infinity; this.grid = false; this.member = 0; return this; }
  paint(s: Surf | number, surf = 0) {
    const m = this.m; this.grid = false; m.style = 0; m.bay = 0;
    if (typeof s === 'number') { m.col = s; m.surf = surf; } else { m.col = s.c; m.surf = s.s; }
    return this;
  }

  private asMember(lay: () => void) {
    const m = this.m, bay = m.bay;
    m.style = this.member; m.bay = this.memberBay; this.grid = true;
    lay();
    m.style = 0; m.bay = bay; this.grid = false;
  }

  private out(o: number) { return o > this.reach ? this.reach : o; }

  v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    const e = this.e, k = aoLen(this.macro && o > -0.1 ? ao * this.macro(s, y) : ao);
    o = this.out(o);
    const x = e.a[0] + e.tx * s + e.nx * o, z = e.a[1] + e.tz * s + e.nz * o;
    if (u === undefined) {
      if (this.grid) { u = s + this.du; w = y + this.dv; }
      else if (Math.abs(no) >= Math.abs(ns) && Math.abs(no) >= Math.abs(ny)) { u = s; w = y; }
      else if (Math.abs(ns) >= Math.abs(ny)) { u = s + (ns > 0 ? -o : o); w = y; }
      else { u = s; w = y + (ny > 0 ? -o : o); }
    }
    return this.m.v(x, y, z, (e.tx * ns + e.nx * no) * k, ny * k, (e.tz * ns + e.nz * no) * k, u, w!);
  }

  front(s0: number, s1: number, y0: number, y1: number, o = 0, a0 = 1, a1 = a0) {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    if (this.whole === this.m) {
      if (this.member && !this.m.style) { const m = this.m, bay = m.bay; m.style = this.member; m.bay = this.memberBay; this.grid = true; face4(this, s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o, 0, 0, 1, a0, a1, false); m.style = 0; m.bay = bay; this.grid = false; }
      else face4(this, s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o, 0, 0, 1, a0, a1, false);
      return;
    }
    if (this.member && !this.m.style) return this.asMember(() => this.front(s0, s1, y0, y1, o, a0, a1));
    this.m.q(this.v(s0, y0, o, 0, 0, 1, a0), this.v(s1, y0, o, 0, 0, 1, a0), this.v(s1, y1, o, 0, 0, 1, a1), this.v(s0, y1, o, 0, 0, 1, a1));
  }

  quad(p: ArrayLike<number>, ds: number, dy: number, dout: number, a = 1, b = a) {
    if (this.whole === this.m) { this.corners(p[0], p[1], p[2], p[3], p[4], p[5], p[6], p[7], p[8], p[9], p[10], p[11], ds, dy, dout, a, b); return; }
    const ux = p[3] - p[0] + p[6] - p[9], uy = p[4] - p[1] + p[7] - p[10], uz = p[5] - p[2] + p[8] - p[11];
    const vx = p[9] - p[0] + p[6] - p[3], vy = p[10] - p[1] + p[7] - p[4], vz = p[11] - p[2] + p[8] - p[5];
    let ns = uy * vz - uz * vy, ny = uz * vx - ux * vz, no = ux * vy - uy * vx;
    const l = Math.hypot(ns, ny, no);
    if (l < 1e-9) return;
    const flip = ns * ds + ny * dy + no * dout < 0, k = (flip ? -1 : 1) / l;
    ns *= k; ny *= k; no *= k;
    if (this.member && !this.m.style && no > 0.95) return this.asMember(() => this.quad(p, ds, dy, dout, a, b));
    const i0 = this.v(p[0], p[1], p[2], ns, ny, no, a), i1 = this.v(p[3], p[4], p[5], ns, ny, no, a), i2 = this.v(p[6], p[7], p[8], ns, ny, no, b), i3 = this.v(p[9], p[10], p[11], ns, ny, no, b);
    if (flip) this.m.q(i0, i3, i2, i1); else this.m.q(i0, i1, i2, i3);
  }

  private corners(s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, s2: number, y2: number, o2: number, s3: number, y3: number, o3: number, ds: number, dy: number, dout: number, a = 1, b = a): void {
    if (this.whole !== this.m) return this.quad([s0, y0, o0, s1, y1, o1, s2, y2, o2, s3, y3, o3], ds, dy, dout, a, b);
    const ux = s1 - s0 + s2 - s3, uy = y1 - y0 + y2 - y3, uz = o1 - o0 + o2 - o3;
    const vx = s3 - s0 + s2 - s1, vy = y3 - y0 + y2 - y1, vz = o3 - o0 + o2 - o1;
    let ns = uy * vz - uz * vy, ny = uz * vx - ux * vz, no = ux * vy - uy * vx;
    const l = len3(ns, ny, no);
    if (l < 1e-9) return;
    const flip = ns * ds + ny * dy + no * dout < 0, k = (flip ? -1 : 1) / l;
    ns *= k; ny *= k; no *= k;
    if (this.member && !this.m.style && no > 0.95) {
      const m = this.m, bay = m.bay;
      m.style = this.member; m.bay = this.memberBay; this.grid = true;
      face4(this, s0, y0, o0, s1, y1, o1, s2, y2, o2, s3, y3, o3, ns, ny, no, a, b, flip);
      m.style = 0; m.bay = bay; this.grid = false;
    } else face4(this, s0, y0, o0, s1, y1, o1, s2, y2, o2, s3, y3, o3, ns, ny, no, a, b, flip);
  }

  poly(pts: Sec[], o: number, ao = 1) {
    if (pts.length < 3) return;
    let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const s = this.m.nv;
    for (const [x, y] of pts) this.v(x, y, o, 0, 0, 1, ao);
    for (let i = 1; i < pts.length - 1; i++) if (area > 0) this.m.tri(s, s + i, s + i + 1); else this.m.tri(s, s + i + 1, s + i);
  }

  ring(s0: number, s1: number, y0: number, y1: number, oa: number, d: number, ob: number, inward: boolean, a = 1, b = a, sides = ALL, under = 1, db = d, dt = d) {
    const f = inward ? 1 : -1, q = s0 + d, r = s1 - d, lo = y0 + db, hi = y1 - dt;
    if (sides & L) this.corners(s0, y0, oa, s0, y1, oa, q, hi, ob, q, lo, ob, f, 0, 0.01, a, b);
    if (sides & R) this.corners(s1, y1, oa, s1, y0, oa, r, lo, ob, r, hi, ob, -f, 0, 0.01, a, b);
    if (sides & B) this.corners(s1, y0, oa, s0, y0, oa, q, lo, ob, r, lo, ob, 0, f, 0.01, a * (inward ? 1 : under), b * (inward ? 1 : under));
    if (sides & T) this.corners(s0, y1, oa, s1, y1, oa, r, hi, ob, q, hi, ob, 0, -f, 0.01, a * (inward ? under : 1), b * (inward ? under : 1));
  }

  frame(s0: number, s1: number, y0: number, y1: number, w: number, o: number, g: number, ao = 1, sides = ALL, wb = w, deep = true) {
    this.ring(s0, s1, y0, y1, o, w, o, true, ao, ao, sides, 0.86, wb, sides & T ? w : 0);
    if (deep && o - g > 0.004) this.ring(s0 + (sides & L ? w : 0), s1 - (sides & R ? w : 0), y0 + (sides & B ? wb : 0), y1 - (sides & T ? w : 0), o, 0, g, true, ao * 0.8, ao * 0.55, sides, 0.7);
  }

  post(s: number, w: number, y0: number, y1: number, o: number, g: number, ao = 1, cheap = false) {
    const h = w / 2;
    if (y1 - y0 < 1e-3) return;
    if (cheap) {
      this.corners(s - h, y0, g, s - h, y1, g, s, y1, o, s, y0, o, -0.5, 0, 1, ao * 0.85, ao);
      this.corners(s + h, y1, g, s + h, y0, g, s, y0, o, s, y1, o, 0.5, 0, 1, ao * 0.85, ao);
      return;
    }
    this.front(s - h, s + h, y0, y1, o, ao);
    this.corners(s - h, y0, o, s - h, y1, o, s - h, y1, g, s - h, y0, g, -1, 0, 0, ao * 0.8, ao * 0.6);
    this.corners(s + h, y1, o, s + h, y0, o, s + h, y0, g, s + h, y1, g, 1, 0, 0, ao * 0.8, ao * 0.6);
  }

  rail(y: number, h2: number, s0: number, s1: number, o: number, g: number, ao = 1, cheap = false) {
    const h = h2 / 2;
    if (s1 - s0 < 1e-3) return;
    if (cheap) {
      this.corners(s1, y - h, g, s0, y - h, g, s0, y, o, s1, y, o, 0, -0.5, 1, ao * 0.75, ao * 0.9);
      this.corners(s0, y + h, g, s1, y + h, g, s1, y, o, s0, y, o, 0, 0.5, 1, ao, ao);
      return;
    }
    this.front(s0, s1, y - h, y + h, o, ao);
    this.corners(s0, y + h, o, s1, y + h, o, s1, y + h, g, s0, y + h, g, 0, 1, 0, ao, ao * 0.75);
    this.corners(s1, y - h, o, s0, y - h, o, s0, y - h, g, s1, y - h, g, 0, -1, 0, ao * 0.65, ao * 0.5);
  }

  block(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, bev = 0.012, ao = 1, sides = ALL, root = 0.72) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    o1 = this.out(o1);
    const b = Math.min(bev, (s1 - s0) / 4, (y1 - y0) / 4, Math.max(0, o1 - o0) / 2);
    const l = sides & L ? b : 0, r = sides & R ? b : 0, d = sides & B ? b : 0, t = sides & T ? b : 0;
    const o = o1 - b, A = s0 + l, C = s1 - r, lo = y0 + d, hi = y1 - t, a0 = ao * root;
    this.front(A, C, lo, hi, o1, ao);
    if (sides & L) { this.corners(s0, y0, o, s0, y1, o, s0, y1, o0, s0, y0, o0, -1, 0, 0, ao * 0.95, a0); if (b) this.corners(s0, y0, o, s0, y1, o, A, hi, o1, A, lo, o1, -1, 0, 1, ao); }
    if (sides & R) { this.corners(s1, y1, o, s1, y0, o, s1, y0, o0, s1, y1, o0, 1, 0, 0, ao * 0.95, a0); if (b) this.corners(s1, y1, o, s1, y0, o, C, lo, o1, C, hi, o1, 1, 0, 1, ao); }
    if (sides & B) { this.corners(s1, y0, o, s0, y0, o, s0, y0, o0, s1, y0, o0, 0, -1, 0, ao * 0.8, a0 * 0.8); if (b) this.corners(s1, y0, o, s0, y0, o, A, lo, o1, C, lo, o1, 0, -1, 1, ao * 0.9); }
    if (sides & T) { this.corners(s0, y1, o, s1, y1, o, s1, y1, o0, s0, y1, o0, 0, 1, 0, ao, a0); if (b) this.corners(s0, y1, o, s1, y1, o, C, hi, o1, A, hi, o1, 0, 1, 1, ao); }
  }

  run(s0: number, s1: number, sec: Sec[], caps = true, ao = 1) {
    if (s1 - s0 < 1e-3) return;
    for (let i = 0; i < sec.length - 1; i++) {
      const [oa, ya] = sec[i], [ob, yb] = sec[i + 1], l = Math.hypot(ob - oa, yb - ya);
      if (l < 1e-5) continue;
      const ny = -(ob - oa) / l, no = (yb - ya) / l, k = ao * (ny < -0.3 ? 0.78 : 1);
      const ka = oa <= 0.005 ? (oa < -0.02 ? 0.6 : 0.72) : 1, kb = ob <= 0.005 ? (ob < -0.02 ? 0.6 : 0.72) : 1;
      this.corners(s0, ya, oa, s1, ya, oa, s1, yb, ob, s0, yb, ob, 0, ny, no, k * ka, k * kb);
    }
    if (!caps) return;
    for (const [s, dir] of [[s0, -1], [s1, 1]]) {
      const i0 = this.m.nv;
      for (const [o, y] of sec) this.v(s, y, o, dir, 0, 0, ao * 0.88);
      for (let i = 1; i < sec.length - 1; i++) if (dir < 0) this.m.tri(i0, i0 + i, i0 + i + 1); else this.m.tri(i0, i0 + i + 1, i0 + i);
    }
  }

  loop(A: Sec[], oa: number, Bo: Sec[], ob: number, inward: boolean, a = 1, b = a, closed = true, smooth = true) {
    const n = A.length, f = inward ? 1 : -1, m = closed ? n : n - 1, rise = ob - oa;
    const nrm: [number, number, number][] = [];
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n, ds = A[j][0] - A[i][0], dy = A[j][1] - A[i][1], l = Math.hypot(ds, dy) || 1;
      const is = (-dy / l) * f, iy = (ds / l) * f;
      const inset = ((Bo[i][0] - A[i][0]) * is + (Bo[i][1] - A[i][1]) * iy);
      const ps = -rise * is, py = -rise * iy, po = inset;
      const k = Math.hypot(ps, py, po) || 1;
      nrm.push([ps / k, py / k, po / k]);
    }
    const mix = (i: number, j: number): [number, number, number] => {
      const p = nrm[i]; if (!smooth || j < 0 || j >= m) return p;
      const q = nrm[j]; if (p[0] * q[0] + p[1] * q[1] + p[2] * q[2] < 0.8) return p;
      const x = p[0] + q[0], y = p[1] + q[1], z = p[2] + q[2], l = Math.hypot(x, y, z) || 1; return [x / l, y / l, z / l];
    };
    for (let i = 0; i < m; i++) {
      const j = (i + 1) % n, p = mix(i, closed ? (i + m - 1) % m : i - 1), q = mix(i, closed ? (i + 1) % m : i + 1);
      const ka = (v: number) => v * (1 - Math.max(0, -p[1]) * 0.3);
      const i0 = this.v(A[i][0], A[i][1], oa, p[0], p[1], p[2], ka(a)), i1 = this.v(A[j][0], A[j][1], oa, q[0], q[1], q[2], ka(a));
      const i2 = this.v(Bo[j][0], Bo[j][1], ob, q[0], q[1], q[2], ka(b)), i3 = this.v(Bo[i][0], Bo[i][1], ob, p[0], p[1], p[2], ka(b));
      if (inward) this.m.q(i0, i1, i2, i3); else this.m.q(i0, i3, i2, i1);
    }
  }
}

export function inset(P: Sec[], d: number, closed = true): Sec[] {
  const n = P.length;
  const dir = (a: Sec, b: Sec): Sec => { const x = b[0] - a[0], y = b[1] - a[1], l = Math.hypot(x, y) || 1; return [-y / l, x / l]; };
  return P.map((p, i) => {
    const a = i > 0 || closed ? dir(P[(i + n - 1) % n], p) : dir(p, P[1]), b = i < n - 1 || closed ? dir(p, P[(i + 1) % n]) : a;
    const k = d / Math.max(0.4, 1 + a[0] * b[0] + a[1] * b[1]);
    return [p[0] + (a[0] + b[0]) * k, p[1] + (a[1] + b[1]) * k];
  });
}

export const PROUD = { lintel: 0.07, casing: 0.06, sill: 0.09, cap: 0.06, capH: 0.06, capOver: 0.02, shutter: 0.05, frame: 0.09, lintelH: 0.2, sillH: 0.1 } as const;
