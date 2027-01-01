import { MODE, SURF, at, edgeAB, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (c: number, s: number = SURF.plain): Surf => ({ s, c });

function buried(k: MassSite, x: number, y: number, z: number) {
  for (const q of k.model.masses) {
    if (y >= q.y1 || (!q.grounded && y < q.y0) || x <= q.box.minX || x >= q.box.maxX || z <= q.box.minZ || z >= q.box.maxZ || q.kind === 'porch') continue;
    const r = q.poly[0];
    let inside = false;
    for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > z) !== (r[j][1] > z) && x < ((r[j][0] - r[i][0]) * (z - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) inside = !inside;
    if (inside) return true;
  }
  return false;
}

function stalk(m: MassSite['m'], x: number, z: number, y0: number, y1: number, r0: number, r1: number) {
  const s = m.nv;
  for (let i = 0; i < 3; i++) {
    const a = 0.5 + i * 2.0944, cx = Math.cos(a), cz = -Math.sin(a);
    m.v(x + cx * r0, y0, z + cz * r0, cx, 0, cz, i * 0.3, 0); m.v(x + cx * r1, y1, z + cz * r1, cx, 0, cz, i * 0.3, y1 - y0);
  }
  for (let i = 0; i < 3; i++) { const p = s + i * 2, q = s + ((i + 1) % 3) * 2; m.q(p, q, q + 1, p + 1); }
}

function pen(k: MassSite) {
  const m = k.m, B = k.model.base, lod = k.lod;
  const P = (x: number, y: number, z: number): P3 => [x, B + y, z];
  const box = (f: Surf, x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, open = 0) => {
    m.paint(f);
    if (lod && !k.col) {
      const a = Math.min(x0, x1), b = Math.max(x0, x1), c = Math.min(z0, z1), d = Math.max(z0, z1), lo = B + y0, hi = B + y1;
      if (lod === 1 && Math.max(b - a, d - c) < 0.3) { stalk(m, (a + b) / 2, (c + d) / 2, lo, hi, (b - a) * 0.6, (b - a) * 0.6); return; }
      if (lod === 2 && Math.max(b - a, d - c) < 0.3) { m.faceTo([[a, lo, c], [b, lo, d], [b, hi, d], [a, hi, c]], 1, 0, -1); m.faceTo([[a, lo, c], [b, lo, d], [b, hi, d], [a, hi, c]], -1, 0, 1); return; }
      const mx = (a + b) / 2, my = (lo + hi) / 2, mz = (c + d) / 2, sx = b - a, sz = d - c, sy = hi - lo;
      const put = (q: P3[], nx: number, ny: number, nz: number, w: number, h: number) => {
        if (Math.min(w, h) < (lod === 2 ? 0.2 : 0.1) && Math.max(sx, sy, sz) > 1) return;
        if (buried(k, mx + (nx * sx) / 2 + nx * 0.05, my + (ny * sy) / 2 + ny * 0.05, mz + (nz * sz) / 2 + nz * 0.05)
          && q.every((p) => buried(k, p[0] + nx * 0.05 + (mx - p[0]) * (nx ? 0 : 0.05), p[1] + ny * 0.05 + (my - p[1]) * (ny ? 0 : 0.05), p[2] + nz * 0.05 + (mz - p[2]) * (nz ? 0 : 0.05)))) return;
        m.faceTo(q, nx, ny, nz);
      };
      put([[a, lo, d], [b, lo, d], [b, hi, d], [a, hi, d]], 0, 0, 1, sx, sy); put([[a, lo, c], [b, lo, c], [b, hi, c], [a, hi, c]], 0, 0, -1, sx, sy);
      put([[a, lo, c], [a, lo, d], [a, hi, d], [a, hi, c]], -1, 0, 0, sz, sy); put([[b, lo, c], [b, lo, d], [b, hi, d], [b, hi, c]], 1, 0, 0, sz, sy);
      if (!(open & 2)) put([[a, hi, c], [b, hi, c], [b, hi, d], [a, hi, d]], 0, 1, 0, sx, sz);
      if (!(open & 1) && y0 > 1.5 && Math.min(sx, sz) > 0.4) put([[a, lo, c], [b, lo, c], [b, lo, d], [a, lo, d]], 0, -1, 0, sx, sz);
      return;
    }
    m.box((x0 + x1) / 2, B + y0, (z0 + z1) / 2, Math.abs(x1 - x0), y1 - y0, Math.abs(z1 - z0), 1, 0, open);
  };
  const post = (f: Surf, x: number, z: number, y0: number, y1: number, w: number, open = 3) => box(f, x - w / 2, x + w / 2, y0, y1, z - w / 2, z + w / 2, open);
  const col = (f: Surf, x: number, z: number, y0: number, y1: number, r0: number, r1 = r0) => { if (lod === 1 && !k.col) stalk(m.paint(f), x, z, B + y0, B + y1, r0 * 1.15, r1 * 1.15); else if (lod === 2) box(f, x - r0, x + r0, y0, y1, z - r0, z + r0, 3); else m.paint(f).cyl(x, B + y0, z, r0, r1, y1 - y0, lod ? 5 : 10, false); };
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
    if (k.lod === 2 && o1 - o0 < 0.6) return;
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
    if (k.lod) { quad(trim, a - t, b + t, y - t, y + h + t, o + 0.02); glass(a, b, y, y + h, o + 0.04, fr, cols, rows); return; }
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
    if (k.lod) { quad(sill, a - 0.08, b + 0.08, y - 0.12, y, o + 0.06); return; }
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
    if (k.lod) {
      strip(f, s0, y + h - 0.05, s1, y + h - 0.05, 0.1, o, false);
      const c = Math.max(1, Math.round((s1 - s0) / (gap * 4 * 1.5)));
      for (let i = 0; i < c; i++) { const s = s0 + ((i + 0.5) * (s1 - s0)) / c; strip(f, s, y, s, y + h - 0.1, w * 1.8, o, false); }
      return;
    }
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

const CREAM = S(0xe6dcc0), GOLD = S(0xc9a24a), DECK = S(0x8a857c, SURF.wood), LATT = S(0x5c5a50), CHIM = S(0xd6d0c4, SURF.brick2), SCREEN = S(0x3c3f3c);
const BM = 3.15;

function floorOf(k: MassSite) { const o = k.model.doors?.[0]; return o ? o.ground + o.rise - k.model.base : 0.5; }

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const { box, post, col, ground, lod } = pen(k), st = k.detail.style, WALL = st.wall, RF = st.roof, FL = floorOf(k);
  const win = (f: F, s: number, y = FL + 0.8, w = 0.85, h = 1.8) => {
    f.win(s, y, w, h, CREAM, 0.13, 0, 0xf0eee6);
  };
  const stick = (f: F, y: number, h: number) => {
    const c = f.len / 2;
    win(f, c, y + 0.15, 0.8, 1.45);
    if (lod === 2) return;
    const t = h - 0.85, hw = c * (1 - t / h), o = 0.42, yy = y + h - 0.85;
    const two = !lod;
    f.strip(CREAM, c - hw, yy, c + hw, yy, 0.1, o, two);
    f.strip(CREAM, c, yy, c, y + h, 0.09, o, two);
    for (const d of [-1, 1]) f.strip(CREAM, c, yy, c + d * hw * 0.55, yy + 0.38, 0.08, o, two);
    if (!lod) for (let s = c - hw + 0.15; s < c + hw - 0.1; s += 0.15) f.strip(CREAM, s, yy - 0.16, s, yy, 0.05, o, true);
    for (const [s, d] of [[0.15, 1], [f.len - 0.15, -1]]) if (lod) f.strip(GOLD, s, y - 0.5, s + d * 0.7, y + 0.45, 0.12, 0.08); else f.beam(GOLD, [s, y - 0.5, 0.08], [s + d * 0.7, y + 0.45, 0.08], 0.1);
  };
  const spindle = (x: number, z: number) => {
    if (lod) { post(CREAM, x, z, FL, BM, 0.16); return; }
    post(CREAM, x, z, FL, FL + 0.85, 0.18, 1);
    col(CREAM, x, z, FL + 0.85, BM - 0.45, 0.075, 0.065);
    post(CREAM, x, z, BM - 0.45, BM, 0.16, 2);
    if (!lod) col(GOLD, x, z, FL + 1.5, FL + 1.62, 0.1, 0.1);
  };
  const edge = (f: F, a: number, b: number, gap?: [number, number]) => {
    const runs: [number, number][] = gap ? [[a, gap[0]], [gap[1], b]] : [[a, b]];
    for (const [p, q] of runs) if (q - p > 0.3) f.rail(CREAM, p, q, FL, 0.8, -0.15, 0.16, 0.045);
    if (lod) return;
    f.strip(CREAM, a, BM - 0.32, b, BM - 0.32, 0.06, -0.15, true);
    if (!lod) for (let s = a + 0.12; s < b; s += 0.13) f.strip(CREAM, s, BM - 0.42, s, BM, 0.04, -0.15, true);
    for (const [s, d] of [[a, 1], [b, -1]]) { f.strip(CREAM, s, BM - 0.9, s + d * 0.45, BM - 0.35, 0.08, -0.15, true); if (!lod) f.strip(CREAM, s + d * 0.2, BM - 0.75, s + d * 0.2, BM - 0.35, 0.06, -0.15, true); }
  };
  const deck = (x0: number, x1: number, z0: number, z1: number) => {
    if (lod === 2) { box(LATT, x0, x1, -0.6, FL, z0, z1, 1); return; }
    if (lod) { box(LATT, x0, x1, -0.6, FL, z0, z1, 1); box(GOLD, x0, x1, BM, BM + 0.25, z0, z1, 2); return; }
    box(LATT, x0 + 0.05, x1 - 0.05, -0.6, FL - 0.1, z0 + 0.05, z1 - 0.05, 3);
    box(DECK, x0, x1, FL - 0.1, FL, z0, z1, 1);
    box(GOLD, x0 - 0.05, x1 + 0.05, BM, BM + 0.25, z0 - 0.05, z1 + 0.05, 2);
  };

  const N = frame(k, [1180.8, -332.8], [1176.6, -332.8]);
  stick(N, 4.15, 2.5);
  win(N, 2.1, FL + 0.8, 1.0, 1.85);
  for (const [a, b, c] of [[[1180.8, -332.0], [1180.0, -332.8], [1180.8, -332.8]], [[1177.4, -332.8], [1176.6, -332.0], [1176.6, -332.8]]] as XZ[][]) {
    const f = frame(k, a, b);
    win(f, f.len / 2, FL + 0.8, 0.7, 1.8);
    if (!lod) { post(CREAM, c[0] + (c[0] > 1178 ? -0.1 : 0.1), c[1] + 0.1, 3.0, 3.5, 0.12, 0); col(GOLD, c[0] + (c[0] > 1178 ? -0.1 : 0.1), c[1] + 0.1, 2.85, 3.0, 0.02, 0.08); }
  }
  if (lod < 2) N.rel(CREAM, 0, N.len, 3.45, 3.6, 0.05);

  deck(1173.3, 1176.6, -332.6, -330.3);
  spindle(1173.45, -332.45); spindle(1175.0, -332.45);
  const WP = frame(k, [1176.6, -332.6], [1173.3, -332.6]);
  edge(WP, 0.1, 1.6, [0.1, 1.6]); edge(WP, 1.6, 3.15);
  edge(frame(k, [1173.3, -332.6], [1173.3, -330.3]), 0.15, 2.3);
  frame(k, [1176.6, -330.3], [1173.1, -330.3]).hip(0, 3.5, BM + 0.25, 0.55, 2.5, 1.3, RF);
  win(frame(k, [1176.6, -330.3], [1173.2, -330.3]), 2.4);

  deck(1180.8, 1184.4, -332.6, -330.3);
  deck(1182.6, 1184.4, -330.3, -328.8);
  for (const [x, z] of [[1182.5, -332.45], [1184.25, -332.45], [1184.25, -330.6]]) spindle(x, z);
  const EP = frame(k, [1184.4, -332.6], [1180.8, -332.6]);
  edge(EP, 0.15, 1.9); edge(EP, 1.9, 3.5, [1.9, 3.5]);
  const ES = frame(k, [1184.4, -328.8], [1184.4, -332.6]);
  edge(ES, 0.05, 2.0); edge(ES, 2.0, 3.65);
  frame(k, [1184.6, -328.8], [1180.8, -328.8]).hip(0, 3.8, BM + 0.25, 0.55, 4.0, 1.3, RF);

  const Ef = frame(k, [1184.0, -324.0], [1184.0, -328.8]);
  stick(Ef, 4.15, 2.8);
  const bs = bay(k, Ef, 2.4, 3.4, 0.75, 0.4, 3.4, CREAM);
  if (lod < 2) bay(k, Ef, 2.4, 3.4, 0.75, -0.6, 0.4, st.plinth);
  bs.forEach((g, i) => {
    if (lod === 2) return;
    const n = i === 1 ? 2 : 1;
    for (let j = 0; j < n; j++) {
      const a = (j * g.len) / n + 0.14, b = ((j + 1) * g.len) / n - 0.14;
      g.glass(a, b, FL + 0.75, FL + 2.5, 0.02, 0xf0eee6);
      g.quad(i === 1 ? WALL : S(0x7a3a30), a + 0.05, b - 0.05, FL + 0.2, FL + 0.55, 0.02);
    }
  });
  bayRoof(Ef, 2.4, 3.7, 0.95, 3.4, 0.5, RF);
  if (lod < 2) bayCap(Ef, 2.4, 3.7, 0.95, 3.4, -1, CREAM);

  if (lod < 2) { const q = frame(k, [1182.6, -328.8], [1182.6, -330.3]); q.quad(CREAM, 0.2, 1.3, FL, FL + 2.25, 0.02); q.quad(S(0x8e2f28), 0.3, 1.2, FL, FL + 2.15, 0.03); q.glass(0.4, 1.1, FL + 0.9, FL + 2.05, 0.04, 0x8e2f28, 1, 1); }
  const Rw = frame(k, [1181.8, -318.6], [1181.8, -324.0]);
  win(Rw, 1.2, FL + 0.8, 0.85, 1.6);
  if (lod < 2) { Rw.quad(CREAM, 3.4, 4.6, FL, FL + 2.25, 0.02); Rw.glass(3.6, 4.4, FL + 0.9, FL + 2.05, 0.04, 0x8e2f28, 1, 1); Rw.quad(S(0x8e2f28), 3.52, 4.48, FL, FL + 2.15, 0.03); }
  deck(1181.8, 1183.8, -324.0, -321.0);
  spindle(1183.65, -321.15); spindle(1183.65, -322.5);
  const RP = frame(k, [1183.8, -321.0], [1183.8, -324.0]);
  edge(RP, 0.15, 1.5, [0.15, 1.5]); edge(RP, 1.5, 2.95);
  edge(frame(k, [1181.8, -321.0], [1183.8, -321.0]), 0.05, 1.85);
  RP.steps(DECK, 0.3, 1.35, FL, ground(1184.6, -321.8), 0);
  frame(k, [1181.8, -320.8], [1181.8, -324.0]).hip(0, 3.2, BM + 0.25, 0.45, 2.2, 1.0, RF);

  const dormer = (f: F) => {
    const y = 4.1;
    if (lod) {
      f.quad(WALL, 0, f.len, y - 0.1, y + 1.3, 0.02);
      for (const [s, d] of [[0, -1], [f.len, 1]]) f.face(WALL, [[s, y - 0.1, 0.02], [s, y + 1.3, 0.02], [s, y + 1.3, -1.6]], d, 0, 0);
    } else f.box(WALL, 0, f.len, y - 0.1, y + 1.3, -2.2, 0.02, 1);
    f.gable(0, f.len, y + 1.3, 0.85, -2.6, 0.02, 0.2, RF, WALL, CREAM);
    f.win(f.len / 2, y - 0.2, 0.75, 1.4, CREAM, 0.1, 0.02, 0xf0eee6);
  };
  dormer(frame(k, [1175.8, -330.3], [1174.2, -330.3]));
  dormer(frame(k, [1181.8, -321.6], [1181.8, -323.2]));

  if (lod < 2) box(LATT, 1175.8, 1181.7, -0.6, FL - 0.1, -318.6, -316.2, 3);
  box(SCREEN, 1175.8, 1181.7, lod === 2 ? -0.6 : FL, 2.9, -318.6, -316.2, 3);
  box(CREAM, 1175.7, 1181.8, 2.9, 3.1, -318.6, -316.1, lod === 2 ? 3 : 2);
  frame(k, [1175.5, -318.6], [1182.0, -318.6]).hip(0, 6.5, 3.1, 0.6, 2.7, 1.5, RF);
  if (lod < 2) {
    if (lod) {
      const Sf = frame(k, [1175.8, -316.2], [1181.7, -316.2]);
      for (const x of [1175.87, 1177.8, 1179.7, 1181.63]) Sf.quad(CREAM, x - 1175.87, x - 1175.73, FL, 2.9, 0.03);
      frame(k, [1181.7, -316.2], [1181.7, -318.6]).quad(CREAM, 1.13, 1.27, FL, 2.9, 0.03);
      frame(k, [1175.8, -318.6], [1175.8, -316.2]).quad(CREAM, 1.13, 1.27, FL, 2.9, 0.03);
    } else {
    for (const x of [1175.8, 1177.8, 1179.7, 1181.7]) post(CREAM, x, -316.2, FL, 2.9, 0.14);
    for (const x of [1175.8, 1181.7]) post(CREAM, x, -317.4, FL, 2.9, 0.14);
    }
    box(CREAM, 1175.75, 1181.75, FL - 0.1, FL + 0.3, -318.6, -316.15, 3);
    if (lod) frame(k, [1181.7, -316.2], [1181.7, -318.6]).quad(CREAM, 1.35, 2.2, FL, FL + 2.1, 0.04); else box(CREAM, 1181.68, 1181.76, FL, FL + 2.1, -318.4, -317.55);
  }
  box(CHIM, 1178.9, 1179.6, 6.0, 8.3, -327.6, -326.9, 1);
  if (!lod) box(S(0x8a847a), 1178.83, 1179.67, 8.2, 8.38, -327.67, -326.83);
}

function dressUp(k: MassSite) {
  if (k.lod && !k.col) {
    if (k.lod === 1) for (const d of k.doors) frame(k, d.wall.e.a, d.wall.e.b).steps(DECK, d.s - 0.65, d.s + 0.65, floorOf(k), 0, d.wall.e.a[1] + 332.6);
    return;
  }
  for (const d of k.doors) {
    D.steps(k, d.wall, { s0: d.s - 0.65, s1: d.s + 0.65, top: k.model.base + floorOf(k), out: d.wall.e.a[1] + 332.6 - 0.1, landing: 0.1, rails: 'none', color: DECK });
    D.entrance(k, d, { kind: 'casing', head: 'cornice', color: CREAM });
  }
}

export default {
  id: 'osm:way/904629591',
  keepCorrections: true,
  arrange(c, model, reg) { D.prepare(c, model, reg, { doors: 'none' }); liftDoors(model); },
  draw(k) { draw(k); dressUp(k); },
  collide(k) {
    dressUp(k);
    if (k.index !== 0) return;
    const { box } = pen(k), FL = floorOf(k);
    for (const [a, b, c, d] of [[1173.3, 1176.6, -332.6, -330.3], [1180.8, 1184.4, -332.6, -330.3], [1182.6, 1184.4, -330.3, -328.8], [1181.8, 1183.8, -324.0, -321.0]]) box(DECK, a, b, -0.6, FL, c, d, 1);
    box(DECK, 1175.8, 1181.7, -0.6, 3.0, -318.6, -316.2, 1);
    box(DECK, 1184.0, 1184.75, -0.6, 3.4, -327.9, -324.9, 1);
  },
} satisfies Site;
