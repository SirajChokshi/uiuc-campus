import { Pen as Easer, L as EL, R as ER, B as EB, T as ET } from '../realism/facades-mesh.ts';
import { at, edgeAB, shade, type Edge, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';

export const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });
export const flat = (c: number, s = 0): Surf => ({ s, c });
export const rnd = (n: number) => { const v = Math.sin(n * 91.345 + 17.13) * 24634.6345; return v - Math.floor(v); };

export const SKIP = { under: 1, top: 2, left: 4, right: 8, front: 16, ends: 12, caps: 3 } as const;

const easer = new Easer();

export class Pen {
    soft = false;
  readonly b: MeshBuf; readonly e: Edge; readonly Y: number; readonly lod: number; readonly close: boolean;
  constructor(b: MeshBuf, e: Edge, Y: number, lod: number, close = false) { this.b = b; this.e = e; this.Y = Y; this.lod = lod; this.close = close; }
  use(s: Surf, tag = 0) { this.b.paint(s, tag); return this; }
  P(s: number, y: number, o = 0): P3 { return at(this.e, s, this.Y + y, o); }

  v(s: number, y: number, o: number, ns: number, ny: number, no: number, u: number, w: number, k = 1) {
    const e = this.e;
    return this.b.v(e.a[0] + e.tx * s + e.nx * o, this.Y + y, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) * k, ny * k, (e.tz * ns + e.nz * no) * k, u, w);
  }
  quad(s0: number, y0: number, o0: number, s1: number, y1: number, o1: number, s2: number, y2: number, o2: number, s3: number, y3: number, o3: number, ns: number, ny: number, no: number) {
    const A = Math.abs(ns), B = Math.abs(ny), C = Math.abs(no), i = this.b.nv;
    if (C >= A && C >= B) { const d = no < 0 ? -1 : 1; this.v(s0, y0, o0, ns, ny, no, d * s0, y0); this.v(s1, y1, o1, ns, ny, no, d * s1, y1); this.v(s2, y2, o2, ns, ny, no, d * s2, y2); this.v(s3, y3, o3, ns, ny, no, d * s3, y3); }
    else if (A >= B) { const d = ns > 0 ? -1 : 1; this.v(s0, y0, o0, ns, ny, no, d * o0, y0); this.v(s1, y1, o1, ns, ny, no, d * o1, y1); this.v(s2, y2, o2, ns, ny, no, d * o2, y2); this.v(s3, y3, o3, ns, ny, no, d * o3, y3); }
    else { const d = ny > 0 ? -1 : 1; this.v(s0, y0, o0, ns, ny, no, s0, d * o0); this.v(s1, y1, o1, ns, ny, no, s1, d * o1); this.v(s2, y2, o2, ns, ny, no, s2, d * o2); this.v(s3, y3, o3, ns, ny, no, s3, d * o3); }
    this.b.q(i, i + 1, i + 2, i + 3);
  }
  poly(pts: P3[], ds: number, dy: number, dout: number) {
    const e = this.e, n = pts.length, ax = e.a[0], az = e.a[1];
    const w: P3[] = new Array(n);
    for (let i = 0; i < n; i++) { const q = pts[i]; w[i] = [ax + e.tx * q[0] + e.nx * q[2], this.Y + q[1], az + e.tz * q[0] + e.nz * q[2]]; }
    this.b.faceTo(w, e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
  }
  rect(s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 < s0) { const t = s0; s0 = s1; s1 = t; }
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.quad(s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o, 0, 0, 1);
  }
  shape(pts: XZ[], o: number) {
    const n = pts.length, i0 = this.b.nv;
    let area = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    if (Math.abs(area) < 1e-7) return;
    for (let i = 0; i < n; i++) { const p = pts[area > 0 ? i : n - 1 - i]; this.v(p[0], p[1], o, 0, 0, 1, p[0], p[1]); }
    for (let i = 1; i < n - 1; i++) this.b.tri(i0, i0 + i, i0 + i + 1);
  }

  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0, back = false) {
    if (s1 < s0) { const t = s0; s0 = s1; s1 = t; }
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    if (this.soft && this.close && this.b.facade && !this.b.style && !(skip & SKIP.front) && o1 - o0 > 0.03 && this.e.nx * this.e.tz - this.e.nz * this.e.tx < 0) {
      const least = Math.min(s1 - s0, y1 - y0);
      if (least > 0.08) {
        const sides = (skip & SKIP.left ? 0 : EL) | (skip & SKIP.right ? 0 : ER) | (skip & SKIP.under ? 0 : EB) | (skip & SKIP.top ? 0 : ET);
        easer.on(this.b, this.e).block(s0, s1, this.Y + y0, this.Y + y1, o0, o1, Math.min(0.018, least * 0.12), 1, sides, o0 > 0.02 ? 0.85 : 0.7);
        if (back) this.quad(s1, y0, o0, s0, y0, o0, s0, y1, o0, s1, y1, o0, 0, 0, -1);
        return;
      }
    }
    if (!(skip & SKIP.front)) this.quad(s0, y0, o1, s1, y0, o1, s1, y1, o1, s0, y1, o1, 0, 0, 1);
    if (!(skip & SKIP.top)) this.quad(s0, y1, o1, s1, y1, o1, s1, y1, o0, s0, y1, o0, 0, 1, 0);
    if (!(skip & SKIP.under)) this.quad(s0, y0, o0, s1, y0, o0, s1, y0, o1, s0, y0, o1, 0, -1, 0);
    if (!(skip & SKIP.left)) this.quad(s0, y0, o0, s0, y0, o1, s0, y1, o1, s0, y1, o0, -1, 0, 0);
    if (!(skip & SKIP.right)) this.quad(s1, y0, o1, s1, y0, o0, s1, y1, o0, s1, y1, o1, 1, 0, 0);
    if (back) this.quad(s1, y0, o0, s0, y0, o0, s0, y1, o0, s1, y1, o0, 0, 0, -1);
  }
  pad(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (this.lod) this.rect(s0, s1, y0, y1, o1); else this.box(s0, s1, y0, y1, o0, o1, skip);
  }

  slab(pts: XZ[], o0: number, o1: number) {
    this.shape(pts, o1);
    if (o1 - o0 < 1e-3) return;
    const n = pts.length;
    let area = 0;
    for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n]; area += p[0] * q[1] - q[0] * p[1]; }
    for (let i = 0; i < n; i++) {
      const p = pts[area > 0 ? i : (i + 1) % n], q = pts[area > 0 ? (i + 1) % n : i];
      const ds = q[0] - p[0], dy = q[1] - p[1], l = Math.sqrt(ds * ds + dy * dy);
      if (l > 1e-4) this.quad(p[0], p[1], o0, q[0], q[1], o0, q[0], q[1], o1, p[0], p[1], o1, dy / l, -ds / l, 0);
    }
  }
  bar(a: XZ, c: XZ, w: number, o0: number, o1: number) {
    const ds = c[0] - a[0], dy = c[1] - a[1], l = Math.hypot(ds, dy) || 1, u = (-dy / l) * w / 2, v = (ds / l) * w / 2;
    this.slab([[a[0] - u, a[1] - v], [c[0] - u, c[1] - v], [c[0] + u, c[1] + v], [a[0] + u, a[1] + v]], o0, o1);
  }

  mould(s0: number, s1: number, sec: XZ[], caps = true) {
    for (let i = 0; i + 1 < sec.length; i++) {
      const [a, p] = sec[i], [c, q] = sec[i + 1], ny = a - c, no = q - p, l = Math.hypot(ny, no);
      if (l > 1e-5) this.quad(s0, p, a, s1, p, a, s1, q, c, s0, q, c, 0, ny / l, no / l);
    }
    if (caps) for (const [s, k] of [[s0, -1], [s1, 1]]) this.poly(sec.map(([o, y]): P3 => [s, y, o]), k, 0, 0);
  }

  boss(s: number, y: number, prof: P3[], n: number) {
    const b = this.b, keep = b.col, i0 = b.nv, m = prof.length;
    for (let j = 0; j < m; j++) {
      const A = prof[Math.max(0, j - 1)], B = prof[Math.min(m - 1, j + 1)], [r, o, k] = prof[j];
      let nr = B[1] - A[1], no = A[0] - B[0];
      const l = Math.hypot(nr, no) || 1; nr /= l; no /= l;
      b.col = shade(keep, k);
      for (let i = 0; i <= n; i++) { const t = (i / n) * Math.PI * 2, c = Math.cos(t), w = Math.sin(t); this.v(s + r * c, y + r * w, o, c * nr, w * nr, no, s + r * c, y + r * w); }
    }
    b.col = keep;
    for (let j = 0; j + 1 < m; j++) for (let i = 0; i < n; i++) { const a = i0 + j * (n + 1) + i; b.q(a, a + 1, a + n + 2, a + n + 1); }
  }
  rosette(s: number, y: number, r: number, o: number, h: number, n: number) {
    const b = this.b, keep = b.col;
    for (let i = 0; i < n; i++) {
      const t = (i / n) * Math.PI * 2, c = Math.cos(t), w = Math.sin(t), half = (r * 2.6) / n, k = b.nv;
      const V = (u: number, v: number, z: number, side: number, sh: number) => {
        b.col = shade(keep, sh);
        const x = s + c * u - w * v, q = y + w * u + c * v;
        this.v(x, q, o + z, -w * side * 0.6, c * side * 0.6, 0.8, x, q);
      };
      V(r * 0.2, 0, 0, 0, 0.9); V(r * 0.6, -half, 0, -1, 0.92); V(r, 0, 0, 0, 0.95); V(r * 0.6, half, 0, 1, 0.92); V(r * 0.6, 0, h, 0, 1.04);
      for (let j = 0; j < 4; j++) b.tri(k + j, k + ((j + 1) % 4), k + 4);
    }
    b.col = keep;
  }
  disc(s: number, y: number, rx: number, ry: number, n: number, o: number, a0 = 0, a1 = Math.PI * 2) {
    const pts: XZ[] = [];
    const full = a1 - a0 > 6.28;
    for (let i = 0; i < (full ? n : n + 1); i++) { const k = a0 + ((a1 - a0) * i) / n; pts.push([s + rx * Math.cos(k), y + ry * Math.sin(k)]); }
    this.shape(pts, o);
  }

  lathe(s: number, o: number, prof: XZ[], n = 12) {
    const [cx, , cz] = this.P(s, 0, o), b = this.b, s0 = b.nv, m = prof.length;
    for (let j = 0; j < m; j++) {
      const A = prof[Math.max(0, j - 1)], B = prof[Math.min(m - 1, j + 1)];
      let nr = B[1] - A[1], ny = A[0] - B[0];
      const l = Math.hypot(nr, ny) || 1; nr /= l; ny /= l;
      const [r, y] = prof[j];
      for (let i = 0; i <= n; i++) {
        const t = (-i / n) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t);
        b.v(cx + x * r, this.Y + y, cz + z * r, x * nr, ny, z * nr, (i / n) * 6.283 * r, y);
      }
    }
    for (let j = 0; j + 1 < m; j++) for (let i = 0; i < n; i++) { const a = s0 + j * (n + 1) + i; b.q(a, a + 1, a + n + 2, a + n + 1); }
  }
  cheek(pts: XZ[], s0: number, s1: number) {
    if (s1 < s0) [s0, s1] = [s1, s0];
    this.poly(pts.map(([o, y]): P3 => [s0, y, o]), -1, 0, 0);
    this.poly(pts.map(([o, y]): P3 => [s1, y, o]), 1, 0, 0);
    let co = 0, cy = 0;
    for (const [o, y] of pts) { co += o / pts.length; cy += y / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const [a, p] = pts[i], [c, q] = pts[(i + 1) % pts.length];
      this.poly([[s0, p, a], [s1, p, a], [s1, q, c], [s0, q, c]], 0, (p + q) / 2 - cy, (a + c) / 2 - co);
    }
  }
  beam(a: P3, c: P3, w: number) { this.b.beam(this.P(...a), this.P(...c), w); }
  cyl(s: number, o: number, y0: number, y1: number, r0: number, r1 = r0, n = 8, top = true) {
    const [x, y, z] = this.P(s, y0, o);
    this.b.cyl(x, y, z, r0, r1, y1 - y0, n, top);
  }
}

export interface Grid { id: number; bw: number; fh: number; wall: Surf }

interface St { x: number; z: number; nx: number; nz: number; s: number }

export class Path {
  readonly st: St[]; readonly len: number;
  constructor(pts: XZ[], nrm?: XZ[]) {
    const n = pts.length, st: St[] = [];
    let s = 0;
    for (let i = 0; i < n; i++) {
      if (i) s += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
      let nx: number, nz: number;
      if (nrm) [nx, nz] = nrm[i];
      else {
        const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        nx = -(b[1] - a[1]) / l; nz = (b[0] - a[0]) / l;
      }
      st.push({ x: pts[i][0], z: pts[i][1], nx, nz, s });
    }
    this.st = st; this.len = s;
  }
  static of(e: Edge) { return new Path([e.a, e.b]); }
  off(o: number) { return new Path(this.st.map((q): XZ => [q.x + q.nx * o, q.z + q.nz * o]), this.st.map((q): XZ => [q.nx, q.nz])); }
  thin(k: number) {
    if (k <= 1 || this.st.length < 3) return this;
    const keep = this.st.filter((_, i) => i % k === 0 && this.st.length - 1 - i >= k / 2 || i === this.st.length - 1);
    const p = new Path(keep.map((q): XZ => [q.x, q.z]), keep.map((q): XZ => [q.nx, q.nz]));
    p.st.forEach((q, i) => { q.s = keep[i].s; });
    (p as { len: number }).len = this.len;
    return p;
  }
  at(s: number): St {
    const st = this.st;
    let i = 0, j = st.length - 2;
    while (i < j) { const m = (i + j) >> 1; if (st[m + 1].s < s) i = m + 1; else j = m; }
    const a = st[i], b = st[i + 1], t = (s - a.s) / (b.s - a.s || 1);
    let nx = a.nx + (b.nx - a.nx) * t, nz = a.nz + (b.nz - a.nz) * t;
    const l = Math.sqrt(nx * nx + nz * nz) || 1; nx /= l; nz /= l;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, nx, nz, s };
  }
  P(s: number, y: number, o = 0): P3 { const q = this.at(s); return [q.x + q.nx * o, y, q.z + q.nz * o]; }
  xz(s: number, o = 0): XZ { const q = this.at(s); return [q.x + q.nx * o, q.z + q.nz * o]; }
  edge(s: number, o = 0): Edge {
    const q = this.at(s), tx = q.nz, tz = -q.nx, x = q.x + q.nx * o - tx * s, z = q.z + q.nz * o - tz * s;
    return edgeAB([x, z], [x + tx * this.len, z + tz * this.len]);
  }
  near(p: XZ) {
    let best = 0, bd = Infinity;
    for (let i = 0; i + 1 < this.st.length; i++) {
      const a = this.st[i], b = this.st[i + 1], dx = b.x - a.x, dz = b.z - a.z;
      const t = Math.max(0, Math.min(1, ((p[0] - a.x) * dx + (p[1] - a.z) * dz) / (dx * dx + dz * dz || 1)));
      const d = Math.hypot(a.x + dx * t - p[0], a.z + dz * t - p[1]);
      if (d < bd) { bd = d; best = a.s + (b.s - a.s) * t; }
    }
    return best;
  }
  span(s0: number, s1: number): St[] {
    const out = [this.at(s0)];
    for (const q of this.st) if (q.s > s0 + 0.02 && q.s < s1 - 0.02) out.push(q);
    out.push(this.at(s1));
    return out;
  }
}

export function curve(pts: XZ[], n: number) {
  const m = pts.length, T: XZ[] = pts.map((_, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(m - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]);
    return [(b[0] - a[0]) / l, (b[1] - a[1]) / l];
  });
  const lean = (i: number, j: number, k: number) => {
    const l = Math.hypot(pts[j][0] - pts[i][0], pts[j][1] - pts[i][1]), cx = ((pts[j][0] - pts[i][0]) / l) * k, cz = ((pts[j][1] - pts[i][1]) / l) * k;
    const x = 2 * cx - T[j][0], z = 2 * cz - T[j][1], h = Math.hypot(x, z);
    T[i] = [x / h, z / h];
  };
  lean(0, 1, 1); lean(m - 1, m - 2, -1);
  const fine: XZ[] = [], nrm: XZ[] = [];
  for (let i = 0; i + 1 < m; i++) {
    const [a, b] = [pts[i], pts[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), N = 40;
    for (let j = i ? 1 : 0; j <= N; j++) {
      const t = j / N, t2 = t * t, t3 = t2 * t;
      const h0 = 2 * t3 - 3 * t2 + 1, h1 = (t3 - 2 * t2 + t) * l, h2 = -2 * t3 + 3 * t2, h3 = (t3 - t2) * l;
      fine.push([h0 * a[0] + h1 * T[i][0] + h2 * b[0] + h3 * T[i + 1][0], h0 * a[1] + h1 * T[i][1] + h2 * b[1] + h3 * T[i + 1][1]]);
      const d0 = 6 * t2 - 6 * t, d1 = (3 * t2 - 4 * t + 1) * l, d3 = (3 * t2 - 2 * t) * l;
      const dx = d0 * (a[0] - b[0]) + d1 * T[i][0] + d3 * T[i + 1][0], dz = d0 * (a[1] - b[1]) + d1 * T[i][1] + d3 * T[i + 1][1], h = Math.hypot(dx, dz);
      nrm.push([-dz / h, dx / h]);
    }
  }
  const F = new Path(fine, nrm), out: XZ[] = [], on: XZ[] = [];
  for (let i = 0; i <= n; i++) { const q = F.at((F.len * i) / n); out.push([q.x, q.z]); on.push([q.nx, q.nz]); }
  return new Path(out, on);
}

export class Run {
  readonly b: MeshBuf; readonly p: Path; readonly Y: number; readonly lod: number; readonly close: boolean;
  constructor(b: MeshBuf, p: Path, Y: number, lod: number, close = false) { this.b = b; this.p = p; this.Y = Y; this.lod = lod; this.close = close; }
  use(s: Surf, tag = 0) { this.b.paint(s, tag); return this; }
  P(s: number, y: number, o = 0): P3 { return this.p.P(s, this.Y + y, o); }
  pen(s: number, o = 0) { return new Pen(this.b, this.p.edge(s, o), this.Y, this.lod, this.close); }

  strip(s0: number, s1: number, o0: number, y0: number, o1: number, y1: number, u = 0, v = y0, face = 1) {
    if (s1 - s0 < 1e-3) return;
    const b = this.b, L = this.p.span(s0, s1), dO = o1 - o0, dY = y1 - y0, l = Math.sqrt(dO * dO + dY * dY) || 1;
    const no = (dY / l) * face, ny = (-dO / l) * face, first = b.nv;
    for (const q of L) {
      b.v(q.x + q.nx * o0, this.Y + y0, q.z + q.nz * o0, q.nx * no, ny, q.nz * no, q.s - u, v);
      b.v(q.x + q.nx * o1, this.Y + y1, q.z + q.nz * o1, q.nx * no, ny, q.nz * no, q.s - u, v + l);
    }
    for (let i = 0; i + 1 < L.length; i++) { const a = first + i * 2; if (face > 0) b.q(a, a + 2, a + 3, a + 1); else b.q(a, a + 1, a + 3, a + 2); }
  }
  rect(s0: number, s1: number, y0: number, y1: number, o = 0) { if (y1 - y0 > 1e-3) this.strip(s0, s1, o, y0, o, y1); }
  deck(s0: number, s1: number, y: number, o0: number, o1: number, up = true) {
    if (up) this.strip(s0, s1, o1, y, o0, y, 0, o1); else this.strip(s0, s1, o0, y, o1, y, 0, o0);
  }
  end(s: number, sec: XZ[], k: number) {
    const q = this.p.at(s);
    this.b.faceTo(sec.map(([o, y]): P3 => [q.x + q.nx * o, this.Y + y, q.z + q.nz * o]), q.nz * k, 0, -q.nx * k);
  }
  mould(s0: number, s1: number, sec: XZ[], caps = true) {
    for (let i = 0; i + 1 < sec.length; i++) this.strip(s0, s1, sec[i][0], sec[i][1], sec[i + 1][0], sec[i + 1][1]);
    if (caps) { this.end(s0, sec, -1); this.end(s1, sec, 1); }
  }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (!(skip & SKIP.under)) this.deck(s0, s1, y0, o0, o1, false);
    this.rect(s0, s1, y0, y1, o1);
    if (!(skip & SKIP.top)) this.deck(s0, s1, y1, o0, o1);
    if ((skip & SKIP.ends) === SKIP.ends) return;
    const sec: XZ[] = [[o0, y0], [o1, y0], [o1, y1], [o0, y1]];
    if (!(skip & SKIP.left)) this.end(s0, sec, -1);
    if (!(skip & SKIP.right)) this.end(s1, sec, 1);
  }
  glass(g: Grid, s0: number, s1: number, y0: number, y1: number, o: number, a = s0, y = y0) {
    if (y1 - y0 < 1e-3) return;
    this.b.paint(g.wall, g.id, g.bw);
    this.strip(s0, s1, o, y0, o, y1, a, y0 - y);
  }
}

export function cap(r: Run, s: number, w: number, y0: number, y1: number, o0: number, o1: number) {
  const q = r.p.at(s), b = r.b, tx = q.nz, tz = -q.nx, i = b.nv, h = w / 2, f = h * 0.55, back = o1 - (o1 - o0) * 0.45;
  const sec = r.close ? [[-h, o0, -1], [-h, back, -0.7], [-f, o1, -0.2], [f, o1, 0.2], [h, back, 0.7], [h, o0, 1]] : [[-h, o1, -0.25], [h, o1, 0.25]];
  for (const [u, o, k] of sec) {
    const n = Math.sqrt(Math.max(0, 1 - k * k)), x = q.x + tx * u + q.nx * o, z = q.z + tz * u + q.nz * o, nx = tx * k + q.nx * n, nz = tz * k + q.nz * n;
    b.v(x, r.Y + y0, z, nx, 0, nz, u, y0); b.v(x, r.Y + y1, z, nx, 0, nz, u, y1);
  }
  for (let j = 0; j + 1 < sec.length; j++) { const a = i + 2 * j; b.q(a, a + 2, a + 3, a + 1); }
}

export function post(r: Run, s: number, w: number, y0: number, y1: number, o0: number, o1: number) {
  if (r.lod || (!r.close && w < 0.08)) { r.rect(s - w / 2, s + w / 2, y0, y1, o1); return; }
  r.pen(s).box(s - w / 2, s + w / 2, y0, y1, o0, o1, SKIP.caps);
}
