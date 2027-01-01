import { MODE, SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function pen(k: MassSite) {
  const m = k.m, B = k.model.base, lod = k.lod;
  const P = (x: number, y: number, z: number): P3 => [x, B + y, z];
  const box = (f: Surf, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, open = 0) => {
    m.paint(f);
    if (lod && !k.col) {
      const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(z0, z1), d = Math.max(z0, z1), lo = B + y0, hi = B + y1;
      if (lod === 2 && Math.max(b - a, d - c) < 0.3) { m.faceTo([[a, lo, c], [b, lo, d], [b, hi, d], [a, hi, c]], 1, 0, -1); m.faceTo([[a, lo, c], [b, lo, d], [b, hi, d], [a, hi, c]], -1, 0, 1); return; }
      m.faceTo([[a, lo, d], [b, lo, d], [b, hi, d], [a, hi, d]], 0, 0, 1); m.faceTo([[a, lo, c], [b, lo, c], [b, hi, c], [a, hi, c]], 0, 0, -1);
      m.faceTo([[a, lo, c], [a, lo, d], [a, hi, d], [a, hi, c]], -1, 0, 0); m.faceTo([[b, lo, c], [b, lo, d], [b, hi, d], [b, hi, c]], 1, 0, 0);
      if (!(open & 2)) m.faceTo([[a, hi, c], [b, hi, c], [b, hi, d], [a, hi, d]], 0, 1, 0);
      if (!(open & 1) && y0 > 1.5) m.faceTo([[a, lo, c], [b, lo, c], [b, lo, d], [a, lo, d]], 0, -1, 0);
      return;
    }
    m.box((x0 + x1) / 2, B + y0, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), 1, 0, open);
  };
  const post = (f: Surf, x: number, z: number, y0: number, y1: number, w: number, open = 3) => box(f, x - w / 2, x + w / 2, y0, y1, z - w / 2, z + w / 2, open);
  const col = (f: Surf, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0) => { if (lod === 2) box(f, x - r0, x + r0, y0, y1, z - r0, z + r0, 3); else m.paint(f).cyl(x, B + y0, z, r0, r1, y1 - y0, lod ? 5 : 10, false); };
  const face = (f: Surf, pts: P3[], nx: number, ny: number, nz: number) => m.paint(f).faceTo(pts.map((p) => P(p[0], p[1], p[2])), nx, ny, nz);
  const beam = (f: Surf, a: P3, b: P3, w: number) => m.paint(f).beam(P(...a), P(...b), w);
  const ground = (x: number, z: number) => k.groundY(x, z) - B;
  return { m, B, lod, P, box, post, col, face, beam, ground };
}

function frame(k: MassSite, a: XZ, b: XZ, out?: XZ) {
  let e: Edge = edgeAB(a, b);
  if (out && e.nx * out[0] + e.nz * out[1] < 0) e = edgeAB(b, a);
  const m = k.m, B = k.model.base;
  const P = (s: number, y: number, o = 0) => at(e, s, B + y, o);
  const quad = (f: Surf, s0: number, s1: number, y0: number, y1: number, o: number) => m.paint(f).wall(e, s0, s1, B + y0, B + y1, s0, y0, o);
  const box = (f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 0) => {
    if (!k.lod) { m.paint(f).ebox(e, s0, s1, B + y0, B + y1, o0, o1, open); return; }
    quad(f, s0, s1, y0, y1, o1);
    if (o1 - o0 < 0.5 && y1 - y0 < 0.4) return;
    m.faceTo([P(s0, y0, o0), P(s0, y0, o1), P(s0, y1, o1), P(s0, y1, o0)], -e.tx, 0, -e.tz);
    m.faceTo([P(s1, y0, o0), P(s1, y0, o1), P(s1, y1, o1), P(s1, y1, o0)], e.tx, 0, e.tz);
    if (!(open & 2)) m.faceTo([P(s0, y1, o0), P(s1, y1, o0), P(s1, y1, o1), P(s0, y1, o1)], 0, 1, 0);
    if (!(open & 1)) m.faceTo([P(s0, y0, o0), P(s1, y0, o0), P(s1, y0, o1), P(s0, y0, o1)], 0, -1, 0);
  };
  const rel = (f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, o = 0) => {
    if (k.lod) quad(f, s0, s1, y0, y1, o + d);
    else if (o) box(f, s0, s1, y0, y1, o, o + d);
    else m.paint(f).relief(e, s0, s1, B + y0, B + y1, d);
  };
  const face = (f: Surf, pts: P3[], u: number, up: number, o: number) => m.paint(f).faceTo(pts.map((p) => P(p[0], p[1], p[2])), e.tx * u + e.nx * o, up, e.tz * u + e.nz * o);
  const beam = (f: Surf, a: P3, b: P3, w: number) => m.paint(f).beam(P(...a), P(...b), w);
  const strip = (f: Surf, a0: number, y0: number, a1: number, y1: number, w: number, o: number, both = false) => {
    const l = Math.hypot(a1 - a0, y1 - y0) || 1, ds = (-(y1 - y0) / l) * w / 2, dy = ((a1 - a0) / l) * w / 2;
    const q: P3[] = [[a0 + ds, y0 + dy, o], [a1 + ds, y1 + dy, o], [a1 - ds, y1 - dy, o], [a0 - ds, y0 - dy, o]];
    face(f, q, 0, 0, 1);
    if (both) face(f, q, 0, 0, -1);
  };
  const glass = (s0: number, s1: number, y0: number, y1: number, o: number, fr: number, cols = 1, rows = 2, mode: number = MODE.punched, wall?: Surf) => {
    const win = { ...k.detail.style.win, frame: fr };
    if (mode === MODE.punched && cols === 2) k.pane(e, s0, s1, B + y0, B + y1, o, win);
    else k.pane(e, s0, s1, B + y0, B + y1, o, win, mode, wall);
    if (k.lod || mode !== MODE.punched) return;
    const f = S(fr);
    if (rows > 1) for (let i = 1; i < rows; i++) { const y = y0 + ((y1 - y0) * i) / rows; quad(f, s0, s1, y - 0.03, y + 0.03, o + 0.012); }
    if (cols > 2) for (let i = 1; i < cols; i++) { const q = s0 + ((s1 - s0) * i) / cols; quad(f, q - 0.02, q + 0.02, y0, y1, o + 0.012); }
  };
  const host = (s: number, y: number): { w: Wall; s: number } | null => {
    const p = P(s, y, 0);
    let best: { w: Wall; s: number } | null = null, score = -1;
    k.model.masses.forEach((q, i) => {
      for (const w of k.model.detail![i].walls) {
        const g = w.e;
        if (g.nx * e.nx + g.nz * e.nz < 0.99 || Math.abs((p[0] - g.a[0]) * g.nx + (p[2] - g.a[1]) * g.nz) > 0.03) continue;
        const t = (p[0] - g.a[0]) * g.tx + (p[2] - g.a[1]) * g.tz;
        if (t < 0 || t > g.len) continue;
        const sc = (p[1] >= q.y0 - 0.1 && p[1] <= q.y1 ? 100 : 0) + g.len;
        if (sc > score) { score = sc; best = { w, s: t }; }
      }
    });
    return best;
  };
  const dressed = (s: number, y: number, w: number, h: number, opt: D.SurroundOptions) => {
    const H = host(s, y + h / 2);
    return !!H && D.surround(k, D.opening(H.w, H.s - w / 2, H.s + w / 2, B + y, B + y + h), opt) > 0;
  };
  const win = (s: number, y: number, w: number, h: number, trim: Surf, t = 0.11, o = 0, fr = trim.c, cols = 1, rows = 2) => {
    const a = s - w / 2, b = s + w / 2;
    if (k.lod === 2) return;
    if (!o && dressed(s, y, w, h, { casing: t, head: 'cap', sill: 'wood', color: trim })) { glass(a, b, y, y + h, 0.02, fr, cols, rows); return; }
    if (k.lod === 1) quad(trim, a - t, b + t, y - t, y + h + t, o + 0.02);
    else {
      rel(trim, a - t, a, y, y + h, 0.06, o); rel(trim, b, b + t, y, y + h, 0.06, o);
      rel(trim, a - t, b + t, y + h, y + h + t * 1.2, 0.07, o); rel(trim, a - t - 0.04, b + t + 0.04, y - t * 0.8, y, 0.1, o);
    }
    glass(a, b, y, y + h, o + 0.035, fr, cols, rows);
  };
  const bwin = (s: number, y: number, w: number, h: number, sill: Surf, lintel: Surf | null, o = 0, fr = 0xf0eee8, cols = 1, rows = 2) => {
    const a = s - w / 2, b = s + w / 2;
    if (k.lod === 2) return;
    glass(a, b, y, y + h, o + 0.025, fr, cols, rows);
    if (!o && dressed(s, y, w, h, { sill: { kind: 'stone', color: sill }, head: lintel ? { kind: 'soldier', color: lintel } : false, casing: false })) return;
    rel(sill, a - 0.08, b + 0.08, y - 0.12, y, 0.09, o);
    if (lintel) rel(lintel, a - 0.1, b + 0.1, y + h, y + h + 0.22, 0.04, o);
  };
  const gable = (s0: number, s1: number, y: number, h: number, o0: number, o1: number, ov: number, roof: Surf, fill: Surf, trim: Surf) => {
    const c = (s0 + s1) / 2, sl = h / (c - s0), f = o1 + ov, lo = y - ov * sl;
    face(roof, [[s0 - ov, lo, o0], [s0 - ov, lo, f], [c, y + h + 0.03, f], [c, y + h + 0.03, o0]], -sl, 1, 0);
    face(roof, [[s1 + ov, lo, o0], [s1 + ov, lo, f], [c, y + h + 0.03, f], [c, y + h + 0.03, o0]], sl, 1, 0);
    face(fill, [[s0, y, o1], [s1, y, o1], [c, y + h, o1]], 0, 0, 1);
    if (k.lod === 2) return;
    for (const s of [s0 - ov, s1 + ov]) {
      face(trim, [[s, lo - 0.2, f + 0.01], [c, y + h - 0.17, f + 0.01], [c, y + h + 0.04, f + 0.01], [s, lo + 0.01, f + 0.01]], 0, 0, 1);
      if (!k.lod) face(trim, [[s, lo - 0.2, f], [c, y + h - 0.17, f], [c, y + h - 0.17, o0], [s, lo - 0.2, o0]], 0, -1, 0);
    }
  };
  const hip = (s0: number, s1: number, y: number, h: number, d: number, inset: number, roof: Surf, back = 0) => {
    const i = Math.min(inset, (s1 - s0) / 2);
    face(roof, [[s0, y, d], [s1, y, d], [s1 - i, y + h, back], [s0 + i, y + h, back]], 0, 1, 0.5);
    face(roof, [[s0, y, back], [s0, y, d], [s0 + i, y + h, back]], -0.5, 1, 0);
    face(roof, [[s1, y, back], [s1, y, d], [s1 - i, y + h, back]], 0.5, 1, 0);
  };
  const steps = (f: Surf, s0: number, s1: number, y: number, g: number, o: number, t = 0.3) => {
    const n = Math.max(1, Math.round((y - g) / 0.17)), r = (y - g) / n;
    if (k.lod) { face(f, [[s0, y, o], [s1, y, o], [s1, g, o + n * t], [s0, g, o + n * t]], 0, 1, 1); return; }
    for (let i = 1; i < n; i++) box(f, s0, s1, g - 0.4, y - i * r, o + (i - 1) * t, o + i * t, 1);
  };
  const rail = (f: Surf, s0: number, s1: number, y: number, h: number, o: number, gap = 0.16, w = 0.05) => {
    if (k.lod === 2) return;
    if (k.lod) { strip(f, s0, y + h - 0.04, s1, y + h - 0.04, 0.08, o, true); strip(f, s0, y + 0.11, s1, y + 0.11, 0.06, o, true); }
    else { box(f, s0, s1, y + h - 0.08, y + h, o - 0.05, o + 0.05); box(f, s0, s1, y + 0.08, y + 0.14, o - 0.03, o + 0.03); }
    const g = k.lod ? gap * 4 : gap, n = Math.max(1, Math.round((s1 - s0) / g));
    for (let i = 0; i < n; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / n; strip(f, s, y + 0.14, s, y + h - 0.08, w, o, true); }
  };
  return { e, host, len: e.len, P, quad, box, rel, face, beam, strip, glass, win, bwin, gable, hip, steps, rail };
}

type F = ReturnType<typeof frame>;
function bay(k: MassSite, f: F, c: number, w: number, d: number, y0: number, y1: number, wall: Surf, cut = d): F[] {
  const q = (s: number, o: number): XZ => { const p = f.P(s, 0, o); return [p[0], p[2]]; };
  const r = [q(c - w / 2, 0), q(c - w / 2 + cut, d), q(c + w / 2 - cut, d), q(c + w / 2, 0)];
  const fs = [0, 1, 2].map((i) => frame(k, r[i], r[i + 1]));
  for (const g of fs) g.quad(wall, 0, g.len, y0, y1, 0);
  return fs;
}
function bayCap(f: F, c: number, w: number, d: number, y: number, up: number, s: Surf, cut = d) {
  f.face(s, [[c - w / 2, y, 0], [c - w / 2 + cut, y, d], [c + w / 2 - cut, y, d], [c + w / 2, y, 0]], 0, up, 0);
}
function bayRoof(f: F, c: number, w: number, d: number, y: number, h: number, s: Surf, cut = d) {
  const a = c - w / 2, b = c + w / 2;
  f.face(s, [[a + cut, y, d], [b - cut, y, d], [b - cut, y + h, 0], [a + cut, y + h, 0]], 0, 1, 0.6);
  f.face(s, [[a, y, 0], [a + cut, y, d], [a + cut, y + h, 0]], -0.6, 1, 0.3);
  f.face(s, [[b, y, 0], [b - cut, y, d], [b - cut, y + h, 0]], 0.6, 1, 0.3);
}
function liftDoors(model: { doors?: { ground: number; rise: number }[] }) {
  for (const o of model.doors ?? []) if (o.rise > 0.1) { o.ground += o.rise - 0.05; o.rise = 0.05; }
}

function shrub(k: MassSite, x: number, z: number, r: number, h: number, c = 0x3f5a30) {
  if (k.lod === 2 || k.col) return;
  const y = k.groundY(x, z), m = k.m;
  const lobe = (cx: number, cy: number, cz: number, rx: number, ry: number, col: number, n: number, rows: number, seed: number) => {
    m.paint(S(col, SURF.foliage));
    const s = m.nv;
    for (let j = 0; j <= rows; j++) {
      const v = -0.9 + (j / rows) * (Math.PI / 2 + 0.9), cv = Math.cos(v), sv = Math.sin(v);
      for (let i = 0; i <= n; i++) {
        const a = (-(i % n) / n) * Math.PI * 2 + seed, w = 1 + 0.13 * Math.sin(a * 3 + j * 1.7 + seed) * (j < rows ? 1 : 0);
        const nx = Math.cos(a) * cv, nz = Math.sin(a) * cv;
        m.v(cx + nx * rx * w, cy + sv * ry * w, cz + nz * rx * w, nx, sv * 0.8 + 0.2, nz, (i / n) * 6.283 * rx, v * ry);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const q = s + j * (n + 1) + i; m.q(q, q + 1, q + n + 2, q + n + 1); }
  };
  const seed = x * 1.3 + z * 0.7;
  if (k.lod) { lobe(x, y + h * 0.45, z, r, h * 0.55, c, 6, 3, seed); return; }
  lobe(x, y + h * 0.45, z, r * 0.85, h * 0.55, c, 9, 5, seed);
  for (let i = 0; i < 3; i++) {
    const a = seed + i * 2.1, d = r * 0.5;
    lobe(x + Math.cos(a) * d, y + h * (0.36 + 0.08 * i), z + Math.sin(a) * d, r * 0.55, h * 0.4, i === 1 ? c + 0x060804 : c, 7, 4, a);
  }
}

const TAN = S(0xb8ae9c), SIDING = S(0xb3a996, SURF.siding), DARK = S(0x1c1c1e), BAR = S(0x8c8a84);
const STONE = S(0xaaa394, SURF.stone_rough), CAPS = S(0xc9c3b5, SURF.concrete), SOIL = S(0x4a3d30), HOOD = S(0xa8a294);
const CONC = S(0xa9a59c, SURF.concrete), IRON = S(0x3a3a3a, SURF.metal), MULL = S(0xd6d0c2);
const FLOORS = [2.0, 5.07, 8.13];

function balconies(k: MassSite) {
  const { box, post, lod } = pen(k);
  for (const [x, z0, z1] of [[1459.25, -341.1, -334.2], [1459.05, -325.9, -318.7]]) {
    const xo = 1461.0;
    for (const y of FLOORS) {
      box(TAN, x - 0.1, xo, y - 0.25, y, z0, z1);
      frame(k, [xo, z1], [xo, z0]).rail(TAN, 0.1, z1 - z0 - 0.1, y, 1.05, -0.08, 0.14, 0.05);
      if (lod < 2) { frame(k, [x, z1], [xo, z1]).rail(TAN, 0.1, xo - x - 0.1, y, 1.05, -0.08, 0.14, 0.05); frame(k, [xo, z0], [x, z0]).rail(TAN, 0.1, xo - x - 0.1, y, 1.05, -0.08, 0.14, 0.05); }
    }
    for (const z of [z0 + 0.12, (z0 + z1) / 2, z1 - 0.12]) post(TAN, xo - 0.12, z, -0.8, 10.3, 0.2);
    box(SIDING, x - 0.1, xo + 0.05, 9.95, 12.0, z0 - 0.02, z1 + 0.02);
    if (lod < 2) box(TAN, x - 0.1, xo + 0.1, 9.87, 9.99, z0 - 0.06, z1 + 0.06);
  }
}

function planter(k: MassSite, f: F, s0: number, s1: number, d: number, top: number) {
  f.box(STONE, s0, s1, top - 1.6, top, 0, d, 3);
  if (k.col) { f.box(STONE, s0, s1, top - 0.1, top, 0, d, 1); return; }
  f.face(SOIL, [[s0, top - 0.08, 0], [s1, top - 0.08, 0], [s1, top - 0.08, d], [s0, top - 0.08, d]], 0, 1, 0);
  f.box(CAPS, s0 - 0.04, s1 + 0.04, top, top + 0.08, d - 0.25, d + 0.04, 1);
  for (const s of [s0 - 0.04, s1 - 0.21]) f.box(CAPS, s, s + 0.25, top, top + 0.08, 0, d - 0.25, 1);
}

function mound(k: MassSite, x: number, y: number, z: number, r: number, h: number, ax = 1, az = 1) {
  if (k.lod === 2 || k.col) return;
  const m = k.m, greens = [0x3a5a2c, 0x42622f, 0x34522a, 0x4a6a34];
  const lobe = (cx: number, cy: number, cz: number, rx: number, ry: number, rz: number, c: number, n: number, rows: number) => {
    m.paint(S(c, SURF.foliage));
    const s0 = m.nv;
    for (let j = 0; j <= rows; j++) {
      const v = -0.8 + (j / rows) * (Math.PI / 2 + 0.8), cv = Math.cos(v), sv = Math.sin(v);
      for (let i = 0; i <= n; i++) {
        const a = (-(i % n) / n) * Math.PI * 2 + cx, w = 1 + 0.16 * Math.sin(a * 3 + j * 2.3 + cz) * (j < rows ? 1 : 0), nx = Math.cos(a) * cv, nz = Math.sin(a) * cv;
        m.v(cx + nx * rx * w, cy + sv * ry * w, cz + nz * rz * w, nx, sv * 0.8 + 0.2, nz, (i / n) * 12.5 * rx, v * ry * 2);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const q = s0 + j * (n + 1) + i; m.q(q, q + 1, q + n + 2, q + n + 1); }
  };
  if (k.lod) { lobe(x, y + h * 0.4, z, r * ax, h * 0.6, r * az, greens[0], 6, 3); return; }
  lobe(x, y + h * 0.38, z, r * 0.8 * ax, h * 0.55, r * 0.8 * az, greens[2], 8, 4);
  const n = Math.round(4 + r * 3);
  for (let i = 0; i < n; i++) {
    const t = (i + 0.5) / n, a = i * 2.4 + x, d = Math.sqrt(t) * 0.72, q = r * (0.42 - 0.1 * t) * (0.85 + 0.3 * ((i * 0.618) % 1));
    lobe(x + Math.cos(a) * d * r * ax, y + h * (0.78 - 0.5 * t), z + Math.sin(a) * d * r * az, q * ax, Math.min(q, h * 0.32), q * az, greens[i % 4], 6, 3);
  }
}

function stair(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d || k.index !== 0) return;
  const e = d.wall.e, f = frame(k, e.a, e.b), B = k.model.base, top = d.ground + d.rise - B, O = 1.7;
  const a = d.s - 1.3, b = d.s + 1.3, n = 9, t = 0.32, foot = a - (n - 1) * t - 1.2;
  const gp = f.P(foot - 1, 0, 1), g = k.groundY(gp[0], gp[2]) - B, r = (top - g) / n;
  f.box(CONC, a, b, g - 1, top, 0, O, 1);
  const mid = a - 5 * t, low = mid - 1.2, ym = top - 6 * r;
  if (k.lod && !k.col) {
    f.face(CONC, [[foot, g, 0], [a, top, 0], [a, top, O], [foot, g, O]], -0.4, 1, 0);
    f.face(CONC, [[foot, g - 1, O], [a, g - 1, O], [a, top, O], [foot, g, O]], 0, 0, 1);
  } else {
    for (let i = 0; i < 5; i++) f.box(CONC, a - (i + 1) * t, a - i * t, g - 1, top - (i + 1) * r, 0, O, 1);
    f.box(CONC, low, mid, g - 1, ym, 0, O, 1);
    for (let i = 0; i < 2; i++) f.box(CONC, low - (i + 1) * t, low - i * t, g - 1, ym - (i + 1) * r, 0, O, 1);
  }
  const end = low - 2 * t;
  if (!k.col) {
    const gy = (q: number, o: number) => { const p = f.P(q, 0, o); return k.groundY(p[0], p[2]) - B + 0.07; };
    const n2 = k.lod ? 2 : 6;
    for (let i = 0; i < n2; i++) {
      const q0 = -4.2 + ((end + 4.2) * i) / n2, q1 = -4.2 + ((end + 4.2) * (i + 1)) / n2;
      f.face(CONC, [[q0, gy(q0, 0.15), 0.15], [q1, gy(q1, 0.15), 0.15], [q1, gy(q1, O), O], [q0, gy(q0, O), O]], 0, 1, 0);
    }
  }
  if (k.lod === 2) return;
  const ro = O - 0.12, path: [number, number, number][] = [[end, g + r, ro], [low, ym, ro], [mid - t, ym, ro], [a - t, top, ro], [b - 0.08, top, ro], [b - 0.08, top, 0.2]];
  for (let i = 0; i < path.length; i++) {
    const [s0, y0, o0] = path[i];
    if (k.col) { if (i) { const [s1, y1, o1] = path[i - 1]; f.box(IRON, Math.min(s0, s1) - 0.04, Math.max(s0, s1) + 0.04, Math.min(y0, y1), Math.max(y0, y1) + 0.95, Math.min(o0, o1) - 0.04, Math.max(o0, o1) + 0.04); } continue; }
    f.beam(IRON, [s0, y0, o0], [s0, y0 + 0.95, o0], 0.05);
    if (!i) continue;
    const [s1, y1, o1] = path[i - 1];
    f.beam(IRON, [s1, y1 + 0.95, o1], [s0, y0 + 0.95, o0], 0.05);
    if (k.lod) continue;
    f.beam(IRON, [s1, y1 + 0.15, o1], [s0, y0 + 0.15, o0], 0.03);
    const L = Math.hypot(s0 - s1, o0 - o1), c = Math.round(L / 0.25);
    for (let j = 1; j < c; j++) {
      const u = j / c, ss = s1 + (s0 - s1) * u, yy = y1 + (y0 - y1) * u, oo = o1 + (o0 - o1) * u;
      f.beam(IRON, [ss, yy + 0.15, oo], [ss, yy + 0.95, oo], 0.025);
    }
  }
}

function ashlar(k: MassSite, f: F, skip: [number, number][]) {
  if (k.lod) return;
  const tones = [0xb3ac9d, 0xaba496, 0xbab4a6, 0xa59e90].map((c) => S(c, SURF.stone_rough));
  let seed = 7 + Math.round(f.len);
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = -0.65, row = 0; y < 1.4; row++) {
    const h = Math.min(1.45 - y, row % 2 ? 0.32 : 0.38);
    for (let s = 0; s < f.len - 0.05;) {
      const w = Math.min(f.len - s, 0.6 + rnd() * 0.7), a = s + 0.015, b = s + w - 0.015, c = y + 0.015, d = y + h - 0.015;
      s += w;
      const t = tones[Math.floor(rnd() * 4)], o = 0.1, pr = o + 0.015 + rnd() * 0.02, i = 0.035;
      if (b - a < 0.2 || d - c < 0.15 || skip.some(([p, q]) => b > p && a < q)) continue;
      const A: P3 = [a, c, o], Bq: P3 = [b, c, o], C: P3 = [b, d, o], Dq: P3 = [a, d, o];
      const A2: P3 = [a + i, c + i, pr], B2: P3 = [b - i, c + i, pr], C2: P3 = [b - i, d - i, pr], D2: P3 = [a + i, d - i, pr];
      f.face(t, [A2, B2, C2, D2], 0, 0, 1);
      f.face(t, [D2, C2, C, Dq], 0, 0.5, 1); f.face(t, [A, Bq, B2, A2], 0, -0.5, 1);
      f.face(t, [A, A2, D2, Dq], -0.5, 0, 1); f.face(t, [B2, Bq, C, C2], 0.5, 0, 1);
    }
    y += h;
  }
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  const lod = k.lod;
  const N = frame(k, [1460.3, -343.7], [1448.9, -343.5]), W = frame(k, [1448.9, -343.5], [1449.2, -316.3]);
    const bush = (f: F, s: number, o: number, r: number, h: number, lift = -9) => { const p = f.P(s, 0, o), ns = f === N; mound(k, p[0], lift > -9 ? k.model.base + lift : k.groundY(p[0], p[2]), p[2], r, h, ns ? 1.25 : 0.85, ns ? 0.85 : 1.25); };
  planter(k, N, 5.0, 11.3, 1.7, 0.05);
  planter(k, N, 0.1, 1.9, 1.4, 0.0);
  stair(k);
  if (k.col) return;
  balconies(k);
  const d = D.mainDoor(k);
  if (d) {
    const y = d.ground + d.rise + d.h - k.model.base + 0.22, a = d.s - 1.3, b = d.s + 1.3;
    W.box(HOOD, a, b, y, y + 0.32, 0, 1.9);
    if (lod < 2) W.box(S(0x8f8a7e), a - 0.04, b + 0.04, y + 0.32, y + 0.38, 0, 1.94, 1);
  }
  if (lod === 2) return;
  bush(N, 8.0, 1.1, 1.5, 1.9, 0); bush(N, 10.2, 1.0, 0.9, 1.3, 0); bush(N, 1.0, 0.9, 0.95, 1.5, -0.05);
  for (const s of [2.0, 5.2, 23.6, 26.0]) bush(W, s, s < 10 ? 2.7 : 1.0, 0.8, 1.2);
  const vent = (f: F, s: number, hw = 0.6) => {
    f.quad(DARK, s - hw, s + hw, 0.35, 1.15, 0.19);
    if (!lod) for (let q = s - hw + 0.1; q < s + hw - 0.05; q += 0.14) f.quad(BAR, q - 0.02, q + 0.02, 0.35, 1.15, 0.21);
  };
  ashlar(k, N, []); ashlar(k, W, d ? [[d.s - 1.2, d.s + 1.2]] : []);
  vent(N, 3.4, 0.8);
  for (const s of [2.6, 6.4, 17.0, 20.8]) vent(W, s);
  const course = S(0x7c4638, SURF.brick);
  for (const w of k.detail.walls) {
    if (w.e.len < 5) continue;
    const f = frame(k, w.e.a, w.e.b), rows = new Set(D.windows(k, w).map((o) => Math.round((o.y1 - k.model.base) * 10) / 10));
    for (const o of D.windows(k, w)) {
      if (o.width < 2 || o.y0 - k.model.base > 4) continue;
      const y0 = o.y0 - k.model.base, y1 = o.y1 - k.model.base;
      for (const q of [o.s0 + o.width / 3, o.s1 - o.width / 3]) f.rel(MULL, q - 0.05, q + 0.05, y0, y1, 0.04);
    }
    for (const y of rows) f.rel(course, 0, f.len, y + 0.02, y + 0.26, 0.03);
  }
}

export default {
  id: 'osm:way/616176646',
  keepCorrections: true,
  arrange(c, model, reg) {
    D.prepare(c, model, reg, { doors: 'none' });
    for (const d of model.doors ?? []) {
      if (!d.main || d.rise < 0.2) continue;
      const e = d.wall.e, p = at(e, d.s, 0, 1);
      (model.terraces ??= []).push({ at: [p[0], p[2]], tx: e.tx, tz: e.tz, hw: 1.3, hd: 1 });
    }
  },
  draw: build,
  collide: build,
} satisfies Site;
