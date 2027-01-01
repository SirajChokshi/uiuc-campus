import { MODE, SURF, at, edgeAB, type Detail, type Door, type Edge, type Model, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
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
function deckDoors(model: Model, which: (d: Door) => boolean = () => true) {
  for (const d of model.doors ?? []) {
    if (!which(d) || d.rise < 0.08) continue;
    const e = d.wall.e, p = at(e, d.s, 0, 1);
    (model.terraces ??= []).push({ at: [p[0], p[2]], tx: e.tx, tz: e.tz, hw: 1.3, hd: 1 });
  }
}

function cover(k: MassSite, f: Surf, pts: P3[]) {
  k.m.paint(f, k.fine && !k.col ? -7110 : 0).faceTo(pts.map((p): P3 => [p[0], k.model.base + p[1], p[2]]), 0, 1, 0);
}

function drapeOn(k: MassSite, f: F, s: Surf, s0: number, s1: number, o0: number, o1: number, lift = 0.05) {
  const G = (a: number, o: number): P3 => { const p = f.P(a, 0, o); return [a, k.groundY(p[0], p[2]) - k.model.base + lift, o]; };
  const step = k.lod ? 8 : 2.5, n = Math.max(1, Math.ceil((s1 - s0) / step)), m = Math.max(1, Math.ceil((o1 - o0) / step));
  for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n, c = o0 + ((o1 - o0) * j) / m, d = o0 + ((o1 - o0) * (j + 1)) / m;
    f.face(s, [G(a, c), G(b, c), G(b, d), G(a, d)], 0, 1, 0);
  }
}

const PALE = S(0xddd6c8, SURF.stucco), TAUPE = S(0x8e857b, SURF.stucco), DARK = S(0x2b2a2a), SPAN = S(0x3a3836), CABLE = S(0x8a8680);
const SOFFIT = S(0x8a5a40, SURF.wood), BRONZE = S(0x6e5a4c), CONC = S(0xaeaaa2, SURF.concrete);
const MEMB = S(0x4c4f52, SURF.membrane), HOUSE = S(0xc9b3a4, SURF.stucco), HROOF = S(0x7a5a50, SURF.seam), LAMP = S(0xffe2b0, SURF.lamp);
const FR = 0x2b2a2a, X0 = 1242.6, Z0 = -370.4, L = 2.3, R = 6.0, E = 8.9, DP = 1.3, H = 9.6, T = 10.5, BACK = -12.4;
const F1 = 3.45, F2 = 6.6;

function glz(k: MassSite, f: F, s0: number, s1: number, y0: number, y1: number, o: number, cols: number[], bars: number[] = [], fr = FR) {
  if (k.lod === 2) { if (f.len < 5) f.quad(S(0x4a5258), s0, s1, y0, y1, o + 0.04); return; }
  k.pane(f.e, s0, s1, k.model.base + y0, k.model.base + y1, o, { ...k.detail.style.win, frame: fr }, MODE.punched);
  const c = S(fr), w = k.lod ? 0.07 : 0.06;
  let s = s0;
  for (const q of cols) { s += q * (s1 - s0); f.quad(c, s - w, s + w, y0, y1, o + 0.015); }
  for (const y of bars) f.quad(c, s0, s1, y - w, y + w, o + 0.02);
}

function surround(k: MassSite, f: F, c: Surf, s0: number, s1: number, y0: number, y1: number, a: number, b: number, lo: number, hi: number, d: number) {
  if (k.lod) return;
  f.quad(c, s0, a, y0, y1, d); f.quad(c, b, s1, y0, y1, d); f.quad(c, a, b, y0, lo, d); f.quad(c, a, b, hi, y1, d);
  for (const [q, u, p, r] of [[s0, -1, y0, y1], [s1, 1, y0, y1], [a, 1, lo, hi], [b, -1, lo, hi]]) f.face(c, [[q, p, 0], [q, p, d], [q, r, d], [q, r, 0]], u, 0, 0);
  f.face(c, [[a, lo, 0], [b, lo, 0], [b, lo, d], [a, lo, d]], 0, 1, 0); f.face(c, [[a, hi, 0], [b, hi, 0], [b, hi, d], [a, hi, d]], 0, -1, 0);
}

function rim(k: MassSite, f: F, s0: number, s1: number, y0: number, y1: number, c = DARK) {
  if (k.lod) return;
  const t = 0.07;
  f.rel(c, s0 - t, s1 + t, y1, y1 + t, 0.1); f.rel(c, s0 - t, s1 + t, y0 - t, y0, 0.12);
  f.rel(c, s0 - t, s0, y0, y1, 0.08); f.rel(c, s1, s1 + t, y0, y1, 0.08);
}

function cables(k: MassSite, a: XZ, b: XZ, y: number, n = 6) {
  if (k.lod === 2) return;
  const f = frame(k, a, b), l = f.len, h = 1.05;
  if (k.lod) { f.strip(DARK, 0, y + h, l, y + h, 0.08, 0, true); f.strip(CABLE, 0, y + 0.5, l, y + 0.5, 0.05, 0, true); return; }
  f.box(DARK, 0, l, y + h - 0.05, y + h, -0.035, 0.035);
  const posts = Math.max(1, Math.round(l / 1.4));
  for (let i = 0; i <= posts; i++) { const s = Math.min(l - 0.03, Math.max(0.03, (l * i) / posts)); f.box(DARK, s - 0.025, s + 0.025, y, y + h - 0.05, -0.025, 0.025, 3); }
  for (let i = 1; i <= n; i++) { const yy = y + 0.08 + ((h - 0.13) * i) / (n + 1); f.strip(CABLE, 0, yy, l, yy, 0.028, 0, true); }
}


const W2 = (s: number, o: number): XZ => [X0 + s, Z0 + o];

function ground(k: MassSite, f: F, top: number) {
  if (k.lod === 2) return;
  f.box(CONC, 0, L, -0.6, top, 0, 1.9, 1);
  f.box(CONC, -0.35, L + 0.3, -0.6, top * 0.66, 1.9, 2.6, 1);
  f.box(CONC, -0.1, L + 0.6, -0.6, top * 0.33, 2.6, 3.3, 1);
  f.box(PALE, R, E, -0.6, 1.0, 0.75, 1.0, 1);
  f.box(PALE, E - 0.25, E, -0.6, 1.0, 0, 0.75, 1);
  f.box(CONC, R, E - 0.25, -0.6, 0.3, 0, 0.75, 1);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const lod = k.lod, B = k.model.base, f = frame(k, W2(0, 0), W2(E, 0)), c = frame(k, W2(L, DP), W2(R, DP));
  const d = D.mainDoor(k), top = d ? d.ground + d.rise - B : 0.32;
  ground(k, f, top);

  f.box(TAUPE, L, R, H - 0.05, T - 0.02, BACK + 0.02, -0.6, 3);
  f.face(MEMB, [[L, T - 0.02, BACK + 0.02], [R, T - 0.02, BACK + 0.02], [R, T - 0.02, -0.6], [L, T - 0.02, -0.6]], 0, 1, 0);

  const h0 = R, h1 = R + 1.7, o0 = -4.2, o1 = -1.6, lo = 11.3, hi = 12.2, sl = (hi - lo) / (h1 - h0);
  f.face(HOUSE, [[h0, H, o1], [h1, H, o1], [h1, hi, o1], [h0, lo, o1]], 0, 0, 1);
  f.face(HOUSE, [[h0, H, o0], [h1, H, o0], [h1, hi, o0], [h0, lo, o0]], 0, 0, -1);
  f.face(HOUSE, [[h1, H, o0], [h1, H, o1], [h1, hi, o1], [h1, hi, o0]], 1, 0, 0);
  f.face(HOUSE, [[h0 + 0.01, H, o0], [h0 + 0.01, H, o1], [h0 + 0.01, lo, o1], [h0 + 0.01, lo, o0]], -1, 0, 0);
  const e1 = h1 + 0.35, ye = hi + 0.35 * sl, q0 = o0 - 0.25, q1 = o1 + 0.3;
  f.face(HROOF, [[h0, lo + 0.18, q0], [e1, ye + 0.18, q0], [e1, ye + 0.18, q1], [h0, lo + 0.18, q1]], -sl, 1, 0);
  f.face(DARK, [[h0, lo, q1], [e1, ye, q1], [e1, ye + 0.18, q1], [h0, lo + 0.18, q1]], 0, 0, 1);
  if (lod < 2) {
    f.face(DARK, [[h0, lo, q0], [e1, ye, q0], [e1, ye + 0.18, q0], [h0, lo + 0.18, q0]], 0, 0, -1);
    f.face(DARK, [[e1, ye, q0], [e1, ye, q1], [e1, ye + 0.18, q1], [e1, ye + 0.18, q0]], 1, 0, 0);
    f.face(DARK, [[h0, lo, q0], [e1, ye, q0], [e1, ye, q1], [h0, lo, q1]], sl, -1, 0);
    glz(k, f, h0 + 0.45, h1 - 0.4, H + 0.05, H + 1.55, o1 + 0.02, []);
  }

  const by = F1 - 0.3;
  f.box(DARK, -0.6, L, by, F1, 0, DP + 0.25);
  f.box(DARK, L, R, by, F1, DP, DP + 0.25);
  f.box(DARK, R, E + 0.15, by, F1, 0, DP + 0.25);
  if (lod < 2) f.box(DARK, R, E + 0.05, F2 - 0.22, F2, 0, DP);
  if (!lod) {
    f.face(SOFFIT, [[-0.5, by - 0.01, 0], [L, by - 0.01, 0], [L, by - 0.01, DP + 0.15], [-0.5, by - 0.01, DP + 0.15]], 0, -1, 0);
    f.face(SOFFIT, [[R, by - 0.01, 0], [E + 0.05, by - 0.01, 0], [E + 0.05, by - 0.01, DP + 0.15], [R, by - 0.01, DP + 0.15]], 0, -1, 0);
    for (const s of [0.6, 1.7]) f.face(LAMP, [[s - 0.08, by - 0.02, 0.7], [s + 0.08, by - 0.02, 0.7], [s + 0.08, by - 0.02, 0.86], [s - 0.08, by - 0.02, 0.86]], 0, -1, 0);
  }
  if (lod < 2) {
    c.box(DARK, -0.06, c.len + 0.06, T - 0.22, T + 0.04, -DP, 0.26, 2);
    c.face(MEMB, [[-0.06, T + 0.04, -DP], [c.len + 0.06, T + 0.04, -DP], [c.len + 0.06, T + 0.04, 0.26], [-0.06, T + 0.04, 0.26]], 0, 1, 0);
  }

  const a = 0.5, b = c.len - 0.5, third = [1 / 3, 1 / 3];
  surround(k, c, PALE, 0, c.len, -0.4, by, a, b, 0.5, 2.85, 0.2);
  glz(k, c, a, b, 0.5, 2.85, 0.03, third);
  surround(k, c, PALE, 0, c.len, F1, T - 0.22, a, b, 3.85, 9.75, 0.2);
  glz(k, c, a, b, 3.85, F2 - 0.25, 0.03, third, [4.5]);
  glz(k, c, a, b, F2 + 0.15, 8.9, 0.03, third);
  if (lod < 2) {
    c.quad(SPAN, a, b, F2 - 0.25, F2 + 0.15, 0.03); c.quad(SPAN, a, b, 8.9, 9.75, 0.03);
    for (const q of [1 / 3, 2 / 3]) { const s = a + (b - a) * q; c.quad(DARK, s - 0.05, s + 0.05, 3.85, 9.75, 0.05); }
    c.quad(DARK, a, b, F2 - 0.3, F2 - 0.2, 0.055); c.quad(DARK, a, b, 8.86, 8.94, 0.055);
  }

  for (const y of [F1 + 0.8, F2 + 0.8]) { glz(k, f, 0.45, 1.85, y, y + 1.6, 0.03, [0.5]); rim(k, f, 0.45, 1.85, y, y + 1.6); }
  const side = [0.22, 0.56];
  for (const [y, hh] of [[0.35, 2.5], [F1 + 0.05, 2.5], [F2 + 0.05, 2.5]]) { glz(k, f, R + 0.4, E - 0.4, y, y + hh, 0.03, side, [y + hh - 0.45]); rim(k, f, R + 0.4, E - 0.4, y, y + hh); }
  if (lod === 2) return;

  cables(k, W2(R, DP + 0.17), W2(E + 0.08, DP + 0.17), F1); cables(k, W2(E + 0.08, DP + 0.17), W2(E + 0.08, 0), F1);
  cables(k, W2(R, DP - 0.08), W2(E - 0.03, DP - 0.08), F2); cables(k, W2(E - 0.03, DP - 0.08), W2(E - 0.03, 0), F2);
  cables(k, W2(R, -0.15), W2(E - 0.4, -0.15), H + 0.25, 4);

  if (!lod) {
    const { box } = pen(k), y0 = H + 0.2, y1 = H + 0.3;
    box(DARK, X0 - 0.04, X0 + L, y0, y1, Z0 - 0.3, Z0 + 0.04);
    box(DARK, X0 + R, X0 + E + 0.04, y0, y1, Z0 - 0.3, Z0 + 0.04);
    box(DARK, X0 - 0.04, X0 + 0.3, y0, y1, Z0 + BACK - 0.04, Z0 - 0.3);
    box(DARK, X0 + E - 0.3, X0 + E + 0.04, y0, y1, Z0 + BACK - 0.04, Z0 - 0.3);
    box(DARK, X0 + 0.3, X0 + E - 0.3, y0, y1, Z0 + BACK - 0.04, Z0 + BACK + 0.3);
  }

  if (d) {
    const g = frame(k, d.wall.e.a, d.wall.e.b), p = d.s - d.w / 2, q = d.s + d.w / 2, t = top + d.h, tt = by - 0.12;
    glz(k, g, p, q, t, tt, 0.1, [], [], BRONZE.c);
    if (!lod) {
      g.rel(BRONZE, p - 0.1, p + 0.04, top, tt + 0.08, 0.16); g.rel(BRONZE, q - 0.04, q + 0.1, top, tt + 0.08, 0.16);
      g.rel(BRONZE, p, q, t - 0.05, t + 0.05, 0.15); g.rel(BRONZE, p, q, tt - 0.03, tt + 0.08, 0.16);
      g.rel(BRONZE, d.s - 0.06, d.s + 0.06, top, t, 0.14); g.rel(BRONZE, p, q, top, top + 0.14, 0.14);
      for (const s of [d.s - 0.16, d.s + 0.16]) g.box(S(0xa8a8a4, SURF.metal), s - 0.015, s + 0.015, top + 0.8, top + 1.5, 0.14, 0.19);
    }
  }

  drapeOn(k, f, CONC, 1.0, L + 0.6, 3.3, 8.7, 0.05);
  if (!lod) for (let o = 4.3; o < 8.5; o += 1.1) drapeOn(k, f, S(0x8f8b84), 1.0, L + 0.6, o, o + 0.03, 0.06);
}

export default {
  id: 'osm:way/904629483',
  keepCorrections: true,
  arrange(c, model, reg) { D.prepare(c, model, reg, { doors: 'none', noSign: true }); deckDoors(model); },
  draw,
  collide(k) {
    if (k.index !== 0) return;
    const d = D.mainDoor(k);
    ground(k, frame(k, W2(0, 0), W2(E, 0)), d ? d.ground + d.rise - k.model.base : 0.32);
  },
} satisfies Site;
