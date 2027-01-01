import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';
import type { Cell, Sheet } from './swap-goods-art.ts';

export type V = [number, number, number];
export const rnd = (i: number) => { let h = Math.imul(i + 17, 0x9e3779b1); h = Math.imul(h ^ (h >>> 15), 0x85ebca6b); h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

const FLAT: Partial<Record<Cell, number>> = {
  white: 0xdcd8cc, white2: 0xe2e4e2, case3: 0xc8c8c4, wrap: 0xb8a48c, wrap2: 0x9aa4b0, archive: 0xcfc8b8, tote: 0xe8e8e8, sack: 0xc8c0a4, sack2: 0xd8c8c0,
  books: 0x5a4a40, pcb: 0x1e6a40, plan: 0xe0e4ea, paper: 0xf0eee6, mat: 0x2f6a58, screen: 0x183024, gauge: 0xc8c6bc, keys: 0x707478, grain: 0xc8a478,
  pallet: 0x8a6e4e, open: 0x55595e, unit: 0x9a9ea0, film: 0xc8ced4, hazard: 0xc8b8b0, inside: 0x8a7a64, edge: 0xc8c0a4, edge2: 0xd8c8c0, laptop: 0x2a3444, hard: 0xd0d0d0, monitor: 0x3a4656,
};

export const edgeOf = (c: Cell): Cell => (c === 'sack' ? 'edge' : c === 'sack2' ? 'edge2' : 'edge3');

export class Pen {
  M: Mesher; fine: boolean; sheet: Sheet;
  private k: number; private ox = 0; private oz = 0; private yaw = 0;
  constructor(M: Mesher, fine: boolean, sheet: Sheet, seed: number) { this.M = M; this.fine = fine; this.sheet = sheet; this.k = seed * 7919; }
  r() { return rnd(this.k++); }
  in(a: number, b: number) { return a + (b - a) * this.r(); }
  of<T>(l: readonly T[]): T { return l[Math.floor(this.r() * l.length)]; }

  at(x: number, z: number, yaw: number, f: () => void) {
    const { ox, oz, yaw: y0 } = this, c = Math.cos(y0), s = Math.sin(y0);
    this.ox = ox + x * c + z * s; this.oz = oz - x * s + z * c; this.yaw = y0 + yaw;
    this.M.place(this.ox, 0, this.oz, this.yaw);
    f();
    this.ox = ox; this.oz = oz; this.yaw = y0;
    this.M.place(ox, 0, oz, y0);
  }

  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint', skip = 'b') { this.M.box(m, c, x, y, z, w, h, d, skip); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.02, m: Mat = 'paint') {
    if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, r); else this.M.box(m, c, x, y, z, w, h, d, 'b');
  }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, r1 = r, n = 10, m: Mat = 'paint') { this.M.cyl(m, c, x, y, z, r, h, r1, this.fine ? n : Math.min(n, 6)); }
  rod(c: number, a: V, b: V, t = 0.02, m: Mat = 'paint') { this.M.rod(m, c, a, b, t); }
  ball(c: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, n = 8, m: Mat = 'paint') { this.M.ball(m, c, x, y, z, rx, ry, rz, this.fine ? n : 6); }

  pic(cell: Cell, p: V, e1: V, e2: V, c = 0xffffff, k = 1, k2 = k) {
    const uv = this.sheet(cell);
    if (uv) this.M.quad('sign', c, p, e1, e2, uv, k, k2);
    else this.M.quad('paint', c === 0xffffff ? FLAT[cell] ?? 0xb08a5c : c, p, e1, e2, undefined, k, k2);
  }
  front(cell: Cell, x: number, y: number, z: number, w: number, h: number, c?: number, k = 0.85) { this.pic(cell, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], c, k, 1); }
  top(cell: Cell, x: number, y: number, z: number, w: number, d: number, c?: number, k = 1) { this.pic(cell, [x + w / 2, y, z - d / 2], [-w, 0, 0], [0, 0, d], c, k); }

  sides(face: Cell | Cell[], x: number, y: number, z: number, w: number, h: number, d: number, nx = 1, ny = 1, nz = 1, c = 0xffffff, back = true, k = 0.8) {
    const pick = () => (typeof face === 'string' ? face : this.of(face));
    const X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, sw = w / nx, sh = h / ny, sd = d / nz, up: V = [0, sh, 0];
    for (let j = 0; j < ny; j++) {
      const Y = y + j * sh, lo = k + ((1 - k) * j) / ny, hi = k + ((1 - k) * (j + 1)) / ny;
      for (let i = 0; i < nx; i++) {
        this.pic(pick(), [X1 - i * sw, Y, Z0], [-sw, 0, 0], up, c, lo, hi);
        if (back) this.pic(pick(), [X0 + i * sw, Y, Z1], [sw, 0, 0], up, c, lo * 0.9, hi * 0.9);
      }
      for (let i = 0; i < nz; i++) {
        this.pic(pick(), [X1, Y, Z1 - i * sd], [0, 0, -sd], up, c, lo * 0.92, hi * 0.92);
        this.pic(pick(), [X0, Y, Z0 + i * sd], [0, 0, sd], up, c, lo * 0.92, hi * 0.92);
      }
    }
  }
  pack(cell: Cell, x: number, y: number, z: number, w: number, h: number, d: number, lid: Cell = 'lid', c = 0xffffff) {
    this.sides(cell, x, y, z, w, h, d, 1, 1, 1, c);
    this.top(lid, x, y + h, z, w, d, c);
  }

  roll(c: number, x: number, y: number, z: number, r: number, len: number, n = 10, end = shade(c, 0.85), m: Mat = 'paint') {
    if (!this.fine) n = Math.min(n, 6);
    const M = this.M, b = M.buf(m), C = rgb(c), n0 = b.n, P = (i: number) => [Math.cos((i / n) * Math.PI * 2), Math.sin((i / n) * Math.PI * 2)];
    for (let i = 0; i <= n; i++) {
      const [u, v] = P(i);
      M.vert(b, x - len / 2, y + u * r, z + v * r, 0, u, v, i / n, 0, C);
      M.vert(b, x + len / 2, y + u * r, z + v * r, 0, u, v, i / n, len, C);
      if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q, q + 1, q - 1); }
    }
    const K = rgb(end);
    for (const s of [-1, 1]) {
      const e = x + s * (len / 2), c0 = M.vert(b, e, y, z, s, 0, 0, 0, 0, K);
      for (let i = 0; i <= n; i++) { const [u, v] = P(s * i); M.vert(b, e, y + u * r, z + v * r, s, 0, 0, u * r, v * r, K); if (i) b.idx.push(c0, c0 + i, c0 + i + 1); }
    }
  }

  bulge(cell: Cell, p: V, e: V, h: number, out = 0.025) {
    const uv = this.sheet(cell);
    if (!uv) { this.pic(cell, p, e, [0, h, 0]); return; }
    const l = Math.hypot(e[0], e[2]), nx = -e[2] / l, nz = e[0] / l, b = this.M.buf('sign'), C = rgb(0xffffff), n0 = b.n, G = 2;
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const u = i / G, v = j / G, k = Math.sin(u * Math.PI) * Math.sin(v * Math.PI), o = k * out - 0.005, s = (u - 0.5) * 1.2;
      this.M.vert(b, p[0] + e[0] * u + nx * o, p[1] + v * h, p[2] + e[2] * u + nz * o, nx + (e[0] / l) * s, (v - 0.5) * 1.1, nz + (e[2] / l) * s, uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, C, 0.85 + 0.15 * k);
    }
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const a = n0 + j * (G + 1) + i, c = a + G + 1; b.idx.push(a, a + 1, c, a + 1, c + 1, c); }
  }

  sack(cell: Cell, x: number, y: number, z: number, w: number, h: number, d: number, c = 0xffffff) {
    const uv = this.sheet(cell), side = edgeOf(cell);
    if (!uv || !this.fine) { this.pack(side, x, y, z, w, h, d, cell, c); return; }
    const b = this.M.buf('sign'), C = rgb(c), n0 = b.n, G = 4;
    for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) {
      const u = i / G, v = j / G, a = u * 2 - 1, e = v * 2 - 1;
      const bulge = Math.sqrt(Math.max(0, (1 - a ** 4) * (1 - e ** 4)));
      this.M.vert(b, x - a * w / 2, y + h * (0.45 + 0.55 * bulge), z + e * d / 2, -a * 0.7, 0.75, e * 0.7, uv[0] + (uv[2] - uv[0]) * u, uv[1] + (uv[3] - uv[1]) * v, C, 0.75 + 0.25 * bulge);
    }
    for (let j = 0; j < G; j++) for (let i = 0; i < G; i++) { const p = n0 + j * (G + 1) + i, q = p + G + 1; b.idx.push(p, p + 1, q, p + 1, q + 1, q); }
    this.sides(side, x, y, z, w, h * 0.45, d, 1, 1, 1, shade(c, 0.9), true, 0.8);
  }
}
