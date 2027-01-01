import { mat, type Kit, type Mat, type V3 } from '../kit.ts';
import type { Model } from '../site.ts';

const bronze = mat('bronze', 0x8a6a50, { r: 0.45, m: 0.35 });
const dark = mat('bronze', 0x74583f, { r: 0.5, m: 0.35 });
const granite = mat('plain', 0x5e5c5e, { r: 0.35 });
const paving = mat('pavers', 0xb3afa8);

type Sec = [x: number, y: number, z: number, rx: number, rz: number];

const cr = (a: number, b: number, c: number, d: number, t: number) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);

function loft(k: Kit, m: Mat, secs: Sec[], folds = 0, amp = 0, a0 = 0, a1 = Math.PI * 2) {
  const sub = k.pick(4, 2, 1), n = k.pick(folds ? 48 : 20, folds ? 24 : 10, 8);
  const rows: V3[][] = [];
  const S = (i: number) => secs[Math.max(0, Math.min(secs.length - 1, i))];
  const total = (secs.length - 1) * sub;
  for (let q = 0; q <= total; q++) {
    const i = Math.min(Math.floor(q / sub), secs.length - 2), t = q / sub - i;
    const [x, y, z, rx, rz] = [0, 1, 2, 3, 4].map((j) => cr(S(i - 1)[j], S(i)[j], S(i + 1)[j], S(i + 2)[j], t));
    const f = amp * (1 - (q / total) * 0.7);
    rows.push(Array.from({ length: n + 1 }, (_, c): V3 => {
      const a = a0 + ((a1 - a0) * c) / n, w = folds && k.mid ? 1 + f * (Math.sin(a * folds + y * 0.8) * 0.7 + Math.sin(a * folds * 0.5 + 1.3) * 0.3) : 1;
      return [x + Math.cos(a) * Math.max(rx, 0) * w, y, z - Math.sin(a) * Math.max(rz, 0) * w];
    }));
  }
  k.grid(m, rows, { wrap: a1 - a0 > 6.28 });
}

function limb(k: Kit, m: Mat, pts: V3[], r: number[]) {
  const sub = k.pick(4, 2, 1), P: V3[] = [], R: number[] = [];
  const at = (i: number) => Math.max(0, Math.min(pts.length - 1, i));
  for (let i = 0; i < pts.length - 1; i++) for (let s = 0; s < sub; s++) {
    const t = s / sub;
    P.push([0, 1, 2].map((j) => cr(pts[at(i - 1)][j], pts[i][j], pts[i + 1][j], pts[at(i + 2)][j], t)) as V3);
    R.push(r[i] + (r[i + 1] - r[i]) * t);
  }
  P.push(pts[pts.length - 1]); R.push(r[r.length - 1]);
  k.tube(m, P, R, 12);
  if (k.mid) k.ball(m, ...pts[0], r[0], r[0], r[0], 10);
}

function drape(k: Kit, m: Mat, top: V3[], drop: number[], waves = 5) {
  const n = k.pick(24, 10, 4), v = k.pick(8, 4, 1);
  const sample = (t: number) => {
    const f = t * (top.length - 1), i = Math.min(Math.floor(f), top.length - 2), u = f - i;
    return { p: [0, 1, 2].map((j) => top[i][j] + (top[i + 1][j] - top[i][j]) * u), d: drop[i] + (drop[i + 1] - drop[i]) * u };
  };
  const rows: V3[][] = [];
  for (let j = 0; j <= v; j++) rows.push(Array.from({ length: n + 1 }, (_, i): V3 => {
    const t = i / n, { p, d } = sample(t), s = 1 - j / v;
    return [p[0], p[1] - d * s, p[2] + Math.sin(t * waves * Math.PI * 2) * 0.05 * (0.3 + s)];
  }));
  k.grid(m, rows); k.grid(m, rows, { flip: true });
}

function head(k: Kit, x: number, y: number, z: number, s: number, yaw: number, hair: 'bun' | 'short' | 'long') {
  k.at(x, y, z, yaw, () => {
    k.cyl(bronze, 0, -0.3, -0.02, 0.1, 0.3, 10, 0.09);
    loft(k, bronze, [[0, -0.2, 0.06, 0.04, 0.05], [0, -0.15, 0.04, 0.1, 0.12], [0, -0.04, 0.01, 0.145, 0.18], [0, 0.08, 0, 0.16, 0.2], [0, 0.18, -0.01, 0.13, 0.16], [0, 0.24, -0.01, 0, 0]]);
    if (k.mid) {
      k.ball(bronze, 0, -0.02, 0.195, 0.028, 0.055, 0.04, 8);
      for (const g of [-1, 1]) {
        k.ball(dark, g * 0.06, 0.04, 0.172, 0.03, 0.016, 0.015, 8);
        k.ball(bronze, g * 0.06, 0.075, 0.18, 0.045, 0.015, 0.025, 8);
        k.ball(bronze, g * 0.155, 0.01, 0, 0.025, 0.05, 0.035, 8);
      }
      k.ball(dark, 0, -0.1, 0.172, 0.04, 0.01, 0.015, 8);
    }
    k.ball(dark, 0, 0.12, -0.04, 0.175, 0.15, 0.2, 14);
    if (hair !== 'short') {
      k.ball(dark, 0, 0.05, -0.08, 0.185, 0.17, 0.18, 14);
      k.ball(dark, 0, 0.02, -0.24, 0.09, 0.09, 0.08, 10);
      if (hair === 'long') k.ball(dark, 0, -0.12, -0.14, 0.15, 0.16, 0.1, 10);
    }
  }, s);
}

function hand(k: Kit, p: V3, dir: V3, s = 1) {
  const e: V3 = [p[0] + dir[0] * 0.2 * s, p[1] + dir[1] * 0.2 * s, p[2] + dir[2] * 0.2 * s];
  limb(k, bronze, [p, [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2, (p[2] + e[2]) / 2], e], [0.05 * s, 0.075 * s, 0.04 * s]);
  if (k.hi) limb(k, bronze, [p, [p[0] + dir[0] * 0.08, p[1] + 0.09 * s, p[2] + dir[2] * 0.08 + 0.02]], [0.03, 0.02]);
}

function alma(k: Kit) {
  loft(k, bronze, [[0, 0, 0.1, 0.5, 0.36], [0, 0.8, 0.1, 0.45, 0.32], [0, 1.7, 0.1, 0.4, 0.28], [0, 2.35, 0.1, 0.31, 0.22]], 14, 0.07);
  loft(k, bronze, [[0, 2.3, 0.1, 0.33, 0.24], [0, 2.42, 0.1, 0.33, 0.24]]);
  loft(k, bronze, [[0, 2.4, 0.1, 0.3, 0.21], [0, 2.7, 0.13, 0.36, 0.26], [0, 2.95, 0.1, 0.4, 0.23], [0, 3.1, 0.08, 0.36, 0.18], [0, 3.18, 0.08, 0.12, 0.1]]);
  const a0 = -Math.PI / 2 + 0.75, a1 = Math.PI * 1.5 - 0.75;
  loft(k, dark, [[0, 0.02, 0.08, 0.66, 0.46], [0, 1.2, 0.08, 0.6, 0.42], [0, 2.4, 0.08, 0.52, 0.36], [0, 3.0, 0.08, 0.5, 0.3], [0, 3.16, 0.08, 0.2, 0.16]], 12, 0.08, a0, a1);
  for (const g of [-1, 1]) {
    limb(k, dark, [[g * 0.44, 0.02, 0.4], [g * 0.38, 1.5, 0.38], [g * 0.34, 2.6, 0.34], [g * 0.3, 3.08, 0.26]], [0.08, 0.07, 0.07, 0.06]);
    limb(k, bronze, [[g * 0.36, 3.0, 0.08], [g * 0.85, 3.0, 0.25], [g * 1.25, 3.05, 0.5]], [0.12, 0.09, 0.06]);
    limb(k, dark, [[g * 0.36, 3.0, 0.08], [g * 0.7, 3.0, 0.16], [g * 0.95, 2.98, 0.24]], [0.16, 0.16, 0.17]);
    drape(k, dark, [[g * 0.4, 3.0, 0.2], [g * 0.7, 2.98, 0.28], [g * 0.95, 2.96, 0.36]], [1.3, 1.05, 0.6], 3);
    drape(k, dark, [[g * 0.4, 3.0, 0.0], [g * 0.7, 2.98, 0.06], [g * 0.95, 2.96, 0.12]], [1.3, 1.05, 0.6], 3);
    hand(k, [g * 1.25, 3.05, 0.5], [g * 0.9, 0.25, 0.35], 1.15);
  }
  if (k.mid) limb(k, dark, [[-0.36, 3.12, 0.18], [0, 3.02, 0.32], [0.36, 3.12, 0.18]], [0.05, 0.05, 0.05]);
  head(k, 0, 3.5, 0.1, 1.4, 0, 'bun');
}

function throne(k: Kit) {
  k.box(dark, -0.7, 0, -0.75, 0.7, 0.95, 0.05);
  k.box(dark, -0.72, 0.95, -0.8, 0.72, 2.3, -0.6, '');
  k.box(bronze, -0.8, 2.3, -0.85, 0.8, 2.45, -0.55, '');
  for (const g of [-1, 1]) {
    const x = g * 0.72;
    k.box(dark, x - 0.1, 0, -0.6, x + 0.1, 1.45, 0.15);
    limb(k, bronze, [[x, 0.05, 0.3], [x, 0.4, 0.22], [x, 0.8, 0.3], [x, 1.1, 0.2], [x, 1.45, 0.25]], [0.14, 0.1, 0.14, 0.1, 0.13]);
    k.tube(bronze, [[x - 0.13, 1.5, 0.25], [x + 0.13, 1.5, 0.25]], 0.16, 12);
    if (k.hi) for (const t of [-1, 0, 1]) k.ball(bronze, x + t * 0.08, 0.05, 0.42, 0.045, 0.05, 0.07, 6);
  }
}

function labor(k: Kit) {
  for (const g of [-1, 1]) {
    limb(k, dark, [[g * 0.19, 0.1, 0.02], [g * 0.2, 0.85, 0.06], [g * 0.17, 1.6, 0]], [0.13, 0.16, 0.2]);
    k.ball(bronze, g * 0.2, 0.07, 0.1, 0.1, 0.08, 0.18, 10);
  }
  loft(k, bronze, [[0, 1.5, 0, 0.3, 0.2], [0, 1.85, 0, 0.29, 0.2], [0, 2.3, 0.02, 0.4, 0.25], [0, 2.55, 0, 0.43, 0.22], [0, 2.68, 0, 0.14, 0.12]]);
  loft(k, dark, [[0, 0.8, 0.02, 0.4, 0.28], [0, 1.4, 0.02, 0.39, 0.27], [0, 1.85, 0.01, 0.32, 0.23]], 6, 0.05);
  loft(k, dark, [[0, 1.8, 0, 0.33, 0.24], [0, 1.92, 0, 0.33, 0.24]]);
  limb(k, bronze, [[-0.42, 2.5, 0], [-0.3, 2.1, 0.3], [0.3, 2.05, 0.3], [0.75, 2.2, -0.1]], [0.13, 0.11, 0.09, 0.07]);
  hand(k, [0.75, 2.2, -0.1], [0.8, 0.3, -0.5]);
  limb(k, bronze, [[0.42, 2.5, -0.02], [0.55, 2.05, -0.1], [0.6, 1.65, 0]], [0.13, 0.1, 0.07]);
  head(k, 0.03, 2.98, 0.02, 1.1, 0.7, 'short');
}

function learning(k: Kit) {
  loft(k, bronze, [[0, 0, 0, 0.42, 0.32], [0, 1.0, 0, 0.36, 0.27], [0, 1.8, 0, 0.3, 0.22], [0, 2.25, 0.02, 0.34, 0.23], [0, 2.5, 0, 0.36, 0.19], [0, 2.62, 0, 0.12, 0.1]], 12, 0.08);
  loft(k, dark, [[0.02, 1.25, 0.01, 0.42, 0.32], [0, 1.6, 0.01, 0.37, 0.28], [0, 1.85, 0, 0.32, 0.24]], 10, 0.08);
  loft(k, dark, [[0, 0.5, -0.02, 0.48, 0.38], [0, 1.6, -0.02, 0.42, 0.32], [0, 2.45, -0.02, 0.42, 0.26], [0, 2.6, -0.02, 0.18, 0.14]], 9, 0.08, -0.9, Math.PI + 0.6);
  drape(k, dark, [[-0.3, 2.5, 0.2], [0.05, 2.2, 0.3], [0.38, 1.9, 0.2]], [0.25, 0.4, 0.5], 3);
  limb(k, dark, [[0.36, 2.45, 0], [0.62, 2.05, 0.02], [0.36, 1.8, 0.18]], [0.13, 0.13, 0.08]);
  drape(k, dark, [[0.4, 2.3, 0], [0.62, 2.05, 0.02]], [0.9, 0.8], 2);
  limb(k, bronze, [[-0.36, 2.45, 0], [-0.55, 2.15, -0.15], [-0.8, 2.2, -0.3]], [0.1, 0.08, 0.06]);
  hand(k, [-0.8, 2.2, -0.3], [-0.9, 0.3, -0.3]);
  head(k, -0.03, 2.9, 0.02, 1.05, -0.6, 'long');
}

const CX = -100.5, CZ = -267;

export default {
  key: 'alma_mater',
  name: 'Alma Mater',
  ref: [CX - 3, CZ - 3, CX + 3, CZ + 3],
  match: /^(the )?alma mater( statue| sculpture)?$/,
  site: true,
  rigid: true,
  ownCollision: true,
  height: 5.5,
  range: 0.5,
  view: [-0.64, -0.77],
  build(k) {
    k.ao = 0;
    k.face(CX, CZ, -0.643, -0.766, () => {
      k.box(paving, -2.7, -1, -1.8, 2.7, 0.18, 2.6);
      k.solid(-2.7, -1, -1.8, 2.7, 0.18, 2.6);
      k.at(0, 0.18, 0, 0, () => {
        const block = (w: number, d0: number, d1: number, y0: number, y1: number) => k.box(granite, -w, y0, d0, w, y1, d1);
        block(2.15, -1.1, 0.9, 0, 0.22); block(1.35, -1.1, 1.25, 0, 0.24);
        block(2.0, -1.0, 0.8, 0.22, 0.36); block(1.22, -1.0, 1.12, 0.24, 0.38);
        block(1.9, -0.9, 0.7, 0.36, 1.5); block(1.12, -0.92, 1.02, 0.38, 1.52);
        k.solid(-1.95, 0, -0.95, 1.95, 5.2, 0.75); k.solid(-1.15, 0, -0.95, 1.15, 5.2, 1.05);
        k.sign({ text: 'ALMA MATER', fg: 0xb9b6b0 }, 0, 1.2, 1.7, 0.24, 1.03);
        k.sign({ text: 'TO THY HAPPY CHILDREN\nOF THE FUTURE\nTHOSE OF THE PAST\nSEND GREETINGS', fg: 0xa8a59f }, 0, 0.8, 1.3, 0.5, 1.03);
        if (k.mid) k.box(bronze, -0.3, 0, 1.8, 0.3, 0.02, 2.1);
        k.box(dark, -1.85, 1.5, -0.85, 1.85, 1.66, 0.65);
        k.box(dark, -1.08, 1.5, -0.86, 1.08, 1.67, 0.98);
        k.at(0, 1.66, 0.1, 0, () => {
          throne(k);
          k.at(0, 0, 0.35, 0, () => alma(k));
          k.at(-1.38, 0, -0.35, 0.4, () => labor(k), 1.06);
          k.at(1.38, 0, -0.35, -0.4, () => learning(k), 1.06);
        });
        k.light([0, 0.6, 3], 0xffd9a8, 1.2, 10);
      });
    });
  },
} satisfies Model;
