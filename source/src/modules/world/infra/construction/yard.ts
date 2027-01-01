import { rng } from '../../util.ts';
import { CMU, C, GLASS, RUBBER, RUST, matte, metal, paint, wood, type Mat, type Mdl } from './model.ts';

const DARK = paint(0x3a3c3e, 0.35), GALV = metal(C.galv, 0.1), OLD = wood(0xa88c6a, 0.6), BLACKM = matte(0x1e1e1e, 0);

export function pallet(m: Mdl, load = 0) {
  m.mat(OLD);
  if (!m.hi) m.box(0, 0, 0, 1.2, 0.14, 1.0, 0, false);
  else {
    for (const z of [-0.45, 0, 0.45]) m.box(0, 0.02, z, 1.2, 0.09, 0.05, 0);
    m.box(0, 0.11, 0, 1.2, 0.03, 1.0, 0);
    m.fine(() => { for (const z of [-0.45, 0.45]) m.box(0, 0, z, 1.2, 0.02, 0.1, 0, false); });
  }
  const y = 0.14;
  switch (load % 5) {
    case 0:
      for (let i = 1; i < 6; i++) { m.mat(OLD, 0.8 + (i % 3) * 0.1).box(((i * 7) % 3 - 1) * 0.03, i * 0.14, 0, 1.2, 0.13, 1.0, 0, false); if (m.far) { m.box(0, 0.14, 0, 1.2, 0.7, 1.0, 0, false); return; } }
      if (m.hi) { m.mat(matte(0x2a2218, 0)); for (let i = 1; i < 6; i++) m.box(((i * 7) % 3 - 1) * 0.03, i * 0.14 + 0.03, 0, 1.0, 0.07, 1.005, 0, false); }
      return;
    case 1:
      m.mat(CMU).box(0, y, 0, 1.2, 1.0, 1.0, 0, false);
      if (m.hi) { m.mat(BLACKM, 0.5); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) { const x = -0.4 + i * 0.4, z = -0.375 + j * 0.25; m.quad([x - 0.14, y + 1.004, z - 0.08], [x + 0.14, y + 1.004, z - 0.08], [x + 0.14, y + 1.004, z + 0.08], [x - 0.14, y + 1.004, z + 0.08], [0, 1, 0]); } m.mat(CMU, 0.6); for (let i = 1; i < 5; i++) m.box(0, y + i * 0.2, 0, 1.206, 0.015, 1.006, 0); }
      break;
    case 2: m.mat(['brick', 0xffffff, 0.1]).box(0, y, 0, 1.1, 0.95, 0.95, 0, false); break;
    case 3:
      if (m.lod) { m.mat(matte(0xa89e8a)).box(0, y, 0, 1.15, 0.8, 0.95, 0, false); return; }
      for (let i = 0; i < 5; i++) for (let j = 0; j < 3; j++) for (const e of [-1, 1]) {
        const x = (j - 1) * 0.36, turn = i % 2 ? Math.PI / 2 : 0, off = ((i * 7 + j * 3) % 5 - 2) * 0.006;
        m.mat(matte((i + j + e) % 4 ? 0xa89474 : 0x9c9282, 0.4));
        const sg = [] as number[][];
        for (let q = 0; q < 8; q++) { const t = (q / 8) * 6.283, u = Math.cos(t), v = Math.sin(t); sg.push([e * 0.27 + off + Math.sign(u) * Math.abs(u) ** 0.5 * 0.275, 0.078 + Math.sign(v) * Math.abs(v) ** 0.6 * 0.08]); }
        m.sub(0, y + i * 0.145, 0, turn, () => m.prof(sg, x - 0.178, x + 0.178, 0.035));
      }
      return;
    case 4: m.mat(matte(0xb8b6ae, 0.35)).box(0, y, 0, 1.16, 1.2, 0.98, 0.05, false); m.mat(matte(0x3d5a80, 0.3)).box(0, y + 0.6, 0, 1.17, 0.2, 0.99, 0, false); return;
  }
  if (m.hi) { m.mat(matte(0x30383a, 0), 0.9); for (const x of [-0.3, 0.3]) m.box(x, 0.1, 0, 0.02, load % 5 === 2 ? 0.995 : 1.045, load % 5 === 2 ? 0.96 : 1.006, 0, false); }
}

export function lumber(m: Mdl, v = 0) {
  const R = rng(31 + v);
  m.mat(OLD); for (const x of [-1.8, 0, 1.8]) m.box(x, 0, 0, 0.1, 0.1, 2.4, 0, false);
  for (let r = 0; r < 2; r++) for (let i = 0; i < 3 - ((r + v) % 2); i++) {
    const z = (r - 0.5) * 1.25, y = 0.1 + i * 0.62, x = (R() - 0.5) * 0.5, sheet = (r + v) % 3 === 1;
    const L = sheet ? 2.44 * 2 - 0.02 : 4.9 - (r % 2) * 0.6, col = [0xf2d6a8, 0xe6c090, 0xd8b890][(i + r + v) % 3];
    if (sheet && i === 2 && v % 2) { m.mat(matte(0xdfe6ea, 0.2)).box(x, y, z, L, 0.52, 1.22, 0.03); continue; }
    if (m.lod) { m.mat(wood(col, 0.2)).box(x, y, z, L, 0.52, 1.2, 0, false); continue; }
    m.mat(wood(col, 0.2), 0.85 + R() * 0.2).box(x, y, z, L, 0.52, 1.18, 0.01);
    if (i) { m.mat(OLD); for (const s of [-1.6, 0, 1.6]) m.box(x + s, y - 0.1, z, 0.09, 0.1, 1.2, 0, false); }
    m.mat(matte(0x222426, 0)); for (const s of [-1.2, 1.2]) m.box(x + s, y - 0.003, z, 0.025, 0.526, 1.186, 0);
    m.mat(matte(sheet ? 0xa8a49a : [0x5d7f5a, 0x9a5a48, 0x8a7a5a][i % 3], 0.3)); for (const e of [-1, 1]) m.box(x + e * (L / 2 + 0.002), y + 0.01, z, 0.006, 0.5, 1.16, 0);
    m.fine(() => { m.mat(matte(0x5a4430, 0)); for (let k = 1; k < 6; k++) for (const s of [-1, 1]) m.box(x, y + k * 0.087, z + s * 0.591, L, 0.006, 0.004, 0, false); });
  }
}

export function rebar(m: Mdl) {
  m.mat(OLD); for (const x of [-2.2, 0, 2.2]) m.box(x, 0, 0, 0.15, 0.15, 1.8, 0, false);
  const R = rng(5);
  for (let i = 0; i < 4; i++) {
    const z = -0.6 + i * 0.4, y = 0.31;
    m.mat(RUST, 0.9 + R() * 0.3);
    if (m.lod) { m.box(0, 0.15, z, 6, 0.28, 0.32, 0, false); continue; }
    m.cyl([-3, y, z], [3, y, z], 0.14, 8);
    for (let k = 0; k < 9; k++) { const a = (k / 9) * 6.28, o = (R() - 0.5) * 0.5; m.tube([-3.1 + o, y + Math.sin(a) * 0.14, z + Math.cos(a) * 0.14], [3.1 + o, y + Math.sin(a) * 0.14, z + Math.cos(a) * 0.14], 0.018, 4); }
    m.mat(BLACKM); for (const x of [-2, 0.3, 2]) m.tube([x, y, z], [x + 0.04, y, z], 0.165, 8);
  }
}

export function beams(m: Mdl) {
  m.mat(OLD); for (const x of [-2.5, 2.5]) { m.box(x, 0, 0, 0.15, 0.15, 2.2, 0, false); m.box(x, 0.6, 0, 0.1, 0.1, 2.0, 0, false); }
  for (let j = 0; j < 2; j++) for (let i = 0; i < 4 - j; i++) { m.mat(paint(0x7c8488, 0.35), 0.85 + ((i + j * 2) % 4) * 0.07); const z = -0.8 + i * 0.52 + j * 0.25, y = 0.375 + j * 0.55; m.ibeam([-3.6 + j * 0.3, y, z], [3.6 - i * 0.2, y, z], 0.3, 0.44); }
}

export function pipes(m: Mdl) {
  m.mat(OLD); for (const z of [-1.75, 1.75]) m.box(0, 0, z, 0.6, 0.2, 0.2, 0.01, false);
  const P = (x: number, y: number, z: number) => {
    m.mat(['precast', 0xffffff, 0.3]);
    if (m.far) return m.tube([x - 1.2, y, z], [x + 1.2, y, z], 0.55, 12);
    m.turn([x - 1.2, y, z], [1, 0, 0], [[0.42, 0], [0.54, 0], [0.54, 2.0], [0.6, 2.1], [0.6, 2.4], [0.5, 2.4], [0.5, 2.25], [0.42, 2.25]], 18);
    m.shade(0.45).turn([x - 1.2, y, z], [1, 0, 0], [[0.42, 2.25], [0.42, 0]], 18);
  };
  for (const z of [-1.12, 0, 1.12]) P(0, 0.54, z);
  P(0.1, 1.5, -0.56); P(-0.1, 1.5, 0.56);
}

export function toilet(m: Mdl, col = 0x2c62a8) {
  const B = matte(col, 0.25), Wt = matte(0xe8e8e2, 0.3);
  m.mat(matte(0x333333)).box(0, 0, 0, 1.14, 0.1, 1.2, 0.02, false);
  m.mat(B).box(0, 0.1, 0, 1.08, 2.05, 1.14, 0.05, false);
  const roof = Array.from({ length: 9 }, (_, i) => { const t = (i / 8) * Math.PI; return [Math.cos(t) * 0.6, 2.12 + Math.sin(t) * 0.22]; });
  m.mat(Wt); if (m.far) m.box(0, 2.12, 0, 1.16, 0.18, 1.22, 0, false); else m.prof(roof, -0.62, 0.62, 0.05, 'z');
  if (m.far) return;
  m.mat(B, 1.12).box(0, 0.2, -0.575, 0.68, 1.82, 0.03, 0.01, false);
  m.mat(B, 0.84);
  for (const s of [-1, 1]) for (const y of [0.45, 1.1, 1.6]) m.box(s * 0.542, y, 0, 0.01, 0.3, 0.7, 0, false);
  for (const y of [0.4, 1.15]) m.box(0, y, -0.592, 0.45, 0.5, 0.006, 0, false);
  for (const y of [0.5, 1.3]) m.box(0, y, 0.572, 0.7, 0.5, 0.01, 0, false);
  m.mat(matte(0x44484c, 0)); for (const s of [-1, 1]) for (const y of [1.96, 2.03]) m.box(s * 0.545, y, 0, 0.012, 0.03, 0.8, 0, false);
  m.mat(BLACKM).post(0.38, 2.0, 0.42, 0.05, 0.5);
  m.fine(() => {
    m.box(0.27, 1.05, -0.6, 0.04, 0.14, 0.03, 0, false); m.mat(matte(0x30a040, 0)).box(0.25, 1.25, -0.595, 0.06, 0.04, 0.01, 0);
    m.mat(Wt).box(0, 1.74, -0.594, 0.4, 0.16, 0.008, 0);
    m.mat(DARK); for (const y of [0.4, 1.1, 1.8]) m.box(-0.35, y, -0.59, 0.03, 0.1, 0.03, 0);
    m.mat(matte(0xcccccc, 0), 0.8); for (const x of [-0.5, 0.5]) m.bar([x, 0.15, -0.572], [x, 2.1, -0.572], 0.03);
  });
}
export function toilets(m: Mdl, n: number) { for (let i = 0; i < n; i++) m.sub((i - (n - 1) / 2) * 1.25, 0, i % 2 ? 0.08 : 0, (i % 2 ? 0.04 : -0.03), () => toilet(m)); }

export function rolloff(m: Mdl, col = 0x2f5c48) {
  const P = paint(col, 0.55), w = 2.3, L = 6.4, h = 1.6;
  const side = [[L / 2, 0.2], [-L / 2 + 0.5, 0.2], [-L / 2, 0.7], [-L / 2, h + 0.2], [L / 2, h + 0.2]];
  m.mat(P, 0.85).prof(side, -w / 2 + 0.08, w / 2 - 0.08, 0);
  if (m.far) return;
  m.mat(P, 0.6).box(0, h + 0.2, 0, w - 0.18, 0.005, L - 0.1, 0, false);
  m.mat(P, 1.05);
  for (const s of [-1, 1]) {
    m.box(s * (w / 2 - 0.05), h + 0.12, 0, 0.14, 0.2, L + 0.06, 0.02);
    m.box(s * (w / 2 - 0.06), 0.2, 0.25, 0.1, 0.14, L - 0.5, 0.01);
    for (let i = 0; i <= 6; i++) m.box(s * (w / 2 - 0.06), 0.3, -L / 2 + 0.6 + (i * (L - 0.7)) / 6, 0.1, h - 0.18, 0.14, 0.015);
    m.mat(DARK).box(s * 0.45, 0.02, 0.2, 0.12, 0.2, L - 0.4, 0.01);
    m.mat(BLACKM).cyl([s * 0.45, 0.12, -L / 2 + 0.55], [s * 0.75, 0.12, -L / 2 + 0.55], 0.12, 10);
    m.cyl([s * (w / 2 - 0.1), 0.18, L / 2 - 0.1], [s * (w / 2 - 0.0), 0.18, L / 2 - 0.1], 0.18, 10);
    m.mat(matte(0xe8e8e0, 0.3)).box(s * (w / 2 - 0.075), 0.9, 0.3, 0.01, 0.5, 0.8, 0, false);
    m.mat(P, 1.05);
  }
  for (const s of [-1, 1]) m.box(0, h + 0.12, s * L / 2, w + 0.04, 0.2, 0.12, 0.02);
  for (const x of [-0.7, 0, 0.7]) m.box(x, 0.25, L / 2 + 0.04, 0.12, h - 0.1, 0.08, 0.01);
  m.box(0, 0.9, -L / 2 - 0.05, w - 0.2, 0.1, 0.1, 0.01);
  const R = rng(9);
  m.mat(['concrete', 0x9a9088, 0.8]).box(0, h + 0.2, 0, w - 0.3, 0.04, L - 0.3, 0, false);
  const n = m.hi ? 46 : 12;
  for (let i = 0; i < n; i++) {
    const x = (R() - 0.5) * 1.7, z = (R() - 0.5) * 5.4, t = R(), k = 0.05 + R() * 0.18;
    if (t < 0.4) m.mat(wood(R() < 0.5 ? 0xc8a070 : 0x9a8068, 0.5)).rbox(x, h + 0.25 + k, z, 0.09 + R() * 0.2, 0.05, 1 + R() * 1.4, (R() - 0.5) * 0.4, (R() - 0.5) * 1.2, 0);
    else if (t < 0.6) m.mat(matte(0xb08a58, 0.2)).rbox(x, h + 0.35 + k, z, 0.5, 0.35, 0.4, (R() - 0.5) * 0.8, R() * 3, 0);
    else if (t < 0.75) m.mat(matte(0xdedcd6, 0.3)).rbox(x, h + 0.3 + k, z, 0.8, 0.04, 0.6, (R() - 0.5) * 0.7, R() * 3, 0, (R() - 0.5) * 0.5);
    else if (t < 0.85) m.mat(GALV).rbox(x, h + 0.3 + k, z, 0.06, 0.04, 1.6, (R() - 0.5) * 0.5, (R() - 0.5) * 1.4, 0);
    else m.mat(matte(t < 0.93 ? 0x303438 : 0x8aa0b8, 0.1)).rbox(x, h + 0.35 + k, z, 0.45, 0.35, 0.45, R(), R() * 3, 0.1);
  }
}

export function trailer(m: Mdl, tiers = 1) {
  const L = 12, W = 3.6, H = 2.7, y0 = 0.75, body: Mat = ['painted', 0xd2c9b2, 0.12];
  m.mat(['sheetmetal', 0x6e6a64, 0.5]).box(0, -0.4, 0, L - 0.1, y0 + 0.4, W - 0.2, 0, false);
  for (let t = 0; t < tiers; t++) {
    const y = y0 + t * (H + 0.1), fr: Mat = t || tiers > 1 ? paint(0x5c6470, 0.3) : paint(0x6e6252, 0.3);
    m.mat(tiers > 1 ? ['painted', 0xdcdcd6, 0.12] : body).box(0, y, 0, L, H, W, 0.04);
    m.mat(fr).box(0, y + H - 0.12, 0, L + 0.08, 0.2, W + 0.08, 0.03);
    m.box(0, y - 0.05, 0, L + 0.06, 0.2, W + 0.06, 0.02);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * L / 2, y, sz * W / 2, 0.14, H, 0.14, 0.02);
    for (const s of [-1, 1]) for (const x of [-4.4, -1.9, 3.9]) {
      m.mat(paint(0xeeeeea, 0.1)).box(x, y + 0.95, s * (W / 2 + 0.01), 1.5, 1.15, 0.05, 0.01);
      m.mat(x === -1.9 && s < 0 && !t ? ['lamp', 0x806848, 0] : GLASS).box(x, y + 1.02, s * (W / 2 + 0.02), 1.36, 1.0, 0.05, 0);
      if (m.hi) m.mat(paint(0xeeeeea, 0.1)).box(x, y + 1.02, s * (W / 2 + 0.03), 0.05, 1.0, 0.05, 0);
    }
    m.mat(paint(0x4a5560, 0.2)).box(1.2, y + 0.15, -W / 2 - 0.02, 0.95, 2.1, 0.06, 0.01);
    if (m.far) continue;
    m.mat(['lamp', 0xffe0b0, 0]).box(1.2, y + 2.32, -W / 2 - 0.08, 0.3, 0.1, 0.14, 0.01);
    m.mat(paint(0xbcb8ac, 0.3)).box(L / 2 + 0.25, y + 1.2, 0.3, 0.5, 0.9, 1.0, 0.03);
    m.mat(['louver', 0x888888, 0.2]).box(L / 2 + 0.505, y + 1.3, 0.3, 0.01, 0.7, 0.85, 0);
    m.fine(() => {
      m.mat(body, 0.93); if (tiers === 1) for (let x = -5.7; x < 5.8; x += 0.6) for (const s of [-1, 1]) m.box(x, y + 0.15, s * (W / 2 + 0.008), 0.03, H - 0.27, 0.016, 0, false);
      m.mat(GALV).box(0.82, y + 1.15, -W / 2 - 0.08, 0.12, 0.03, 0.05, 0);
      m.mat(GALV).box(-3.2, y + 0.8, W / 2 + 0.1, 0.5, 0.6, 0.18, 0.01);
    });
    if (t) {
      m.mat(GALV).box(1.6, y, -W / 2 - 0.65, 2.4, 0.1, 1.3, 0.01);
      m.bar([0.4, y + 1.1, -W / 2 - 1.3], [2.8, y + 1.1, -W / 2 - 1.3], 0.05); m.bar([0.4, y, -W / 2 - 1.3], [0.4, y + 1.1, -W / 2 - 1.3], 0.05);
      for (const dz of [-0.15, -1.25]) { m.bar([2.8, y, -W / 2 + dz], [5.8, 0, -W / 2 + dz], 0.05, 0.2); m.bar([2.8, y + 1.1, -W / 2 + dz], [5.8, 1.1, -W / 2 + dz], 0.04); m.bar([5.8, 0, -W / 2 + dz], [5.8, 1.1, -W / 2 + dz], 0.04); }
      for (let i = 1; i < 14; i++) m.box(2.8 + (i / 14) * 3, y * (1 - i / 14), -W / 2 - 0.7, 0.22, 0.04, 1.1, 0);
    }
  }
  m.mat(OLD).box(1.2 + (tiers > 1 ? -2.4 : 0), y0, -W / 2 - 0.6, 1.5, 0.06, 1.2, 0);
  const sx = 1.2 + (tiers > 1 ? -2.4 : 0);
  if (tiers > 1) m.mat(paint(0x4a5560, 0.2)).box(sx, y0 + 0.15, -W / 2 - 0.02, 0.95, 2.1, 0.06, 0.01);
  if (m.far) return;
  m.mat(OLD);
  for (let i = 1; i < 4; i++) m.box(sx, y0 - i * 0.19, -W / 2 - 1.06 - i * 0.28, 1.3, 0.05, 0.3, 0);
  for (const s of [-0.7, 0.7]) {
    m.box(sx + s, 0, -W / 2 - 1.15, 0.09, y0 + 1.0, 0.09, 0, false); m.box(sx + s, 0, -W / 2 - 2.1, 0.09, 1.15, 0.09, 0, false);
    m.bar([sx + s, y0 + 0.98, -W / 2], [sx + s, y0 + 0.98, -W / 2 - 1.15], 0.05, 0.09); m.bar([sx + s, y0 + 0.98, -W / 2 - 1.15], [sx + s, 1.12, -W / 2 - 2.1], 0.05, 0.09);
  }
}

export function container(m: Mdl, col = 0xa8522c) {
  const P: Mat = ['sheetmetal', col, 0.45];
  m.mat(P).box(0, 0.1, 0, 6.0, 2.45, 2.4, 0, false);
  m.mat(paint(col, 0.5), 0.8);
  for (const y of [0, 2.48]) m.box(0, y, 0, 6.08, 0.14, 2.46, 0.01);
  if (m.far) return;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) m.box(sx * 2.98, 0, sz * 1.17, 0.16, 2.6, 0.16, 0.01);
  m.mat(paint(col, 0.5)).box(3.02, 0.14, 0, 0.06, 2.34, 2.2, 0.01);
  m.mat(GALV); for (const z of [-0.8, -0.3, 0.3, 0.8]) m.tube([3.08, 0.1, z], [3.08, 2.5, z], 0.02, 6);
  m.mat(matte(0xe8e8e0, 0.3)).box(1.5, 1.5, -1.21, 1.4, 0.45, 0.02, 0, false);
}

export function jobBox(m: Mdl) {
  m.mat(paint(0xc8641e, 0.4)).box(0, 0.1, 0, 1.5, 0.7, 0.8, 0.02);
  m.mat(paint(0xc8641e, 0.4), 1.1).box(0, 0.8, 0, 1.54, 0.12, 0.84, 0.02);
  m.mat(DARK).box(0, 0, 0, 1.4, 0.1, 0.7, 0, false);
  m.fine(() => { m.mat(BLACKM).box(0, 0.7, -0.41, 0.3, 0.1, 0.03, 0); for (const s of [-1, 1]) m.box(s * 0.79, 0.65, 0, 0.06, 0.04, 0.4, 0); });
}

export function spool(m: Mdl) {
  m.mat(wood(0xc7a77c, 0.4));
  for (const x of [-0.4, 0.34]) m.cyl([x, 0.75, 0], [x + 0.06, 0.75, 0], 0.75, 20);
  m.mat(RUBBER).tube([-0.34, 0.75, 0], [0.34, 0.75, 0], 0.55, 16);
  m.fine(() => { for (const s of [-1, 1]) { m.mat(BLACKM).disc([s * 0.405, 0.75, 0], [s, 0, 0], 0.08); m.mat(DARK); for (let i = 0; i < 4; i++) m.box(s * 0.41, 0.73 + Math.sin(i * 1.57) * 0.3, Math.cos(i * 1.57) * 0.3, 0.03, 0.04, 0.04, 0); } });
}

export function lightTower(m: Mdl) {
  for (const s of [-1, 1]) m.wheel(s * 0.68, 0.3, 0.3, 0.3, 0.2, s, C.white, false);
  m.mat(paint(0xe6dcc0, 0.3)).box(0, 0.5, 0.3, 1.1, 1.1, 2.0, 0.1);
  m.mat(DARK).box(0, 0.38, 0.3, 1.1, 0.14, 2.1, 0.01);
  m.bar([0, 0.45, -0.7], [0, 0.45, -1.7], 0.1);
  for (const [x, z] of [[-1.1, -0.6], [1.1, -0.6], [-1.0, 1.2], [1.0, 1.2], [0, -1.4]]) { m.bar([0, 0.45, z], [x, 0.45, z], 0.08); m.bar([x, 0, z], [x, 0.7, z], 0.06); m.box(x, 0, z, 0.2, 0.03, 0.2, 0); }
  m.mat(GALV).tube([0, 0.6, -0.8], [0, 5, -0.8], 0.07); m.tube([0, 5, -0.8], [0, 8.4, -0.8], 0.05);
  m.bar([-0.9, 8.3, -0.8], [0.9, 8.3, -0.8], 0.06);
  for (const x of [-0.7, -0.23, 0.23, 0.7]) {
    m.mat(DARK).rbox(x, 8.45, -0.85, 0.42, 0.34, 0.18, -0.35, 0, 0.02);
    m.mat(['lamp', 0xf4f0ff, 0]).rbox(x, 8.42, -0.95, 0.36, 0.28, 0.02, -0.35, 0, 0);
  }
  if (!m.far) m.mat(['louver', 0x666666, 0.2]).box(0.555, 0.8, 0.6, 0.01, 0.5, 0.8, 0);
}

export function jersey(m: Mdl) {
  m.mat(['precast', 0xffffff, 0.5]);
  m.prof([[-0.3, 0], [0.3, 0], [0.3, 0.08], [0.13, 0.33], [0.08, 0.81], [-0.08, 0.81], [-0.13, 0.33], [-0.3, 0.08]], -1.52, 1.52, 0.015);
}
export function barrel(m: Mdl) {
  m.mat(RUBBER).lathe(0, 0, 0, [[0.37, 0], [0.34, 0.08], [0.25, 0.1]], 12);
  for (let i = 0; i < 5; i++) m.mat(matte(i % 2 ? 0xeeeeea : 0xf2601a, 0.2)).lathe(0, 0.08 + i * 0.17, 0, [[0.28 - i * 0.016, 0], [0.264 - i * 0.016, 0.17], ...(i === 4 ? [[0.12, 0.24], [0, 0.25]] : [])], 12);
}
export function cone(m: Mdl) {
  m.mat(RUBBER).box(0, 0, 0, 0.36, 0.03, 0.36, 0, false);
  [[0, 0.32, 0], [0.32, 0.47, 1], [0.47, 0.53, 0], [0.53, 0.63, 1], [0.63, 0.7, 0]].forEach(([a, b, w]) => m.mat(matte(w ? 0xeeeeea : 0xf25a14, 0.15)).lathe(0, 0, 0, [[0.14 - a * 0.16, a + 0.02], [0.14 - b * 0.16, b + 0.02]], 10));
}

export function clutter(m: Mdl, v: number) {
  const R = rng(77 + v * 13);
  for (let i = 0; i < 6; i++) m.mat(wood(R() < 0.6 ? 0xe0c090 : 0xa08868, 0.4)).rbox((R() - 0.5) * 1.2, 0.04 + i * 0.012, (R() - 0.5) * 0.8, 0.6 + R() * 1.6, 0.04, 0.1 + R() * 0.1, 0, R() * 1.5, 0);
  if (v % 2) m.mat(wood(C.osb, 0.4)).rbox(0.3, 0.13, 0.1, 1.2, 0.02, 0.9, 0.12, 0.4, 0);
  for (let i = 0; i < 2; i++) { const x = (R() - 0.5) * 2, z = (i ? 0.7 : -0.7); m.mat(matte([0xe86a1a, 0xe8e8e4, 0x707880][(v + i) % 3], 0.4)).lathe(x, 0, z, [[0.12, 0], [0.15, 0.36], [0.14, 0.36], [0.11, 0.05], [0, 0.05]], 12); }
}

export function palletGroup(m: Mdl, v: number) {
  const R = rng(101 + v * 977); R();
  const kind = 1 + (v % 4);
  for (let i = 0; i < 4; i++) for (let j = 0; j < 2; j++) {
    if (i === 3 && j === 1 || R() < 0.12) continue;
    const x = (i - 1.5) * 1.4, z = (j - 0.5) * 1.25, k = j && v % 2 ? (kind % 4) + 1 : kind;
    m.sub(x, 0, z, (R() - 0.5) * 0.12, () => { pallet(m, k); if (k <= 2 && R() < 0.5) m.sub(0, 1.14, 0, 0.05, () => pallet(m, k)); });
  }
}

export function forms(m: Mdl) {
  m.mat(OLD); for (const x of [-0.9, 0.9]) m.box(x, 0, 0, 0.1, 0.1, 1.4, 0, false);
  if (m.far) return m.mat(paint(0xd9a020)).box(0, 0.1, 0, 2.7, 0.8, 1.2, 0, false);
  for (let i = 0; i < 7; i++) {
    const y = 0.1 + i * 0.12, o = ((i * 5) % 3) * 0.04;
    m.mat(wood(0x8a6a50, 0.6)).box(o, y, 0, 2.7, 0.02, 1.2, 0);
    m.mat(paint(0xcf7a1c, 0.4), 0.9 + (i % 2) * 0.15);
    for (const z of [-0.58, 0.58]) m.box(o, y + 0.02, z, 2.7, 0.1, 0.05, 0, false);
    for (let k = 0; k <= (m.hi ? 6 : 1); k++) m.box(o - 1.33 + (k * 2.66) / (m.hi ? 6 : 1), y + 0.02, 0, 0.05, 0.1, 1.2, 0, false);
  }
}

export function deckStock(m: Mdl, v: number, trade: 'concrete' | 'steel') {
  const r = (v * 0.618) % 1, c = trade === 'concrete', YEL = paint(0xc8a030, 0.3);
  if (m.lod) { m.mat(c ? wood(0xb09068) : GALV).box(0, 0, 0, 2.6, 0.7, 1.2, 0, false); return; }
  switch (v % 7) {
    case 0:
      m.mat(OLD); for (const x of [-1, 1]) m.box(x, 0, 0, 0.1, 0.1, 1.3, 0, false);
      m.mat(c ? YEL : GALV, 0.8).box(0, 0.1, 0, 3.2, 0.75, 1.0, 0, false);
      m.shade(1.1); for (let i = 0; i < 6; i++) m.bar([-1.7 + ((i * 3) % 4) * 0.06, 0.9, -0.45 + i * 0.18], [1.6 + ((i * 5) % 3) * 0.1, 0.9, -0.45 + i * 0.18], 0.1);
      m.mat(BLACKM); for (const x of [-0.6, 0.8]) m.box(x, 0.1, 0, 0.04, 0.86, 1.02, 0, false);
      return;
    case 1:
      m.mat(OLD); for (const x of [-0.8, 0.8]) m.box(x, 0, 0, 0.1, 0.1, 1.2, 0, false);
      m.mat(c ? wood(0x9a7858, 0.5) : matte(0xcfcbc0, 0.3)).box(0, 0.1, 0, 2.44, 0.6 + r * 0.5, 1.22, 0, false);
      m.mat(c ? YEL : (['tinted', 0xc0b088, 0.2] as Mat)).rbox(0.3, 0.74 + r * 0.5, 0.1, 2.4, 0.08, 0.6, 0, 0.25, 0);
      return;
    case 2: {
      const red = paint(c ? 0xa83a24 : 0x3a5a8a, 0.4);
      m.mat(red).box(-0.8, 0.1, 0, 1.6, 0.06, 1.0, 0);
      m.mat(c ? RUST : GALV, 0.8).box(-0.8, 0.16, 0, 1.5, 0.6, 0.9, 0, false);
      m.mat(red); for (const sx of [-1.6, 0]) for (const sz of [-0.5, 0.5]) m.bar([sx, 0, sz], [sx, 1.0, sz], 0.06);
      for (const sz of [-0.5, 0.5]) m.bar([-1.6, 0.95, sz], [0, 0.95, sz], 0.05);
      m.sub(1.1, 0, 0.1, 0.4, () => pallet(m, 1 + (v % 4)));
      return;
    }
    case 3:
      m.mat(['cloth', [0x3c6aa0, 0x6a7a60, 0xb8b8b0][v % 3], 0.4]).prof([[-0.75, 0], [0.75, 0], [0.7, 0.8], [0.4, 1.05], [-0.45, 1.0], [-0.7, 0.85]], -1.3, 1.3, 0.12);
      m.mat(OLD).rbox(0.4, 1.06, 0, 0.1, 0.05, 1.1, 0, 0.3, 0);
      return;
    case 4:
      for (let i = 0; i < 3; i++) m.mat(paint([0x2a5a9a, 0x505050, 0xa04a20][(v + i) % 3], 0.4)).post(-1 + (i % 2) * 0.65, 0, (i - 1) * 0.3, 0.29, 0.9, 10);
      if (c) m.mat(RUST).box(1.2, 0, 0, 2.2, 0.3, 0.8, 0, false);
      else for (let i = 0; i < 3; i++) m.mat(paint([0x3a6a48, 0x7a2a20, 0x303030][i], 0.3)).lathe(0.6 + i * 0.3, 0, 0.2, [[0.12, 0], [0.12, 1.3], [0.04, 1.5]], 8);
      return;
    case 5:
      if (c) for (let i = 0; i < 2; i++) { m.mat(paint(0xd8861c, 0.35)).box(i * 0.3, 0, (i - 0.5) * 0.9, 3, 0.6, 0.7, 0, false); m.shade(1.1).box(i * 0.2, 0.6, (i - 0.5) * 0.9, 2.8, 0.55, 0.65, 0, false); }
      else for (let i = 0; i < 3; i++) m.mat(GALV, 0.95 + i * 0.05).box((i % 2) * 0.3, i < 2 ? 0 : 0.55, i < 2 ? (i - 0.5) * 0.9 : 0, 2.5 - (i >> 1), 0.55, 0.8, 0, false);
      return;
    default:
      m.sub(-0.7, 0, 0, 0.1, () => pallet(m, v % 2 ? 4 : 1)); m.sub(0.8, 0, 0.2, 0.5, () => pallet(m, 3));
  }
}
