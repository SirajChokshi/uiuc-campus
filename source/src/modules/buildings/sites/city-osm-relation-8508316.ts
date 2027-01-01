import * as DKIT from './_city-0-kit.ts';
import type { Wall } from './_api.ts';
import { SURF, at, edgeAB, material, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type XZ } from './_api.ts';

const mat = (m: string, c: string): Surf => material(m, c, { s: SURF.plain, c: 0x808080 });
const tone = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });

class F {
  e: Edge; L: number; m: MeshBuf; y0: number; lod: number; k: MassSite; fine: boolean;
  constructor(k: MassSite, a: XZ, b: XZ) { this.k = k; this.fine = k.close; this.e = edgeAB(a, b); this.L = this.e.len; this.m = k.m; this.y0 = k.model.base; this.lod = k.lod; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.y0 + y, o); }
  use(s: Surf) { this.m.paint(s); return this; }
  r(s0: number, s1: number, y0: number, y1: number, d: number) {
    if (s1 - s0 < 0.005 || y1 - y0 < 0.005) return this;
    if (this.lod > 0) { this.m.relief(this.e, s0, s1, this.y0 + y0, this.y0 + y1, d, true); return this; }
    const w = s1 - s0, h = y1 - y0;
    this.q(s0, s1, y0, y1, d);
    if (d < 0.04) return this;
    if (w >= h * 0.8 || d >= 0.2) { this.flat(s0, s1, y1, 0, d); if (y0 > 1) this.flat(s0, s1, y0, 0, d, -1); }
    if (h >= w * 0.8 || d >= 0.2) this.cheek(s0, y0, y1, 0, d, -1).cheek(s1, y0, y1, 0, d, 1);
    return this;
  }
  c(s: number, w: number, y0: number, y1: number, d: number) { return this.r(s - w / 2, s + w / 2, y0, y1, d); }
  b(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) { this.m.ebox(this.e, s0, s1, this.y0 + y0, this.y0 + y1, o0, o1); return this; }
  q(s0: number, s1: number, y0: number, y1: number, o: number) { this.m.wall(this.e, s0, s1, this.y0 + y0, this.y0 + y1, s0, this.y0 + y0, o); return this; }
  poly(pts: [number, number][], o: number) { this.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); return this; }
  x(pts: [number, number][], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.lod > 0 || o1 - o0 < 0.06) return this;
    let cs = 0, cy = 0; for (const [s, y] of pts) { cs += s / pts.length; cy += y / pts.length; }
    for (let i = 0; i < pts.length; i++) {
      const A = pts[i], B = pts[(i + 1) % pts.length], ds = (A[0] + B[0]) / 2 - cs, dy = (A[1] + B[1]) / 2 - cy;
      this.m.faceTo([this.p(A[0], A[1], o0), this.p(B[0], B[1], o0), this.p(B[0], B[1], o1), this.p(A[0], A[1], o1)], this.e.tx * ds, dy, this.e.tz * ds);
    }
    return this;
  }
  disc(s: number, y: number, rx: number, ry: number, o0: number, o1: number, n = 12) {
    n = Math.min(n, this.lod ? 6 : 10);
    const pts: [number, number][] = [];
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; pts.push([s + Math.cos(t) * rx, y + Math.sin(t) * ry]); }
    return this.x(pts, o0, o1);
  }
  mould(s0: number, s1: number, prof: [number, number][], ext0 = 0, ext1 = 0) {
    const e = this.e;
    for (let i = 0; i < prof.length - 1; i++) {
      const [oa, ya] = prof[i], [ob, yb] = prof[i + 1], dout = yb - ya, dup = oa - ob;
      this.m.faceTo([this.p(s0 - ext0 * oa, ya, oa), this.p(s1 + ext1 * oa, ya, oa), this.p(s1 + ext1 * ob, yb, ob), this.p(s0 - ext0 * ob, yb, ob)], e.nx * dout, dup, e.nz * dout);
    }
    if (!ext0) this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    if (!ext1) this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    return this;
  }
  side(s0: number, s1: number, prof: [number, number][]) {
    const e = this.e; let co = 0, cy = 0;
    for (const [o, y] of prof) { co += o / prof.length; cy += y / prof.length; }
    this.m.faceTo(prof.map(([o, y]) => this.p(s0, y, o)), -e.tx, 0, -e.tz);
    this.m.faceTo(prof.map(([o, y]) => this.p(s1, y, o)), e.tx, 0, e.tz);
    for (let i = 0; i < prof.length; i++) {
      const A = prof[i], B = prof[(i + 1) % prof.length];
      if (A[0] <= 0.001 && B[0] <= 0.001) continue;
      const dout = (A[0] + B[0]) / 2 - co;
      this.m.faceTo([this.p(s0, A[1], A[0]), this.p(s1, A[1], A[0]), this.p(s1, B[1], B[0]), this.p(s0, B[1], B[0])], e.nx * dout, (A[1] + B[1]) / 2 - cy, e.nz * dout);
    }
    return this;
  }
  frame(s0: number, s1: number, y0: number, y1: number, t: number, d: number, sill = true) {
    this.r(s0 - t, s0, y0, y1, d).r(s1, s1 + t, y0, y1, d).r(s0 - t, s1 + t, y1, y1 + t, d);
    if (sill) this.r(s0 - t, s1 + t, y0 - t, y0, d);
    return this;
  }
  arch(curve: [number, number][], t: number, o0: number, o1: number, top?: number) {
    const e = this.e;
    for (let i = 0; i < curve.length - 1; i++) {
      const [a, ya] = curve[i], [b, yb] = curve[i + 1], ta = top ?? ya + t, tb = top ?? yb + t;
      this.poly([[a, ya], [b, yb], [b, tb], [a, ta]], o1);
      if (this.lod > 0) continue;
      this.m.faceTo([this.p(a, ya, o0), this.p(b, yb, o0), this.p(b, yb, o1), this.p(a, ya, o1)], e.tx * (ya - yb), -(b - a), e.tz * (ya - yb));
      if (top === undefined) this.m.faceTo([this.p(a, ta, o0), this.p(b, tb, o0), this.p(b, tb, o1), this.p(a, ta, o1)], e.tx * (yb - ya), b - a, e.tz * (yb - ya));
    }
    return this;
  }
  ledge(s0: number, s1: number, y0: number, y1: number, d: number) {
    this.q(s0, s1, y0, y1, d);
    if (this.lod > 0) return this;
    this.m.faceTo([this.p(s0, y1, 0), this.p(s1, y1, 0), this.p(s1, y1, d), this.p(s0, y1, d)], 0, 1, 0);
    this.m.faceTo([this.p(s0, y0, 0), this.p(s1, y0, 0), this.p(s1, y0, d), this.p(s0, y0, d)], 0, -1, 0);
    return this;
  }
  cheek(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) {
    this.m.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * dir, 0, this.e.tz * dir); return this;
  }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, up = 1) {
    this.m.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, up, 0); return this;
  }
  g(s: number, o = 0) { const [x, z] = pt2(this.e, s, o); return this.k.groundY(x, z) - this.y0; }
  text(t: string, s: number, y: number, w: number, h: number, o: number, fg: number, bg: number, serif = false, depth = 0.04, font?: string) {
    if (this.lod > 1) return this;
    this.k.signs.push({ text: t, p: this.p(s, y, o + (this.lod ? 0.06 : 0.03) + depth), nx: this.e.nx, nz: this.e.nz, w, h, fg, bg, serif, lit: false, font,
      bare: { depth, layers: depth && !this.lod ? 3 : 0, markColor: 0xe9e6df, shadow: shade(bg, 0.5) } });
    return this;
  }
  beam(a: [number, number, number], b: [number, number, number], w: number) { this.m.beam(this.p(...a), this.p(...b), w); return this; }
  post(s: number, o: number, y0: number, y1: number, r: number, n = 8) { const [x, z] = pt2(this.e, s, o); this.m.cyl(x, this.y0 + y0, z, r, r, y1 - y0, n, false); return this; }
}

function windows(k: MassSite, f: F): [number, number, number, number][] {
  const out: [number, number, number, number][] = [];
  for (const w of k.detail.walls) {
    if (w.e.nx * f.e.nx + w.e.nz * f.e.nz < 0.95) continue;
    for (const p of w.fit?.panels ?? []) {
      if (!p.win) continue;
      for (let i = 0; i < p.n; i++) for (let r = 0; r < p.rows; r++) {
        const [x, z] = pt2(w.e, p.a + (i + 0.5) * p.bw, 0);
        out.push([(x - f.e.a[0]) * f.e.tx + (z - f.e.a[1]) * f.e.tz, p.win.w, p.base + r * p.win.floorH + p.win.sill - f.y0, p.win.h]);
      }
    }
  }
  return out;
}

const N: [XZ, XZ] = [[-1286.2, -967.9], [-1311.6, -968.1]];
const W: [XZ, XZ] = [[-1311.6, -968.1], [-1320.8, -938.7]];
const S: [XZ, XZ] = [[-1320.8, -938.7], [-1297.7, -931]];
const E: [XZ, XZ] = [[-1297.7, -931], [-1286.2, -967.9]];
const TR = "#dcc6a2";
const TRD = "#a88e6c";
const FACES = [[5, 4.1, 1.55, -0.4, 0], [6, 4.4, 1.62, 0.0, 0], [7, 4.6, 1.7, -1.4, 2.8]];
const DW = 12.42;
const DN = 13.1;
const SIGN = 24.0;
const PITCH = 3.0;
const Y0 = 5.5;
const H = 1.85;
const WW = 1.15;
const BELT = 16.7;
const Y6 = 18.6;
const H6 = 1.75;
const NA = 11.44;
const NZ = 14.44;

const GLYPHS: Record<string, string> = {
  A: '00163640|0242', B: '00063645443303|3342413000', C: '4536160501103041', D: '00062644422000', E: '46060040|0333', F: '460600|0333',
  G: '45361605011030414323', H: '0006|4046|0343', I: '0006', J: '4641301001', K: '0006|4602|1340', L: '060040', M: '0006234640', N: '00064046',
  O: '100105163645413010', P: '00063645443303', Q: '100105163645413010|2240', R: '00063645443303|2340', S: '453616050413334241301001', T: '0646|2620',
  U: '060110304146', V: '062046', W: '0610243046', X: '0046|0640', Y: '062346|2320', Z: '06460040', '&': '40041415253645340311103042', '1': '152620|1030', '8': '100102133342413010|130415163645443313', "'": '0605', '*': '2004264220', '.': '0001', '~': 'x',
};
function paint(f: F, text: string, s0: number, s1: number, y: number, h: number, o: number, t = 0.17, gap = 0.22) {
  const adv = (ch: string) => (ch === ' ' ? 0.6 : ch === 'I' || ch === '.' || ch === "'" ? 0.25 : ch === '*' ? 0.6 : ch === '~' ? 0.5 : 1) + gap;
  let total = -gap; for (const ch of text) total += adv(ch);
  const u = (s1 - s0) / total, w = (h * t) / 2, wx = Math.min(w, u * 0.19);
  let s = s0;
  for (const ch of text) {
    const g = GLYPHS[ch], cw = (adv(ch) - gap) * u;
    if (ch === '~') { const cx = s + cw / 2, cy = y + h / 2, rr = Math.min(cw / 2, h * 0.2); f.poly([[cx - rr, cy], [cx, cy - rr], [cx + rr, cy], [cx, cy + rr]], o); }
    else if (g) for (const line of g.split('|')) {
      const pts: [number, number][] = [];
      for (let i = 0; i < line.length; i += 2) pts.push([s + wx + (+line[i] / 4) * Math.max(0, cw - 2 * wx), y + w + (+line[i + 1] / 6) * (h - 2 * w)]);
      for (let i = 0; i < pts.length - 1; i++) {
        let [ax, ay] = pts[i], [bx, by] = pts[i + 1];
        const L = Math.hypot(bx - ax, by - ay) || 1, dx = (bx - ax) / L, dy = (by - ay) / L, nx = -dy * wx, ny = dx * w;
        ax -= dx * wx * 0.6; ay -= dy * w * 0.6; bx += dx * wx * 0.6; by += dy * w * 0.6;
        f.poly([[ax - nx, ay - ny], [bx - nx, by - ny], [bx + nx, by + ny], [ax + nx, ay + ny]], o);
      }
    }
    s += adv(ch) * u;
  }
}

function wallOf(k: MassSite, f: F, s = f.L / 2) {
  const [x, z] = pt2(f.e, s, 0);
  let best: { w: Wall; d: number } | undefined, gap = 1.5;
  for (const w of k.detail.walls) {
    if (w.e.nx * f.e.nx + w.e.nz * f.e.nz < 0.98) continue;
    const dx = x - w.e.a[0], dz = z - w.e.a[1], u = dx * w.e.tx + dz * w.e.tz, off = Math.abs(dx * w.e.nx + dz * w.e.nz);
    if (u > -0.2 && u < w.e.len + 0.2 && off < gap) { gap = off; best = { w, d: u - s }; }
  }
  return best;
}

function bareDoor(k: MassSite, o: MassSite['doors'][number]) {
  if (k.col || (o.kind !== 'flush' && o.kind !== 'stoop')) return;
  const m = k.m, f = m.f, e = o.wall.e, y = o.ground + o.rise, seat = o.seat ?? 0, a = o.s - o.w / 2, b = o.s + o.w / 2;
  const [cx, cz] = pt2(e, o.s, seat), R = o.w / 2 + 1;
  for (let i = m.ni - 3; i >= 0; i -= 3) {
    const v0 = m.idx[i], q = v0 * 10;
    if (Math.abs(f[q] - cx) > R || Math.abs(f[q + 2] - cz) > R || f[q + 8] !== 0) continue;
    const sf = m.c[v0 * 4 + 3];
    if (sf !== SURF.lamp && sf !== SURF.metal) continue;
    let inside = true;
    for (let j = 0; j < 3 && inside; j++) {
      const v = m.idx[i + j] * 10, dx = f[v] - e.a[0], dz = f[v + 2] - e.a[1];
      const s = dx * e.tx + dz * e.tz, out = dx * e.nx + dz * e.nz - seat, h = f[v + 1] - y;
      inside = s > a - 0.14 && s < b + 0.57 && h > -0.02 && h < o.h + 0.14 && out > -0.02 && out < 0.27;
    }
    if (inside) m.idx[i + 1] = m.idx[i + 2] = v0;
  }
}

const TC = mat('terracotta', TR), TCD = mat('terracotta', TRD), LIME = mat('limestone', '#c8bfae');
const BLK: Surf = { s: SURF.plain, c: 0x1c1d1f }, WOOD: Surf = { s: SURF.plain, c: 0xc4a888 };
const ROWS = [0, 1, 2, 3].map((i) => Y0 + i * PITCH);
const FR = Y6 + H6 + 0.15, CO = FR + 0.75;
const wallSurf = (k: MassSite, f: F): Surf => wallOf(k, f)?.w.style.wall ?? k.detail.style.wall;

function face(k: MassSite, f: F, [n, bay, step, shift, single]: number[], clear: number) {
  const L = f.L, e0 = L / 2 + shift - (bay * n) / 2, e1 = e0 + bay * n, e2 = e1 + single, top = k.top - f.y0;
  const B = wallSurf(k, f);
  if (k.lod === 2) { f.use(TCD).q(0, L, BELT, BELT + 0.45, 0.1).q(0, L, CO, CO + 0.5, 0.15); return; }
  f.use(TC).mould(0, L, [[0, Y0 - 0.4], [0.18, Y0 - 0.32], [0.18, Y0 - 0.08], [0, Y0]], 1, 1);
  f.mould(0, L, [[0, BELT], [0.16, BELT + 0.08], [0.3, BELT + 0.28], [0.3, BELT + 0.45], [0, BELT + 0.52]], 1, 1);
  f.r(0, L, 3.95, 4.08, 0.08).r(e0, e2, ROWS[3] - 0.18, ROWS[3], 0.12);
  f.r(0, L, FR - 0.12, FR, 0.12);
  f.use(tone(B, 1.02)).q(0, L, FR, CO, 0.03);
  f.use(TC).mould(0, L, [[0, CO - 0.05], [0.14, CO], [0.14, CO + 0.16], [0.42, CO + 0.24], [0.42, CO + 0.44], [0, CO + 0.52]], 1, 1);
  if (!k.lod) {
    f.use(TCD).q(0, L, CO + 0.02, CO + 0.16, 0.145);
    f.use(TC);
    for (let s = 0.2; s < L - 0.1; s += 0.4) f.q(s - 0.09, s + 0.09, CO + 0.02, CO + 0.16, 0.155);
  }
  f.use(TC).r(0, L, top - 0.14, top + 0.02, 0.1);
  f.use(B).r(0, e0 - 0.3, Y0, FR - 0.12, 0.1).r(e2 + 0.3, clear ? clear - 0.9 : L, Y0, FR - 0.12, 0.1);
  const piers: number[] = [];
  for (let i = 0; i <= n; i++) piers.push(e0 + i * bay);
  if (single) piers.push(e2);
  for (const e of piers) {
    f.use(tone(B, 1.04)).c(e, 0.7, Y0, FR - 0.12, 0.2);
    f.use(tone(B, 0.82)).q(e - 0.45, e + 0.45, Y0, FR - 0.12, 0.01);
    f.use(TC).q(e - 0.4, e + 0.4, FR, CO, 0.06);
    if (k.lod) continue;
    f.use(tone(B, 0.74)).q(e - 0.15, e + 0.15, Y0 + 0.2, BELT - 0.3, 0.205).q(e - 0.15, e + 0.15, BELT + 0.7, FR - 0.3, 0.205);
    f.use(tone(B, 1.02)).q(e - 0.1, e + 0.1, Y0 + 0.25, BELT - 0.35, 0.21).q(e - 0.1, e + 0.1, BELT + 0.75, FR - 0.35, 0.21);
    f.use(tone(B, 1.05)).c(e, 0.6, CO + 0.5, top + 0.08, 0.08);
    f.use(TC).c(e, 0.84, BELT - 0.2, BELT + 0.05, 0.26);
    const y = FR + 0.08;
    f.use(TCD).q(e - 0.32, e + 0.32, y, y + 0.55, 0.08);
    f.use(TC).poly([[e - 0.2, y + 0.48], [e + 0.2, y + 0.48], [e + 0.17, y + 0.22], [e, y + 0.07], [e - 0.17, y + 0.22]], 0.1);
  }
  for (let i = 0; i < n; i++) {
    const c = e0 + (i + 0.5) * bay, hw = (step + WW) / 2;
    f.use(TCD).disc(c, FR + 0.36, 0.17, 0.17, 0.03, 0.06, 6);
    f.use(TC).q(c - hw - 0.08, c + hw + 0.08, Y6 - 0.14, Y6, 0.04);
    if (k.lod) continue;
    f.use(tone(TC, 1.1));
    for (const d of [-0.5, 0.5]) for (let r = 0; r < 3; r++) {
      const s = c + d * step, y = ROWS[r] + H;
      for (const o of [-0.5, 0.5]) f.q(s + o - 0.06, s + o + 0.06, y + 0.3, y + 0.42, 0.015).q(s + o - 0.06, s + o + 0.06, y + 0.75, y + 0.87, 0.015);
    }
  }
}

const doorOn = (k: MassSite, f: F) => k.doors.find((q) => q.wall.e.nx * f.e.nx + q.wall.e.nz * f.e.nz > 0.95);

function entry(k: MassSite, f: F, half: number) {
  const o = doorOn(k, f);
  if (!o) return;
  bareDoor(k, o);
  const [x, z0] = pt2(o.wall.e, o.s, 0), c = (x - f.e.a[0]) * f.e.tx + (z0 - f.e.a[1]) * f.e.tz;
  const g = o.ground + o.rise - f.y0, hw = o.w / 2, hd = g + o.h, top = Math.max(hd + 0.7, 3.9), a = c - half, z = c + half;
  f.use(WOOD).q(a, z, hd, top, 0.02).q(a, c - hw, g, hd, 0.02).q(c + hw, z, g, hd, 0.02);
  const gl = (p: number, q: number, y0: number, y1: number) => k.pane(f.e, p, q, f.y0 + y0, f.y0 + y1, 0.03, { ...k.detail.style.win, frame: WOOD.c });
  gl(c - hw + 0.05, c + hw - 0.05, hd + 0.2, top - 0.12);
  for (const [p, q] of [[a + 0.15, c - hw - 0.15], [c + hw + 0.15, z - 0.15]]) {
    gl(p, q, g + 0.55, hd - 0.05); gl(p, q, hd + 0.2, top - 0.12);
    f.use(LIME).r(p - 0.15, q + 0.15, g - 0.6, g + 0.5, 0.06);
  }
  f.use(wallSurf(k, f)).r(a - 0.3, a, g - 0.6, top + 0.3, 0.2).r(z, z + 0.3, g - 0.6, top + 0.3, 0.2).r(a, z, top, top + 0.3, 0.2);
  f.use(WOOD);
  for (const s of [a, c - hw - 0.12, c + hw, z - 0.12]) f.r(s, s + 0.12, g, top, 0.08);
  f.r(a, z, hd, hd + 0.16, 0.08).r(a - 0.05, z + 0.05, top - 0.1, top + 0.02, 0.1);
  const A = a - 0.15, Z = z + 0.15, d = 1.5, y1 = top + 0.55, y0 = top + 0.1;
  f.use(BLK).side(A, Z, [[0, y1], [d, y0], [d, y0 - 0.05], [0, y1 - 0.05]]).b(A, Z, y0 - 0.34, y0, d - 0.04, d);
  if (!k.lod) { f.use({ s: SURF.lamp, c: 0xffe2b0 }); for (let i = 0; i < 6; i++) { const s = A + 0.4 + (i * (Z - A - 0.8)) / 5; f.q(s - 0.04, s + 0.04, y0 - 0.4, y0 - 0.34, d - 0.06); } f.use(BLK); }
  for (const [s, dir] of [[A, -1], [Z, 1]] as [number, number][]) {
    const pts = [f.p(s, y1, 0), f.p(s, y0, d), f.p(s, y0 - 0.34, d), f.p(s, y0 - 0.85, 0)];
    f.m.faceTo(pts, f.e.tx * dir, 0, f.e.tz * dir); f.m.faceTo(pts, -f.e.tx * dir, 0, -f.e.tz * dir);
    if (!k.lod) f.beam([s - dir * 0.05, y0 - 0.8, 0], [s - dir * 0.05, y0 - 0.1, d - 0.2], 0.03);
  }
  f.use({ s: SURF.plain, c: 0xe8e4da }).poly([[c - 0.1, y0 - 0.17], [c, y0 - 0.28], [c + 0.1, y0 - 0.17], [c, y0 - 0.06]], d + 0.01);
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const nf = new F(k, ...N), w = new F(k, ...W), s = new F(k, ...S);
  face(k, nf, FACES[0], SIGN); face(k, w, FACES[1], 0); face(k, new F(k, ...E), FACES[2], 0);
  if (k.lod === 2) return;
  entry(k, w, 1.9); entry(k, nf, 1.75);
  DKIT.stoop(k, doorOn(k, w), { width: 3.8, landing: 1.0, rails: 'both', rail: 'iron', railColor: 0x1c1c1c, color: 0x9c978e });
  const [n, bay, , shift] = FACES[0];
  nf.use(BLK);
  for (const i of [3, 4]) nf.c(nf.L / 2 + shift + (i - (n - 1) / 2) * bay, 3.0, 0.3, 1.75, 0.09);
  const base = (f: F, a: number, z: number, h: number) => {
    const g = f.g((a + z) / 2, 0.5);
    f.use(LIME).r(a, z, g - 0.6, g + h, 0.07);
    if (!k.lod) { f.use(tone(LIME, 0.82)); for (let x = a + 1.1; x < z - 0.3; x += 1.2) f.q(x - 0.015, x + 0.015, g, g + h, 0.075); }
  };
  base(nf, 8.7, DN - 2.05, 0.55); base(nf, DN + 2.05, nf.L, 0.55);
  base(w, 0, DW - 2.2, 0.75); base(w, DW + 2.2, w.L, 0.75);

  const L = s.L, top = k.top - s.y0, R = wallSurf(k, s);
  const b0 = Y6 + 1.68, bh = top - 0.15 - b0;
  let seed = 5; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (const [t, a, z] of [['HOTEL', 1.4, NA - 0.4], ['INMAN', NZ + 0.4, L - 1.4]] as [string, number, number][]) {
    const n = k.lod ? 1 : 14, w = (z - a) / n;
    s.use(tone(R, 0.86));
    let lo = Y6 + 1.7;
    for (let i = 0; i < n; i++) {
      const lo2 = Y6 + 1.64 + rnd() * 0.16, x = a + i * w;
      s.poly([[x, lo], [x + w, lo2], [x + w, top - 0.12], [x, top - 0.12]], 0.006);
      lo = lo2;
    }
    s.use(tone(R, 1.28));
    paint(s, t, a + 0.25, z - 0.25, b0 + 0.08, bh - 0.16, 0.014, 0.19, 0.24);
    if (k.lod) continue;
    for (let i = 0; i < 110; i++) {
      const x = a + 0.3 + rnd() * (z - a - 0.6), y = b0 + 0.15 + rnd() * (bh - 0.3), rx = 0.04 + rnd() * 0.1, ry = 0.025 + rnd() * 0.04;
      s.use(tone(R, i % 3 ? 1.08 : 0.98)).poly([[x - rx, y], [x - rx * 0.3, y - ry], [x + rx, y - ry * 0.4], [x + rx * 0.5, y + ry]], 0.024);
    }
  }
  s.use(tone(R, 0.82));
  for (const c of [NZ + 1.6, NZ + 3.1]) for (const y of [...ROWS, Y6]) {
    s.q(c - 0.55, c + 0.55, y, y + 1.6, 0.012);
    if (!k.lod) { s.use(tone(R, 0.95)).q(c - 0.47, c + 0.47, y + 0.06, y + 1.5, 0.02); s.use(tone(R, 0.82)); }
  }
  s.use(tone(R, 0.9));
  for (const c of [5.9, L - 5.9]) ROWS.forEach((y, i) => s.q(c - 0.52, c + 0.52, y + 1.7, ROWS[i + 1] ?? Y6, 0.01));
  s.use(TC);
  for (const [a, z] of [[0, 1.1], [L - 1.1, L]]) s.r(a, z, BELT + 0.1, BELT + 0.45, 0.25).r(a, z, CO + 0.1, CO + 0.5, 0.35);
  s.use(R).b(L - 4.6, L - 3.8, top - 0.2, top + 0.6, -0.35, 0.03);
}
export default { id: 'osm:relation/8508316', style(st) { st.cornice = 0; st.bands = false; }, draw,
  collide(k) { if (k.index === 0) DKIT.stoop(k, doorOn(k, new F(k, ...W)), { width: 3.8, landing: 1.0, rails: 'both', rail: 'iron' }); } } satisfies Site;
