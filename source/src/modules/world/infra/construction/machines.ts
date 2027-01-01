import { pallet } from './yard.ts';
import { C, GLASS, RUBBER, matte, metal, paint, wood, type Mat, type Mdl } from './model.ts';

const DARK = paint(0x3a3c3e, 0.3), BLACK = matte(0x262626), GREY = paint(0x6c6f72, 0.4);
const lampHead = (m: Mdl, x: number, y: number, z: number) => {
  if (m.far) return;
  m.mat(BLACK).box(x, y, z, 0.16, 0.13, 0.1, 0.02);
  m.mat(matte(0xe8eef2, 0)).box(x, y + 0.015, z - 0.052, 0.13, 0.1, 0.01, 0);
};
const WORN: Mat = ['tinted', 0x55504a, 0.5];
const arc = (cz: number, cy: number, r: number, a0: number, a1: number, n: number) => Array.from({ length: n + 1 }, (_, i) => { const t = a0 + ((a1 - a0) * i) / n; return [cz + Math.cos(t) * r, cy + Math.sin(t) * r]; });

function bend(p: number[][], r: number) {
  const out = [p[0]];
  for (let i = 1; i < p.length - 1; i++) {
    const q = p[i], toward = (o: number[]) => { const l = Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2]) || 1, t = Math.min(0.45, r / l); return q.map((v, j) => v + (o[j] - v) * t); };
    const a = toward(p[i - 1]), b = toward(p[i + 1]);
    for (const t of [0, 0.5, 1]) out.push(q.map((v, j) => a[j] * (1 - t) ** 2 + v * 2 * t * (1 - t) + b[j] * t * t));
  }
  return [...out, p[p.length - 1]];
}
const mix2 = (a: number[], b: number[], t: number) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
function limb(m: Mdl, pts: number[][], h: number[], x: number, w: number) {
  if (m.far) { for (let i = 1; i < pts.length; i++) m.bar([x, pts[i - 1][1], pts[i - 1][0]], [x, pts[i][1], pts[i][0]], w, h[i - 1] + h[i]); return; }
  const L: number[][] = [], R: number[][] = [], n = pts.length;
  pts.forEach((p, i) => {
    const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]), nz = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l;
    const ext = i === 0 ? -h[i] * 0.6 : i === n - 1 ? h[i] * 0.6 : 0, q = [p[0] + ny * ext, p[1] - nz * ext], e = ext ? 0.7 : 1;
    L.push([q[0] + nz * h[i] * e, q[1] + ny * h[i] * e]); R.push([q[0] - nz * h[i] * e, q[1] - ny * h[i] * e]);
  });
  m.prof([...L, ...R.reverse()], x - w / 2, x + w / 2, 0.035);
}

function cab(m: Mdl, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, body: Mat, rake = 0.12) {
  const xm = (x0 + x1) / 2, w = x1 - x0, d = z1 - z0, zm = (z0 + z1) / 2, sill = y0 + 0.5, waist = y0 + 0.7;
  const zf = (y: number) => z0 + 0.03 + (Math.max(0, y - waist) / (y1 - 0.08 - waist)) * rake;
  if (m.far) { m.mat(GLASS).box(xm, y0, zm, w, y1 - y0, d, 0, false); return; }
  if (m.glazed) {
    m.mat(GLASS, 1.35).box(xm, y0, zm, w - 0.08, 0.7, d - 0.05, 0, false);
    interior(m, xm, waist, zm, w, d, y1);
    const a = x0 + 0.04, b = x1 - 0.04, t = y1 - 0.1, f0 = zf(waist), f1 = zf(t), r = z1 - 0.03;
    m.pane([[a, waist, f0], [b, waist, f0], [b, t, f1], [a, t, f1]], [0, 0.1, -1]);
    m.pane([[a, waist, r], [b, waist, r], [b, t, r], [a, t, r]], [0, 0, 1]);
    m.pane([[a, waist, f0], [a, waist, r], [a, t, r], [a, t, f1]], [-1, 0, 0]);
    m.pane([[b, waist, f0], [b, waist, r], [b, t, r], [b, t, f1]], [1, 0, 0]);
  } else m.mat(GLASS, 1.35).prof([[z0 + 0.03, y0], [z1 - 0.02, y0], [z1 - 0.02, y1 - 0.08], [z0 + rake + 0.03, y1 - 0.08], [z0 + 0.03, waist]], x0 + 0.04, x1 - 0.04, 0);
  m.mat(body);
  m.box(xm, y0, zm, w, 0.14, d, 0.03);
  m.soft([[z0 + rake - 0.12, y1 - 0.12], [z1 + 0.01, y1 - 0.12], [z1 + 0.01, y1], [z0 + rake, y1], [z0 + rake - 0.12, y1 - 0.07]], x0 - 0.02, x1 + 0.02, 0.05, 0.03);
  m.box(xm, y0, z1 - 0.04, w, 0.7, 0.1, 0.02);
  for (const s of [x0 + 0.04, x1 - 0.04]) {
    m.box(s, y0 + 0.1, (zm + 0.1 + z1) / 2, 0.07, 0.62, z1 - zm - 0.1, 0);
    m.mat(DARK).bar([s, y0 + 0.1, z0 + 0.03], [s, waist, z0 + 0.03], 0.08);
    m.rbar([s, waist, z0 + 0.03], [s, y1 - 0.1, z0 + rake + 0.03], 0.07);
    m.rbar([s, y0 + 0.1, zm + 0.1], [s, y1 - 0.1, zm + 0.1], 0.08, 0.07);
    m.bar([s, y1 - 0.14, z0 + rake + 0.03], [s, y1 - 0.14, z1], 0.08, 0.06);
    m.rbar([s, y0 + 0.1, z1 - 0.04], [s, y1 - 0.1, z1 - 0.04], 0.1);
    m.bar([s, m.glazed ? waist : sill, m.glazed ? z0 : zm + 0.1], [s, m.glazed ? waist : sill, z1], 0.07, 0.05);
    m.mat(body);
  }
  m.mat(DARK).bar([x0 + 0.05, waist, z0 + 0.02], [x1 - 0.05, waist, z0 + 0.02], 0.05);
  m.fine(() => {
    m.mat(DARK).bar([xm - 0.1, y0 + 0.75, zf(y0 + 0.75) - 0.03], [xm + 0.2, y1 - 0.4, zf(y1 - 0.4) - 0.03], 0.02);
    m.bar([x0 + 0.05, y1 - 0.14, z1 - 0.03], [x1 - 0.05, y1 - 0.14, z1 - 0.03], 0.06);
    m.mat(metal(C.galv)).box(x0 - 0.02, y0 + 0.85, zm, 0.04, 0.03, 0.14, 0);
    m.mat(DARK).pipe(bend([[x0, y0 + 0.45, z0 + 0.12], [x0 - 0.07, y0 + 0.5, z0 + 0.12], [x0 - 0.07, y0 + 1.2, zf(y0 + 1.2) + 0.1], [x0, y0 + 1.25, zf(y0 + 1.25) + 0.1]], 0.04), 0.018);
    m.pipe([[x0, y1 - 0.2, z0 + 0.2], [x0 - 0.25, y1 - 0.22, z0 + 0.05], [x0 - 0.28, y1 - 0.3, z0 + 0.03]], 0.012); m.rbox(x0 - 0.28, y1 - 0.42, z0 + 0.03, 0.14, 0.24, 0.04, 0, -0.3, 0.015);
    for (const y of [y0 + 0.4, y1 - 0.5]) m.box(x0 - 0.01, y, zm + 0.1, 0.04, 0.1, 0.04, 0);
  });
}

function interior(m: Mdl, x: number, y: number, z: number, w: number, d: number, top: number) {
  const seat = matte(0x4a4c50, 0.2), trim = matte(0x2c2d2f, 0.1);
  m.mat(matte(0x6a6a68, 0), 0.8).box(x, top - 0.16, z + 0.1, w - 0.2, 0.04, d - 0.5, 0);
  m.mat(seat).rbox(x, y + 0.3, z + 0.3, 0.46, 0.62, 0.12, 0.14, 0, 0.04);
  m.rbox(x, y + 0.7, z + 0.36, 0.26, 0.18, 0.1, 0.1, 0, 0.04);
  m.box(x, y, z + 0.05, 0.48, 0.08, 0.48, 0.03, false);
  m.mat(matte(0xa8b040, 0.3)).rbox(x + 0.05, y + 0.42, z + 0.29, 0.3, 0.36, 0.16, 0.14, 0, 0.02);
  for (const s of [-1, 1]) {
    m.mat(trim).box(x + s * 0.32, y, z + 0.05, 0.13, 0.22, 0.55, 0.03, false);
    m.bar([x + s * 0.3, y + 0.22, z - 0.16], [x + s * 0.29, y + 0.38, z - 0.2], 0.035, 0.04);
    m.bar([x + s * 0.12, y, z - d / 2 + 0.35], [x + s * 0.12, y + 0.22, z - d / 2 + 0.4], 0.03);
  }
  m.rbox(x + w / 2 - 0.2, y + 0.3, z - d / 2 + 0.22, 0.2, 0.15, 0.05, -0.2, 0.4, 0.01);
  m.bar([x + w / 2 - 0.15, y, z - d / 2 + 0.2], [x + w / 2 - 0.2, y + 0.25, z - d / 2 + 0.22], 0.03);
}

function bucket(m: Mdl, x: number, y: number, z: number, w: number, s: number, tilt: number, col: Mat) {
  const c = Math.cos(tilt), n = Math.sin(tilt), R = (p: number[]) => [z + (p[0] * c - p[1] * n) * s, y + (p[0] * n + p[1] * c) * s];
  const raw = m.far ? [[-0.1, 0.1], [0.3, 0.15], [1.0, -0.5], [0.95, -1.0], [0.6, -1.35], [0.0, -1.4]] : [[-0.12, 0.08], ...arc(0.3, -0.62, 0.75, 1.55, -1.7, m.hi ? 14 : 7), [-0.08, -1.4]];
  const outer = raw.map(R);
  const shell = [...outer, ...raw.map((p) => R([0.3 + (p[0] - 0.3) * 0.93, -0.62 + (p[1] + 0.62) * 0.93])).reverse()];
  const cheek = m.far ? outer : [...outer, ...[[0.02, -1.05], [0.14, -0.65], [0.08, -0.25]].map(R)];
  m.mat(col);
  for (const e of [x - w / 2, x + w / 2 - 0.05]) m.prof(cheek, e, e + 0.05, 0.012);
  m.mat(col, 0.85).prof(shell, x - w / 2 + 0.02, x + w / 2 - 0.02, 0);
  if (m.far) return;
  if (m.hi) {
    m.mat(metal(0x6a625a, 0.2)).prof([...arc(0.3, -0.62, 0.705, 0.9, -1.68, 10), ...arc(0.3, -0.62, 0.685, -1.68, 0.9, 10)].map(R), x - w / 2 + 0.05, x + w / 2 - 0.05, 0);
    for (const o of [-0.32, -0.11, 0.11, 0.32]) m.mat(metal(0x5c554e, 0.2)).prof([...arc(0.3, -0.62, 0.785, 0.8, -1.6, 10), ...arc(0.3, -0.62, 0.74, -1.6, 0.8, 10)].map(R), x + o * w - 0.05, x + o * w + 0.05, 0);
    for (const e of [x - w / 2 - 0.02, x + w / 2]) m.mat(col, 1.2).prof([...arc(0.3, -0.62, 0.72, 0.3, -1.6, 8), [0.05, -1.3], ...arc(0.3, -0.62, 0.5, -1.6, 0.3, 8)].map(R), e, e + 0.02, 0);
  }
  m.mat(col, 1.1).soft([[-0.16, 0.0], [0.3, -0.05], [0.34, 0.1], [-0.1, 0.14]].map(R), x - w / 2 - 0.01, x + w / 2 + 0.01, 0.04, 0.015);
  for (const o of [-0.22, 0.22]) m.soft([[-0.16, 0.08], [0.1, -0.25], [0.6, 0.0], [0.34, 0.26], [-0.08, 0.18]].map(R), x + o - 0.025, x + o + 0.025, 0.08, 0.01);
  for (const e of [x - w / 2 - 0.025, x + w / 2]) m.mat(col, 0.75).prof([[0.1, -0.85], [0.0, -1.0], [-0.08, -1.4], [0.14, -1.38], [0.2, -0.95]].map(R), e, e + 0.025, 0);
  const tip = R([-0.1, -1.41]), lip = R([0.25, -1.39]);
  m.mat(metal(0x7a766e, 0.2)).prof([tip, lip, R([0.25, -1.31]), R([-0.1, -1.35])], x - w / 2, x + w / 2, 0);
  for (let i = 0; i < 5; i++) {
    const tx = x - w / 2 + 0.1 + (i * (w - 0.2)) / 4;
    m.mat(col, 0.9).prof([R([0.15, -1.29]), R([0.15, -1.44]), R([-0.14, -1.43]), R([-0.14, -1.32])], tx - 0.06, tx + 0.06, 0.01);
    m.mat(metal(0x8a867e, 0.15)).prof([R([-0.12, -1.43]), R([-0.38, -1.4]), R([-0.38, -1.37]), R([-0.12, -1.325])], tx - 0.045, tx + 0.045, 0.01);
  }
}

export function excavator(m: Mdl, col = 0xe8a000, pose = 0) {
  const Y = paint(col, 0.25);
  const cz = 1.2;
  m.track(-1.2, cz, 4.4, 0.6, 0.95); m.track(1.2, cz, 4.4, 0.6, 0.95);
  m.mat(['tinted', 0x4a433c, 0.5]).soft([[cz - 1.0, 0.4], [cz + 1.0, 0.4], [cz + 0.8, 0.85], [cz - 0.8, 0.85]], -1.0, 1.0, 0.1, 0.03);
  m.mat(DARK);
  m.post(0, 0.9, cz, 0.85, 0.2, 16);
  m.sub(0, 1.08, cz, pose ? -0.45 : 0.25, () => {
    m.mat(DARK).box(0, -0.05, 0.4, 2.4, 0.15, 3.0, 0.02);
    m.mat(Y).box(0, 0.05, 0.35, 2.7, 0.27, 3.3, 0.04);
    m.mat(DARK).soft([[1.95, 0], [2.25, 0.12], [2.45, 0.45], [2.45, 1.05], [2.32, 1.2], [1.95, 1.2]], -1.38, 1.38, 0.22, 0.1);
    m.mat(Y).soft([[-0.1, 0.3], [2.05, 0.3], [2.05, 1.2], [1.85, 1.32], [0.9, 1.32], [0.7, 1.1], [0.1, 1.1], [-0.1, 0.9]], 0.35, 1.35, 0.14, 0.05);
    m.soft([[0.75, 0.3], [2.05, 0.3], [2.05, 1.2], [1.85, 1.32], [0.95, 1.32], [0.75, 1.15]], -1.35, 0.4, 0.14, 0.05);
    m.soft([[-1.35, 0.3], [-0.08, 0.3], [-0.08, 0.95], [-0.9, 0.95], [-1.35, 0.7]], 0.45, 1.35, 0.12, 0.04);
    cab(m, -1.35, -0.4, 0.28, 2.0, -1.35, 0.7, Y);
    if (!m.far) {
      m.mat(['louver', 0x555555, 0.3]);
      m.box(1.355, 0.5, 1.4, 0.02, 0.55, 0.9, 0); m.box(-1.355, 0.5, 1.4, 0.02, 0.55, 0.9, 0); m.box(0, 1.3, 1.4, 1.4, 0.02, 0.7, 0);
      m.mat(DARK).box(1.352, 0.82, 0.35, 0.01, 0.16, 0.7, 0); m.box(1.352, 0.62, -0.55, 0.01, 0.12, 0.7, 0);
      m.mat(Y).box(0, 0.8, 2.452, 1.6, 0.12, 0.01, 0);
      for (let i = -4; i <= 4; i++) m.mat(matte(i % 2 ? 0xd8d4c8 : 0xb02a1c, 0.3)).rbox(i * 0.22, 0.62, 2.455, 0.2, 0.14, 0.01, 0, 0, 0, 0.5);
      for (const z of [-1.0, -0.5]) m.mat(DARK).box(1.42, 0.05, z, 0.16, 0.04, 0.4, 0);
      m.mat(metal(0x55504a, 0.5)).pipe(bend([[0.7, 1.3, 1.6], [0.7, 1.75, 1.6], [0.7, 1.85, 1.72]], 0.08), 0.055, 10);
      m.mat(BLACK).lathe(1.0, 0.95, -0.5, [[0.08, 0], [0.08, 0.3], [0.14, 0.32], [0.14, 0.45], [0, 0.48]], 12);
      m.fine(() => {
        m.mat(GREY).pipe(bend([[1.36, 0.5, -1.42], [1.36, 1.65, -1.42], [1.28, 1.65, -1.25], [1.28, 1.7, 0.3], [1.28, 1.05, 0.4]], 0.12), 0.022);
        m.pipe(bend([[-1.15, 1.3, 1.0], [-1.15, 1.8, 1.0], [-1.15, 1.8, 1.8], [-1.15, 1.3, 1.8]], 0.12), 0.022);
        m.tube([1.28, 0.95, -0.6], [1.28, 1.67, -0.6], 0.02);
        for (const sx of [-1.353, 1.353]) { m.mat(BLACK); for (const z of [0.88, 1.95]) m.box(sx, 0.35, z, 0.008, 0.75, 0.012, 0); m.mat(metal(C.galv)).box(sx, 0.7, 0.95, 0.03, 0.12, 0.04, 0); }
        for (const z of [-0.95, -0.15]) { m.mat(BLACK).box(1.353, 0.35, z, 0.008, 0.5, 0.012, 0); }
        m.mat(matte(0xa02018, 0.2)).post(-0.25, 1.3, 0.95, 0.07, 0.4);
        m.mat(Y).box(-0.875, 2.0, -1.0, 0.8, 0.05, 0.05, 0);
        m.mat(matte(0xff8a00, 0)).post(0.9, 1.3, 1.0, 0.07, 0.14);
      });
      lampHead(m, -0.875, 2.0, -1.1); lampHead(m, 1.0, 0.95, -0.85);
    }
    const lift = pose ? 1.0 : 0, reach = pose ? 0.6 : 0;
    const F = [-0.7, 1.0], K = [-2.7, 3.25 + lift * 0.4], T = [-4.9 - reach, 2.55 + lift], Hk = [T[0] - 0.5 + (pose ? -0.3 : 0.6), pose ? 1.0 : 0.1];
    m.mat(Y);
    m.prof([[F[0] - 0.6, 0.28], [F[0] + 0.8, 0.28], [F[0] + 0.8, 0.9], [F[0] + 0.1, F[1] + 0.2], [F[0] - 0.25, F[1]]], -0.36, 0.36, 0.03);
    const curve = (i: number) => { const t = i / 12, b1 = mix2(F, K, 0.72), b2 = mix2(K, T, 0.35); if (t <= 0.25) return mix2(F, b1, t * 4); if (t >= 0.75) return mix2(b2, T, t * 4 - 3); const q = t * 2 - 0.5; return mix2(mix2(b1, K, q), mix2(K, b2, q), q); };
    const NB = 12, boom = Array.from({ length: NB + 1 }, (_, i) => curve(i)), depth = boom.map((_, i) => [0.19, 0.22, 0.25, 0.28, 0.3, 0.31, 0.31, 0.3, 0.28, 0.25, 0.22, 0.19, 0.16][i]);
    const over = (i: number, o: number) => { const p = boom[Math.max(0, i - 1)], q = boom[Math.min(NB, i + 1)], l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [boom[i][0] + ((q[1] - p[1]) / l) * o, boom[i][1] - ((q[0] - p[0]) / l) * o]; };
    if (m.far) limb(m, [F, boom[4], boom[8], T], [0.2, 0.3, 0.28, 0.16], 0, 0.56); else limb(m, boom, depth, 0, 0.56);
    const back = [T[0] + (T[0] - Hk[0]) * 0.3, T[1] + (T[1] - Hk[1]) * 0.3];
    limb(m, [back, mix2(back, T, 0.6), T, mix2(T, Hk, 0.5), Hk], [0.13, 0.2, 0.27, 0.2, 0.13], 0, 0.4);
    if (m.hi) for (const [p, r, w] of [[F, 0.2, 0.6], [T, 0.2, 0.6], [Hk, 0.14, 0.44], [back, 0.14, 0.42]] as [number[], number, number][]) m.cyl([-w / 2, p[1], p[0]], [w / 2, p[1], p[0]], r, 14);
    const tilt = pose ? 0.55 : -0.25, piv = [Hk[0] + Math.cos(tilt) * 0.2 - Math.sin(tilt) * 0.12, Hk[1] + Math.sin(tilt) * 0.2 + Math.cos(tilt) * 0.12];
    bucket(m, 0, Hk[1], Hk[0], 1.1, 0.85, tilt, WORN);
    if (m.far) { m.mat(DARK).tube([0, 0.6, F[0] - 0.4], [0, K[1] - 0.4, K[0]], 0.08); return; }
    const pin = (p: number[], w: number, r = 0.07) => m.mat(metal(0x9a9a98, 0.3)).cyl([-w / 2, p[1], p[0]], [w / 2, p[1], p[0]], r, 10);
    const lift1 = boom[3];
    for (const s of [-0.4, 0.4]) { m.mat(Y).ram([s, 0.45, F[0] - 0.45], [s, lift1[1] - 0.1, lift1[0]], 0.09); m.box(s * 0.9, 0.35, F[0] - 0.45, 0.08, 0.2, 0.25, 0.02); }
    pin([lift1[0], lift1[1] - 0.1], 0.95, 0.08);
    const a = over(6, 0.5);
    m.mat(Y); for (const e of [-0.16, 0.12]) m.soft([over(4, 0.2), over(8, 0.2), [a[0] - 0.12, a[1] + 0.1], [a[0] + 0.12, a[1] + 0.1]], e, e + 0.04, 0.1, 0.01);
    m.ram([0, a[1], a[0]], [0, back[1] + 0.02, back[0] + 0.02], 0.1);
    pin(a, 0.38, 0.05);
    const dd = [back[1] - Hk[1], -(back[0] - Hk[0])], dl = Math.hypot(dd[0], dd[1]), off = (p: number[], o: number) => [p[0] + (dd[0] / dl) * o, p[1] + (dd[1] / dl) * o];
    const sg = off(T, 1)[0] < T[0] ? 1 : -1;
    const r0 = off(mix2(T, Hk, 0.05), 0.4 * sg), r1 = off(mix2(T, Hk, 0.85), 0.5 * sg), r2 = mix2(T, Hk, 0.88);
    { const q0 = off(mix2(T, Hk, -0.05), 0.15 * sg), q1 = off(mix2(T, Hk, 0.2), 0.18 * sg); m.mat(Y).prof([q0, q1, off(r0, 0.08 * sg)], -0.14, 0.14, 0); }
    m.mat(Y).ram([0, r0[1], r0[0]], [0, r1[1], r1[0]], 0.085);
    for (const s of [-0.24, 0.24]) { m.bar([s, r2[1], r2[0]], [s, r1[1], r1[0]], 0.06, 0.1); m.bar([s * 0.7, r1[1], r1[0]], [s * 0.7, piv[1], piv[0]], 0.06, 0.1); }
    pin(F, 0.85, 0.09); pin(T, 0.7); pin(Hk, 0.6); pin(r1, 0.6, 0.05); pin(back, 0.36, 0.06); pin(r0, 0.36, 0.06); pin(piv, 0.5, 0.05); pin(r2, 0.56, 0.04);
    if (m.hi) for (const s of [-1, 1]) {
      const [e0, e1] = s < 0 ? [-0.3, -0.27] : [0.27, 0.3], I = [4, 5, 6, 7, 8];
      m.mat(Y, 0.95).prof([...I.map((i) => over(i, depth[i] - 0.07)), ...[...I].reverse().map((i) => over(i, -depth[i] + 0.07))], e0, e1, 0);
      m.mat(DARK).prof([over(1, 0.1), over(3, 0.12), over(3, -0.1), over(1, -0.08)], s < 0 ? -0.286 : 0.28, s < 0 ? -0.28 : 0.286, 0);
    }
    lampHead(m, 0.36, boom[2][1], boom[2][0] - 0.3);
    m.fine(() => {
      const at = (x: number, p: number[]) => [x, p[1], p[0]];
      for (const sg2 of [-1, 1]) for (const k of [0.2, 0.25]) {
        const s = k * sg2, o = (i: number, e = 0.035) => at(s, over(i, depth[i] + e)), g = off(mix2(T, Hk, 0.3), (k - 0.22) * 1.5);
        m.mat(metal(0x6c6c6a, 0.2)).pipe([2, 3, 4, 5, 6, 7, 8, 9, 10].map((i) => o(i)), 0.02, 5);
        m.mat(RUBBER).pipe(bend([[s, 1.0, 0.6], [s, 1.2, -0.3], o(1, 0.1), o(2)], 0.25), 0.024, 6);
        m.pipe(bend([o(10), at(s * 1.3, over(11, 0.3)), at(s * 1.3, mix2(T, over(11, 0.3), -0.25)), at(s * 0.95, off(mix2(T, Hk, 0.12), 0.05 * sg + (k - 0.22))), at(s * 0.92, g)], 0.25), 0.024, 6);
        m.mat(metal(0x6c6c6a, 0.2)).tube(at(s * 0.92, g), at(s * 0.92, off(mix2(T, Hk, 0.6), (k - 0.22) * 1.5)), 0.02, 5);
      }
      m.mat(DARK); for (const i of [3, 6, 9, 10]) { const p = over(i, depth[i] + 0.04); m.box(0, p[1] - 0.04, p[0], 0.56, 0.03, 0.05, 0); }
    });
  });
}

function scoop(m: Mdl, w: number, z: number, y: number, s: number, col: Mat) {
  const P = (a: number[]) => [z + a[0] * s, y + a[1] * s];
  const out = [[0, 0.02], [0.45, 0.02], [0.7, 0.15], [0.8, 0.45], [0.72, 0.8], [0.55, 0.92]];
  m.mat(col).prof([...out, ...out.map((p, i) => [p[0] - (i ? 0.05 : 0) + (i ? 0 : 0.02), p[1] + (i < 3 ? 0.05 : -0.02)]).reverse()].map(P), -w / 2, w / 2, 0);
  for (const e of [-w / 2, w / 2 - 0.04]) m.prof(out.map(P), e, e + 0.04, 0.01);
  if (!m.far) m.mat(metal(0x9a9894, 0.5)).box(0, y, z + 0.06, w, 0.05 * s + 0.01, 0.2 * s, 0.01);
}

export function skidSteer(m: Mdl, col = C.white, trim = C.orange) {
  const W = paint(col, 0.35), T = paint(trim, 0.3);
  const o = 0.4;
  for (const s of [-1, 1]) for (const z of [-0.5, 0.65]) m.wheel(s * 0.75, 0.41, z + o, 0.41, 0.32, s, trim);
  m.mat(DARK).box(0, 0.22, o + 0.15, 1.15, 0.45, 2.3, 0.04);
  m.mat(W).soft([[o + 0.7, 0.3], [o + 1.35, 0.35], [o + 1.45, 0.6], [o + 1.45, 1.25], [o + 1.3, 1.4], [o + 0.7, 1.4]], -0.85, 0.85, 0.15, 0.06);
  cab(m, -0.5, 0.5, 0.65, 2.05, o - 0.65, o + 0.75, DARK, 0.1);
  if (!m.far) {
    m.mat(['louver', 0x4a4a4a, 0.3]).box(0, 0.55, o + 1.455, 1.1, 0.55, 0.02, 0);
    m.mat(T).box(0, 1.12, o + 1.46, 1.3, 0.08, 0.02, 0);
    for (const s of [-1, 1]) m.mat(matte(0xa01810, 0)).box(s * 0.7, 0.95, o + 1.46, 0.1, 0.2, 0.03, 0);
    lampHead(m, -0.35, 2.05, o - 0.55); lampHead(m, 0.35, 2.05, o - 0.55);
  }
  for (const s of [-0.68, 0.68]) {
    m.mat(W).prof([[o + 0.85, 1.2], [o + 1.4, 1.2], [o + 1.1, 1.85], [o + 0.9, 1.85]], s - 0.08, s + 0.08, 0.02);
    m.mat(T);
    limb(m, [[o + 1.0, 1.75], [o - 0.55, 1.2], [o - 1.1, 0.3]], [0.1, 0.11, 0.07], s, 0.12);
    if (!m.far) {
      m.mat(DARK).ram([s, 0.95, o + 0.75], [s, 1.35, o - 0.1], 0.045);
      m.ram([s * 0.8, 1.25, o - 0.75], [s * 0.8, 0.65, o - 1.12], 0.04);
      m.mat(metal(C.galv, 0.3)).cyl([s - 0.11, 1.75, o + 1.0], [s + 0.11, 1.75, o + 1.0], 0.05, 8);
    }
  }
  m.mat(DARK).box(0, 0.2, o - 1.12, 1.3, 0.45, 0.1, 0.02);
  scoop(m, 1.9, o - 1.85, 0.0, 0.88, WORN);
  if (m.far) return;
  for (const s of [-0.745, 0.745]) { m.mat(W, 1).rbar([s, 1.55, o + 0.45], [s, 1.3, o - 0.25], 0.01, 0.08); m.mat(metal(C.galv, 0.3)).cyl([s - 0.02, 1.2, o - 0.55], [s + 0.03, 1.2, o - 0.55], 0.04, 8); }
  m.fine(() => {
    m.mat(DARK); for (const s of [-0.505, 0.505]) for (let k = 0; k < 6; k++) m.bar([s, 1.2, o - 0.4 + k * 0.17], [s, 1.9, o - 0.38 + k * 0.17], 0.015);
    for (const s of [-0.505, 0.505]) for (let k = 0; k < 4; k++) m.bar([s, 1.3 + k * 0.17, o - 0.55], [s, 1.3 + k * 0.17, o + 0.6], 0.015);
    m.mat(RUBBER).pipe(bend([[0.6, 1.6, o + 1.1], [0.6, 1.83, o + 0.9], [0.6, 1.34, o - 0.55], [0.6, 0.8, o - 0.95]], 0.15), 0.015);
  });
  m.mat(DARK).box(0, 0.62, o - 0.8, 0.6, 0.04, 0.2, 0);
}

export function telehandler(m: Mdl) {
  const Y = paint(C.amber, 0.3), o = 1.6;
  for (const s of [-1, 1]) for (const z of [-1.6, 1.6]) m.wheel(s * 1.0, 0.68, z + o, 0.68, 0.45, s, C.dark);
  m.mat(DARK).box(0, 0.6, o, 1.0, 0.6, 4.9, 0.05);
  for (const z of [-1.6, 1.6]) m.box(0, 0.55, z + o, 1.7, 0.28, 0.35, 0.03);
  m.mat(Y).soft([[o - 0.95, 0.75], [o + 0.95, 0.75], [o + 0.95, 1.5], [o + 0.7, 1.65], [o - 0.7, 1.65], [o - 0.95, 1.4]], 0.5, 1.2, 0.18, 0.07);
  m.box(0, 0.65, o + 2.45, 1.6, 0.7, 0.4, 0.06);
  for (const s of [-1, 1]) for (const z of [-1.6, 1.6]) m.mat(BLACK).prof([...arc(z + o, 0.68, 0.78, 0.5, 2.64, m.far ? 3 : 8), ...arc(z + o, 0.68, 0.74, 2.64, 0.5, m.far ? 3 : 8)], s * 1.0 - 0.25, s * 1.0 + 0.25, 0);
  cab(m, -1.22, -0.4, 0.85, 2.5, o - 0.95, o + 0.9, Y, 0.35);
  const A = [o + 2.3, 1.9], B = [o - 4.2, 4.6];
  m.mat(Y).prof([[o + 1.6, 1.1], [o + 2.5, 1.1], [o + 2.55, 2.1], [o + 2.2, 2.2]], -0.3, 0.4, 0.03);
  limb(m, [A, mix2(A, B, 0.6)], [0.26, 0.24], 0.05, 0.46);
  m.mat(paint(0x4a4c4e, 0.3)); limb(m, [mix2(A, B, 0.55), B], [0.2, 0.19], 0.05, 0.36);
  const tip = B;
  m.mat(DARK).ram([0.05, 1.1, o - 0.6], [0.05, mix2(A, B, 0.5)[1] - 0.25, mix2(A, B, 0.5)[0]], 0.11);
  limb(m, [tip, [tip[0] - 0.35, tip[1] - 0.75]], [0.18, 0.12], 0.05, 0.3);
  const fz = tip[0] - 0.45, fy = tip[1] - 1.3;
  for (const y of [0.1, 0.55]) m.box(0.05, fy + y, fz, 1.3, 0.12, 0.1, 0.01);
  m.box(0.05, fy + 1.05, fz, 1.3, 0.06, 0.06, 0);
  for (const x of [-0.6, 0.7]) m.box(x, fy + 0.1, fz, 0.07, 1.0, 0.07, 0);
  for (const x of [-0.35, 0.45]) { m.box(x, fy - 0.1, fz - 0.06, 0.12, 0.8, 0.05, 0); m.box(x, fy - 0.1, fz - 0.6, 0.12, 0.05, 1.1, 0); }
  m.sub(0.05, fy - 0.05, fz - 0.65, Math.PI / 2, () => pallet(m, 1));
  if (m.far) return;
  m.mat(['louver', 0x4a4a4a, 0.3]).box(1.205, 1.0, o + 0.2, 0.02, 0.4, 0.9, 0);
  m.mat(DARK).box(-1.15, 0.45, o, 0.25, 0.05, 0.6, 0);
  m.mat(matte(0xff8a00, 0)).post(-0.8, 2.5, o + 0.6, 0.07, 0.14);
  m.fine(() => { m.mat(RUBBER).pipe([[0.3, 1.9, o + 1.8], [0.3, mix2(A, B, 0.3)[1] - 0.05, mix2(A, B, 0.3)[0]], [0.3, mix2(A, B, 0.58)[1] - 0.05, mix2(A, B, 0.58)[0]]], 0.03, 5); m.mat(metal(C.galv)).cyl([-0.35, 1.9, o + 2.3], [0.45, 1.9, o + 2.3], 0.08, 8); });
}

function rails(m: Mdl, w: number, d: number, y: number, col: Mat, z = 0) {
  if (m.far) { m.mat(col).box(0, y + 1.0, z, w, 0.08, d, 0, false); return; }
  m.mat(col);
  const c = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2]];
  c.forEach(([x, q], i) => {
    const [x2, q2] = c[(i + 1) % 4];
    for (const h of [0.55, 1.1]) m.tube([x, y + h, q + z], [x2, y + h, q2 + z], 0.025, 6);
    const n = Math.max(1, Math.round(Math.hypot(x2 - x, q2 - q) / 1.3));
    for (let k = 0; k < n; k++) m.tube([x + ((x2 - x) * k) / n, y, q + ((q2 - q) * k) / n + z], [x + ((x2 - x) * k) / n, y + 1.1, q + ((q2 - q) * k) / n + z], 0.025, 6);
  });
  m.box(0, y, z + d / 2, w, 0.14, 0.02, 0); m.box(0, y, z - d / 2, w, 0.14, 0.02, 0);
  m.box(w / 2, y, z, 0.02, 0.14, d, 0); m.box(-w / 2, y, z, 0.02, 0.14, d, 0);
}

export function boomLift(m: Mdl, up: number) {
  const B = paint(C.amber, 0.25), o = 2.2;
  for (const s of [-1, 1]) for (const z of [-1.2, 1.2]) m.wheel(s * 1.05, 0.5, z + o, 0.5, 0.36, s);
  m.mat(DARK).box(0, 0.45, o, 1.3, 0.4, 2.8, 0.04);
  for (const z of [-1.2, 1.2]) m.box(0, 0.4, z + o, 2.0, 0.22, 0.3, 0.02);
  m.mat(B).soft([[o - 1.1, 0.95], [o + 1.4, 0.95], [o + 1.6, 1.2], [o + 1.55, 1.85], [o - 0.6, 1.95], [o - 1.1, 1.5]], -1.05, 1.05, 0.25, 0.1);
  m.mat(DARK).post(0, 0.85, o, 0.7, 0.12, 14);
  m.box(0, 1.2, o + 1.6, 1.5, 0.35, 0.03, 0);
  const ang = 0.25 + up * 0.75, L = 6.2, A = [o + 0.6, 2.4], T = [A[0] - Math.cos(ang) * L, A[1] + Math.sin(ang) * L];
  m.mat(B).prof([[o - 0.2, 1.9], [o + 1.0, 1.85], [o + 0.9, 2.6], [o + 0.4, 2.6]], -0.25, 0.25, 0.03);
  const I = paint(0xe6e0d0, 0.25);
  m.mat(I); limb(m, [A, mix2(A, T, 0.62)], [0.2, 0.18], 0, 0.36);
  m.mat(B); limb(m, [mix2(A, T, 0.58), T], [0.15, 0.14], 0, 0.28);
  const R = mix2(A, T, 0.32);
  if (!m.far) m.mat(DARK).ram([0, 1.7, o - 0.9], [0, R[1] - 0.18, R[0]], 0.09);
  const J = [T[0] - 1.1, T[1] - 0.5];
  m.mat(I); limb(m, [T, J], [0.1, 0.09], 0, 0.2);
  m.mat(DARK).box(0, J[1] - 0.55, J[0] - 0.5, 1.8, 0.1, 0.9, 0.02);
  m.bar([0, J[1], J[0]], [0, J[1] - 0.5, J[0] - 0.1], 0.2);
  rails(m, 1.8, 0.9, J[1] - 0.45, paint(C.amber), J[0] - 0.5);
  if (!m.far) { m.mat(['louver', 0x4a4a4a, 0.3]).box(1.055, 1.2, o + 0.2, 0.02, 0.4, 1.2, 0); m.box(-1.055, 1.2, o + 0.2, 0.02, 0.4, 1.2, 0); m.mat(DARK).box(0, J[1] + 0.4, J[0] - 0.2, 0.8, 0.25, 0.3, 0.03); }
}

export function scissorLift(m: Mdl, n: number) {
  const B = paint(0x3568b8, 0.25);
  for (const s of [-1, 1]) for (const z of [-0.85, 0.85]) m.wheel(s * 0.5, 0.24, z, 0.24, 0.2, s, C.grey, false);
  m.mat(B).box(0, 0.25, 0, 1.15, 0.5, 2.4, 0.05);
  const h = 0.85, levels = n;
  m.mat(GREY);
  if (m.far) m.box(0, 0.75, 0, 0.6, h * levels, 1.6, 0, false);
  else for (let i = 0; i < levels; i++) for (const s of [-0.4, 0.4]) {
    const y0 = 0.78 + i * h, y1 = y0 + h;
    m.bar([s, y0, -0.95], [s, y1, 0.95], 0.07, 0.14); m.bar([s - Math.sign(s) * 0.08, y0, 0.95], [s - Math.sign(s) * 0.08, y1, -0.95], 0.07, 0.14);
    if (s < 0) { m.tube([-0.4, y0 + h / 2, 0], [0.4, y0 + h / 2, 0], 0.04, 6); m.tube([-0.4, y1, 0.95], [0.4, y1, 0.95], 0.035, 6); }
  }
  const top = 0.78 + levels * h;
  m.mat(DARK).box(0, top, -0.2, 1.15, 0.14, 2.8, 0.02);
  rails(m, 1.12, 2.75, top + 0.14, paint(C.safety), -0.2);
  if (!m.far) {
    m.mat(DARK).ram([0, 0.85, 0.7], [0, 0.78 + h * 1.6, -0.3], 0.06);
    for (let y = 0.4; y < top; y += 0.3) m.bar([-0.2, y, 1.25], [0.2, y, 1.25], 0.03);
    for (const x of [-0.22, 0.22]) m.bar([x, 0.3, 1.25], [x, top, 1.25], 0.04);
  }
}

export function mobileCrane(m: Mdl) {
  const W = paint(0xc8321e, 0.2), G = paint(0xe2e0da, 0.2);
  for (const s of [-1, 1]) for (const z of [-4.2, -2.7, 1.6, 3.1]) m.wheel(s * 1.1, 0.68, z, 0.68, 0.5, s, C.galv, false);
  m.mat(DARK).box(0, 0.75, -0.2, 1.7, 0.85, 10, 0.05);
  m.mat(W).box(0, 1.45, 0.4, 2.7, 0.3, 8.4, 0.04);
  m.prof([[-5.9, 0.9], [-4.9, 0.9], [-4.9, 1.45], [-4.3, 1.45], [-4.3, 3.0], [-5.6, 3.0], [-5.9, 1.9]], -1.35, 1.35, 0.08);
  m.mat(GLASS).prof([[-5.92, 1.95], [-5.85, 1.93], [-5.56, 2.9], [-5.62, 2.92]], -1.25, 1.25, 0);
  for (const s of [-1, 1]) m.box(s * 1.355, 2.0, -5.0, 0.02, 0.8, 1.0, 0);
  m.mat(DARK).box(0, 0.6, -5.95, 2.7, 0.35, 0.25, 0.04);
  if (!m.far) { m.mat(['louver', 0x555555, 0.3]).box(0, 1.1, -5.91, 1.6, 0.6, 0.03, 0); for (const s of [-1, 1]) m.mat(matte(0xeef2f5, 0)).box(s * 1.05, 1.1, -5.92, 0.35, 0.18, 0.03, 0); }
  for (const z of [-1.7, 4.4]) for (const s of [-1, 1]) {
    m.mat(G).box(s * 2.0, 1.0, z, 2.6, 0.4, 0.35, 0.03);
    m.mat(W).box(s * 3.2, 0.7, z, 0.35, 0.9, 0.4, 0.03);
    m.mat(metal(C.chrome, 0)).tube([s * 3.2, 0.22, z], [s * 3.2, 0.7, z], 0.09);
    m.mat(DARK).post(s * 3.2, 0.15, z, 0.3, 0.08, 10);
    m.mat(wood(0xa08060, 0.7)).box(s * 3.2, 0, z, 1.1, 0.15, 1.1, 0.01);
  }
  m.sub(0, 1.75, 1.2, -Math.PI / 2, () => {
    m.mat(W).box(0, 0, 0.5, 2.2, 0.8, 4.2, 0.06);
    m.mat(DARK); for (let i = 0; i < 3; i++) m.box(0, 0.1 + i * 0.5, 3.0, 2.9, 0.47, 1.1, 0.05);
    cab(m, -1.5, -0.6, 0.2, 2.2, -1.4, 0.8, G, 0.5);
    const A = [2.0, 1.7], ang = 1.3, at = (d: number) => [A[0] - Math.cos(ang) * d, A[1] + Math.sin(ang) * d];
    m.mat(W); limb(m, [[1.0, 0.6], A], [0.5, 0.5], 0.1, 0.9);
    [[0, 10.5, 0.6, 0.85], [10, 19, 0.5, 0.72], [18.5, 27, 0.42, 0.6], [26.5, 34, 0.34, 0.5]].forEach(([a, b, h, w], i) => { m.mat(i % 2 ? W : G); limb(m, [at(a), at(b)], [h, h * 0.95], 0.1, w); });
    const r = at(5); m.mat(DARK).ram([0.1, 0.7, -1.4], [0.1, r[1] - 0.5, r[0] - 0.3], 0.24);
    const T = at(34.3), hook = 12;
    m.mat(W).box(0.1, T[1] - 0.6, T[0] - 0.3, 0.6, 1.0, 1.0, 0.05);
    m.mat(BLACK); for (const s of [-0.1, 0.3]) m.tube([s, T[1] - 0.3, T[0] - 0.75], [s, T[1] - hook, T[0] - 0.75], m.far ? 0.1 : 0.03, 4);
    m.sub(0.1, T[1] - hook, T[0] - 0.75, Math.PI / 2, () => hoist(m, 0, 0, 0));
    if (!m.far) m.mat(DARK).cyl([-0.5, 1.2, 2.4], [0.7, 1.2, 2.4], 0.35, 12);
  });
}

export function hoist(m: Mdl, x: number, y: number, z: number, load = true) {
  m.mat(paint(C.safety, 0.2)).prof([[z - 0.35, y], [z + 0.35, y], [z + 0.4, y - 0.4], [z + 0.1, y - 0.8], [z - 0.1, y - 0.8], [z - 0.4, y - 0.4]], x - 0.15, x + 0.15, 0.04);
  m.mat(DARK).box(x, y - 1.2, z, 0.12, 0.45, 0.25, 0.04);
  if (!load) return;
  const b = y - 4.2;
  m.mat(matte(0xd8b020, 0.2));
  if (!m.far) for (const s of [-1.8, 1.8]) m.tube([x, y - 1.2, z], [x + s, b, z], 0.025, 4);
  m.mat(paint(0x8a4a36, 0.4));
  if (m.far) return m.box(x, b - 0.6, z, 7, 0.6, 0.8, 0);
  for (let i = 0; i < 2; i++) for (let j = 0; j < 2; j++) m.ibeam([x - 3.5, b - 0.15 - j * 0.3, z - 0.2 + i * 0.4], [x + 3.5, b - 0.15 - j * 0.3, z - 0.2 + i * 0.4], 0.25, 0.3);
}
