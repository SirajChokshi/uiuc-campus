import { lerp } from '../../util.ts';
import { catenary, capOf, type Kit } from '../kit.ts';
import type { Sink } from '../types.ts';
import { GAUGE, PLATE, SECTION } from './dims.ts';
import { letter } from './letters.ts';

const GALV = 0xa9adb0, BLACK = 0x1c1c1d, WHITE = 0xeeeee8, YELLOW = 0xd8a520, RED = 0xb01c14;
const ASPECT = { red: 0xff2410, amber: 0xffa010, green: 0x18ff70 };
export type Aspect = keyof typeof ASPECT;

export class Rig {
  k: Kit; f: Kit; q: number; wear: number;
  private c: number; private s: number;
  constructor(o: Sink, x: number, y: number, z: number, yaw: number, wear = 0.15, tall = false) {
    this.q = o.lod ? 0 : o.near ? 2 : 1; this.wear = wear;
    this.k = (tall ? o.big : o.mid).frame(x, y, z, yaw);
    this.f = o.near ? o.fine(x, z).frame(x, y, z, yaw) : this.k;
    this.c = Math.cos(yaw); this.s = Math.sin(yaw);
  }
  end() { this.k.frame(0, 0, 0, 0); this.f.frame(0, 0, 0, 0); }
  n(x: number, y: number, z: number) { return [x * this.c + z * this.s, y, -x * this.s + z * this.c]; }
  P(x: number, y: number, z: number) { return this.k.P(x, y, z); }
  paint(col: number, layer = 'painted', m = 1, wear = this.wear) { this.k.paint(layer, col, m, wear); if (this.f !== this.k) this.f.paint(layer, col, m, wear); return this; }
  box(x: number, y: number, z: number, w: number, h: number, d: number, r = 0.015, fine = false) {
    if (fine && this.q < 2) return;
    const k = fine ? this.f : this.k;
    if (this.q === 2 && r > 0 && Math.min(w, h, d) > r * 3) k.bevel(x, y, z, w, h, d, r, y > 0.3); else k.box(x, y, z, w, h, d, y > 0.5);
  }
  post(x: number, y: number, z: number, r: number, h: number, r1 = r, seg = 10) { this.k.cyl(x, y, z, r, r1, h, this.q === 2 ? seg : this.q ? 6 : 4, this.q > 0); }
  rod(a: number[], b: number[], r: number, seg = 6, fine = false) {
    if (fine && this.q < 2) return;
    (fine ? this.f : this.k).rod(a[0], a[1], a[2], b[0], b[1], b[2], r, this.q === 2 ? seg : 4);
  }
  beam(a: number[], b: number[], w: number, h = w, fine = false) {
    if (fine && this.q < 2) return;
    (fine ? this.f : this.k).beam(a, b, w, h, this.q === 2 && w > 0.06 ? 0.01 : 0);
  }
  pipe(pts: number[][], r: number, fine = true, seg = 5) {
    if (fine && this.q < 2 || !this.q) return;
    (fine ? this.f : this.k).pipe(pts.map((p) => this.P(p[0], p[1], p[2])), r, seg);
  }
  disc(x: number, y: number, z: number, r: number, dir = -1, seg = 14, fine = false) {
    if (fine && this.q < 2) return;
    const m = this.q === 2 ? seg : 6, k = fine ? this.f : this.k;
    k.poly(Array.from({ length: m }, (_, i) => { const a = (dir * i * 2 * Math.PI) / m; return this.P(x + Math.cos(a) * r, y + Math.sin(a) * r, z); }), this.n(0, 0, dir));
  }
  plate(o: number[][], x: number, y: number, z: number, t = 0.01, ang = 0) {
    const c = Math.cos(ang), s = Math.sin(ang), W = (dz: number) => o.map(([u, v]) => this.P(x + u * c - v * s, y + u * s + v * c, z + dz));
    let area = 0;
    o.forEach((p, i) => { const q = o[(i + 1) % o.length]; area += p[0] * q[1] - q[0] * p[1]; });
    const F = W(-t / 2), B = W(t / 2), tris = capOf(o), k = this.k;
    for (const [pts, d] of [[F, -1], [B, 1]] as const) {
      const n = this.n(0, 0, d), i0 = k.n;
      pts.forEach((p, i) => k.v(p[0], p[1], p[2], n[0], n[1], n[2], o[i][0], o[i][1]));
      for (const [a, b, e] of tris) if (d > 0) k.idx.push(i0 + a, i0 + b, i0 + e); else k.idx.push(i0 + a, i0 + e, i0 + b);
    }
    if (this.q) for (let i = 0; i < o.length; i++) {
      const j = (i + 1) % o.length, du = o[j][0] - o[i][0], dv = o[j][1] - o[i][1], g = area > 0 ? 1 : -1, nu = dv * g, nv = -du * g, n = this.n(nu * c - nv * s, nu * s + nv * c, 0);
      k.faceTo(F[i], F[j], B[j], B[i], n[0], n[1], n[2]);
    }
  }
  rect(x: number, y: number, z: number, w: number, h: number, t = 0.012, ang = 0) { this.plate([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]], x, y, z, t, ang); }
  text(s: string, x: number, y: number, z: number, h: number, maxW: number, dir = -1, ang = 0, wt = 0.17) {
    if (this.q < 2) return;
    const c = Math.cos(ang), sn = Math.sin(ang);
    letter(this.f, s, (u, v) => { const a = u * c - v * sn, b = u * sn + v * c; return this.P(x + dir * a, y + b, z); }, this.n(0, 0, dir), h, maxW, wt);
  }
  lamp(x: number, y: number, z: number, dir: number, r: number, col: number, glow: boolean, target = 0, body = BLACK) {
    const Z = (d: number) => z + d * dir;
    if (target) {
      this.paint(BLACK, 'painted', 1, 0.15);
      const m = this.q === 2 ? 20 : 8;
      this.plate(Array.from({ length: m }, (_, i) => [Math.cos((i / m) * 6.2832) * target, Math.sin((i / m) * 6.2832) * target]), x, y, Z(0), 0.012);
    }
    if (this.q) {
      this.paint(body);
      this.rod([x, y, Z(-0.14)], [x, y, Z(0.04)], r * 1.25, 12);
      if (this.q === 2) this.hood(x, y, Z(0.03), dir, r * 1.3, r * 1.7);
    }
    if (glow) this.paint(col, 'beacon', 1.2, 0); else this.paint(0x3a0a08, 'matte', 1, 0);
    this.lens(x, y, Z(this.q ? 0.045 : 0.03), dir, r, col, glow);
  }
  private lens(x: number, y: number, z: number, dir: number, r: number, col: number, glow: boolean) {
    if (!glow) this.paint(((col >> 2) & 0x3f3f3f) || 0x200000, 'matte', 0.6, 0);
    if (this.q < 2) return this.disc(x, y, z, r, dir);
    const k = this.k, c = k.c, m = 14, mid = this.P(x, y, z + dir * r * 0.3), n0 = this.n(0, 0, dir), ci = k.v(mid[0], mid[1], mid[2], n0[0], 0.15, n0[2], 0, 0);
    k.c = [c[0] * 0.6, c[1] * 0.6, c[2] * 0.6];
    for (let i = 0; i < m; i++) { const a = (i / m) * 6.2832, ca = Math.cos(a), sa = Math.sin(a), p = this.P(x + ca * r, y + sa * r, z), n = this.n(ca * 0.6, sa * 0.6, dir * 0.8); k.v(p[0], p[1], p[2], n[0], n[1], n[2], ca * r, sa * r); }
    for (let i = 0; i < m; i++) { const a = ci + 1 + i, b = ci + 1 + ((i + 1) % m); if (dir > 0) k.idx.push(ci, a, b); else k.idx.push(ci, b, a); }
    k.c = c;
  }
  private hood(x: number, y: number, z: number, dir: number, r: number, L: number) {
    const k = this.f, m = 10, a0 = -0.35, a1 = Math.PI + 0.35;
    for (let i = 0; i < m; i++) {
      const at = (j: number, e: number) => { const a = lerp(a0, a1, j / m), l = L * (0.35 + 0.65 * Math.max(0, Math.sin(a))); return this.P(x + Math.cos(a) * r, y + Math.sin(a) * r, z + dir * l * e); };
      const a = lerp(a0, a1, (i + 0.5) / m), n = this.n(Math.cos(a), Math.sin(a), 0), q = [at(i, 0), at(i + 1, 0), at(i + 1, 1), at(i, 1)];
      k.faceTo(q[0], q[1], q[2], q[3], n[0], n[1], n[2]); k.faceTo(q[0], q[1], q[2], q[3], -n[0], -n[1], -n[2]);
    }
  }
  footing(r = 0.3, h = 0.3) {
    this.paint(0xffffff, 'concrete', 0.9, 0.5);
    if (this.q === 2) this.k.lathe(0, -0.8, 0, [[r * 1.15, 0], [r, 0.8 + h - 0.04], [r - 0.04, 0.8 + h], [0, 0.8 + h]], 10); else this.post(0, -0.8, 0, r, 0.8 + h);
  }
  bolts(y: number, r: number) { this.paint(0x55524e, 'steel'); for (let i = 0; i < 4; i++) { const a = i * 1.5708 + 0.78; if (this.q === 2) this.f.cyl(Math.cos(a) * r, y, Math.sin(a) * r, 0.018, 0.018, 0.04, 6); } }
}
const blob = (w: number, h: number, r: number, m = 4) => [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]].flatMap(([sx, sy, q]) => Array.from({ length: m + 1 }, (_, i) => { const a = ((q + i / m) * Math.PI) / 2; return [sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]; }));

export function signal(g: Rig, aspect: Aspect, label: string, heads = 1) {
  const H = heads > 1 ? 7.6 : 5.6;
  g.footing(0.36);
  g.paint(GALV, 'steel');
  if (g.q === 2) { g.k.lathe(0, 0.3, 0, [[0.2, 0], [0.2, 0.03], [0.14, 0.05], [0.075, 0.4]], 12); g.bolts(0.33, 0.17); g.paint(GALV, 'steel'); }
  g.post(0, 0.3, 0, 0.07, H, 0.065, 12);
  if (g.q === 2) g.k.lathe(0, H + 0.3, 0, [[0.075, 0], [0.08, 0.04], [0.03, 0.12], [0.012, 0.3], [0, 0.32]], 10);
  const list: Aspect[] = ['green', 'amber', 'red'];
  for (let hd = 0; hd < heads; hd++) {
    const y = H - 0.55 - hd * 2.3, z = -0.42, on = hd ? 'red' : aspect;
    g.paint(GALV, 'steel');
    for (const d of [-0.45, 0.45]) g.beam([0, y + d, 0], [0, y + d, z + 0.1], 0.06, 0.08);
    g.paint(BLACK, 'painted', 1, 0.15);
    g.plate(blob(0.86, 1.5, 0.4, g.q === 2 ? 5 : 1), 0, y, z, 0.015);
    g.box(0, y - 0.52, z + 0.15, 0.34, 1.04, 0.26, 0.04);
    list.forEach((a, i) => g.lamp(0, y + 0.33 - i * 0.33, z - 0.03, -1, 0.1, ASPECT[a], a === on));
    if (g.q === 2) {
      g.paint(0x777a7c, 'steel');
      g.box(0.35, y - 1.45, 0.25, 1.1, 0.05, 0.9);
      g.beam([0, y - 2.1, 0], [0.8, y - 1.45, 0.25], 0.05);
      g.paint(GALV, 'steel');
      g.pipe([[-0.18, y - 0.4, -0.18], [-0.18, y - 0.4, 0.68], [0.88, y - 0.4, 0.68], [0.88, y - 0.4, -0.18]], 0.022, false);
      for (const [a, b] of [[-0.18, -0.18], [-0.18, 0.68], [0.88, 0.68], [0.88, -0.18]]) g.rod([a, y - 1.42, b], [a, y - 0.4, b], 0.02, 5, true);
    }
  }
  if (!g.q) return;
  g.paint(GALV, 'steel');
  for (const x of [0.12, 0.52]) g.beam([x, 0.6, 0.62], [x, H - 0.4, 0.62], 0.05, 0.015);
  for (let y = 0.8; y < H - 0.5; y += 0.3) g.rod([0.12, y, 0.62], [0.52, y, 0.62], 0.012, 4, true);
  for (const y of [1.5, 3.2]) g.beam([0, y, 0], [0.3, y, 0.62], 0.04, 0.04, true);
  g.paint(BLACK);
  g.rect(0, 2.9, -0.12, 0.75, 0.24);
  g.paint(WHITE, 'matte'); g.text(label, 0, 2.9, -0.132, 0.15, 0.66);
  g.paint(GALV, 'steel'); g.box(-0.17, 1.0, 0, 0.18, 0.5, 0.3, 0.015);
}

export function dwarf(g: Rig, aspect: Aspect) {
  g.paint(0xffffff, 'concrete', 0.85, 0.5); g.box(0, -0.3, 0, 0.6, 0.45, 0.6, 0.03);
  g.paint(BLACK); g.box(0, 0.15, 0, 0.12, 0.25, 0.12); g.box(0, 0.36, 0.02, 0.4, 0.62, 0.3, 0.05);
  g.lamp(0, 0.82, -0.16, -1, 0.085, ASPECT.green, aspect === 'green');
  g.lamp(0, 0.53, -0.16, -1, 0.085, ASPECT.red, aspect !== 'green');
}

export function relay(g: Rig, w: number, h: number, d: number, hut: boolean) {
  const y = hut ? 0.55 : 0.7, metal = 0xaeb2b4;
  g.paint(0xffffff, 'concrete', 0.85, 0.5);
  if (hut) { for (const x of [-w / 3, 0, w / 3]) for (const z of [-d / 3, d / 3]) g.box(x, -0.8, z, 0.35, 0.8 + y - 0.15, 0.35); }
  g.paint(0x6f7274, 'steel');
  if (hut) g.box(0, y - 0.16, 0, w, 0.16, d);
  else {
    for (const x of [-w / 2 + 0.15, w / 2 - 0.15]) {
      g.box(x, -0.8, 0.05, 0.12, y + 0.8 + 0.3, 0.12);
      g.box(x, y - 0.08, 0, 0.1, 0.1, d);
      g.paint(0xffffff, 'concrete', 0.85, 0.5); g.box(x, -0.5, 0.05, 0.4, 0.6, 0.4, 0.02, true); g.paint(0x6f7274, 'steel');
    }
  }
  g.paint(metal, 'steel', 1.05, 0.12);
  g.box(0, y, 0, w, h, d, 0.02);
  g.paint(metal, 'steel', 1.15, 0.1);
  g.plate([[-w / 2 - 0.08, 0], [w / 2 + 0.08, 0], [w / 2 + 0.08, 0.05], [0, 0.2], [-w / 2 - 0.08, 0.05]], 0, y + h, 0, d + 0.16);
  if (!g.q) return;
  const doors = hut ? 1 : w > 1.1 ? 2 : 1, dw = hut ? 0.9 : (w - 0.16) / doors, dh = hut ? 2 : h - 0.2;
  for (let i = 0; i < doors; i++) {
    const x = (i - (doors - 1) / 2) * (dw + 0.02), hx = doors === 2 && i ? -1 : 1;
    g.paint(0x303233, 'matte'); g.box(x, y + 0.08, -d / 2, dw + 0.03, dh + 0.03, 0.012, 0, true);
    g.paint(metal, 'steel', 0.98, 0.12); g.box(x, y + 0.1, -d / 2 - 0.01, dw - 0.02, dh - 0.01, 0.03, 0.008);
    g.paint(0x44464a, 'steel');
    g.box(x + hx * (dw / 2 - 0.1), y + 0.1 + dh * 0.48, -d / 2 - 0.04, 0.03, 0.18, 0.04, 0.005, true);
    for (const v of [0.1, 0.5, 0.9]) g.rod([x - (hx * dw) / 2, y + 0.05 + dh * v, -d / 2 - 0.03], [x - (hx * dw) / 2, y + 0.16 + dh * v, -d / 2 - 0.03], 0.015, 6, true);
    g.paint(0x8a8d90, 'louver'); g.box(x, y + 0.25, -d / 2 - 0.028, dw * 0.6, 0.25, 0.01, 0, true); g.box(x, y + dh - 0.35, -d / 2 - 0.028, dw * 0.6, 0.25, 0.01, 0, true);
    if (i === 0) { g.paint(0xd8601a, 'matte'); g.box(x, y + dh * 0.62, -d / 2 - 0.03, 0.3, 0.14, 0.01, 0, true); }
  }
  g.paint(0x8a8d90, 'steel');
  if (hut) {
    for (let x = -w / 2 + 0.4; x < w / 2 - 0.2; x += 0.4) for (const z of [-1, 1]) if (z > 0 || Math.abs(x) > 0.6) g.box(x, y + 0.05, (z * d) / 2, 0.04, h - 0.1, 0.03, 0, true);
    g.paint(0x6c6f72, 'steel'); g.box(0, y - 0.1, -d / 2 - 0.5, 1.5, 0.06, 1);
    for (let i = 1; i < 4; i++) g.box(0, y - 0.1 - i * 0.17, -d / 2 - 0.95 - i * 0.25, 1.2, 0.04, 0.26);
    for (const x of [-0.6, 0.6]) { g.beam([x, y - 0.15, -d / 2 - 0.95], [x, -0.15, -d / 2 - 1.9], 0.05, 0.15); g.rod([x, y - 0.05, -d / 2 - 0.95], [x, y + 0.9, -d / 2 - 0.95], 0.02, 6, true); g.rod([x, y + 0.9, -d / 2 - 0.95], [x, y + 0.4, -d / 2 - 1.8], 0.02, 6, true); g.rod([x, -0.05, -d / 2 - 1.8], [x, y + 0.4, -d / 2 - 1.8], 0.02, 6, true); }
    g.paint(0xffe0b0, 'lamp'); g.box(0.75, y + h - 0.4, -d / 2 - 0.05, 0.2, 0.14, 0.1);
    g.paint(GALV, 'steel'); g.post(w / 2 + 0.25, -0.5, d / 2 - 0.3, 0.06, 9);
    g.paint(WHITE, 'matte'); g.post(w / 2 + 0.25, 8.5, d / 2 - 0.3, 0.03, 1.6);
  }
  g.paint(0x1a1a1a, 'matte');
  for (let i = 0; i < 4; i++) { const x = (i - 1.5) * 0.12; g.pipe([[x, y + 0.02, d * 0.2], [x, y - 0.3, d * 0.22], [x * 1.4, -0.1, d * 0.3]], 0.035, true, 6); }
}

export function milepost(g: Rig, n: string) {
  g.paint(GALV, 'steel'); g.box(0, -0.5, 0, 0.09, 2.9, 0.09);
  g.paint(0x202020, 'matte'); g.rect(0, 2.0, 0, 0.86, 0.46, 0.1);
  for (const e of [-1, 1]) {
    g.paint(WHITE, 'matte', 0.95, 0.2); g.rect(0, 2.0, e * 0.052, 0.8, 0.4, 0.006);
    g.paint(0x111111, 'matte', 1, 0); g.text(n, 0, 2.0, e * 0.06, 0.27, 0.68, e);
  }
}

export function whistle(g: Rig, ns: boolean) {
  g.paint(GALV, 'steel'); g.box(0, -0.5, 0.03, 0.09, 2.6, 0.09);
  g.paint(ns ? WHITE : 0x181818, 'matte', 1, 0.2); g.rect(0, 1.9, -0.025, 0.6, 0.7, 0.015);
  g.paint(ns ? 0x111111 : WHITE, 'matte', 1, 0); g.text(ns ? 'W' : 'X', 0, 1.9, -0.04, 0.44, 0.42, -1, 0, 0.2);
}

export function buffer(g: Rig, wood: boolean) {
  const y = PLATE + SECTION;
  if (wood) {
    g.paint(0x6a6058, 'timber', 1, 0.6);
    for (let i = 0; i < 3; i++) {
      if (i % 2) for (const x of [-1, 0, 1]) g.box(x, i * 0.18, 0.6, 0.23, 0.18, 2.2, 0.02);
      else for (const z of [-0.3, 0.6, 1.5]) g.box(0, i * 0.18, z, 2.5, 0.18, 0.24, 0.02);
    }
    g.paint(RED, 'painted', 1, 0.5); g.box(0, 0.54, -0.3, 2.2, 0.25, 0.22, 0.02);
    return;
  }
  g.paint(0x5a4a40, 'steel', 1, 0.8);
  for (const e of [-1, 1]) {
    const x = e * GAUGE, top = [e * 0.3, y + 0.88, 0.3];
    g.beam([x, y + 0.03, -1.6], top, 0.1, 0.16);
    g.beam(top, [x, y + 0.1, 1.1], 0.1, 0.14);
    g.beam([x, y, 0.45], [e * 0.33, y + 0.85, 0.35], 0.09, 0.12);
    g.box(x, y - 0.12, -1.6, 0.18, 0.2, 0.7, 0.01);
    g.box(x, y - 0.12, 1.1, 0.18, 0.2, 0.5, 0.01);
    g.box(x, y - 0.12, 0.45, 0.18, 0.18, 0.3, 0.01, true);
  }
  g.beam([-0.6, y + 0.4, 0.4], [0.6, y + 0.4, 0.4], 0.08, 0.1);
  g.box(0, y + 0.78, 0.3, 0.9, 0.2, 0.3, 0.02);
  g.rod([0, y + 0.88, 0.2], [0, y + 0.88, -0.1], 0.14, 12);
  g.paint(YELLOW, 'painted', 1, 0.5); g.box(0, y + 0.68, -0.16, 0.56, 0.4, 0.14, 0.03);
  g.paint(0x151515, 'matte');
  const fr = g.n(0, 0, -1);
  if (g.q === 2) for (const x of [-0.17, 0, 0.17]) g.f.faceTo(g.P(x - 0.08, y + 0.7, -0.235), g.P(x - 0.01, y + 0.7, -0.235), g.P(x + 0.08, y + 1.06, -0.235), g.P(x + 0.01, y + 1.06, -0.235), fr[0], fr[1], fr[2]);
  g.paint(RED, 'matte'); g.rect(0, y + 1.2, 0.2, 0.24, 0.24, 0.02, 0.785);
}

export function stand(g: Rig, powered: boolean) {
  if (powered) {
    g.paint(0x77797a, 'steel', 1, 0.3);
    g.box(0, 0, 0, 0.6, 0.3, 1.35, 0.03);
    g.paint(0x86888a, 'steel', 1, 0.2);
    g.box(0, 0.3, -0.3, 0.56, 0.06, 0.68, 0.02); g.box(0, 0.3, 0.38, 0.56, 0.06, 0.52, 0.02);
    g.paint(YELLOW); g.beam([-0.33, 0.15, -0.5], [-0.33, 0.22, 0.1], 0.04, 0.05, true);
    g.paint(0x3a3430, 'steel', 1, 0.7);
    for (const z of [-0.25, 0.2]) g.rod([0.25, 0.08, z], [1.66, 0.02, z], 0.02, 6);
    g.box(0.55, 0, -0.25, 0.2, 0.16, 0.16, 0.01, true);
    g.paint(0x808284, 'steel'); g.box(-0.9, -0.5, 0.5, 0.4, 0.8, 0.4, 0.02);
    g.paint(0x151515, 'matte'); g.pipe([[-0.7, 0.1, 0.5], [-0.5, 0.05, 0.45], [-0.28, 0.12, 0.4]], 0.03);
    return;
  }
  const cast = 0x2e2b28, n = g.q === 2 ? 12 : 6;
  g.paint(cast, 'steel', 1, 0.35);
  g.box(0, 0, 0, 0.42, 0.05, 0.68, 0.012);
  g.k.lathe(0, 0.04, 0, [[0.17, 0], [0.17, 0.04], [0.12, 0.1], [0.085, 0.36], [0.11, 0.4], [0.11, 0.46], [0.05, 0.5], [0, 0.5]], n);
  if (g.q === 2) {
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      g.beam([x * 0.06, 0.28, z * 0.06], [x * 0.13, 0.04, z * 0.2], 0.025, 0.06);
      g.f.cyl(x * 0.17, 0.05, z * 0.29, 0.02, 0.02, 0.03, 6);
    }
    g.k.lathe(0, 0.5, 0, [[0.2, 0], [0.2, 0.025], [0, 0.025]], 12);
    g.box(-0.02, 0.05, 0.3, 0.08, 0.12, 0.05, 0.005, true);
  }
  g.paint(0x3a332e, 'steel', 1, 0.4);
  g.post(0, 0.5, 0, 0.024, 1.0);
  g.beam([0.12, 0.09, 0], [0.3, 0.09, 0.08], 0.05, 0.04);
  g.rod([0.3, 0.09, 0.08], [0.42, 0.02, 0], 0.02);
  g.rod([0.42, 0.02, 0], [1.76, 0.02, 0], 0.02);
  g.box(0.8, -0.005, 0, 0.16, 0.05, 0.06, 0.005, true);
  g.paint(0x8c7440, 'painted', 1, 0.45);
  g.beam([0, 0.56, 0], [-0.2, 0.56, 0.14], 0.045, 0.035);
  g.rod([-0.2, 0.56, 0.14], [-0.34, 0.12, 0.24], 0.02, 6);
  g.rod([-0.33, 0.15, 0.235], [-0.37, 0.03, 0.26], 0.032, 8);
  g.paint(cast, 'steel', 1, 0.35); g.box(-0.36, -0.02, 0.26, 0.1, 0.06, 0.1, 0, true);
  g.paint(0x4a5e4c, 'painted', 1, 0.15);
  g.plate(Array.from({ length: n }, (_, i) => [Math.cos((i / n) * 6.2832) * 0.14, Math.sin((i / n) * 6.2832) * 0.14]), 0, 1.3, -0.03, 0.012);
  g.paint(0x7c3c32, 'painted', 1, 0.15); g.box(-0.03, 0.95, 0, 0.012, 0.2, 0.28, 0);
  g.paint(cast, 'steel', 1, 0.3); g.post(0, 1.48, 0, 0.04, 0.07, 0.015, 6);
}

export function crossingPost(g: Rig, o: { lights: boolean; gate: boolean; bell: boolean; tracks: number; id: string }) {
  const H = o.lights ? 4.5 : 3.3, yx = H - 0.5;
  if (o.lights) { g.footing(0.32, 0.2); g.bolts(0.22, 0.19); }
  g.paint(GALV, 'steel');
  if (o.lights && g.q === 2) g.k.lathe(0, 0.2, 0, [[0.24, 0], [0.24, 0.025], [0.16, 0.06], [0.08, 0.35], [0.066, 0.4]], 12);
  g.post(0, o.lights ? 0.2 : -0.5, 0, o.lights ? 0.066 : 0.04, o.lights ? H - 0.2 : H + 0.2, o.lights ? 0.066 : 0.04, 12);
  const L = 0.61, W = 0.115, z = -0.1, A = Math.PI / 4, c = Math.SQRT1_2;
  const blade = [[-L, -W * 0.6], [-L + 0.05, -W], [L - 0.05, -W], [L, -W * 0.6], [L, W * 0.6], [L - 0.05, W], [-L + 0.05, W], [-L, W * 0.6]];
  g.paint(WHITE, 'matte', 1, 0.15);
  g.plate(blade, 0, yx, z + 0.014, 0.012, -A); g.plate(blade, 0, yx, z - 0.014, 0.012, A);
  g.paint(0x101010, 'matte', 1, 0);
  const mid = (L + W) / 2 - 0.01, room = L - W - 0.1, lift = 0.006 + 0.008;
  for (const dir of [-1, 1]) for (const [blade, ang, words] of [[z - 0.014, A, ['CROSS', 'ING']], [z + 0.014, -A, ['RAIL', 'ROAD']]] as const) {
    const turn = ang * dir;
    words.forEach((w, i) => {
      const u = i ? mid : -mid;
      g.text(w, dir * u * c, yx + u * Math.sin(turn), blade + dir * lift, w.length > 4 ? 0.11 : 0.12, room, dir, turn, 0.17);
    });
  }
  g.paint(GALV, 'steel'); g.box(0, yx - 0.07, -0.05, 0.14, 0.14, 0.06, 0.01, true);
  if (g.q) { g.paint(0x1a4a9a, 'matte'); g.rect(0, o.lights ? 1.9 : 1.6, -0.075, 0.38, 0.24); g.paint(WHITE, 'matte'); g.text(o.id, 0, o.lights ? 1.9 : 1.6, -0.087, 0.06, 0.32); }
  if (o.tracks > 1) {
    g.paint(WHITE, 'matte'); g.rect(0, yx - 0.62, z, 0.68, 0.22);
    g.paint(0x101010, 'matte', 1, 0); g.text(`${o.tracks} TRACKS`, 0, yx - 0.62, z - 0.012, 0.11, 0.6);
  }
  if (!o.lights) return;
  const yl = yx - 1.2;
  g.paint(GALV, 'steel');
  g.rod([-0.42, yl + 0.1, 0], [0.42, yl + 0.1, 0], 0.03, 8);
  g.box(0, yl, 0, 0.2, 0.2, 0.2, 0.02, true);
  for (const x of [-0.38, 0.38]) for (const d of [-1, 1]) {
    if (d > 0 && !g.q) continue;
    g.paint(GALV, 'steel'); g.rod([x, yl + 0.1, 0], [x, yl, d * 0.15], 0.03, 6, true);
    g.lamp(x, yl - 0.05, d * 0.3, d, 0.15, 0xc01008, false, 0.26);
  }
  if (g.q === 2) for (const x of [-0.38, 0.38]) { g.paint(0x151515, 'matte'); g.pipe(catenary([x * 0.15, yl, -0.05], [x, yl - 0.1, -0.18], 0.25, 5), 0.012); }
  g.paint(GALV, 'steel');
  if (o.bell) g.k.lathe(0, H, 0, [[0.1, 0], [0.17, 0.03], [0.16, 0.12], [0.1, 0.2], [0.03, 0.23], [0.01, 0.36], [0, 0.37]], g.q === 2 ? 12 : 5);
  else g.post(0, H, 0, 0.07, 0.3, 0.005);
  if (g.q) g.box(-0.15, 0.7, 0.12, 0.26, 0.4, 0.2, 0.02);
  if (!o.gate) return;
  const gx = 0.25, gy = 1.15, gz = -0.42;
  g.paint(GALV, 'steel');
  g.beam([0, gy - 0.15, 0], [gx, gy - 0.1, gz], 0.08); g.beam([0, gy + 0.2, 0], [gx, gy + 0.15, gz], 0.08);
  g.box(gx, gy - 0.3, gz, 0.42, 0.62, 0.5, 0.05);
  const piv = (a: number, b: number, d = 0) => [gx + a * 0.1 + b * 0.995, gy + a * 0.995 - b * 0.1, gz - 0.32 + d];
  g.rod([gx, gy, gz - 0.2], [gx, gy, gz - 0.42], 0.06, 10);
  g.paint(0x8c8f92, 'steel');
  for (const b of [-0.22, 0.22]) g.beam(piv(-1.0, b), piv(1.1, b * 0.3), 0.05, 0.05);
  g.paint(0x55585a, 'steel', 1, 0.5);
  for (let i = 0; i < 3; i++) g.beam(piv(-0.95 + i * 0.02, 0, i * 0.05 - 0.05), piv(-0.55, 0, i * 0.05 - 0.05), 0.05, 0.4);
  const N = g.q ? 12 : 1;
  for (let i = 0; i < N; i++) {
    g.paint(i % 2 ? WHITE : RED, 'matte', 1, 0.1);
    g.beam(piv(0.9 + (i * 4.6) / N, 0), piv(0.9 + ((i + 1) * 4.6) / N, 0), 0.06, 0.11);
  }
  if (g.q) for (const a of [5.4, 3.9, 2.4]) { g.paint(BLACK); g.rod(piv(a, -0.1, -0.08), piv(a, -0.1, 0.08), 0.07, 10); g.paint(0x501010, 'matte'); g.disc(piv(a, -0.1)[0], piv(a, -0.1)[1], gz - 0.41, 0.055, -1, 10, true); }
}
