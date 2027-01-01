import { Mesher, rgb, type Mat, type UV } from '../mesher.ts';
import { GLOW_MAT, GOODS_MAT, cell, part } from './stock-atlas.ts';

export type V = [number, number, number];
export const WHITE = 0xffffff, INK = 0x26272b, STEEL = 0xb4b8bc;

export const mixc = (a: number, b: number, t: number) => [16, 8, 0].reduce((o, s) => o | (Math.round(((a >> s) & 255) * (1 - t) + ((b >> s) & 255) * t) << s), 0);
export function mute(c: number, t = 0.35) {
  const l = Math.round(((c >> 16) & 255) * 0.3 + ((c >> 8) & 255) * 0.59 + (c & 255) * 0.11), g = Math.round(40 + l * 0.75);
  return mixc(c, (g << 16) | (g << 8) | g, t);
}
export const isWood = (c: number): boolean => { const r = (c >> 16) & 255, g = (c >> 8) & 255, b = c & 255; return r - b > 30 && r > g && g > b && r < 235; };

export class Pen {
  M: Mesher; fine: boolean; seed: number;
  most = 14;
  cheap = false;
  private ox = 0; private oz = 0; private turn = 0;
  constructor(M: Mesher, fine: boolean, seed: number) { this.M = M; this.fine = fine; this.seed = seed; }
  r(i: number, j = 0) { const s = Math.sin(i * 12.9898 + j * 78.233 + this.seed * 37.719) * 43758.5453; return s - Math.floor(s); }
  n(i: number, j = 0) { return Math.floor(this.r(i, j) * 997); }
  of<T>(l: readonly T[], i: number, j = 0) { return l[Math.floor(this.r(i, j) * l.length)]; }

  side(q = 0) { this.ox = this.oz = 0; this.turn = (q * Math.PI) / 2; this.M.place(0, 0, 0, this.turn); return this; }
  sub(x: number, z: number, yaw: number, f: () => void) {
    const c = Math.cos(this.turn), s = Math.sin(this.turn);
    this.M.place(this.ox + x * c + z * s, 0, this.oz - x * s + z * c, this.turn + yaw);
    f();
    this.M.place(this.ox, 0, this.oz, this.turn);
  }

  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint') { this.M.box(m, c, x, y, z, w, h, d, y < 0.01 ? 'b' : ''); }
  wood(c: number, x: number, y: number, z: number, w: number, h: number, d: number) { this.box(c, x, y, z, w, h, d, isWood(c) ? 'wood' : 'paint'); }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, r1 = r, n = 10, m: Mat = 'paint') { this.M.cyl(m, c, x, y, z, r, h, r1, this.fine ? n : Math.min(n, 6)); }
  ball(c: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, m: Mat = 'paint', n = 10) { this.M.ball(m, c, x, y, z, rx, ry, rz, this.fine ? n : 6); }
  rod(c: number, a: V, b: V, t = 0.03, m: Mat = 'metal') { this.M.rod(m, c, a, b, t); }
  plain(c: number, x: number, y: number, z: number, w: number, h: number, m: Mat = 'paint') { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]); }

  pic(uv: UV, x: number, y: number, z: number, w: number, h: number, c = WHITE, m: Mat = GOODS_MAT, k = 0.82, k2 = 1) { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0], uv, k, k2); }
  glow(uv: UV, x: number, y: number, z: number, w: number, h: number, k = 0.8) { this.pic(uv, x, y, z, w, h, WHITE, GLOW_MAT, k, k); }
  flat(uv: UV, x: number, y: number, z: number, w: number, d: number, c = WHITE, m: Mat = GOODS_MAT) { this.M.quad(m, c, [x + w / 2, y, z - d / 2], [-w, 0, 0], [0, 0, d], uv); }
  lean(uv: UV, x: number, y: number, z: number, w: number, h: number, lean: number, c = WHITE, m: Mat = GOODS_MAT) { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, lean], uv, 0.85, 1); }
  cross(uv: UV, x: number, y: number, z: number, w: number, h: number, a = 0, n = 2, c = WHITE) {
    for (let i = 0; i < n; i++) { const t = a + (i * Math.PI) / n, dx = Math.cos(t) * w, dz = Math.sin(t) * w; this.M.quad(GOODS_MAT, c, [x - dx / 2, y, z - dz / 2], [dx, 0, dz], [0, h, 0], uv, 0.7, 1); }
  }

  pack(uv: UV, x: number, y: number, z: number, w: number, h: number, d: number, o: { back?: boolean; c?: number; lid?: UV } = {}) {
    const c = o.c ?? WHITE, X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, M = this.M;
    this.pic(uv, x, y, Z0, w, h, c);
    M.quad(GOODS_MAT, c, [X1, y + h, Z0], [-w, 0, 0], [0, 0, d], o.lid ?? part(uv, 0.1, 0.93, 0.9, 0.97));
    if (!this.fine) return;
    M.quad(GOODS_MAT, c, [X1, y, Z1], [0, 0, -d], [0, h, 0], part(uv, 0.04, 0, 0.1, 1), 0.6, 0.75);
    M.quad(GOODS_MAT, c, [X0, y, Z0], [0, 0, d], [0, h, 0], part(uv, 0.9, 0, 0.96, 1), 0.6, 0.75);
    if (o.back) M.quad(GOODS_MAT, c, [X0, y, Z1], [w, 0, 0], [0, h, 0], uv, 0.8, 1);
  }
  facing(uv: UV, x: number, y: number, z: number, w: number, h: number, d: number, n: number, c = WHITE) {
    const s = w / n, X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, M = this.M;
    for (let i = 0; i < n; i++) this.pic(uv, X0 + (i + 0.5) * s, y, Z0, s, h, c);
    M.quad(GOODS_MAT, c, [X1, y + h, Z0], [-w, 0, 0], [0, 0, d], part(uv, 0.1, 0.93, 0.9, 0.97), 0.9, 0.6);
    const deep = this.fine ? Math.max(1, Math.min(3, Math.round(d / s))) : 1, q = d / deep, edge = part(uv, 0.1, 0, 0.6, 1);
    for (let i = 0; i < deep; i++) {
      M.quad(GOODS_MAT, c, [X1, y, Z1 - i * q], [0, 0, -q], [0, h, 0], edge, 0.55, 0.7);
      M.quad(GOODS_MAT, c, [X0, y, Z0 + i * q], [0, 0, q], [0, h, 0], edge, 0.55, 0.7);
    }
  }
  tray(uv: UV, x: number, y: number, z: number, w: number, h: number, d: number, c = WHITE) {
    this.flat(uv, x, y + h, z, w, d, c);
    const e = part(uv, 0.01, 0.2, 0.03, 0.8), X0 = x - w / 2, X1 = x + w / 2, Z0 = z - d / 2, Z1 = z + d / 2, up: V = [0, h, 0], M = this.M;
    M.quad(GOODS_MAT, c, [X1, y, Z0], [-w, 0, 0], up, e, 0.7); M.quad(GOODS_MAT, c, [X0, y, Z1], [w, 0, 0], up, e, 0.7);
    M.quad(GOODS_MAT, c, [X1, y, Z1], [0, 0, -d], up, e, 0.6); M.quad(GOODS_MAT, c, [X0, y, Z0], [0, 0, d], up, e, 0.6);
  }

  lathe(c: number, x: number, y: number, z: number, prof: readonly (readonly [number, number])[], o: { n?: number; m?: Mat; uv?: UV; sz?: number; cap?: boolean; k?: number; mid?: number; top?: UV } = {}) {
    const n = this.fine ? Math.min(o.n ?? 10, this.most) : Math.min(o.n ?? 6, 6), m = o.uv ? GOODS_MAT : o.m ?? 'gloss', b = this.M.buf(m), C = rgb(c), n0 = b.n, sz = o.sz ?? 1, L = prof.length;
    const uv = o.uv, y0 = prof[0][1], span = prof[L - 1][1] - y0 || 1;
    for (let j = 0; j < L; j++) {
      const [r, h] = prof[j], p = prof[Math.max(0, j - 1)], q = prof[Math.min(L - 1, j + 1)], dr = q[0] - p[0], dh = q[1] - p[1], l = Math.hypot(dr, dh) || 1;
      for (let i = 0; i <= n; i++) {
        const a = (o.mid === undefined ? Math.PI / 2 : -Math.PI / 2 + o.mid * Math.PI * 2) - (i / n) * Math.PI * 2, ca = Math.cos(a), sa = Math.sin(a);
        const u = uv ? uv[0] + ((uv[2] - uv[0]) * i) / n : (i / n) * 6.28 * r, v = uv ? uv[1] + ((uv[3] - uv[1]) * (h - y0)) / span : h;
        this.M.vert(b, x + ca * r, y + h, z + sa * r * sz, (ca * dh) / l, -dr / l, (sa * dh) / l, u, v, C, (o.k ?? 1) * (0.8 + (0.2 * j) / Math.max(1, L - 1)));
      }
    }
    for (let j = 0; j < L - 1; j++) for (let i = 0; i < n; i++) { const p = n0 + j * (n + 1) + i, q = p + n + 1; b.idx.push(p, p + 1, q, p + 1, q + 1, q); }
    if (o.top) this.lid(x, y + prof[L - 1][1], z, prof[L - 1][0], n, o.top);
    else if (o.cap) this.disc(c, x, y + prof[L - 1][1], z, prof[L - 1][0], n, o.uv ? 'paint' : m, sz);
  }
  disc(c: number, x: number, y: number, z: number, r: number, n = 10, m: Mat = 'paint', sz = 1) {
    const b = this.M.buf(m), C = rgb(c), o = this.M.vert(b, x, y, z, 0, 1, 0, 0, 0, C);
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2; this.M.vert(b, x + Math.cos(a) * r, y, z + Math.sin(a) * r * sz, 0, 1, 0, 0, 0, C); if (i) b.idx.push(o, o + i + 1, o + i); }
  }
  lid(x: number, y: number, z: number, r: number, n: number, uv: UV) {
    const b = this.M.buf(GOODS_MAT), C = rgb(WHITE), cu = (uv[0] + uv[2]) / 2, cv = (uv[1] + uv[3]) / 2, o = this.M.vert(b, x, y, z, 0, 1, 0, cu, cv, C);
    for (let i = 0; i <= n; i++) { const a = (i / n) * Math.PI * 2, s = Math.sin(a), c = Math.cos(a); this.M.vert(b, x + c * r, y, z + s * r, 0, 1, 0, cu + (c * (uv[2] - uv[0])) / 2, cv + (s * (uv[3] - uv[1])) / 2, C); if (i) b.idx.push(o, o + i + 1, o + i); }
  }
  lump(c: number, x: number, y: number, z: number, rx: number, ry: number, rz: number, uv?: UV, n = 8) {
    const b = this.M.buf(uv ? GOODS_MAT : 'paint'), C = rgb(c), n0 = b.n, seg = this.fine ? n : 6, rows = this.fine && n > 6 ? 4 : 3, U = uv ?? [0, 0, 1, 1];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) {
      const th = (j / rows) * Math.PI, ph = (i / seg) * Math.PI * 2, nx = Math.sin(th) * Math.cos(ph), ny = Math.cos(th), nz = Math.sin(th) * Math.sin(ph);
      this.M.vert(b, x + nx * rx, y + ny * ry, z + nz * rz, nx, ny, nz, U[0] + ((U[2] - U[0]) * i) / seg, U[3] - ((U[3] - U[1]) * j) / rows, C, 0.75 + 0.25 * (ny * 0.5 + 0.5));
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const p = n0 + j * (seg + 1) + i, q = p + seg + 1; b.idx.push(p, p + 1, q, q, p + 1, q + 1); }
  }
  tube(c: number, a: V, e: V, r: number, m: Mat = 'metal', n = 6, r1 = r) {
    const d: V = [e[0] - a[0], e[1] - a[1], e[2] - a[2]], L = Math.hypot(...d);
    if (L < 1e-4) return;
    const D: V = [d[0] / L, d[1] / L, d[2] / L], ref: V = Math.abs(D[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
    const cr = (p: V, q: V): V => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]];
    let U = cr(D, ref); const ul = Math.hypot(...U); U = [U[0] / ul, U[1] / ul, U[2] / ul];
    const W = cr(D, U), b = this.M.buf(m), C = rgb(c), n0 = b.n;
    for (let i = 0; i <= n; i++) {
      const t = (i / n) * Math.PI * 2, ca = Math.cos(t), sa = Math.sin(t), N: V = [U[0] * ca + W[0] * sa, U[1] * ca + W[1] * sa, U[2] * ca + W[2] * sa];
      this.M.vert(b, a[0] + N[0] * r, a[1] + N[1] * r, a[2] + N[2] * r, ...N, 0, 0, C);
      this.M.vert(b, e[0] + N[0] * r1, e[1] + N[1] * r1, e[2] + N[2] * r1, ...N, 0, 0, C);
      if (i) { const q = n0 + i * 2; b.idx.push(q - 2, q, q - 1, q, q + 1, q - 1); }
    }
  }
  tags(w: number, y: number, z: number, i = 0) {
    if (!this.fine) return;
    const n = Math.max(1, Math.round(w / 1.2)), s = w / n;
    for (let k = 0; k < n; k++) this.pic(cell('tags', i + k), -w / 2 + (k + 0.5) * s, y - 0.035, z, s, 0.04, WHITE, GOODS_MAT, 1, 1);
  }
}
