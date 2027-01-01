import { Mesh } from '../mesh.ts';
import { L } from '../surfaces.ts';

export const KERB = 0, GUTTER = 1, TACTILE = 2, TACTILE_EDGE = 3;
export const POUR = 3;
export const TAG = -8192, BAND = 16;
export const PAN = 4;

export class KerbMesh extends Mesh {
  sinkV = 0;
  tone = 128;
  constructor(g: Mesh) {
    super(g.t);
    this.pos = g.pos; this.nor = g.nor; this.uv = g.uv; this.col = g.col; this.idx = g.idx;
  }
  kind(k: number, bias: number, tone = 1, p = 1) { this.layer = L.concrete; this.bias = bias; this.sinkV = TAG + k * BAND; this.tone = tone * 128; this.param(p); return this; }
  param(p: number) { this.c = [this.tone, this.tone, this.tone * (1 - 0.25 * (1 - p))]; }
  plain(layer: number, bias: number, tone = 1) { this.sinkV = 0; return this.use(layer, 0xffffff, tone, bias); }
  override v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, w: number) { return super.v(x, y, z, nx, ny, nz, u, w + this.sinkV); }

  tri(a: number, b: number, c: number) {
    const p = this.pos, n = this.nor, A = a * 3, B = b * 3, C = c * 3;
    const ux = p[B] - p[A], uy = p[B + 1] - p[A + 1], uz = p[B + 2] - p[A + 2], vx = p[C] - p[A], vy = p[C + 1] - p[A + 1], vz = p[C + 2] - p[A + 2];
    const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
    if (x * x + y * y + z * z < 1e-12) return;
    const d = x * (n[A] + n[B] + n[C]) + y * (n[A + 1] + n[B + 1] + n[C + 1]) + z * (n[A + 2] + n[B + 2] + n[C + 2]);
    if (d >= 0) this.idx.push(a, b, c); else this.idx.push(a, c, b);
  }
  quadF(a: number, b: number, c: number, d: number) { this.tri(a, b, c); this.tri(a, c, d); }

  skirt(a: number[], b: number[], drop: number, nx: number, nz: number, ua = 0) {
    const l = Math.hypot(b[0] - a[0], b[2] - a[2]);
    const i = this.v(a[0], a[1], a[2], nx, 0, nz, ua, 0);
    this.v(b[0], b[1], b[2], nx, 0, nz, ua + l, 0);
    this.v(b[0], b[1] - drop, b[2], nx, 0, nz, ua + l, drop);
    this.v(a[0], a[1] - drop, a[2], nx, 0, nz, ua, drop);
    this.quadF(i, i + 1, i + 2, i + 3);
  }

  sheet(pts: number[][], w: number) {
    const rows = pts.length / w, put = (p: number[], n: number[]) => this.v(p[0], p[1], p[2], n[0], n[1], n[2], p[3], p[4]);
    for (let i = 0; i < rows - 1; i++) for (let j = 0; j < w - 1; j++) {
      const k = i * w + j, A = pts[k], B = pts[k + 1], C = pts[k + w + 1], D = pts[k + w];
      for (const [a, b, c] of [[A, B, C], [A, C, D]]) {
        const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
        const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx, l = Math.hypot(x, y, z);
        if (l < 1e-7) continue;
        const s = (y < 0 ? -1 : 1) / l, n = [x * s, y * s, z * s];
        this.tri(put(a, n), put(b, n), put(c, n));
      }
    }
  }
}
