import { Edge, M, edgesOf, mat, mix, rect, tint, type Kit, type Mat, type P2, type SignSpec, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { shift } from './_dc.ts';

const OX = -1328.4, OZ = -1349, YAW = -0.3;
const brick = mat('brick', 0x8a4e40);
const brickD = tint(brick, 0.78);
const brickB = mat('brick', 0x8c6456);
const stone = mat('plain', 0xc9bda2);
const stoneD = tint(stone, 0.8);
const coping = mat('plain', 0x4e403a, { r: 0.7 });
const cream = mat('plain', 0xdedad0, { r: 0.6 });
const white = mat('plain', 0xe9e6de, { r: 0.55 });
const sage = mat('plain', 0x87927f, { r: 0.7 });
const glass = mat('glass', 0x3a4650);
const shopGlass = mat('glass', 0x343a3c, { glow: 0.8 });
const lobby = mat('glass', 0x2e2c2a, { glow: 1.3 });
const oak = mat('wood', 0x5e4030);
const slateM = mat('plain', 0x3a3d42, { r: 0.45, m: 0.3 });
const chrome = mat('plain', 0xb4b6b6, { r: 0.35, m: 0.55 });
const board = mat('plain', 0xeeeadf, { glow: 1.6 });
const bulb = mat('plain', 0xf2e6c8, { r: 0.3, glow: 3 });
const neonR = mat('plain', 0xd80010, { r: 0.9, glow: 2.2 }), neonG = mat('plain', 0x10b040, { r: 0.9, glow: 4.5 });
const roofW = mat('concrete', 0xc4c6c8), roofM = mat('concrete', 0x7c787e), roofD = mat('concrete', 0x57535a);

const L = 23.4, F = -0.8, S0 = 14.6, HS = 8.6, HT = 9.9, REC = 0.35;

const flat = (k: Kit, m: Mat, pts: P2[], z: number) => k.polyTo(m, pts.map(([x, y]): V3 => [x, y, z]), [0, 0, 1]);

function stroke(k: Kit, m: Mat, a: P2, b: P2, w: number, z: number) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
  flat(k, m, [[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], z);
}

function tall(k: Kit, spec: SignSpec, cx: number, cy: number, w: number, h: number, z: number, squeeze: number) {
  if (k.lo) return;
  k.sign(spec, cx, cy, w, h, z);
  k.signs[k.signs.length - 1].aspect = (w / h) * squeeze;
}

function channel(k: Kit, text: string, cx: number, cy: number, w: number, h: number, z: number, squeeze: number) {
  const spec: SignSpec = { text, fg: 0xf2eee2, bg: null, font: 'bold', glow: 1.5 };
  tall(k, spec, cx - 0.018, cy, w, h, z, squeeze);
  if (k.hi) tall(k, spec, cx + 0.018, cy + 0.008, w, h, z + 0.004, squeeze);
}

function sash(k: Kit, u: number, w: number, y: number, h: number, z = 0.03) {
  const a = u - w / 2, b = u + w / 2, g = k.glassFor({ glass, lit: 0.4 });
  if (k.lo) return k.panel(g, a, y, b, y + h, z + 0.03);
  k.panel(white, a, y, b, y + h, z);
  k.panel(g, a + 0.07, y + 0.07, b - 0.07, y + h - 0.07, z + 0.015);
  const m = y + h / 2;
  if (!k.hi) return k.panel(white, a, m - 0.035, b, m + 0.035, z + 0.03);
  for (const x of [a, b - 0.08]) k.relief(white, x, y, x + 0.08, y + h, 0.06, z);
  k.relief(white, a + 0.08, y + h - 0.08, b - 0.08, y + h, 0.06, z);
  k.relief(white, a + 0.08, y, b - 0.08, y + 0.1, 0.07, z);
  k.relief(white, a + 0.08, m - 0.035, b - 0.08, m + 0.035, 0.05, z);
  for (const d of [-0.25, 0.25]) k.panel(white, a + 0.08, m + d * h - 0.015, b - 0.08, m + d * h + 0.015, z + 0.03);
}

function upper(k: Kit, a: number, b: number, y0 = 4.45, y1 = 7.55) {
  const c = (a + b) / 2;
  k.panel(sage, a, y0, b, y1, 0.03);
  for (const [p, q] of [[a + 0.15, c - 0.22], [c + 0.22, b - 0.15]]) {
    const w = (q - p) / 2;
    for (const i of [0.5, 1.5]) sash(k, p + w * i, w, y0 + 0.45, 1.95, 0.05);
    if (k.hi) {
      k.relief(white, p - 0.03, y0 + 0.39, q + 0.03, y0 + 0.45, 0.1, 0.03);
      k.relief(white, p - 0.02, y0 + 2.4, q + 0.02, y0 + 2.46, 0.09, 0.03);
    }
  }
  k.relief(cream, a - 0.05, y0 - 0.01, b + 0.05, y0 + 0.08, 0.21);
  if (k.lo) return k.panel(white, c - 0.17, y0, c + 0.17, y1, 0.2);
  for (const x of [a, b]) k.relief(cream, x - 0.1, y0, x + 0.1, y1, 0.18);
  k.relief(cream, a - 0.05, y1 - 0.14, b + 0.05, y1, 0.24);
  k.column(white, c, y0 + 0.08, 0.22, 0.19, y1 - y0 - 0.22, 'ionic');
}

function shopBay(k: Kit, a: number, b: number, side: number) {
  k.panel(cream, a, -0.5, b, 4.45, 0.03);
  const d0 = side < 0 ? a + 0.1 : b - 1.25, d1 = d0 + 1.15, g0 = side < 0 ? d1 + 0.12 : a + 0.12, g1 = side < 0 ? b - 0.12 : d0 - 0.12;
  const kick = mat('concrete', 0xa8a49c);
  k.panel(shopGlass, g0, 0.4, g1, 2.75, 0.05);
  k.panel(white, d0, -0.2, d1, 2.75, 0.05);
  k.panel(kick, g0 - 0.12, -0.5, g1 + 0.12, 0.4, 0.05);
  const tr = mat('glass', 0x6a6c62, { glow: 0.5 });
  k.panel(tr, a + 0.12, 2.92, b - 0.12, 3.72, 0.05);
  k.panel(sage, a, 3.95, b, 4.28, 0.05);
  if (k.lo) return upper(k, a, b);
  k.panel(shopGlass, d0 + 0.14, 0.3, d1 - 0.14, 2.58, 0.065);
  k.relief(kick, g0 - 0.12, -0.5, g1 + 0.12, 0.34, 0.1);
  k.relief(cream, g0 - 0.06, 0.34, g1 + 0.06, 0.43, 0.13);
  k.relief(cream, a, 2.75, b, 2.92, 0.12);
  k.relief(cream, a, 3.72, b, k.hi ? 3.88 : 3.95, 0.16);
  k.box(cream, a, 4.27, 0, b, 4.42, 0.26, 'n');
  for (const x of [a, b]) k.relief(cream, x - 0.1, -0.5, x + 0.1, 2.75, 0.12);
  const mull = side < 0 ? d1 + 0.06 : d0 - 0.06;
  k.relief(white, mull - 0.07, -0.5, mull + 0.07, 2.75, 0.12);
  const n3 = 3, tw = (b - a - 0.24) / n3;
  for (let i = 1; i < n3; i++) { const x = a + 0.12 + i * tw; k.relief(cream, x - 0.08, 2.92, x + 0.08, 3.72, 0.1); }
  if (k.hi) {
    k.relief(white, a, 3.88, b, 3.97, 0.21);
    k.relief(white, a, 4.22, b, 4.27, 0.2);
    k.relief(white, a - 0.01, 4.35, b + 0.01, 4.43, 0.3);
    for (const x of [g0, g1 - 0.06]) k.relief(white, x, 0.43, x + 0.06, 2.75, 0.09);
    k.relief(white, g0 + 0.06, 2.69, g1 - 0.06, 2.75, 0.09);
    for (let i = 1; i < 3; i++) { const y = 2.92 + (i * 0.8) / 3; k.panel(white, a, y - 0.016, b, y + 0.016, 0.07); }
    for (let j = 0; j < n3; j++) for (let i = 1; i < 4; i++) { const x = a + 0.12 + (j + i / 4) * tw; k.panel(white, x - 0.016, 2.92, x + 0.016, 3.72, 0.07); }
    const hx = side < 0 ? d1 - 0.08 : d0 + 0.08;
    k.box(M.steel, hx - 0.02, 0.95, 0.05, hx + 0.02, 1.4, 0.13);
  }
  upper(k, a, b);
}

function pier(k: Kit, a: number, b: number) {
  const d = 0.3, c = (a + b) / 2;
  k.box(brick, a, -3, -0.6, b, HT, d, 'nb');
  k.box(tint(stone, 0.88), a - 0.07, -1, -0.6, b + 0.07, 0.7, d + 0.09, 'nb');
  if (k.mid) k.box(tint(stone, 0.95), a - 0.04, 0.7, -0.6, b + 0.04, 0.8, d + 0.05, 'nb');
  for (const y of [1.3, 2.3]) {
    k.box(stone, a - 0.025, y, -0.6, b + 0.025, y + 0.3, d + 0.025, 'nb');
  }
  if (k.mid) {
    k.relief(M.bronze, c - 0.2, 1.78, c + 0.2, 2.12, 0.025, d);
    if (k.hi) k.panel(tint(M.bronze, 1.25), c - 0.16, 1.82, c + 0.16, 2.08, d + 0.03);
  }
  const y0 = 3.1, y1 = 7.5;
  if (k.lo) return k.panel(stone, a, y0, b, y1, d + 0.04);
  k.box(tint(stone, 0.9), a - 0.01, y0, -0.6, b + 0.01, y1, d + 0.02, 'nb');
  const n = 6, h = (y1 - y0) / n, joint = tint(stone, 0.74);
  for (let i = 0; i < n; i++) {
    const y = y0 + i * h;
    k.box(stone, a - 0.04, y, -0.6, b + 0.04, y + h * 0.46, d + 0.06, 'n');
    if (!k.hi) continue;
    for (let j = 1; j < 4; j++) { const yy = y + h * (0.46 + j * 0.135); k.panel(joint, a, yy - 0.01, b, yy + 0.01, d + 0.03); }
    for (let j = 0; j < 4; j++) for (const s of j % 2 ? [0.25, 0.75] : [0.5]) {
      const x = a + (b - a) * s, yy = y + h * (0.46 + j * 0.135);
      k.panel(joint, x - 0.01, yy, x + 0.01, yy + h * 0.135, d + 0.03);
    }
  }
  k.relief(tint(stone, 0.92), a + 0.25, y1, b - 0.25, y1 + 0.32, 0.03, d);
  if (k.hi) for (let i = 1; i < 6; i++) { const x = a + 0.25 + (i * (b - a - 0.5)) / 6; k.panel(joint, x - 0.015, y1, x + 0.015, y1 + 0.32, d + 0.04); }
}

function theatreBay(k: Kit, e: Edge) {
  const P = 1.35, a = S0 + P, b = L - P, c = (a + b) / 2;
  k.box(brick, F, 4.45, S0, F + 1.2, HT, L, 'b');
  k.on(e, () => {
    pier(k, S0, a); pier(k, b, L);
    k.box(cream, a, 2.85, -REC, b, 4.45, 0.22, 'n');
    if (k.mid) {
      k.box(tint(cream, 0.93), a, 2.65, -REC, b, 2.85, 0.08, 'new');
      for (let i = 1; i < 6; i++) { const x = a + (i * (b - a)) / 6; k.panel(tint(cream, 0.9), x - 0.01, 2.85, x + 0.01, 4.43, 0.226); }
      k.panel(tint(cream, 0.9), a, 3.64, b, 3.66, 0.226);
      k.relief(tint(cream, 0.95), a, 2.84, b, 2.9, 0.02, 0.22);
    }
    upper(k, a + 0.05, b - 0.05);
    k.box(brick, a, 7.55, 0, b, HT, 0.26, 'nwe');
    k.box(cream, a, 7.53, 0, b, 7.6, 0.27, 'nwet');
    const wash = mat('plain', mix(brick.c, stone.c, 0.25), { r: 0.95 });
    for (const [p, q] of [[S0, a], [b, L]]) k.panel(tint(stone, 0.82), p, HT - 0.62, q, HT - 0.2, 0.31);
    k.panel(tint(stone, 0.82), a, HT - 0.62, b, HT - 0.2, 0.27);
    k.box(coping, S0 - 0.08, HT - 0.2, -1.25, L + 0.1, HT + 0.06, 0.44, '');
    if (k.mid) {
      k.panel(brickD, a, 7.6, b, 7.82, 0.27);
      k.panel(wash, a, 8.02, b, 8.08, 0.27);
      const n = 8, w = (b - a - 0.3) / n;
      for (let i = 0; i <= n; i++) {
        const x = a + 0.15 + i * w;
        k.panel(wash, x - 0.03, 8.08, x + 0.03, HT - 0.62, 0.27);
        if (k.hi && i < n) {
          k.panel(wash, x + 0.14, HT - 0.95, x + w - 0.14, HT - 0.9, 0.27);
          k.panel(wash, x + 0.14, 8.3, x + w - 0.14, 8.34, 0.27);
          for (const s of [0.14, w - 0.18]) k.panel(wash, x + s, 8.3, x + s + 0.04, HT - 0.9, 0.27);
        }
      }
    }
    if (k.hi) {
      for (let x = S0 + 0.5; x < L; x += 0.75) k.panel(stoneD, x - 0.012, HT - 0.62, x + 0.012, HT - 0.2, x > a && x < b ? 0.28 : 0.32);
      for (let x = a + 0.1; x < b; x += 0.2) k.panel(tint(brick, 0.62), x - 0.01, 7.6, x + 0.01, 7.82, 0.28);
    }
  });
  k.on(shift(e, 0, L, -REC), () => {
    k.panel(oak, a, -1, b, 2.9, 0.02);
    const n = 6, w = (b - a - 0.2) / n;
    if (k.lo) return k.panel(lobby, a + 0.2, 0.3, b - 0.2, 2.45, 0.06);
    for (let i = 0; i < n; i++) {
      const x = a + 0.1 + i * w;
      k.panel(lobby, x + 0.2, 0.45, x + w - 0.2, 2.35, 0.04);
      if (i % 2 === 0) k.relief(tint(oak, 0.85), x - 0.06, 0, x + 0.06, 2.7, 0.1);
      if (k.hi) {
        const hx = i % 2 ? x + 0.1 : x + w - 0.1;
        k.box(M.bronze, hx - 0.02, 0.95, 0.03, hx + 0.02, 1.3, 0.1);
        k.panel(tint(oak, 0.8), x + 0.2, 0.12, x + w - 0.2, 0.36, 0.03);
        for (const s of [x + 0.17, x + w - 0.2]) k.relief(tint(oak, 1.08), s, 0.42, s + 0.03, 2.38, 0.04, 0.02);
        for (const y of [0.42, 2.35]) k.relief(tint(oak, 1.08), x + 0.2, y, x + w - 0.2, y + 0.03, 0.04, 0.02);
      }
    }
    k.relief(tint(oak, 0.85), b - 0.16, 0, b - 0.04, 2.7, 0.1);
    k.relief(tint(oak, 0.85), a, 2.46, b, 2.7, 0.1);
    k.sign({ text: '346', fg: 0xe8e4da, bg: null, font: 'sans', glow: 0.3 }, c, 2.57, 0.5, 0.18, 0.115);
  });
  sign(k, e.at(c + 0.4, 0.2), e);
}

function sign(k: Kit, p: P2, e: Edge) {
  const T = 0.3, z0 = 0.55, z1 = 3.75, y0 = 3.35, y1 = 5.55, y2 = 6.6, y3 = 7.75;
  const r0 = z0 + 0.55, r1 = z1 - 0.75;
  k.face(p[0], p[1], e.nx, e.nz, () => {
    const slab = (m: Mat, pts: P2[], t: number) => k.at(0, 0, 0, -Math.PI / 2, () => k.extrude(m, pts, -t, t, [], true));
    slab(chrome, [[z0 + 0.2, y0], [z1 - 0.25, y0], [z1, y1], [z0, y1]], T);
    slab(slateM, [[z0 - 0.04, y1], [z1 + 0.02, y1], [z1 + 0.14, y2], [z0 - 0.04, y2]], T + 0.05);
    const rr = 0.4, seg = k.pick(5, 3, 1);
    const crown: P2[] = [[r0, y2], [r1, y2]];
    for (let i = 0; i <= seg; i++) { const q = (i / seg) * Math.PI / 2; crown.push([r1 - rr + Math.cos(q) * rr, y3 - rr + Math.sin(q) * rr]); }
    crown.push([r0, y3]);
    slab(slateM, crown, T - 0.04);
    slab(slateM, [[r1, y2], [z1 - 0.12, y2], [z1 + 0.02, y3 - 0.3], [r1, y3 - 0.5]], T - 0.1);
    const bulbs = (ya: number, yb: number, za: number, zb: number, half: number, rows: number, cols: number) => {
      const at = (t: number, x: number, o = 0.015): V3 => [x, ya + (yb - ya) * t, za + (zb - za) * t + o];
      if (k.lo) return k.polyTo(bulb, [at(0.05, -half), at(0.05, half), at(0.95, half), at(0.95, -half)], [0, 0, 1]);
      const R = k.hi ? rows : Math.ceil(rows / 2.4), C = k.hi ? cols : cols - 1, s = k.hi ? 0.048 : 0.055;
      for (let j = 0; j < R; j++) for (let i = 0; i < C; i++) {
        const t = (j + 0.5) / R, x = ((i + 0.5) / C * 2 - 1) * half, dt = s / (yb - ya);
        k.polyTo(bulb, [at(t - dt, x), at(t, x + s), at(t + dt, x), at(t, x - s)], [0, 0, 1]);
      }
    };
    bulbs(y0 + 0.1, y1 - 0.1, z1 - 0.24, z1 - 0.01, T - 0.04, 16, 4);
    bulbs(y1 + 0.08, y2 - 0.08, z1 + 0.03, z1 + 0.13, T, 8, 4);
    for (const s of [-1, 1]) k.face(s * T, 0, s, 0, () => {
      const U = (z: number) => -s * z, mid = U((z0 + z1) / 2);
      const P = (pts: P2[]): P2[] => pts.map(([z, y]) => [U(z), y]);
      const line = (m: Mat, pts: P2[], w: number, o: number) => { for (let i = 1; i < pts.length; i++) stroke(k, m, [U(pts[i - 1][0]), pts[i - 1][1]], [U(pts[i][0]), pts[i][1]], w, o); };
      flat(k, board, P([[z0 + 0.3, y0 + 0.13], [z1 - 0.35, y0 + 0.13], [z1 - 0.13, y1 - 0.13], [z0 + 0.13, y1 - 0.13]]), 0.015);
      if (k.lo) return k.panel(cream, mid - 1.4, y1 + 0.35, mid + 1.4, y1 + 0.7, 0.09);
      channel(k, 'ORPHEUM', mid, (y1 + y2) / 2 + 0.01, 3.2, 1.3, 0.075, 2.4);
      channel(k, 'RKO', U((r0 + r1) / 2 - 0.03), (y2 + y3) / 2, 1.75, 1.4, -0.02, 2.0);
      tall(k, { text: 'CANDLELIGHT\nCONCERT\nTONIGHT 8PM', fg: 0x141416, bg: null, font: 'bold', glow: 0 }, mid, (y0 + y1) / 2 + 0.05, 2.6, 1.75, 0.04, 2.0);
      line(chrome, [[z0 + 0.04, y1 + 0.07], [z1 - 0.04, y1 + 0.07]], 0.05, 0.065);
      line(neonR, [[z0 + 0.04, y2 - 0.08], [z1 + 0.04, y2 - 0.08]], 0.06, 0.065);
      const arc = Array.from({ length: seg + 1 }, (_, i): P2 => { const q = ((seg - i) / seg) * Math.PI / 2; return [r1 - rr + Math.cos(q) * (rr - 0.07), y3 - rr + Math.sin(q) * (rr - 0.07)]; });
      line(neonR, [[r0 + 0.06, y3 - 0.07], ...arc, [r1 - 0.07, y2 + 0.3]], 0.06, -0.025);
      for (let i = 0; i < (k.hi ? 4 : 2); i++) {
        const o = i * (k.hi ? 0.09 : 0.18);
        line(neonG, [[r1 + 0.06, y3 - 0.6 - o], [z1 - 0.1 - o, y3 - 0.42 - o * 0.8], [z1 - 0.2 - o, y2 + 0.06]], 0.05, -0.085);
      }
      if (k.mid) for (let j = 1; j < 9; j++) {
        const y = y0 + 0.13 + j * 0.215, t = (y - y0) / (y1 - y0);
        line(mat('plain', 0xc9c5ba), [[z0 + 0.32 - 0.17 * t, y], [z1 - 0.37 + 0.22 * t, y]], 0.015, 0.022);
      }
    });
    if (k.mid) {
      for (const y of [3.9, 6.1]) k.beam(M.iron, [0, y, -0.1], [0, y, z0 + 0.3], 0.12);
      for (const s of [-1, 1]) k.beam(M.iron, [s * 1.3, 8.9, 0.05], [s * 0.2, y3 - 0.3, r1 - 0.3], 0.035);
    }
    k.light([0, 3, 2.2], 0xffc080, 1.8, 12); k.light([0, 5, 5], 0xfff0d8, 1, 10);
  });
}

const hash = (x: number, y: number, s = 0) => { const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, y: number, s = 0) {
  const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy);
  const a = hash(i, j, s), b = hash(i + 1, j, s), c = hash(i, j + 1, s), d = hash(i + 1, j + 1, s);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
const fbm = (x: number, y: number, s = 0) => noise(x, y, s) * 0.55 + noise(x * 2.3, y * 2.3, s + 1) * 0.3 + noise(x * 5.1, y * 5.1, s + 2) * 0.15;
const clamp01 = (v: number) => Math.min(1, Math.max(0, v));
const lin = (c: number): V3 => [16, 8, 0].map((s) => { const v = ((c >> s) & 255) / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }) as V3;
const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const dim3 = (a: V3, f: number): V3 => [a[0] * f, a[1] * f, a[2] * f];
const COURSE = 0.075, BRICK = 2.4 / 11;
const WHITE_BRICK = mat('brick', 0xffffff);

function paint(k: Kit, from: number, pts: P2[], col: (x: number, y: number, i: number) => V3, o = 0) {
  pts.forEach(([x, y], i) => {
    const n = from + i, c = col(x, y, i), f = k.buf.col[n * 3];
    k.buf.col[n * 3] = c[0] * f; k.buf.col[n * 3 + 1] = c[1] * f; k.buf.col[n * 3 + 2] = c[2] * f;
    k.buf.uv[n * 2] = (x + o) / 2.4; k.buf.uv[n * 2 + 1] = y / 2.4;
  });
}

function skin(k: Kit, xs: number[], ys: number[], z: number, col: (x: number, y: number) => V3, o = 0) {
  const base = k.buf.count;
  k.grid(WHITE_BRICK, ys.map((y) => xs.map((x): V3 => [x, y, z])));
  paint(k, base, ys.flatMap((y) => xs.map((x): P2 => [x, y])), col, o);
}
const steps = (a: number, b: number, n: number) => Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);

function fleck(k: Kit, x: number, y: number, w: number, h: number, z: number, c0: V3, c1: V3, seed: number) {
  const j = (i: number) => (hash(seed, i, 17) - 0.5) * Math.min(w * 0.35, 0.12);
  const pts: P2[] = [[x + j(1), y], [x + w + j(2), y], [x + w + j(3), y + h], [x + j(4), y + h]];
  const base = k.buf.count;
  k.poly(WHITE_BRICK, pts.map(([a, b]): V3 => [a, b, z]));
  paint(k, base, pts, (_x, _y, i) => (i === 0 || i === 3 ? c0 : c1));
}

function star(k: Kit, m: Mat, x: number, y: number, r: number, z: number, tilt: number) {
  const P = (a: number, q: number): P2 => [x + Math.cos(a + tilt) * q * 0.8, y + Math.sin(a + tilt) * q * 1.25];
  for (let i = 0; i < 4; i++) { const a = (i * Math.PI) / 2; flat(k, m, [P(a - 0.785, r * 0.24), P(a, r), P(a + 0.785, r * 0.24)], z); }
}

function rearWall(k: Kit, e: Edge) {
  const W = e.len, H = 15.16;
  const WASH = 0xb4b2b0, BARE = 0x7a5a52, OC = 0x9c7c38, INK = 0x5c4846, TILEC = 0xb8a294;
  const x0 = 1.2, x1 = W - 1.3, y0 = 6.1, y1 = 12.6, U = (t: number) => x0 + (x1 - x0) * t, Y = (t: number) => y0 + (y1 - y0) * t;
  const wash = lin(WASH), bare = lin(BARE), ochre = lin(OC), faded = lin(mix(OC, 0xa89878, 0.45)), grime = lin(mix(OC, 0x6e5a3c, 0.5));
  const wear = (x: number, y: number) => {
    const n = fbm(x * 0.35, y * 1.1, 11) - 0.5;
    const bias = 0.75 * clamp01((y - 13.9 + n) / 0.9) + 0.25 * clamp01((y - 12.9) / 1) * clamp01(1 - x / 9)
      + 0.4 * clamp01(1 - (y - 0.4) / 1.6) + 0.5 * clamp01(1 - x / 1.5) * (y < 7 ? 1 : 0.4) + 0.25 * clamp01(1 - (W - x) / 1.1);
    return clamp01(0.3 + n * 0.8 + bias);
  };
  const wallCol = (x: number, y: number) => { const w = wear(x, y); return lerp3(wash, bare, clamp01((w - 0.12) * (k.hi ? 0.75 : 0.95))); };
  const fade = (x: number, y: number) => fbm(x * 0.4, y * 0.6, 21);
  const signCol = (x: number, y: number) => {
    const f = fade(x, y), low = clamp01(1 - (y - y0) / 1.8);
    return lerp3(lerp3(ochre, faded, clamp01((f - 0.5) * 1.4)), grime, clamp01((0.45 - f) * 1.5 + low * 0.3));
  };
  const door = mat('plain', 0x9c9a96, { r: 0.7 }), d0 = 1.5, d1 = 4.0, dh = 2.9;
  const ry0 = 4.35, ry1 = 5.1;
  k.on(e, () => {
    if (k.lo) {
      k.panel(mat('brick', mix(WASH, BARE, 0.2)), 0.05, -1, W - 0.05, H, 0.03);
      k.panel(mat('brick', OC), x0, y0, x1, y1, 0.07);
      k.panel(mat('brick', 0x8c8478), x0, ry0, x1, ry1, 0.06);
      k.panel(door, d0, -0.5, d1, dh, 0.06);
      return;
    }
    const rows = k.hi ? [-0.6, 0, 0.6, 1.2, 1.8, 2.5, 3.2, 4, 4.8, 5.6, 6.5, 7.5, 9, 10.5, 12, 12.9, 13.4, 13.9, 14.3, 14.7, H] : [-0.6, 0.4, 2, 4, 6, 9, 12.9, 13.9, 14.6, H];
    skin(k, steps(0, W, k.hi ? 24 : 10), rows, 0.02, wallCol);
    const margin = lin(0xc2c0be);
    skin(k, steps(x0 - 0.3, x1 + 0.3, k.hi ? 10 : 3), steps(y0 - 0.28, y1 + 0.28, k.hi ? 6 : 2), 0.035, (x, y) => lerp3(margin, bare, clamp01(wear(x, y) - 0.2) * 0.45));
    const sb = k.buf.count;
    skin(k, steps(x0, x1, k.hi ? 16 : 8), steps(y0, y1, k.hi ? 8 : 4), 0.05, signCol);
    for (let i = sb; i < k.buf.count; i++) k.buf.uv[i * 2] *= 0.45;
    const RIB = 0x7c7872, rib = lin(RIB);
    skin(k, steps(x0 + 0.2, x1 - 0.2, k.hi ? 20 : 6), [ry0, ry1], 0.04, (x, y) => lerp3(rib, wash, 0.1 + clamp01((fbm(x * 0.7, y * 2, 31) - 0.45) * 1.2)));
    const rm = mat('brick', mix(RIB, WASH, 0.25));
    flat(k, rm, [[x0 + 0.2, ry0], [x0 + 0.2, ry1], [x0 - 0.3, ry1 - 0.2], [x0 - 0.3, ry0 - 0.2]], 0.04);
    flat(k, rm, [[x1 - 0.2, ry0], [x1 + 0.5, ry0 - 0.35], [x1 + 0.5, ry1 - 0.35], [x1 - 0.2, ry1]], 0.04);

    const zs = 0.07;
    const T = (text: string, u: number, t: number, w: number, h: number, fg = INK, squeeze = 1.25) => {
      const ww = (x1 - x0) * w;
      k.sign({ text, fg, bg: null, font: 'bold', glow: 0 }, U(u), Y(t), ww, h, zs);
      k.signs[k.signs.length - 1].aspect = (ww / h) * squeeze;
    };
    const ink = (f: number) => mix(INK, OC, f);
    T('WELCOME TO THE', 0.585, 0.84, 0.8, 1.8, ink(0.2));
    const ban: P2[] = [[U(0.385), Y(0.72)], [U(0.44), Y(0.53)], [U(0.77), Y(0.63)], [U(0.73), Y(0.745)]];
    flat(k, mat('brick', 0x745c56), ban, 0.058);
    T('AIR COOLED', 0.575, 0.645, 0.3, 0.8, 0x86736a);
    const sq = k.signs[k.signs.length - 1];
    sq.p = sq.p.map((p, i): V3 => [p[0], p[1] + (i === 1 || i === 2 ? 0.12 : -0.12), p[2]]);
    const tile = mat('brick', TILEC);
    [0.21, 0.285, 0.36].forEach((u, i) => {
      if (i !== 1) k.panel(tile, U(u - 0.035), Y(0.27), U(u + 0.035), Y(0.52), 0.058);
      T('RKO'[i], u, 0.395, 0.078, 2.1, i === 1 ? ink(0.08) : mix(TILEC, INK, 0.55), 1.1);
    });
    T('ORPHEUM', 0.71, 0.4, 0.55, 2.4, ink(0.06), 1.35);
    T('SHOWPLACE OF THE TWIN CITIES', 0.565, 0.15, 0.82, 1.15, ink(0.42));
    k.sign({ text: 'FOR YOUR CONVENIENCE USE WASHINGTON ST OFFICE', fg: mix(OC, RIB, 0.25), bg: null, font: 'bold', glow: 0 }, (x0 + x1) / 2, (ry0 + ry1) / 2, x1 - x0 - 1.2, 0.8, zs);

    k.panel(door, d0, -0.5, d1, dh, 0.07);
    const dm = d0 + 1.0, fr = tint(door, 0.75);
    k.panel(fr, dm - 0.015, -0.5, dm + 0.015, dh, 0.08);
    for (const x of [d0 - 0.06, d1]) k.relief(fr, x, -0.5, x + 0.06, dh, 0.1);
    k.relief(fr, d0 - 0.06, dh, d1 + 0.06, dh + 0.07, 0.1);
    const v0 = U(0.005), v1 = U(0.12), va = Y(0.0), vb = Y(0.18);
    k.relief(mat('plain', mix(OC, 0x8a7a60, 0.3), { r: 0.8 }), v0, va, v1, vb, 0.06, 0.05);
    k.panel(mat('plain', 0x4d4234), v0 + 0.08, va + 0.08, v1 - 0.08, vb - 0.08, 0.12);
    const starM = mat('plain', 0xc4bcac, { r: 0.95 });
    const stars = [[0.025, 0.9, 0.2], [0.11, 0.9, 0.3], [0.05, 0.78, 0.4], [0.14, 0.79, 0.24], [0.2, 0.66, 0.22], [0.12, 0.62, 0.38], [0.025, 0.6, 0.3], [0.065, 0.53, 0.26], [0.1, 0.42, 0.32], [0.04, 0.37, 0.26], [0.14, 0.32, 0.28]];
    (k.hi ? stars : stars.filter((s) => s[2] > 0.27)).forEach(([u, t, r], i) => star(k, starM, U(u), Y(t), r, 0.058, (hash(i, 3, 2) - 0.5) * 0.5));
    if (!k.hi) return;
    for (let i = 1; i < 9; i++) { const y = va + 0.08 + (i * (vb - va - 0.16)) / 9; k.panel(mat('plain', mix(OC, 0x6a5a44, 0.4)), v0 + 0.08, y - 0.03, v1 - 0.08, y + 0.03, 0.13); }
    k.box(M.steel, dm - 0.1, 1.0, 0.07, dm - 0.06, 1.2, 0.13);
    const sw = mat('plain', mix(0xc4bcac, OC, 0.45), { r: 0.95 });
    for (const [u, t, s] of [[0.075, 0.86, 1], [0.165, 0.88, -1], [0.085, 0.68, 1], [0.16, 0.58, -1], [0.065, 0.44, 1], [0.14, 0.46, -1]]) {
      let p: P2 = [U(u), Y(t) - 0.5];
      for (let i = 1; i <= 8; i++) { const q: P2 = [U(u) + Math.sin(i * 0.785) * 0.16 * s, Y(t) - 0.5 + i * 0.125]; stroke(k, sw, p, q, 0.03, 0.056); p = q; }
    }
    const free = (x: number, y: number) => x > 0.05 && x < W - 0.05 && y > 0.02 && y < H - 0.03
      && !(x > x0 - 0.32 && x < x1 + 0.32 && y > y0 - 0.3 && y < y1 + 0.3)
      && !(x > d0 - 0.1 && x < d1 + 0.1 && y < dh + 0.1) && !(x > x0 - 0.35 && x < x1 + 0.55 && y > ry0 - 0.38 && y < ry1 + 0.03);
    let made = 0;
    for (let i = 0; i < 20000 && made < 1500; i++) {
      const x = hash(i, 1, 9) * W, y = Math.floor((hash(i, 2, 9) * H) / COURSE) * COURSE;
      if (!free(x, y)) continue;
      const w = wear(x, y), fine = noise(x * 1.3, y * 3.5, 13);
      if (hash(i, 3, 9) > 0.12 + w * w * 1.6 * (0.4 + fine * 1.2)) continue;
      const len = BRICK * (0.5 + Math.floor(hash(i, 4, 9) * (1.5 + w * 3)) + 0.5 * hash(i, 5, 9)), h = COURSE * (hash(i, 6, 9) < w * 0.5 ? 2 : 1) * 0.9;
      if (!free(x + len, y + h)) continue;
      const u = wallCol(x, y), s = 0.35 + 0.5 * hash(i, 7, 9);
      fleck(k, x, y, len, h, 0.03, lerp3(u, bare, s), lerp3(u, bare, s * (0.5 + 0.5 * hash(i, 8, 9))), i);
      made++;
    }
    for (let i = 0; i < 60; i++) {
      const a = hash(i, 1, 77) * 6.283, r = Math.sqrt(hash(i, 2, 77));
      const x = U(0.07) + Math.cos(a) * 0.9 * r, y = Math.floor((Y(0.26) + Math.sin(a) * 0.3 * r) / COURSE) * COURSE;
      if (x < x0 + 0.05) continue;
      const c = signCol(x, y), s = 0.9 - r * 0.5;
      fleck(k, x, y, BRICK * (1 + hash(i, 3, 77) * 2), COURSE, 0.062, lerp3(c, dim3(bare, 0.8), s), lerp3(c, dim3(bare, 0.8), s * 0.7), i + 30000);
    }
  });
}

function flank(k: Kit, e: Edge, h: number, seed: number, base = brick.c, band = false) {
  if (k.lo) return;
  const c = lin(base), soot = lin(mix(base, 0x3a322e, 0.65)), pale = lin(mix(base, 0xb8a898, 0.4));
  k.on(e, () => {
    k.relief(coping, -0.04, h - 0.14, e.len + 0.04, h + 0.05, 0.06, -0.3);
    const o = e.a[0] * e.dx + e.a[1] * e.dz;
    const col = (x: number, y: number): V3 => {
      const X = x + o, n = fbm(X * 0.2, y * 0.28, seed);
      const drip = clamp01((noise(X * 0.7, 0.5, seed + 4) - 0.45) * 3) * clamp01(1 - (h - y) / (2.5 + 5 * noise(X * 0.4, 3, seed)));
      const foot = clamp01(1 - y / 2) * 0.6, top = clamp01(1 - (h - y) / 1.2) * 0.4;
      return lerp3(lerp3(dim3(c, 0.85 + n * 0.35), pale, clamp01((n - 0.52) * 3)), soot, clamp01(drip * 0.8 + foot + top));
    };
    const nx = Math.max(1, Math.round(e.len / (k.hi ? 1.6 : 4)));
    skin(k, steps(0, e.len, nx), steps(-0.8, h - 0.1, k.hi ? Math.round(h / 2) : 3), 0.015, col, o);
    if (band) {
      const g = lin(0x5c5e62);
      skin(k, steps(0, e.len, Math.max(1, Math.round(e.len / (k.hi ? 1.5 : 4)))), [7.6, 8.1], 0.03, (x, y) => lerp3(g, c, clamp01((fbm((x + o) * 0.6, y * 2, 41) - 0.45) * 1.3)), o);
    }
  });
}

function hall(k: Kit) {
  const curve = (bow: number, x: number): P2[] => Array.from({ length: 13 }, (_, i): P2 => { const t = i / 12; return [x - bow * Math.sin(Math.PI * t), t * L]; });
  const mid: P2[] = [...curve(4, 18), [22.5, L], [22.5, 0]];
  k.prism(brick, mid, -3, 10, roofM);
  const aud: P2[] = [[21, 0], [36.6, 0], [40.5, 2.5], [39.6, 21.1], [35.9, L], [21, L]];
  k.prism(brick, aud, -3, 11, roofD);
  k.vault(roofD, 22, 0.4, 39, L - 0.4, 11, 1.5, 'x', brick);
  k.box(brickB, 39, -3, 2.6, 49.3, 15.3, 21.1, 'b', roofM);
  for (const [r, h] of [[rect(F, 0, 22, L), 8], [aud, 11], [rect(39, 2.6, 49.3, 21.1), 15.3]] as [P2[], number][]) k.solidPrism(r, -3, h);

  for (const [s, z] of [[1, L], [-1, 0]]) {
    const E = (x0: number, x1: number) => (s > 0 ? new Edge([x0, z], [x1, z]) : new Edge([x1, z], [x0, z]));
    const end = s > 0 ? 35.9 : 36.6, south = s > 0;
    if (south) flank(k, E(F + 0.45, 17.5), HT, 51, brick.c, true); else flank(k, E(F, 17.5), 8.1, 61);
    for (const [x0, x1, h] of [[17.5, 24, 10.6], [24, 30, 11.6], [30, end, 12.3]]) {
      k.box(brick, x0, 8, z - (south ? 0.4 : 0), x1, h, z + (south ? 0 : 0.4), k.lo ? 'b' : south ? 'bs' : 'bn');
      flank(k, E(x0, x1), h, south ? 51 : 61, brick.c, south);
    }
  }
  flank(k, new Edge([35.9, L], [39.6, 21.1]), 11, 51);
  flank(k, new Edge([40.5, 2.5], [36.6, 0]), 11, 61);
  if (k.mid) {
    k.on(new Edge([0, L], [36, L]), () => {
      k.box(mat('plain', 0x8a8478, { r: 0.6 }), 4.3, 7.2, 0, 4.8, 7.5, 0.3, 'n');
      const pipe = mat('plain', 0x6a5e58, { r: 0.7 });
      if (k.hi) { k.relief(pipe, 0.6, 7.3, 17.4, 7.35, 0.07); k.relief(pipe, 4.52, 4.6, 4.57, 7.2, 0.07); }
      k.panel(mat('plain', 0x2a2826, { r: 0.6 }), 8.6, -0.5, 10.2, 2.4, 0.04);
      k.relief(tint(brick, 0.7), 8.5, 2.4, 10.3, 2.6, 0.06);
    });
    k.hvac(5.5, 8.15, 15.2, 2.2, 1.6, 1.1); k.hvac(8, 8.1, 5.2, 1.8, 1.4, 1); k.hvac(13, 8.1, 6.3, 3.4, 1, 0.7);
  }
  for (const e of edgesOf(rect(39, 2.6, 49.3, 21.1))) {
    if (e.nx > 0.5) { if (k.mid) k.on(e, () => k.relief(coping, -0.04, 15.16, e.len + 0.04, 15.35, 0.06, -0.3)); rearWall(k, e); continue; }
    if (e.nx < -0.5) { if (k.mid) k.on(e, () => k.relief(coping, -0.04, 15.16, e.len + 0.04, 15.35, 0.06, -0.3)); continue; }
    flank(k, e, 15.3, e.nz > 0 ? 71 : 81, brickB.c);
    if (k.lo || e.nz < 0) continue;
    k.on(e, () => {
        const steel = mat('plain', 0x3a3330, { r: 0.6, m: 0.4 }), a = 2.2, b = 6.2, y = 4.6, d = 1.5;
        k.box(steel, a, y - 0.15, 0, b, y, d, 'n');
        k.box(mat('metal', 0x8e908c, { m: 0.3 }), a + 0.5, y, 0.1, b - 0.6, y + 1.5, d - 0.25);
        for (const x of [a + 0.1, b - 0.1]) k.box(steel, x - 0.07, -1, d - 0.17, x + 0.07, y - 0.15, d - 0.03, 'bt');
        k.rail(steel, [a, y, d], [b, y, d]); k.rail(steel, [a, y, 0], [a, y, d]); k.rail(steel, [b, y, 0], [b, y, d]);
        if (k.hi) for (const x of [a + 0.1, b - 0.1]) k.beam(steel, [x, y - 1.4, d - 0.1], [x, y - 0.15, 0.1], 0.08);
    });
  }
}

export default {
  key: 'orpheum_champaign', name: 'Orpheum Champaign', ref: [-1335.4, -1349, -1281.9, -1314.2],
  ids: ['osm:way/613881370'], ownsStorefronts: ['orpheum-childrens-science-museum'], match: /(?!)/, doors: [{ at: [-1335.07, -1331.17], main: true }],
  view: [-1, 0.1], height: 10, ownCollision: true,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(OX, 0, OZ, YAW, () => {
      k.box(brick, F, -3, 0, 18, 8.1, S0, 'b', roofW);
      k.box(brick, F + REC, -3, S0, 18, 8.15, L - 0.05, 'bs', roofW);
      k.box(brick, F + 0.4, -3, L - 0.4, 17.5, HT, L, 'bw');
      const e = new Edge([F, 0], [F, L]);
      k.box(cream, F - 0.01, 8.1, 0.02, F + 0.4, HS, S0, 'b');
      k.on(e, () => {
        const n = 3, P = 0.8, w = (S0 - P * n) / n;
        for (let i = 0; i < n; i++) {
          const a = i * (w + P);
          k.box(brick, a, -3, -0.2, a + P, 7.7, 0.28, 'nb');
          if (k.mid) {
            k.box(tint(stone, 0.88), a - 0.04, -1, -0.2, a + P + 0.04, 0.55, 0.33, 'nb');
            k.relief(stone, a + 0.25, 4.3, a + P - 0.25, 4.6, 0.03, 0.28);
            k.relief(stone, a + 0.25, 7.3, a + P - 0.25, 7.6, 0.03, 0.28);
          }
          shopBay(k, a + P, a + P + w, i === 0 ? -1 : 1);
        }
        k.box(cream, 0, 7.55, -0.02, S0, HS, 0.3, 'nb');
        k.box(white, -0.05, HS - 0.12, -0.45, S0, HS + 0.03, 0.38, '');
        k.relief(white, -0.02, 7.53, S0, 7.68, 0.36);
        if (k.hi) for (let i = 0; i < n; i++) {
          const x0 = i * (w + P) + P + 0.3, x1 = x0 + w - 0.6, g = tint(cream, 0.92);
          for (const y of [7.85, 8.3]) k.panel(g, x0, y, x1, y + 0.03, 0.31);
          for (const x of [x0, x1 - 0.03]) k.panel(g, x, 7.85, x + 0.03, 8.33, 0.31);
        }
      });
      theatreBay(k, e);
      hall(k);
    });
  },
} satisfies Model;
