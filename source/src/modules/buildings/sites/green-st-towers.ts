
import type { Fit } from '../place.ts';
import { hasModelledFront } from '../realism/mf-standin.ts';
import { edgesOf, offsetRing } from '../poly.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as CW from '../realism/mf-craft-windows.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { site } from '../realism/mf-site-kit.ts';
import { returns, Face, JOINT, NO, bell, bend, fade, fluted, SEAM, girdle, joint, joints, noise, parkedCar, post, slope, strip, sunk, tube, upright } from './_green-st-towers-kit.ts';
import { MODE, ROOM, edgeAB, material, mixc, SURF, TRIM, at, cloneStyle, pt2, shade, type City, type Detail, type Door, type Edge, type Mass, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Style, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const dim = (a: Surf, k: number): Surf => ({ s: a.s, c: shade(a.c, k) });

let BRICK = sf(SURF.brick, 0xd4a184), WARM = BRICK, DARK = sf(SURF.brick, 0x5e4a44), MIX: Surf[] = [];
let SIDE = sf(SURF.stone, 0xd6cfc2);
const STONE = sf(SURF.concrete, 0xe8e4da), CANOPY = sf(SURF.concrete, 0xebe8e0);
let BASE = sf(SURF.block, 0xb3ab9d);
let STONEFACE = sf(SURF.block_split, 0x9a9894);
const BRICKC = '#d4a184';
function bricks() {
  BRICK = material('brick_blend', BRICKC, BRICK);
  WARM = sf(BRICK.s, 0xdcae90);
  DARK = sf(BRICK.s, 0x4c403c);
  MIX = [0xd27a52, 0xcc6e48, 0xd88a62, 0xc86a48, 0xd4825c, 0xdc9470, 0xc46444, 0xd67e58].map((c) => sf(BRICK.s, c));
  SIDE = material('cast_stone_smooth', '#d6cfc2', SIDE);
  BASE = material('concrete_block_painted', '#b3ab9d', BASE);
  STONEFACE = material('stone_ledge', '#9c9a96', STONEFACE);
}
const hash = (a: number, b: number) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); };
const BAY = sf(SURF.stucco, 0xeceae6);
const FIELD = sf(SURF.stucco, 0x9a9894);
const PIER = sf(SURF.stucco, 0xf2f0ec);
const CASING = sf(SURF.stucco, 0xd6d4d0), TRIMS = sf(SURF.stucco, 0xf8f7f4);
const DECK = sf(SURF.membrane, 0x3e4044);
const PAVE = sf(SURF.concrete, 0xa9a7a2);
const FRAME = 0x2c4a44, WHITE = 0xf2f1ec, GLASS = 0x5d6c78, SKY = 0x7d93a8;
const GREENF = sf(SURF.metal, 0x2b4740), IRON = sf(SURF.metal, 0x2a2b2c), LAMP = sf(SURF.lamp, 0xffd7a0);

const O: XZ = [-233.3, -320.2], LEN = Math.hypot(56.1, 0.5), DX = 56.1 / LEN, DZ = -0.5 / LEN;
export const world = (u: number, v: number): XZ => [Math.round((O[0] + DX * u + DZ * v) * 1000) / 1000, Math.round((O[1] + DZ * u - DX * v) * 1000) / 1000];
const local = (p: XZ): XZ => { const x = p[0] - O[0], z = p[1] - O[1]; return [x * DX + z * DZ, x * DZ - z * DX]; };

const DECKY = 8.2, CROWN = 9.0, TOPY = 26.5, TPAR = 0.8;
const BAYW = 4.3, BAYD = 0.8;

interface Run { a: XZ; b: XZ; n: number; lift?: number[] }
const RUNS: Run[] = [
  { a: [4.4, 4.4], b: [17.4, 4.4], n: 1 },
  { a: [22.0, 4.4], b: [50.4, 4.4], n: 3, lift: [0, 0.7, 0] },
  { a: [53.2, 23.6], b: [53.2, 42.6], n: 2 },
  { a: [41.8, 51.2], b: [22.6, 51.2], n: 2 },
  { a: [2.0, 50.6], b: [2.0, 23.2], n: 3 },
  { a: [4.4, 23.2], b: [4.4, 4.4], n: 2 },
];
const STAIR = [50.4, 14.4, 55.9, 23.6], STAIR2 = [16.0, 50.0, 22.6, 53.4];
const COURT = [22.4, 22.4, 32.8, 32.6];
const GYM = [50.4, 0.1, 55.9, 14.4], GYMTOP = 11.5;

interface Seg { a: XZ; b: XZ; kind: 'bay' | 'flank' | 'cheek' | 'plain'; run?: number; unit?: number; left?: boolean; first?: boolean; last?: boolean }

function outline(): Seg[] {
  const out: Seg[] = [];
  let cur: XZ = RUNS[0].a;
  const to = (b: XZ, s: Omit<Seg, 'a' | 'b'> = { kind: 'plain' }) => { if (Math.hypot(b[0] - cur[0], b[1] - cur[1]) > 0.01) out.push({ a: cur, b, ...s }); cur = b; };
  const run = (i: number) => {
    const r = RUNS[i], L = Math.hypot(r.b[0] - r.a[0], r.b[1] - r.a[1]), t: XZ = [(r.b[0] - r.a[0]) / L, (r.b[1] - r.a[1]) / L], n: XZ = [t[1], -t[0]];
    const P = (s: number, o: number): XZ => [r.a[0] + t[0] * s + n[0] * o, r.a[1] + t[1] * s + n[1] * o];
    const w = L / r.n, bw = Math.min(BAYW, w - 4.6);
    to(r.a);
    for (let k = 0; k < r.n; k++) {
      const o = r.lift?.[k] ?? 0, c = (k + 0.5) * w, m = { run: i, unit: k };
      to(P(k * w, o), { kind: 'cheek' });
      to(P(c - bw / 2, o), { kind: 'flank', ...m, left: true, first: k === 0 || o !== (r.lift?.[k - 1] ?? 0) });
      to(P(c - bw / 2, o + BAYD), { kind: 'cheek' });
      to(P(c + bw / 2, o + BAYD), { kind: 'bay', ...m });
      to(P(c + bw / 2, o), { kind: 'cheek' });
      to(P((k + 1) * w, o), { kind: 'flank', ...m, left: false, last: k === r.n - 1 || o !== (r.lift?.[k + 1] ?? 0) });
    }
    to(r.b, { kind: 'cheek' });
  };
  run(0); to([17.4, 7.2]); to([22.0, 7.2]);
  run(1); to([50.4, 23.6]);
  run(2); to([41.8, 42.6]);
  run(3); to([22.6, 50.6]);
  run(4); run(5);
  return out;
}
const rect = (r: number[]): XZ[] => [world(r[0], r[1]), world(r[2], r[1]), world(r[2], r[3]), world(r[0], r[3])];
export const PLAN = { tower: [outline().map((s) => world(...s.a)), rect(COURT)], stair: [rect(STAIR)], stair2: [rect(STAIR2)], gym: [rect(GYM)] };

export const ENTRY = { at: 53.95, w: 1.7, top: 3.25, depth: 1.6 };


class Pen {
  k!: MassSite; b!: MeshBuf; f = new Face(null!, null!); e!: Edge; Y = 0; lod = 0; fine = true; close = false; gr = 0; off = 0;
  set(k: MassSite, e: Edge, off = 0) { this.k = k; this.close = !!k.close; this.b = k.m; this.e = e; this.Y = k.model.base; this.lod = k.lod; this.fine = k.lod === 0 && k.fine; this.gr = k.gr; this.off = off; this.f.on(k.m, e, off); this.f.gr = k.gr; this.f.lite = !this.close; return this; }
  on(s: Surf, pattern = 0, k = 1) { this.f.du = this.f.dv = 0; return this.f.paint(s, pattern, k); }
  slab(s0: number, s1: number, y0: number, y1: number, d: number, skip = 0, back = 0) { this.f.slab(s0, s1, y0 + this.Y, y1 + this.Y, d, skip, back); }
  run(s0: number, s1: number, prof: XZ[], ends = 3) { this.f.run(s0, s1, prof.map(([o, y]) => [o, y + this.Y]), ends); }
  fade(s0: number, s1: number, y0: number, y1: number, o: number, k0: number, k1: number) { fade(this.f, s0, s1, y0 + this.Y, y1 + this.Y, o, k0, k1); }
  tube(pts: P3[], r: number, n = 6) { tube(this.b, pts.map((q) => this.p(...q)), r, n); }
  use(s: Surf) { this.b.paint(s, 0, this.gr); return this; }
  p(s: number, y: number, o: number): P3 { return at(this.e, s, y + this.Y, o + this.off); }
  face(s0: number, s1: number, y0: number, y1: number, o = 0.015) {
    if (s1 - s0 > 1e-3 && y1 - y0 > 1e-3) this.b.wall(this.e, s0, s1, y0 + this.Y, y1 + this.Y, s0, y0, o + this.off || 1e-4);
  }
  side(s: number, y0: number, y1: number, o0: number, o1: number, d: number) { this.b.faceTo([this.p(s, y0, o0), this.p(s, y0, o1), this.p(s, y1, o1), this.p(s, y1, o0)], this.e.tx * d, 0, this.e.tz * d); }
  flat(s0: number, s1: number, y: number, o0: number, o1: number, d: number) { this.b.faceTo([this.p(s0, y, o0), this.p(s1, y, o0), this.p(s1, y, o1), this.p(s0, y, o1)], 0, d, 0); }
  box(s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, skip = 0) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.face(s0, s1, y0, y1, o1);
    if (!(skip & 1)) this.side(s0, y0, y1, o0, o1, -1);
    if (!(skip & 2)) this.side(s1, y0, y1, o0, o1, 1);
    if (!(skip & 4)) this.flat(s0, s1, y1, o0, o1, 1);
    if (!(skip & 8)) this.flat(s0, s1, y0, o0, o1, -1);
  }
  mould(s0: number, s1: number, prof: XZ[], ends = true) {
    const e = this.e;
    for (let i = 0; i + 1 < prof.length; i++) {
      const [o0, y0] = prof[i], [o1, y1] = prof[i + 1], no = y1 - y0, ny = o0 - o1;
      this.b.faceTo([this.p(s0, y0, o0), this.p(s1, y0, o0), this.p(s1, y1, o1), this.p(s0, y1, o1)], e.nx * no, ny, e.nz * no);
    }
    if (ends) {
      const back = Math.min(prof[0][0], prof[prof.length - 1][0]);
      for (let i = 0; i + 1 < prof.length; i++) {
        const [o0, y0] = prof[i], [o1, y1] = prof[i + 1];
        if (y1 - y0 < 1e-3 || Math.max(o0, o1) - back < 1e-3) continue;
        for (const [s, d] of [[s0, -1], [s1, 1]]) this.b.faceTo([this.p(s, y0, back), this.p(s, y0, o0), this.p(s, y1, o1), this.p(s, y1, back)], e.tx * d, 0, e.tz * d);
      }
    }
  }
  flutes(s0: number, s1: number, y0: number, y1: number, o: number, n: number, share: number, a: Surf, k: number) {
    const w = (s1 - s0) / (n + 1), h = (w * share) / 2;
    let x = s0;
    for (let i = 1; i <= n; i++) {
      const c = s0 + i * w;
      this.use(a).face(x, c - h, y0, y1, o);
      this.use(dim(a, k)).face(c - h, c + h, y0, y1, o);
      x = c + h;
    }
    this.use(a).face(x, s1, y0, y1, o);
  }
  back(s0: number, s1: number, y0: number, y1: number, o: number) { this.b.faceTo([this.p(s0, y0, o), this.p(s1, y0, o), this.p(s1, y1, o), this.p(s0, y1, o)], -this.e.nx, 0, -this.e.nz); }
  beam(a: P3, b: P3, w: number) { this.b.beam(this.p(...a), this.p(...b), w); }
  down(s: number, y: number, o: number, r: number) { this.b.faceTo(Array.from({ length: 8 }, (_, i) => this.p(s + Math.cos(i * 0.7854) * r, y, o + Math.sin(i * 0.7854) * r)), 0, -1, 0); }
  poly(pts: XZ[], o: number) { this.b.faceTo(pts.map(([s, y]) => this.p(s, y, o)), this.e.nx, 0, this.e.nz); }
}


interface Glaze { id: number; win: Win }
type Draw = (k: MassSite, p: Pen) => void;
interface Built { draws: Draw[]; solids: ((p: Pen, k: MassSite) => void)[] }

const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

class Arranger {
  city: City; m: Model; reg: Reg; out: Built = { draws: [], solids: [] };
  ids = new Map<string, number>(); count = 0;
  constructor(city: City, m: Model, reg: Reg) { this.city = city; this.m = m; this.reg = reg; }

  glaze(o: Partial<Win> & Pick<Win, 'w' | 'h' | 'sill' | 'floorH'>): Glaze {
    const win: Win = { mode: MODE.punched, recess: 0.14, deep: true, cols: 1, rows: 1, trim: 0xe6e2da, trimBits: 0, frame: WHITE, frameW: 0.07, seed: 417, lit: 0.5, room: ROOM.home, band: 0, glass: GLASS, group: 1, shutter: 0x1e2c44, accent: 0x8a8478, fit: 1, uneven: 0, barred: true, ...o };
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return { id, win };
  }
  grid(w: Wall, g: Glaze, wall: Surf, a: number, bw: number, n: number, y: number, rows = 1) {
    const f = fitOf(w), s1 = a + n * bw, y0 = y + this.m.base, y1 = y0 + rows * g.win.floorH;
    f.cuts.push({ s0: a, s1, y0, y1 });
    f.panels.push({ src: {}, index: this.count++, s0: a, s1, y0, y1, wall, depth: 0, win: g.win, id: g.id, rows, n, bw, a, base: y0, pattern: 'punched', blank: false });
  }
  coat(w: Wall, s0: number, s1: number, y0: number, y1: number, wall: Surf) { fitOf(w).cuts.push({ s0, s1, y0: y0 <= 0 ? -1e4 : y0 + this.m.base, y1: y1 + this.m.base, coat: wall, blank: true }); }
  style(d: Detail, w: Wall, edit: (st: Style) => void) { const st = cloneStyle(w.style); edit(st); this.reg(d, st); w.style = st; w.bays = undefined; }
  draw(e: Edge, f: (p: Pen, k: MassSite) => void, off = 0) { this.out.draws.push((k, p) => f(p.set(k, e, off), k)); }
}

function quiet(st: Style, wall: Surf) {
  st.wall = { ...wall }; st.trim = { ...STONE }; st.trimGiven = true;
  st.cornice = 0; st.bands = false; st.second = undefined; st.plinthH = 0; st.exact = true;
  st.feat = new Set(['no_clutter', 'no_chimney', 'no_sign']);
  st.win = { ...st.win, mode: MODE.none }; st.pattern = 'none'; st.bays = undefined; st.top = undefined;
  if (st.ground) st.ground = { ...st.ground, wall: { ...wall }, win: { ...st.ground.win, mode: MODE.none }, second: undefined, street: false, frontOnly: false };
}


const SILL = 4.98, HEAD = 6.53, BAND = 0.14, FRIEZE = 8.11;
const INSET0 = 6.77, INSET1 = 27.98, ARC1 = 44.96, LOBBY = 50.95;

const BL = 1.6256 / 8, BC = 1.6256 / 24;

function brickField(p: Pen, s0: number, s1: number, y0: number, y1: number, tone = WARM) { p.use(tone).face(s0, s1, y0, y1, 0.006); }
function unit(p: Pen, c: number, r: number, s0: number, s1: number, tone: Surf) {
  const x = (c - (r & 1) * 0.5) * BL, y = r * BC;
  p.use(tone).face(Math.max(s0, x + 0.006), Math.min(s1, x + BL - 0.006), y + 0.006, y + BC - 0.006, 0.012);
}

const DIAPER = ['#####', '#####', '####.', '.#...', '#....', '...#.', '..#.#', '...#.', '#....', '.....', '....#', '.....', '#....'];
const darkAt = (d: number, a: number) => d < DIAPER.length && DIAPER[d][a] === '#';

function mixed(c: number, r: number, share: number) {
  const q = hash(c + 31, r - 17);
  if (q >= share * 2.2) return undefined;
  const n = noise(c * 0.4, r * 0.2), here = share * (0.2 + 2.0 * n * n * 1.6);
  return q < here ? MIX[Math.floor((q / here) * MIX.length)] : undefined;
}

function frieze(p: Pen, s0: number, s1: number, own: boolean, field = WARM) {
  const L = s1 - s0;
  if (L < 0.3 || p.lod > 1) return;
  const top = Math.floor(7.96 / BC) - 1, mid = Math.round((s0 + s1) / 2 / BL);
  if (!own || !p.fine) {
    p.on(field);
    p.fade(s0, s1, FRIEZE - 0.95, FRIEZE - 0.3, 0.012, 1, 0.8);
    p.fade(s0, s1, FRIEZE - 0.3, FRIEZE + 0.01, 0.012, 0.8, 0.55);
    if (p.lod) return;
    const n = Math.max(1, Math.round(L / (4 * BL))), w = L / n;
    p.use(sf(field.s, mixc(field.c, DARK.c, 0.6)));
    for (let i = 0; i < n; i++) {
      const x = s0 + (i + 0.5) * w, y = FRIEZE - 0.2, m = x + w / 2;
      p.poly([[x - w * 0.4, y], [x, y - 0.22], [x + w * 0.4, y]], 0.02);
      if (i < n - 1) p.poly([[m - 0.2, y - 0.4], [m, y - 0.55], [m + 0.2, y - 0.4], [m, y - 0.25]], 0.02);
    }
    return;
  }
  brickField(p, s0, s1, HEAD + BAND, FRIEZE + 0.01, field);
  const c0 = Math.floor(s0 / BL), c1 = Math.ceil(s1 / BL), alt = dim(DARK, 1.18);
  const turn = top & 1;
  p.use(DARK).face(s0, s1, (top - 1) * BC, FRIEZE, 0.012);
  for (let d = 2; (top - d) * BC >= HEAD + BAND; d++) {
    const r = top - d, y = r * BC, off = (r & 1) * 0.5;
    if (!p.close && d >= DIAPER.length) break;
    let from = -1;
    const flush = (c: number) => {
      if (from < 0) return;
      p.use(hash(from, r) > 0.7 ? alt : DARK).face(Math.max(s0, (from - off) * BL + 0.006), Math.min(s1, (c - off) * BL - 0.006), y + 0.006, y + BC - 0.006, 0.012);
      from = -1;
    };
    for (let c = c0; c <= c1; c++) {
      const pos = (((c - mid) * 2 - (r & 1) + turn) % 8 + 8) % 8;
      if (darkAt(d, Math.min(pos, 8 - pos))) { if (from < 0) from = c; continue; }
      flush(c);
      const tone = p.close && d > 8 ? mixed(c, r, 0.12) : undefined;
      if (tone) unit(p, c, r, s0, s1, tone);
    }
    flush(c1 + 1);
  }
}

function mottle(p: Pen, s0: number, s1: number, y0: number, y1: number, holes: number[][], share: number, field = WARM) {
  if (!p.close || s1 - s0 < 0.05) return;
  let x = s0;
  for (const [a, b] of [...holes].sort((m, n) => m[0] - n[0])) { brickField(p, x, Math.max(x, a), y0, y1, field); x = Math.max(x, b); }
  brickField(p, x, s1, y0, y1, field);
  for (let r = Math.ceil(y0 / BC); (r + 1) * BC <= y1; r++) for (let c = Math.floor(s0 / BL); c * BL < s1 + BL; c++) {
    const tone = mixed(c, r, share);
    if (!tone) continue;
    const a = (c - (r & 1) * 0.5) * BL, hit = holes.find(([h0, h1]) => a + BL > h0 && a < h1);
    if (!hit) unit(p, c, r, s0, s1, tone);
    else if (a < hit[0] - 0.06) unit(p, c, r, s0, hit[0], tone);
    else if (a + BL > hit[1] + 0.06) unit(p, c, r, hit[1], s1, tone);
  }
}

function soldiers(p: Pen, s0: number, s1: number, y0: number, y1: number, o = 0.012, tone = WARM) {
  if (s1 - s0 < 0.05) return;
  const f = p.on(tone), V = (s: number, y: number, k: number) => f.v(s, y + p.Y, o, 0, 0, 1, k, ((y - y0) / (y1 - y0)) * BL, s);
  p.b.q(V(s0, y0, 0.95), V(s1, y0, 0.95), V(s1, y1, 1), V(s0, y1, 1));
}

function gooseneck(p: Pen, x: number, y: number, D: number) {
  const size = 0.085, rim = y - 0.02, neck = rim + size * 1.4, o = D - 0.3, reach = D + 0.2, n = p.close ? 6 : 4;
  const pts: P3[] = [[x, y, o], ...bend([x, y + 0.08, o], [x, y + 0.5, o], [x, y + 0.36, (o + reach) / 2 + 0.05], n >> 1), ...bend([x, y + 0.36, (o + reach) / 2 + 0.05], [x, y + 0.3, reach], [x, neck, reach], n >> 1).slice(1)];
  p.use(IRON).tube(pts, p.close ? 0.016 : 0.02, 3);
  const [wx, wy, wz] = p.p(x, rim, reach);
  bell(p.b, wx, wy, wz, size, IRON, LAMP, p.close);
}

function stonePier(p: Pen, s0: number, s1: number, y0: number, plain = false) {
  const y1 = FRIEZE, w = s1 - s0, grounded = y0 < 1, d = 0.16;
  p.use(STONE);
  if (p.lod > 1) { if (!plain && grounded) p.face(s0, s1, y0, y1, 0.08); return; }
  if (grounded) {
    const t = 0.98, c = 0.045;
    if (p.fine) {
      const g = p.on(STONE), prof: XZ[] = [[s0 - 0.1, 0], [s0 - 0.1, 0.25 - c], [s0 - 0.1 + c, 0.25], [s1 + 0.1 - c, 0.25], [s1 + 0.1, 0.25 - c], [s1 + 0.1, 0]];
      const lo = p.Y + t - c, hi = p.Y + t, knee = p.Y + WALK + 0.4;
      upright(g, prof, p.Y + 0.1, knee, 0.72, 0.97); upright(g, prof, knee, lo, 0.97, 1);
      g.quad([s0 - 0.1 + c, lo, 0.25], [s1 + 0.1 - c, lo, 0.25], [s1 + 0.1 - c, hi, 0.25 - c], [s0 - 0.1 + c, hi, 0.25 - c], 0, 1, 1, 0.97);
      for (const [x, dir] of [[s0 - 0.1, -1], [s1 + 0.1, 1]]) {
        const i = x - dir * c;
        g.quad([x, lo, 0], [x, lo, 0.25 - c], [i, hi, 0.25 - c], [i, hi, 0], dir, 1, 0, 0.97);
        g.quad([x, lo, 0.25 - c], [i, lo, 0.25], [i, hi, 0.25 - c], [i, hi, 0.25 - c], dir, 1, 1, 0.97);
      }
      g.quad([s0 - 0.1 + c, hi, 0.25 - c], [s1 + 0.1 - c, hi, 0.25 - c], [s1 + 0.1 - c, hi, 0], [s0 - 0.1 + c, hi, 0], 0, 1, 0, 0.95);
    } else p.box(s0 - 0.1, s1 + 0.1, -0.5, t, 0, 0.25, 8);
    y0 = t;
  }
  if (!p.fine || plain) { p.box(s0, s1, y0, y1, 0, d, grounded ? 12 : 4); return; }
  if (!grounded) {
    const e = w * 0.16, f = p.on(STONE);
    upright(f, [[s0, 0], [s0, d - 0.04], [s0 + e - 0.04, d - 0.04], [s0 + e, d]], y0 + p.Y, y1 + p.Y);
    upright(f, [[s1 - e, d], [s1 - e + 0.04, d - 0.04], [s1, d - 0.04], [s1, 0]], y0 + p.Y, y1 + p.Y);
    p.flutes(s0 + e, s1 - e, y0, y1, d, 2, 0.45, STONE, 0.88);
    p.use(dim(STONE, 0.88));
    for (const y of [4.84, 6.67, 7.41]) if (y > y0 + 0.1) p.face(s0 + e, s1 - e, y, y + 0.015, d + 0.01);
    p.use(STONE).flat(s0, s1, y0, 0, d - 0.04, -1); p.flat(s0 + e - 0.04, s1 - e + 0.04, y0, d - 0.04, d, -1);
    return;
  }
  const a = w * 0.2, b = w * 0.36, f = p.on(STONE), cap = 7.45;
  const prof: XZ[] = p.close
    ? [[s0, 0], [s0, 0.092], [s0 + a, 0.092], [s0 + a + 0.01, 0.128], [s0 + b, 0.128], [s0 + b + 0.01, d]]
    : [[s0, 0], [s0, 0.1], [s0 + b, 0.1], [s0 + b, d]];
  const full: XZ[] = [...prof, ...prof.map(([s, o]): XZ => [s0 + s1 - s, o]).reverse()];
  if (p.close) { upright(f, full, y0 + p.Y, y0 + p.Y + 0.8, 0.84, 0.98); upright(f, full, y0 + p.Y + 0.8, cap + p.Y, 0.98, 1); }
  else upright(f, full, y0 + p.Y, cap + p.Y, 0.86, 1);
  p.use(STONE).flat(s0 + b, s1 - b, cap, 0.1, d, 1);
  const head: XZ[] = p.close ? prof.slice(0, 4) : [[s0, 0], [s0, 0.1]];
  upright(p.on(STONE), [...head, ...head.map(([s, o]): XZ => [s0 + s1 - s, o]).reverse()], cap + p.Y, y1 + p.Y, 0.97, 0.9);
}

const BAYS = 5, PITCH = 7.2, DRIVE = 3, DEEP = 14, RAIL = sf(SURF.metal, 0x3a3d40), SLAB = sf(SURF.concrete, 0xa6a39c);
const AMBER = sf(SURF.plain, 0xd9a91c), TUBE = sf(SURF.lamp, 0xeef2ff);

const CARS = [0x6e2c2a, 0x9a9ea2, 0x2f3f56];
const PARKED = [[2, 1, 0], [4, -1, 1], [1, -1, 2]];

function screen(p: Pen, a: number, b: number, y0: number, y1: number) {
  p.use(RAIL);
  for (const y of [y0, y0 + 1.05, y1 - 0.08]) p.box(a, b, y, y + 0.08, -0.22, -0.14, p.close ? 3 : 15);
  const m = p.close ? 22 : 10;
  for (let j = 1; j < m; j++) { const x = a + ((b - a) * j) / m; p.face(x - 0.025, x + 0.025, y0 + 0.08, y1 - 0.08, -0.18); }
}

function portal(p: Pen, a: number, b: number, g: number, top: number) {
  const D = 0.22, H = top + 0.62, S = dim(SIDE, 0.92);
  p.use(S).box(a - 0.5, a, g - 0.6, H, -0.4, D, 12); p.box(b, b + 0.5, g - 0.6, H, -0.4, D, 12); p.box(a, b, top, H, -0.4, D, 7);
}

function barrier(p: Pen, k: MassSite, a: number, b: number, g: number, o: number, up: number) {
  const c = (a + b) / 2;
  p.use(SLAB).box(c - 0.5, c + 0.5, g - 0.3, g + 0.2, o - 0.9, o + 2.3, 8);
  if (!k.col) p.back(c - 0.5, c + 0.5, g - 0.3, g + 0.2, o - 0.9);
  p.use(AMBER).box(c - 0.4, c + 0.4, g + 0.2, g + 1.25, o - 0.32, o, 8);
  if (k.col) return;
  const len = (b - a) / 2 - 0.5, t = up * 1.4;
  p.use(sf(SURF.plain, 0xe4e2da));
  for (const d of [-1, 1]) p.beam([c + d * 0.25, g + 1.1, o + 0.06], [c + d * (0.25 + Math.cos(t) * len), g + 1.1 + Math.sin(t) * len, o + 0.06], 0.09);
}

function lining(p: Pen, b: Garage.Bay, wall: Surf) {
  const f = p.on(wall), Y = p.Y, lo = Y + b.y - 1.2, hi = Y + b.top - 0.03, D = -b.depth, a = b.s0 + 0.04, c = b.s1 - 0.04;
  slope(f, [a, lo, 0], [a, hi, 0], [a, hi, D], [a, lo, D], 1, 0, 0, 1, 0.65, 1, 0.35);
  slope(f, [c, lo, 0], [c, hi, 0], [c, hi, D], [c, lo, D], -1, 0, 0, 1, 0.65, 1, 0.35);
  strip(f, b.s0, b.s1, lo, hi, D + 0.04, 0.5, 0.62, 0.4, 0.3);
  slope(p.on(sf(SURF.concrete, 0xb8b5ae)), [b.s0, hi, 0], [b.s1, hi, 0], [b.s1, hi, D], [b.s0, hi, D], 0, -1, 0, 1, 0.7, 1, 0.4);
}

function rear(A: Arranger, w: Wall, S: (u: number) => number) {
  const e = w.e, Y = A.m.base;
  const gAt = (s: number, o = 0.5) => A.city.groundY(...pt2(e, s, o)) - Y;
  const r0 = S(14.6), r1 = S(7.4), v = S(53.5);
  const high = Math.max(gAt(v, 1), gAt(v + 18, 1), gAt(v + 36, 1));
  const had = new Set(A.m.detail!.flatMap((d) => d.hollows ?? []));
  const hall = Garage.openBay(A.city, A.m, { wall: w, s0: v, s1: v + BAYS * PITCH, depth: DEEP, h: high - gAt(v + 18, 1) + 2.75 });
  const ramp = Garage.openBay(A.city, A.m, { wall: w, s0: r0, s1: r1, depth: 12, h: 3.0 });
  const lids = A.m.detail!.flatMap((d) => d.hollows ?? []).filter((h) => !had.has(h)).map((h) => { const lid = { top: h.top, roof: h.roof }; h.roof = []; return lid; });

  const floor = (p: Pen, b: Garage.Bay) => {
    p.use(sf(SURF.concrete, 0x74726d));
    const n = Math.ceil((b.s1 - b.s0) / 8), D = [0, 1, b.depth / 2, b.depth], V = (i: number, j: number) => { const s = b.s0 + ((b.s1 - b.s0) * i) / n, o = -D[j]; return p.p(s, gAt(s, o) + (j ? 0.08 : 0.01), o); };
    for (let i = 0; i < n; i++) for (let j = 0; j < 3; j++) p.b.faceTo([V(i, j), V(i + 1, j), V(i + 1, j + 1), V(i, j + 1)], 0, 1, 0);
  };
  const dress = (p: Pen, k: MassSite) => {
    if (k.col) for (const l of lids) for (const q of l.roof) p.b.faceTo(q.map(([x, z]): P3 => [x, l.top, z]), 0, -1, 0);
    else for (const b of [hall, ramp]) if (b) floor(p, b);
    if (hall) {
      const { y, top } = hall, ceil = top - 0.03, cols = Array.from({ length: BAYS - 1 }, (_, i) => v + (i + 1) * PITCH);
      if (!k.col) {
        lining(p, hall, BASE);
        p.use(dim(SLAB, 0.8)).box(hall.s0, hall.s1, ceil - 0.3, ceil, -7.95, -7.25, 7);
        for (const s of cols) p.box(s - 0.28, s + 0.28, ceil - 0.24, ceil, -DEEP, -0.78, 7);
      }
      for (const s of cols) for (const o of [-0.43, -7.6]) {
        const g = gAt(s, o);
        p.use(o < -1 ? dim(SLAB, 0.8) : SLAB).box(s - 0.35, s + 0.35, g - 0.6, ceil, o - 0.35, o + 0.35, 12);
      }
      const d0 = v + DRIVE * PITCH + 0.4, d1 = d0 + PITCH - 0.8;
      Garage.barrier(Garage.turned(Garage.frame(k.col ? k : { ...k, close: false }, e), 0, -4.4, 1, 0), d0, d1, { lanes: 2, raised: 0.85 });
      for (const [i, side, t] of PARKED) {
        const s = v + (i + 0.5) * PITCH + side * 1.5, nose = -DEEP + 1.1, fy = gAt(s, nose + 2.3) + 0.08;
        if (k.col) p.box(s - 0.9, s + 0.9, fy - 0.5, fy + 1.4, nose, nose + 4.5, 0);
        else parkedCar(p.b, p.p(s, fy, nose), -e.nx, -e.nz, CARS[t], t === 1, p.close);
      }
      for (let i = 0; i < BAYS; i++) {
        const m = v + (i + 0.5) * PITCH, a = v + i * PITCH + 0.35, b = a + PITCH - 0.7;
        if (!k.col) {
          p.use(TUBE);
          for (const o of [-3, -6.5, -10.5]) p.box(m - 0.6, m + 0.6, ceil - 0.12, ceil - 0.04, o - 0.08, o + 0.08, 7);
          p.use(sf(SURF.plain, 0xb8b6ae));
          for (const x of [m - 3, m, m + 3]) {
            const Q = (s: number, o: number) => p.p(s, gAt(s, o) + 0.1, o);
            p.b.faceTo([Q(x - 0.06, -8.4), Q(x + 0.06, -8.4), Q(x + 0.06, -13.8), Q(x - 0.06, -13.8)], 0, 1, 0);
          }
        }
        if (i === DRIVE) continue;
        if (k.col) { p.box(a, b, y - 1, top, -0.4, 0, 0); continue; }
        const kerb = Math.max(gAt(a), gAt(b)) + 0.45;
        p.use(dim(SIDE, 0.82)).box(a, b, y - 1, kerb, -0.35, 0.06, 11);
        p.back(a, b, y - 1, kerb, -0.35);
        screen(p, a, b, kerb, top - 0.33);
      }
    }
    if (ramp) {
      const c = (r0 + r1) / 2;
      barrier(p, k, r0 + 0.1, r1 - 0.1, gAt(c, -4.2), -4.2, 0);
      if (k.col) p.box(r0, r1, ramp.y - 1, ramp.top, -7, -6.8, 0);
      else {
        lining(p, ramp, sf(SURF.concrete, 0xa8a59e));
        p.use(TUBE);
        for (const o of [-3, -8]) p.flat(c - 0.7, c + 0.7, ramp.top - 0.08, o - 0.1, o + 0.1, -1);
      }
    }
  };
  A.out.solids.push((p, k) => dress(p.set(k, e), k));
  A.draw(e, (p, k) => {
    if (!p.lod) dress(p, k);
    else {
      p.use(sf(SURF.plain, 0x3a3a3a));
      for (const b of [hall, ramp]) if (b) p.face(b.s0, b.s1, b.y - 1, b.top, -0.6);
    }
    if (p.lod > 1) return;
    const gaps: number[][] = [];
    if (hall) {
      gaps.push([hall.s0, hall.s1]);
      p.use(dim(SIDE, 0.95)).box(v - 0.4, v + BAYS * PITCH + 0.4, hall.top - 0.33, hall.top + 0.3, -0.1, 0.12);
      for (let i = 0; i <= BAYS; i++) p.use(dim(SIDE, 0.94)).box(v + i * PITCH - 0.4, v + i * PITCH + 0.4, hall.y - 1, hall.top - 0.33, -0.1, 0.18, 12);
    }
    if (ramp) {
      gaps.push([r0 - 0.5, r1 + 0.5]);
      portal(p, r0, r1, ramp.y, ramp.top);
      k.castLight(p.p(v + (DRIVE + 0.5) * PITCH, ramp.top - 0.3, -1.5), { color: 0xffe2b8, intensity: 2.2, range: 14 });
    }
    let x = 0;
    p.use(dim(SIDE, 0.8));
    for (const [a, b] of [...gaps.sort((m, n) => m[0] - n[0]), [e.len, e.len]]) { p.box(x, a, -2.5, 0.1, 0, 0.06, 8); x = b; }
  });
}

function sideBands(p: Pen, s0: number, s1: number, low: boolean) {
  const band = (y: number, h: number) => {
    if (!p.fine) { p.use(dim(SIDE, 1.06)).box(s0, s1, y, y + h, 0, 0.06, 7); return; }
    p.on(dim(SIDE, 1.06), joints(JOINT.stone, 1.2));
    p.run(s0, s1, [[0, y], [0.07, y], [0.07, y + h - 0.03], [0, y + h]]);
    p.on(SIDE); p.fade(s0, s1, y - 0.2, y, 0.01, 0.98, 0.82);
  };
  band(7.55, 0.25);
  if (low) band(4.5, 0.22);
}

const BLINDS = [0xf4f2ec, 0xece6d8, 0xe2e7ea];
function blind(p: Pen, host: CW.Host, s0: number, s1: number, y0: number, y1: number, depth: number, drop: number, tone = 0) {
  if (drop < 0.05 || !p.fine) return;
  CW.fineBlind(host, { s0, s1, y0, y1 }, { drop: Math.min(1, drop), surf: BLINDS[tone % BLINDS.length], o: 0.008 - depth });
}

function westJoint(A: Arranger) {
  const Y = A.m.base, w = -233.45, e = -233.25, front = -320.18, rear = -361.4, step = -337.9, foot = Y - 1;
  const high = Y + CROWN, low = 4.1;
  A.out.draws.push((k) => {
    const b = k.m, across = (z: number, y1: number, d: number) => b.faceTo([[w, foot, z], [e, foot, z], [e, y1, z], [w, y1, z]], 0, 0, d);
    const top = (z0: number, z1: number, y: number) => b.faceTo([[w, y, z0], [e, y, z0], [e, y, z1], [w, y, z1]], 0, 1, 0);
    b.paint(BRICK, 0, Y);
    across(front, Y + FRIEZE, 1);
    b.paint(STONE, 0, Y);
    b.faceTo([[w, Y + FRIEZE, front], [e, Y + FRIEZE, front], [e, high, front], [w, high, front]], 0, 0, 1);
    b.paint(dim(SIDE, 0.9), 0, Y);
    across(rear, low, -1);
    across(step, high, -1);
    top(front, step, high);
    top(step, rear, low);
  });
  A.out.solids.push((_p, k) => k.m.faceTo([[w, foot, front], [e, foot, front], [e, high, front], [w, high, front]], 0, 0, 1));
}

const officeWindow = (reveal: Surf): CW.WindowOpts => ({ mount: 'open', frame: FRAME, frameW: 0.06, mullion: 0.07, depth: 0.16, sill: false, reveal, glass: GLASS, lit: 0.6, lights: [0, 1].map(() => ({ stack: [{ kind: 'fixed' as const }, { kind: 'fixed' as const }], bar: 0.07 })) });

function podium(A: Arranger, d: Detail) {
  westJoint(A);
  const office = (w: number, n = 2) => A.glaze({ w, h: HEAD - SILL, sill: 0.2, floorH: HEAD - SILL + 0.4, cols: n, rows: 2, frame: FRAME, frameW: 0.065, recess: 0.16, room: ROOM.office, lit: 0.45, base: A.m.base, trim: STONE.c });

  for (const w of d.walls) {
    const e = w.e, [u0, v0] = local(e.a);
    const south = e.nz > 0.9, north = e.nz < -0.9, west = e.nx < -0.9;
    if (south && v0 < 1) {
      A.style(d, w, (st) => quiet(st, BRICK));
      const S = (u: number) => u - u0;
      A.coat(w, S(ARC1), e.len, 0, DECKY, WARM);
      const bay = (a: number, b: number, n: number, ww: number, pitch: number, foot: number, pa: number, pb: number, own = true, mid?: number) => {
        const s0 = S(a) + pa, s1 = S(b) - pb, c = mid === undefined ? (s0 + s1) / 2 : S(mid);
        const xs = Array.from({ length: n }, (_, i) => c + (i - (n - 1) / 2) * pitch), field = a >= ARC1 ? WARM : BRICK;
        if (own) for (const x of xs) fitOf(w).cuts.push({ s0: x - ww / 2, s1: x + ww / 2, y0: A.m.base + SILL, y1: A.m.base + HEAD });
        else A.grid(w, office(ww), BRICK, c - (n * pitch) / 2, pitch, n, SILL - 0.2);
        const win = officeWindow(field), drops = xs.map((_, i) => (mid !== undefined ? 0.3 : n > 1 ? [0.5, 0.22][i] : 1));
        A.draw(e, (p) => {
          if (pa) stonePier(p, S(a), s0, foot, !own);
          if (pb) stonePier(p, s1, S(b), foot, !own);
          frieze(p, s0, s1, own, field);
          if (own) { const host = CW.on(p.k, w); xs.forEach((x, i) => { const r = CW.centred(x, SILL, ww, HEAD - SILL); CW.window(host, r, win); blind(p, host, r.s0 + 0.06, r.s1 - 0.06, SILL + 0.06, HEAD - 0.06, 0.16, drops[i]); }); }
          p.use(STONE);
          if (p.lod > 1) { p.face(s0, s1, SILL - BAND, SILL, 0.06); return; }
          if (!p.fine) {
            p.box(s0, s1, SILL - BAND, SILL, 0, 0.05, 3);
            p.box(s0, s1, HEAD, HEAD + BAND, 0, 0.03, 3);
            for (const x of xs) p.box(x - 0.18, x + 0.18, HEAD, HEAD + 0.34, 0, 0.07);
            return;
          }
          if (own) {
            const holes = xs.map((x) => [x - ww / 2, x + ww / 2]);
            mottle(p, s0, s1, SILL, HEAD - 0.2, holes, 0.13, field);
            if (mid === undefined) mottle(p, s0, s1, Math.max(foot, n > 1 ? 3.85 : CAN), SILL - BAND, [], 0.13);
            let x = s0;
            for (const [a, b] of [...holes, [s1, s1]]) {
              soldiers(p, x, a, HEAD - 0.2, HEAD, 0.012, field);
              if (p.close) for (let i = Math.ceil(x / BC); (i + 1) * BC <= a; i++) {
                const tone = mixed(i, 999, 0.2);
                if (!tone) continue;
                const f = p.on(tone), y0 = p.Y + HEAD - 0.2, y1 = p.Y + HEAD, l = i * BC + 0.006, r = (i + 1) * BC - 0.006;
                p.b.q(f.v(l, y0, 0.018, 0, 0, 1, 1, 0, l), f.v(r, y0, 0.018, 0, 0, 1, 1, 0, r), f.v(r, y1, 0.018, 0, 0, 1, 1, BL, r), f.v(l, y1, 0.018, 0, 0, 1, 1, BL, l));
              }
              x = b;
            }
          }
          p.on(STONE, joints(JOINT.stone, 0.9));
          p.run(s0, s1, [[0, SILL - BAND], [0.07, SILL - BAND], [0.07, SILL - 0.02], [0, SILL + 0.01]], 0);
          p.run(s0, s1, [[0, HEAD - 0.01], [0.08, HEAD - 0.01], [0.08, HEAD + BAND - 0.01], [0, HEAD + BAND + 0.01]], 0);
          for (const x of xs) {
            p.on(STONE); p.slab(x - 0.18, x + 0.18, HEAD - 0.01, HEAD + 0.34, 0.11, NO.top);
            if (p.close) p.on(STONE, 0, 0.96).slab(x - 0.12, x + 0.12, HEAD + 0.06, HEAD + 0.28, 0.135, NO.top, 0.11);
          }
        });
      };
      const taken = (name: string) => !!A.m.cover?.some((c) => c.width === 0 && c.own.includes(name));
      const over = (a: number, b: number) => Math.max(0, ...(A.m.cover ?? []).filter((c) => c.width > 0 && Math.abs(local(c.center)[0] - (a + b) / 2) < (b - a) / 2).map((c) => c.top - A.m.base + 0.04));
      bay(0, INSET0, 1, 1.92, 2.52, Math.max(4.62, over(0, INSET0)), 0.9, 0, true, 3.8);
      if (!taken("McDonald's")) { bay(INSET0, 16.95, 3, 1.92, 2.52, 4.62, 1.06, 1.06, false); bay(16.95, INSET1, 3, 1.92, 2.52, 4.62, 0, 1.1, false); }
      const east = taken('Subway') || taken('Spoon House') || hasModelledFront('subway-3') || hasModelledFront('spoon-house');
      if (!east) { bay(INSET1, 36.52, 3, 1.8, 2.4, 4.05, 0, 0.5, false); bay(36.52, ARC1, 3, 1.8, 2.4, 4.05, 0.5, 0.5, false); }
      const door = A.m.doors?.find((o) => o.wall === w && o.main && o.s > S(ARC1));
      const left = east ? 0 : 0.5;
      if (door) {
        bay(ARC1, LOBBY, 2, 1.7, 2.2, 0, left, MIDP);
        bay(LOBBY, LEN, 1, 1.92, 2.6, 0, MIDP, ENDP);
        lobby(A, w, S, door, left);
      } else {
        bay(ARC1, LOBBY, 2, 1.7, 2.2, 3.85, left, MIDP);
        bay(LOBBY, LEN, 1, 1.92, 2.6, 3.85, MIDP, ENDP);
      }
      A.draw(e, (p) => {
        cornice(p, 0, S(GYM[0]));
        p.use(STONE).box(S(GYM[0]), e.len, FRIEZE, 8.3, -0.3, 0.08, p.lod > 1 ? 15 : 1);
      });
    } else if (west) {
      A.style(d, w, (st) => quiet(st, SIDE));
      const pitch = 3.15;
      const g = A.glaze({ w: 2.0, h: 1.5, sill: 0.3, floorH: 2.1, cols: 2, rows: 1, frame: FRAME, recess: 0.15, room: ROOM.office, lit: 0.4, base: A.m.base, trimBits: TRIM.sill | TRIM.lintel, trim: STONE.c });
      const rows = w.runs.filter((r) => r.hide - A.m.base <= 5);
      A.grid(w, g, SIDE, 0.6, pitch, 10, 5.2);
      A.coat(w, 0, e.len, 0, 4.5, BASE);
      const open = rows.find((r) => r.hide === -Infinity && r.s1 - r.s0 > 12);
      const door = open && Garage.recess(A.city, A.m, { wall: w, s: open.s1 - 1.4 }, { width: 0.95, h: 2.15, depth: 0.15 });
      A.draw(e, (p, k) => {
        parapet(p, 0, e.len);
        if (p.lod > 1) return;
        if (door && !p.lod) Garage.serviceDoor(Garage.frame({ ...k, close: false }, e), door, { kind: 'steel', lamp: false });
        for (const r of rows) {
          if (r.hide === -Infinity) {
            p.use(dim(SIDE, 0.8));
            if (door && r === open) { p.box(r.s0, door.s - 0.55, -2.5, 0.1, 0, 0.06, 8); p.box(door.s + 0.55, r.s1, -2.5, 0.1, 0, 0.06, 8); }
            else p.box(r.s0, r.s1, -2.5, 0.1, 0, 0.06, 8);
          }
          sideBands(p, r.s0, r.s1, r.hide - A.m.base < 4.4);
        }
      });
    } else if (north) {
      A.style(d, w, (st) => quiet(st, SIDE));
      const S = (u: number) => u0 - u;
      const g = A.glaze({ w: 1.9, h: 1.45, sill: 0.3, floorH: 2.05, cols: 2, rows: 1, frame: FRAME, recess: 0.15, room: ROOM.office, lit: 0.4, base: A.m.base, trimBits: TRIM.sill | TRIM.lintel, trim: STONE.c });
      A.grid(w, g, SIDE, S(53), 3.4, 10, 5.0);
      A.grid(w, g, SIDE, S(16), 3.4, 4, 5.0);
      A.coat(w, 0, e.len, 0, 4.5, BASE);
      rear(A, w, S);
      A.draw(e, (p) => {
        parapet(p, 0, e.len);
        if (p.lod > 1) return;
        sideBands(p, 0, e.len, true);
      });
    } else A.draw(e, (p) => parapet(p, v0 < 1 ? GYM[3] : 0, e.len));
  }
}


const WALK = 0.32, KERB = 0.54, GHEAD = ENTRY.top, CAN = 4.08, MIDP = 0.45, ENDP = 0.85;
const LIME = sf(SURF.plain, 0x7fd23a), BLACKF = sf(SURF.metal, 0x1f2a28), STEEL = sf(SURF.metal, 0xb8bbbd), LINING = sf(SURF.plain, 0xe4e1da);

interface Room { key: string; room: number; seed: number; cell: number; w: number; sill: number }
const OFFICE: Room = { key: 'office', room: ROOM.office, seed: 9, cell: 0, w: 6.4, sill: 0.22 };
const VEST: Room = { key: 'vest', room: ROOM.office, seed: 19, cell: 0, w: 5.4, sill: 0.22 };
const HALL: Room = { key: 'hall', room: ROOM.hall, seed: 18.87, cell: 0, w: 6, sill: 0 };

function glass(p: Pen, R: Room, s0: number, s1: number, y0: number, y1: number, o: number, bars = 0) {
  const w = s1 - s0, h = y1 - y0;
  const win: Win = { mode: MODE.punched, floorH: 3.6, w, h, sill: R.sill, recess: 0.02, cols: bars || 1, rows: 1, trim: BLACKF.c, trimBits: bars ? TRIM.transom : 0, frame: BLACKF.c, frameW: bars ? 0.07 : 0.03, seed: R.seed, lit: 3, room: R.room, band: 0, glass: 0x2c363b, group: 1, shutter: 0, accent: 0, base: p.Y };
  p.b.paint(BLACKF, p.k.kit.id(`gst|${R.key}|${bars}|${w.toFixed(2)}`, win), R.w).wall(p.e, s0, s1, y0 + p.Y, y1 + p.Y, R.cell * R.w + (R.w - w) / 2, R.sill, o);
}

function letters(p: Pen, text: string, s: number, y: number, o: number, w: number, h: number, fg: number, bg: number, raised = false, serif = false) {
  const from = p.b.ni, deep = raised && p.close ? 0.024 : 0;
  Signs.lettering(Signs.frame(p.close ? { ...p.k, close: false } : p.k, p.e), text, s, y, { o: o + deep, w, box: h, color: fg, on: bg, face: serif ? 'serifBold' : 'bold', style: 'flat', shadow: false });
  if (deep) returns(p.b, p.e, from, deep, shade(fg, 0.7));
}

function baseCourse(p: Pen, s0: number, s1: number) {
  p.use(WARM).face(s0, s1, -0.6, WALK - 0.02, 0.004);
  const n = Math.max(1, Math.round((s1 - s0) / (p.close ? 0.08 : 0.16))), w = (s1 - s0) / n, y0 = WALK - 0.02;
  if (!p.close) {
    p.use(sf(SURF.concrete, 0xcfae8e)).face(s0, s1, y0, KERB, 0.008);
    p.use(sf(SURF.concrete, 0xae5c40));
    for (let i = 0; i < n; i += 2) p.face(s0 + i * w, s0 + (i + 1) * w, y0, KERB, 0.014);
    return;
  }
  p.use(sf(SURF.plain, 0xcfc8bc)).face(s0, s1, y0, KERB, 0.008);
  for (let i = 0; i < n; i++) {
    const q = hash(i, s0), x = s0 + i * w, red = i % 2 === 0;
    const c = red ? (q < 0.5 ? 0xa8503a : 0xb65e44) : (q < 0.5 ? 0xd2b090 : 0xc6a080);
    p.use(sf(SURF.concrete, c)).face(x + 0.006, x + w - 0.006, y0 + 0.008, KERB - 0.008, 0.014);
  }
}

function shopGlass(p: Pen, R: Room, s0: number, s1: number, n: number, split = false) {
  const o = -0.1, f = -0.03, t = 0.07, tr = GHEAD - 0.78;
  glass(p, R, s0, s1, KERB, GHEAD, o, p.lod ? n : 0);
  if (p.fine) baseCourse(p, s0, s1); else p.use(WARM).face(s0, s1, -0.6, KERB, 0.004);
  if (p.lod > 1) return;
  p.use(WARM).side(s0, KERB, GHEAD, o, 0, 1); p.side(s1, KERB, GHEAD, o, 0, -1); p.flat(s0, s1, KERB, o, 0, 1);
  p.use(CANOPY).flat(s0, s1, GHEAD, o, 0, -1);
  p.use(LIME).face(s0 + t, s1 - t, KERB + t, KERB + t + 0.17, p.lod ? o + 0.012 : f + 0.016);
  if (p.close && !split) letters(p, '217-356-2500', (s0 + s1) / 2 + (s1 - s0) / 8, KERB + t + 0.085, f + 0.016, 0.62, 0.09, 0xffffff, LIME.c);
  if (p.lod) return;
  p.use(BLACKF);
  p.box(s0, s1, KERB, KERB + t, o, f, 11); p.box(s0, s1, GHEAD - t, GHEAD, o, f, 7);
  p.box(s0, s0 + t, KERB + t, GHEAD - t, o, f, 13); p.box(s1 - t, s1, KERB + t, GHEAD - t, o, f, 14);
  p.box(s0 + t, s1 - t, tr - 0.04, tr + 0.04, o, f, 3);
  for (let i = 1; i < n; i++) { const x = s0 + ((s1 - s0) * i) / n; p.box(x - 0.04, x + 0.04, split ? tr + 0.04 : KERB + t, GHEAD - t, o, f + 0.01, 12); }
}

function canopy(p: Pen, s0: number, s1: number, D: number, text: string, tw: number, fg: number, rods: number[], top: number) {
  const c = (s0 + s1) / 2, y = (GHEAD + top) / 2, deep = top - GHEAD > 0.7;
  p.use(CANOPY).box(s0, s1, GHEAD, top, 0, D, p.lod > 1 ? 7 : p.lod ? 0 : 8);
  if (p.lod > 1) return;
  letters(p, text, c, y, D + 0.004, tw, (top - GHEAD) * (deep ? 0.44 : 0.4), fg, shade(CANOPY.c, 0.95), true);
  if (p.lod) return;
  const f = p.on(CANOPY), Y = p.Y + GHEAD;
  slope(f, [s0, Y, D], [s1, Y, D], [s1, Y, 0], [s0, Y, 0], 0, -1, 0, 1.04, 0.94, 1, 0.8);
  p.fade(s0 + 0.1, s1 - 0.1, GHEAD + 0.1, top - 0.1, D + 0.004, 0.97, 0.9);
  const m = Math.min(0.09, (top - GHEAD) * 0.12), r = 0.09, F = D + 0.04;
  p.slab(s0, s1, top - m, top, F, NO.top, D); p.slab(s0, s1, GHEAD, GHEAD + m, F, NO.top, D);
  p.slab(s0, s0 + r, GHEAD + m, top - m, F, NO.top | NO.bottom, D); p.slab(s1 - r, s1, GHEAD + m, top - m, F, NO.top | NO.bottom, D);
  p.use(dim(CANOPY, 1.03)).box(s0 - 0.02, s1 + 0.02, top, top + 0.035, 0, F + 0.02);
  const ay = SILL + 0.62, T = top + 0.035;
  for (const x of rods) {
    p.use(dim(WARM, 0.95)).box(x - 0.2, x + 0.2, ay - 0.24, ay + 0.24, 0, 0.035, 4);
    p.on(STEEL); p.slab(x - 0.11, x + 0.11, ay - 0.11, ay + 0.11, 0.055, NO.top, 0.035);
    p.use(dim(STEEL, 0.8)).box(x - 0.02, x + 0.02, ay - 0.05, ay + 0.05, 0.055, 0.13, 4);
    for (const d of [-0.3, 0.3]) {
      const A: P3 = [x + d, T + 0.05, D - 0.06], B: P3 = [x + d * 0.08, ay, 0.12];
      if (p.close) p.use(IRON).box(x + d - 0.06, x + d + 0.06, T, T + 0.07, D - 0.12, D, 12);
      p.use(sf(SURF.metal, 0x8a8d90)).tube([A, B], p.close ? 0.012 : 0.016, 3);
    }
    gooseneck(p, x, T, D);
  }
  for (const f of [0.22, 0.78]) {
    if (p.close) p.use(sf(SURF.plain, 0xbdbab2)).down(s0 + (s1 - s0) * f, GHEAD - 0.006, D * 0.55, 0.11);
    p.use(LAMP).down(s0 + (s1 - s0) * f, GHEAD - 0.012, D * 0.55, 0.085);
  }
}

function cheekGlass(p: Pen, s: number) {
  const o = -ENTRY.depth, tr = GHEAD - 0.78, t = 0.07, e = edgeAB(pt2(p.e, s, 0), pt2(p.e, s, o)), L = ENTRY.depth;
  const q = new Pen().set(p.k, e);
  glass(q, VEST, 0, L, KERB, GHEAD, 0.004, p.lod ? 1 : 0);
  if (p.lod > 1) return;
  p.use(WARM).side(s, -0.4, KERB, o, 0, 1);
  q.use(BLACKF);
  q.box(0, L, KERB, KERB + t, 0, 0.05, 11); q.box(0, L, GHEAD - t, GHEAD, 0, 0.05, 7);
  q.box(0, 0.1, KERB + t, GHEAD - t, 0, 0.05, 13); q.box(L - t, L, KERB + t, GHEAD - t, 0, 0.05, 14);
  q.box(0.1, L - t, tr - 0.04, tr + 0.04, 0, 0.05, 3);
}

function entry(p: Pen, s0: number, s1: number) {
  const o = -ENTRY.depth, c = (s0 + s1) / 2, a = s0 + 0.06, b = s1 - 0.06, top = WALK + 2.15, crown = GHEAD - 0.07;
  cheekGlass(p, s0);
  const cheek = new Face(p.b, edgeAB(pt2(p.e, s1, o), pt2(p.e, s1, 0)));
  cheek.gr = p.gr; cheek.paint(LINING);
  cheek.front(0, ENTRY.depth, p.Y + WALK - 0.1, p.Y + WALK + 0.8, 0, 0.8, 0.95);
  cheek.front(0, ENTRY.depth, p.Y + WALK + 0.8, p.Y + GHEAD, 0, 0.95, 0.97);
  p.use(CANOPY).flat(s0, s1, GHEAD, o, 0, -1);
  const tile = sf(SURF.concrete, 0x6f7276);
  if (p.lod < 2) { p.use(tile).flat(s0, s1, WALK, o, 0.02, 1); p.face(s0, s1, -0.4, WALK, 0.02); }
  glass(p, HALL, s0, s1, WALK, GHEAD, o, p.lod ? 2 : 0);
  const f = o + 0.06;
  if (p.lod > 1) return;
  p.use(BLACKF).face(a, b, crown, GHEAD, f);
  p.box(s0, a, WALK, GHEAD, o, f, 13); p.box(b, s1, WALK, GHEAD, o, f, 14);
  p.box(a, b, top, top + 0.1, o, f, 3);
  p.box(c - 0.025, c + 0.025, top + 0.1, crown, o, f, 12);
  const R = 0.3, N = p.close ? 6 : 3;
  for (const [x, d] of [[a, 1], [b, -1]]) for (let i = 0; i < N; i++) {
    const P = (j: number): XZ => { const t = (j / N) * Math.PI / 2; return [x + d * (R - Math.cos(t) * R), crown - R + Math.sin(t) * R]; };
    p.poly([[x, crown], P(i), P(i + 1)], f);
  }
  if (p.lod) return;
  for (const [l, r] of [[a, c], [c, b]]) {
    p.on(BLACKF);
    const t = 0.09;
    p.slab(l, l + t, WALK, top, f, NO.top | NO.bottom, o); p.slab(r - t, r, WALK, top, f, NO.top | NO.bottom, o);
    p.slab(l + t, r - t, top - t, top, f, NO.left | NO.right | NO.top, o); p.slab(l + t, r - t, WALK, WALK + 0.24, f, NO.left | NO.right | NO.bottom, o);
  }
  p.use(STEEL).box(s0, s1, WALK, WALK + 0.015, o, o + 0.14, 11);
  p.box(s0, s1, WALK - 0.03, WALK + 0.006, -0.03, 0.03, 11);
  p.use(IRON);
  for (const d of [-0.055, 0.055]) {
    const x = c + d, y = WALK + 1.05;
    p.tube(p.close ? [[x, y - 0.17, f], [x, y - 0.12, f + 0.06], [x, y, f + 0.08], [x, y + 0.12, f + 0.06], [x, y + 0.17, f]] : [[x, y - 0.16, f + 0.06], [x, y + 0.16, f + 0.06]], 0.016, 4);
  }
  const g = o + 0.012, L = (a + c) / 2, Rr = (c + b) / 2;
  for (let i = 0; i < 3; i++) p.use(sf(SURF.plain, 0x4fae52)).face(L - 0.25 + i * 0.17, L - 0.1 + i * 0.17, WALK + 1.66, WALK + 1.76, g);
  if (p.close) letters(p, 'Green Street\nTowers', L, WALK + 1.5, g, 0.52, 0.24, 0xffffff, 0x2c363b);
  p.use(sf(SURF.plain, 0xf4f4f0)).poly(Array.from({ length: 14 }, (_, i): XZ => [Rr + Math.cos(i * 0.4488) * 0.17, WALK + 1.55 + Math.sin(i * 0.4488) * 0.17]), g);
  if (p.close) letters(p, 'JSM', Rr, WALK + 1.55, g, 0.24, 0.14, 0x222222, 0xf4f4f0, false, true);
  if (p.close) {
    p.use(dim(tile, 0.72));
    for (let i = 1; i < 4; i++) { const x = s0 + ((s1 - s0) * i) / 4; p.flat(x - 0.006, x + 0.006, WALK + 0.004, o + 0.14, -0.03, 1); }
    for (let d = -0.42; d > o + 0.2; d -= 0.42) p.flat(s0, s1, WALK + 0.005, d - 0.006, d + 0.006, 1);
    p.use(sf(SURF.plain, 0x4a4a48)).side(s1 - 0.006, WALK, WALK + 0.1, o, 0, -1);
    p.use(IRON);
    for (const d of [-1, 1]) p.box(c + d * 0.4 - 0.14, c + d * 0.4 + 0.14, top - 0.08, top - 0.02, f, f + 0.06);
  }
  p.use(IRON).box(c + 0.37, c + 0.41, GHEAD - 0.05, GHEAD, o + 0.1, 0.9, 4);
  for (const d of [0.6, -0.2, -1.0]) {
    const [wx, wy, wz] = p.p(c + 0.39, GHEAD - 0.15, d);
    p.use(IRON).b.cyl(wx, wy, wz, 0.035, 0.035, 0.1, 6, false);
    p.use(LAMP).flat(c + 0.365, c + 0.415, GHEAD - 0.155, d - 0.025, d + 0.025, -1);
  }
  p.use(LAMP).down(c - 0.3, GHEAD - 0.01, -0.8, 0.08);
  p.use(STEEL).box(s1 - 0.03, s1, WALK + 1.05, WALK + 1.5, -0.85, -0.65, 2);
  p.use(IRON).side(s1 - 0.035, WALK + 1.36, WALK + 1.45, -0.81, -0.69, -1);
  p.box(s1 - 0.02, s1, WALK + 1.45, WALK + 1.58, -1.2, -1.13, 2);
  if (p.close) for (let i = 0; i < 4; i++) for (let j = 0; j < 3; j++) p.side(s1 - 0.036, WALK + 1.12 + i * 0.045, WALK + 1.15 + i * 0.045, -0.8 + j * 0.04, -0.775 + j * 0.04, -1);
}

function lobby(A: Arranger, w: Wall, S: (u: number) => number, door: Door, left: number) {
  const e = w.e, Y = A.m.base, fit = fitOf(w);
  const r0 = S(ENTRY.at) - ENTRY.w / 2, r1 = S(ENTRY.at) + ENTRY.w / 2;
  const o0 = S(ARC1) + 0.75, o1 = S(LOBBY) - MIDP - 0.25, v0 = S(LOBBY) + MIDP + 0.22;
  const rec = fit.panels.find((q) => q.entered);
  if (rec) {
    Object.assign(rec, { s0: r0 - 0.02, s1: r1 + 0.02, y1: Y + GHEAD + 0.02, depth: -ENTRY.depth - 0.1 });
    rec.holes = [{ s0: rec.s0 - 1, s1: rec.s1 + 1, y0: -1e4, y1: 1e4 }];
  }
  Object.assign(door, { s: S(ENTRY.at), kind: 'store', seat: -ENTRY.depth - 0.7 });
  for (const [a, b, y] of [[o0, o1, KERB], [v0, r0, KERB], [r0, r1, -1]]) fit.cuts.push({ s0: a, s1: b, y0: y < 0 ? -1e4 : y + Y, y1: Y + GHEAD });
  A.draw(e, (p) => {
    shopGlass(p, OFFICE, o0, o1, 4);
    shopGlass(p, VEST, v0, r0, 2, true);
    if (p.lod < 2) p.use(BLACKF).box(r0 - 0.1, r0 - 0.02, -0.4, GHEAD, -0.22, -0.02, 15);
    entry(p, r0, r1);
    const lc = (S(ARC1) + left + S(LOBBY) - MIDP) / 2, vc = (S(LOBBY) + MIDP + S(LEN) - ENDP) / 2;
    canopy(p, S(ARC1) + Math.max(0.02, left - 0.05), S(LOBBY) - MIDP + 0.02, 0.95, 'Leasing Office', 3.0, 0x2b2b2b, [lc - 2.25, lc + 2.25], 3.85);
    canopy(p, S(LOBBY) + MIDP - 0.22, S(LEN) - ENDP + 0.3, 1.4, 'Green Street Towers', 3.8, 0x1d463d, [vc - 1.45, vc + 1.45], CAN);
    p.k.castLight(p.p(S(ENTRY.at) - 0.6, 2.5, 0.9), { color: 0xffe6cc, intensity: 5, range: 11 });
    if (p.lod) return;
    for (const x of [S(LOBBY) + MIDP - 0.2, S(LEN) - ENDP + 0.2]) {
      p.use(IRON).box(x - 0.04, x + 0.04, 2.72, 2.9, 0.16, 0.24, 12);
      const [wx, wy, wz] = p.p(x, 2.62, 0.28);
      p.b.cyl(wx, wy, wz, 0.065, 0.065, 0.38, p.close ? 10 : 6);
      p.use(LAMP).down(x, 2.615, 0.28, 0.055);
    }
    for (const [j0, j1] of [[S(ARC1) + left, o0], [o1, S(LOBBY) - MIDP], [S(LOBBY) + MIDP, v0], [r1, S(LEN) - ENDP]]) {
      if (p.fine) baseCourse(p, j0, j1);
      mottle(p, j0, j1, KERB, GHEAD, [], 0.28);
    }
    letters(p, '616', o0 + ((o1 - o0) * 3) / 8, GHEAD - 0.42, -0.1, 0.5, 0.22, 0xe8e8e4, 0x2c363b);
  });
  A.out.solids.push((p, k) => {
    p.set(k, e);
    for (const [a, b] of [[S(ARC1), S(ARC1) + left], [S(LOBBY) - MIDP, S(LOBBY) + MIDP], [S(LEN) - ENDP, S(LEN)]]) if (b > a) p.box(a - 0.1, b + 0.1, -0.5, 3, 0, 0.25, 4);
  });
}

function parapet(p: Pen, s0: number, s1: number) {
  p.use(SIDE).face(s0, s1, DECKY, CROWN, 0.005);
  if (p.lod > 1) return;
  p.use(dim(SIDE, 0.85)).back(s0, s1, DECKY, CROWN, -0.3);
  p.use(STONE).box(s0, s1, CROWN - 0.15, CROWN + 0.03, -0.35, 0.06);
}

function cornice(p: Pen, s0: number, s1: number) {
  p.use(STONE);
  const a = s0 - 0.08;
  if (p.lod > 1) { p.face(s0, s1, FRIEZE, CROWN, 0.1); return; }
  p.use(dim(SIDE, 0.85)).back(a, s1, DECKY, CROWN + 0.05, -0.35);
  p.use(STONE);
  if (!p.fine) { p.box(a, s1, FRIEZE + 0.01, CROWN + 0.05, -0.35, 0.3, 0); return; }
  p.on(STONE, joints(JOINT.stone, 1.6));
  p.run(a, s1, [[0, FRIEZE + 0.01], [0.18, FRIEZE + 0.01], [0.18, 8.3], [0.24, 8.36], [0.24, 8.68], [0.36, 8.84], [0.36, CROWN + 0.05], [0, CROWN + 0.05]]);
  p.use(STONE);
  p.flat(a, s1, CROWN + 0.05, -0.35, 0, 1);
}


const FL = 3.0, F0 = 8.35, ROWS = 6, CTOP = TOPY + TPAR, BED = 26.36;

const ENTAB: number[][] = [[0, BED, 0.72], [0.14, BED + 0.16, 0.92], [0.14, 26.92, 0.9], [0.38, 27.14, 0.86], [0.38, CTOP + 0.1, 1.02], [-0.42, CTOP + 0.1, 1]];

const ENTAB_MID: number[][] = [[0, BED, 0.75], [0.38, 27.14, 0.9], [0.38, CTOP + 0.1, 1], [-0.42, CTOP + 0.1, 1]];

function ringCornice(A: Arranger, q: Mass) {
  const ring = q.poly[0], Y = A.m.base, edges = edgesOf(ring);
  const lift = (s: number[][]) => s.map(([o, y, k]) => [o, y + Y, k]);
  const near = lift(ENTAB), mid = lift(ENTAB_MID);
  const behind = (e: Edge) => local(e.a)[1] > 8 && local(e.b)[1] > 8;
  A.out.draws.push((k) => {
    if (k.lod > 1) return;
    k.m.paint(PIER);
    girdle(k.m, ring, edges, offsetRing, near, PIER.c, k.lod ? mid : undefined, behind);
  });
}

function towerPier(p: Pen, s0: number, s1: number, rich: boolean) {
  const d = 0.42, ped = 10.9, y0 = ped + 0.36, w = s1 - s0, c = (s0 + s1) / 2;
  p.use(PIER);
  if (p.lod > 1) return;
  const sec = (rich || !p.lod ? ENTAB : ENTAB_MID).slice(0, -1).map(([o, y]): XZ => [o ? o + d : 0, y]);
  sec.push([0, CTOP + 0.1]);
  for (let i = 1; i < sec.length; i++) sec[i][1] += 0.03;
  const n = Math.max(3, Math.round(w / 0.34));
  if (p.lod) {
    p.box(s0 - 0.08, s1 + 0.08, DECKY, ped + 0.3, 0, d + 0.12, rich ? 8 : 12);
    p.side(s0, ped + 0.3, BED, 0, d, -1); p.side(s1, ped + 0.3, BED, 0, d, 1);
    p.flutes(s0, s1, ped + 0.3, BED, d, rich ? 2 : 1, 0.55, PIER, 0.82);
    p.mould(s0 - 0.14, s1 + 0.14, rich ? sec : [[0, BED], [d + 0.38, 27.17], [d + 0.38, CTOP + 0.13], [0, CTOP + 0.13]], rich);
    return;
  }
  const f = p.on(PIER);
  upright(f, [[s0 - 0.08, 0], [s0 - 0.08, d + 0.1], [s1 + 0.08, d + 0.1], [s1 + 0.08, 0]], p.Y + DECKY, p.Y + ped, 0.86, 1);
  p.run(s0 - 0.16, s1 + 0.16, [[0, ped], [d + 0.2, ped], [d + 0.2, ped + 0.22], [0, y0]], rich ? 3 : 0);
  const lo = y0 + 0.14, hi = BED - 0.16;
  upright(f, [[s0, 0], [s0, d]], p.Y + y0, p.Y + BED + 0.04); upright(f, [[s1, d], [s1, 0]], p.Y + y0, p.Y + BED + 0.04);
  if (rich) {
    p.fade(s0, s1, y0, lo, d, 0.92, 1); p.fade(s0, s1, hi, BED + 0.04, d, 1, 0.9);
    fluted(f, s0, s1, p.Y + lo, p.Y + hi, d, n, 0.66, 0.8, 0.05);
    slope(f, [s0, p.Y + lo, d], [s1, p.Y + lo, d], [s1, p.Y + lo, d - 0.05], [s0, p.Y + lo, d - 0.05], 0, 1, 0, 0.9);
    slope(f, [s0, p.Y + hi, d], [s1, p.Y + hi, d], [s1, p.Y + hi, d - 0.05], [s0, p.Y + hi, d - 0.05], 0, -1, 0, 0.78);
  } else p.flutes(s0, s1, y0, BED + 0.04, d, 3, 0.45, PIER, 0.84);
  p.on(PIER); p.run(s0 - 0.16, s1 + 0.16, sec);
  if (rich) {
    p.use(IRON).box(c - 0.12, c + 0.12, 9.5, 9.75, d + 0.1, d + 0.28, 4);
    p.use(LAMP).flat(c - 0.09, c + 0.09, 9.49, d + 0.12, d + 0.26, -1);
  }
}

const drawn = (q: number) => (q < 0.25 ? 0 : q < 0.45 ? 0.25 + ((q - 0.25) / 0.2) * 0.3 : q < 0.92 ? 0.67 : 0.95);

const REVEAL = F0 + 0.3;

function panelled(f: Face, s0: number, s1: number, y0: number, y1: number, cuts: number[], seed: number) {
  let y = y0;
  const tone = (c: number) => 0.97 + 0.04 * hash(seed, Math.round(c * 10));
  let k = tone(y0);
  for (const c of cuts) {
    const next = tone(c);
    strip(f, s0, s1, y, c - SEAM, 0, k, k * 0.985);
    joint(f, s0, s1, c, 0, k, next);
    y = c + SEAM; k = next;
  }
  strip(f, s0, s1, y, y1, 0, k, k * 0.92, 1, 0.6);
}

function bayFront(p: Pen, w: Wall, g: Glaze, rich: boolean, seed: number) {
  if (p.lod > 1) return;
  const L = p.e.len, { w: ww, h, sill, recess } = g.win, x0 = (L - ww) / 2, x1 = L - x0, Y = p.Y;
  const whole = !!p.b.facade?.whole, o = whole ? -recess + 0.05 : 0.03, host = CW.on(p.k, w), lw = (ww - 0.16) / 3;
  for (let r = 0; r < ROWS; r++) {
    const y = F0 + r * FL + sill;
    p.use(sf(SURF.plain, WHITE)).face(x0, x1, y + 0.55, y + 0.64, o);
    if (!p.fine) { if (r && rich) p.use(dim(BAY, 0.92)).face(x0 + 0.1, x1 - 0.1, y - 0.85, y - 0.25, 0.02); continue; }
    if (whole && (rich || p.close)) {
      const drop = drawn(hash(seed, r * 7 + 3)), vary = hash(seed, r + 50), tone = Math.floor(hash(seed, r + 31) * 3);
      const a = x0 + 0.08, b = x1 - 0.08, lo = y + 0.08, hi = y + h - 0.08;
      if (drop && rich && vary < 0.5) {
        const left = vary < 0.25, m = a + lw * (left ? 1 : 2);
        blind(p, host, a, m, lo, hi, recess - 0.02, left ? drop * 0.45 : drop, tone);
        blind(p, host, m, b, lo, hi, recess - 0.02, left ? drop : drop * 0.45, tone);
      } else blind(p, host, a, b, lo, hi, recess - 0.02, drop, tone);
    }
    if (!r) continue;
    const lo = Y + y - FL + h + 0.22, hi = Y + y - 0.2, f = p.on(BAY);
    f.lite = !(rich || p.close);
    sunk(f, x0 + 0.06, x1 - 0.06, lo, hi, 0.015);
    f.lite = !p.close;
    if (rich && p.close) for (const [a, b] of [[0.02, x0 - 0.13], [x1 + 0.13, L - 0.02]]) strip(f, a, b, Y + REVEAL + r * FL - 0.03, Y + REVEAL + r * FL + 0.03, 0.012, 0.86, 0.86, 0.6);
  }
}

function flank(p: Pen, g: Glaze, c: number, corner: number, gap: number, reach: number, rich: boolean) {
  if (!p.fine || (!rich && !p.close)) return;
  const x = c + corner * gap, edge = c + corner * (g.win.w / 2 + 0.2), f = p.on(FIELD);
  if (corner > 0) post(f, edge, x, p.Y + DECKY, p.Y + BED, 0.015, 1, 0.9, 1, 0.55); else if (corner) post(f, x, edge, p.Y + DECKY, p.Y + BED, 0.015, 0.9, 1, 0.55, 1);
  const a = corner ? Math.min(x, c - corner * reach) : 0, b = corner ? Math.max(x, c - corner * reach) : p.e.len;
  if (p.close) for (let r = 1; r < ROWS; r++) strip(f, a, b, p.Y + REVEAL + r * FL - 0.03, p.Y + REVEAL + r * FL + 0.03, 0.02, 0.86, 0.86, 0.6);
}

function storeyLines(p: Pen, s0: number, s1: number, wall: Surf, y: number) {
  if (!p.close) return;
  const f = p.on(wall);
  for (let r = 1; r < ROWS; r++) strip(f, s0, s1, p.Y + y + r * FL - 0.03, p.Y + y + r * FL + 0.03, 0.012, 0.86, 0.86, 0.6);
}

function eastReturn(p: Pen) {
  const L = p.e.len, a = 3.6, d = 0.45, lo = GYMTOP - 0.1, Y = p.Y;
  const cuts: number[] = [];
  for (let r = 2; r < ROWS; r++) cuts.push(Y + REVEAL + r * FL);
  const corner = () => {
    p.on(FIELD); post(p.f, a - 0.8, a, Y + lo, Y + BED, 0.012, 1, 0.88, 1, 0.6);
    for (const c of cuts) joint(p.f, 0.02, a, c, 0.02);
  };
  if (p.lod > 1) { p.use(BAY).box(a, L, lo, CTOP + 0.1, 0, d, 14); corner(); return; }
  const sec = ENTAB.slice(0, -1).map(([o, y]): XZ => [o ? o + d : 0, y + (o ? 0.03 : 0)]);
  sec.push([0, CTOP + 0.13]);
  if (!p.fine) { p.use(BAY).box(a, L, lo, BED, 0, d, 14); p.mould(a - 0.14, L, sec); corner(); return; }
  const f = p.on(BAY);
  f.o0 = d;
  panelled(f, a, L, Y + lo, Y + BED + 0.04, cuts, 77);
  f.o0 = 0;
  slope(f, [a, Y + lo, d], [a, Y + BED + 0.04, d], [a, Y + BED + 0.04, 0], [a, Y + lo, 0], -1, 0, 0, 0.98, 0.9, 1, 0.7);
  corner();
  p.on(PIER); p.run(a - 0.14, L, sec, 1);
}

function tower(A: Arranger, q: Mass, d: Detail) {
  const segs = outline();
  const single = A.glaze({ w: 0.95, h: 1.5, sill: 1.0, floorH: FL, rows: 2, trimBits: TRIM.rail | TRIM.surround, recess: 0.16, trim: CASING.c, glass: SKY });
  ringCornice(A, q);
  for (const w of d.walls) {
    const e = w.e, L = e.len;
    if (w.ring) { court(A, d, w); continue; }
    const [mu, mv] = local(pt2(e, L / 2));
    const near = (s: Seg, u: number, v: number) => Math.hypot((s.a[0] + s.b[0]) / 2 - u, (s.a[1] + s.b[1]) / 2 - v) < 0.15;
    const g = segs.find((s) => near(s, mu, mv));
    const [qu, qv] = local(pt2(e, L / 4)), [ru, rv] = local(pt2(e, (L * 3) / 4));
    if (!g && segs.some((s) => s.kind === 'flank' && near(s, qu, qv)) && segs.some((s) => s.kind === 'flank' && near(s, ru, rv))) {
      A.style(d, w, (st) => quiet(st, FIELD));
      const h = Math.min(0.95, L / 2 - 1.75);
      const c = Math.min(1.2, L / 2 - h - 0.62), pitch = Math.round((L - 2 * c) * 100) / 100, a = L / 2 - pitch;
      A.grid(w, single, FIELD, a, pitch, 2, F0, ROWS);
      A.draw(e, (p) => { flank(p, single, L / 2 - pitch / 2, -1, c, 0.8, false); flank(p, single, L / 2 + pitch / 2, 1, c, 0.8, false); towerPier(p, L / 2 - h, L / 2 + h, false); });
      continue;
    }
    const rich = g?.run !== undefined && g.run < 2;
    const blind = g?.run === 0;
    if (g?.kind === 'bay' && blind) {
      A.style(d, w, (st) => quiet(st, BAY));
      A.draw(e, (p) => storeyLines(p, 0.02, L - 0.02, BAY, REVEAL));
    } else if (g?.kind === 'flank' && blind) {
      A.style(d, w, (st) => quiet(st, FIELD));
      const pw = Math.min(1.5, L - 1.8), [a, b] = g.left ? [0.1, 0.1 + pw] : [L - 0.1 - pw, L - 0.1];
      A.draw(e, (p) => {
        storeyLines(p, g.left ? b : 0.02, g.left ? L - 0.02 : a, FIELD, REVEAL);
        towerPier(p, a, b, rich);
      });
    } else if (g?.kind === 'bay') {
      A.style(d, w, (st) => quiet(st, BAY));
      const ww = Math.round((L - 1.0) * 100) / 100, sill = 0.75, h = 1.9, dep = 0.18;
      const seed = 400 + g.run! * 7 + g.unit! * 3;
      const G = A.glaze({ w: ww, h, sill, floorH: FL, cols: 3, rows: 1, frameW: 0.08, recess: dep, trim: TRIMS.c, glass: SKY, seed, trimBits: TRIM.surround });
      A.grid(w, G, BAY, 0, L, 1, F0, ROWS);
      A.draw(e, (p) => bayFront(p, w, G, rich, seed));
    } else if (g?.kind === 'cheek') {
      A.style(d, w, (st) => quiet(st, BAY));
      if (mv < 5.3) A.draw(e, (p) => storeyLines(p, 0.02, L - 0.02, BAY, REVEAL));
    } else if (g?.kind === 'flank') {
      A.style(d, w, (st) => quiet(st, FIELD));
      const bw = 1.35, c = g.left ? L - 0.95 : 0.95, pw = Math.min(1.5, L - 1.8);
      A.grid(w, single, FIELD, c - bw / 2, bw, 1, F0, ROWS);
      const end = g.left ? g.first : g.last, h = Math.min(0.95, L - 1.75);
      const [a, b] = g.left ? (end ? [0.1, 0.1 + pw] : [0, h]) : (end ? [L - 0.1 - pw, L - 0.1] : [L - h, L]);
      const reach = Math.max(0.7, g.left ? c - b : a - c);
      A.draw(e, (p) => {
        flank(p, single, c, g.left ? 1 : -1, 0.95, reach, rich);
        if (end) towerPier(p, a, b, rich); else if (!g.left) towerPier(p, L - h, L + h, rich);
      });
    } else {
      const east = e.nx > 0.9 && mu > 50 && mv < 24;
      const wall = (mu > 17 && mu < 22.1 && mv < 8) || east ? FIELD : BAY;
      A.style(d, w, (st) => quiet(st, wall));
      if (e.nz > 0.9 && mv < 8) {
        A.grid(w, single, FIELD, L / 2 - 0.7, 1.4, 1, F0, ROWS);
        A.draw(e, (p) => flank(p, single, L / 2, 0, 0, 0, true));
        continue;
      }

      if (e.nz < -0.9 && mu > 41 && mv < 45) A.grid(w, single, wall, L - 2.7, 1.4, 1, F0, ROWS);
      else if (east) A.draw(e, (p) => eastReturn(p));
      else if (mv < 24) A.draw(e, (p) => storeyLines(p, 0, L, wall, REVEAL));
    }
  }
}

function court(A: Arranger, d: Detail, w: Wall) {
  const e = w.e, L = e.len, D = 1.3;
  A.style(d, w, (st) => quiet(st, sf(SURF.stucco, 0xbdb6a8)));
  A.grid(w, A.glaze({ w: 1.3, h: 1.9, sill: 0.4, floorH: FL, cols: 1, rows: 1, room: ROOM.hall, lit: 0.6 }), sf(SURF.stucco, 0xbdb6a8), 1.6, (L - 3.2) / 2, 2, F0, ROWS);
  A.draw(e, (p) => {
    if (p.lod > 1) return;
    const slab = sf(SURF.stucco, 0xe2ddd2), rail = sf(SURF.metal, 0x4f8a80);
    for (let r = 1; r < ROWS; r++) {
      const y = F0 + r * FL + 0.2;
      p.use(slab).box(0, L - D, y - 0.3, y, 0, D, 11);
      p.use(rail).face(D, L - D, y + 0.98, y + 1.06, D - 0.05);
    }
  });
}

function stair(A: Arranger, q: Mass, d: Detail, main: boolean) {
  const top = q.y1 - A.m.base + d.style.parapet;
  const g = A.glaze({ w: 1.9, h: 1.8, sill: 0.9, floorH: FL, cols: 2, rows: 1, room: ROOM.hall, lit: 0.7, glass: SKY });
  const grey = sf(SURF.stucco, 0x8a8884), pale = sf(SURF.stucco, 0xc2beb7), cope = sf(SURF.metal, 0x8d8a84);
  for (const w of d.walls) {
    const e = w.e, L = e.len;
    A.style(d, w, (st) => quiet(st, main ? pale : FIELD));
    const front = main && e.nz > 0.9;
    if (front) {
      A.coat(w, 2.9, L, DECKY, top, STONEFACE);
      A.coat(w, 0, 2.9, DECKY, 24.2, grey);
      A.grid(w, g, grey, 0.2, 2.6, 1, F0 + 0.3, 5);
    } else if (main && e.nx > 0.9) {
      A.grid(w, A.glaze({ w: 0.9, h: 1.25, sill: 1.1, floorH: FL, room: ROOM.hall, frame: 0x6a6c6e, glass: 0x3a424a }), pale, L - 2.3, 1.4, 1, F0 + 0.6, 5);
    }
    A.draw(e, (p) => {
      if (p.lod > 1) return;
      const out = front ? 0.2 : 0.08;
      p.use(cope).box(-0.08, L + 0.08, top - 0.16, top + 0.1, -0.4, out);
      if (!front) return;
      const o = p.b.facade?.whole ? -g.win.recess + 0.05 : 0.03;
      p.use(sf(SURF.plain, WHITE));
      for (let r = 0; r < 5; r++) { const y = F0 + 0.3 + r * FL + 0.9; p.face(0.55, 2.45, y + 0.52, y + 0.61, o); }
      p.use(STONEFACE).box(2.9, L, GYMTOP - 0.2, top - 0.16, 0, 0.14, 12);
      if (!p.fine) return;
      p.on(sf(SURF.concrete, 0x9c9992));
      p.f.boss((2.9 + L) / 2, p.Y + top - 2.0, [[0.5, 0.14], [0.48, 0.2], [0.4, 0.2], [0.001, 0.19]], 10);
      p.use(IRON).tube([[3.1, top - 0.3, -0.6], [3.1, top + 1.6, -0.6]], 0.025, 3);
    });
  }
}

function gym(A: Arranger, d: Detail) {
  const y0 = 8.3, y1 = 11.2, H = y1 - y0, F = 0x2c4a44;
  for (const w of d.walls) {
    const e = w.e, L = e.len, south = e.nz > 0.9;
    A.style(d, w, (st) => quiet(st, BAY));
    if (e.nz < -0.9) continue;
    const len = south ? L : 1.5, a = south || e.nx > 0 ? 0 : L - len, n = south ? 4 : 1;
    const g = A.glaze({ w: len - 0.16, h: H - 0.2, sill: 0.1, floorH: H, cols: n, rows: 1, frame: F, frameW: 0.07, recess: 0.06, deep: false, room: ROOM.hall, lit: 2.4, glass: 0x9ab4cc, seed: 7 });
    A.draw(e, (p, k) => {
      const f = k.m.facade; k.m.facade = null;
      p.b.paint(GREENF, g.id, len).wall(e, a, a + len, y0 + p.Y, y1 + p.Y, 0, 0, 0.02);
      k.m.facade = f;
      if (p.lod > 1) return;
      const b0 = south ? -0.08 : a, b1 = south ? L + 0.08 : a + len;
      p.use(GREENF).box(b0, b1, y1 - 0.12, GYMTOP + 0.06, -0.25, 0.08);
      p.box(b0, b1, y0, y0 + 0.12, 0, 0.08, 8);
      if (p.fine) {
        for (let i = 0; i <= n; i++) { const x = a + 0.08 + ((len - 0.16) * i) / n; p.box(x - 0.045, x + 0.045, y0 + 0.12, y1 - 0.12, 0, 0.08, 12); }
        p.use(dim(GREENF, 1.2)).box(b0 - (south ? 0.02 : 0), b1 + (south ? 0.02 : 0), GYMTOP - 0.02, GYMTOP + 0.08, -0.05, 0.1);
      }
      if (e.nx < 0) p.use(PIER).box(10, a, GYMTOP - 0.12, GYMTOP + 0.08, -0.25, 0.06);
    });
  }
  A.out.draws.push((k) => {
    if (k.lod > 1) return;
    const b = k.m, Y = k.model.base + GYMTOP, [u0, v0, u1, v1] = GYM;
    const P = (u: number, v: number, h: number): P3 => { const [x, z] = world(u, v); return [x, Y + h, z]; };
    b.paint(sf(SURF.membrane, 0x8e8d8a), FIN.deck).cap([rect([u0 + 0.1, v0 + 2.6, u1 - 0.1, v1])], Y + 0.04);
    const A0 = u0 + 0.08, A1 = u1 - 0.08, V0 = v0 + 0.02, V1 = v0 + 2.6, h0 = 0.06, h1 = 0.95;
    b.paint(sf(SURF.glass, 0x7d95a4)).faceTo([P(A0, V0, h0), P(A1, V0, h0), P(A1, V1, h1), P(A0, V1, h1)], 0, 1, 0);
    for (const [u, s] of [[A0, -1], [A1, 1]]) b.faceTo([P(u, V0, 0), P(u, V1, 0), P(u, V1, h1), P(u, V0, h0)], s, 0, 0);
    b.paint(PIER).faceTo([P(A0, V1, 0), P(A1, V1, 0), P(A1, V1, h1), P(A0, V1, h1)], 0, 0, -1);
    b.paint(GREENF);
    for (let i = 0; i <= 4; i++) { const u = A0 + ((A1 - A0) * i) / 4; b.beam(P(u, V0, h0 + 0.03), P(u, V1, h1 + 0.03), 0.08); }
    b.beam(P(A0, V1, h1 + 0.03), P(A1, V1, h1 + 0.03), 0.12);
  });
}

const UNITS = [[16.6, 41.1, 4.4, 4.0], [16.6, 31.9, 4.4, 4.0], [16.7, 23.0, 4.2, 4.0], [17.6, 13.7, 3.6, 4.0], [23.3, 37.1, 3.0, 2.7], [31.8, 37.3, 4.0, 2.7], [38.1, 31.8, 4.8, 3.2], [38.1, 23.6, 4.8, 3.2], [32.0, 17.7, 4.0, 3.2], [41.0, 18.0, 4.0, 3.0]];
function rooftop(A: Arranger) {
  A.out.draws.push((k) => {
    const b = k.m, Y = k.model.base;
    b.paint(PAVE).cap([rect(COURT)], Y + DECKY + 0.03);
    if (k.lod > 1) return;
    const box = (u: number, v: number, y: number, w: number, h: number, d: number) => { const [x, z] = world(u, v); b.box(x, Y + y, z, w, h, d, DX, DZ, 1); };
    for (const [u, v, w, d] of UNITS) {
      const a = w / 2, c = d / 2;
      b.paint(sf(SURF.stucco, 0xcfcbc2)); box(u, v, TOPY, w + 0.4, 0.5, d + 0.4);
      b.paint(sf(SURF.plain, 0x26282b)).cap([rect([u - a, v - c, u + a, v + c])], Y + TOPY + 0.53);
      b.paint(sf(SURF.plain, 0x1a1b1d)).cap([rect([u - a, v - c, u + a, v - c + 0.9])], Y + TOPY + 0.56);
    }
    const cu = (COURT[0] + COURT[2]) / 2, cv = (COURT[1] + COURT[3]) / 2, f = DECKY + 0.03, dark = sf(SURF.plain, 0x55575a);
    b.paint(sf(SURF.wood, 0x6a625a)); box(cu, cv, f, 4.6, 0.22, 4.6);
    b.paint(dark);
    for (const i of [-1.8, 1.8]) for (const j of [-1.8, 1.8]) box(cu + i, cv + j, f, 0.18, 2.9, 0.18);
    for (const j of [-1.8, 1.8]) box(cu, cv + j, f + 2.7, 4.8, 0.26, 0.14);
    for (let i = -2.1; i <= 2.11; i += 0.84) b.cap([rect([cu + i - 0.08, cv - 2.4, cu + i + 0.08, cv + 2.4])], Y + f + 3.0);
  });
}

const PANEL = {
  wall: 50.4, south: 4.4, north: 14.4, step: 8, foot: 11.45, head: 27.3,
  shaded: { north: 12.4, top: 26.5, low: [[137, 137, 133, 129], [139, 137, 135, 129]], high: [[149, 147, 145, 183], [155, 153, 149, 183]] },
  corner: { south: 7.2, foot: 11.4, top: 26.36, low: [[139, 137, 135, 165], [121, 119, 117, 129]], high: [[149, 149, 145, 195], [131, 131, 127, 153]] },
  joint: [134, 133, 130, 216],
};

function shellShade(b: MeshBuf, v: number, want: number[]) {
  const ao = Math.min(1, Math.max(0, (want[3] / 255 - 0.25) / 0.75)), gain = 0.98 * (0.55 + 0.45 * ao);
  const lin = [0, 1, 2].map((j) => { const c = Math.min(1, want[j] / 255); return (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4) / gain; });
  const y = 0.2126 * lin[0] + 0.7152 * lin[1] + 0.0722 * lin[2];
  for (let j = 0; j < 3; j++) b.c[v * 4 + j] = Math.round(255 * Math.min(1, Math.max(0, y + (lin[j] - y) / 0.85)) ** (1 / 2.2));
  const k = (0.5 + 0.5 * ao) / Math.hypot(b.f[v * 10 + 3], b.f[v * 10 + 4], b.f[v * 10 + 5]);
  for (let j = 3; j < 6; j++) b.f[v * 10 + j] *= k;
}

function shadePanel(k: MassSite) {
  const b = k.m, { wall, south, north, step, foot, head, shaded, corner } = PANEL;
  if (k.col || k.close || b.facade?.whole) return;
  const unit = (t: number) => Math.min(1, Math.max(0, t));
  const blend = (g: { low: number[][]; high: number[][] }, s: number, t: number) => g.low[0].map((_, j) => {
    const lo = g.low[0][j] + (g.low[1][j] - g.low[0][j]) * s, hi = g.high[0][j] + (g.high[1][j] - g.high[0][j]) * s;
    return lo + (hi - lo) * t;
  });
  const at = (v: number) => { const [u, n] = local([b.f[v * 10], b.f[v * 10 + 2]]); return [u, n, b.f[v * 10 + 1] - k.model.base]; };
  const on = (v: number) => {
    const l = Math.hypot(b.f[v * 10 + 3], b.f[v * 10 + 4], b.f[v * 10 + 5]);
    if (b.c[v * 4 + 3] !== FIELD.s || b.f[v * 10 + 9] !== 0 || b.f[v * 10 + 3] < 0.95 * l) return false;
    const [u, n, y] = at(v);
    return u > wall - 0.008 && u < wall + 0.03 && n > south - 0.1 && n < north + 0.1 && y > foot - 0.2 && y < head + 0.2;
  };
  const bare = [FIELD.c >> 16 & 255, FIELD.c >> 8 & 255, FIELD.c & 255], walls = new Set<number>(), strips = new Set<number>(), seams = new Set<number>();
  for (let i = 0; i + 2 < b.ni; i += 3) {
    const vs = [b.idx[i], b.idx[i + 1], b.idx[i + 2]];
    if (!vs.every(on)) continue;
    const q = vs.map(at), us = q.map((c) => c[0]), ns = q.map((c) => c[1]), ys = q.map((c) => c[2]), h = Math.max(...ys) - Math.min(...ys);
    if (Math.max(...us) < wall + 0.008) {
      if (Math.min(...ns) > step) continue;
      if (vs.some((v) => Math.hypot(b.f[v * 10 + 3], b.f[v * 10 + 4], b.f[v * 10 + 5]) < 0.98 || bare.some((c, j) => Math.abs(b.c[v * 4 + j] - c) > 3))) return;
      for (const v of vs) walls.add(v);
    } else if (Math.max(...ns) <= step + 0.05) {
      if (h > 5) for (const v of vs) strips.add(v);
      else if (h < 0.2) for (const v of vs) seams.add(v);
    }
  }
  if (!walls.size) return;
  for (const v of walls) { const [, n, y] = at(v); shellShade(b, v, blend(shaded, (n - south) / (shaded.north - south), (y - foot) / (shaded.top - foot))); }
  for (const v of strips) { const [, n, y] = at(v); shellShade(b, v, blend(corner, unit((n - corner.south) / (step - corner.south)), unit((y - corner.foot) / (corner.top - corner.foot)))); }
  for (const v of seams) shellShade(b, v, PANEL.joint);
}

const built = new WeakMap<Model, Built>();
const pen = new Pen();

export default site({
  id: 'osm:way/265508784',
  arrange(city, m, reg) {
    const find = (kind: string) => m.masses.findIndex((q) => q.kind === kind);
    const ip = find('podium'), it = find('upper');
    if (ip < 0 || it < 0) return;
    bricks();
    const A = new Arranger(city, m, reg);
    m.columns = [];
    m.masses.forEach((q, i) => {
      const d = m.detail![i], st = cloneStyle(d.style);
      quiet(st, i === ip ? BRICK : BAY);
      if (i === ip) { st.feat.add('storefront'); st.parapet = 0; }
      st.roof = st.deck = { ...DECK };
      reg(d, st); d.style = st;
      for (const w of d.walls) { w.style = st; w.bays = undefined; }
      if (i === ip) podium(A, d);
      else if (i === it) tower(A, q, d);
      else if (q.kind === 'lift') stair(A, q, d, true);
      else if (q.kind === 'lift2') stair(A, q, d, false);
      else if (q.kind === 'gym') gym(A, d);
    });
    rooftop(A);
    built.set(m, A.out);
  },
  *draw(k) {
    const b = built.get(k.model);
    if (!b) return;
    if (k.index === 0) {
      const own = new Pen();
      for (const f of b.draws) { f(k, own); yield; }
    }
    if (k.mass.kind === 'upper') shadePanel(k);
  },
  collide(k) { if (k.index === 0) for (const f of built.get(k.model)?.solids ?? []) f(pen, k); },
  build() {},
});
