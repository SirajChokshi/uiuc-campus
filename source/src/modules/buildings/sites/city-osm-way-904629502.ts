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

const WHITE = S(0xf1eee6), CEIL = S(0xd9d5cb), STONE = S(0xcfc8b8, SURF.concrete), CONC = S(0xa8a49b, SURF.concrete), IRON = S(0x2a2a2c), WOOD = S(0x8a7258, SURF.wood);
const ASPH = S(0x6e6d6a, SURF.gravel), MULCH = S(0x4a3828, SURF.gravel);
const X0 = 1157.6, X1 = 1169.4, ZW = -331.1, ZG = -330.4, ZF = -333.6, FL = 0.66, BM = 3.15, TOP = 3.6, DX = 1161.9;
const SX = X1 - 1.3, SZ0 = -333.0, SZ1 = -331.6;

function drape(k: MassSite, f: Surf, x0: number, x1: number, z0: number, z1: number, lift = 0.06) {
  const { face, ground, lod } = pen(k), n = lod === 2 ? 1 : lod ? 3 : Math.max(1, Math.round((z1 - z0) / 3));
  for (let i = 0; i < n; i++) {
    const a = z0 + ((z1 - z0) * i) / n, b = z0 + ((z1 - z0) * (i + 1)) / n;
    face(f, [[x0, ground(x0, a) + lift, a], [x1, ground(x1, a) + lift, a], [x1, ground(x1, b) + lift, b], [x0, ground(x0, b) + lift, b]], 0, 1, 0);
  }
}

function bush(k: MassSite, x: number, z: number, r: number, h: number, c: number) {
  if (k.lod === 2 || (k.lod && r < 0.58)) return;
  const y = k.groundY(x, z), m = k.m, n = k.lod ? 5 : 8, rows = k.lod ? 2 : 4;
  const lobe = (cx: number, cy: number, cz: number, rx: number, ry: number, col: number) => {
    m.paint(S(col, SURF.foliage));
    const s0 = m.nv;
    for (let j = 0; j <= rows; j++) {
      const v = -0.7 + (j / rows) * (Math.PI / 2 + 0.7), cv = Math.cos(v), sv = Math.sin(v);
      for (let i = 0; i <= n; i++) {
        const a = (-(i % n) / n) * Math.PI * 2 + cx, w = 1 + 0.12 * Math.sin(a * 3 + j * 1.7) * (j < rows ? 1 : 0), nx = Math.cos(a) * cv, nz = Math.sin(a) * cv;
        m.v(cx + nx * rx * w, cy + sv * ry * w, cz + nz * rx * w, nx, sv * 0.8 + 0.2, nz, (i / n) * 6.283 * rx, v * ry);
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < n; i++) { const q = s0 + j * (n + 1) + i; m.q(q, q + 1, q + n + 2, q + n + 1); }
  };
  lobe(x, y + h * 0.4, z, r, h * 0.6, c);
  if (!k.lod) lobe(x + 0.45 * r, y + h * 0.32, z - 0.2 * r, r * 0.65, h * 0.45, c + 0x060804);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const { box, post, col, face, beam, ground, lod } = pen(k), st = k.detail.style, BR = st.wall, RF = st.roof;
  const LINTEL = S(0x86452f, BR.s);
  const F = frame(k, [X1, ZW], [X0, ZW]), s = (x: number) => X1 - x;
  const G = frame(k, [X1, ZG], [X0, ZG]);
  const decks = lod ? [[X0, X1, ZF, ZW]] : [[X0, SX, ZF, ZW], [SX, X1, ZF, SZ0], [SX, X1, SZ1, ZW], [1163.4, X1, ZW, ZG]];
  for (const [a, b, c, d] of decks) {
    box(BR, a, b, -0.6, FL - 0.08, c, d, 3);
    if (lod < 2) box(CONC, a, b, FL - 0.08, FL, c, d, 1);
  }
  if (!lod) box(CONC, DX - 1.15, DX + 1.15, -0.6, FL, ZW, ZW + 0.7, 1);
  const gs = ground(X1 + 0.5, -332.3);
  for (let i = 0; i < 4; i++) {
    if (lod) break;
    box(CONC, SX + i * 0.325, SX + (i + 1) * 0.325, -0.6, FL - ((i + 1) * (FL - gs)) / 5, SZ0, SZ1, 1);
  }
  if (!lod) beam(IRON, [SX, FL + 0.9, SZ1 - 0.1], [X1, gs + 0.95, SZ1 - 0.1], 0.04);
  for (const [a, b] of [[X0 + 0.3, DX - 1.1], [DX + 1.1, X1 - 0.3]]) {
    box(BR, a, b, FL, FL + 0.85, ZF, ZF + 0.3, 3);
    if (lod < 2) box(WHITE, a, b, FL + 0.85, FL + 0.95, ZF - 0.04, ZF + 0.34);
  }
  if (lod < 2) box(BR, X0, X0 + 0.3, FL, FL + 0.85, ZF, ZW, 1);
  for (const x of [X0 + 0.35, X1 - 0.35]) {
    post(BR, x, ZF + 0.3, -0.6, BM, 0.75);
    if (lod < 2) post(WHITE, x, ZF + 0.3, BM - 0.15, BM, 0.9, 0);
  }
  for (const x of [DX - 1.3, DX + 1.3]) {
    if (lod < 2) post(WHITE, x, ZF + 0.15, FL + 0.95, FL + 1.1, 0.36, 1);
    col(WHITE, x, ZF + 0.15, FL + 1.1, BM, 0.15, 0.13);
    if (!lod) post(WHITE, x, ZF + 0.15, BM - 0.12, BM, 0.36, 2);
  }
  const E1 = X1 + 1.3, W0 = X0 - 0.3, Z0 = ZF - 0.45;
  box(WHITE, W0, E1, BM, TOP, Z0, ZW, 3);
  face(CEIL, [[W0, BM, Z0], [E1, BM, Z0], [E1, BM, ZW], [W0, BM, ZW]], 0, -1, 0);
  if (!lod) box(WHITE, 1163.4, E1, BM, TOP, ZW, ZG, 2);
  if (!lod) { box(WHITE, W0 - 0.1, E1 + 0.1, TOP - 0.1, TOP + 0.02, Z0 - 0.1, ZW, 2); box(S(0xe2ded4), W0 - 0.03, E1 + 0.03, BM, BM + 0.12, Z0 - 0.03, ZW, 3); }
  const R = frame(k, [E1 + 0.1, ZW], [W0 - 0.1, ZW]);
  R.hip(0, R.len, TOP + 0.02, 0.3, ZW - Z0 + 0.1, 1.6, RF);
  if (lod < 2) face(RF, [[1163.4, TOP + 0.32, ZW], [E1 - 1.5, TOP + 0.32, ZW], [E1 - 1.5, TOP + 0.38, ZG], [1163.4, TOP + 0.38, ZG]], 0, 1, 0);
  if (lod < 2) face(RF, [[E1 - 1.5, TOP + 0.32, ZW], [E1 + 0.1, TOP + 0.02, ZW], [E1 + 0.1, TOP + 0.02, ZG], [E1 - 1.5, TOP + 0.38, ZG]], 0.3, 1, 0);
  if (lod < 2) {
    box(WHITE, W0, 1157.0, BM, TOP, ZW, -329.6, 2);
    face(RF, [[W0 - 0.1, TOP + 0.02, ZW], [1157.0, TOP + 0.32, ZW], [1157.0, TOP + 0.32, -329.6], [W0 - 0.1, TOP + 0.02, -329.6]], -0.2, 1, 0);
    face(RF, [[1157.0, TOP + 0.32, ZW], [1163.4, TOP + 0.32, ZW], [1163.4, TOP + 0.32, -331.25], [1157.0, TOP + 0.32, -331.25]], 0, 1, 0);
  }
  if (lod < 2) {
    for (const z of [ZF + 0.3, ZW - 0.1]) {
      const x = X1 - 0.05, y = BM - 1.3;
      beam(WHITE, [x, BM - 0.08, z], [E1 - 0.2, BM - 0.08, z], 0.14);
      beam(WHITE, [x, y, z], [E1 - 0.3, BM - 0.1, z], 0.14);
      if (!lod) for (const t of [0.35, 0.65]) beam(WHITE, [x + (E1 - 0.3 - x) * t, y + 1.2 * t, z], [x + (E1 - 0.3 - x) * (t - 0.15), BM - 0.1, z], 0.09);
    }
    if (!lod) {
      k.signs.push({ text: '503', p: [DX, k.model.base + BM + 0.24, Z0 - 0.02], nx: 0, nz: -1, w: 0.7, h: 0.26, fg: 0x222222, bg: 0xf1eee6, serif: true, lit: false });
      post(WHITE, X1 - 0.3, ZF - 0.14, 0.05, BM, 0.1);
    }
  }
  const g = ground(DX, ZF - 1.5);
  for (const x of [DX - 1.3, DX + 1.3]) {
    if (lod) continue;
    box(BR, x - 0.2, x + 0.2, g - 0.5, FL + 0.3, ZF - 1.2, ZF, 1);
    box(STONE, x - 0.24, x + 0.24, FL + 0.3, FL + 0.38, ZF - 1.24, ZF, 1);
  }
  F.bwin(s(1159.3), FL + 0.8, 1.0, 1.6, STONE, LINTEL);
  if (!lod) bay(k, G, s(1166.3), 5.0, 0.7, FL - 0.1, BM + 0.1, BR, 0.9).forEach((f, i) => f.bwin(f.len / 2, FL + 0.8, i === 1 ? 1.5 : 0.75, 1.6, STONE, LINTEL, 0, 0xf0eee8, i === 1 ? 2 : 1));
  const E = frame(k, [1169.2, -327], [1169.2, ZG]);
  if (!lod) E.bwin(1.7, FL + 0.8, 0.95, 1.7, STONE, LINTEL); E.bwin(1.7, 4.6, 0.95, 1.65, STONE, LINTEL);
  const y1 = 6.85, c = s(1166.3), o = 0.8;
  const up = bay(k, G, c, 5.2, o, TOP, y1, BR, 1.15);
  up.forEach((f, i) => {
    f.bwin(f.len / 2, 4.6, i === 1 ? 1.15 : 0.85, 1.7, STONE, LINTEL);
    if (!lod) f.rel(WHITE, 0, f.len, y1 - 0.25, y1, 0.03);
  });
  if (!lod) {
    for (const [a, b] of [[s(1169.2), c - 2.6], [c + 2.6, s(1163.4)]]) G.rel(WHITE, a, b, y1 - 0.25, y1, 0.03);
    E.rel(WHITE, 0, E.len, y1 - 0.25, 7.05, 0.03);
  }
  G.box(WHITE, s(1169.4), s(1163.2), y1, 7.12, 0, o + 0.2);
  if (lod < 2) G.hip(s(1169.4), s(1163.2), 7.12, 0.22, o + 0.2, 0.4, RF);
  const U = frame(k, [1163.4, -329.6], [1157.0, -329.6]), UF = 3.95, BZ = -331.25;
  box(CONC, 1157.0, 1163.4, 3.4, UF, BZ, -329.6, 1);
  box(BR, 1157.0, 1163.4, UF, UF + 0.8, BZ, BZ + 0.25, 3);
  box(BR, 1157.0, 1157.25, UF, UF + 0.8, BZ, -329.6, 3);
  if (!lod) box(BR, 1163.15, 1163.4, UF, UF + 0.8, BZ, ZG, 3);
  if (lod < 2) { box(WHITE, 1156.96, 1163.44, UF + 0.8, UF + 0.9, BZ - 0.05, BZ + 0.29); box(WHITE, 1156.96, 1157.3, UF + 0.8, UF + 0.9, BZ - 0.05, -329.6); }
  for (const x of [1157.15, 1160.2, 1163.25]) col(WHITE, x, BZ + 0.13, UF + 0.9, 6.7, 0.12, 0.1);
  box(WHITE, 1156.9, 1163.45, 6.65, 6.92, BZ - 0.15, -329.6);
  if (!lod) box(RF, 1156.85, 1163.5, 6.92, 6.98, BZ - 0.2, -329.6, 1);
  if (lod < 2) { U.glass(0.9, 1.9, UF, UF + 2.1, 0.03, 0x5a3a24, 1, 1); U.rel(LINTEL, 0.8, 2.0, UF + 2.1, UF + 2.3, 0.04); }
  U.bwin(4.3, UF + 0.75, 1.0, 1.5, STONE, LINTEL);
  drape(k, ASPH, 1169.4, 1172.1, -342.2, -314);
  
  if (!lod) {
    drape(k, CONC, DX - 0.6, DX + 0.6, -342.1, ZF - 1.2);
    for (const [a, b] of [[X0, DX - 1.5], [DX + 1.5, X1]]) drape(k, MULCH, a, b, ZF - 1.3, ZF, 0.05);
  }
  const bushes: [number, number, number][] = [[1158.3, 0.55, 1.0], [1159.7, 0.6, 1.15], [1164.1, 0.55, 0.95], [1165.5, 0.65, 1.2], [1167.0, 0.6, 1.05], [1168.3, 0.5, 0.9]];
  bushes.forEach(([x, r, h], i) => {
    const z = ZF - 0.65;
    bush(k, x, z, r, h, i % 2 ? 0x46632f : 0x3c5a2c);
  });
  if (lod === 2) return;
  if (lod) { box(WOOD, 1155.6, 1157.0, 3.7, 3.9, -325.6, -323.6); face(WOOD, [[1155.7, 0, -330.2], [1156.6, 0, -330.2], [1156.6, 3.9, -325.6], [1155.7, 3.9, -325.6]], 0, 1, 0); face(WOOD, [[1155.7, 3.9, -323.6], [1156.6, 3.9, -323.6], [1156.6, 7.6, -319], [1155.7, 7.6, -319]], 0, 1, 0); box(WOOD, 1155.6, 1157.0, 7.4, 7.6, -319, -317); return; }
  const sx = 1157.0, so = 1155.6, L1 = 3.9, L2 = 7.6;
  box(WOOD, so, sx, L1 - 0.2, L1, -325.6, -323.6);
  box(WOOD, so, sx, L2 - 0.2, L2, -319.0, -317.0);
  for (const z of [-325.5, -323.7, -318.9, -317.1]) post(WOOD, so + 0.08, z, -0.5, z < -322 ? L1 + 1 : L2 + 1, 0.15);
  const flight = (za: number, ya: number, zb: number, yb: number) => {
    for (const x of [so + 0.15, sx - 0.45]) {
      beam(WOOD, [x, ya - 0.15, za], [x, yb - 0.15, zb], 0.14);
      if (lod < 2) beam(WOOD, [x, ya + 0.95, za], [x, yb + 0.95, zb], 0.07);
    }
    if (lod) face(WOOD, [[so + 0.15, ya, za], [sx - 0.45, ya, za], [sx - 0.45, yb, zb], [so + 0.15, yb, zb]], 0, 1, 0);
    else for (let i = 1; i < 12; i++) { const t = i / 12, z = za + (zb - za) * t, y = ya + (yb - ya) * t; box(WOOD, so + 0.15, sx - 0.45, y - 0.05, y, z - 0.18, z + 0.18, 1); }
  };
  flight(-330.2, ground(so, -330.2), -325.6, L1);
  for (const x of [so + 0.15, sx - 0.45]) post(WOOD, x, -327.9, -0.5, L1 / 2 + 0.9, 0.12);
  flight(-323.6, L1, -319.0, L2);
  if (lod < 2) {
    const Wf = frame(k, [so + 0.08, -330], [so + 0.08, -310]);
    Wf.rail(WOOD, 4.4, 6.4, L1, 1.0, 0, 0.3, 0.08); Wf.rail(WOOD, 11.0, 13.0, L2, 1.0, 0, 0.3, 0.08);
  }
}

function trimGables(k: MassSite) {
  if (k.lod === 2) return;
  const B = k.model.base;
  for (const v of k.detail.roof.eaves) {
    if (!v.rake || v.inner) continue;
    const [A, Bq, C, Dq] = v.q, ox = C[0] - Bq[0], oz = C[2] - Bq[2], l = Math.hypot(ox, oz) || 1, nx = ox / l, nz = oz / l;
    if (nz > 0.5 || nx < -0.5 || (k.lod && nx > 0.5)) continue;
    const p = (q: P3, dy: number, o: number): P3 => [q[0] + nx * o, q[1] + dy, q[2] + nz * o];
    k.m.paint(WHITE).faceTo([p(Dq, -0.3, 0.03), p(C, -0.3, 0.03), p(C, 0.0, 0.03), p(Dq, 0.0, 0.03)], nx, 0, nz);
    if (!k.lod) k.m.paint(CEIL).faceTo([p(A, -0.3, 0), p(Bq, -0.3, 0), p(C, -0.3, 0.03), p(Dq, -0.3, 0.03)], 0, -1, 0);
    if (!k.lod) k.m.paint(WHITE).faceTo([p(A, -0.5, 0.06), p(Bq, -0.5, 0.06), p(Bq, -0.2, 0.06), p(A, -0.2, 0.06)], nx, 0, nz);
  }
  for (const gb of k.detail.gables ?? []) {
    const L = gb.lights, e = gb.end.e;
    if (!L || k.lod || L.win.w < 0.9) continue;
    const c = L.a + L.bw / 2, w = L.win.w / 2, y0 = L.y + L.win.sill, y1 = y0 + L.win.h, t = 0.11;
    const q = (a: number, b: number, u: number, v: number) => k.m.paint(WHITE).wall(e, a, b, u, v, a, u - B, 0.07);
    q(c - w - t, c - w, y0, y1); q(c + w, c + w + t, y0, y1); q(c - w - t - 0.04, c + w + t + 0.04, y1, y1 + 0.16); q(c - w - t - 0.04, c + w + t + 0.04, y0 - 0.1, y0);
  }
}

function dressUp(k: MassSite) {
  const d = D.mainDoor(k);
  if (d) {
    D.steps(k, d.wall, { s0: d.s - 1.05, s1: d.s + 1.05, top: k.model.base + FL, out: d.wall.e.a[1] - ZF - 0.1, landing: 0.1, rails: 'both', rail: 'iron', railColor: IRON, color: CONC });
    if (!k.col && !k.lod) {
      const F = frame(k, [X1, ZW], [X0, ZW]), s = X1 - DX;
      F.rel(S(0x86452f, SURF.brick), s - 1.25, s + 1.25, 3.0, 3.15, 0.04);
    }
  }
}

export default {
  id: 'osm:way/904629502',
  keepCorrections: true,
  arrange(c, model, reg) { D.prepare(c, model, reg, { doors: 'none' }); liftDoors(model); },
  draw(k) { draw(k); trimGables(k); dressUp(k); },
  collide(k) {
    dressUp(k);
    if (k.index !== 0) return;
    const { box, post } = pen(k);
    box(CONC, X0, SX, -0.6, FL, ZF, ZW, 1);
    box(CONC, DX - 1.15, DX + 1.15, -0.6, FL, ZW, ZW + 0.7, 1);
    box(CONC, SX, X1, -0.6, FL, ZF, SZ0, 1); box(CONC, SX, X1, -0.6, FL, SZ1, ZW, 1);
    for (let i = 0; i < 4; i++) box(CONC, SX + i * 0.325, SX + (i + 1) * 0.325, -0.6, FL - (i + 1) * 0.14, SZ0, SZ1, 1);
    box(CONC, X0, DX - 1.1, FL, FL + 0.95, ZF, ZF + 0.3); box(CONC, DX + 1.1, X1, FL, FL + 0.95, ZF, ZF + 0.3);
    box(CONC, X0, X0 + 0.3, FL, FL + 0.85, ZF, ZW);
    box(CONC, 1164.5, 1168.1, FL, BM, ZG - 0.7, ZG);
    post(CONC, X1 - 0.35, ZF + 0.3, FL, BM, 0.75);
  },
} satisfies Site;
