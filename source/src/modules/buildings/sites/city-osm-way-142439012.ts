
import { MODE, SURF, TRIM, at, cloneStyle, pt2, type City, type Door, type Edge, type MassSite, type Model, type Reg, type Site, type Style, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const sf = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const WHITE = sf(0xf0efea), WHITE2 = sf(0xd2d0c9), LIME = sf(0xd2cab8), BASE = sf(0xb9b2a3, SURF.dressed);
const PAVE = sf(0xbdb8ae, SURF.concrete), JOINT = sf(0x8e8a82), STEP = sf(0xb0aba1, SURF.concrete), STEP2 = sf(0x9c978d, SURF.concrete);
const FRAME = sf(0x80837f), STEEL = sf(0xb4b6b6, SURF.metal);
const AC = sf(0xc9cac6), AC2 = sf(0xa9aaa6), GRILLE = sf(0x4a4d50, SURF.louver);
const CREAM = sf(0xd8d0bf), SEAM = sf(0xa39c8e), LAMP = sf(0xffc98a, SURF.lamp), IRON = sf(0x2e3033, SURF.metal);

type Q = [number, number];
type R3 = [number, number, number];
type Fit = NonNullable<Wall['fit']>;
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

const C = 374.65, X0 = 533, VEST = 7, VH = 8.43, VD = 4.4, SOFFIT = 7.3;
const SILL = 4.6, STOREY = 3.05, WW = 0.92, WH = 1.62, DROP = 0.8, BAY = 1.7, GAP = 2.55;
const BELT0 = SILL + STOREY - 0.42, BELT1 = BELT0 + 0.26;
const STAIR = 3.85;

interface Cell { s: number; y: number; row: number }
interface Plan { cells: Cell[]; doors: Door[]; kind: 'front' | 'court' | 'end' | 'side' | 'rear' }
const plans = new WeakMap<Wall, Plan>();

const hash = (a: number, b: number) => { const v = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return v - Math.floor(v); };
const near = (a: number, b: number) => Math.abs(a - b) < 0.1;
const isFront = (w: Wall) => w.e.nx < -0.9 && near(w.e.a[0], X0) && w.e.len > 50;
const isEnd = (w: Wall) => w.e.nx < -0.9 && w.e.a[0] < 525;
const isCourt = (w: Wall) => Math.abs(w.e.nz) > 0.9 && (near(w.e.a[1], 346.15) || near(w.e.a[1], 403.15));

function arrange(city: City, model: Model, reg: Reg) {
  const d = model.detail?.[0], q = model.masses[0];
  if (!d) return;
  const like = d.style.win;
  const ids = new Map<string, [Win, number]>();
  const style = (o: Partial<Win>): [Win, number] => {
    const key = JSON.stringify(o);
    let r = ids.get(key);
    if (!r) {
      const w: Win = { ...like, splay: undefined, slab: undefined, cut: undefined, mode: MODE.punched, w: WW, h: WH, sill: DROP, floorH: STOREY, cols: 3, rows: 4, frameW: 0.08, frame: 0xf4f3ef,
        recess: 0.1, deep: true, trim: 0xf6f5f0, trimBits: TRIM.surround | TRIM.sill | TRIM.rail, band: 0, lift: 0, uneven: 0, fit: 1, barred: true, keep: true, base: model.base, ...o };
      ids.set(key, (r = [w, city.addStyle(w)]));
    }
    return r;
  };
  const grid = style({});
  const foot = SILL - DROP, gh = foot - q.y0;
  let index = 0;
  const lay = (w: Wall, [win, id]: [Win, number], a: number, n: number, bw: number, y: number, rows: number, wall: Surf = w.style.wall) => {
    const f = fitOf(w), s1 = a + n * bw, y1 = y + rows * win.floorH;
    f.cuts.push({ s0: a, s1, y0: y, y1 });
    f.panels.push({ src: {}, index: index++, s0: a, s1, y0: y, y1, wall, depth: 0, win, id, rows, n, bw, a, base: y, pattern: 'punched', blank: false });
  };

  const st = d.style;
  for (const s of d.ids.keys()) {
    s.win = { ...grid[0] }; s.bay = BAY; s.margin = 0.3; s.floorH = STOREY; s.floors = 4; s.top = undefined; s.second = undefined; s.bays = undefined;
    s.ground = { wall: s.wall, win: { ...grid[0], mode: MODE.none, floorH: gh }, bay: BAY, h: gh, frontOnly: false, pattern: 'none' };
    s.cornice = 0; s.bands = false; s.plinthH = 0; s.feat = new Set(s.feat); s.feat.delete('ac'); s.feat.delete('cornice');
    reg(d, s);
  }
  const bare = cloneStyle(st);
  bare.win = { ...bare.win, mode: MODE.none }; bare.floors = 0; bare.ground = undefined;
  reg(d, bare);
  const styles = new Map<string, Style>();
  const own = (key: string, make: (s: Style) => void) => {
    let s = styles.get(key);
    if (!s) { s = cloneStyle(st); make(s); reg(d, s); styles.set(key, s); }
    return s;
  };

  const doors = (model.doors ?? []).filter((o) => o.mass === 0);
  for (const o of doors) {
    if (!isFront(o.wall)) continue;
    o.rise = STAIR - o.ground; o.kind = 'stoop'; o.depth = 0.05; o.ramp = false; o.shade = undefined; o.hood = undefined;
    const e = o.wall.e;
    (model.terraces ??= []).push({ at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 1, hd: 1, top: STAIR });
  }

  for (const w of d.walls) {
    if (w.ring) continue;
    const e = w.e, P: Plan = { cells: [], doors: doors.filter((o) => o.wall === w), kind: isFront(w) ? 'front' : isCourt(w) ? 'court' : isEnd(w) ? 'end' : e.a[0] < X0 + 0.1 && e.b[0] < X0 + 0.1 ? 'side' : 'rear' };
    plans.set(w, P);
    const run = (a: number, n: number, bw: number, r0: number) => {
      lay(w, grid, a, n, bw, foot + r0 * STOREY, 4 - r0);
      for (let r = r0; r < 4; r++) for (let i = 0; i < n; i++) P.cells.push({ s: a + (i + 0.5) * bw, y: SILL + r * STOREY, row: r });
    };
    if (P.kind === 'front') {
      w.style = bare;
      const c = C - e.a[1], n = 15, bw = Math.min(BAY, (e.len / 2 - GAP - 0.6) / n + 0.05);
      run(c - 1, 1, 2, 1);
      for (const g of [-1, 1]) {
        const inner = c + g * (GAP - bw / 2), skip = 4;
        const start = (i: number, len: number) => (g > 0 ? inner + i * bw : inner - (i + len) * bw);
        run(start(0, skip), skip, bw, 1);
        run(start(skip, 1), 1, bw, 1);
        run(start(skip + 1, n - skip - 1), n - skip - 1, bw, 0);
      }
      for (const G of w.fit?.crests ?? []) {
        const L = G.gable?.lights;
        if (!L) continue;
        const [win, id] = style({ mode: MODE.round, w: 0.95, h: 0.95, sill: 0.3, floorH: 1.55, cols: 3, rows: 3, trimBits: 0, frameW: 0.06, recess: 0.1, keep: undefined });
        G.gable!.lights = { ...L, win, id, a: c - 0.8, n: 1, bw: 1.6, y: G.y + 0.95 - 0.475 - 0.3 };
        G.cap = WHITE;
      }
    } else if (P.kind === 'court') {
      w.style = bare;
      const bw = 1.68, len = 6 * bw;
      run(e.a[0] > e.b[0] ? 0.5 : e.len - 0.5 - len, 6, bw, 0);
    } else if (P.kind === 'end') {
      w.style = bare;
      const c = e.len / 2, hw = 0.85, f = fitOf(w);
      f.cuts.push({ s0: c - hw, s1: c + hw, y0: -1e4, y1: q.y1, coat: WHITE, blank: true });
      lay(w, style({ w: 0.85, h: 1.45, sill: 0.3, trimBits: TRIM.rail }), c - hw, 1, 2 * hw, SILL - 0.3 - 0.5, 4, WHITE);
    } else if (P.kind === 'rear') {
      const g1 = Math.max(...w.runs.filter((r) => r.hide === -Infinity).map((r) => r.g1), 0);
      const lo = g1 < 2.25 ? 2.65 : g1 < 2.5 ? 2.85 : 0;
      if (lo && w.runs.some((r) => r.hide === -Infinity)) {
        const low = style({ h: 3.65 - lo, sill: lo - q.y0, floorH: gh, rows: 2, trimBits: TRIM.surround | TRIM.sill })[0];
        w.style = own(`low${lo}`, (s) => { s.ground = { wall: s.wall, win: { ...low }, bay: BAY, h: gh, frontOnly: false, pattern: 'punched' }; });
      }
    }
  }

  const dry = { model, mass: q, detail: d, index: 0, doors } as unknown as MassSite;
  for (const w of d.walls) {
    const P = plans.get(w);
    if (!P || (P.kind !== 'side' && P.kind !== 'rear')) continue;
    for (const o of D.windows(dry, w)) if (o.zone === 'main') P.cells.push({ s: o.s, y: o.y0, row: Math.round((o.y0 - SILL) / STOREY) });
  }
}

class Pen {
  k: MassSite; e: Edge;
  constructor(k: MassSite, e: Edge) { this.k = k; this.e = e; }
  use(f: Surf) { this.k.m.paint(f); return this; }
  p(s: number, y: number, o: number) { return at(this.e, s, y, o); }
  f(pts: R3[], ds: number, dy: number, dO: number) {
    const e = this.e;
    this.k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dO, dy, e.tz * ds + e.nz * dO);
  }
  front(a: number, b: number, y0: number, y1: number, o: number) { this.k.m.wall(this.e, a, b, y0, y1, a, y0, o); }
  poly(pts: Q[], o: number) { this.f(pts.map(([s, y]) => [s, y, o]), 0, 0, 1); }
  side(s: number, y0: number, y1: number, o0: number, o1: number, dir: number) { this.f([[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], dir, 0, 0); }
  flat(a: number, b: number, y: number, o0: number, o1: number, dir = 1) { this.f([[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], 0, dir, 0); }
  box(a: number, b: number, y0: number, y1: number, o1: number, o0 = 0, under = true) {
    this.front(a, b, y0, y1, o1);
    if (this.k.lod >= 2 || (this.k.lod === 1 && o1 - o0 < 0.4)) return;
    if (!this.k.lod || y1 - y0 > 0.4) { this.side(a, y0, y1, o0, o1, -1); this.side(b, y0, y1, o0, o1, 1); }
    this.flat(a, b, y1, o0, o1);
    if (under) this.flat(a, b, y0, o0, o1, -1);
  }
  slab(pts: Q[], o0: number, o1: number) {
    this.poly(pts, o1);
    if (this.k.lod >= 1) return;
    const cs = pts.reduce((t, q) => t + q[0], 0) / pts.length, cy = pts.reduce((t, q) => t + q[1], 0) / pts.length;
    pts.forEach((q, i) => {
      const r = pts[(i + 1) % pts.length];
      this.f([[q[0], q[1], o0], [r[0], r[1], o0], [r[0], r[1], o1], [q[0], q[1], o1]], (q[0] + r[0]) / 2 - cs, (q[1] + r[1]) / 2 - cy, 0);
    });
  }
  bar(path: Q[], w: number, o: number) {
    for (let i = 0; i + 1 < path.length; i++) {
      const [a, b] = [path[i], path[i + 1]], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = (-(b[1] - a[1]) / l) * w / 2, ny = ((b[0] - a[0]) / l) * w / 2;
      this.poly([[a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], [b[0] + nx, b[1] + ny], [a[0] + nx, a[1] + ny]], o);
    }
  }
  run(a: number, b: number, prof: Q[]) {
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
      this.f([[a, y0, o0], [b, y0, o0], [b, y1, o1], [a, y1, o1]], 0, o0 - o1, y1 - y0);
    }
    const cap: Q[] = [[0, prof[0][1]], ...prof, [0, prof[prof.length - 1][1]]];
    for (const [s, g] of [[a, -1], [b, 1]] as Q[]) this.f(cap.map(([o, y]) => [s, y, o]), g, 0, 0);
  }
}

function between(a: number, b: number, gaps: Q[]): Q[] {
  const out: Q[] = [];
  for (const [p, q] of [...gaps].sort((u, v) => u[0] - v[0])) { if (p > a + 0.05) out.push([a, Math.min(p, b)]); a = Math.max(a, q); if (a >= b) break; }
  if (b > a + 0.05) out.push([a, b]);
  return out;
}
function rail(P: Pen, path: R3[], h = 0.95) {
  const k = P.k;
  P.use(WHITE);
  for (let i = 0; i + 1 < path.length; i++) {
    const A = path[i], B = path[i + 1], len = Math.hypot(B[0] - A[0], B[2] - A[2]);
    if (len < 0.05) continue;
    const q = (t: number, up: number): R3 => [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t + up, A[2] + (B[2] - A[2]) * t];
    const ns = -(B[2] - A[2]) / len, nO = (B[0] - A[0]) / len;
    if (k.col) { P.f([q(0, 0), q(1, 0), q(1, h), q(0, h)], ns, 0, nO); continue; }
    const strip = (t0: number, t1: number, u0: number, u1: number) => { for (const g of [-1, 1]) P.f([q(t0, u0), q(t1, u0), q(t1, u1), q(t0, u1)], ns * g, 0, nO * g); };
    if (k.lod) { strip(0, 1, h - 0.12, h); continue; }
    k.m.beam(P.p(...q(0, h)), P.p(...q(1, h)), 0.05);
    strip(0, 1, 0.1, 0.15);
    const n = Math.max(1, Math.round(len / (k.close ? 0.16 : 0.3))), dw = (k.close ? 0.013 : 0.02) / len;
    for (let j = 0; j <= n; j++) {
      if (j === 0 || j === n || j % 9 === 0) { const p = P.p(...q(j / n, 0)); k.m.box(p[0], p[1], p[2], 0.06, h, 0.06, P.e.tx, P.e.tz, 3); }
      else strip(j / n - dw, j / n + dw, 0.12, h);
    }
  }
}

const groundAt = (k: MassSite, e: Edge, s: number, o: number) => k.groundY(...pt2(e, s, o));
const arc = (c: number, y: number, r: number, n: number, t0 = 0, t1 = 2 * Math.PI): Q[] =>
  Array.from({ length: n + 1 }, (_, i): Q => { const t = t0 + ((t1 - t0) * i) / n; return [c + Math.cos(t) * r, y + Math.sin(t) * r]; });

const eaveProfile = (top: number, lod: number): Q[] => {
  const y = top - 0.42, bed = top - 0.24, d = 0.56;
  return lod >= 2 ? [[0.3, y + 0.15], [d, top + 0.05]] : lod ? [[0, y + 0.1], [d, bed], [d, top + 0.08]]
    : [[0, y], [0.05, y], [0.05, bed - 0.04], [0.1, bed], [d - 0.1, bed], [d - 0.1, top - 0.06], [d, top + 0.02], [d, top + 0.12], [0, top + 0.08]];
};

function eave(k: MassSite, walls: Wall[]) {
  const top = k.mass.y1, prof = eaveProfile(top, k.lod);
  const gap = (w: Wall): Q | undefined => (isFront(w) ? [C - w.e.a[1] - 2.5, C - w.e.a[1] + 2.5] : undefined);
  k.m.paint(WHITE).sweep(k.mass.poly[0], prof, undefined, (i) => { const w = walls[i], g = w && gap(w); return g ? [[g[0] / w.e.len, g[1] / w.e.len]] : []; });
  if (k.lod >= 2) return;
  for (const w of walls) {
    const G = gap(w);
    if (!G) continue;
    const P = new Pen(k, w.e).use(WHITE);
    for (const [s, g] of [[G[0], 1], [G[1], -1]] as Q[]) P.f([[s, top - 0.42, 0], [s, top - 0.24, 0.46], [s, top + 0.02, 0.56], [s, top + 0.12, 0.56], [s, top + 0.08, 0]], g, 0, 0);
  }
}

function gable(k: MassSite, w: Wall) {
  const G = w.fit?.crests.find((q) => q.kind === 'gable');
  if (!G) return;
  const P = new Pen(k, w.e), c = (G.s0 + G.s1) / 2, hw = (G.s1 - G.s0) / 2, slope = G.rise / hw, lod = k.lod;
  const y = (x: number) => G.y + G.rise - x * slope;
  const prof: Q[] = lod >= 2 ? [[-0.2, 0.6], [0.3, 0.6]] : lod ? [[-0.3, 0.02], [-0.1, 0.62], [0.3, 0.62], [0.3, -0.2]]
    : [[-0.36, 0.02], [-0.36, 0.14], [-0.24, 0.14], [-0.18, 0.22], [-0.14, 0.5], [0.1, 0.5], [0.18, 0.64], [0.32, 0.64], [0.32, -0.2]];
  for (const g of [-1, 1]) {
    const x = hw + 0.1, pt = (u: number, [dy, o]: Q): R3 => [c + g * u, y(u) + dy, o];
    P.use(WHITE);
    for (let i = 0; i + 1 < prof.length; i++) {
      const A = prof[i], B = prof[i + 1];
      if (i === prof.length - 2 && lod < 2) P.use(w.style.roof);
      P.f([pt(x, A), pt(0, A), pt(0, B), pt(x, B)], g * slope * (A[1] - B[1]), A[1] - B[1], B[0] - A[0]);
    }
    if (lod < 2) { P.use(WHITE); P.f([...prof.map((p) => pt(x, p)), pt(x, [prof[0][0], -0.2])], g, 0, 0); }
  }
  const L = G.gable?.lights;
  if (!L) return;
  const r = L.win.w / 2, cy = L.y + L.win.sill + r, n = lod ? 8 : k.close ? 24 : 16;
  const ring: Q[] = lod ? [[r - 0.03, 0.16], [r + 0.32, 0.16]] : [[r - 0.04, 0.05], [r - 0.04, 0.12], [r + 0.08, 0.14], [r + 0.1, 0.2], [r + 0.26, 0.22], [r + 0.32, 0.16], [r + 0.32, 0.02]];
  P.use(WHITE);
  if (lod >= 2) { P.poly(arc(c, cy, r + 0.3, 6).slice(0, 6), 0.1); return; }
  for (let i = 0; i + 1 < ring.length; i++) {
    const A = arc(c, cy, ring[i][0], n), B = arc(c, cy, ring[i + 1][0], n), dr = ring[i + 1][0] - ring[i][0], dO = ring[i + 1][1] - ring[i][1];
    for (let j = 0; j < n; j++) {
      const t = ((j + 0.5) / n) * 2 * Math.PI;
      P.f([[...A[j], ring[i][1]], [...A[j + 1], ring[i][1]], [...B[j + 1], ring[i + 1][1]], [...B[j], ring[i + 1][1]]], -Math.cos(t) * dO, -Math.sin(t) * dO, dr);
    }
  }
}

function courses(k: MassSite, walls: Wall[]) {
  const gap = (w: Wall): Q[] => (isEnd(w) ? [[w.e.len / 2 - 0.85, w.e.len / 2 + 0.85]] : isFront(w) ? [[C - w.e.a[1] - VH, C - w.e.a[1] + VH]] : []);
  k.m.paint(LIME).sweep(k.mass.poly[0], k.lod ? [[0.07, BELT0], [0.07, BELT1]] : [[0, BELT0], [0.07, BELT0], [0.07, BELT1], [0, BELT1 + 0.03]], undefined,
    (i) => { const w = walls[i]; return w ? gap(w).map(([a, b]): Q => [a / w.e.len, b / w.e.len]) : []; });
  if (k.lod) return;
  for (const w of walls) {
    const plan = plans.get(w);
    if (!plan || plan.kind === 'rear') continue;
    const P = new Pen(k, w.e).use(BASE), top = 3.4;
    const open = [...gap(w), ...plan.doors.map((d): Q => [d.s - d.w / 2 - 0.1, d.s + d.w / 2 + 0.1])];
    for (const [a, b] of between(0, w.e.len, open)) { P.front(a, b, k.mass.foot - 0.8, top, 0.05); P.flat(a, b, top, 0, 0.05); }
  }
}

function units(k: MassSite, w: Wall, plan: Plan) {
  const P = new Pen(k, w.e), seen = plan.kind === 'front' || plan.kind === 'court', share = seen ? 0.55 : 0.45;
  if (!seen && !k.close) return;
  for (const { s, y, row } of plan.cells) {
    const [x, z] = pt2(w.e, s);
    if (hash(Math.round(x * 3), Math.round(z * 3 + y * 7)) > share) continue;
    if (plan.kind === 'front' && row === 1 && Math.abs(z - C) < 11) continue;
    const a = s - 0.29, b = s + 0.29, y0 = y + 0.2, y1 = y0 + 0.36, o = 0.3;
    P.use(AC); P.front(a, b, y0, y1, o);
    if (!seen) { P.flat(a, b, y0, 0, o, -1); P.use(GRILLE); P.front(a + 0.05, b - 0.05, y0 + 0.05, y1 - 0.05, o + 0.005); continue; }
    P.use(AC2);
    P.side(a, y0, y1, -0.08, o, -1); P.side(b, y0, y1, -0.08, o, 1);
    P.flat(a, b, y0, -0.08, o, -1);
    P.use(WHITE2); P.front(s - WW / 2 + 0.06, s + WW / 2 - 0.06, y + 0.05, y0, -0.07);
    if (k.close) {
      P.front(s - WW / 2 + 0.06, s + WW / 2 - 0.06, y0, y1 + 0.08, -0.07);
      P.use(AC); P.flat(a, b, y1, -0.08, o);
      P.use(AC2);
      for (const g of [-1, 1]) P.f([[s, y0, 0], [s, y0, o - 0.08], [s, y - 0.05, 0]], g, 0, 0);
    }
    P.use(GRILLE); P.front(a + 0.05, b - 0.05, y0 + 0.05, y1 - 0.05, o + 0.005);
  }
}

function spout(k: MassSite, w: Wall, s: number, to?: number) {
  const P = new Pen(k, w.e).use(WHITE), g = to ?? groundAt(k, w.e, s, 0.3) - 0.2, top = k.mass.y1 - 0.24, head = k.mass.y1 - 0.72;
  P.box(s - 0.06, s + 0.06, g, head - 0.3, 0.22, 0.1, false);
  if (k.lod) return;
  P.box(s - 0.06, s + 0.06, head, top, 0.3, 0.18, false);
  P.box(s - 0.2, s + 0.2, head - 0.26, head - 0.06, 0.38);
  P.box(s - 0.23, s + 0.23, head - 0.06, head, 0.41);
  P.box(s - 0.12, s + 0.12, head - 0.34, head - 0.26, 0.3);
  if (k.close) for (let y = g + 2; y < head - 1.5; y += STOREY) P.box(s - 0.11, s + 0.11, y, y + 0.06, 0.25, 0);
}

function spouts(k: MassSite, walls: Wall[]) {
  if (k.lod >= 2) return;
  for (const w of walls) {
    const plan = plans.get(w), e = w.e;
    if (!plan) continue;
    if (plan.kind === 'front') {
      const c = C - e.a[1], bw = Math.min(BAY, (e.len / 2 - GAP - 0.6) / 15 + 0.05);
      for (const g of [-1, 1]) spout(k, w, c + g * (GAP + 9.5 * bw));
    } else if (plan.kind === 'court') spout(k, w, e.a[0] > e.b[0] ? 0.5 + 5 * 1.68 : e.len - 0.5 - 5 * 1.68);
    else if (!k.lod && e.len > 12) {
      const row = plan.cells.filter((q) => q.row === 3).map((q) => q.s).sort((a, b) => a - b);
      const i = Math.floor(row.length / 2);
      if (i < 1 || row[i] - row[i - 1] > 2) continue;
      const s = (row[i] + row[i - 1]) / 2, r = w.runs.find((q) => s > q.s0 && s < q.s1);
      if (r && !plan.doors.some((d) => Math.abs(d.s - s) < 1.5)) spout(k, w, s, r.hide > 0 ? r.hide : undefined);
    }
  }
}

function fold(k: MassSite, inside: (x: number, y: number, z: number) => boolean, surf?: (s: number) => boolean) {
  if (k.col || k.lod) return;
  const { f, idx, c } = k.m;
  for (let i = k.m.ni - 3; i >= 0; i -= 3) {
    const v = idx[i];
    if (surf && !surf(c[v * 4 + 3])) continue;
    let all = true;
    for (let j = 0; j < 3 && all; j++) { const q = idx[i + j] * 10; all = inside(f[q], f[q + 1], f[q + 2]); }
    if (all) idx[i + 1] = idx[i + 2] = v;
  }
}
function dropLamp(k: MassSite, d: Door) {
  const [cx, cz] = pt2(d.wall.e, d.s + d.w / 2 + 0.45, 0.12), y = d.ground + d.rise + 1.8;
  fold(k, (x, h, z) => h > y - 0.03 && h < y + 0.39 && Math.abs(x - cx) < 0.16 && Math.abs(z - cz) < 0.16, (s) => s === SURF.lamp || s === SURF.metal);
}

function chimney(k: MassSite) {
  if (k.col || k.lod) return;
  const r = k.mass.poly[0], top = k.mass.y1, xs = r.map((p) => p[0]), zs = r.map((p) => p[1]);
  const x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs);
  fold(k, (x, y, z) => y > top + 0.01 && y < top + 0.7 && x > x0 && x < x1 && z > z0 && z < z1);
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2;
  k.m.paint(k.detail.style.wall).box(cx, top - 0.5, cz, x1 - x0 + 0.12, 0.26, z1 - z0 + 0.12, 1, 0, 0);
}

function casing(P: Pen, d: Door, y: number, j = 0.16) {
  const a = d.s - d.w / 2, b = d.s + d.w / 2, head = y + d.h;
  P.use(WHITE);
  P.box(a - j, a, y, head, 0.2, 0, false); P.box(b, b + j, y, head, 0.2, 0, false);
  P.box(a - j - 0.03, b + j + 0.03, head, head + j + 0.04, 0.23);
}

function sideStair(k: MassSite, d: Door) {
  const e = d.wall.e, P = new Pen(k, e), c = C - e.a[1], g = d.s > c ? 1 : -1;
  const inner = c + g * VH, outer = d.s + g * 0.95, a = Math.min(inner, outer), b = Math.max(inner, outer);
  const top = STAIR + 0.01, land = 2.5, tr = 0.32, n = 5, end = land + (n - 1) * tr;
  const low = porchY(k, e, d.s - c, end + 0.3), r = (top - low) / n, foot = Math.min(low, d.ground) - 1;
  P.use(STEP); P.flat(a, b, top, 0, land);
  if (k.col || k.lod) {
    P.f([[a, top, land], [b, top, land], [b, low - 0.04, end + tr], [a, low - 0.04, end + tr]], 0, 1, 0);
    P.use(STEP2); P.f([[outer, foot, 0], [outer, foot, end + tr], [outer, low, end + tr], [outer, top, land], [outer, top, 0]], g, 0, 0);
  } else for (let i = 0; i < n; i++) {
    const o0 = i ? land + (i - 1) * tr : 0, o1 = land + i * tr, y = top - i * r;
    if (i) { P.use(STEP); P.flat(a, b, y, o0, o1); }
    P.use(STEP2); P.front(a, b, i === n - 1 ? foot : y - r, y, o1); P.side(outer, foot, y, o0, o1, g);
  }
  if (k.lod >= 2 && !k.col) return;
  const s = outer - g * 0.07;
  rail(P, [[s, top, 0.1], [s, top, land], [s, low + r, end]]);
  if (k.col) return;
  dropLamp(k, d);
  casing(P, d, top);
  const l = d.s - d.w / 2, rr = d.s + d.w / 2, hd = top + d.h;
  P.front(l, l + 0.12, top, hd, 0.13); P.front(rr - 0.12, rr, top, hd, 0.13);
  P.front(l + 0.12, rr - 0.12, top, top + 0.25, 0.13); P.front(l + 0.12, rr - 0.12, hd - 0.12, hd, 0.13);
  if (k.lod) return;
  const ls = d.s + g * (d.w / 2 + 0.4);
  P.use(IRON); P.box(ls - 0.1, ls + 0.1, top + 2.1, top + 2.16, 0.25);
  P.use(LAMP); P.box(ls - 0.08, ls + 0.08, top + 1.8, top + 2.1, 0.22, 0.05);
  const t = inner + g * 0.1;
  k.m.paint(WHITE).beam(P.p(t, top + 0.9, land - 0.6), P.p(t, top + 0.9, land), 0.05);
  k.m.beam(P.p(t, top + 0.9, land), P.p(t, low + r + 0.9, end), 0.05);
}

function porchY(k: MassSite, e: Edge, u: number, o: number) {
  const main = k.model.doors?.find((d) => d.mass === VEST), deck = (main ? main.ground + main.rise : 3.38) + 0.07;
  const fall = Math.max(0, Math.abs(u) - 6) * 0.07 + Math.max(0, VD - o) * 0.07;
  return Math.max(groundAt(k, e, C - e.a[1] + u, o) + 0.07, deck - fall);
}

const APPROACH: Q[] = [[-4.6, 18.2], [-3.6, 21.6], [4.4, 21.6], [5.8, 18.1]];
const PAST_BED: Q[] = [[5.8, 18.1], [10.4, 18.1], [11.6, 19.26]];
const COURT: Q[] = [[11.6, 19.26], [13.8, 21.4], [22.4, 21.4], [24.8, 19]];

function forecourt(k: MassSite, w: Wall) {
  if (k.lod >= 2 && !k.col) return;
  const e = w.e, P = new Pen(k, e), c = C - e.a[1];
  const q = (u: number, o: number, up = 0): R3 => [c + u, porchY(k, e, u, o) + up, o];
  const W = 10.6, E = 11, A = 4.6;
  const h = 0.015;
  const joint = (u0: number, o0: number, u1: number, o1: number) => {
    const du = u0 === u1 ? h : 0, dO = o0 === o1 ? h : 0;
    P.use(JOINT); P.f([q(u0 - du, o0 - dO, 0.006), q(u0 + du, o0 + dO, 0.006), q(u1 + du, o1 + dO, 0.006), q(u1 - du, o1 - dO, 0.006)], 0, 1, 0);
  };
  const slab = (u0: number, u1: number, o0: number, o1: number) => {
    const step = k.lod ? 8 : 2, nu = Math.max(1, Math.round((u1 - u0) / step)), no = Math.max(1, Math.round((o1 - o0) / step));
    const U = (i: number) => u0 + ((u1 - u0) * i) / nu, O = (j: number) => o0 + ((o1 - o0) * j) / no;
    for (let i = 0; i < nu; i++) for (let j = 0; j < no; j++) {
      P.use(PAVE); P.f([q(U(i), O(j)), q(U(i + 1), O(j)), q(U(i + 1), O(j + 1)), q(U(i), O(j + 1))], 0, 1, 0);
      if (k.close) { joint(U(i), O(j), U(i), O(j + 1)); joint(U(i), O(j), U(i + 1), O(j)); }
    }
  };
  const plaza = (edge: Q[], from: number, m: number, ends: [boolean, boolean]) => {
    const rows: Q[] = [];
    for (let i = 0; i + 1 < edge.length; i++) {
      const [u0, o0] = edge[i], [u1, o1] = edge[i + 1], n = Math.max(1, Math.round((u1 - u0) / (k.lod ? 8 : 2.2)));
      for (let j = 0; j < n; j++) rows.push([u0 + ((u1 - u0) * j) / n, o0 + ((o1 - o0) * j) / n]);
    }
    rows.push(edge[edge.length - 1]);
    if (k.lod) m = 1;
    const at_ = ([u, o]: Q, j: number): Q => [u, from + ((o - from) * j) / m];
    const lip = (A0: Q, B0: Q, du: number, dO: number) => {
      P.use(PAVE); P.f([q(...A0), q(...B0), q(B0[0] + du, B0[1] + dO, -0.14), q(A0[0] + du, A0[1] + dO, -0.14)], du, 1, dO);
    };
    for (let i = 0; i + 1 < rows.length; i++) {
      for (let j = 0; j < m; j++) {
        const a = at_(rows[i], j), b = at_(rows[i + 1], j), d = at_(rows[i + 1], j + 1), f = at_(rows[i], j + 1);
        P.use(PAVE); P.f([q(...a), q(...b), q(...d), q(...f)], 0, 1, 0);
        if (k.close) joint(...a, ...f);
        if (k.close && j && a[1] === b[1]) joint(...a, ...b);
      }
      if (!k.lod) lip(rows[i], rows[i + 1], 0, 0.5);
    }
    if (!k.lod) for (let j = 0; j < m; j++) {
      const L = rows[rows.length - 1];
      if (ends[0]) lip(at_(rows[0], j), at_(rows[0], j + 1), -0.4, 0);
      if (ends[1]) lip(at_(L, j), at_(L, j + 1), 0.4, 0);
    }
  };
  const curb = (u0: number, o0: number, u1: number, o1: number, up = 0.06) => {
    const len = Math.hypot(u1 - u0, o1 - o0), n = k.lod ? 1 : Math.max(1, Math.ceil(len / 4)), nu = (-(o1 - o0) / len) * 0.1, no = ((u1 - u0) / len) * 0.1;
    const p = (i: number, g: number, y: number) => q(u0 + ((u1 - u0) * i) / n + nu * g, o0 + ((o1 - o0) * i) / n + no * g, y);
    P.use(STEP);
    for (let i = 0; i < n; i++) {
      for (const g of [-1, 1]) P.f([p(i, g, -0.8), p(i + 1, g, -0.8), p(i + 1, g, up), p(i, g, up)], nu * g, 0, no * g);
      P.f([p(i, -1, up), p(i + 1, -1, up), p(i + 1, 1, up), p(i, 1, up)], 0, 1, 0);
    }
  };
  const line = (pts: Q[]): R3[] => {
    const out: R3[] = [q(pts[0][0], pts[0][1], 0.05)];
    for (let i = 1; i < pts.length; i++) {
      const [u0, o0] = pts[i - 1], [u1, o1] = pts[i], n = k.lod || k.col ? 1 : Math.max(1, Math.ceil(Math.hypot(u1 - u0, o1 - o0) / 6));
      for (let j = 1; j <= n; j++) out.push(q(u0 + ((u1 - u0) * j) / n, o0 + ((o1 - o0) * j) / n, 0.05));
    }
    return out;
  };
  const fence = (pts: Q[]) => {
    if (!k.col) for (let i = 1; i < pts.length; i++) curb(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1]);
    rail(P, line(pts), 0.95);
  };
  if (!k.col) {
    slab(-W, W, VD, E);
    slab(-W, -VH, 0, VD); slab(VH, W, 0, VD);
    plaza(APPROACH, E, 4, [true, false]);
    plaza(PAST_BED, 14.8, 2, [false, false]);
    plaza(COURT, E, 4, [false, true]);
  }
  for (const g of [-1, 1]) {
    const far = g < 0 ? c : e.len - c;
    fence([[g * W, 0.05], [g * W, 4.4]]);
    fence([[g * W, 6.6], [g * W, E], [g * A, E]]);
    fence([[g * W, E], [g * (far - 0.05), E]]);
  }
}

function vestibule(k: MassSite) {
  if (k.col || k.lod >= 2) return;
  for (const d of k.doors) dropLamp(k, d);
  for (const w of k.detail.walls) {
    const panels = (w.fit?.panels ?? []).filter((p) => !p.blank && p.win);
    if (!panels.length) continue;
    const P = new Pen(k, w.e);
    if (w.e.nx > -0.9) {
      const p = panels[0], a = p.s0, b = p.s1, t = 0.05;
      P.use(WHITE);
      P.box(a - t, b + t, p.y1 - 0.1, SOFFIT, 0.1); P.box(a - t, b + t, p.y0 - 0.06, p.y0 + 0.08, 0.1);
      for (let i = 0; i <= p.n; i++) { const s = p.a + i * p.bw; P.box(s - t, s + t, p.y0, p.y1, 0.08, 0, false); }
      P.use(CREAM); P.front(a, b, STAIR - 1.2, p.y0, 0.03);
      if (!k.lod) { P.use(SEAM); P.front((a + b) / 2 - 0.012, (a + b) / 2 + 0.012, STAIR - 1.2, p.y0, 0.035); }
      continue;
    }
    const a = Math.min(...panels.map((p) => p.s0)), b = Math.max(...panels.map((p) => p.s1));
    const low = Math.min(...panels.map((p) => p.y0)), mid = Math.max(...panels.map((p) => p.y0));
    const n = 12, bw = (b - a) / n, t = 0.05, o = 0.2;
    P.use(FRAME);
    P.box(a - 0.12, b + 0.12, SOFFIT - 0.16, SOFFIT + 0.02, o);
    P.box(a - 0.12, b + 0.12, mid - 0.04, mid + 0.14, o + 0.005);
    for (let i = 0; i <= n; i++) {
      const s = a + i * bw, edge = i === 0 || i === n ? 0.12 : t;
      if (k.lod && i % 2) continue;
      P.box(s - edge, s + edge, mid, SOFFIT, o, 0, false);
      if (i % 4 !== 2) { const j = i % 2 ? 0.12 : edge; P.box(s - j, s + j, low - 0.2, mid, o, 0, false); }
    }
    for (const p of panels) if (p.y0 < mid - 0.1) {
      P.box(p.s0, p.s1, low - 0.3, low + 0.22, o - 0.01, 0, false);
      if (!k.lod) { P.box(p.s0, p.s1, mid - 0.14, mid, o - 0.01); P.box(p.s0, p.s1, low + 0.95, low + 1.07, o - 0.04); }
    }
    if (k.lod) continue;
    for (const d of k.doors) {
      const y = d.ground + d.rise, s0 = d.s - d.w / 2, s1 = d.s + d.w / 2, f = 0.14;
      P.use(FRAME);
      P.box(s0, s1, y, y + 0.24, f, 0.1, false); P.box(s0, s1, y + d.h - 0.14, mid, f, 0.1);
      P.box(s0, s1, y + 0.95, y + 1.07, f, 0.1);
      for (const [u, v] of [[s0, s0 + 0.1], [d.s - 0.09, d.s + 0.09], [s1 - 0.1, s1]] as Q[]) P.box(u, v, y, y + d.h, f + 0.005, 0.1, false);
      if (k.close) { P.use(STEEL); for (const g of [-1, 1]) P.box(d.s + g * 0.16 - 0.02, d.s + g * 0.16 + 0.02, y + 0.85, y + 1.3, f + 0.06, f); }
    }
  }
}

function build(k: MassSite) {
  if (k.index === VEST) return vestibule(k);
  if (k.mass.kind === 'chimney') return chimney(k);
  if (k.index !== 0) return;
  const walls = k.detail.walls.filter((w) => !w.ring), front = walls.find(isFront);
  if (!front) return;
  for (const d of k.doors) if (d.wall === front) sideStair(k, d);
  forecourt(k, front);
  if (k.col) return;
  eave(k, walls);
  gable(k, front);
  courses(k, walls);
  spouts(k, walls);
  if (k.lod >= 2) return;
  for (const d of k.doors) if (isEnd(d.wall)) casing(new Pen(k, d.wall.e), d, d.ground + d.rise, 0.14);
  if (k.lod) return;
  for (const w of walls) { const plan = plans.get(w); if (plan) units(k, w, plan); }
}

export default { id: 'osm:way/142439012', keepCorrections: true, arrange, draw: build, collide: build } satisfies Site;
