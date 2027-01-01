import { rgb, shade, type Mat, type Mesher } from '../mesher.ts';

export const STEEL = 0x9a9ea4, DARK = 0x74787e, DEEP = 0x44474c, IRON = 0x26272a, WHITE = 0xe4e2dc, CREAM = 0xe8dcc0, OAK = 0xb08450, WALNUT = 0x6e4a2e, KRAFT = 0xa87c4c;

export class Pen {
  M: Mesher; fine: boolean; seed: number;
  constructor(M: Mesher, fine: boolean, seed: number) { this.M = M; this.fine = fine; this.seed = seed; }
  r(i: number, j = 0) { const s = Math.sin(i * 12.9898 + j * 78.233 + this.seed * 37.719) * 43758.5453; return s - Math.floor(s); }
  of(l: readonly number[], i: number, j = 0) { return l[Math.floor(this.r(i, j) * l.length)]; }
  box(c: number, x: number, y: number, z: number, w: number, h: number, d: number, m: Mat = 'paint') { this.M.box(m, c, x, y, z, w, h, d, 'b'); }
  steel(x: number, y: number, z: number, w: number, h: number, d: number, c = STEEL) { this.M.box('metal', c, x, y, z, w, h, d, 'b'); }
  soft(c: number, x: number, y: number, z: number, w: number, h: number, d: number, r = 0.03, m: Mat = 'paint') {
    if (this.fine) this.M.soft(m, c, x, y, z, w, h, d, r); else this.M.box(m, c, x, y, z, w, h, d, 'b');
  }
  face(c: number, x: number, y: number, z: number, w: number, h: number, m: Mat = 'paint') { this.M.quad(m, c, [x + w / 2, y, z], [-w, 0, 0], [0, h, 0]); }
  top(c: number, x: number, y: number, z: number, w: number, d: number, m: Mat = 'paint') { this.M.quad(m, c, [x - w / 2, y, z + d / 2], [w, 0, 0], [0, 0, -d]); }
  cyl(c: number, x: number, y: number, z: number, r: number, h: number, r1 = r, m: Mat = 'paint', seg = 12) { this.M.cyl(m, c, x, y, z, r, h, r1, this.fine ? Math.max(seg, r > 0.1 ? 14 : 10) : Math.min(seg, 6)); }
  ball(c: number, x: number, y: number, z: number, rx: number, ry = rx, rz = rx, m: Mat = 'paint', seg = 10) { this.M.ball(m, c, x, y, z, rx, ry, rz, this.fine ? Math.max(seg, rx > 0.1 ? 12 : 8) : 6); }
  rod(c: number, a: [number, number, number], b: [number, number, number], t = 0.02, m: Mat = 'paint') { this.M.rod(m, c, a, b, t); }
  disc(c: number, x: number, y: number, z: number, r: number, m: Mat = 'paint', seg = 12) {
    const b = this.M.buf(m), C = rgb(c), o = b.n;
    this.M.vert(b, x, y, z, 0, 0, -1, 0, 0, C);
    for (let i = 0; i <= seg; i++) {
      const u = Math.cos((i / seg) * 2 * Math.PI) * r, v = Math.sin((i / seg) * 2 * Math.PI) * r;
      this.M.vert(b, x + u, y + v, z, 0, 0, -1, u, v, C);
      if (i) b.idx.push(o, o + i + 1, o + i);
    }
  }

  legs(w: number, d: number, top: number, inset = 0.06) { for (const i of [-1, 1]) for (const j of [-1, 1]) this.steel(i * (w / 2 - inset), 0, j * (d / 2 - inset), 0.04, top, 0.04, DARK); }
  base(w: number, d: number, top = 0.9, doors = Math.max(1, Math.round(w / 0.6)), body?: number) {
    this.legs(w, d, 0.15);
    const m: Mat = body === undefined ? 'metal' : 'gloss', c = body ?? STEEL, z = -d / 2;
    this.box(c, 0, 0.15, 0.02, w - 0.02, top - 0.19, d - 0.04, m);
    this.steel(0, top - 0.04, 0, w, 0.04, d);
    for (let i = 0; i < doors; i++) {
      const x = -w / 2 + ((i + 0.5) / doors) * w;
      this.face(body === undefined ? DEEP : shade(c, 0.7), x, 0.2, z + 0.037, w / doors - 0.06, top - 0.42, m);
      this.face(shade(c, body === undefined ? 0.92 : 1.04), x, 0.215, z + 0.034, w / doors - 0.09, top - 0.45, m);
      if (this.fine) this.steel(x, top - 0.3, z + 0.02, Math.min(0.3, w / doors - 0.15), 0.025, 0.03, DEEP);
      this.M.quad(m, shade(c, 0.82), [x - w / doors / 2 + 0.05, 0.22, d / 2 + 0.004], [w / doors - 0.1, 0, 0], [0, top - 0.46, 0]);
    }
  }
  table(w: number, d: number, top = 0.9) {
    this.legs(w, d, top - 0.04);
    this.steel(0, top - 0.04, 0, w, 0.04, d);
    this.steel(0, 0.2, 0, w - 0.08, 0.03, d - 0.1, DARK);
  }
  over(w: number, d: number, from: number, y: number, deep = 0.3) {
    const z = d / 2 - deep / 2;
    this.steel(0, y - 0.03, z, w, 0.03, deep);
    for (const s of [-1, 1]) this.steel(s * (w / 2 - 0.05), from, d / 2 - 0.04, 0.035, y - from, 0.035, DARK);
    return z;
  }

   
  pan(c: number, x: number, y: number, z: number, w = 0.3, d = 0.4, h = 0.08) {
    this.steel(x, y, z, w, h, d);
    this.box(c, x, y + h, z, w - 0.04, 0.012, d - 0.04);
    if (this.fine) for (let i = 0; i < 3; i++) this.ball(shade(c, i % 2 ? 0.8 : 1.15), x + (this.r(i, x * 9) - 0.5) * (w - 0.12), y + h + 0.01, z + (this.r(i, z * 7 + 3) - 0.5) * (d - 0.12), 0.04, 0.018, 0.04, 'paint', 6);
  }
  pot(x: number, y: number, z: number, r = 0.16, h = 0.26, fill?: number) {
    this.cyl(STEEL, x, y, z, r, h, r, 'metal', 12);
    if (fill !== undefined) this.cyl(fill, x, y + h, z, r - 0.015, 0.006, r - 0.015, 'gloss', 12);
    else { this.cyl(DARK, x, y + h, z, r, 0.03, r * 0.5, 'metal', 12); this.cyl(IRON, x, y + h + 0.03, z, 0.025, 0.025); }
    if (this.fine) for (const s of [-1, 1]) this.steel(x + s * (r + 0.02), y + h - 0.07, z, 0.05, 0.02, 0.1, DEEP);
  }
  can(c: number, x: number, y: number, z: number, r = 0.08, h = 0.18) {
    this.cyl(c, x, y, z, r, h, r, 'gloss', 8);
    if (this.fine) { this.cyl(CREAM, x, y + h * 0.35, z, r + 0.003, h * 0.3, r + 0.003, 'gloss', 8); this.cyl(STEEL, x, y + h, z, r * 0.9, 0.004, r * 0.9, 'metal', 8); }
  }
  bottle(c: number, x: number, y: number, z: number, h = 0.28, cap = 0xc83028, r = 0.04) {
    this.cyl(c, x, y, z, r, h * 0.62, r, 'gloss', 6);
    this.cyl(c, x, y + h * 0.62, z, r, h * 0.22, r * 0.4, 'gloss', 6);
    if (this.fine) this.cyl(cap, x, y + h * 0.84, z, r * 0.45, h * 0.16, r * 0.45, 'gloss', 6);
  }
  jar(c: number, x: number, y: number, z: number, r = 0.06, h = 0.16, lid = 0x2a5aa0) {
    this.cyl(c, x, y, z, r, h, r, 'gloss', 8);
    this.cyl(lid, x, y + h, z, r + 0.004, 0.025, r + 0.004, 'gloss', 8);
  }
  jug(c: number, x: number, y: number, z: number, cap = 0xc83028) {
    this.soft(c, x, y, z, 0.15, 0.24, 0.15, 0.03, 'gloss');
    this.cyl(cap, x - 0.02, y + 0.24, z, 0.025, 0.04, 0.025, 'gloss', 6);
    if (this.fine) this.face(0x3a6a3a, x, y + 0.07, z - 0.078, 0.1, 0.08);
  }
  sack(c: number, band: number, x: number, y: number, z: number, w = 0.6, h = 0.15, d = 0.4) {
    this.soft(c, x, y, z, w, h, d, 0.07);
    this.box(band, x, y + 0.01, z, w * 0.3, h - 0.005, d + 0.006);
  }
  crate(c: number, x: number, y: number, z: number, w = 0.5, d = 0.36, h = 0.18, slat = OAK) {
    this.box(shade(slat, 0.85), x, y, z, w, h, d);
    if (this.fine) this.face(shade(slat, 0.55), x, y + h * 0.45, z - d / 2 - 0.003, w, 0.02);
    this.top(shade(c, 0.7), x, y + h + 0.003, z, w - 0.04, d - 0.04);
    const nx = this.fine ? Math.max(2, Math.round(w / 0.13)) : 2, nz = this.fine ? Math.max(2, Math.round(d / 0.14)) : 1;
    for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) this.ball(shade(c, 0.9 + this.r(i, j + x) * 0.25), x + ((i + 0.5) / nx - 0.5) * (w - 0.04), y + h + 0.02, z + ((j + 0.5) / nz - 0.5) * (d - 0.04), (w - 0.04) / nx / 1.8, 0.05, (d - 0.04) / nz / 1.8, 'paint', 6);
  }
  plates(x: number, y: number, z: number, h = 0.16, c = WHITE, r = 0.13) {
    this.cyl(c, x, y, z, r, h, r, 'gloss', 10);
    if (this.fine) for (let k = 0.04; k < h; k += 0.05) this.cyl(shade(c, 0.8), x, y + k, z, r + 0.003, 0.008, r + 0.003, 'gloss', 10);
  }
  bowl(c: number, fill: number, x: number, y: number, z: number, r = 0.11, h = 0.08) {
    this.cyl(c, x, y, z, r * 0.55, h, r, 'gloss', 10);
    this.cyl(fill, x, y + h, z, r - 0.012, 0.005, r - 0.012, 'gloss', 10);
  }
  cup(c: number, x: number, y: number, z: number, h = 0.15, r = 0.045, lid?: number) {
    this.cyl(c, x, y, z, r * 0.75, h, r, 'gloss', 8);
    if (lid !== undefined) this.ball(lid, x, y + h, z, r, r * 0.6, r, 'gloss', 8);
  }
  board(x: number, y: number, z: number, w = 0.5, d = 0.34, c = OAK) { this.box(c, x, y, z, w, 0.03, d); }
}
