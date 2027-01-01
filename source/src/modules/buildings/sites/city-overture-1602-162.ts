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

function cased(k: MassSite, f: F, s: number, y: number, w: number, h: number, trim: Surf, o: { t?: number; fr?: number; off?: number; cap?: number; transom?: number; lite?: boolean; head?: Surf } = {}) {
  if (k.lod === 2) return;
  const t = o.t ?? 0.12, off = o.off ?? 0, fr = o.fr ?? 0xf0eee6, a = s - w / 2, b = s + w / 2, top = y + h, cap = o.cap ?? t * 1.4, head = o.head ?? trim;
  if (k.lod || o.lite) f.quad(trim, a - t, b + t, y - 0.08, top + cap, off + 0.015);
  else {
    f.rel(trim, a - t, a, y, top, 0.05, off);
    f.rel(trim, b, b + t, y, top, 0.05, off);
    f.rel(head, a - t - 0.04, b + t + 0.04, top, top + cap, 0.08, off);
    f.rel(trim, a - t - 0.04, b + t + 0.04, y - 0.07, y, 0.1, off);
  }
  f.glass(a, b, y, top, off + 0.025, fr, 1, o.transom ? 1 : 2);
  if (o.transom && o.transom > 0 && !k.lod) f.quad(S(fr), a, b, top - o.transom - 0.05, top - o.transom + 0.03, off + 0.04);
}

const WHITE = S(0xeeeeea), IRON = S(0x5f8a72), SLAB = S(0xb3afa6, SURF.concrete), SOFFIT = S(0xd8d8d2), SHUT = S(0x7a8c80), SLAT = S(0x62746a), RUST = S(0xc2562a);
const DP = 1.9;

function build(k: MassSite) {
  if (k.index !== 0) return;
  const w = D.wallsFacing(k, 'S', { min: 8 })[0], door = D.mainDoor(k);
  if (!w || !door) return;
  const f = frame(k, w.e.a, w.e.b), st = k.detail.style, { lod, ground } = pen(k), B = k.model.base;
  const M = door.s, S0 = 0.35, S1 = 10.7, C = 5.25, POSTS = [1.25, 3.95, 6.75], PO = DP - 0.25;
  const eave = k.mass.y1 - B, pitch = 2.1 / 5;
  const lip = eave - 0.45 * pitch, t = lip, y = t - 0.2, yb = y - 0.16;
  const c = f.P(M, 0, 0.8), gy = ground(c[0], c[2]), floor = Math.max(gy, 0) + 0.06;
  const W3 = (s: number, h: number, o: number): P3 => { const p = f.P(s, h, o); return [p[0], h, p[2]]; };
  for (const s of POSTS) {
    if (k.col || lod) { f.box(IRON, s - 0.12, s + 0.12, floor, yb, PO - 0.03, PO + 0.03, 3); continue; }
    for (const d of [-0.15, 0.15]) f.box(IRON, s + d - 0.025, s + d + 0.025, floor, yb, PO - 0.025, PO + 0.025, 3);
    const top = yb - 0.2, bot = floor + 0.15;
    for (const h of [top, bot]) f.strip(IRON, s - 0.13, h, s + 0.13, h, 0.04, PO, true);
    const n = 4, h = (top - bot) / n;
    for (let i = 0; i < n; i++) {
      const cy = bot + h * (i + 0.5), sg = i % 2 ? 1 : -1, r = 0.1;
      const pts: [number, number][] = [];
      for (const q of [-1, 1]) {
        const cx = s - q * sg * 0.02, yy = cy + q * (h / 2 - r - 0.02), curl: [number, number][] = [];
        for (let j = 0; j <= 7; j++) {
          const u = j / 7, a = u * 5.2, rr = r * (1 - 0.65 * u);
          curl.push([cx - q * sg * rr * Math.cos(a), yy + q * rr * Math.sin(a)]);
        }
        if (q < 0) pts.push(...curl.reverse()); else pts.push(...curl);
      }
      for (let j = 1; j < pts.length; j++) f.strip(IRON, pts[j - 1][0], pts[j - 1][1], pts[j][0], pts[j][1], 0.04, PO, true);
    }
  }
  if (k.col) return;
  f.box(WHITE, S0, S1, y, t, 0, DP, 3);
  f.face(SOFFIT, [[S0, y, 0], [S1, y, 0], [S1, y, DP], [S0, y, DP]], 0, -1, 0);
  const b0 = S0 + 0.45, b1 = S1 - 0.6;
  if (lod < 2) {
    f.box(WHITE, b0, b1, yb, y, PO - 0.08, PO + 0.08, 2);
    if (!lod) for (const s of [b0, b1 - 0.16]) f.box(WHITE, s, s + 0.16, yb, y, 0, PO - 0.08, 2);
  }
  const ov = 0.05, rise = 0.24, ins = 0.5, brow = t + rise, g = DP - ins, meet = -(brow - eave) / pitch;
  cover(k, st.roof, [W3(S0 - ov, t, DP + ov), W3(S1 + ov, t, DP + ov), W3(S1 - ins, brow, g), W3(S0 + ins, brow, g)]);
  cover(k, st.roof, [W3(S0 + ins, brow, g), W3(S1 - ins, brow, g), W3(S1 - ins, brow, meet - 0.2), W3(S0 + ins, brow, meet - 0.2)]);
  for (const [e, i] of [[S0 - ov, S0 + ins], [S1 + ov, S1 - ins]]) cover(k, st.roof, [W3(e, t, DP + ov), W3(e, t, 0.3), W3(i, brow, meet - 0.2), W3(i, brow, g)]);
  const gf = g - 0.05, hw = 4.45, a = C - hw, b = C + hw, peak = brow + 0.85, sl = (peak - brow) / hw, back = -(peak - eave) / pitch - 0.3;
  f.face(st.wall, [[a, brow - 0.02, gf], [b, brow - 0.02, gf], [C, peak, gf]], 0, 0, 1);
  for (const d of [-1, 1]) {
    const e = C + d * (hw + 0.25), lo = brow - 0.25 * sl, ro = gf + 0.22;
    cover(k, st.roof, [W3(e, lo, -0.4), W3(e, lo, ro), W3(C, peak + 0.03, ro), W3(C, peak + 0.03, back)]);
    if (lod < 2) {
      f.face(WHITE, [[e, lo - 0.16, ro + 0.01], [C, peak - 0.15, ro + 0.01], [C, peak + 0.04, ro + 0.01], [e, lo + 0.03, ro + 0.01]], 0, 0, 1);
      if (!lod) f.face(SOFFIT, [[e, lo - 0.16, ro], [C, peak - 0.15, ro], [C, peak - 0.15, gf], [e, lo - 0.16, gf]], 0, -1, 0);
    }
  }
  if (lod === 2) return;
  if (!lod) f.rel(WHITE, C - 0.06, C + 0.06, peak - 0.4, peak - 0.1, 0.08, gf);

  const win = (s: number, y0: number, ww: number, h: number, slide: boolean) => {
    const l = s - ww / 2, r = s + ww / 2, y1 = y0 + h;
    cased(k, f, s, y0, ww, h, WHITE, { t: 0.1, cap: 0.12, transom: slide ? -1 : 0 });
    if (slide && !lod) f.quad(WHITE, s - 0.035, s + 0.035, y0, y1, 0.04);
    for (const [p, q] of [[l - 0.56, l - 0.12], [r + 0.12, r + 0.56]]) {
      f.rel(SHUT, p, q, y0 - 0.05, y1 + 0.08, 0.04);
      if (!lod) for (let yy = y0 + 0.08; yy < y1 - 0.05; yy += 0.12) f.quad(SLAT, p + 0.06, q - 0.06, yy, yy + 0.05, 0.05);
    }
  };
  win(2.95, 1.05, 1.5, 1.15, true);
  win(8.95, 0.65, 0.95, 1.55, false);

  const d0 = door.ground + door.rise - B, dl = M - door.w / 2, dr = M + door.w / 2, dt = d0 + door.h;
  f.rel(WHITE, dl - 0.14, dl, d0, dt, 0.14); f.rel(WHITE, dr, dr + 0.14, d0, dt, 0.14); f.rel(WHITE, dl - 0.14, dr + 0.14, dt, Math.min(dt + 0.14, y), 0.14);
  f.quad(RUST, dl, dr, d0, dt, 0.108);
  f.quad(WHITE, dl + 0.12, dr - 0.12, d0 + 1.0, dt - 0.12, 0.112);
  f.glass(dl + 0.16, dr - 0.16, d0 + 1.04, dt - 0.16, 0.118, 0xe8e4dc, 1, 1);
  if (!lod) {
    for (const q of [-0.18, 0.18]) f.quad(S(0xa8481f), M + q - 0.12, M + q + 0.12, d0 + 0.22, d0 + 0.75, 0.115);
    f.rel(S(0xb8b8b4), dr - 0.1, dr - 0.05, d0 + 0.92, d0 + 0.97, 0.05, 0.108);
    for (const s of [0, f.len - 0.12]) f.quad(WHITE, s, s + 0.12, 0.15, lip - 0.2, 0.015);
  }
  f.box(SLAB, S0 + 0.4, S1 - 0.5, gy - 0.4, floor, 0, DP, 1);
  const n = lod ? 1 : 4;
  for (let i = 0; i < n; i++) drapeOn(k, f, SLAB, M - 0.55, M + 0.55, DP - 0.05 + (3.05 * i) / n, DP - 0.05 + (3.05 * (i + 1)) / n, 0.07);
}

export default { id: 'overture:-1602_162', keepCorrections: true, arrange(c, model, reg) { D.prepare(c, model, reg, { noLamp: true }); }, draw: build, collide: build } satisfies Site;
