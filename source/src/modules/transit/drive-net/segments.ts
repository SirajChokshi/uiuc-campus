
interface Poly { xs: Float64Array; zs: Float64Array; ss: Float64Array }
export interface Near<E> { e: E; t: number; d: number; dot: number }

const CELL = 16, MOST_CELLS = 4e6;

export class Segments<E extends { line: Poly; pen: number }> {
  private edges: E[];
  private reach: number;
  private size = CELL;
  private f: Float64Array;
  private of: Int32Array;
  private start: Int32Array; private list: Int32Array;
  private i0 = 0; private j0 = 0; private w = 0; private h = 0;
  private found: Int32Array;
  private fd: Float64Array;
  private ft: Float64Array;

  constructor(edges: E[], reach: number) {
    this.edges = edges; this.reach = reach;
    let n = 0, x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const { line: L } of edges) for (let k = 0; k < L.xs.length; k++) {
      if (k < L.xs.length - 1 && !(L.ss[k + 1] - L.ss[k] < 1e-6)) n++;
      const x = L.xs[k], z = L.zs[k];
      if (x < x0) x0 = x; if (x > x1) x1 = x; if (z < z0) z0 = z; if (z > z1) z1 = z;
    }
    const f = (this.f = new Float64Array(n * 6)), of = (this.of = new Int32Array(n));
    let C = CELL;
    if (n) {
      while (((x1 - x0) / C + 2) * ((z1 - z0) / C + 2) > MOST_CELLS) C *= 2;
      this.size = C;
      this.i0 = Math.floor(x0 / C); this.j0 = Math.floor(z0 / C);
      this.w = Math.floor(x1 / C) - this.i0 + 1; this.h = Math.floor(z1 / C) - this.j0 + 1;
    }
    const start = (this.start = new Int32Array(this.w * this.h + 1)), box = new Int32Array(n * 4), H = this.h;
    let m = 0;
    for (let q = 0; q < edges.length; q++) {
      const { xs, zs, ss } = edges[q].line;
      for (let k = 0; k < xs.length - 1; k++) {
        const len = ss[k + 1] - ss[k];
        if (len < 1e-6) continue;
        const ax = xs[k], az = zs[k], bx = xs[k + 1], bz = zs[k + 1], o = m * 6;
        f[o] = ax; f[o + 1] = az; f[o + 2] = (bx - ax) / len; f[o + 3] = (bz - az) / len; f[o + 4] = len; f[o + 5] = ss[k];
        of[m] = q;
        const a = Math.floor(Math.min(ax, bx) / C) - this.i0, b = Math.floor(Math.max(ax, bx) / C) - this.i0;
        const c = Math.floor(Math.min(az, bz) / C) - this.j0, d = Math.floor(Math.max(az, bz) / C) - this.j0;
        box[m * 4] = a; box[m * 4 + 1] = b; box[m * 4 + 2] = c; box[m * 4 + 3] = d;
        for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) start[i * H + j + 1]++;
        m++;
      }
    }
    for (let i = 1; i < start.length; i++) start[i] += start[i - 1];
    const list = (this.list = new Int32Array(start[start.length - 1])), fill = start.slice();
    for (m = 0; m < n; m++) for (let i = box[m * 4]; i <= box[m * 4 + 1]; i++) for (let j = box[m * 4 + 2]; j <= box[m * 4 + 3]; j++) list[fill[i * H + j]++] = m;
    this.found = new Int32Array(256); this.fd = new Float64Array(256); this.ft = new Float64Array(256);
  }

  near(x: number, z: number, dx: number, dz: number, most: number): Near<E>[] {
    const R = this.reach, f = this.f, C = this.size, r2 = (R + 1e-6) * (R + 1e-6);
    if (!this.w) return [];
    const a = Math.max(0, Math.floor((x - R) / C) - this.i0), b = Math.min(this.w - 1, Math.floor((x + R) / C) - this.i0);
    const c = Math.max(0, Math.floor((z - R) / C) - this.j0), d = Math.min(this.h - 1, Math.floor((z + R) / C) - this.j0);
    let n = 0;
    for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) {
      const cell = i * this.h + j;
      for (let m = this.start[cell], e = this.start[cell + 1]; m < e; m++) {
        const k = this.list[m], o = k * 6, ux = f[o + 2], uz = f[o + 3];
        if (ux * dx + uz * dz < 0.2) continue;
        const rx = x - f[o], rz = z - f[o + 1], len = f[o + 4];
        let t = rx * ux + rz * uz;
        t = t < 0 ? 0 : t > len ? len : t;
        const ex = rx - ux * t, ez = rz - uz * t;
        if (ex * ex + ez * ez > r2) continue;
        const dist = Math.hypot(ex, ez);
        if (dist > R) continue;
        const q = this.of[k], K = this.found, D = this.fd, T = this.ft;
        let at = n - 1;
        while (at >= 0 && this.of[K[at]] > q) at--;
        if (at >= 0 && this.of[K[at]] === q) {
          if (dist < D[at] || (dist === D[at] && k < K[at])) { K[at] = k; D[at] = dist; T[at] = t; }
          continue;
        }
        if (n === K.length) {
          const K2 = new Int32Array(n * 2), D2 = new Float64Array(n * 2), T2 = new Float64Array(n * 2);
          K2.set(K); D2.set(D); T2.set(T); this.found = K2; this.fd = D2; this.ft = T2;
        }
        const K3 = this.found, D3 = this.fd, T3 = this.ft;
        for (let u = n; u > at + 1; u--) { K3[u] = K3[u - 1]; D3[u] = D3[u - 1]; T3[u] = T3[u - 1]; }
        K3[at + 1] = k; D3[at + 1] = dist; T3[at + 1] = t; n++;
      }
    }
    const out: Near<E>[] = [];
    for (let m = 0; m < n; m++) {
      const k = this.found[m], o = k * 6, e = this.edges[this.of[k]], dist = this.fd[m], rank = dist + e.pen;
      let at = out.length;
      while (at > 0 && out[at - 1].d + out[at - 1].e.pen - rank > 0) at--;
      if (at >= most) continue;
      if (out.length === most) out.pop();
      out.splice(at, 0, { e, t: f[o + 5] + this.ft[m], d: dist, dot: f[o + 2] * dx + f[o + 3] * dz });
    }
    return out;
  }
}
