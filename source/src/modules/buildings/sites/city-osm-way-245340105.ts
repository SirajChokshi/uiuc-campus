import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';

const GREEN: Surf = { s: SURF.metal, c: 0x2c6654 };
const ROOF: Surf = { s: SURF.seam, c: 0x2f6a58 };
const UNDER: Surf = { s: SURF.plain, c: 0xc4bcae };
const STONE: Surf = { s: SURF.dressed, c: 0xd8d0c2 };
const DARK: Surf = { s: SURF.metal, c: 0x24272a };
const PAVE: Surf = { s: SURF.concrete, c: 0xb3aea4 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };

function strip(k: MassSite, e: Edge, s0: number, s1: number, a: number, b: number, h: number, o0: number, o1: number) {
  const P = (s: number, y: number, o: number) => at(e, s, y, o), m = k.m;
  m.faceTo([P(s0, a - h, o1), P(s1, b - h, o1), P(s1, b, o1), P(s0, a, o1)], e.nx, 0, e.nz);
  m.faceTo([P(s0, a, o0), P(s1, b, o0), P(s1, b, o1), P(s0, a, o1)], 0, 1, 0);
  if (k.lod === 0) m.faceTo([P(s0, a - h, o0), P(s1, b - h, o0), P(s1, b - h, o1), P(s0, a - h, o1)], 0, -1, 0);
}

const X0 = -974.1, X1 = -971.38, Z0 = -1029.15, Z1 = -1031.45, PX = -974.0, PZ = -1031.35;
const floorOf = (k: MassSite) => k.doors[0]?.ground ?? k.model.base;

function canopy(k: MassSite) {
  const m = k.m, y = floorOf(k) + 2.6, hi = y + 1.0, lo = y + 0.22;
  const A: P3 = [X0, hi, Z0], B: P3 = [X1, hi, Z0], C: P3 = [X1, lo, Z1], D: P3 = [X0, lo, Z1];
  m.paint(ROOF).faceTo([A, B, C, D], 0, 1, -0.4);
  m.paint(GREEN);
  m.faceTo([[X0, y, Z0], [X0, y, Z1], D, A], -1, 0, 0);
  m.faceTo([[X0, y, Z1], [X1, y, Z1], C, D], 0, 0, -1);
  if (k.lod < 2) m.paint(UNDER).faceTo([[X0, y, Z0], [X1, y, Z0], [X1, y, Z1], [X0, y, Z1]], 0, -1, 0);
  if (k.lod === 0) {
    m.paint(GREEN);
    for (let x = X0 + 0.35; x < X1 - 0.1; x += 0.5) m.beam([x, hi + 0.02, Z0 - 0.05], [x, lo + 0.02, Z1], 0.035);
    m.paint(LAMP).box(-972.7, y - 0.05, -1030.3, 0.5, 0.05, 0.3, 1, 0, 2);
  }
  if (k.lod < 2) post(k);
}

function post(k: MassSite) {
  const g = k.groundY(PX, PZ) - 0.2;
  k.m.paint(DARK).box(PX, g, PZ, 0.07, floorOf(k) + 2.62 - g, 0.07, 1, 0, 3);
}

function paving(k: MassSite) {
  const m = k.m, x0 = -975.6, x1 = -971.38, z0 = -1033.1, z1 = -1029.15;
  const g = (x: number, z: number): P3 => [x, k.groundY(x, z) + 0.07, z];
  const A = g(x0, z0), B = g(x1, z0), C = g(x1, z1), D = g(x0, z1);
  const low = (p: P3): P3 => [p[0], p[1] - 0.6, p[2]];
  m.paint(PAVE).faceTo([A, B, C, D], 0, 1, 0);
  m.faceTo([A, B, low(B), low(A)], 0, 0, -1);
  m.faceTo([A, D, low(D), low(A)], -1, 0, 0);
  m.faceTo([D, C, low(C), low(D)], 0, 0, 1);
  if (k.lod === 0) {
    const J = (x: number, z: number): P3 => {
      const u = (x - x0) / (x1 - x0), v = (z - z0) / (z1 - z0);
      const n = A[1] + (B[1] - A[1]) * u, s = D[1] + (C[1] - D[1]) * u;
      return [x, n + (s - n) * v + 0.01, z];
    };
    m.paint({ s: SURF.concrete, c: shade(PAVE.c, 0.7) });
    for (const x of [-974.2, -972.8]) m.faceTo([J(x, z0), J(x + 0.03, z0), J(x + 0.03, z1), J(x, z1)], 0, 1, 0);
    m.faceTo([J(x0, -1031), J(x1, -1031), J(x1, -1030.97), J(x0, -1030.97)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/245340105',
  keepCorrections: true,
  draw(k) {
    const m = k.m, roof = k.detail.roof, base = k.model.base;
    const top = (e: Edge, s: number) => { const p = pt2(e, s, -0.05); return roof.heightAt(p[0], p[1]); };
    for (const w of k.detail.walls) {
      const e = edgeAB(w.e.a, w.e.b), L = e.len, a = top(e, 0.05), b = top(e, L - 0.05);
      const y = (s: number) => a + ((b - a) * (s - 0.05)) / (L - 0.1);
      const shop = w.taken.length > 0;
      m.paint(GREEN);
      strip(k, e, -0.06, L + 0.06, y(0) + 0.05, y(L) + 0.05, 0.2, -0.12, 0.06);
      if (k.lod === 2) continue;
      m.paint(w.style.wall);
      if (w.front || k.lod === 0) strip(k, e, -0.08, L + 0.08, y(0) - 0.15, y(L) - 0.15, 0.24, 0, 0.08);
      if (k.lod === 0 && (w.front || L < 4)) {
        const n = Math.max(2, Math.round((L - 0.5) / 0.62)), step = (L - 0.6) / (n - 1);
        for (let i = 0; i < n; i++) {
          const s = 0.3 + i * step, t = y(s) - 0.38;
          m.relief(e, s - 0.14, s + 0.14, t - 0.12, t, 0.07);
          m.relief(e, s - 0.11, s + 0.11, t - 0.24, t - 0.12, 0.05);
          m.relief(e, s - 0.08, s + 0.08, t - 0.34, t - 0.24, 0.03);
        }
      }
      m.paint(STONE);
      const quoins = (s: number, dir: number, upTo: number) => {
        for (let q = 0, h = base + 0.35; h + 0.2 < upTo; q++, h += 0.42) {
          const len = q % 2 ? 0.24 : 0.34, s0 = dir > 0 ? s : s - len, s1 = dir > 0 ? s + len : s;
          if (k.lod === 0) m.relief(e, s0, s1, h, h + 0.2, 0.025); else m.wall(e, s0, s1, h, h + 0.2, 0, 0, 0.02);
        }
      };
      if (w.front && !shop) quoins(0, 1, y(0) - 0.8);
      if (w.front && shop) { quoins(0, 1, y(0) - 0.8); quoins(L, -1, y(L) - 0.8); }
      if (e.nz < -0.9) quoins(L, -1, y(L) - 0.8);
      if (e.nz > 0.9) quoins(0, 1, y(0) - 0.8);
      if (w.front && !shop) {
        const g = floorOf(k), c = 2.2;
        m.paint(GREEN).relief(e, c - 0.7, c + 0.7, g + 1.6, g + 1.98, 0.04);
        if (k.lod === 0) k.signs.push({ text: 'Dr. Anita B. Pride', p: at(e, c, g + 1.79, 0.05), nx: e.nx, nz: e.nz, w: 1.34, h: 0.32, fg: 0xffffff, bg: 0x2f6655, serif: false, lit: true });
        if (k.lod === 0) m.paint(DARK).relief(e, c - 0.2, c + 0.2, g + 1.05, g + 1.35, 0.1);
      }
      const door = k.doors.find((o) => o.wall === w);
      if (door) {
        const g = door.ground + door.rise, h = g + door.h, j = door.w / 2 + 0.06, c = door.s;
        m.paint(STONE);
        m.relief(e, c - j - 0.2, c - j, g - 0.2, h + 0.04, 0.05);
        m.relief(e, c + j, c + j + 0.2, g - 0.2, h + 0.04, 0.05);
        m.relief(e, c - j - 0.2, c + j + 0.2, h + 0.04, h + 0.24, 0.07);
      }
    }
    canopy(k);
    if (k.lod < 2) paving(k);
  },
  collide: post,
} satisfies Site;
