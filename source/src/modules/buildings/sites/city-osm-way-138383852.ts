
import { SURF, at, mixc, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const VOID = paint(0x161514), JAMB = paint(0x4a453e, SURF.concrete), STEEL = paint(0x3b3c3d), RAIL = paint(0x8d8f8e), RUST = paint(0x5e4a40);
const DECK = paint(0x8f8a80, SURF.concrete), FLUE = paint(0x45403b, SURF.concrete);
const SOOT = 0x1c1917;
const FLOOR = 3.2;

const hash = (i: number) => { const v = Math.sin(i * 127.1 + 311.7) * 43758.5453; return v - Math.floor(v); };

interface F { k: MassSite; e: Edge; y: number; wall: Surf; seed: number }
const P = (f: F, s: number, y: number, o: number): P3 => at(f.e, s, f.y + y, o);
const flat = (f: F, c: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => f.k.m.paint(c).wall(f.e, s0, s1, f.y + y0, f.y + y1, s0, y0, o);
const lid = (f: F, s0: number, s1: number, y: number, o0: number, o1: number, up: number) => f.k.m.faceTo([P(f, s0, y, o0), P(f, s1, y, o0), P(f, s1, y, o1), P(f, s0, y, o1)], 0, up, 0);
const cheek = (f: F, s: number, y0: number, y1: number, o0: number, o1: number, d: number) => f.k.m.faceTo([P(f, s, y0, o0), P(f, s, y0, o1), P(f, s, y1, o1), P(f, s, y1, o0)], f.e.tx * d, 0, f.e.tz * d);
function block(f: F, c: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  flat(f, c, s0, s1, y0, y1, o1);
  if (f.k.lod === 2) return;
  lid(f, s0, s1, y1, o0, o1, 1);
  if (!f.k.lod) { lid(f, s0, s1, y0, o0, o1, -1); cheek(f, s0, y0, y1, o0, o1, -1); cheek(f, s1, y0, y1, o0, o1, 1); }
}

function stain(f: F, c: number, y0: number, y1: number, half: (t: number) => number, dark: (t: number) => number, o: number, seed: number) {
  const m = f.k.m, e = f.e, rows = f.k.lod ? 2 : 6, cols = [-1, -0.55, 0, 0.55, 1], edge = [0, 0.85, 1, 0.85, 0];
  const i0 = m.nv;
  for (let j = 0; j <= rows; j++) {
    const t = j / rows, y = y0 + (y1 - y0) * t, drift = (hash(seed + j) - 0.5) * 0.3 * t + 0.25 * t * (hash(seed) - 0.3);
    cols.forEach((u, i) => {
      const w = half(t) * (0.85 + 0.3 * hash(seed * 3 + j * 7 + (u < 0 ? 1 : 2))), s = c + drift + u * w;
      m.paint(paint(mixc(f.wall.c, SOOT, Math.min(1, dark(t) * edge[i])), f.wall.s));
      m.v(...P(f, s, y, o), e.nx, 0, e.nz, s, y);
    });
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < 4; i++) { const a = i0 + j * 5 + i; m.q(a, a + 1, a + 6, a + 5); }
}

function smear(f: F, c: number, y: number, seed: number, left: number, right: number, up: number, down: number, dark: number) {
  const m = f.k.m, e = f.e, n = f.k.lod ? 4 : 12, rows = f.k.lod ? [0, 0.6, 1] : [0, 0.25, 0.45, 0.6, 0.75, 0.88, 1];
  const col = (i: number) => {
    const u = (i / n) * 2 - 1, body = Math.max(0, 1 - Math.abs(u) ** 2.4);
    const r = hash(seed * 5 + i * 3.1), drip = hash(seed + i * 1.7);
    const lo = y - 0.15 - down * (0.25 + 0.75 * body) * (0.5 + 1.1 * drip * drip + (Math.abs(u) < 0.3 ? 0.4 : 0));
    const hi = y + 0.12 + up * (0.2 + 0.8 * body) * (0.7 + 0.6 * r);
    return { s: c + u * (u < 0 ? left : right), body, lo, hi };
  };
  const tone = (d: number) => paint(mixc(f.wall.c, SOOT, Math.min(1, d)), f.wall.s);
  const i0 = m.nv;
  for (let j = 0; j < rows.length; j++) {
    const t = rows[j], prof = t < 0.6 ? (t / 0.6) ** 0.9 : 1 - ((t - 0.6) / 0.4) ** 1.5;
    for (let i = 0; i <= n; i++) {
      const { s, body, lo, hi } = col(i), yy = t < 0.6 ? lo + ((y - lo) * t) / 0.6 : y + ((hi - y) * (t - 0.6)) / 0.4;
      m.paint(tone(dark * 1.3 * body * Math.min(1, prof * 1.25) * (0.8 + 0.35 * hash(seed + i + j * 11))));
      m.v(...P(f, s, yy, 0.015), e.nx, 0, e.nz, s, yy);
    }
  }
  for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n; i++) { const a = i0 + j * (n + 1) + i; m.q(a, a + 1, a + n + 2, a + n + 1); }
  const l0 = m.nv;
  for (let i = 0; i <= n; i++) {
    const { s, body } = col(i);
    m.paint(paint(mixc(shade(f.wall.c, 0.93), SOOT, Math.min(1, dark * 1.2 * body)), f.wall.s));
    for (const yy of [y - 0.12, y + 0.12]) m.v(...P(f, s, yy, 0.08), e.nx, 0, e.nz, s, yy);
  }
  for (let i = 0; i < n; i++) { const a = l0 + i * 2; m.q(a, a + 2, a + 3, a + 1); }
}

function opening(f: F, c: number, y: number, w: number, h: number, soot: number, seed: number, rise = 2.6, spread = 1) {
  const a = c - w / 2, b = c + w / 2, lod = f.k.lod;
  if (lod === 2) { flat(f, VOID, a, b, y, y + h, 0.08); if (soot > 0.5) flat(f, paint(mixc(f.wall.c, SOOT, 0.4), f.wall.s), a + 0.1, b - 0.1, y + h, y + h + 1.2, 0.07); return; }
  if (soot > 0) {
    stain(f, c, y + h - 0.3, y + h + rise, (t) => spread * w * (0.95 + 0.6 * Math.sin(Math.min(1, t * 1.6) * 1.57) - 0.35 * t), (t) => Math.min(1, soot * 1.4) * (1 - t * t * (rise < 2.6 ? 1 : 0.8)), 0.012, seed);
    if (!lod && (spread === 1 || y > 1)) stain(f, c, y - 1.1, y + 0.05, (t) => w * (0.3 + 0.3 * t), (t) => soot * 0.7 * t, 0.014, seed + 40);
  }
  const d = 0.16, r = 0.14, fr = paint(mixc(f.wall.c, SOOT, 0.25 + soot * 0.4), f.wall.s);
  flat(f, VOID, a, b, y, y + h, 0.03);
  if (lod) return;
  f.k.m.paint(JAMB);
  cheek(f, a, y, y + h, 0, d, 1); cheek(f, b, y, y + h, 0, d, -1); lid(f, a, b, y + h, 0, d, -1); lid(f, a, b, y, 0, d, 1);
  block(f, fr, a - r, a, y, y + h, 0, d); block(f, fr, b, b + r, y, y + h, 0, d);
  block(f, fr, a - r, b + r, y + h, y + h + r, 0, d); block(f, fr, a - r - 0.05, b + r + 0.05, y - 0.12, y, 0, d + 0.04);
}

const clear = (f: F, w: Wall, s: number) => { const r = w.runs.find((q) => s >= q.s0 && s <= q.s1); return r ? r.hide - f.y : 99; };

function tower(f: F, w: Wall) {
  const e = f.e, L = e.len, lod = f.k.lod, ledge = paint(shade(f.wall.c, 0.93), f.wall.s), cap = paint(shade(f.wall.c, 1.06), f.wall.s);
  const east = e.nx > 0.9, south = e.nz > 0.9, north = e.nz < -0.9;
  for (let i = 1; i <= 6; i++) {
    const y = i * FLOOR - (i === 6 ? 0.6 : 0);
    for (const r of w.runs) {
      if (r.hide - f.y > y - 0.4) continue;
      if (lod < 2) block(f, ledge, r.s0, r.s1, y - 0.12, y + 0.12, 0, 0.07);
      if (!lod) for (let s = r.s0 + 1.1; s < r.s1 - 0.9; s += 1.15) flat(f, VOID, s - 0.08, s + 0.08, y - 0.36, y - 0.2, 0.025);
    }
    if (!lod) {
      const top = i === 6 ? f.k.mass.y1 - f.y + 0.95 : y + 0.6, bot = i === 6 ? top - 1.1 : y - 0.6;
      if (clear(f, w, 0.3) < bot) block(f, cap, -0.1, 0.6, bot, top, 0, 0.1);
      if (clear(f, w, L - 0.3) < bot) block(f, cap, L - 0.6, L + 0.1, bot, top, 0, 0.1);
    }
  }
  const sootAt = [0, 0.5, 0.9, 1, 0.7, 0.3];
  if (east) {
    const c = 1.9;
    flat(f, FLUE, c - 0.35, c + 0.35, -0.2, 5 * FLOOR + 0.3, 0.09);
    if (lod < 2) flat(f, FLUE, c - 0.55, c + 0.55, -0.2, 2.6, 0.1);
    const marks = [[1.0, 1.6, 0.35, 0.5, 0.75], [1.1, 2.4, 0.4, 1.4, 0.9], [1.2, 2.8, 0.45, 1.7, 0.95], [1.2, 2.6, 0.6, 1.3, 1], [1.25, 2.2, 0.75, 1.0, 1]];
    marks.forEach(([l, r, up, down, dark], q) => {
      const i = q + 1, y = i * FLOOR;
      if (lod === 2) { if (i > 2) flat(f, paint(mixc(f.wall.c, SOOT, 0.6), f.wall.s), c - 0.9, c + r * 0.7, y - 0.25, y + 0.35, 0.07); return; }
      smear(f, c, y, 60 + i * 7, l, r, up, down, dark);
      if (i > 1) block(f, paint(0x3d3834), c - 0.7, c + 0.8, y - 0.1, y + 0.2, 0, 0.18);
    });
    if (lod < 2) {
      const p = P(f, L - 0.9, 0, 0.2);
      f.k.m.paint(RUST).cyl(p[0], f.y - 0.3, p[2], 0.08, 0.08, 17.6, lod ? 4 : 8, false);
    }
    return;
  }
  for (let i = 1; i < 6; i++) {
    const c = L / 2, y = i * FLOOR + 0.9;
    if (clear(f, w, c) > y - 0.3) continue;
    if (north && i === 3) { opening(f, 4.1, i * FLOOR + 0.15, 1.1, 2.1, 0.3, 90); continue; }
    const small = i === 5;
    opening(f, c, small ? y + 0.1 : y, small ? 0.9 : 1.15, small ? 1.1 : 1.4, south ? sootAt[i] : sootAt[i] * 0.6, f.seed * 10 + i);
  }
  if (north) northSide(f);
}

function rail(f: F, s0: number, o0: number, s1: number, o1: number, y: number) {
  const m = f.k.m, L = Math.hypot(s1 - s0, o1 - o0), lod = f.k.lod;
  const Q = (t: number, h: number) => P(f, s0 + (s1 - s0) * t, y + h, o0 + (o1 - o0) * t);
  const both = (a: number, b: number, h0: number, h1: number) => {
    const q = [Q(a, h0), Q(b, h0), Q(b, h1), Q(a, h1)];
    m.face(q); m.face(q.slice().reverse());
  };
  m.paint(RAIL);
  both(0, 1, 1.0, 1.07); both(0, 1, 0.5, 0.55);
  const n = Math.max(1, Math.round(L / (lod ? 2.2 : 1.2)));
  for (let i = 0; i <= n; i++) { const t = Math.min(1 - 0.05 / L, i / n); both(t, t + 0.05 / L, 0, 1.05); }
}

function northSide(f: F) {
  const m = f.k.m, e = f.e, y = 3 * FLOOR + 0.1;
  const deck = (s0: number, s1: number, h: number, d: number) => {
    m.paint(DECK).ebox(e, s0, s1, f.y + h - 0.25, f.y + h, 0, d, f.k.lod === 2 ? 1 : 0);
    if (f.k.lod < 2) { rail(f, s0, d, s1, d, h); rail(f, s0, 0, s0, d, h); rail(f, s1, 0, s1, d, h); }
  };
  deck(2.0, 6.2, y, 2.2);
  if (f.k.lod < 2) {
    m.paint(STEEL);
    for (const s of [2.3, 5.9]) m.beam(P(f, s, y - 1.6, 0), P(f, s, y - 0.2, 1.9), 0.14);
  }
  const s = 0.7, h = 14.2;
  m.paint(STEEL).ebox(e, s - 0.08, s + 0.08, f.y + h, f.y + h + 0.22, 0, 3.6, 0);
  if (f.k.lod < 2) {
    m.ebox(e, s - 0.1, s + 0.1, f.y + h - 2.5, f.y + h + 0.3, 0.02, 0.22, 3);
    m.beam(P(f, s, h - 1.3, 0.15), P(f, s, h, 1.6), 0.09);
  }
}

function frame(k: MassSite) {
  const m = k.m, x0 = -1530.8, x1 = -1526.2, z0 = 2446.2, z1 = 2452.8, y0 = k.mass.y1, y1 = k.model.base + 10.6;
  const t = k.lod === 2 ? 0.3 : 0.2;
  m.paint(RUST);
  for (const x of [x0, x1]) for (const z of [z0, (z0 + z1) / 2, z1]) m.box(x, y0, z, t, y1 - y0, t, 1, 0, 3);
  for (const y of k.lod === 2 ? [y1] : [y0 + 1.9, y1]) {
    for (const z of [z0, z1]) m.box((x0 + x1) / 2, y - t, z, x1 - x0, t, t, 1, 0, 0);
    for (const x of [x0, x1]) m.box(x, y - t, (z0 + z1) / 2, t, t, z1 - z0, 1, 0, 0);
  }
  if (k.lod === 2) return;
  for (let z = z0 + 1.1; z < z1 - 0.5; z += 1.1) m.box((x0 + x1) / 2, y1 - 0.15, z, x1 - x0, 0.15, 0.1, 1, 0, 1);
  if (!k.lod) for (const z of [z0, z1]) m.beam([x0, y0, z], [x1, y0 + 1.8, z], 0.1);
  m.paint(paint(0x7d8583, SURF.metal)).box(x0 + 1.1, y1, z0 + 2, 2, 0.06, 3.6, 1, 0, 0);
}

const LOW: [number, number, number, number, number, number][] = [
  [-1540.2, 2453, 1.2, 1.1, 1.4, 0.45], [-1536.2, 2453, 0.2, 1.1, 2.2, 0.3],
  [-1532.5, 2453, 1.2, 1.1, 1.4, 0], [-1532.5, 2453, 4.4, 1.0, 1.3, 0.5],
  [-1529.6, 2453, 1.2, 1.1, 1.4, 0.5], [-1527.6, 2453, 4.0, 1.1, 1.8, 0.35],
  [-1542.3, 2450.2, 1.2, 1.1, 1.4, 0.35], [-1542.3, 2437.4, 1.2, 1.2, 1.4, 0.3],
  [-1537, 2433.8, 1.2, 1.1, 1.4, 0.2], [-1530.8, 2433.8, 0.2, 1.1, 2.2, 0.2], [-1524.5, 2433.8, 1.2, 1.1, 1.4, 0.3],
];

function bayDoors(f: F) {
  const lod = f.k.lod, grey = paint(0xa9a8a2), white = paint(0xd2d2cd), fr = paint(shade(f.wall.c, 0.88), f.wall.s);
  const door = (a: number, b: number, h: number, leaf: Surf) => {
    if (lod === 2) { flat(f, leaf, a, b, 0, h, 0.08); return; }
    flat(f, leaf, a, b, -0.2, h, 0.03);
    if (lod) return;
    for (let y = 0.8; y < h - 0.2; y += 0.6) flat(f, paint(shade(leaf.c, 0.86)), a, b, y, y + 0.04, 0.04);
    block(f, fr, a - 0.2, a, -0.2, h, 0, 0.2); block(f, fr, b, b + 0.2, -0.2, h, 0, 0.2); block(f, fr, a - 0.2, b + 0.2, h, h + 0.25, 0, 0.2);
  };
  door(0.5, 3.2, 4.1, grey); door(4.1, 6.8, 4.5, white);
  if (lod === 2) return;
  if (lod) flat(f, paint(mixc(f.wall.c, SOOT, 0.45), f.wall.s), 0.8, 2.9, 5.0, 6.4, 0.03);
  else stain(f, 1.85, 4.85, 6.48, () => 1.5, (t) => 0.55 + 0.2 * t, 0.02, 300);
  for (let i = 0; i < 4; i++) flat(f, VOID, 4.4 + i * 0.6, 4.7 + i * 0.6, 1.5, 1.68, 0.05);
  if (lod) return;
  for (let i = 0; i < 3; i++) flat(f, VOID, 0.9 + i * 0.9, 1.08 + i * 0.9, 4.55, 4.8, 0.03);
  const top = f.k.top - f.y;
  f.k.m.paint(f.wall).ebox(f.e, 3.65, 7.2, f.y + top - 1, f.y + top + 0.45, -0.25, 0.04, 1);
}

function low(k: MassSite) {
  for (const w of k.detail.walls) {
    const e = w.e, f: F = { k, e, y: k.model.base, wall: k.detail.style.wall, seed: 0 };
    LOW.forEach(([x, z, y, wd, h, soot], i) => {
      const dx = x - e.a[0], dz = z - e.a[1], s = dx * e.tx + dz * e.tz;
      if (Math.abs(dx * e.nx + dz * e.nz) > 0.05 || s < 0 || s > e.len || clear(f, w, s) > y) return;
      if (k.lod === 2 && (y > 3 || z < 2450)) return;
      opening(f, s, y, wd, h, k.lod ? 0 : soot, 200 + i * 3, Math.min(1.6, k.mass.y1 - f.y - y - h), 0.8);
    });
    if (k.mass.part === 1 && e.nx > 0.9) {
      bayDoors(f);
      if (!k.lod) for (const [a, b, y] of [[0.3, 3.6, k.top], [3.8, 7.0, k.top + 0.45]]) {
        k.m.paint(paint(0x6d6f6e)).ebox(e, a, b, y + 1.0, y + 1.08, -0.16, -0.08, 0); k.m.ebox(e, a, b, y + 0.5, y + 0.56, -0.15, -0.09, 0);
        for (let i = 0; i <= 3; i++) { const s = a + ((b - a) * i) / 3; k.m.ebox(e, s - 0.04, s + 0.04, y - 0.1, y + 1.0, -0.16, -0.08, 3); }
      }
    }
  }
}

function apron(k: MassSite) {
  const m = k.m, lod = k.lod, step = [3, 8, 60][lod], up = lod ? 0.1 : 0.07;
  const X0 = -1553.5, X1 = -1506.9, Z0 = 2430.2, Z1 = 2470;
  const G = (x0: number, z: number, h = up): P3 => {
    const x = x0 > X1 - 0.01 ? -1506.9 - ((z - 2420.3) / 50.7) * 1.3 : x0;
    return [x, k.groundY(x, z) + h, z];
  };
  const grid = (x0: number, z0: number, x1: number, z1: number, h: number, tone: (x: number, z: number) => number) => {
    const nx = Math.max(1, Math.round((x1 - x0) / step)), nz = Math.max(1, Math.round((z1 - z0) / step)), i0 = m.nv;
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const x = x0 + ((x1 - x0) * i) / nx, z = z0 + ((z1 - z0) * j) / nz;
      m.paint(paint(tone(x, z), SURF.concrete));
      m.v(...G(x, z, h), 0, 1, 0, x, z);
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const a = i0 + j * (nx + 1) + i; m.q(a, a + nx + 1, a + nx + 2, a + 1); }
    return [nx, nz];
  };
  const col = 0x8a8781;
  const [nx, nz] = grid(X0, Z0, X1, Z1, up, (x, z) => {
    if (lod) return col;
    const near = Math.max(0, 1 - Math.hypot(Math.max(0, -1542.3 - x, x + 1519.3), Math.max(0, 2433.8 - z, z - 2453)) / 6);
    return mixc(shade(col, 0.95 + 0.08 * hash(Math.round(x) * 3.7 + Math.round(z) * 1.3)), 0x5a5650, near * 0.35);
  });
  if (lod) return;
  m.paint(paint(shade(col, 0.8), SURF.concrete));
  const edge = (ax: number, az: number, bx: number, bz: number, n: number, ox: number, oz: number) => {
    for (let i = 0; i < n; i++) {
      const p = (t: number) => [ax + (bx - ax) * t, az + (bz - az) * t] as const, [px, pz] = p(i / n), [qx, qz] = p((i + 1) / n);
      m.faceTo([G(px, pz, -0.3), G(qx, qz, -0.3), G(qx, qz), G(px, pz)], ox, 0, oz);
    }
  };
  edge(X0, Z0, X1, Z0, nx, 0, -1); edge(X0, Z1, X1, Z1, nx, 0, 1); edge(X0, Z0, X0, Z1, nz, -1, 0); edge(X1, Z0, X1, Z1, nz, 1, 0);
  grid(-1551, 2458.5, -1517.5, 2465.5, up + 0.02, () => 0x9a978f);
}

export default {
  id: 'osm:way/138383852',
  keepCorrections: true,
  draw(k) {
    const part = k.mass.part;
    if (part === 4) k.detail.walls.forEach((w, i) => tower({ k, e: w.e, y: k.model.base, wall: k.detail.style.wall, seed: i }, w));
    else if (part >= 0 && part <= 5) {
      low(k);
      if (part === 2) frame(k);
      if (part === 0) apron(k);
    }
  },
} satisfies Site;
