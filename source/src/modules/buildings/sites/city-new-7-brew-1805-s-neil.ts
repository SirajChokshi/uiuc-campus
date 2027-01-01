
import { SURF, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const GLOW: Surf = { s: SURF.lamp, c: 0x1018c0 };
const BLUE: Surf = { s: SURF.plain, c: 0x1f5fb4 };
const SEAM: Surf = { s: SURF.seam, c: 0x1f5fb4 };
const RIB: Surf = { s: SURF.plain, c: 0x1a4f9c };
const UNDER: Surf = { s: SURF.plain, c: 0xc8cacc };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff4e0 };
const NAVY = 0x161c2c, CREAM = 0xf2ece0;
const INK: Surf = { s: SURF.plain, c: NAVY };
const WHITE: Surf = { s: SURF.plain, c: CREAM };
const RED: Surf = { s: SURF.plain, c: 0xc8202c };
const PAVE: Surf = { s: SURF.concrete, c: 0x8a8884 };
const BASE: Surf = { s: SURF.plain, c: 0x2a2c30 };
const MARK: Surf = { s: SURF.plain, c: 0x9a9c9e };

const CX = -1575.5, WALL = 2.5, Z0 = 1474.8, Z1 = 1484.2, CZ = (Z0 + Z1) / 2;
const HALF = 3.05, RISE = 1.25, T = 0.4, O = 0.5, CUT = 2.62;
const R = (HALF * HALF + RISE * RISE) / (2 * RISE);
const CY = 3.15, CF = 0.45, CD = 3.4, CA = Z0 - 1.2, CB = Z1 + 1.2;

const us = (a: number, b: number, c: number) => Array.from({ length: c + 1 }, (_, i) => a + ((b - a) * i) / c);

function roof(k: MassSite) {
  const m = k.m, base = k.mass.y1, crown = base + 1.0;
  const y = (u: number) => crown - R + Math.sqrt(R * R - u * u);
  const n = [12, 5, 4][k.lod];
  const P = (u: number, d: number, z: number): P3 => [CX + u, y(u) + d, z];
  const end = (u: number[], z: number, d: number) => {
    for (let i = 0; i + 1 < u.length; i++) {
      m.paint(BLUE).faceTo([P(u[i], 0, z), P(u[i + 1], 0, z), P(u[i + 1], T, z), P(u[i], T, z)], 0, 0, d);
      if (k.lod < 2) m.paint(GLOW).faceTo([P(u[i], 0.12, z + d * 0.02), P(u[i + 1], 0.12, z + d * 0.02), P(u[i + 1], 0.2, z + d * 0.02), P(u[i], 0.2, z + d * 0.02)], 0, 0, d);
    }
  };
  const slab = (u: number[], a: number, b: number) => {
    for (let i = 0; i + 1 < u.length; i++) {
      m.paint(SEAM).faceTo([P(u[i], T, a), P(u[i + 1], T, a), P(u[i + 1], T, b), P(u[i], T, b)], 0, 1, 0);
      if (k.lod < 2) m.paint(BLUE).faceTo([P(u[i], 0, a), P(u[i + 1], 0, a), P(u[i + 1], 0, b), P(u[i], 0, b)], 0, -1, 0);
    }
  };
  const edge = (u: number, a: number, b: number, lit: boolean) => {
    const d = Math.sign(u);
    m.paint(BLUE).faceTo([P(u, 0, a), P(u, 0, b), P(u, T, b), P(u, T, a)], d, 0, 0);
    if (lit && k.lod < 2) {
      const q = (h: number, z: number): P3 => [CX + u + d * 0.02, y(u) + h, z];
      m.paint(GLOW).faceTo([q(0.12, a), q(0.12, b), q(0.2, b), q(0.2, a)], d, 0, 0);
    }
  };
  const a0 = Z0 - O, a1 = Z1 + O, c0 = CZ - 2.3, c1 = CZ + 2.3;
  const mid = us(-CUT, CUT, n);
  slab(mid, a0, a1); end(mid, a0, -1); end(mid, a1, 1);
  for (const d of [-1, 1]) {
    const wing = d < 0 ? us(-HALF, -CUT, 1) : us(CUT, HALF, 1);
    for (const [a, b] of [[a0, c0], [c1, a1]]) { slab(wing, a, b); end(wing, a, -1); end(wing, b, 1); edge(d * HALF, a, b, true); }
    edge(d * CUT, c0, c1, false);
  }
  m.paint(k.detail.style.wall);
  const lo = k.mass.y0 - 4.5 + CY + CF - 0.05, sk = WALL + 0.07;
  for (const d of [-1, 1]) m.faceTo([[CX + d * sk, lo, Z0 - 0.07], [CX + d * sk, lo, Z1], [CX + d * sk, y(CUT) + 0.05, Z1], [CX + d * sk, y(CUT) + 0.05, Z0 - 0.07]], d, 0, 0);
  const g = us(-sk, sk, n);
  for (const [z, d, b] of [[Z0 - 0.07, -1, lo], [Z1, 1, base - 0.05]]) {
    if (k.lod) m.faceTo([[CX - sk, b, z], [CX + sk, b, z], ...[...g].reverse().map((u) => P(u, 0.05, z))], 0, 0, d);
    else for (let i = 0; i < n; i++) m.faceTo([[CX + g[i], b, z], [CX + g[i + 1], b, z], P(g[i + 1], 0.05, z), P(g[i], 0.05, z)], 0, 0, d);
  }
  if (k.lod) return;
  m.paint(RIB);
  for (let z = a0 + 0.45; z < a1 - 0.2; z += 0.6) {
    const h = z > c0 && z < c1 ? CUT : HALF, r = us(-h, h, 6);
    for (let i = 0; i < 6; i++) {
      const q = (u: number, w: number): P3 => P(u, T + 0.03, z + w);
      m.faceTo([q(r[i], -0.03), q(r[i + 1], -0.03), q(r[i + 1], 0.03), q(r[i], 0.03)], 0, 1, 0);
    }
  }
}

const GLYPH: Record<string, string> = {
  B: '000424231302 12022000', C: '24040020', D: '00041423211100', E: '24040020 0212', F: '000424 0212', H: '0004 2024 0222',
  I: '1014', N: '00042024', O: '0004242000', R: '0004242202 1220', S: '240402222000', T: '0424 1410', U: '04002024', V: '041024', W: '0405121524',
};

function logo(k: MassSite, d: number) {
  const m = k.m, yc = k.mass.y0 + 0.98, R0 = 1.3, n = [28, 10, 8][k.lod];
  const P = (u: number, v: number, o: number): P3 => [CX + d * (WALL + o), yc + v * 0.96, CZ - d * u * 0.96];
  const ring = (r: number, o: number) => Array.from({ length: n }, (_, i) => P(r * Math.cos((i / n) * 2 * Math.PI), r * Math.sin((i / n) * 2 * Math.PI), o));
  const disc = (s: Surf, r: number, o: number) => m.paint(s).faceTo(ring(r, o), d, 0, 0);
  const F = 0.18;
  if (k.lod === 2) { disc(INK, R0, 0.1); disc(WHITE, 0.85, 0.2); return; }
  const back = ring(R0, 0), front = ring(R0, F);
  m.paint(INK);
  for (let i = 0; !k.lod && i < n; i++) {
    const j = (i + 1) % n, a = ((i + 0.5) / n) * 2 * Math.PI;
    m.faceTo([back[i], back[j], front[j], front[i]], 0, Math.sin(a), -d * Math.cos(a));
  }
  const e = k.lod ? 0.05 : 0.012;
  if (!k.lod) { disc(WHITE, R0, F); disc(INK, R0 - 0.07, F + e); } else disc(INK, R0, F);
  const c = F + 2 * e;
  disc(WHITE, 0.86, c);
  const stroke = (s: Surf, pts: number[][], w: number, o: number) => {
    m.paint(s);
    const S = (p: number[]) => [p[0] + p[1] * 0.22, p[1]];
    for (let i = 0; i + 1 < pts.length; i++) {
      const [ax, ay] = S(pts[i]), [bx, by] = S(pts[i + 1]), l = Math.hypot(bx - ax, by - ay), ux = (bx - ax) / l, uy = (by - ay) / l;
      const h = w / 2, x = ux * h * 0.7, z = uy * h * 0.7, nx = -uy * h, ny = ux * h;
      m.faceTo([P(ax - x + nx, ay - z + ny, o), P(bx + x + nx, by + z + ny, o), P(bx + x - nx, by + z - ny, o), P(ax - x - nx, ay - z - ny, o)], d, 0, 0);
    }
  };
  const seven = [[-0.5, 0.3], [-0.46, 0.46], [0.12, 0.46], [-0.22, -0.05], [-0.3, -0.5]];
  const b = k.lod
    ? [[0.08, 0.3], [0.42, 0.28], [0.42, 0.02], [0.1, 0], [0.46, -0.04], [0.48, -0.4], [0.06, -0.42], [0.08, 0.3]]
    : [[0.08, 0.3], [0.32, 0.32], [0.44, 0.24], [0.44, 0.1], [0.32, 0.01], [0.1, 0], [0.36, -0.01], [0.5, -0.12], [0.5, -0.3], [0.36, -0.42], [0.06, -0.42], [0.08, 0.3]];
  stroke(INK, b, 0.13, c + e);
  if (!k.lod) stroke(WHITE, seven, 0.26, c + 2 * e);
  stroke(RED, seven, 0.17, c + 3 * e);
  if (k.lod) return;
  m.paint(WHITE);
  const arc = (text: string, mid: number, dir: number, r: number, h: number, w: number, adv: number) => {
    [...text].forEach((ch, i) => {
      const t = mid + dir * (i - (text.length - 1) / 2) * (adv / r), cx = Math.cos(t), cy = Math.sin(t);
      const A = (x: number, y: number) => P(cx * (r - dir * y) - dir * cy * x, cy * (r - dir * y) + dir * cx * x, c);
      for (const line of (GLYPH[ch] ?? '').split(' ')) {
        const pts = (line.match(/../g) ?? []).map((q) => [((+q[0] - 1) * w) / 2, ((+q[1] - 2) * h) / 4]);
        for (let j = 0; j + 1 < pts.length; j++) {
          const [ax, ay] = pts[j], [bx, by] = pts[j + 1], l = Math.hypot(bx - ax, by - ay), k2 = 0.024 / l;
          const ux = (bx - ax) * k2, uy = (by - ay) * k2;
          m.faceTo([A(ax - ux - uy, ay - uy + ux), A(bx + ux - uy, by + uy + ux), A(bx + ux + uy, by + uy - ux), A(ax - ux + uy, ay - uy - ux)], d, 0, 0);
        }
      }
    });
  };
  arc('SEVEN BREW', Math.PI / 2, -1, 1.07, 0.22, 0.14, 0.23);
  arc('DRIVE THRU COFFEE', -Math.PI / 2, 1, 1.07, 0.17, 0.1, 0.165);
  for (const u of [-1.07, 1.07]) m.faceTo([P(u - 0.07, 0.1, c), P(u, 0.2, c), P(u + 0.07, 0.1, c)], d, 0, 0);
}

function canopy(k: MassSite, d: number) {
  const m = k.m, y = k.mass.y0 + CY, x0 = CX + d * WALL, x1 = x0 + d * CD, xm = (x0 + x1) / 2, zm = (CA + CB) / 2;
  const posts = [CA + 0.3, CB - 0.3];
  if (k.col) { for (const z of posts) m.box(x1 - d * 0.3, y - CY - 0.5, z, 0.3, CY + 0.5, 0.3); return; }
  m.paint(BLUE).box(xm, y, zm, CD, CF, CB - CA, 1, 0, k.lod === 2 ? 1 : 0);
  if (k.lod === 2) return;
  m.paint(UNDER).faceTo([[x0, y - 0.01, CA + 0.15], [x1 - d * 0.15, y - 0.01, CA + 0.15], [x1 - d * 0.15, y - 0.01, CB - 0.15], [x0, y - 0.01, CB - 0.15]], 0, -1, 0);
  const g0 = y + 0.16, g1 = y + 0.25, xo = x1 + d * 0.02;
  m.paint(GLOW).faceTo([[xo, g0, CA], [xo, g0, CB], [xo, g1, CB], [xo, g1, CA]], d, 0, 0);
  for (const [z, s] of [[CA - 0.02, -1], [CB + 0.02, 1]]) m.faceTo([[x0, g0, z], [xo, g0, z], [xo, g1, z], [x0, g1, z]], 0, 0, s);
  m.paint(BLUE);
  for (const z of posts) m.box(x1 - d * 0.3, k.groundY(x1, z) - 0.3, z, 0.3, y - k.groundY(x1, z) + 0.3, 0.3, 1, 0, 3);
  if (k.lod) return;
  m.paint(LAMP);
  for (let z = CA + 1.4; z < CB - 1; z += 2.1) m.box(xm, y - 0.04, z, 0.4, 0.03, 0.4, 1, 0, 2);
}

function skirt(k: MassSite, d: number) {
  const m = k.m, g = k.mass.y0, x = CX + d * (WALL + 0.06), top = g + 1.18;
  const door = d > 0 ? 1482.9 : 1476.1;
  m.paint(BASE);
  for (const [a, b] of [[Z0, door - 0.62], [door + 0.62, Z1]]) m.box(x - d * 0.04, g - 0.4, (a + b) / 2, 0.08, top - g + 0.4, b - a, 1, 0, 3);
  if (k.lod) return;
  m.paint(MARK);
  const zc = d > 0 ? 1478.8 : 1480.2, y = g + 0.62;
  for (const o of [-0.45, 0, 0.45]) for (const v of [-1, 1]) {
    const Q = (u: number, h: number): P3 => [x + d * 0.015, y + h, zc - d * (u + o)];
    m.faceTo([Q(-0.14, v * 0.26), Q(0.02, v * 0.26), Q(0.2, 0), Q(0.04, 0)], d, 0, 0);
  }
}

function pave(k: MassSite, x0: number, x1: number, z0: number, z1: number, open: string) {
  const m = k.m, step = k.lod ? 30 : 4, nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const X = (i: number) => x0 + ((x1 - x0) * i) / nx, Z = (j: number) => z0 + ((z1 - z0) * j) / nz;
  const P = (x: number, z: number, h = 0.07): P3 => [x, k.groundY(x, z) + h, z];
  const q = (a: P3, b: P3, c: P3, d: P3) => m.faceTo([a, b, c, d], 0, 1, 0);
  m.paint(PAVE);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const a = X(i), b = X(i + 1), c = Z(j), d = Z(j + 1), r = 0.8;
    q(P(a, c), P(b, c), P(b, d), P(a, d));
    if (k.lod) continue;
    if (!i && open.includes('w')) q(P(a - r, c, -0.04), P(a, c), P(a, d), P(a - r, d, -0.04));
    if (i === nx - 1 && open.includes('e')) q(P(b, c), P(b + r, c, -0.04), P(b + r, d, -0.04), P(b, d));
    if (!j && open.includes('n')) q(P(a, c - r, -0.04), P(b, c - r, -0.04), P(b, c), P(a, c));
    if (j === nz - 1 && open.includes('s')) q(P(a, d), P(b, d), P(b, d + r, -0.04), P(a, d + r, -0.04));
  }
}

export default {
  id: 'new:7-brew-1805-s-neil',
  keepCorrections: true,
  draw(k) {
    if (k.mass.part === 1) { roof(k); logo(k, 1); logo(k, -1); return; }
    canopy(k, 1); canopy(k, -1);
    if (k.lod === 2) return;
    skirt(k, 1); skirt(k, -1);
    const W = -1591.6, E = -1567, N = 1469.5, S = 1489.5;
    pave(k, W, E, N, S, 'nes');
    pave(k, -1588, -1574, S, 1503.6, 'we');
    const m = k.m, n = k.lod ? 2 : 10, K = (x: number, i: number, h: number): P3 => { const z = N + ((S - N) * i) / n; return [x, k.groundY(E, z) + h, z]; };
    m.paint({ s: SURF.concrete, c: 0xa8a6a0 });
    for (let i = 0; i < n; i++) {
      m.faceTo([K(E - 0.1, i, 0.2), K(E + 0.1, i, 0.2), K(E + 0.1, i + 1, 0.2), K(E - 0.1, i + 1, 0.2)], 0, 1, 0);
      for (const d of [-1, 1]) m.faceTo([K(E + d * 0.1, i, -0.3), K(E + d * 0.1, i + 1, -0.3), K(E + d * 0.1, i + 1, 0.2), K(E + d * 0.1, i, 0.2)], d, 0, 0);
    }
    for (const [i, d] of [[0, -1], [n, 1]]) m.faceTo([K(E - 0.1, i, -0.3), K(E + 0.1, i, -0.3), K(E + 0.1, i, 0.2), K(E - 0.1, i, 0.2)], 0, 0, d);
  },
  collide(k) {
    if (k.mass.part !== 0) return;
    canopy(k, 1); canopy(k, -1);
  },
} satisfies Site;
