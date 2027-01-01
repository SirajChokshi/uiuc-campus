
import { Plan, bare, fitOf, plainWall, profileRoof, type Side } from '../fixes/foellinger-kit.ts';
import { MODE, ROOM, SURF, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Surf, type Win } from './_api.ts';

const S = (c: number, s: number): Surf => ({ c, s });
const STONE = S(0xb8b2a4, SURF.stone);
const CUT = S(0xc4beaf, SURF.dressed);
const CUT2 = S(0xb2ac9e, SURF.dressed);
const HOLLOW = S(0x8f8a7f, SURF.dressed);
const DEEP = S(0x6f6b63, SURF.dressed);
const CAP = S(0x7d796f, SURF.dressed);
const CAP2 = S(0x918c82, SURF.dressed);
const IRON = S(0x1e1f21, SURF.metal);
const SILVER = S(0xb9bcbd, SURF.metal);
const COPPER = S(0x5f8f7c, SURF.copper);
const BRICK = S(0x94503f, SURF.brick);
const KERB = S(0xa9a59c, SURF.concrete);
const PAVE = S(0xa39d93, SURF.concrete);
const SOIL = S(0x4a3d31, SURF.gravel);
const GLOW = S(0xffc98a, SURF.lamp);
const OAK = S(0x9a6a38, SURF.wood);

const C = 208.45, DECK = 4.8, EAVE = 15.2, RIDGE = 17.5;
const PIERS = [-179.95, -175.55, -171.15, -166.75, -162.35];
type V = [number, number];

class Pen {
  b: MeshBuf; e: Edge; base: number; lod: number; gr = 0; close = false;
  constructor(b: MeshBuf, e: Edge, base: number, lod: number) { this.b = b; this.e = e; this.base = base; this.lod = lod; }
  get near() { return this.lod === 0; }
  use(s: Surf) { this.b.paint(s, 0, s.s === SURF.stone ? this.gr : 0); return this; }
  p(u: number, h: number, o = 0): P3 { const e = this.e; return [e.a[0] + e.tx * u + e.nx * o, this.base + h, e.a[1] + e.tz * u + e.nz * o]; }
  f(pts: P3[], du: number, dh: number, dout: number, ao = 1) {
    const e = this.e, n0 = this.b.nv;
    this.b.faceTo(pts, e.tx * du + e.nx * dout, dh, e.tz * du + e.nz * dout);
    if (ao < 1 && this.lod === 0) { const k = 0.5 + 0.5 * ao, F = this.b.f; for (let i = n0; i < this.b.nv; i++) { F[i * 10 + 3] *= k; F[i * 10 + 4] *= k; F[i * 10 + 5] *= k; } }
  }
  front(pts: V[], o: number, ao = 1) { this.f(pts.map(([u, h]) => this.p(u, h, o)), 0, 0, 1, ao); }
  rect(a: number, c: number, h0: number, h1: number, o: number, ao = 1) { if (c - a > 1e-3 && h1 - h0 > 1e-3) this.front([[a, h0], [c, h0], [c, h1], [a, h1]], o, ao); }
  cheek(u: number, h0: number, h1: number, o0: number, o1: number, k: number, ao = 1) { this.f([this.p(u, h0, o0), this.p(u, h0, o1), this.p(u, h1, o1), this.p(u, h1, o0)], k, 0, 0, ao); }
  flat(a: number, c: number, h: number, o0: number, o1: number, k: number, ao = 1) { this.f([this.p(a, h, o0), this.p(c, h, o0), this.p(c, h, o1), this.p(a, h, o1)], 0, k, 0, ao); }
  box(a: number, c: number, h0: number, h1: number, o0: number, o1: number, skip = 0) {
    if (c < a) [a, c] = [c, a];
    this.rect(a, c, h0, h1, o1);
    if (o1 - o0 < 0.07 && this.lod === 1) return;
    if (!(skip & 4)) this.cheek(a, h0, h1, o0, o1, -1);
    if (!(skip & 8)) this.cheek(c, h0, h1, o0, o1, 1);
    if (!(skip & 2)) this.flat(a, c, h1, o0, o1, 1);
    if (!(skip & 1)) this.flat(a, c, h0, o0, o1, -1, 0.7);
    if (skip & 16) this.f([this.p(a, h0, o0), this.p(c, h0, o0), this.p(c, h1, o0), this.p(a, h1, o0)], 0, 0, -1);
  }
  slab(pts: V[], o0: number, o1: number, back = false, sides = true) {
    this.front(pts, o1);
    if (back) this.f(pts.map(([u, h]) => this.p(u, h, o0)), 0, 0, -1);
    if (!sides || o1 - o0 < 1e-3) return;
    let cu = 0, ch = 0;
    for (const [u, h] of pts) { cu += u / pts.length; ch += h / pts.length; }
    pts.forEach(([u, h], i) => {
      const [v, g] = pts[(i + 1) % pts.length];
      this.f([this.p(u, h, o0), this.p(v, g, o0), this.p(v, g, o1), this.p(u, h, o1)], (u + v) / 2 - cu, (h + g) / 2 - ch, 0, 0.8);
    });
  }
  bar(path: V[], w: number, o0: number, o1: number, sides = this.close) {
    const n = path.length, L: V[] = [], R: V[] = [];
    for (let i = 0; i < n; i++) {
      const a = path[Math.max(0, i - 1)], c = path[Math.min(n - 1, i + 1)], l = Math.hypot(c[0] - a[0], c[1] - a[1]) || 1;
      const du = (-(c[1] - a[1]) / l) * w / 2, dh = ((c[0] - a[0]) / l) * w / 2;
      L.push([path[i][0] + du, path[i][1] + dh]); R.push([path[i][0] - du, path[i][1] - dh]);
    }
    for (let i = 0; i + 1 < n; i++) {
      this.front([R[i], R[i + 1], L[i + 1], L[i]], o1);
      if (!sides) continue;
      const du = L[i][0] - path[i][0], dh = L[i][1] - path[i][1];
      this.f([this.p(...L[i], o0), this.p(...L[i + 1], o0), this.p(...L[i + 1], o1), this.p(...L[i], o1)], du, dh, 0, 0.75);
      this.f([this.p(...R[i], o0), this.p(...R[i + 1], o0), this.p(...R[i + 1], o1), this.p(...R[i], o1)], -du, -dh, 0, 0.75);
    }
  }
  run(a: number, c: number, sec: V[], ends = 3, ao: number[] = []) {
    for (let i = 0; i + 1 < sec.length; i++) {
      const [o, h] = sec[i], [q, g] = sec[i + 1];
      this.f([this.p(a, h, o), this.p(c, h, o), this.p(c, g, q), this.p(a, g, q)], 0, o - q, g - h, ao[i] ?? 1);
    }
    if (ends & 1) this.f(sec.map(([o, h]) => this.p(a, h, o)), -1, 0, 0);
    if (ends & 2) this.f(sec.map(([o, h]) => this.p(c, h, o)), 1, 0, 0);
  }
  course(a: number, c: number, h: number, t: number, d: number, ends = 3) {
    if (!this.near) { this.run(a, c, [[0, h], [d, h + t * 0.4], [d, h + t], [0, h + t]], ends); return; }
    this.run(a, c, [[0, h], [d * 0.6, h + t * 0.3], [d, h + t * 0.5], [d, h + t], [0, h + t + d * 0.4]], ends, [0.6, 0.8]);
  }
  coping(a: number, c: number, h: number, t: number, lip = 0.06, ends = 3) {
    this.use(CAP);
    if (!this.near) { this.run(a, c, [[lip, h - 0.12], [lip, h], [-t, h + 0.05]], ends); return; }
    this.run(a, c, [[0, h - 0.16], [lip, h - 0.12], [lip, h], [-t * 0.5, h + 0.07], [-t - lip, h], [-t - lip, h - 0.12], [-t, h - 0.16]], ends, [0.6]);
  }
  pier(a: number, c: number, h0: number, h1: number, d: number, rise: number, back = 0, body = STONE) {
    this.use(body);
    this.rect(a, c, h0, h1, d);
    for (const [u, k] of [[a, -1], [c, 1]]) this.f([this.p(u, h0, back), this.p(u, h0, d), this.p(u, h1, d), this.p(u, h1 + rise, back)], k, 0, 0);
    this.weather(a, c, h1, d, rise, back);
  }
  weather(a: number, c: number, h: number, d: number, rise: number, back = 0) {
    this.use(CAP);
    const l = this.near ? 0.05 : 0, t = 0.12;
    this.f([this.p(a - l, h + t, d + l), this.p(c + l, h + t, d + l), this.p(c + l, h + t + rise, back), this.p(a - l, h + t + rise, back)], 0, 1, 1);
    if (!this.near) return;
    this.rect(a - l, c + l, h, h + t, d + l);
    this.flat(a - l, c + l, h, d, d + l, -1, 0.5);
    for (const [u, k] of [[a - l, -1], [c + l, 1]]) this.f([this.p(u, h, d + l), this.p(u, h + t, d + l), this.p(u, h + t + rise, back), this.p(u, h + rise, back)], k, 0, 0);
  }
  shaft(u: number, w: number, h0: number, h1: number, d: number, rise: number, back = 0, body = STONE) {
    const a = u - w / 2, c = u + w / 2;
    this.use(body);
    this.front([[a, h0], [c, h0], [c, h1], [u, h1 + rise], [a, h1]], d);
    this.cheek(a, h0, h1, back, d, -1); this.cheek(c, h0, h1, back, d, 1);
    this.use(CAP);
    const l = this.near ? 0.05 : 0, t = this.near ? 0.09 : 0.02;
    for (const k of [-1, 1]) {
      const v = u + k * (w / 2 + l);
      this.f([this.p(v, h1 + t * 0.6, d + l), this.p(u, h1 + rise + t, d + l), this.p(u, h1 + rise + t, back), this.p(v, h1 + t * 0.6, back)], k, 1, 0);
      if (this.near) {
        this.front([[v, h1 - 0.04], [u, h1 + rise - 0.02], [u, h1 + rise + t], [v, h1 + t * 0.6]], d + l);
        this.f([this.p(v, h1 - 0.04, back), this.p(v, h1 - 0.04, d + l), this.p(v, h1 + t * 0.6, d + l), this.p(v, h1 + t * 0.6, back)], k, 0, 0);
      }
    }
  }
  boss(u: number, h: number, r: number, o: number, d = r * 0.8) {
    if (!this.close) return;
    const tip = this.p(u, h, o + d), q: V[] = [[u - r, h - r], [u + r, h - r], [u + r, h + r], [u - r, h + r]];
    q.forEach(([x, y], i) => { const [x2, y2] = q[(i + 1) % 4]; this.f([this.p(x, y, o), this.p(x2, y2, o), tip], (x + x2) / 2 - u, (y + y2) / 2 - h, r); });
  }
  shield(u: number, h: number, w: number, o: number) {
    const r = w / 2;
    this.use(CUT).slab([[u - r, h + r], [u - r, h - r * 0.2], [u, h - r * 1.4], [u + r, h - r * 0.2], [u + r, h + r]], o, o + 0.05);
    this.use(HOLLOW).front([[u - r * 0.55, h + r * 0.55], [u - r * 0.55, h - r * 0.1], [u, h - r * 0.8], [u + r * 0.55, h - r * 0.1], [u + r * 0.55, h + r * 0.55]], o + 0.058);
  }
}


class Arch {
  c: number; hw: number; sp: number; rise: number; R: number;
  constructor(c: number, hw: number, sp: number, rise: number) { this.c = c; this.hw = hw; this.sp = sp; this.rise = rise; this.R = (hw * hw + rise * rise) / (2 * hw); }
  get top() { return this.sp + this.rise; }
  at(u: number) { const x = Math.min(this.hw, Math.abs(u - this.c)) + this.R - this.hw; return this.sp + Math.sqrt(Math.max(0, this.R * this.R - x * x)); }
  pt(t: number, d = 0): V {
    const k = t <= 1 ? -1 : 1, s = t <= 1 ? t : 2 - t, R = this.R + d, cx = this.R - this.hw;
    const a = Math.acos(Math.min(1, cx / R)) * s;
    return [this.c + k * (R * Math.cos(a) - cx), this.sp + R * Math.sin(a)];
  }
  path(n: number, d = 0, foot?: number): V[] {
    const out: V[] = [];
    if (foot !== undefined) out.push([this.c - this.hw - d, foot]);
    for (let i = 0; i <= 2 * n; i++) out.push(this.pt(i / n, d));
    if (foot !== undefined) out.push([this.c + this.hw + d, foot]);
    return out;
  }
}

function sweep(P: Pen, A: Arch, n: number, sec: V[], foot?: number, ao: number[] = []) {
  const rings = sec.map(([d]) => A.path(n, d, foot));
  for (let j = 0; j + 1 < sec.length; j++) {
    const dd = sec[j + 1][0] - sec[j][0], dout = sec[j + 1][1] - sec[j][1];
    for (let i = 0; i + 1 < rings[j].length; i++) {
      const a = rings[j][i], c = rings[j][i + 1], g = rings[j + 1][i + 1], e = rings[j + 1][i];
      const ou = -(c[1] - a[1]), oh = c[0] - a[0], l = Math.hypot(ou, oh) || 1;
      P.f([P.p(a[0], a[1], sec[j][1]), P.p(c[0], c[1], sec[j][1]), P.p(g[0], g[1], sec[j + 1][1]), P.p(e[0], e[1], sec[j + 1][1])], (-ou / l) * dout, (-oh / l) * dout, dd, ao[j] ?? 1);
    }
  }
}

function spandrel(P: Pen, A: Arch, n: number, d: number, top: number, o: number, wide = A.hw + d) {
  for (const k of [-1, 1]) {
    const pts: V[] = [];
    for (let i = 0; i <= n; i++) pts.push(A.pt(k < 0 ? i / n : 2 - i / n, d));
    const corner: V = [A.c + k * wide, top];
    if (wide > A.hw + d + 1e-3) P.front([corner, [corner[0], A.sp], pts[0]], o);
    for (let i = 0; i < n; i++) P.front([corner, pts[i], pts[i + 1]], o);
    if (top > pts[n][1] + 1e-3) P.front([corner, pts[n], [A.c, top]], o);
  }
}

function head(P: Pen, a: number, c: number, sp: number, top: number, o0: number, o1: number, rise = (c - a) * 0.55) {
  const m = (a + c) / 2, hw = (c - a) / 2;
  if (!P.close) {
    P.front([[a, sp], [m, sp + rise], [a, top]], o1); P.front([[c, sp], [m, sp + rise], [c, top]], o1);
    if (top > sp + rise) { P.front([[a, top], [m, sp + rise], [c, top]], o1); }
    return;
  }
  for (const k of [-1, 1]) {
    const X = (s: number, y: number): V => [m + k * hw * s, sp + rise * y];
    const line = [X(1, 0), X(0.86, 0.38), X(0.62, 0.42), X(0.5, 0.72), X(0, 1)];
    const corner: V = [m + k * hw, top];
    for (let i = 0; i < 4; i++) {
      P.front([corner, line[i], line[i + 1]], o1);
      const [p, q] = [line[i], line[i + 1]];
      P.f([P.p(...p, o0), P.p(...q, o0), P.p(...q, o1), P.p(...p, o1)], -k * 0.5, -1, 0, 0.6);
    }
    if (top > sp + rise + 1e-3) P.front([corner, line[4], [m, top]], o1);
  }
}


interface Glass { id: number; bw: number; fh: number; pad: number; wall: Surf }
const PADG = 0.04;
function glass(f: Plan, w: number, h: number, cols: number, rows: number, o: Partial<Win> = {}): Glass {
  const g = f.glazed(f.m.detail![0].style.win, CUT, w, h, {
    mode: MODE.curtain, recess: 0.03, cols, rows, trim: 0x8f8a7f, trimBits: 0, frame: 0x55565a, frameW: 0.04,
    lit: 1.3, room: ROOM.hall, glass: 0x2a2c36, lift: -2, base: f.m.base, seed: 8, ...o,
  }, PADG, PADG);
  return { id: g.id, bw: g.bw, fh: g.win.floorH, pad: PADG, wall: CUT };
}
function distant(f: Plan, w: number, h: number, padX: number, padY: number, mode: number, cols: number, rows: number, tint = 0x3a4150) {
  const g = f.glazed(f.m.detail![0].style.win, STONE, w, h, { mode, recess: 0.3, cols, rows, frame: CUT.c, frameW: 0.14, lit: 1.3, room: ROOM.hall, glass: tint, seed: 8, base: f.m.base }, padX, padY);
  return (P: Pen, a: number, y: number) => { P.b.paint(STONE, g.id, g.bw).wall(P.e, a, a + g.bw, P.base + y, P.base + y + g.win.floorH, 0, 0, 0); };
}
function pane(P: Pen, G: Glass, a: number, h: number, o: number, k = 0) {
  P.b.paint(G.wall, G.id, G.bw).wall(P.e, a - G.pad, a - G.pad + G.bw, P.base + h - G.pad, P.base + h - G.pad + G.fh, k * G.bw, 0, o);
}
function cutOut(F: Side, a: number, c: number, h0: number, h1: number) { fitOf(F.w).cuts.push({ s0: a, s1: c, y0: F.y(h0), y1: F.y(h1) }); }


function tracery(f: Plan, F: Side, c: number, hw: number, sill: number, sp: number, rise: number, n: number, d: number, great: boolean) {
  const A = new Arch(c, hw, sp, rise), m = great ? 0.62 : 0.3, top = A.top + m + 0.02, each = (2 * hw) / n;
  const lights = great ? sp - 0.15 : sp - 0.1, transom = great ? sill + 1.55 : 0;
  cutOut(F, c - hw - m, c + hw + m, sill, top);
  const G = glass(f, 2 * hw, A.top - sill, n * 3, Math.round((A.top - sill) / 0.42), { glass: great ? 0x2c2a36 : 0x2a2c36 });
  const far = distant(f, 2 * hw, top - sill - 2 * m, m, m, MODE.pointed, n, great ? 4 : 3);
  return (P: Pen) => {
    const a = c - hw, z = c + hw, g = -d;
    if (P.lod > 1) { far(P, a - m, sill); return; }
    pane(P, G, a, sill, g);
    const N = P.near ? (great ? 8 : 5) : 2;
    P.use(STONE);
    spandrel(P, A, N, m, top, 0);
    P.use(CUT);
    if (P.near) {
      const sec: V[] = great
        ? [[0, g], [0, g + 0.22], [0.08, g + 0.3], [0.12, g + 0.3], [0.16, g + 0.36], [0.4, g + 0.5], [0.44, g + 0.62], [0.5, g + 0.62], [0.56, -0.04], [m, 0]]
        : [[0, g], [0, g + 0.18], [0.1, g + 0.28], [0.22, -0.08], [m, 0]];
      sweep(P, A, N, sec, sill, great ? [0.5, 0.75, 1, 0.7, 0.8, 0.8, 1, 0.9, 1] : [0.5, 0.75, 0.85, 1]);
    } else sweep(P, A, N, [[0, g], [m, 0]], sill);
    P.f([P.p(a - m, sill, 0), P.p(z + m, sill, 0), P.p(z + m, sill + 0.14, g), P.p(a - m, sill + 0.14, g)], 0, 1, 0.3);
    P.use(CAP2);
    if (P.near) P.run(a - m - 0.05, z + m + 0.05, [[0, sill - 0.2], [0.12, sill - 0.1], [0.12, sill - 0.02], [0, sill + 0.02]]);
    else P.rect(a - m, z + m, sill - 0.2, sill, 0.03);
    P.use(CUT2);
    if (P.near) sweep(P, A, N, [[m - 0.02, 0], [m + 0.02, 0.1], [m + 0.12, 0.1], [m + 0.16, 0]], great ? sp - 0.5 : sp - 0.3, [0.6]);
    else if (great) sweep(P, A, N, [[m, 0.06], [m + 0.14, 0.06]], sp - 0.5);

    const t = great ? 0.15 : 0.12, o1 = g + (P.near ? 0.14 : 0.05), o2 = g + (P.near ? 0.1 : 0.04);
    P.use(CUT);
    for (let i = 1; i < n; i++) {
      const u = a + i * each, w = great && (i === 2 || i === 3) ? t * 1.3 : t;
      P.box(u - w / 2, u + w / 2, sill, A.at(u) + 0.1, g, o1, 3);
    }
    if (great) P.box(a, z, transom, transom + 0.13, g, o1 + 0.03, 12);
    for (let i = 0; i < n; i++) {
      const l = a + i * each + (i ? t / 2 : 0), r = a + (i + 1) * each - (i < n - 1 ? t / 2 : 0), mid = (l + r) / 2;
      const lift = great && i === 2 ? -0.25 : 0, s0 = lights + lift, cap = s0 + (r - l) * 0.55 + 0.08;
      if (great) head(P, l, r, transom - (r - l) * 0.55 - 0.06, transom, g, o2);
      head(P, l, r, s0, cap, g, o2);
      const hi = A.at(mid) + 0.05;
      if (hi - cap < 0.3) { P.rect(l, r, cap, Math.max(A.at(l), A.at(r)) + 0.1, o2); continue; }
      if (P.near || great) P.box(mid - 0.045, mid + 0.045, cap, hi, g, o2, 3);
      if (P.near) for (const [p, q] of [[l, mid - 0.045], [mid + 0.045, r]]) {
        const up = Math.min(A.at(p), A.at(q)) - 0.05, w = q - p;
        if (up - cap > w * 2.6) head(P, p, q, cap + (up - cap) * 0.42, cap + (up - cap) * 0.42 + w * 0.55 + 0.1, g, o2 - 0.02);
        if (up - cap > w) {
          head(P, p, q, up - w * 0.55, up, g, o2 - 0.02);
          P.front([[p, up], [q, up], [q, A.at(q) + 0.08], [p, A.at(p) + 0.08]], o2 - 0.02);
        }
      }
    }
    const sw = each * 2, sub = great ? 2.05 : 1.75;
    for (const k of [-1, 1]) {
      const B = new Arch(c + k * (hw - sw / 2), sw / 2, sp - 0.05, sub);
      const path: V[] = [];
      const M = P.near ? 5 : 2;
      for (let i = 0; i <= 2 * M; i++) { const q = B.pt(i / (2 * M)); path.push([q[0], Math.min(q[1], A.at(q[0]))]); }
      P.bar(path, t * 0.95, g, o1 + 0.015);
    }
    if (great && P.close) {
      P.use(CUT2);
      for (let i = 0; i < 11; i++) { const [u, h] = A.pt(0.08 + (i / 10) * 1.84, 0.28); P.boss(u, h, 0.12, g + 0.4, 0.16); }
      P.use(CUT);
      for (const k of [-1, 1]) {
        const u = c + k * (hw + 0.28);
        P.box(u - 0.16, u + 0.16, sp - 0.45, sp - 0.1, g + 0.3, g + 0.62);
        P.box(u - 0.12, u + 0.12, sp - 0.1, sp + 0.15, g + 0.3, g + 0.56, 1);
      }
      P.use(HOLLOW);
      for (let i = 0; i < 22; i++) { const [u, h] = A.pt((i + 0.5) / 11, m + 0.07); P.front([[u - 0.04, h], [u, h - 0.05], [u + 0.04, h], [u, h + 0.05]], 0.11); }
    }
    if (great) {
      P.use(CUT).run(a - m, z + m, [[0, sill - 0.55], [0.1, sill - 0.45], [0.1, sill - 0.3], [0, sill - 0.25]]);
    } else if (P.near) {
      P.use(HOLLOW).rect(a, z, sill - 0.95, sill - 0.3, 0.015);
      P.use(CUT);
      for (let i = 0; i <= n; i++) { const u = a + i * each; P.box(u - 0.06, u + 0.06, sill - 0.95, sill - 0.3, 0, 0.06, 3); }
      for (let i = 0; i < n; i++) head(P, a + i * each + 0.06, a + (i + 1) * each - 0.06, sill - 0.62, sill - 0.3, 0.015, 0.05, 0.28);
      P.box(a - 0.06, z + 0.06, sill - 1.05, sill - 0.95, 0, 0.07);
    }
  };
}

function lancets(f: Plan, F: Side, c: number, sill: number, G: Glass, w = 1.3, h = 1.7) {
  const a = c - w / 2, z = c + w / 2, d = 0.25, m = 0.12;
  cutOut(F, a - m, z + m, sill, sill + h + m);
  const far = distant(f, w, h - m, m, m, MODE.punched, 2, 3);
  return (P: Pen) => {
    if (P.lod > 1) { far(P, a - m, sill); return; }
    pane(P, G, a, sill, -d);
    P.use(CUT);
    const g = -d;
    P.f([P.p(a - m, sill, 0), P.p(a, sill, g), P.p(a, sill + h, g), P.p(a - m, sill + h + m, 0)], 1, 0, 0.4, 0.7);
    P.f([P.p(z + m, sill, 0), P.p(z, sill, g), P.p(z, sill + h, g), P.p(z + m, sill + h + m, 0)], -1, 0, 0.4, 0.7);
    P.f([P.p(a - m, sill + h + m, 0), P.p(z + m, sill + h + m, 0), P.p(z, sill + h, g), P.p(a, sill + h, g)], 0, -1, 0.4, 0.5);
    P.f([P.p(a - m, sill, 0), P.p(z + m, sill, 0), P.p(z, sill + 0.06, g), P.p(a, sill + 0.06, g)], 0, 1, 0.3);
    const o1 = g + 0.1;
    P.box(c - 0.07, c + 0.07, sill, sill + h, g, o1, 3);
    head(P, a, c - 0.07, sill + h - 0.5, sill + h, g, o1 - 0.02, 0.42);
    head(P, c + 0.07, z, sill + h - 0.5, sill + h, g, o1 - 0.02, 0.42);
    if (P.near) P.use(CAP2).run(a - m - 0.08, z + m + 0.08, [[0, sill - 0.16], [0.1, sill - 0.08], [0.1, sill], [0, sill + 0.03]]);
  };
}

function rose(f: Plan, F: Side, c: number, h: number, r: number) {
  const G = glass(f, 2 * r, 2 * r, 6, 6, { glass: 0x3b3f78, frame: 0x55525e });
  const R = r + 0.2;
  cutOut(F, c - R, c + R, h - R, h + R);
  const far = distant(f, 2 * r, 2 * r, 0.2, 0.2, MODE.round, 3, 3, 0x3b3f78);
  return (P: Pen) => {
    if (P.lod > 1) { far(P, c - R, h - R); return; }
    const n = P.near ? 24 : 8, g = -0.3;
    pane(P, G, c - r, h - r, g);
    const at = (i: number, q: number): V => [c + q * Math.cos((i / n) * 2 * Math.PI), h + q * Math.sin((i / n) * 2 * Math.PI)];
    const sq = (i: number): V => { const [x, y] = at(i, 1), k = R / Math.max(Math.abs(x - c), Math.abs(y - h)); return [c + (x - c) * k, h + (y - h) * k]; };
    for (let i = 0; i < n; i++) {
      P.use(STONE).front([at(i, R), sq(i), sq(i + 1), at(i + 1, R)], 0);
      const mid = at(i + 0.5, 1);
      P.use(CUT).f([P.p(...at(i, R), 0), P.p(...at(i + 1, R), 0), P.p(...at(i + 1, r), g), P.p(...at(i, r), g)], c - mid[0], h - mid[1], 0.5, 0.7);
    }
    P.use(CUT);
    const ring = (q: number) => Array.from({ length: n + 1 }, (_, i) => at(i, q));
    P.bar(ring(r * 0.3), 0.1, g, g + 0.1);
    for (let i = 0; i < 8; i++) P.bar([at((i / 8) * n, r * 0.3), at((i / 8) * n, r)], 0.09, g, g + 0.09);
    if (P.near) for (let i = 0; i < 8; i++) {
      const [x, y] = at(((i + 0.5) / 8) * n, r * 0.7);
      P.bar(Array.from({ length: 9 }, (_, j): V => [x + 0.2 * Math.cos((j / 8) * 6.2832), y + 0.2 * Math.sin((j / 8) * 6.2832)]), 0.06, g, g + 0.08, false);
    }
  };
}


function blind(P: Pen, c: number, w: number, h0: number, h1: number, n = 2, o = 0) {
  if (P.lod > 1) return;
  const a = c - w / 2, z = c + w / 2;
  P.use(HOLLOW).rect(a, z, h0, h1, o + 0.015, 0.7);
  if (!P.near) return;
  P.use(CUT);
  const each = w / n;
  for (let i = 0; i <= n; i++) { const u = a + i * each; P.box(u - 0.05, u + 0.05, h0, h1, o, o + 0.07, 3); }
  for (let i = 0; i < n; i++) {
    const l = a + i * each + 0.05, r = a + (i + 1) * each - 0.05, rise = (r - l) * 0.9;
    head(P, l, r, h1 - rise - 0.05, h1, o + 0.015, o + 0.06, rise);
    if (h1 - h0 > 1.8) { const mid = h0 + (h1 - h0) * 0.55; head(P, l, r, mid - rise, mid + 0.08, o + 0.015, o + 0.055, rise); }
  }
  P.use(CAP2).box(a - 0.1, z + 0.1, h0 - 0.1, h0, o, o + 0.1);
}

function cross(P: Pen, c: number, h: number, s: number, o: number) {
  const w = 0.11 * s, t = 0.1 * s, arm = h + 1.05 * s;
  P.use(CUT);
  if (P.lod < 2) P.box(c - 0.22 * s, c + 0.22 * s, h - 0.2, h + 0.2 * s, o - 0.2 * s, o + 0.2 * s, 17);
  P.box(c - w, c + w, P.lod < 2 ? h + 0.2 * s : h - 0.2, h + 1.6 * s, o - t, o + t, 17);
  P.box(c - 0.52 * s, c + 0.52 * s, arm - w, arm + w, o - t * 0.9, o + t * 0.9, 16);
  if (!P.near) return;
  for (const [u, y] of [[c - 0.52 * s, arm], [c + 0.52 * s, arm], [c, h + 1.6 * s]]) {
    const r = 0.17 * s;
    P.slab([[u - r, y], [u, y - r], [u + r, y], [u, y + r]], o - t * 1.1, o + t * 1.1, true);
  }
}

function rake(P: Pen, a: number, c: number, z: number, foot: number, peak: number, up: number, o0: number, o1: number, merlons = 0, tall = 0.45) {
  const H = (u: number) => foot + (peak - foot) * (1 - Math.abs(u - c) / (u < c ? c - a : z - a));
  const seg = (p: number, q: number, lo: number, hi: number, s: Surf, lip = 0) => {
    P.use(s);
    const A: V = [p, H(p) + lo], B: V = [q, H(q) + lo], D: V = [p, H(p) + hi], E: V = [q, H(q) + hi];
    if (P.lod > 1) { P.front([A, B, E, D], o1); P.f([P.p(...A, o0), P.p(...B, o0), P.p(...E, o0), P.p(...D, o0)], 0, 0, -1); return; }
    P.slab([A, B, E, D], o0 - lip, o1 + lip, true);
  };
  for (const [p, q] of [[a, c], [c, z]]) {
    seg(p, q, -0.3, up, STONE);
    if (P.lod < 2) seg(p, q, up, up + 0.14, CAP, 0.05);
  }
  if (merlons && P.lod < 2) {
    const span = (c - a) / (merlons + 0.5);
    for (const k of [-1, 1]) for (let i = 0; i < merlons; i++) {
      const u = c + k * span * (i + 1), w = span * 0.28;
      const lo = H(u) + up;
      if (!P.near) { P.use(STONE).box(u - w, u + w, lo - 0.2, lo + tall + 0.1, o0, o1, 17); continue; }
      P.use(STONE).box(u - w, u + w, lo - 0.2, lo + tall, o0, o1, 19);
      P.use(CAP).box(u - w - 0.04, u + w + 0.04, lo + tall, lo + tall + 0.12, o0 - 0.04, o1 + 0.04, 16);
    }
  }
  return H;
}

function lantern(P: Pen, u: number, h: number, o: number) {
  if (P.lod > 1) return;
  const [x, y, z] = P.p(u, h, o + 0.3), b = P.b;
  P.use(IRON);
  if (!P.near) { P.box(u - 0.12, u + 0.12, h, h + 0.6, o + 0.18, o + 0.42); P.use(GLOW).rect(u - 0.08, u + 0.08, h + 0.1, h + 0.5, o + 0.43); return; }
  b.cyl(x, y, z, 0.1, 0.14, 0.08, 6);
  b.cyl(x, y + 0.55, z, 0.18, 0.06, 0.16, 6);
  b.cyl(x, y + 0.5, z, 0.17, 0.17, 0.05, 6);
  b.cyl(x, y + 0.71, z, 0.04, 0.01, 0.14, 6);
  P.use(GLOW); b.cyl(x, y + 0.08, z, 0.1, 0.14, 0.42, 6, false);
  P.use(IRON);
  for (let i = 0; i < 6; i++) { const an = (i / 6) * 6.2832, cx = Math.cos(an), cz = Math.sin(an); b.beam([x + cx * 0.11, y + 0.08, z + cz * 0.11], [x + cx * 0.15, y + 0.5, z + cz * 0.15], 0.025); }
  P.box(u - 0.07, u + 0.07, h - 0.45, h - 0.25, o, o + 0.04);
  b.beam(P.p(u, h - 0.35, o), P.p(u, h - 0.35, o + 0.3), 0.04);
  b.beam(P.p(u, h - 0.37, o + 0.3), P.p(u, h + 0.02, o + 0.3), 0.04);
  b.beam(P.p(u, h + 0.3, o), P.p(u, h + 0.3, o + 0.18), 0.035);
}

function downspout(P: Pen, u: number, h0: number, h1: number) {
  if (P.lod > 1) return;
  P.use(COPPER);
  const [x, y, z] = P.p(u, h0, 0.12);
  if (!P.near) { P.rect(u - 0.06, u + 0.06, h0, h1, 0.15); return; }
  P.b.cyl(x, y, z, 0.06, 0.06, h1 - h0 - 0.3, 8, false);
  P.b.cyl(x, P.base + h1 - 0.45, z, 0.07, 0.17, 0.2, 8, false);
  P.box(u - 0.2, u + 0.2, h1 - 0.25, h1, 0, 0.3);
  P.use(S(0x4c7566, SURF.copper));
  for (let h = h0 + 1; h < h1 - 0.6; h += 1.4) P.box(u - 0.08, u + 0.08, h, h + 0.06, 0, 0.2);
}


type Job = (P: Pen) => void;
interface Built { jobs: Map<number, { e: Edge; job: Job; signs?: (k: MassSite, P: Pen) => void }[]>; solids: { i: number; e: Edge; job: Job }[] }
const built = new WeakMap<Model, Built>();

function arrange(f: Plan): Built {
  const B: Built = { jobs: new Map(), solids: [] }, base = f.m.base;
  const on = (i: number, F: { e: Edge }, job: Job, signs?: (k: MassSite, P: Pen) => void) => { const l = B.jobs.get(i) ?? []; l.push({ e: F.e, job, signs }); B.jobs.set(i, l); };
  const solid = (i: number, F: { e: Edge }, job: Job) => B.solids.push({ i, e: F.e, job });
  const ground = (F: { e: Edge }, u: number, o: number) => f.city.groundY(F.e.a[0] + F.e.tx * u + F.e.nx * o, F.e.a[1] + F.e.tz * u + F.e.nz * o) - base;
  const wall = (part: number, dir: 'N' | 'E' | 'S' | 'W', t?: number) => { const w = f.wall(part, dir, t); if (!w) throw new Error(`no ${dir} wall on part ${part}`); return w; };

  const small = glass(f, 1.3, 1.7, 4, 5);

  const nave = f.mass(1);
  profileRoof(f, nave.i, 1, [[C - 5.2, EAVE], [C, RIDGE], [C + 5.2, EAVE]]);
  for (const dir of ['N', 'S'] as const) {
    const F = wall(1, dir), north = dir === 'N';
    for (let i = 0; i < 4; i++) on(F.i, F, tracery(f, F, F.s((PIERS[i] + PIERS[i + 1]) / 2), 1.35, 6.7, 11.75, 1.85, 4, 0.45, false));
    const [a, z] = F.span(north ? -178.9 : -180.4, -161.8);
    on(F.i, F, (P) => {
      for (const x of PIERS) {
        if (north && x < -179) continue;
        const u = Math.min(F.e.len - 0.6, Math.max(0.6, F.s(x)));
        if (P.lod > 1) { P.use(STONE).box(u - 0.5, u + 0.5, DECK, 13.6, 0, 0.9, 3); continue; }
        P.pier(u - 0.45, u + 0.45, 10.6, 13.6, 0.7, 0.55);
        if (P.near) {
          P.use(STONE).box(u - 0.55, u + 0.55, DECK, 10.9, 0, 0.85, 3);
          P.weather(u - 0.55, u + 0.55, 10.9, 0.85, 0.3, 0.6);
          for (const k of [-1, 1]) P.shaft(u + k * 0.36, 0.46, DECK, 10.8, 1.2, 0.4, 0.8);
          P.use(HOLLOW).rect(u - 0.13, u + 0.13, DECK, 10.9, 0.86, 0.6);
          P.use(HOLLOW).rect(u - 0.08, u + 0.08, 11.3, 13.4, 0.71, 0.7);
          for (const k of [-1, 1]) { P.use(CUT).box(u + k * 0.3 - 0.1, u + k * 0.3 + 0.1, 11.0, 13.5, 0.7, 0.8, 3); }
        } else P.pier(u - 0.55, u + 0.55, DECK, 10.9, 1.15, 0.5);
      }
      if (P.lod > 1) { P.use(STONE).box(a, z, EAVE, EAVE + 0.95, -0.4, 0.04, 31); return; }
      P.use(STONE).box(a, z, EAVE, EAVE + 0.85, -0.4, 0.04, 19);
      P.coping(a, z, EAVE + 0.95, 0.45);
      P.use(CUT).course(a, z, 14.55, 0.3, 0.22);
      if (P.near) {
        P.use(CUT2);
        for (let u = a + 0.4; u < z - 0.2; u += 0.75) P.run(u - 0.08, u + 0.08, [[0, 14.25], [0.14, 14.45], [0.16, 14.62], [0, 14.62]]);
      }
      for (const x of PIERS) {
        if (north && x < -179) continue;
        const u = Math.min(z - 0.6, Math.max(a + 0.6, F.s(x)));
        if (!P.near) { P.use(STONE).box(u - 0.6, u + 0.6, EAVE + 0.9, EAVE + 1.4, -0.4, 0.08, 17); continue; }
        P.use(STONE).box(u - 0.6, u + 0.6, EAVE + 0.9, EAVE + 1.3, -0.4, 0.08, 19);
        P.coping(u - 0.65, u + 0.65, EAVE + 1.4, 0.5);
        if (P.near) P.use(CUT).box(u - 0.12, u + 0.12, 14.4, EAVE + 1.25, 0, 0.26);
      }
    });
  }
  {
    const F = wall(1, 'E'), c = F.s(C), L = F.e.len;
    on(F.i, F, tracery(f, F, c, 2.05, 6.8, 11.7, 2.7, 5, 0.75, true));
    on(F.i, F, (P) => {
      const H = rake(P, 0, c, L, EAVE, RIDGE, 0.55, -0.4, 0.03, 4, 0.5);
      cross(P, c, H(c) + 0.6, 1.05, -0.18);
      if (P.lod > 1) return;
      P.use(CUT);
      const line: V[] = [[c - 3, H(c - 3) - 0.25], [c, H(c) - 0.25], [c + 3, H(c + 3) - 0.25]];
      P.bar(line, 0.22, 0, 0.16);
      if (P.near) {
        P.use(HOLLOW).bar(line.map(([u, h]): V => [u, h - 0.28]), 0.22, 0, 0.02, false);
        P.use(CUT2);
        for (let i = -6; i <= 6; i++) { const u = c + i * 0.45; P.boss(u, H(u) - 0.28, 0.09, 0.02, 0.1); }
        for (let i = -5; i <= 5; i++) { const u = c + i * 0.5; P.use(DEEP).front([[u - 0.14, H(u - 0.14) + 0.02], [u + 0.14, H(u + 0.14) + 0.02], [u + 0.14, H(u + 0.14) + 0.3], [u, H(u) + 0.42], [u - 0.14, H(u - 0.14) + 0.3]], 0.045); }
      }
    });
    const W = wall(1, 'W'), w = W.s(C);
    on(W.i, W, (P) => { rake(P, 0, w, W.e.len, EAVE, RIDGE, 0.3, -0.35, 0.03); });
  }

  const sanc = f.mass(2);
  profileRoof(f, sanc.i, 1, [[C - 5, 12.8], [C, 15], [C + 5, 12.8]]);
  for (const dir of ['N', 'S'] as const) {
    const F = wall(2, dir), u = F.s(-184.4);
    on(F.i, F, (P) => {
      if (P.lod > 1) { P.use(STONE).box(0, F.e.len, 12.8, 13.6, -0.4, 0.04, 31); return; }
      P.use(STONE).box(0, F.e.len, 12.8, 13.5, -0.4, 0.04, 19);
      P.coping(0, F.e.len, 13.6, 0.45);
      P.use(CUT).course(0, F.e.len, 12.3, 0.28, 0.18);
      P.pier(u - 0.45, u + 0.45, DECK, 11.2, 0.65, 0.7);
      P.use(STONE).box(u - 0.55, u + 0.55, 13.55, 13.9, -0.4, 0.08, 19);
      P.coping(u - 0.6, u + 0.6, 14.0, 0.5);
    });
  }
  {
    const F = wall(2, 'W'), c = F.s(C);
    on(F.i, F, rose(f, F, c, 10.6, 1.0));
    on(F.i, F, (P) => {
      rake(P, 0, c, F.e.len, 12.8, 15, 0.3, -0.35, 0.03);
      if (P.lod > 1) return;
      for (const u of [0.45, F.e.len - 0.45]) P.pier(u - 0.45, u + 0.45, DECK, 11.2, 0.6, 0.7);
    });
  }

  for (const part of [3, 4]) {
    const south = part === 4, out = south ? 'S' : 'N', inn = south ? 'N' : 'S';
    for (const dir of ['E', 'W', out, inn] as const) {
      const F = wall(part, dir), L = F.e.len, c = L / 2, foot = -0.8, open = dir === 'E' || dir === out;
      const k = dir === 'E' ? (south ? -1 : 1) : (south ? 1 : -1), U = (d: number) => (k > 0 ? L - d : d);
      const S2 = (d0: number, d1: number): V => (k > 0 ? [L - d1, L - d0] : [d0, d1]);
      if (open) solid(F.i, F, (P) => P.box(0, L, -1, 4, 0, 0.3, 3));
      on(F.i, F, (P) => {
        if (P.lod > 1) { P.use(STONE).box(-0.02, L + 0.02, 17, 17.5, -0.35, 0.04, 31); return; }
        P.use(STONE).box(-0.04, L + 0.04, 17, 17.3, -0.35, 0.04, 31);
        P.coping(-0.1, L + 0.1, 17.4, 0.4, 0.06, 0);
        P.use(STONE).box(c - 0.4, c + 0.4, 17.35, 17.75, -0.35, 0.1, 19);
        P.coping(c - 0.45, c + 0.45, 17.85, 0.45);
        if (dir === 'W') return;
        if (!open) { P.use(CUT).course(0, L, 16.75, 0.2, 0.1, 0); return; }
        const ext = dir === 'E' ? 0.14 : 0;
        const [u0, u1] = S2(-ext, L);
        P.use(CUT).course(u0, u1, 16.75, 0.22, 0.16);
        for (const [a, z] of [S2(-ext * 0.7, 0.5), S2(L - 0.5, L)]) P.use(STONE).box(a, z, 13.9, 16.85, 0, 0.1, 3);
        blind(P, c, 0.62, 14.35, 16.7);
        const [m0, m1] = S2(dir === 'E' ? -0.24 : 0, L);
        P.use(CAP2).run(m0, m1, [[0, 13.75], [0.24, 13.8], [0.24, 13.92], [0, 14.15]]);
        for (const [a, z] of [S2(dir === 'E' ? -0.18 : 0, 0.55), S2(L - 0.55, L)]) P.use(STONE).box(a, z, 10.9, 13.8, 0, 0.18, 3);
        blind(P, c, 0.5, 11.9, 13.55, 1);
        const [l0, l1] = S2(dir === 'E' ? -0.2 : 0, L);
        P.use(STONE).box(l0, l1, foot, 11.0, 0, 0.2, 3);
        P.use(CAP).run(l0 - (dir === 'E' && k < 0 ? 0.06 : 0), l1 + (dir === 'E' && k > 0 ? 0.06 : 0), [[0.1, 10.98], [0.26, 10.98], [0.26, 11.1], [0.1, 11.3]]);
        P.shaft(U(dir === 'E' ? -0.02 : 0.12), 0.56, foot, 11.05, 0.36, 0.5, dir === 'E' ? -0.4 : 0.1);
        P.shaft(U(L - 0.27), 0.5, foot, 11.05, 0.34, 0.45, 0.15);
        if (P.near) P.shield(c, 9.6, 0.4, 0.2);
        if (dir === 'E' && south) niche(P, c);
        else if (P.near) P.pier(c - 0.28, c + 0.28, foot, 2.4, 0.42, 0.4, 0.18);
      });
    }
  }

  for (const F of f.walls(0)) {
    const L = F.e.len, e = F.e;
    if (L < 1.5 || F.w.runs.every((r) => r.hide > base + DECK)) continue;
    const east = e.nx > 0.9, alongX = Math.abs(e.tx) > 0.9;
    if (east && Math.abs(e.a[0] + 161.4) < 0.1) {
      const inner = Math.abs(e.a[1] - C) < Math.abs(e.b[1] - C) ? 0 : L, outer = L - inner, stop = inner;
      on(F.i, F, (P) => {
        const pts: V[] = [[outer, DECK - 0.1], [stop, DECK - 0.1], [stop, 6.9], [outer, 5.3]];
        P.use(STONE).slab(pts, -0.4, 0.02, true, P.lod < 2);
        if (P.lod > 1) return;
        P.use(CAP).slab([[outer, 5.25], [stop, 6.85], [stop, 7.05], [outer, 5.45]], -0.46, 0.1, true);
        P.use(CUT2).bar([[outer, 4.55], [stop, 6.15]], 0.16, 0, 0.1);
      });
      continue;
    }
    const spots: number[] = [];
    if (alongX && e.a[1] > 215 && e.a[1] < 216) spots.push(-164.55, -168.95);
    else if (alongX && e.a[1] < 202 && e.a[1] > 201) spots.push(-164.55, -168.95, -172.9);
    else if (alongX && e.a[1] > 217) spots.push(-176.6, -185.6);
    else if (alongX && e.a[1] < 200) spots.push(-177.6, -181.6, -185.6);
    else if (e.nx < -0.9) spots.push(202.6, C, 214.3);
    for (const t of spots) on(F.i, F, lancets(f, F, F.s(t), 1.9, small));
    const gap = e.nx < -0.9 ? F.span(C - 2.6, C + 2.6) : e.nz > 0.9 && e.a[1] > 217 ? F.span(-182.8, -180) : null;
    const runs: V[] = gap ? [[0, gap[0]], [gap[1], L]] : [[0, L]];
    const piers = alongX ? (e.a[1] > 215 && e.a[1] < 216 ? [-162.0, -166.75, -171.15] : e.a[1] < 202 && e.a[1] > 201 ? [-162.0, -166.75, -171.15] : e.a[1] > 217 ? [-173.9, -179.5, -183.3, -187.8] : [-175.2, -179.6, -183.6, -187.8]) : e.nx < -0.9 ? [200.0, 205.6, 211.3, 216.9] : [];
    on(F.i, F, (P) => {
      for (const [a, z] of runs) {
        if (P.lod > 1) { P.use(STONE).box(a, z, DECK, DECK + 0.55, -0.35, 0.03, 31); continue; }
        P.use(STONE).box(a, z, DECK, DECK + 0.45, -0.35, 0.03, 19);
        P.coping(a - 0.03, z + 0.03, DECK + 0.55, 0.4);
        P.use(CUT2).course(a, z, 4.45, 0.2, 0.1);
      }
      if (P.lod > 1) return;
      for (const t of piers) { const u = F.s(t); P.pier(u - 0.35, u + 0.35, -0.8, 3.5, 0.4, 0.5); }
      if (alongX) downspout(P, F.s(piers[1] + (piers[1] > -175 ? 0.65 : -0.65)), -0.8, 4.4);
    });
    if (piers.length) solid(F.i, F, (P) => { for (const t of piers) { const u = F.s(t); P.box(u - 0.35, u + 0.35, -1, 3.5, 0, 0.4, 3); } });
  }

  {
    const g6 = f.mass(6), g7 = f.mass(7);
    profileRoof(f, g6.i, 1, [[C - 2.6, 5.4], [C, 6.7], [C + 2.6, 5.4]]);
    profileRoof(f, g7.i, 0, [[-182.8, 5.3], [-181.4, 6.2], [-180, 5.3]]);
    const W = wall(6, 'W');
    on(W.i, W, (P) => { rake(P, 0, W.e.len / 2, W.e.len, 5.4, 6.7, 0.2, -0.3, 0.03); });
    const G = wall(7, 'S'), A = wall(0, 'S', -181.4), c = A.s(-181.4);
    on(G.i, G, (P) => {
      rake(P, 0, G.e.len / 2, G.e.len, 5.3, 6.2, 0.2, -0.3, 0.03);
      if (P.lod > 1) return;
      const m = G.e.len / 2;
      P.use(CUT2).bar([[m - 1.4, 4.75], [m, 5.65], [m + 1.4, 4.75]], 0.16, 0, 0.1);
    });
    on(A.i, A, lancets(f, A, c, 1.9, small));
    on(A.i, A, (P) => {
      if (P.lod > 1) return;
      for (const k of [-1, 1]) P.shaft(c + k * 1.25, 0.45, -0.8, 3.9, 0.45, 0.5);
      blind(P, c, 0.5, 4.0, 4.9, 1);
    });
    const q = f.mass(8), bx = q.q.box;
    on(q.i, wall(8, 'N'), (P) => {
      if (P.lod > 1) return;
      const x = (bx.minX + bx.maxX) / 2, z = (bx.minZ + bx.maxZ) / 2;
      P.use(CAP); P.b.box(x, base + 17.6, z, 1.6, 0.3, 1.8, 1, 0, 0);
      P.use(CUT); P.b.box(x, base + 16.9, z, 1.52, 0.2, 1.72, 1, 0, 0);
    });
  }

  porch(f, on, solid, ground, wall, small);
  return B;
}

function niche(P: Pen, c: number) {
  P.pier(c - 0.42, c + 0.42, -0.8, 2.7, 0.55, 0.3, 0.18);
  P.use(CUT).box(c - 0.32, c + 0.32, 2.9, 3.25, 0.18, 0.55, 1);
  P.use(DEEP).rect(c - 0.36, c + 0.36, 3.2, 5.3, 0.215, 0.6);
  P.use(CUT);
  for (const k of [-1, 1]) P.box(c + k * 0.4 - 0.05, c + k * 0.4 + 0.05, 3.0, 5.3, 0.18, 0.38, 3);
  P.use(CAP2).box(c - 0.48, c + 0.48, 5.25, 5.85, 0.18, 0.62);
  if (!P.near) return;
  P.use(CUT);
  head(P, c - 0.35, c + 0.35, 4.8, 5.25, 0.215, 0.34, 0.4);
  if (!P.close) return;
  for (let i = -2; i <= 2; i++) {
    const u = c + i * 0.2;
    P.slab([[u - 0.08, 5.85], [u + 0.08, 5.85], [u, 6.15]], 0.54, 0.62, true);
    P.use(DEEP).rect(u - 0.05, u + 0.05, 5.38, 5.72, 0.63);
    P.use(CUT);
  }
}

function leaves(P: Pen, c: number, dw: number, fl: number, dh: number) {
  const o = 0.165, dark = S(0x7c5229, SURF.wood);
  P.use(dark).rect(c - dw, c + dw, fl, dh, o);
  if (!P.near) return;
  P.use(OAK);
  for (const k of [-1, 1]) {
    const a = k < 0 ? c - dw : c + 0.008, z = k < 0 ? c - 0.008 : c + dw, st = 0.13, f = o + 0.035;
    P.box(a, a + st, fl, dh, o, f, 7); P.box(z - st, z, fl, dh, o, f, 11);
    P.box(a + st, z - st, fl, fl + 0.3, o, f, 13); P.box(a + st, z - st, dh - 0.2, dh, o, f, 14);
    const w = (z - a - 2 * st) / 3;
    for (let i = 1; i < 3; i++) P.box(a + st + i * w - 0.035, a + st + i * w + 0.035, fl + 0.3, dh - 0.2, o, f - 0.008, 3);
    P.use(S(0x8a5c2f, SURF.wood));
    for (let i = 0; i < 3; i++) P.box(a + st + i * w + 0.07, a + st + (i + 1) * w - 0.07, fl + 0.36, dh - 0.26, o, o + 0.012);
    P.use(OAK);
  }
  P.use(S(0x2a1c10, SURF.plain)).rect(c - 0.01, c + 0.01, fl, dh, o + 0.005);
  P.use(IRON);
  for (const k of [-1, 1]) {
    const u = c + k * 0.075;
    P.box(u - 0.035, u + 0.035, fl + 0.85, fl + 1.3, o + 0.035, o + 0.05);
    P.box(u - 0.015, u + 0.015, fl + 0.92, fl + 1.23, o + 0.05, o + 0.1);
  }
}

type On = (i: number, F: { e: Edge }, job: Job, signs?: (k: MassSite, P: Pen) => void) => void;
type Solid = (i: number, F: { e: Edge }, job: Job) => void;

function porch(f: Plan, on: On, solid: Solid, ground: (F: { e: Edge }, u: number, o: number) => number, wall: (p: number, d: 'N' | 'E' | 'S' | 'W', t?: number) => Side, small: Glass) {
  const { i } = f.mass(5), F = wall(5, 'E'), door = f.m.doors?.find((d) => d.main && d.wall === F.w), E = 4.7;
  profileRoof(f, i, 1, [[C - 2.5, E], [C, E + 0.8], [C + 2.5, E]]);
  if (door) { door.kind = 'flush'; door.h = 2.5; }
  const c = door ? door.s : F.e.len / 2, fl = door ? door.ground + door.rise - f.m.base : 1;
  const dw = door ? door.w / 2 : 1, dh = fl + (door ? door.h : 2.5);
  const A = new Arch(c, dw, dh - 0.05, 0.95), D = 0.7;

  for (const dir of ['N', 'S'] as const) {
    const W = wall(5, dir), len = W.e.len;
    on(W.i, W, lancets(f, W, W.s(-158.1), 2.0, small));
    on(W.i, W, (P) => {
      if (P.lod > 1) { P.use(STONE).box(0, len, E, E + 0.5, -0.35, 0.03, 31); return; }
      P.use(STONE).box(0, len, E, E + 0.4, -0.35, 0.03, 19);
      P.coping(0, len, E + 0.5, 0.4);
      P.use(CUT).course(0, len, E - 0.4, 0.22, 0.14);
      P.use(CUT2);
      for (let u = 1.1; u < len - 0.9; u += 0.7) P.boss(W.s(-160.6 + u), E - 0.45, 0.08, 0.02, 0.12);
      downspout(P, W.s(-159.4), 0, E - 0.45);
      P.shaft(W.s(-156.05), 0.5, -0.5, 4.1, 0.35, 0.45);
    });
  }

  solid(i, F, (P) => { for (const k of [-1, 1]) P.box(c + k * (dw + 0.02), c + k * 2.75, fl - 1.5, E, 0, D + 0.3, 3); });
  on(i, F, (P) => {
    const N = P.close ? 7 : P.near ? 5 : 3, m = 0.56, top = A.top + m + 0.02, edge = 1.75;
    P.use(CUT2);
    P.rect(c - dw - 0.2, c + dw + 0.2, dh, A.top + 0.3, 0.2, 0.75);
    P.use(OAK).box(c - dw, c + dw, dh - 0.06, dh + 0.04, 0.1, 0.24, 12);
    if (P.lod < 2) leaves(P, c, dw, fl, dh - 0.06);
    if (P.lod > 1) {
      P.use(STONE);
      P.box(c - edge, c - dw, -0.5, top, 0, D, 3); P.box(c + dw, c + edge, -0.5, top, 0, D, 3);
      P.rect(c - dw, c + dw, A.top - 0.3, top, D);
    } else {
      P.use(STONE);
      P.rect(c - edge, c - dw - m, -0.5, top, D); P.rect(c + dw + m, c + edge, -0.5, top, D);
      spandrel(P, A, N, m, top, D);
      P.use(CUT);
      if (P.near) sweep(P, A, N, [[0, 0.1], [0, 0.3], [0.07, 0.36], [0.11, 0.36], [0.14, 0.4], [0.34, 0.5], [0.38, 0.58], [0.43, 0.58], [0.46, 0.64], [0.51, 0.64], [m, D]], fl - 0.1, [0.5, 0.7, 1, 0.7, 0.8, 0.8, 1, 0.8, 1, 1]);
      else sweep(P, A, N, [[0, 0.1], [0, 0.35], [m, D]], fl - 0.1);
      if (P.near) {
        P.use(CUT2);
        for (let j = 0; j < 9; j++) { const [u, h] = A.pt(0.1 + (j / 8) * 1.8, 0.24); P.boss(u, h, 0.09, 0.43, 0.12); }
        P.use(CUT);
        for (const k of [-1, 1]) {
          const u = c + k * (dw + 0.24);
          P.box(u - 0.13, u + 0.13, dh - 0.4, dh - 0.1, 0.35, 0.62);
          P.box(u - 0.1, u + 0.1, dh - 0.1, dh + 0.1, 0.35, 0.57, 1);
          P.box(c + k * (dw + 0.02), c + k * (dw + m + 0.05), fl - 0.1, fl + 0.35, 0.3, D + 0.06, 1);
        }
        for (const [du, tall] of [[-0.52, 0.4], [0, 0.68], [0.52, 0.4]]) {
          const u = c + du, w = 0.21;
          P.use(HOLLOW).front([[u - w, dh + 0.08], [u + w, dh + 0.08], [u + w, dh + tall - 0.15], [u, dh + tall], [u - w, dh + tall - 0.15]], 0.21, 0.7);
          P.use(CUT).bar([[u - w, dh + 0.05], [u - w, dh + tall - 0.15], [u, dh + tall], [u + w, dh + tall - 0.15], [u + w, dh + 0.05]], 0.07, 0.2, 0.27);
          P.shield(u, dh + 0.27, 0.18, 0.21);
        }
      }
    }
    const gl = c - 1.9, gr = c + 1.9, foot = E + 0.1, peak = E + 1.05;
    P.use(STONE);
    P.front([[gl, foot], [c, peak], [gr, foot]], D - 0.01);
    P.f([P.p(gl, E, 0), P.p(gr, E, 0), P.p(gr, foot + 0.2, 0), P.p(c, peak + 0.2, 0), P.p(gl, foot + 0.2, 0)], 0, 0, -1);
    for (const u of [gl, gr]) P.f([P.p(u, foot + 0.2, 0), P.p(c, peak + 0.2, 0), P.p(c, peak + 0.2, D - 0.3), P.p(u, foot + 0.2, D - 0.3)], 0, 1, 0);
    const H = rake(P, gl, c, gr, foot, peak, 0.35, D - 0.35, D + 0.02, 3, 0.36);
    cross(P, c, H(c) + 0.4, 0.62, D - 0.16);
    if (P.lod < 2) {
      P.use(CUT).bar([[gl, foot - 0.12], [c, peak - 0.12], [gr, foot - 0.12]], 0.14, D, D + 0.1);
      P.use(CUT2);
      for (const j of [-3, -2, 2, 3]) { const u = c + j * 0.5; P.boss(u, H(u) - 0.28, 0.06, D, 0.08); }
    }
    for (const k of [-1, 1]) {
      const a = c + k * 1.7, z = c + k * 2.65, mid = (a + z) / 2, lo = Math.min(a, z), hi = Math.max(a, z);
      P.use(STONE).box(lo, hi, -0.5, E + 0.5, -0.9, D + 0.05, 19);
      if (P.lod > 1) { P.flat(lo, hi, E + 0.5, -0.9, D + 0.05, 1); continue; }
      P.use(CAP).box(lo - 0.07, hi + 0.07, E + 0.45, E + 0.63, -0.97, D + 0.12, 16);
      P.use(STONE).box(mid - 0.28, mid + 0.28, E + 0.63, E + 0.88, -0.6, D - 0.1, 19);
      P.use(CAP).box(mid - 0.34, mid + 0.34, E + 0.88, E + 1.03, -0.66, D - 0.04, 16);
      P.shaft(mid + k * 0.22, 0.42, -0.5, 4.15, D + 0.35, 0.42, D);
      P.shaft(mid - k * 0.25, 0.36, -0.5, 4.3, D + 0.28, 0.38, D);
      if (P.near) { P.shield(mid + k * 0.22, 3.95, 0.26, D + 0.35); P.shield(mid - k * 0.25, 4.1, 0.24, D + 0.28); }
      lantern(P, mid - k * 0.25, fl + 2.0, D + 0.28);
    }
  });

  if (door) (f.m.terraces ??= []).push({ at: [F.e.a[0] + F.e.tx * c + 1, F.e.a[1] + F.e.tz * c], tx: F.e.tx, tz: F.e.tz, hw: 1.5, hd: 1.5, top: f.m.base + fl });
  const W = 1.45, out = 3.0, side = 3.5, th = 0.35, lip = fl + 0.12;
  const g0 = ground(F, c, out + 1.8), n = Math.max(2, Math.ceil((fl - g0) / 0.17)), r = (fl - g0) / n, T = 0.34, end = out + (n - 1) * T;
  const walls: [number, number, number, number][] = [];
  for (const k of [-1, 1]) {
    const s = (p: number, q: number, o0: number, o1: number) => walls.push([Math.min(c + k * p, c + k * q), Math.max(c + k * p, c + k * q), o0, o1]);
    s(W, W + th, 1.0, end); s(W + th, side, out - th, out); s(side - th, side, -0.6, out - th); s(2.6, side - th, -0.6, -0.6 + th);
  }
  const slope = (P: Pen) => P.f([P.p(c - W, fl, out), P.p(c + W, fl, out), P.p(c + W, g0, end + T), P.p(c - W, g0, end + T)], 0, 1, 0.3);
  solid(i, F, (P) => {
    P.flat(c - W, c + W, fl, 0, out, 1);
    slope(P);
    for (const k of [-1, 1]) {
      P.box(c + k * W, c + k * side, -1.5, lip + 0.1, -0.6, out, 17);
      P.box(c + k * W, c + k * (W + th), -1.5, lip + 0.1, out, end, 17);
    }
  });
  const walkEnd = 8.1;
  on(i, F, (P) => {
    P.use(PAVE).flat(c - W, c + W, fl + 0.004, 0, out, 1);
    if (P.lod > 1) {
      slope(P);
      P.use(BRICK); for (const k of [-1, 1]) P.box(c + k * W, c + k * side, -1, lip, -0.6, out, 17);
      return;
    }
    P.rect(c - W, c + W, -1, fl, out);
    for (let j = 1; j < n; j++) P.box(c - W, c + W, -1, fl - j * r, out + (j - 1) * T, out + j * T, 13);
    const G = (u: number, o: number, up = 0.05) => P.p(u, ground(F, u, o) + up, o);
    for (let j = 0; j < 4; j++) {
      const o0 = end + ((walkEnd - end) * j) / 4, o1 = end + ((walkEnd - end) * (j + 1)) / 4;
      P.f([G(c - W, o0), G(c + W, o0), G(c + W, o1), G(c - W, o1)], 0, 1, 0);
      for (const k of [-1, 1]) P.f([G(c + k * W, o0), G(c + k * W, o1), G(c + k * W, o1, -0.3), G(c + k * W, o0, -0.3)], k, 0, 0);
    }
    for (const [a, z, o0, o1] of walls) {
      P.use(BRICK).box(a, z, -1, lip, o0, o1, 19);
      const wide = z - a > o1 - o0, du = wide ? 0 : 0.04, dout = wide ? 0.04 : 0;
      P.use(KERB).box(a - du, z + du, lip, lip + 0.12, o0 - dout, o1 + dout, 16);
    }
    for (const k of [-1, 1]) {
      const a = Math.min(c + k * (W + th), c + k * (side - th)), z = Math.max(c + k * (W + th), c + k * (side - th));
      P.use(SOIL).flat(a, z, fl + 0.08, -0.3, out - th, 1);
      P.use(IRON);
      const u = c + k * (W - 0.12), o0 = out - 0.5, o1 = end + 0.15;
      P.b.beam(P.p(u, fl + 0.9, o0), P.p(u, fl + 0.9, out), 0.05);
      P.b.beam(P.p(u, fl + 0.9, out), P.p(u, g0 + r + 0.9, o1), 0.05);
      P.b.beam(P.p(u, fl, o0), P.p(u, fl + 0.92, o0), 0.045);
      P.b.beam(P.p(u, g0 - 0.2, o1), P.p(u, g0 + r + 0.92, o1), 0.045);
    }
  });

  const su = c + 2.5, so = 1.6, sh = fl + 1.3, sw = 0.5, sv = 0.5;
  const lines = ['THE CHAPEL OF', 'SAINT JOHN', 'THE DIVINE', 'ALL ARE ALWAYS', 'INVITED & WELCOMED'];
  on(i, F, (P) => {
    if (P.lod > 1) return;
    P.use(IRON).box(su - 0.05, su + 0.05, fl, sh - sv, so - 0.1, so, 3);
    P.use(SILVER).box(su - sw - 0.05, su + sw + 0.05, sh - sv - 0.05, sh + sv + 0.05, so - 0.1, so, 16);
    P.use(S(0x1f2224, SURF.plain)).rect(su - sw, su + sw, sh - sv, sh + sv, so + 0.01);
  }, (k, P) => {
    k.signs.push({ text: lines[0], lines, p: P.p(su, sh, so + 0.02), nx: F.e.nx, nz: F.e.nz, w: 2 * sw, h: 2 * sv, fg: 0xe8e2d2, bg: 0x1f2224, serif: true, lit: false });
  });
}

export default {
  id: 'osm:way/138484201',
  style(st) {
    bare(st); plainWall(st);
    st.wall = { ...STONE }; st.trim = { ...CUT }; st.plinth = { c: 0xa29d91, s: SURF.stone };
    st.parapet = 0; st.trimGiven = false;
    st.feat.delete('has_tower'); st.feat.add('no_clutter'); st.feat.add('no_sign');
    if (st.plinthH > 0) st.plinthH = 0.9;
  },
  arrange(city, model, reg) {
    if (model.masses.length !== 9) return;
    built.set(model, arrange(new Plan(city, model, reg)));
  },
  draw(k) {
    const B = built.get(k.model);
    for (const j of B?.jobs.get(k.index) ?? []) {
      const P = new Pen(k.m, j.e, k.model.base, k.lod === 0 && !k.fine ? 1 : k.lod);
      P.gr = k.gr; P.close = k.close;
      j.job(P);
      if (k.lod === 0) j.signs?.(k, P);
    }
  },
  collide(k) {
    for (const s of built.get(k.model)?.solids ?? []) if (s.i === k.index) s.job(new Pen(k.m, s.e, k.model.base, 1));
  },
} satisfies Site;
