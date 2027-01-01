import * as D from './_city-0-kit.ts';
import { emblemTag } from '../fixes/emblem.ts';
import { MODE, SURF, at, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';

const P_ = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const BAND = P_(0xc4bdb0);
const PAVE = P_(0xd8d2c6);
const SOFFIT = P_(0xfff1dc);
const RIM = P_(0xfff8ec);
const CAPM = P_(0x2e3135);
const MULL = P_(0xaab0b4);
const ALU = P_(0x8a8f91);
const JOINT = P_(0x8f897d);
const SOIL = P_(0x4a3a2c);
const LAMP = P_(0xffe6c4, SURF.lamp);
const UNDER = 3.5, BEAM = 3.05;

function bar(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lite = false, o = 0) {
  m.wall(e, s0, s1, y0, y1, s0, y0, d);
  if (lite) return;
  m.faceTo([at(e, s0, y1, o), at(e, s1, y1, o), at(e, s1, y1, d), at(e, s0, y1, d)], 0, 1, 0);
  m.faceTo([at(e, s0, y0, o), at(e, s1, y0, o), at(e, s1, y0, d), at(e, s0, y0, d)], 0, -1, 0);
  m.faceTo([at(e, s0, y0, o), at(e, s0, y0, d), at(e, s0, y1, d), at(e, s0, y1, o)], -e.tx, 0, -e.tz);
  m.faceTo([at(e, s1, y0, o), at(e, s1, y0, d), at(e, s1, y1, d), at(e, s1, y1, o)], e.tx, 0, e.tz);
}
const flatQ = (m: MeshBuf, x0: number, z0: number, x1: number, z1: number, y: number, up: number) => m.faceTo([[x0, y, z0], [x1, y, z0], [x1, y, z1], [x0, y, z1]], 0, up, 0);

function quad(m: MeshBuf, p: P3[], c: number[], n: P3, face: P3, uv: [number, number][] = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
  const a = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], b = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
  const w = (a[1] * b[2] - a[2] * b[1]) * face[0] + (a[2] * b[0] - a[0] * b[2]) * face[1] + (a[0] * b[1] - a[1] * b[0]) * face[2];
  const v = p.map((q, i) => { m.col = c[i]; return m.v(q[0], q[1], q[2], n[0], n[1], n[2], uv[i][0], uv[i][1]); });
  if (w < 0) m.q(v[0], v[3], v[2], v[1]); else m.q(v[0], v[1], v[2], v[3]);
}

const GLOW_CELL = 1;

function glow(k: MassSite) {
  const w = k.model.detail![0].style.win;
  const id = k.kit.id('far-commons-glow', { ...w, mode: MODE.ribbon, floorH: GLOW_CELL, w: GLOW_CELL, h: GLOW_CELL, sill: 0, recess: 0, cols: 1, rows: 1, trimBits: 0, frameW: 0.01, seed: 11, lit: 1, band: 0, glass: 0x808080, group: 1, lift: 0 });
  k.m.paint(P_(0xffffff), id ? emblemTag(id) : 0, GLOW_CELL);
  return (p: P3[], c: number | number[], n: P3, face: P3 = n) =>
    quad(k.m, p, typeof c === 'number' ? [c, c, c, c] : c, n, face, [[0, 0], [4000, 0], [4000, 4000], [0, 4000]]);
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function band(k: MassSite, y0: number, y1: number, d: number) {
  k.m.paint(BAND);
  for (const w of k.detail.walls) for (const r of w.runs) if (r.hide < y0 && r.s1 - r.s0 > 0.3) bar(k.m, w.e, r.s0, r.s1, y0, y1, d, k.lod > 0);
}

function paving(k: MassSite, x0: number, z0: number, x1: number, z1: number) {
  const step = k.lod ? 6 : 2, nx = Math.ceil((x1 - x0) / step), nz = Math.ceil((z1 - z0) / step);
  const P = (i: number, j: number): P3 => { const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz; return [x, k.groundY(x, z) + 0.09, z]; };
  k.m.paint(PAVE);
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) k.m.faceTo([P(i, j), P(i + 1, j), P(i + 1, j + 1), P(i, j + 1)], 0, 1, 0);
}

function joints(k: MassSite) {
  if (k.lod) return;
  k.m.paint(JOINT);
  for (const w of k.detail.walls) for (const r of w.runs) {
    const L = r.s1 - r.s0, n = Math.round(L / 2.2);
    if (r.hide > k.mass.y0) continue;
    for (let i = 1; i < n; i++) { const s = r.s0 + (i * L) / n; k.m.wall(w.e, s - 0.025, s + 0.025, k.mass.y0 + 0.02, k.mass.y1 - 0.02, 0, 0, 0.02); }
  }
}

function outline(side: number, inset: number, n: number): [number, number][] {
  const wall = side < 0 ? 530.7 : 539.0, z0 = 927.4, z1 = 933.2, out: [number, number][] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n, bow = 0.3 + 1.15 * Math.pow(Math.sin(Math.PI * t), 0.7) * (1.15 - 0.4 * t);
    out.push([wall - side * Math.max(0.05, bow - inset), z0 + inset + (z1 - z0 - 2 * inset) * t]);
  }
  out.push([wall - side * inset, z1 - inset], [wall - side * inset, z0 + inset]);
  return out;
}
function planters(k: MassSite, solid: boolean) {
  const { m } = k, n = solid ? 5 : k.lod ? 4 : 14;
  for (const side of [-1, 1]) {
    const O = outline(side, 0, n), I = outline(side, 0.16, n), g = k.groundY(O[0][0], 930.5), top = g + 0.6;
    const cx = O[n + 1][0];
    m.paint(RIM);
    for (let i = 0; i < n; i++) {
      const a = O[i], b = O[i + 1], dx = (a[0] + b[0]) / 2 - cx, dz = (a[1] + b[1]) / 2 - 930.35;
      m.faceTo([[a[0], g - 0.3, a[1]], [b[0], g - 0.3, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]], dx, 0, dz);
    }
    for (const [a, b, dz] of [[O[n], O[n + 1], 1], [O[n + 2], O[0], -1]] as const) m.faceTo([[a[0], g - 0.3, a[1]], [b[0], g - 0.3, b[1]], [b[0], top, b[1]], [a[0], top, a[1]]], 0, 0, dz);
    if (solid) continue;
    for (let i = 0; i < n; i++) {
      m.paint(RIM); m.faceTo([[O[i][0], top, O[i][1]], [O[i + 1][0], top, O[i + 1][1]], [I[i + 1][0], top, I[i + 1][1]], [I[i][0], top, I[i][1]]], 0, 1, 0);
      m.paint(SOIL); m.faceTo([[I[i][0], top - 0.06, I[i][1]], [I[i + 1][0], top - 0.06, I[i + 1][1]], [cx, top - 0.06, I[i + 1][1]], [cx, top - 0.06, I[i][1]]], 0, 1, 0);
    }
    const count = k.lod ? 4 : 11, ring = outline(side, 0.16, 100);
    for (let i = 0; i < count; i++) {
      const t = 0.1 + (0.8 * i) / (count - 1), [ox, zz] = ring[Math.round(t * 100)], w = Math.abs(ox - cx);
      const xx = cx - side * w * (i % 2 ? 0.38 : 0.6), r = Math.min(0.5, w * 0.5 + 0.08), h = 0.35 + ((i * 7) % 4) * 0.08, seg = k.lod ? 5 : 8;
      m.paint(P_([0x5f8044, 0x6c8c4c, 0x56763f][i % 3], SURF.foliage));
      if (k.lod) { m.cyl(xx, top - 0.08, zz, r, r * 0.3, h, seg); continue; }
      m.cyl(xx, top - 0.08, zz, r * 0.7, r, h * 0.45, seg, false);
      m.cyl(xx, top - 0.08 + h * 0.45, zz, r, r * 0.7, h * 0.4, seg, false);
      m.cyl(xx, top - 0.08 + h * 0.85, zz, r * 0.7, 0, h * 0.25, seg, false);
    }
  }
}

const WARM = 0xffeed6, DOWN: P3 = [0, -1, 0];
const LEAN: P3 = [0, -0.6, -0.8];

function soffit(k: MassSite, x0: number, z0: number, x1: number, z1: number, y: number, nx: number, nz: number, gain: number) {
  const G = glow(k), dx = (x1 - x0) / nx, dz = (z1 - z0) / nz, { lod } = k;
  const C = (x: number, z: number) => {
    const u = (x - x0) / dx, v = (z - z0) / dz, r = Math.hypot((u - Math.floor(u) - 0.5) * dx, (v - Math.floor(v) - 0.5) * dz);
    const edge = clamp(Math.min(x - x0, x1 - x) / dx);
    return shade(WARM, gain * (0.74 + 0.2 / (1 + r * r * 2)) * (0.9 + 0.1 * edge));
  };
  const level = (a: number, b: number, c: number, d: number, h: number): P3[] => [[a, h, b], [c, h, b], [c, h, d], [a, h, d]];
  if (lod) G(level(x0, z0, x1, z1, y), shade(WARM, gain * 0.76), LEAN, DOWN);
  else {
    const gx = nx * 2, gz = nz * 2;
    for (let i = 0; i < gx; i++) for (let j = 0; j < gz; j++) {
      const q = level(x0 + ((x1 - x0) * i) / gx, z0 + ((z1 - z0) * j) / gz, x0 + ((x1 - x0) * (i + 1)) / gx, z0 + ((z1 - z0) * (j + 1)) / gz, y);
      G(q, q.map((p) => C(p[0], p[2])), LEAN, DOWN);
    }
  }
  const spots: [number, number][] = [];
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) spots.push([x0 + (i + 0.5) * dx, z0 + (j + 0.5) * dz]);
  const yy = y - 0.02, r = 0.15;
  for (const [cx, cz] of spots) {
    if (lod) { G(level(cx - r, cz - r, cx + r, cz + r, yy), 0xffffff, LEAN, DOWN); continue; }
    const at8 = (t: number, q: number, h = 0): P3 => [cx + Math.cos((t * Math.PI) / 4) * q, yy + h, cz + Math.sin((t * Math.PI) / 4) * q];
    const halo = shade(WARM, gain * 0.95), rim = r + 0.03;
    for (let t = 0; t < 8; t += 2) G([[cx, yy - 0.015, cz], at8(t, r, -0.015), at8(t + 1, r, -0.015), at8(t + 2, r, -0.015)], 0xffffff, LEAN, DOWN);
    for (let t = 0; t < 8; t++) {
      const p = at8(t, 0.8), q = at8(t + 1, 0.8);
      G([at8(t, rim), at8(t + 1, rim), q, p], [halo, halo, C(q[0], q[2]), C(p[0], p[2])], LEAN, DOWN);
    }
  }
  k.m.paint(LAMP);
  for (const [cx, cz] of spots) {
    if (lod) { flatQ(k.m, cx - r, cz - r - 0.08, cx + r, cz - r, yy, -1); continue; }
    const at8 = (t: number, q: number, h: number): P3 => [cx + Math.cos((t * Math.PI) / 4) * q, h, cz + Math.sin((t * Math.PI) / 4) * q];
    for (let t = 0; t < 8; t++) k.m.faceTo([at8(t, r, yy - 0.015), at8(t + 1, r, yy - 0.015), at8(t + 1, r + 0.03, yy), at8(t, r + 0.03, yy)], 0, -1, 0);
  }
}

function entrance(k: MassSite) {
  const { m, lod } = k, b = k.model.base;
  if (lod === 2) return;
  paving(k, 530.7, 928.3, 539.0, 933.8);
  paving(k, 526.3, 917.4, 542.6, 928.3);
  planters(k, false);
  const U = b + UNDER - 0.03, B = b + BEAM - 0.03;
  m.paint(SOFFIT);
  flatQ(m, 526.3, 918, 542.6, 920, U, -1);
  flatQ(m, 526.3, 920, 529.3, 928.2, U, -1);
  flatQ(m, 540.3, 920, 542.6, 928.2, U, -1);
  soffit(k, 530.7, 928.2, 539.0, 933.8, U, 4, 3, 1.1);
  soffit(k, 529.3, 920, 540.3, 928.2, B, 5, 4, 1.06);
  const G = glow(k), n = lod ? 1 : 10, z = 919.98;
  const beamC = (x: number, v: number) => shade(WARM, (0.72 + (lod ? 0 : 0.07 * Math.cos(((x - 529.3) / 2.2) * 2 * Math.PI))) * (1 - 0.22 * v));
  for (let i = 0; i < n; i++) {
    const a = 529.3 + (11 * i) / n, c = 529.3 + (11 * (i + 1)) / n;
    G([[a, B, z], [c, B, z], [c, U, z], [a, U, z]], [beamC(a, 0), beamC(c, 0), beamC(c, 1), beamC(a, 1)], [0, 0, -1]);
  }
  for (const [a, c] of [[529.3, 530.7], [539.0, 540.3]]) G([[a, B, 928.22], [c, B, 928.22], [c, U, 928.22], [a, U, 928.22]], shade(WARM, 0.62), [0, 0, 1]);
}

function frustum(x0: number, z0: number, x1: number, z1: number, y0: number, y1: number, lean: number, face: (P: (u: number, v: number, o?: number) => P3, len: number, nx: number, nz: number) => void) {
  const sides: [number, number, number, number, number, number][] = [[x1, z0, x0, z0, 0, -1], [x0, z1, x1, z1, 0, 1], [x1, z1, x1, z0, 1, 0], [x0, z0, x0, z1, -1, 0]];
  for (const [ax, az, bx, bz, nx, nz] of sides) {
    const len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
    face((u, v, o = 0) => { const d = lean * v, s = d + (len - 2 * d) * u; return [ax + tx * s - nx * (d - o), y0 + (y1 - y0) * v, az + tz * s - nz * (d - o)]; }, len, nx, nz);
  }
}

function lantern(k: MassSite) {
  const { m, lod } = k, R = k.model.detail![k.model.masses.findIndex((q) => q.part === 12)].roof;
  const cx = 534.45, cz = 922.6, x0 = cx - 4.4, x1 = cx + 4.4, z0 = cz - 1.5, z1 = cz + 1.5;
  const foot = R.heightAt(cx, z0) - 0.05, y0 = foot + 0.36, H = 1.35, y1 = y0 + H, lean = 0.32;
  m.paint(CAPM); m.box(cx, foot - 0.5, cz, x1 - x0, y0 - foot + 0.5, z1 - z0);
  const pitch = (x1 - x0) / 16;
  frustum(x0, z0, x1, z1, y0, y1, lean, (P, len, nx, nz) => {
    const n = Math.round(len / pitch), tilt = lean / H, l = Math.hypot(1, tilt), N: P3 = [nx / l, tilt / l, nz / l];
    m.paint(P_(0x8a959c, SURF.glass));
    const panes = lod ? 1 : n;
    for (let i = 0; i < panes; i++) {
      const g = shade(0x8a959c, lod ? 1 : 0.9 + (((i * 7 + nx * 3 + nz * 2 + 20) % 5) * 0.05)), lo = shade(g, 0.82), hi = shade(g, 1.12);
      quad(m, [P(i / panes, 0), P((i + 1) / panes, 0), P((i + 1) / panes, 1), P(i / panes, 1)], [lo, lo, hi, hi], N, N);
    }
    if (lod === 2) return;
    m.paint(MULL);
    const h = 0.035 / len;
    for (let i = 1; i < n; i++) m.faceTo([P(i / n - h, 0, 0.03), P(i / n + h, 0, 0.03), P(i / n + h, 1, 0.03), P(i / n - h, 1, 0.03)], nx, 0.3, nz);
    m.paint(CAPM);
    m.faceTo([P(0, 0, 0.035), P(0.14 / len, 0, 0.035), P(0.14 / len, 1, 0.035), P(0, 1, 0.035)], nx, 0.3, nz);
    m.faceTo([P(1 - 0.14 / len, 0, 0.035), P(1, 0, 0.035), P(1, 1, 0.035), P(1 - 0.14 / len, 1, 0.035)], nx, 0.3, nz);
    if (lod) return;
    m.paint(P_(0x7d8386));
    for (let i = 1; i < n; i++) {
      const [x, , z] = P(i / n, 0), run = nz ? 4.0 : 2.6, w = 0.025;
      const S = (t: number, s: number): P3 => { const px = x + nx * t + (nz ? s : 0), pz = z + nz * t + (nx ? s : 0); return [px, R.heightAt(px, pz) + 0.04, pz]; };
      m.faceTo([S(0, -w), S(0, w), S(run, w), S(run, -w)], 0, 1, 0);
    }
  });
  m.paint(CAPM); m.box(cx, y1, cz, x1 - x0 - 2 * lean + 0.14, 0.14, z1 - z0 - 2 * lean + 0.14, 1, 0, 0);
  if (lod < 2) { m.paint(ALU); m.cyl(cx + 1.2, y1 + 0.14, cz - 0.5, 0.1, 0.1, 0.3, 6); m.cyl(cx + 1.2, y1 + 0.44, cz - 0.5, 0.2, 0.08, 0.12, 6); }
}

function penthouse(k: MassSite) {
  const { m, mass: q, lod } = k, b = k.model.base;
  const xs = q.poly[0].map((p) => p[0]), zs = q.poly[0].map((p) => p[1]);
  const L = 1.1, x0 = Math.min(...xs) - L, x1 = Math.max(...xs) + L, z0 = Math.min(...zs) - L, z1 = Math.max(...zs) + L;
  const y0 = b + 6.3, y1 = q.y1, CLAD = 0x26282b;
  frustum(x0, z0, x1, z1, y0, y1, L, (P, len, nx, nz) => {
    m.paint(P_(CLAD)); m.faceTo([P(0, 0), P(1, 0), P(1, 1), P(0, 1)], nx, 0.25, nz);
    if (lod === 2) return;
    m.paint(P_(0x34373b));
    const n = Math.round(len / (lod ? 3 : 1.2)), h = 0.05 / len;
    for (let i = 1; i < n; i++) m.faceTo([P(i / n - h, 0, 0.04), P(i / n + h, 0, 0.04), P(i / n + h, 1, 0.04), P(i / n - h, 1, 0.04)], nx, 0.25, nz);
  });
  if (lod === 2) return;
  m.paint(P_(0x2c2f32));
  for (const { e } of k.detail.walls) bar(m, e, -0.05, e.len + 0.05, y1 - 0.2, y1 + 0.08, 0.08, lod > 0);
  const y = q.y1;
  m.paint(ALU);
  m.box(532.3, y, 985.5, 3.0, 1.0, 3.4);
  m.box(536.6, y, 985.5, 1.4, 0.9, 4);
  m.box(534.8, y, 978, 1.0, 0.5, 10);
  m.box(531.4, y, 968, 1.0, 0.8, 1.2);
  if (!lod) { m.paint(P_(0x6d7274, SURF.louver)); flatQ(m, 531.2, 984.3, 533.4, 986.7, y + 1.02, 1); }
}

export default {
  id: 'osm:way/227830853',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none' }); },
  draw(k) {
    const { mass: q, lod } = k, p = q.part, b = k.model.base;
    if (p <= 2) {
      if (lod < 2) band(k, q.y1 - (p ? 0.45 : 0.6), q.y1 - (p ? 0.2 : 0.3), 0.06);
      D.eaves(k, D.outerWalls(k), { fascia: 0.28, color: { s: SURF.plain, c: 0x8d9092 } });
      if (!lod) D.sill(k, D.windows(k, D.outerWalls(k)), { kind: 'stone', h: 0.14, d: 0.12, color: BAND });
      return;
    }
    if (p >= 14) {
      band(k, b + 2.45, b + 2.72, 0.05);
      if (p >= 16 && lod < 2) {
        k.m.paint(P_(0x2b2725));
        for (const { e } of k.detail.walls) if (Math.abs(e.nx) > 0.9) k.m.wall(e, 0, e.len, b + 2.72, q.y1, 0, 0, 0.02);
      }
      return;
    }
    if (p === 9) return penthouse(k);
    if (p === 11) { entrance(k); joints(k); lantern(k); }
  },
  collide(k) { if (k.mass.part === 11) planters(k, true); },
} satisfies Site;
