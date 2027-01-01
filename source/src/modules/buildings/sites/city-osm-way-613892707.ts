import { MODE, SURF, TRIM, at, edgeAB, pt2, shade, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X0 = -1664.2, XE = -1643, ZS = -1207.7, ZN = -1245, EAVE = 12, DECK = 17, RUN = 4.6;
const SANCTUARY = 0, BELL = 1, NORTH = 2, ANGLE = 3, SCHOOL = 4, VESTIBULE = 6;
const SLATE: Surf = { s: SURF.slate, c: 0x6a7078 };
const MEMBRANE: Surf = { s: SURF.membrane, c: 0xb4b4b0 };
const COPPER: Surf = { s: SURF.copper, c: 0x6f9a88 };
const PIPE: Surf = { s: SURF.metal, c: 0x4a3c34 };
const DARK: Surf = { s: SURF.plain, c: 0x2a2622 };
const ZINC: Surf = { s: SURF.dressed, c: 0x8e8c88 };
const BRONZE: Surf = { s: SURF.plain, c: 0x3a352e };

type Q = [number, number];

class Pen {
  readonly k: MassSite; readonly e: Edge; readonly B: number; readonly stone: Surf; readonly trim: Surf; readonly off: number;
  constructor(k: MassSite, e: Edge) {
    this.k = k; this.e = e; this.B = k.model.base;
    const st = k.model.detail![0].style;
    this.stone = st.wall; this.trim = { s: SURF.dressed, c: st.trim.c };
    this.off = k.lod > 1 ? 0.12 : k.lod ? 0.05 : 0.025;
  }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, this.B + y, o); }
  use(m: Surf) { this.k.m.paint(m, 0, this.k.gr); return this; }
  quad(a: number, b: number, y0: number, y1: number, o: number) { this.k.m.wall(this.e, a, b, this.B + y0, this.B + y1, a, y0, o); }
  box(a: number, b: number, y0: number, y1: number, d: number, m: Surf = this.trim) {
    if (this.k.lod > 1) return;
    this.use(m);
    const w = b - a, h = y1 - y0;
    if (this.k.lod === 1) {
      if (d >= 0.2 && w > h) this.k.m.relief(this.e, a, b, this.B + y0, this.B + y1, d, true); else this.quad(a, b, y0, y1, d);
      return;
    }
    if (d >= 0.3 || this.k.col) { this.k.m.relief(this.e, a, b, this.B + y0, this.B + y1, d, false); return; }
    this.quad(a, b, y0, y1, d);
    if (d < 0.06) return;
    const long = w >= h;
    if (long || h < 1) { if (y1 < 8 || w > 1) this.rim([a, y1], [b, y1], 0, d, [0, 1]); if (y0 > 1.5) this.rim([a, y0], [b, y0], 0, d, [0, -1]); }
    if (!long || w < 0.6) { this.rim([a, y0], [a, y1], 0, d, [-1, 0]); this.rim([b, y0], [b, y1], 0, d, [1, 0]); }
  }
  face(pts: Q[], o: number, back = false) {
    const g = back ? -1 : 1;
    this.k.m.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx * g, 0, this.e.nz * g);
  }
  rim(a: Q, b: Q, o0: number, o1: number, out: Q) {
    this.k.m.faceTo([this.p(a[0], a[1], o0), this.p(b[0], b[1], o0), this.p(b[0], b[1], o1), this.p(a[0], a[1], o1)], this.e.tx * out[0], out[1], this.e.tz * out[0]);
  }
  bar(a: Q, b: Q, w: number, o: number) {
    const dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, nx = (-dy / l) * w / 2, ny = (dx / l) * w / 2;
    this.face([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], o);
  }
  ring(inner: Q[], outer: Q[], c: Q, o0: number, o1: number) {
    for (let i = 1; i < inner.length; i++) {
      const a = inner[i - 1], b = inner[i], A = outer[i - 1], C = outer[i];
      this.face([a, b, C, A], o1);
      if (this.k.lod) continue;
      const mx = (a[0] + b[0]) / 2 - c[0], my = (a[1] + b[1]) / 2 - c[1];
      this.rim(a, b, o0, o1, [-mx, -my]);
      if (o1 - o0 > 0.1) this.rim(A, C, o0, o1, [mx, my]);
    }
  }
}

function source(k: MassSite): Win { return k.model.detail![SCHOOL].style.win; }

function glassId(k: MassSite, key: string, w: Partial<Win>) {
  const src = source(k);
  return k.kit.id(`fumc|${key}`, { ...src, mode: MODE.punched, group: 1, cols: 1, rows: 1, band: 0, lift: 0, uneven: 0, fit: 0, trimBits: 0, recess: 0.2, frame: 0xa89c88, frameW: 0.06, glass: 0x56646a, deep: undefined, splay: undefined, slab: undefined, ...w });
}

function lights(P: Pen, c: number, y: number, w: number, h: number, n: number, o: { rows?: number; pitch?: number; transom?: boolean; hood?: boolean; at?: number; wall?: Surf; cols?: number } = {}) {
  const k = P.k, pad = 0.25, rows = o.rows ?? 1, fh = o.pitch ?? h + 2 * pad, bw = w + 2 * pad;
  const bits = TRIM.sill | TRIM.surround | (o.transom ? TRIM.transom : 0);
  if (k.lod > 1 && w * h * rows < 3.5) return;
  const id = glassId(k, `${w}|${h}|${n}|${fh}|${bits}`, { w, h, sill: pad, floorH: fh, group: n, trimBits: bits, trim: P.trim.c });
  const cols = o.cols ?? 1, a = c - (bw * cols) / 2, lo = P.B + y - pad, off = (o.at ?? 0) + P.off;
  k.m.paint(o.wall ?? P.stone, id, bw).wall(P.e, a, a + bw * cols, lo, lo + rows * fh, (Math.round(c * 3) % 17) * bw, 0, off);
  if (k.lod > 1 || o.at) return;
  for (let i = 0; i < cols; i++) for (let r = 0; r < rows; r++) {
    const cc = a + (i + 0.5) * bw, y0 = y + r * fh, l = cc - w / 2, R = cc + w / 2;
    P.box(l - 0.12, R + 0.12, y0 - 0.14, y0, 0.14);
    if (o.hood) {
      P.box(l - 0.22, R + 0.22, y0 + h + 0.1, y0 + h + 0.24, 0.16);
      if (!k.lod) for (const x of [l - 0.22, R + 0.1]) P.box(x, x + 0.12, y0 + h - 0.3, y0 + h + 0.1, 0.14);
    }
  }
}

function tudor(hw: number, rise: number) {
  return (x: number) => { const t = Math.min(1, Math.abs(x) / hw); return rise * Math.pow(1 - Math.pow(t, 1.7), 0.62); };
}

function archPath(c: number, hw: number, y0: number, spring: number, rise: number, n: number, g = 0): Q[] {
  const f = tudor(hw, rise), pts: Q[] = [[c - hw - g, y0]];
  for (let i = 0; i <= n; i++) {
    const t = -Math.cos((i / n) * Math.PI), x = t * hw;
    pts.push([c + x * (1 + g / hw), spring + f(x) + g * (1 - 0.6 * Math.abs(t))]);
  }
  pts.push([c + hw + g, y0]);
  return pts;
}

function arched(P: Pen, c: number, w: number, y0: number, h: number, rise: number, n: number, dark: boolean, o = 0) {
  const k = P.k, hw = w / 2, spring = y0 + h - rise, seg = k.lod > 1 ? (dark ? 2 : 4) : k.lod ? 6 : 12, f = tudor(hw, rise);
  const path = archPath(c, hw, y0, spring, rise, seg), g = o + P.off;
  if (dark) { P.use(DARK); P.face(path, g); }
  else {
    const id = glassId(k, `arch${w}|${h}`, { w: w + 1, h: h + 1, sill: 0.5, floorH: h + 2, recess: 0.05, frameW: 0.02, lift: 0.25, glass: 0x9aa8a6 });
    const m = k.m.paint(P.stone, id, w + 2), i0 = m.nv;
    for (const [s, y] of path) m.v(...P.p(s, y, g), P.e.nx, 0, P.e.nz, s - c + hw + 1, y - y0 + 1);
    for (let i = 1; i < path.length - 1; i++) m.tri(i0, i0 + i + 1, i0 + i);
  }
  if (k.lod > 1) return;
  const t = Math.min(0.45, w * 0.1), d = o + 0.24;
  P.use(P.trim);
  P.ring(path, archPath(c, hw, y0, spring, rise, seg, t), [c, spring], o, d);
  if (!k.lod) P.ring(archPath(c, hw, spring, spring, rise, seg, t).slice(1, -1), archPath(c, hw, spring, spring, rise, seg, t + 0.12).slice(1, -1), [c, spring], d, d + 0.08);
  P.box(c - hw - t - 0.05, c + hw + t + 0.05, y0 - 0.2, y0, d + 0.04);
  P.use(P.trim);
  const z = g + 0.06, mw = dark ? 0.2 : 0.17, lw = w / n, head = (x: number) => spring + f(x - c);
  const tr = dark ? y0 - 0.3 : y0 + (h - rise) * 0.4;
  if (!dark) P.bar([c - hw, tr], [c + hw, tr], mw, z);
  for (let i = 1; i < n; i++) { const x = c - hw + i * lw; P.bar([x, y0], [x, head(x)], mw, z); }
  if (k.lod) return;
  for (let i = 0; i < n; i++) {
    const a = c - hw + i * lw, b = a + lw, m = a + lw / 2;
    const top = Math.min(head(a), head(b)) - 0.1, apex = Math.min(head(m) - 0.15, Math.max(top + lw * 0.6, spring + rise * 0.35));
    const sp = Math.max(tr + 0.3, apex - lw * 0.75);
    if (!dark && !k.lod) P.quad(a + 0.08, b - 0.08, y0, y0 + 0.35, z + 0.02);
    P.bar([a, sp], [m, apex], mw * 0.8, z); P.bar([b, sp], [m, apex], mw * 0.8, z);
    P.bar([m, apex], [m, head(m)], mw * 0.8, z);
    if (!dark) {
      const mid = (sp + apex) / 2;
      if (head(a + lw * 0.25) > apex + 0.6) { P.bar([a + lw * 0.25, mid + 0.1], [a + lw * 0.25, head(a + lw * 0.25)], mw * 0.6, z); }
      if (head(b - lw * 0.25) > apex + 0.6) { P.bar([b - lw * 0.25, mid + 0.1], [b - lw * 0.25, head(b - lw * 0.25)], mw * 0.6, z); }
    }
  }
}

function portal(P: Pen, d: Door, jw = 0.45) {
  const k = P.k;
  if (k.lod > 1) return;
  const c = d.s, hw = d.w / 2 + 0.14, y0 = d.ground + d.rise - P.B, spring = y0 + d.h - 0.1, rise = hw * 0.8, seg = k.lod ? 4 : 10;
  const path = archPath(c, hw, y0, spring, rise, seg);
  P.use({ s: SURF.plain, c: d.color }); P.face(path.slice(1, -1), 0.1);
  P.use(P.trim);
  P.ring(path, archPath(c, hw, y0, spring, rise, seg, jw * 0.55), [c, spring], 0, 0.3);
  if (!k.lod) P.ring(archPath(c, hw, y0, spring, rise, seg, jw * 0.55), archPath(c, hw, y0, spring, rise, seg, jw), [c, spring], 0, 0.45);
}

function buttress(P: Pen, c: number, w: number, y0: number, stages: Q[]) {
  const k = P.k, a = c - w / 2, b = c + w / 2;
  if (k.col) { k.m.ebox(P.e, a, b, P.B + y0, P.B + stages[0][0], 0, stages[0][1]); return; }
  if (k.lod > 1) return;
  if (k.lod === 1) {
    const [top, d] = stages[0], end = stages[stages.length - 1][0], o = (d + stages[stages.length - 1][1]) / 2;
    P.use(P.stone); P.quad(a, b, y0, end, o);
    P.rim([a, y0], [a, end], 0, o, [-1, 0]); P.rim([b, y0], [b, end], 0, o, [1, 0]);
    P.use(P.trim); P.quad(a, b, top, top + 0.3, o + 0.03); P.quad(a, b, end - 0.3, end, o + 0.03);
    return;
  }
  let y = y0;
  stages.forEach(([top, d], i) => {
    const next = stages[i + 1]?.[1] ?? 0, cap = 0.15 + (d - next) * 1.1;
    P.use(P.stone);
    P.quad(a, b, y, top, d);
    P.rim([a, y], [a, top], 0, d, [-1, 0]); P.rim([b, y], [b, top], 0, d, [1, 0]);
    P.use(P.trim);
    k.m.faceTo([P.p(a, top, d), P.p(b, top, d), P.p(b, top + cap, next), P.p(a, top + cap, next)], P.e.nx, 1, P.e.nz);
    P.use(P.stone);
    for (const [x, g] of [[a, -1], [b, 1]]) k.m.faceTo([P.p(x, top, 0), P.p(x, top, d), P.p(x, top + cap, next), P.p(x, top + cap, 0)], P.e.tx * g, 0, P.e.tz * g);
    y = top;
  });
}

function open(k: MassSite, w: Wall, y: number, gap = 0.6): Q[] {
  const Y = k.model.base + y, out: Q[] = [];
  for (const r of w.runs) {
    if (r.hide > Y) continue;
    let cuts: Q[] = [[r.s0, r.s1]];
    for (const d of k.doors) if (d.wall === w && Y < d.ground + d.rise + d.h + 1.3) {
      const a = d.s - d.w / 2 - gap, b = d.s + d.w / 2 + gap;
      cuts = cuts.flatMap(([p, q]): Q[] => (b <= p || a >= q ? [[p, q]] : ([[p, a], [b, q]] as Q[]).filter(([u, v]) => v - u > 0.05)));
    }
    out.push(...cuts);
  }
  return out;
}
function course(P: Pen, w: Wall, y: number, h = 0.2, d = 0.12) {
  for (const [a, b] of open(P.k, w, y + h / 2)) P.box(a < 0.01 ? a - d : a, b > w.e.len - 0.01 ? b + d : b, y, y + h, d);
}
const clearAt = (k: MassSite, w: Wall, s: number, y: number) => w.runs.some((r) => s >= r.s0 && s <= r.s1 && r.hide < k.model.base + y);

function gable(P: Pen, c: number, hw: number, peak: number) {
  const k = P.k, m = k.m, o = 0.12, T = 0.5, knee = EAVE + 1.3, step = hw * 0.55, sy = knee + (peak - knee) * 0.55, jog = 0.55;
  const half: Q[] = [[c - hw, EAVE], [c - hw, knee], [c - step, sy], [c - step, sy + jog], [c, peak + jog * 0.6]];
  const right = half.map(([s, y]): Q => [2 * c - s, y]);
  const body: Q[][] = [
    [[c - hw, EAVE], [c + hw, EAVE], [c + hw, knee], [c - hw, knee]],
    [[c - hw, knee], [c + hw, knee], [c + step, sy], [c - step, sy]],
    [[c - step, sy], [c + step, sy], [c + step, sy + jog], [c - step, sy + jog]],
    [[c - step, sy + jog], [c + step, sy + jog], [c, peak + jog * 0.6]],
  ];
  P.use(P.stone);
  for (const q of body) { P.face(q, o); if (k.col || !k.lod) P.face(q, o - T, true); }
  if (k.lod < 2) {
    P.quad(c - hw, c + hw, EAVE - 0.3, EAVE, o);
    for (const [side, g] of [[half, -1], [right, 1]] as [Q[], number][]) for (let i = 1; i < side.length; i++) {
      const a = side[i - 1], b = side[i];
      P.use(P.stone); P.rim(a, b, o - T, o, [g * (b[1] - a[1]), Math.abs(b[0] - a[0])]);
      if (k.col) continue;
      P.use(P.trim);
      if (Math.abs(b[0] - a[0]) > 0.01) {
        const up = (q: Q, dy: number): Q => [q[0], q[1] + dy];
        P.face([up(a, -0.12), up(b, -0.12), up(b, 0.14), up(a, 0.14)], o + 0.08);
        k.m.faceTo([P.p(a[0], a[1] + 0.14, o + 0.08), P.p(b[0], b[1] + 0.14, o + 0.08), P.p(b[0], b[1] + 0.14, o - T - 0.05), P.p(a[0], a[1] + 0.14, o - T - 0.05)], 0, 1, 0);
      } else P.box(Math.min(a[0], a[0] - g * 0.6) - 0.06, Math.max(a[0], a[0] - g * 0.6) + 0.06, b[1] - 0.3, b[1], o + 0.1);
    }
  }
  const r = peak - 0.3, e0 = EAVE + 0.1, back = -RUN - 1.2, f0 = o - T + 0.05, cut = ((hw - 0.15) * (r - DECK + 0.2)) / (r - e0);
  P.use(SLATE);
  for (const g of [-1, 1]) {
    const x = c + g * (hw - 0.15);
    m.faceTo([P.p(x, e0, f0), P.p(c, r, f0), P.p(c, r, back), P.p(c + g * cut, DECK - 0.2, back), P.p(c + g * cut, DECK - 0.2, -((DECK - 0.2 - EAVE) / (DECK - EAVE)) * RUN)], P.e.tx * g, 1, P.e.tz * g);
  }
  if (k.lod < 2) P.face([[c - cut, DECK - 0.2], [c + cut, DECK - 0.2], [c, r]], back, true);
  if (k.col || k.lod > 1) return;
  const y = peak + jog * 0.6 - 0.2, z0 = o - 0.35, z1 = o - 0.1;
  P.use(P.trim);
  m.ebox(P.e, c - 0.13, c + 0.13, P.B + y, P.B + y + 1.5, z0, z1, 1);
  if (k.lod) P.quad(c - 0.45, c + 0.45, y + 0.85, y + 1.1, z1); else m.ebox(P.e, c - 0.45, c + 0.45, P.B + y + 0.85, P.B + y + 1.1, z0, z1, 0);
  if (!k.lod) m.ebox(P.e, c - 0.25, c + 0.25, P.B + y + 0.75, P.B + y + 1.2, z0 + 0.04, z1 - 0.04, 0);
}

function skirt(model: Model) {
  const d = model.detail![SANCTUARY], lo = model.base + EAVE, hi = model.base + DECK, xi = X0 + RUN, zs = ZS - RUN, zn = ZN + RUN;
  const A: P3 = [X0, lo, ZS], B: P3 = [XE, lo, ZS], C: P3 = [XE, lo, ZN], N: P3 = [X0, lo, ZN];
  const a: P3 = [xi, hi, zs], b: P3 = [XE, hi, zs], c: P3 = [XE, hi, zn], n: P3 = [xi, hi, zn];
  d.roof = {
    ...d.roof, shape: 'hipped', skirt: 'all', decked: true, eave: lo, top: hi, flatY: hi, eaves: [], ridges: [], backs: undefined, withGable: undefined,
    faces: [[A, B, b, a], [N, A, a, n], [C, N, n, c]],
    walls: [{ e: edgeAB([XE, ZS], [XE, ZN]), pts: [B, b, c, C] }],
    flat: [[[[xi, zs], [xi, zn], [XE, zn], [XE, zs]]]],
    heightAt: (x, z) => lo + (hi - lo) * Math.max(0, Math.min(1, Math.min(x - X0, ZS - z, z - ZN) / RUN)),
  };
}

function roof(k: MassSite) {
  if (k.col || k.lod > 1) return;
  const m = k.m, y1 = k.model.base + DECK, cx = (X0 + RUN + XE) / 2 + 0.5;
  m.paint(MEMBRANE).box(cx, y1, -1219, 11, 1.4, 4.5);
  m.box(cx, y1, -1236, 11, 0.5, 2.2);
  m.paint({ s: SURF.glass, c: 0x5a6670 }).box(-1647, y1, -1230, 3, 0.5, 2);
}

const facing = (k: MassSite, nx: number, nz: number) => k.detail.walls.filter((w) => !w.ring && w.e.nx * nx + w.e.nz * nz > 0.9);
const sOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;

function eave(P: Pen, a: number, b: number) {
  if (b - a < 0.3 || P.k.lod > 1) return;
  P.box(a, b, EAVE - 0.25, EAVE + 0.02, 0.3, COPPER);
  P.box(a, b, EAVE - 0.45, EAVE - 0.25, 0.14);
  if (P.k.lod) return;
  for (let s = a + 0.3; s < b - 0.2; s += 0.6) P.box(s - 0.1, s + 0.1, EAVE - 0.8, EAVE - 0.45, 0.1);
}

function sanctuary(k: MassSite) {
  roof(k);
  const bay = (w: Wall, c: number, hw: number, foot: number) => {
    const P = new Pen(k, w.e);
    gable(P, c, hw, 19.0);
    if (!k.col) { eave(P, 0, c - hw); eave(P, c + hw, w.e.len); }
    for (const g of [-1, 1]) buttress(P, c + g * (hw - 0.35), 0.7, foot, [[foot + (EAVE - foot) * 0.45, 0.6], [EAVE + 0.2, 0.35]]);
    return P;
  };
  for (const w of facing(k, 0, 1)) if (w.e.len > 10) {
    const c = sOf(w.e, -1650.2, ZS), P = bay(w, c, 4.6, 6);
    if (k.col) continue;
    arched(P, c, 6.0, 9.0, 5.2, 2.9, 4, false, 0.12);
    if (!k.lod) for (const x of [1.6, w.e.len - 1.5]) P.box(x, x + 0.14, 6, EAVE - 0.2, 0.22, PIPE);
  }
  for (const w of facing(k, -1, 0)) {
    if (w.e.a[1] > -1230) {
      const c = w.e.len / 2, P = bay(w, c, 4.5, -1);
      if (k.col) continue;
      arched(P, c, 5.8, 9.1, 5.2, 2.9, 4, false, 0.12);
      lights(P, c, 3.8, 4.0, 3.0, 3, { hood: true });
      course(P, w, 1.7, 0.25, 0.18);
      if (!k.lod) P.box(w.e.len - 1.0, w.e.len - 0.88, 0, EAVE - 0.2, 0.2, PIPE);
    } else {
      const P = new Pen(k, w.e), L = w.e.len;
      for (const s of [L * 0.42, L - 0.4]) buttress(P, s, 0.7, -1, [[5, 0.55], [EAVE - 1.5, 0.3]]);
      if (k.col) continue;
      eave(P, 0, L);
      course(P, w, 1.7, 0.25, 0.18);
      lights(P, L * 0.71, 6.6, 1.6, 2.0, 2, { hood: true });
      lights(P, L * 0.21, 6.6, 1.6, 2.0, 2, { hood: true });
      lights(P, L * 0.71, 3.0, 1.6, 2.0, 2);
      if (k.lod < 2) {
        const c = L * 0.21, seg = k.lod ? 6 : 10, path = archPath(c, 0.9, 0, 2.6, 0.9, seg);
        P.use(DARK); P.face(path, P.off);
        P.use(P.trim); P.ring(path, archPath(c, 0.9, 0, 2.6, 0.9, seg, 0.35), [c, 2.6], 0, 0.3);
      }
    }
  }
}

const part0 = (k: MassSite) => k.mass.part === BELL;

function crown(k: MassSite, w: Wall, frieze: number) {
  const P = new Pen(k, w.e), L = w.e.len, top = k.top - P.B, y = k.mass.y1 - P.B, m = k.m;
  if (k.lod < 2) {
    if (k.lod) course(P, w, y - 0.55, 0.5, 0.18); else course(P, w, y - 0.35, 0.3, 0.22);
    if (!k.lod) course(P, w, y - 0.6, 0.25, 0.1);
    course(P, w, y - frieze, 0.2, 0.12);
    if (!k.lod && clearAt(k, w, L / 2, y - frieze)) {
      const n = Math.round(L / 1.1), dim: Surf = { s: SURF.dressed, c: shade(P.trim.c, 0.82) };
      P.use(dim);
      for (let i = 0; i < n; i++) { const c = ((i + 0.5) * L) / n; P.quad(c - 0.22, c + 0.22, y - frieze + 0.45, y - 0.9, 0.02); }
      P.use(P.trim);
      for (let i = 0; i <= n; i++) { const c = Math.min(L - 0.2, Math.max(0.2, (i * L) / n)); P.box(c - 0.08, c + 0.08, y - 0.85, y - 0.6, 0.12); }
    }
  }
  P.use(P.stone);
  const merlon = (a: number, b: number, h: number, y0 = 0) => {
    if (k.lod > 1) { if (part0(k) && !y0) P.quad(a, b, top - 1, top + h, 0); return; }
    const lo = top + y0, hi = top + h;
    if (k.lod) {
      P.quad(a, b, lo, hi, 0);
      if (a > 0.01) P.rim([a, lo], [a, hi], -0.35, 0, [-1, 0]);
      if (b < L - 0.01) P.rim([b, lo], [b, hi], -0.35, 0, [1, 0]);
      return;
    }
    const c0 = hi - 0.08;
    P.quad(a, b, lo, c0, 0); P.face([[a, lo], [b, lo], [b, c0], [a, c0]], -0.35, true);
    if (a > 0.01) P.rim([a, lo], [a, c0], -0.35, 0, [-1, 0]);
    if (b < L - 0.01) P.rim([b, lo], [b, c0], -0.35, 0, [1, 0]);
    P.use(P.trim); P.quad(a, b, c0, hi, 0); P.rim([a, hi], [b, hi], -0.35, 0, [0, 1]); P.rim([a, c0], [a, hi], -0.35, 0, [-1, 0]); P.rim([b, c0], [b, hi], -0.35, 0, [1, 0]); P.use(P.stone);
  };
  const u = L / 12, c = L / 2;
  merlon(0, 1.6 * u, 0.7); merlon(L - 1.6 * u, L, 0.7);
  merlon(c - 2.6 * u, c + 2.6 * u, 0.7);
  merlon(c - 1.3 * u, c + 1.3 * u, 1.3, 0.7);
  if (k.lod < 2) { merlon(0, 0.8 * u, 1.1, 0.7); merlon(L - 0.8 * u, L, 1.1, 0.7); }
  if (!k.lod && clearAt(k, w, 0.1, y - 1)) {
    const [x, z] = pt2(w.e, 0, 0), dx = (w.e.nx - w.e.tx) * 0.707, dz = (w.e.nz - w.e.tz) * 0.707, Y = P.B + y - 0.5;
    P.use(P.trim);
    m.beam([x, Y, z], [x + dx * 0.9, Y + 0.25, z + dz * 0.9], 0.28);
    if (!k.lod) m.beam([x + dx * 0.85, Y + 0.25, z + dz * 0.85], [x + dx * 1.25, Y + 0.1, z + dz * 1.25], 0.22);
  }
  return P;
}

function slits(P: Pen, c: number, y: number, h: number, gap = 0.75, transom = true) {
  if (Math.abs(gap - 0.5) < 1e-6) { lights(P, c, y, 0.5, h, 1, { transom, cols: 2 }); return; }
  for (const g of [-1, 1]) lights(P, c + g * gap, y, 0.5, h, 1, { transom });
}

function tower(k: MassSite) {
  const part = k.mass.part;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const L = w.e.len, c = L / 2, street = w.e.nz > 0.9 || w.e.nx < -0.9;
    if (part === BELL) for (const s of [0.4, L - 0.4]) if (clearAt(k, w, s, 1)) buttress(new Pen(k, w.e), s, 0.8, -1, [[5.6, 0.4], [9.4, 0.22]]);
    if (k.col) continue;
    const P = crown(k, w, part === BELL ? 2.6 : 2.2);
    course(P, w, 1.7, 0.25, 0.18);
    for (const d of k.doors) if (d.wall === w) portal(P, d);
    if (part === BELL) {
      course(P, w, 16.2, 0.22, 0.14);
      if (clearAt(k, w, c, 16.4)) arched(P, c, 3.1, 16.55, 3.2, 1.3, 4, true);
      if (street) slits(P, c, 11.0, 4.3, 0.8);
      if (w.e.nz > 0.9 && !k.lod) {
        P.box(0.8, 2.0, 0.1, 1.6, 0.05, BRONZE);
        k.signs.push({ text: 'FIRST UNITED', lines: ['FIRST UNITED', 'METHODIST', 'CHURCH'], p: P.p(1.4, 0.9, 0.07), nx: w.e.nx, nz: w.e.nz, w: 1.1, h: 0.8, fg: 0xb59a62, bg: BRONZE.c, serif: true, lit: false });
      }
      if (w.e.nx < -0.9) { slits(P, c, 7.4, 2.0, 0.8, false); slits(P, c, 3.0, 2.0, 0.8, false); }
    } else if (part === NORTH) {
      if (w.e.nx < -0.9) {
        slits(P, c, 10.6, 3.6, 0.5);
        slits(P, c, 6.6, 1.9, 0.7, false);
        P.box(c - 1.9, c + 1.9, 4.75, 4.95, 0.5);
        P.box(c - 1.8, c + 1.8, 4.95, 5.7, 0.35, P.stone);
        P.box(c - 0.7, c + 0.7, 5.7, 6.05, 0.35, P.stone);
        if (!k.lod) for (const s of [-1.2, 0, 1.2]) { P.use({ s: SURF.dressed, c: shade(P.trim.c, 0.8) }); P.quad(c + s - 0.35, c + s + 0.35, 5.1, 5.55, 0.37); }
      }
    } else if (part === ANGLE && w.e.nz > 0.9) {
      slits(P, c, 12.0, 2.8, 0.6);
      slits(P, c, 7.6, 2.1, 1.0, false);
    }
  }
}

function school(k: MassSite) {
  if (k.col) return;
  for (const w of k.detail.walls) {
    if (w.ring) continue;
    const P = new Pen(k, w.e);
    course(P, w, 14.9, 0.22, 0.14);
    course(P, w, 17.4, 0.2, 0.12);
    if (w.e.nz < 0.9 || w.e.len < 10) continue;
    const L = w.e.len, A = L * 0.14, M = L * 0.48, R = L * 0.83;
    for (const c of [A, R]) lights(P, c, 6.5, 1.9, 2.1, 2, { rows: 3, pitch: 2.9, hood: true });
    lights(P, M, 12.3, 1.9, 2.1, 2, { hood: true });
    for (const c of [A, M, R]) lights(P, c, 15.6, 1.3, 1.4, 2);
    lights(P, A, 4.4, 0.8, 1.4, 1);
    lights(P, L * 0.31, 3.8, 0.7, 1.5, 1);
    oriel(P, M);
  }
}

function oriel(P: Pen, c: number) {
  const k = P.k, m = k.m, y0 = 7.6, y1 = 11.4, d = 0.9;
  const pts: Q[] = [[c - 1.7, 0], [c - 1.0, d], [c + 1.0, d], [c + 1.7, 0]];
  const W = pts.map(([s, o]) => pt2(P.e, s, o));
  for (let i = 0; i < 3; i++) {
    const e = edgeAB(W[i], W[i + 1]), F = new Pen(k, e), L = e.len;
    F.use(P.trim); F.quad(0, L, y0, y1, 0);
    const id = glassId(k, `oriel${i % 2}`, { w: L - 0.4, h: 2.0, sill: 0.1, floorH: 2.2, group: i === 1 ? 2 : 1, frame: 0x3a3430 });
    m.paint(P.trim, id, L).wall(e, 0, L, P.B + 8.4, P.B + 10.6, 0, 0, P.off);
    if (!k.lod) { F.box(-0.05, L + 0.05, y1, y1 + 0.18, 0.1); F.box(-0.03, L + 0.03, y0 - 0.1, y0 + 0.1, 0.08); }
    if (!k.lod) { F.use({ s: SURF.dressed, c: shade(P.trim.c, 0.85) }); for (const y of [7.85, 10.8]) F.quad(0.2, L - 0.2, y, y + 0.4, 0.02); }
    const q = (j: number) => P.p(c + (pts[j][0] - c) * 0.7, y0 - 0.7, 0);
    m.paint(P.trim).faceTo([P.p(pts[i][0], y0, pts[i][1]), P.p(pts[i + 1][0], y0, pts[i + 1][1]), q(i + 1), q(i)], e.nx, -1, e.nz);
  }
  m.paint(P.trim).faceTo(pts.map(([s, o]) => P.p(s, y1, o)), 0, 1, 0);
}

function vestibule(k: MassSite) {
  if (k.col) return;
  const fin: Surf = { s: SURF.dressed, c: 0xa9a294 };
  for (const w of k.detail.walls) {
    if (w.ring || w.e.nz < -0.5) continue;
    const P = new Pen(k, w.e), L = w.e.len, n = Math.max(1, Math.round(L / 1.45));
    if (k.lod > 1) continue;
    for (let i = 0; i <= n; i++) {
      const s = Math.min(L - 0.09, Math.max(0.09, (i * L) / n));
      if (k.doors.some((d) => d.wall === w && Math.abs(d.s - s) < d.w / 2 - 0.1)) continue;
      P.box(s - 0.14, s + 0.14, -0.5, 5.7, 0.5, fin);
    }
    for (const d of k.doors) if (d.wall === w) {
      const y = d.ground + d.rise + d.h + 0.1;
      k.pane(P.e, d.s - d.w / 2 - 0.3, d.s + d.w / 2 + 0.3, y, P.B + 5.6, P.off + 0.05, { ...source(k), frame: 0x2c2a28, room: 3 });
      P.box(d.s - d.w / 2 - 0.3, d.s + d.w / 2 + 0.3, y - P.B - 0.12, y - P.B, 0.15, PIPE);
    }
    P.use(ZINC);
    k.m.ebox(P.e, -0.6, L + 0.6, P.B + 5.55, P.B + 6.25, -0.1, 0.65, 0);
    if (!k.lod) for (const y of [2.3, 4.7]) P.box(0, L, y, y + 0.06, 0.25, PIPE);
  }
}

function build(k: MassSite) {
  switch (k.mass.part) {
    case SANCTUARY: sanctuary(k); break;
    case BELL: case NORTH: case ANGLE: tower(k); break;
    case SCHOOL: school(k); break;
    case VESTIBULE: vestibule(k); break;
  }
  for (const d of k.doors) if (d.rise > 0.3) D.stoop(k, d, { width: d.w + 1.2, landing: 0.9, rails: 'none', cheeks: true });
}

export default {
  id: 'osm:way/613892707',
  style(st, { mass }) {
    st.cornice = 0; st.bands = false;
    if (mass.part !== VESTIBULE) { st.plinthH = 0; st.ground = undefined; st.top = undefined; }
  },
  arrange(city, model, reg) {
    skirt(model);
    D.prepare(city, model, reg, { doors: 'all', cornice: true, bands: true, noSign: true });
  },
  draw: build,
  collide: build,
} satisfies Site;
