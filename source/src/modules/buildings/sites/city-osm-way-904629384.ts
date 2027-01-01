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

function shrub(k: MassSite, x: number, z: number, r: number, h: number, c = 0x4d6a38) {
  if (k.lod === 2 || k.col) return;
  const y = k.groundY(x, z) - 0.05, n = k.lod ? 5 : 8, m = k.m.paint(S(c, SURF.foliage));
  if (k.lod) { m.cyl(x, y, z, r, r * 0.6, h, n); return; }
  m.cyl(x, y, z, r * 0.75, r, h * 0.45, n, false);
  m.cyl(x, y + h * 0.45, z, r, r * 0.8, h * 0.35, n, false);
  m.cyl(x, y + h * 0.8, z, r * 0.8, r * 0.35, h * 0.2, n);
}

const CREAM = S(0xe0d6b8), PLUM = S(0x6e2f3a), BLUE = S(0x5d7f9c), SASH = 0x5a3038, SHINGLE = S(0xb3a486, SURF.shingle);
const DECK = S(0x8d8678, SURF.wood), STEP = S(0x9a8a70, SURF.wood), POSTC = S(0x7a5a58), IRON = S(0x1e1e20), CHIM = S(0xd8d4cc, SURF.brick2), LATT = S(0x3a2a2c);
const PX0 = 1325.4, PX1 = 1333.0, PZ = -367.5, WZ = -370.2, BM = 3.45;

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const { box, post, col, beam, ground, lod, B } = pen(k), st = k.detail.style, WALL = st.wall, RF = st.roof;
  const o = k.model.doors?.[0], FL = o ? o.ground + o.rise - B : 0.74, DX = o ? o.wall.e.a[0] + o.wall.e.tx * o.s : 1327.9;
  const win = (f: F, s: number, y: number, w = 0.9, h = 1.8) => f.win(s, y, w, h, CREAM, 0.12, 0, SASH);
  const G1 = 1.5;

  const dress = (f: F, y: number, h: number, band = 0.75, lim = f.len) => {
    const L = f.len, c = L / 2, half = (t: number) => c * (1 - t / h), hb = half(band);
    f.face(WALL, [[0.05, y, 0.02], [L - 0.05, y, 0.02], [c + hb, y + band, 0.02], [c - hb, y + band, 0.02]], 0, 0, 1);
    if (lod === 2) return;
    f.quad(CREAM, c - hb, c + hb, y + band - 0.1, y + band, 0.04);
    f.quad(CREAM, 0.1, L - 0.1, y, y + 0.1, 0.04);
    const n = Math.max(2, Math.round(L / (lod ? 1.5 : 0.75)));
    for (let i = 1; i < n; i++) { const s = (i * L) / n, t = Math.min(band, h * (1 - Math.abs(s - c) / c) - 0.05); if (s < lim && t > 0.2) f.quad(CREAM, s - 0.05, s + 0.05, y, y + t, 0.04); }
    f.box(PLUM, -0.1, L + 0.1, y - 0.12, y + 0.02, 0, 0.3);
    if (!lod) for (const s of [0, L]) f.strip(PLUM, s, y - 0.12, c, y + h - 0.12, 0.1, 0.41);
    const p = f.P(c, 0, 0.4);
    col(CREAM, p[0], p[2], y + h - 0.3, y + h + 0.75, 0.08, 0.01);
    if (!lod) col(PLUM, p[0], p[2], y + h - 0.9, y + h, 0.03, 0.07);
  };
  const arch = (f: F, s: number, y: number, w: number, h: number) => {
    if (lod === 2) return;
    f.quad(CREAM, s - w / 2 - 0.12, s + w / 2 + 0.12, y - 0.1, y + h - w / 2, 0.03);
    const R = w / 2 + 0.12, cy = y + h - w / 2, pts: P3[] = [];
    for (let i = 0; i <= 8; i++) { const a = (i / 8) * Math.PI; pts.push([s + Math.cos(a) * R, cy + Math.sin(a) * R, 0.03]); }
    f.face(CREAM, pts, 0, 0, 1);
    f.glass(s - w / 2, s + w / 2, y, y + h, 0.05, SASH, 1, 1, MODE.arched, CREAM);
  };

  const A = frame(k, [1324.3, WZ], [1333.0, WZ]);
  dress(A, 7.4, 5.0, 0.9, 4.4);
  arch(A, 4.35, 9.0, 0.75, 1.75);
  win(A, 3.4, 9.0, 0.6, 1.15); win(A, 5.3, 9.0, 0.6, 1.15);
  if (!lod) A.rel(PLUM, 4.27, 4.43, 10.9, 11.6, 0.08);
  const Bf = frame(k, [1328.7, -369.2], [1333.0, -369.2]);
  dress(Bf, 7.45, 2.7, 0.7);
  arch(Bf, 2.15, 8.25, 0.6, 0.95);

  const oc = 1.45, ow = 2.7, od = 0.85, y0 = 4.25, y1 = 6.8;
  bay(k, A, oc, ow, od, y0, y1, CREAM, 0.75).forEach((f, i) => {
    if (lod === 2) return;
    const a = 0.16, b = f.len - 0.16;
    f.glass(a, b, y0 + 0.5, y1 - 0.45, 0.02, SASH, 1, 2);
    f.quad(PLUM, 0, f.len, y1 - 0.3, y1 - 0.15, 0.02); f.quad(BLUE, 0, f.len, y0 + 0.12, y0 + 0.32, 0.02);
    f.quad(S(0x7d6a80), a, b, y1 - 0.85, y1 - 0.5, 0.04);
    if (!lod) { f.rel(PLUM, 0.03, 0.11, y0 + 0.45, y1 - 0.35, 0.04); f.rel(PLUM, f.len - 0.11, f.len - 0.03, y0 + 0.45, y1 - 0.35, 0.04); }
  });
  bayRoof(A, oc, ow + 0.2, od + 0.12, y1, 0.5, RF, 0.8);
  A.face(CREAM, [[oc - ow / 2 + 0.75, y0, od], [oc + ow / 2 - 0.75, y0, od], [oc + 0.4, y0 - 0.55, 0], [oc - 0.4, y0 - 0.55, 0]], 0, -1, 0.6);
  A.face(CREAM, [[oc - ow / 2, y0, 0], [oc - ow / 2 + 0.75, y0, od], [oc - 0.4, y0 - 0.55, 0]], -0.6, -1, 0.3);
  A.face(CREAM, [[oc + ow / 2, y0, 0], [oc + ow / 2 - 0.75, y0, od], [oc + 0.4, y0 - 0.55, 0]], 0.6, -1, 0.3);

  const Wf = frame(k, [1324.3, -382.4], [1324.3, WZ]), z = (v: number) => v + 382.4;
  if (lod < 2) for (const v of [-372.5, -371.3]) win(Wf, z(v), 6.1, 0.8, 0.5);
  const C = frame(k, [1323.6, -378.8], [1323.6, -373.2]);
  dress(C, 7.45, 3.3, 0.8);
  arch(C, 2.8, 8.5, 0.7, 1.2);
  const D = frame(k, [1322.6, -378.6], [1322.6, -375.4]);
  dress(D, 7.4, 2.3, 0.55);
  arch(D, 1.6, 8.0, 0.6, 0.95);
  const bs = bay(k, D, 1.6, 2.8, 0.6, 0.6, 3.9, WALL);
  bs.forEach((g, i) => win(g, g.len / 2, G1, i === 1 ? 0.95 : 0.5, 1.8));
  bay(k, D, 1.6, 2.8, 0.6, -0.5, 0.6, st.plinth);
  bayCap(D, 1.6, 2.8, 0.6, 3.9, 1, CREAM);
  bayRoof(D, 1.6, 2.9, 0.7, 3.9, 0.35, RF);
  dress(frame(k, [1334.0, -374.6], [1334.0, -379.4]), 7.45, 2.9, 0.7);
  win(frame(k, [1334.0, -374.6], [1334.0, -379.4]), 2.4, 8.3, 0.8, 1.0);
  win(frame(k, [1333.0, -382.4], [1324.3, -382.4]), 4.35, 8.6, 0.9, 1.3);

  box(CHIM, 1326.6, 1327.5, 9.5, 13.0, -378.6, -377.7, 1);
  if (!lod) {
    box(S(0x55585a), 1326.52, 1327.58, 12.9, 13.08, -378.68, -377.62);
    const Cr = frame(k, [1328.65, -382.4], [1328.65, -370.2]);
    Cr.strip(CREAM, 0, 12.62, Cr.len, 12.62, 0.06, 0, true);
    if (!lod) for (let s = 0.1; s < Cr.len; s += 0.3) Cr.strip(CREAM, s, 12.38, s, 12.72, 0.05, 0, true);
  }

  box(LATT, PX0, PX1, -0.6, FL - 0.12, WZ, PZ, 3);
  box(DECK, PX0 - 0.05, PX1 + 0.05, FL - 0.12, FL, WZ, PZ + 0.05, 1);
  const Pf = frame(k, [PX0, PZ], [PX1, PZ]), ds = DX - PX0;
  if (!lod) for (let s = 0.3; s < Pf.len; s += 0.7) {
    if (Math.abs(s - ds) < 1.1) continue;
    Pf.quad(PLUM, s - 0.04, s + 0.04, 0.1, FL - 0.12, 0.02);
    const cy = (FL + 0.0) / 2, pts: P3[] = [];
    for (let i = 0; i < 8; i++) pts.push([s + Math.cos(i * 0.785) * 0.13, cy + Math.sin(i * 0.785) * 0.13, 0.03]);
    Pf.face(Math.round(s / 0.55) % 2 ? BLUE : CREAM, pts, 0, 0, 1);
  }
  const posts = [0.15, ds - 1.05, ds + 1.05, (ds + 1.05 + Pf.len) / 2, Pf.len - 0.15];
  for (const s of posts) {
    const x = PX0 + s, zz = PZ - 0.15;
    if (lod) { post(CREAM, x, zz, FL, BM, 0.22); continue; }
    post(CREAM, x, zz, FL, FL + 0.9, 0.24, 1);
    col(CREAM, x, zz, FL + 0.9, BM - 0.4, 0.1, 0.09);
    post(CREAM, x, zz, BM - 0.4, BM, 0.22, 2);
    if (lod < 2) { col(BLUE, x, zz, FL + 1.9, FL + 2.1, 0.15, 0.13); col(PLUM, x, zz, FL + 1.2, FL + 1.4, 0.14, 0.14); }
    if (!lod) post(PLUM, x, zz, FL + 0.3, FL + 0.6, 0.26);
  }
  for (let i = 0; i < posts.length - 1; i++) {
    const a = posts[i] + 0.1, b = posts[i + 1] - 0.1;
    if (i !== 1) Pf.rail(CREAM, a, b, FL, 0.8, -0.15, 0.26, 0.07);
    if (lod) continue;
    const n = lod ? 4 : 8, m = (a + b) / 2, hw = (b - a) / 2;
    const Y = (s: number) => BM - 0.75 + 0.6 * Math.sqrt(Math.max(0, 1 - ((s - m) / hw) ** 2));
    for (let j = 0; j < n; j++) {
      const s0 = a + ((b - a) * j) / n, s1 = a + ((b - a) * (j + 1)) / n;
      const q: P3[] = [[s0, Y(s0), -0.15], [s1, Y(s1), -0.15], [s1, BM, -0.15], [s0, BM, -0.15]];
      Pf.face(CREAM, q, 0, 0, 1); Pf.face(CREAM, q, 0, 0, -1);
    }
    if (!lod) { const pts: P3[] = []; for (let j = 0; j <= 6; j++) pts.push([m + Math.cos(j * 0.5236) * 0.25, BM - 0.02 - Math.sin(j * 0.5236) * 0.3, -0.13]); Pf.face(BLUE, pts, 0, 0, 1); }
  }
  frame(k, [PX0, WZ], [PX0, PZ]).rail(CREAM, 0.1, 2.5, FL, 0.8, -0.15, 0.26, 0.07);
  frame(k, [PX1, PZ], [PX1, -369.2]).rail(CREAM, 0.2, 1.6, FL, 0.8, -0.15, 0.26, 0.07);
  box(CREAM, PX0 - 0.1, PX1 + 0.1, BM, BM + 0.3, WZ, PZ + 0.1, 2);
  if (lod < 2) box(PLUM, PX0 - 0.13, PX1 + 0.13, BM + 0.2, BM + 0.3, WZ, PZ + 0.13, 3);
  const Rf = frame(k, [PX0 - 0.3, WZ], [PX1 + 0.3, WZ]);
  Rf.hip(0, Rf.len, BM + 0.3, 0.75, PZ - WZ + 0.3, 1.8, RF);
  const Gf = frame(k, [DX - 1.7, WZ], [DX + 1.7, WZ]);
  Gf.gable(0, 3.4, BM + 0.3, 1.35, 0, PZ - WZ + 0.15, 0.2, RF, SHINGLE, PLUM);
  if (lod < 2) Gf.box(CREAM, 0, 3.4, BM + 0.28, BM + 0.4, PZ - WZ, PZ - WZ + 0.25);
  if (!lod) {
    const sx = 1333.6, sz = -365.6, sg = ground(sx, sz);
    post(POSTC, sx, sz, sg - 0.3, sg + 2.5, 0.14, 1);
    box(POSTC, sx, sx + 1.5, sg + 2.3, sg + 2.42, sz - 0.06, sz + 0.06);
    box(POSTC, sx + 0.3, sx + 1.4, sg + 1.45, sg + 2.15, sz - 0.03, sz + 0.03);
    if (!lod) beam(POSTC, [sx, sg + 1.9, sz], [sx + 0.4, sg + 2.32, sz], 0.08);
    for (const d of [1, -1]) k.signs.push({ text: "Sylvia's Inn", p: [sx + 0.85, B + sg + 1.8, sz + d * 0.04], nx: 0, nz: d, w: 1.1, h: 0.7, fg: 0xf2ead8, bg: 0x8a6f96, serif: true, lit: false });
  }
}

function dressUp(k: MassSite) {
  const d = D.mainDoor(k);
  if (d) {
    const top = d.ground + d.rise, out = PZ - d.wall.e.a[1];
    D.steps(k, d.wall, { s0: d.s - 0.95, s1: d.s + 0.95, top, out: out - 0.1, landing: 0.1, rails: 'both', rail: 'iron', railColor: IRON, color: STEP });
    D.entrance(k, d, { kind: 'pilaster', head: 'cornice', color: CREAM });
  }
  D.head(k, D.windows(k, [...D.wallsFacing(k, 'S'), ...D.wallsFacing(k, 'W')], { where: (o) => o.wall.e.a[0] > 1323 }), { kind: 'cap', color: CREAM });
}

export default {
  id: 'osm:way/904629384',
  keepCorrections: true,
  arrange(c, model, reg) { D.prepare(c, model, reg, { doors: 'none', noSign: true }); liftDoors(model); },
  draw(k) { draw(k); dressUp(k); },
  collide(k) {
    dressUp(k);
    if (k.index !== 0) return;
    const { box, B } = pen(k), o = k.model.doors?.[0];
    const FL = o ? o.ground + o.rise - B : 0.74, DX = o ? o.wall.e.a[0] + o.wall.e.tx * o.s : 1327.9;
    box(DECK, PX0, PX1, -0.6, FL, WZ, PZ, 1);
    box(DECK, PX0, DX - 0.95, FL, FL + 0.8, PZ - 0.2, PZ - 0.1); box(DECK, DX + 0.95, PX1, FL, FL + 0.8, PZ - 0.2, PZ - 0.1);
    box(DECK, 1322.0, 1322.6, -0.5, 3.9, -378.2, -375.8);
  },
} satisfies Site;
