import { SURF, mixc, shade, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const ROOF: Surf = { s: SURF.membrane, c: 0x4e4e52 };
const TRIM: Surf = { s: SURF.plain, c: 0xe6e4de };
const LEAF: Surf = { s: SURF.plain, c: 0xecebe6 };
const SEAM: Surf = { s: SURF.plain, c: 0xc9c7c0 };
const TRACK: Surf = { s: SURF.plain, c: 0x8a8884 };
const GAP = 0.22, LEAFW = 1.6;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, o);
const slab = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) => (k.lod ? quad(k, e, s0, s1, y0, y1, o1) : k.m.ebox(e, s0, s1, y0, y1, o0, o1, 0));

function sliders(k: MassSite, d: Door) {
  const e = d.wall.e, m = k.m, y = d.ground + d.rise, top = y + d.h + 0.12, out = GAP + LEAFW;
  for (const sx of [-1, 1]) {
    const a = Math.min(d.s + sx * GAP, d.s + sx * out), b = a + LEAFW;
    m.paint(LEAF); slab(k, e, a, b, y + 0.05, top, 0.1, 0.17);
    if (k.lod) continue;
    m.paint(SEAM);
    for (let i = 1; i < 6; i++) { const s = a + (i * LEAFW) / 6; quad(k, e, s - 0.015, s + 0.015, y + 0.15, top - 0.1, 0.18); }
    for (const h of [y + 0.05, y + 1.15, top - 0.12]) m.ebox(e, a, b, h, h + 0.12, 0.17, 0.2, 0);
    for (const s of [a, b - 0.1]) m.ebox(e, s, s + 0.1, y + 0.17, top - 0.12, 0.17, 0.2, 3);
    m.paint(TRACK);
    for (const s of [a + 0.25, b - 0.25]) m.ebox(e, s - 0.04, s + 0.04, top - 0.15, top + 0.14, 0.17, 0.22, 0);
    const h = d.s + sx * (GAP + 0.2);
    m.paint({ s: 0, c: 0x3a3836 }).ebox(e, h - 0.02, h + 0.02, y + 0.95, y + 1.3, 0.2, 0.25, 0);
  }
  if (k.lod === 2) return;
  m.paint(TRACK); slab(k, e, d.s - out - 0.5, d.s + out + 0.5, top + 0.06, top + 0.14, 0.08, 0.16);
  m.paint(TRIM); slab(k, e, d.s - out - 0.55, d.s + out + 0.55, top + 0.14, top + 0.3, 0, 0.3);
}

function trim(k: MassSite) {
  const m = k.m, R = k.detail.roof;
  m.paint(TRIM);
  for (const q of R.eaves) {
    if (q.inner) continue;
    const [a, b, c, d] = q.q, nx = (c[0] + d[0] - a[0] - b[0]) / 2, nz = (c[2] + d[2] - a[2] - b[2]) / 2;
    const P = (p: P3, h: number): P3 => [p[0] + nx * 0.08, p[1] + h, p[2] + nz * 0.08];
    m.faceTo([P(d, 0.03), P(c, 0.03), P(c, -0.22), P(d, -0.22)], nx, 0, nz);
    if (k.lod === 0) m.faceTo([[a[0], a[1] - 0.22, a[2]], [b[0], b[1] - 0.22, b[2]], P(c, -0.22), P(d, -0.22)], 0, -1, 0);
  }
  if (k.lod === 2) return;
  for (const w of k.detail.walls) {
    const e = w.e;
    if (Math.abs(e.nz) > 0.9) { if (k.lod) quad(k, e, 0, e.len, R.eave - 0.08, R.eave + 0.1, 0.06); else m.relief(e, 0, e.len, R.eave - 0.08, R.eave + 0.1, 0.06); }
    if (k.lod === 0) for (const s of [0, e.len - 0.14]) m.relief(e, s, s + 0.14, k.mass.foot - 0.3, R.eave, 0.04, true);
  }
  for (const [A, B] of R.ridges) {
    const L = Math.hypot(B[0] - A[0], B[2] - A[2]), nx = -(B[2] - A[2]) / L, nz = (B[0] - A[0]) / L;
    const P = (q: P3, o: number, h: number): P3 => [q[0] + nx * o, q[1] + h, q[2] + nz * o];
    m.paint({ s: 0, c: shade(ROOF.c, 1.25) });
    for (const s of [-1, 1]) m.faceTo([P(A, 0, 0.05), P(B, 0, 0.05), P(B, s * 0.22, -0.06), P(A, s * 0.22, -0.06)], 0, 1, 0);
  }
}

function vents(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, R = k.detail.roof, n = k.lod ? 6 : 10;
  let y = R.heightAt(562, 2021);
  m.paint({ s: 0, c: 0x6e6e70 }).cyl(562, y - 0.2, 2021, 0.16, 0.16, 1.0, n, false);
  m.cyl(562, y + 0.8, 2021, 0.3, 0.05, 0.18, n);
  y = R.heightAt(561.3, 2038);
  m.paint({ s: 0, c: 0x8c8c8e }).box(561.3, y - 0.2, 2038, 0.6, 0.5, 0.6);
}

const DIRT = 0x7e7062, MUD = 0x5a4c41, TURF = 0x73704f;
const POST: Surf = { s: 0, c: 0x5e5144 }, WIRE: Surf = { s: 0, c: 0x6c675f };

const hash = (i: number, j: number) => { const v = Math.sin(i * 127.1 + j * 311.7) * 43758.5453; return v - Math.floor(v); };
function noise(x: number, z: number) {
  const i = Math.floor(x), j = Math.floor(z), u = x - i, v = z - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
  return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
}
const clamp = (v: number) => Math.min(1, Math.max(0, v));

function ground(k: MassSite, x0: number, z0: number, x1: number, z1: number, tone: (x: number, z: number) => number, fade = 0, surf: number = SURF.gravel, lift = 0.1, wob = 1.2) {
  const m = k.m, step = [2.2, 7, 60][k.lod];
  const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), s0 = m.nv;
  for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
    let x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz, h = lift;
    const w = fade & 1 && i === 0, n = fade & 2 && j === 0, e = fade & 4 && i === nx, s = fade & 8 && j === nz;
    if ((w || n || e || s) && k.lod < 2) {
      const d = noise(x * 0.5, z * 0.5) * wob;
      if (w) x += d; if (e) x -= d; if (n) z += d; if (s) z -= d;
      h = 0;
    }
    m.paint({ s: surf, c: tone(x, z) });
    m.v(x, k.groundY(x, z) + h, z, 0, 1, 0, x, z);
  }
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = s0 + j * (nx + 1) + i, b = a + nx + 1; m.q(a, b, b + 1, a + 1); }
}

const dirt = (x: number, z: number) => shade(mixc(DIRT, MUD, clamp((noise(x / 5, z / 5) - 0.35) * 1.6)), 0.92 + noise(x / 2.2 + 5, z / 2.2) * 0.16);
const FX = 579.6, FZ = 2017.2, FS = 2058.5;

function yard(k: MassSite) {
  ground(k, 556.2, 2044.2, 562.8, 2061, (x, z) => mixc(dirt(x, z), TURF, clamp((Math.abs(x - 559.5) - 1.8) / 1.5) * 0.7), 5);
  ground(k, 564.4, FZ, 569.8, 2044.2, (x, z) => mixc(dirt(x, z), TURF, clamp((x - 567) / 2.8) * 0.85), 12);
}

function fence(k: MassSite, ax: number, az: number, bx: number, bz: number) {
  const m = k.m, L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, H = 1.4;
  const P = (t: number, h: number): P3 => { const x = ax + (bx - ax) * t, z = az + (bz - az) * t; return [x, k.groundY(x, z) + h, z]; };
  const segs = Math.ceil(L / 6);
  if (k.col) {
    for (let i = 0; i < segs; i++) {
      const a = P(i / segs, 0), b = P((i + 1) / segs, 0), lo = Math.min(a[1], b[1]) - 0.5;
      m.box((a[0] + b[0]) / 2, lo, (a[2] + b[2]) / 2, L / segs, Math.max(a[1], b[1]) + H - lo, 0.12, ux, uz);
    }
    return;
  }
  if (k.lod === 2) return;
  const n = Math.max(1, Math.round(L / (k.lod ? 8 : 3)));
  m.paint(POST);
  for (let i = 0; i <= n; i++) {
    const [x, y, z] = P(i / n, 0);
    if (!k.lod) { m.box(x, y - 0.3, z, 0.14, H + 0.42, 0.14, ux, uz); continue; }
    const q: P3[] = [[x - 0.08, y - 0.2, z - 0.08], [x + 0.08, y - 0.2, z + 0.08], [x + 0.08, y + H, z + 0.08], [x - 0.08, y + H, z - 0.08]];
    m.faceTo(q, 1, 0, -1); m.faceTo(q, -1, 0, 1);
  }
  m.paint(WIRE);
  const t = k.lod ? 0.05 : 0.016, r = k.lod ? 1 : segs;
  for (const h of k.lod ? [1.2] : [0.4, 0.72, 1.04, 1.34]) for (let i = 0; i < r; i++) {
    const q = [P(i / r, h - t), P((i + 1) / r, h - t), P((i + 1) / r, h + t), P(i / r, h + t)];
    m.faceTo(q, -uz, 0, ux); m.faceTo(q, uz, 0, -ux);
  }
}

function fences(k: MassSite) {
  fence(k, 564.6, FZ, FX, FZ);
  fence(k, FX, FZ, FX, FS);
  fence(k, 564.8, 2044.3, 562.6, 2048);
  fence(k, 562.6, 2052, 562.6, FS);
  fence(k, 562.6, FS, FX, FS);
}

function clutter(k: MassSite) {
  const m = k.m, ty = k.groundY(572, FZ + 1);
  if (k.col) { m.box(572, ty - 0.4, FZ + 1, 3.4, 1.05, 0.9); return; }
  if (k.lod === 2) return;
  m.paint({ s: SURF.concrete, c: 0xa8a296 }).box(572, ty - 0.4, FZ + 1, 3.4, 1.05, 0.9);
  if (k.lod) return;
  m.paint({ s: 0, c: 0x4a4a44 }).faceTo([[570.42, ty + 0.66, FZ + 0.67], [573.58, ty + 0.66, FZ + 0.67], [573.58, ty + 0.66, FZ + 1.33], [570.42, ty + 0.66, FZ + 1.33]], 0, 1, 0);
}

export default {
  id: 'osm:way/1104445084',
  style(st) { st.roof = ROOF; },
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'none', trim: true, noSign: true }); },
  draw(k) {
    for (const d of k.doors) {
      if (d.wall.e.nz > 0.9) sliders(k, d);
      else if (k.lod === 0) D.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.1, d: 0.06, color: TRIM });
    }
    trim(k); vents(k); yard(k); fences(k); clutter(k);
    D.surround(k, D.windows(k, D.outerWalls(k)), { sill: { kind: 'stone', h: 0.1, d: 0.1, ext: 0.08 }, head: { kind: 'stone', h: 0.16, d: 0.04, ext: 0.1 }, casing: false, color: 0xa8a49b });
  },
  collide(k) { fences(k); clutter(k); },
} satisfies Site;
