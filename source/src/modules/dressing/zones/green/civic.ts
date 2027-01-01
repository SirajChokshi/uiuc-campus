import { lib, shade, solid, type Kit, type P2, type Surf, type V3 } from '../../kit.ts';
import { BRICK, GLOW, IRON, LIMESTONE, PAVERS, PRECAST, SOIL, STONE, UP, WOOD, arc } from './shape.ts';
import type { Frame } from './place.ts';
import { GREENS, WARM, arborvitae, bedding, bush, fill, grass } from './plants.ts';

const DARK = lib('concrete', 0x6f6a64);
const down = (p: V3): V3 => [p[0], p[1] - 0.4, p[2]];

export function pad(k: Kit, f: Frame, w: number, d: number, lift = 0.06, surf: Surf = PAVERS, border = 0.3) {
  const cuts = (len: number) => {
    const inner = len - 2 * border, n = Math.max(1, Math.ceil(inner / k.pick(2, 8)));
    return [-len / 2, ...Array.from({ length: n + 1 }, (_, i) => -inner / 2 + (inner * i) / n), len / 2];
  };
  k.grime = 0.15;
  const X = cuts(w), Z = cuts(d), nx = X.length - 1, nz = Z.length - 1;
  const G: V3[][] = Z.map((z) => X.map((x): V3 => [x, f.gy(x, z) + lift, z]));
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const edge = i === 0 || j === 0 || i === nx - 1 || j === nz - 1;
    k.face(edge ? STONE : surf, [G[j][i], G[j][i + 1], G[j + 1][i + 1], G[j + 1][i]], { toward: UP });
  }
  const skirt = (a: V3, b: V3, out: V3) => k.face(STONE, [down(a), down(b), b, a], { toward: out });
  for (let i = 0; i < nx; i++) { skirt(G[0][i], G[0][i + 1], [0, 0, -1]); skirt(G[nz][i], G[nz][i + 1], [0, 0, 1]); }
  for (let j = 0; j < nz; j++) { skirt(G[j][0], G[j + 1][0], [-1, 0, 0]); skirt(G[j][nx], G[j + 1][nx], [1, 0, 0]); }
}

export function roundPlaza(k: Kit, f: Frame, r: number) {
  const n = k.near ? 48 : 18;
  k.grime = 0.15;
  const Q = (x: number, z: number, lift = 0.07): V3 => [x, f.gy(x, z) + lift, z];
  const P = (rad: number, a: number, lift = 0.07) => Q(Math.cos(a) * rad, Math.sin(a) * rad, lift);
  const band = (s: Surf, r0: number, r1: number) => {
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * Math.PI * 2, a1 = ((i + 1) / n) * Math.PI * 2;
      k.face(s, r0 ? [P(r0, a0), P(r1, a0), P(r1, a1), P(r0, a1)] : [P(0, 0), P(r1, a0), P(r1, a1)], { toward: UP });
    }
  };
  band(STONE, 0, 3.2); band(DARK, 3.2, 3.45); band(STONE, 3.45, 4.4); band(PAVERS, 4.4, r - 0.9); band(shade(PAVERS, 0.7), r - 0.9, r - 0.5); band(STONE, r - 0.5, r);
  for (let i = 0; i < n; i++) {
    const a = P(r, (i / n) * Math.PI * 2), b = P(r, ((i + 1) / n) * Math.PI * 2);
    k.face(STONE, [down(a), down(b), b, a], { toward: [a[0], 0, a[2]] });
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + Math.PI / 8, len = i % 2 ? 3.15 : 4.35, c = Math.cos(a), d = Math.sin(a);
    const V = (r1: number, o: number) => Q(c * r1 - d * o, d * r1 + c * o, 0.09);
    for (const sg of [-1, 1]) {
      k.face(sg > 0 ? DARK : PAVERS, [V(1.9, 0), V(2.5, sg * 0.42), V(len, 0)], { toward: UP });
    }
  }
  if (k.near) for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    k.face(DARK, [P(4.4, a - 0.02, 0.085), P(r - 0.9, a - 0.014, 0.085), P(r - 0.9, a + 0.014, 0.085), P(4.4, a + 0.02, 0.085)], { toward: UP });
  }
}

export const arcPath = (r: number, a0: number, a1: number) => arc(0, 0, r, a0, a1, Math.max(3, Math.round((Math.abs(a1 - a0) * r) / 0.8)));

export function arcBed(k: Kit, f: Frame, r: number, a0: number, a1: number, blooms: readonly number[] = WARM) {
  const H = 0.48, n0 = arcPath(r, a0, a1).length - 1;
  const base = (a: number) => f.gy(Math.cos(a) * r, Math.sin(a) * r);
  const sweep = (s: Surf, mid: number, half: number, y0: number, y1: number) => {
    const ring = (i: number): V3[] => {
      const a = a0 + ((a1 - a0) * i) / n0, c = Math.cos(a), d = Math.sin(a), g = base(a);
      return [[mid + half, y0], [mid + half, y1], [mid - half, y1], [mid - half, y0]].map(([q, y]): V3 => [c * q, g + y, d * q]);
    };
    let A = ring(0);
    const end = (i: number, sg: number): V3 => { const a = a0 + ((a1 - a0) * i) / n0; return [-Math.sin(a) * sg, 0, Math.cos(a) * sg]; };
    k.face(s, A, { toward: end(0, -1) });
    for (let i = 1; i <= n0; i++) {
      const B = ring(i), a = a0 + ((a1 - a0) * (i - 0.5)) / n0, out: V3 = [Math.cos(a), 0, Math.sin(a)];
      [out, UP, [-out[0], 0, -out[2]] as V3].forEach((o, j) => k.face(s, [A[j], B[j], B[j + 1], A[j + 1]], { toward: o }));
      A = B;
    }
    k.face(s, A, { toward: end(n0, 1) });
  };
  sweep(BRICK, r, 0.55, -0.4, H - 0.08);
  sweep(SOIL, r, 0.46, H - 0.08, H - 0.02);
  for (const o of [-0.52, 0.52]) sweep(LIMESTONE, r + o, 0.1, H - 0.1, H + 0.03);
  for (const t of k.near ? [0.72, 0.88, 1.04] : [0.88]) sweep(WOOD, r - t, k.near ? 0.07 : 0.23, H - 0.05, H + 0.01);
  const len = (a1 - a0) * r, n = Math.max(2, Math.round(len / 0.62));
  for (let i = 0; i < n; i++) {
    const a = a0 + ((a1 - a0) * (i + 0.5)) / n, rr = r + (i % 2 ? 0.15 : -0.12), x = Math.cos(a) * rr, z = Math.sin(a) * rr, h = H + base(a);
    if (i % 9 === 3) arborvitae(k, x, h - 0.05, z, 1.6 + (i % 4) * 0.15, 0.42);
    else if (i % 6 === 5) grass(k, x, h - 0.05, z, 1.05, 0.5);
    else bush(k, x, h - 0.08, z, 0.38, GREENS[i % 4], i % 6 === 0 ? undefined : blooms[Math.floor(i / 6) % blooms.length]);
    if (k.near && i % 3 === 0) { const q = r + (i % 2 ? -0.25 : 0.25); bedding(k, Math.cos(a + 0.04) * q, h - 0.06, Math.sin(a + 0.04) * q, a * 5, 0.95); }
  }
  if (k.near) for (let i = 0; i <= Math.round(len / 2.4); i++) {
    const a = a0 + 0.08 + ((a1 - a0 - 0.16) * i) / Math.max(1, Math.round(len / 2.4));
    k.cbox(IRON, Math.cos(a) * (r - 0.95), base(a) - 0.1, Math.sin(a) * (r - 0.95), 0.08, H + 0.06, 0.08, 0, 'bt');
  }
}

function pier(k: Kit, h: number) {
  k.cbox(PRECAST, 0, -0.4, 0, 1.0, 0.9, 1.0);
  k.cbox(LIMESTONE, 0, 0.5, 0, 1.04, 0.1, 1.04, 0.02, ' ');
  k.cbox(BRICK, 0, 0.6, 0, 0.8, h - 0.6, 0.8);
  if (k.near) for (const sg of [-1, 1]) k.cbox(shade(BRICK, 0.72), 0, 0.95, sg * 0.4, 0.4, h - 1.6, 0.03, 0);
  k.cbox(LIMESTONE, 0, h - 0.45, 0, 0.86, 0.12, 0.86, 0.01, ' ');
  k.cbox(LIMESTONE, 0, h, 0, 1.02, 0.14, 1.02, 0.025, ' ');
  k.cbox(LIMESTONE, 0, h + 0.14, 0, 0.72, 0.12, 0.72, 0.02);
  k.cbox(IRON, 0, h + 0.26, 0, 0.34, 0.06, 0.34, 0.01);
  k.cyl(GLOW, 0, h + 0.32, 0, 0.13, 0.36, { top: 0.18, seg: 4 });
  if (k.near) for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; k.rod(IRON, [Math.cos(a) * 0.14, h + 0.32, Math.sin(a) * 0.14], [Math.cos(a) * 0.19, h + 0.68, Math.sin(a) * 0.19], 0.015, 4); }
  k.cyl(IRON, 0, h + 0.68, 0, 0.27, 0.2, { top: 0.03, seg: 4, caps: true });
  k.detail(() => k.ball(IRON, 0, h + 0.92, 0, 0.05, 8));
}

export function marker(k: Kit) {
  for (const x of [-2.5, 2.5]) k.at(x, 0, 0, 0, () => pier(k, 2.3));
  k.cbox(PRECAST, 0, -0.4, 0, 4.4, 0.75, 0.62);
  k.cbox(BRICK, 0, 0.35, 0, 4.4, 1.15, 0.5);
  k.cbox(LIMESTONE, 0, 1.5, 0, 4.4, 0.14, 0.66, 0.025, ' ');
  k.cbox(solid(0x1b2c52, { rough: 0.5 }), 0, 0.62, 0, 3.8, 0.74, 0.56, 0.01, ' ');
  const text = { text: 'CAMPUSTOWN', fg: 0xf2e8d2, bg: 0x1b2c52, font: 'serif' as const, glow: 0.5 };
  const sub = { text: 'GREEN STREET', fg: 0xf08a3c, bg: 0x1b2c52, font: 'bold' as const, glow: 0.5 };
  for (const back of [false, true]) {
    const z = back ? 0.29 : -0.29;
    k.label(text, 0, 1.12, z, 3.6, 0.42, back);
    k.label(sub, 0, 0.8, z, 2.2, 0.2, back);
  }
  k.cbox(BRICK, 0, -0.4, -0.75, 5.6, 0.65, 0.95);
  k.cbox(LIMESTONE, 0, 0.25, -0.75, 5.7, 0.08, 1.05, 0.015, ' ');
  fill(k, 0, 0.3, -0.8, 5.3, 0.7, WARM, 0.7);
}

function ribbon(k: Kit, s: Surf, phase: number, y0: number, H: number, turn: number, reach: number) {
  const steps = k.pick(28, 10);
  const edge = (t: number, side: number, thick: number): V3 => {
    const a = phase + t * turn, r = reach * (1 - t) ** 0.8 + 0.3 * Math.sin(t * Math.PI) + 0.04, w = (0.55 * (1 - t * 0.8)) * side;
    const tw = a + 1.1 + t * 1.6;
    return [Math.cos(a) * r + Math.cos(tw) * w - Math.sin(tw) * thick, y0 + t * H, Math.sin(a) * r + Math.sin(tw) * w + Math.cos(tw) * thick];
  };
  const corners: P2[] = [[1, 0.06], [1, -0.06], [-1, -0.06], [-1, 0.06]];
  for (let c = 0; c < 4; c++) {
    const [p, q] = [corners[c], corners[(c + 1) % 4]];
    const g: V3[][] = [], ns: V3[][] = [];
    for (let j = 0; j <= steps; j++) {
      const t = j / steps, A = edge(t, ...p), B = edge(t, ...q), M = edge(t, 0, 0);
      const n: V3 = [(A[0] + B[0]) / 2 - M[0], 0.05, (A[2] + B[2]) / 2 - M[2]];
      g.push([A, B]); ns.push([n, n]);
    }
    const [A, B] = g[0], C = g[1][0], cr = -(B[2] - A[2]) * (C[1] - A[1]), crz = (B[0] - A[0]) * (C[1] - A[1]);
    k.grid(s, g, { normals: ns, flip: cr * ns[0][0][0] + crz * ns[0][0][2] < 0 });
  }
}

export function sculpture(k: Kit) {
  k.cyl(PRECAST, 0, -0.4, 0, 2.0, 0.55, { seg: 36 });
  k.cyl(BRICK, 0, 0.15, 0, 1.9, 0.35, { seg: 36 });
  k.lathe(LIMESTONE, 0, 0.5, 0, [[1.9, 0], [2.04, 0], [2.04, 0.12], [1.75, 0.12], [1.75, 0.06]], 36);
  k.cyl(SOIL, 0, 0.5, 0, 1.76, 0.07, { seg: 32 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2, x = Math.cos(a) * 1.45, z = Math.sin(a) * 1.45;
    if (i % 4 === 1) grass(k, x, 0.55, z, 0.9, 0.4);
    else bush(k, x, 0.55, z, 0.34, GREENS[i % 4], i % 2 ? WARM[0] : WARM[1]);
  }
  k.cyl(DARK, 0, 0.5, 0, 1.05, 0.5, { seg: 10, top: 0.95 });
  ribbon(k, solid(0xd06a28, { rough: 0.45, metal: 0.3 }), 0, 0.95, 5.2, 3.4, 0.7);
  ribbon(k, solid(0xb9562a, { rough: 0.5, metal: 0.3 }), 2.1, 0.95, 4.4, 3.2, 0.72);
  ribbon(k, solid(0x34508a, { rough: 0.4, metal: 0.3 }), 4.2, 0.95, 3.7, 3.0, 0.74);
}

export function ellPad(k: Kit, f: Frame, x0: number, z0: number, x1: number, z1: number, cx: number, cz: number, lift = 0.06, b = 0.3) {
  k.grime = 0.15;
  const lines = (v: number[]) => {
    const out: number[] = [v[0]];
    for (let i = 1; i < v.length; i++) { const n = Math.max(1, Math.ceil((v[i] - v[i - 1]) / k.pick(2.2, 30))); for (let j = 1; j <= n; j++) out.push(v[i - 1] + ((v[i] - v[i - 1]) * j) / n); }
    return out;
  };
  const X = lines([x0, x0 + b, cx - b, cx, x1 - b, x1]), Z = lines([z0, z0 + b, cz, cz + b, z1 - b, z1]);
  const P = (x: number, z: number): V3 => [x, f.gy(x, z) + lift, z];
  for (let i = 0; i < X.length - 1; i++) for (let j = 0; j < Z.length - 1; j++) {
    const mx = (X[i] + X[i + 1]) / 2, mz = (Z[j] + Z[j + 1]) / 2;
    if (mx > cx && mz < cz) continue;
    const edge = mx < x0 + b || mx > x1 - b || mz < z0 + b || mz > z1 - b || (mx > cx - b && mz < cz + b);
    k.face(edge ? STONE : PAVERS, [P(X[i], Z[j]), P(X[i + 1], Z[j]), P(X[i + 1], Z[j + 1]), P(X[i], Z[j + 1])], { toward: UP });
  }
  const ring: P2[] = [[x0, z0], [cx, z0], [cx, cz], [x1, cz], [x1, z1], [x0, z1]];
  ring.forEach((p, i) => {
    const q = ring[(i + 1) % 6], n = Math.ceil(Math.hypot(q[0] - p[0], q[1] - p[1]) / 3);
    for (let j = 0; j < n; j++) {
      const A = P(p[0] + ((q[0] - p[0]) * j) / n, p[1] + ((q[1] - p[1]) * j) / n), B = P(p[0] + ((q[0] - p[0]) * (j + 1)) / n, p[1] + ((q[1] - p[1]) * (j + 1)) / n);
      k.face(STONE, [down(A), down(B), B, A], { toward: [q[1] - p[1], 0, -(q[0] - p[0])] });
    }
  });
}
