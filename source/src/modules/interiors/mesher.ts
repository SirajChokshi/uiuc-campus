import { block, face } from './ewperf/inbuild-mesh.ts';

export type Mat = CoreMat | `lib:${string}` | `weave:${string}`;
export type CoreMat = 'wood' | 'floor_wood' | 'floor_tile' | 'floor_carpet' | 'floor_terrazzo' | 'wall_paint' | 'ceiling_tile' | 'concrete' | 'brick' | 'stone'
  | 'paint' | 'fabric' | 'metal' | 'gloss' | 'glow' | 'glass' | 'sign' | 'sky';
type V = [number, number, number];
export type UV = [number, number, number, number];

const lut = new Map<number, V>();
const lin = (v: number) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
export function rgb(hex: number): V {
  let c = lut.get(hex);
  if (!c) lut.set(hex, (c = [lin((hex >> 16) & 255), lin((hex >> 8) & 255), lin(hex & 255)]));
  return c;
}
export const shade = (c: number, k: number) => {
  const f = (s: number) => Math.max(0, Math.min(255, Math.round(((c >> s) & 255) * k))) << s;
  return f(16) | f(8) | f(0);
};
const cross = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
const unit = (p: V, k = 1): V => { const l = Math.hypot(p[0], p[1], p[2]) || 1; return [(p[0] / l) * k, (p[1] / l) * k, (p[2] / l) * k]; };

export class Buf {
  pos: number[] = []; nor: number[] = []; uv: number[] = []; col: number[] = []; idx: number[] = [];
  get n() { return this.pos.length / 3; }
}

export class Mesher {
  bufs = new Map<Mat, Buf>();
  private x = 0; private y = 0; private z = 0; private c = 1; private s = 0;

  place(x = 0, y = 0, z = 0, yaw = 0) { this.x = x; this.y = y; this.z = z; this.c = Math.cos(yaw); this.s = Math.sin(yaw); return this; }
  buf(m: Mat) { let b = this.bufs.get(m); if (!b) this.bufs.set(m, (b = new Buf())); return b; }

  vert(b: Buf, x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, col: V, k = 1) {
    b.pos.push(this.x + x * this.c + z * this.s, this.y + y, this.z - x * this.s + z * this.c);
    b.nor.push(nx * this.c + nz * this.s, ny, -nx * this.s + nz * this.c);
    b.uv.push(u, v);
    b.col.push(col[0] * k, col[1] * k, col[2] * k);
    return b.n - 1;
  }
  quad(m: Mat, hex: number, p: V, e1: V, e2: V, uv?: UV, k = 1, k2 = k) {
    face(this.buf(m), m === 'wood', rgb(hex), this.x, this.y, this.z, this.c, this.s, p[0], p[1], p[2], e1[0], e1[1], e1[2], e2[0], e2[1], e2[2], uv, k, k2);
  }
  box(m: Mat, col: number, x: number, y: number, z: number, w: number, h: number, d: number, skip = '') {
    if (w <= 0.001 || h <= 0.001 || d <= 0.001) return;
    block(this.buf(m), m === 'wood', rgb(col), this.x, this.y, this.z, this.c, this.s, x - w / 2, x + w / 2, y, z - d / 2, z + d / 2, w, h, d, skip);
  }
  soft(m: Mat, col: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.04) {
    if (w <= 0.01 || h <= 0.01 || d <= 0.01) return;
    r = Math.min(r, w / 2.2, d / 2.2);
    const ry = Math.min(r, h / 2), b = this.buf(m), C = rgb(col), hw = w / 2 - r, hd = d / 2 - r, n0 = b.n;
    const rim: [number, number, number, number, number][] = [];
    for (let k = 0, run = 0; k <= 12; k++) {
      const q = Math.floor(k / 3) % 4, a = (Math.floor(k / 3) + (k % 3) / 2) * (Math.PI / 2), ca = Math.cos(a), sa = Math.sin(a);
      const cx = x + (q === 0 || q === 3 ? hw : -hw), cz = z + (q < 2 ? hd : -hd), p = rim[k - 1];
      if (p) run += Math.hypot(cx + ca * r - p[0] - p[2] * r, cz + sa * r - p[1] - p[3] * r);
      rim.push([cx, cz, ca, sa, run]);
    }
    for (const [yy, ins, up] of [[0, 0, 0], [h - ry, 0, 0.3], [h, r * 0.7, 0.95]]) for (const [cx, cz, ca, sa, run] of rim) {
      const f = Math.sqrt(1 - up * up);
      this.vert(b, cx + ca * (r - ins), y + yy, cz + sa * (r - ins), ca * f, up, sa * f, -run, yy, C);
    }
    for (let j = 0; j < 2; j++) for (let i = 0; i < 12; i++) { const a = n0 + j * 13 + i, c = a + 1; b.idx.push(a, a + 13, c, c, a + 13, c + 13); }
    const t0 = b.n, f = Math.sqrt(1 - 0.95 * 0.95);
    for (const [cx, cz, ca, sa] of rim.slice(0, 12)) {
      const px = cx + ca * r * 0.3, pz = cz + sa * r * 0.3, turn = m === 'wood' && w > d;
      this.vert(b, px, y + h, pz, ca * f, 0.95, sa * f, turn ? -pz : px, turn ? -px : -pz, C);
    }
    for (let i = 1; i < 11; i++) b.idx.push(t0, t0 + 1 + i, t0 + i);
  }
  cyl(m: Mat, col: number, x: number, y: number, z: number, r0: number, h: number, r1 = r0, seg = 10) {
    const b = this.buf(m), C = rgb(col), n0 = b.n, sl = (r0 - r1) / (h || 1), l = Math.hypot(1, sl);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
      this.vert(b, x + ca * r0, y, z + sa * r0, ca / l, sl / l, sa / l, a * r0, 0, C);
      this.vert(b, x + ca * r1, y + h, z + sa * r1, ca / l, sl / l, sa / l, a * r0, h, C);
      if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q - 1, q, q, q - 1, q + 1); }
    }
    const c0 = this.vert(b, x, y + h, z, 0, 1, 0, 0, 0, C);
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2, u = Math.cos(a) * r1, v = Math.sin(a) * r1;
      this.vert(b, x + u, y + h, z + v, 0, 1, 0, u, v, C);
      if (i) b.idx.push(c0, c0 + i + 1, c0 + i);
    }
  }
  rod(m: Mat, col: number, a: V, c: V, t = 0.03) {
    const d: V = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    if (Math.hypot(...d) < 1e-4) return;
    const n = unit(d), u = unit(cross(n, Math.abs(n[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0]), t), v = cross(u, n), neg = (p: V): V => [-p[0], -p[1], -p[2]];
    const o = (s: V, p: number, q: number): V => [s[0] + (u[0] * p + v[0] * q) / 2, s[1] + (u[1] * p + v[1] * q) / 2, s[2] + (u[2] * p + v[2] * q) / 2];
    this.quad(m, col, o(a, -1, 1), u, d);
    this.quad(m, col, o(a, 1, -1), neg(u), d);
    this.quad(m, col, o(a, 1, 1), neg(v), d);
    this.quad(m, col, o(a, -1, -1), v, d);
    this.quad(m, col, o(c, -1, -1), v, u);
  }
  ball(m: Mat, col: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, seg = 8) {
    const b = this.buf(m), C = rgb(col), n0 = b.n, rows = Math.max(3, seg >> 1);
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const th = (j / rows) * Math.PI, ph = (i / seg) * Math.PI * 2, nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      this.vert(b, x + nx * rx, y + ny * ry, z + nz * rz, nx, ny, nz, (i / seg) * 2 * Math.PI * rx, (j / rows) * Math.PI * ry, C);
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const p = n0 + j * (seg + 1) + i, q = p + seg + 1; b.idx.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  add(o: Mesher) {
    for (const [m, src] of o.bufs) {
      const b = this.buf(m), base = b.n, P = src.pos, N = src.nor, flat = m === 'glow' || m === 'glass';
      for (let i = 0; i < P.length; i += 3) {
        const y = this.y + P[i + 1], k = flat ? 1 : 0.6 + 0.4 * Math.min(1, Math.max(0, y) / 0.6) - (N[i + 1] < -0.5 ? 0.2 : 0);
        b.pos.push(this.x + P[i] * this.c + P[i + 2] * this.s, y, this.z - P[i] * this.s + P[i + 2] * this.c);
        b.nor.push(N[i] * this.c + N[i + 2] * this.s, N[i + 1], N[i + 2] * this.c - N[i] * this.s);
        b.col.push(src.col[i] * k, src.col[i + 1] * k, src.col[i + 2] * k);
      }
      for (const q of src.uv) b.uv.push(q);
      for (const i of src.idx) b.idx.push(base + i);
    }
  }
}
