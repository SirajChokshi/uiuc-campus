
import { bare, fitOf, plainWall } from '../fixes/foellinger-kit.ts';
import { factsOf } from '../realism/brickwork.ts';
import { JOINT, joints } from '../realism/brickwork-kit.ts';
import { craftDoor, hideGeneratedDoor, type DoorOpts, type EdgeSpot } from '../realism/mf-craft-doors.ts';
import * as Rails from '../realism/mf-craft-rails.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import * as Parts from '../realism/mf-parts.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import { FIN, lathe, tube } from '../realism/roofwork-kit.ts';
import { MODE, SURF, edgeAB, material, pt2, type City, type Detail, type Door, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Reg, type Surf, type Wall, type Win, type XZ } from './_api.ts';
import { COURT_DOOR, COURT_Y, Court } from './_temple-hoyne-buell-hall-court.ts';
import { MAIN_DOOR, MAIN_H, MAIN_W, PAIR_H, PAIR_W, SOUTH_DOOR, SOUTH_Y, WEST_DOOR, WEST_Y, landing, reseat } from './_temple-hoyne-buell-hall-doors.ts';
import { Spiral } from './_temple-hoyne-buell-hall-spiral.ts';
import { Path, Pen, Run, SKIP, cap, curve, flat, post, rnd, tone, type Grid } from './_temple-hoyne-buell-hall-pen.ts';

const ID = 'osm:way/137367444';
const LOW = 0, WEDGE = 1, HIGH = 2, SKY = 12, SPINE = 13, STAIR = 14, LINK = 15, SLIVER = 16, NORTH = 17, NORTH_TOP = 18, EAST = 19, EAST_TOP = 20, BAY = 21;

const WHITE = flat(0xeeede6), WHITE2 = flat(0xdedcd4), SOFFIT = flat(0xd6d5cf);
const BRICKC = 0xc8744a;
let BRICK = flat(BRICKC, SURF.brick3);
const STONE = flat(0xe9dcc0), BUFF = flat(0xb8a88e, SURF.dressed), BUFF2 = flat(0xa3947c, SURF.dressed);
const PANEL = flat(0x737b86), SEAM = flat(0x5c636c), DARK = flat(0x24272a), CONC = flat(0xb5b0a6, SURF.concrete);
const PAVE = flat(0xc2bbae, SURF.concrete), STEEL = flat(0xa9adb0, SURF.metal), LAMP = flat(0xffe2b8, SURF.lamp), ROOF = flat(0x8a8780, SURF.membrane);
const PAVER = flat(0xc6b394, SURF.concrete), JOINTC = flat(0xc4c3bd);
const SKYGLASS = flat(0x3c4a55, SURF.glass), PLANT = flat(0xc9cccd);

const CURVE: XZ[] = [[-82.5, 573.5], [-78, 582.2], [-73.8, 594.5], [-71.3, 607.8], [-69.01, 625.9]];
const BAYS = 48, SOFF = 4.8, TOP = 15.4;
const TIER0 = 5.35, PITCH = 2.45, TALL = 2.03, CLER0 = 12.7, CLER1 = 15.0;
const BRICKTOP = 11, BARTOP = 13.4, BAND = 9.45, SILL = 3.3, HEAD = 9.3, CL0 = 11.2, CL1 = 12.65;

interface Ctx { k: MassSite; b: MeshBuf; Y: number; lod: number; close: boolean }
type Job = (c: Ctx) => void;
type Fitting = (k: SiteKit, on: (w: Wall) => KitWall | undefined) => void;
interface Layout { brick: Surf; doors: Door[]; jobs: Job[][]; solids: ((b: MeshBuf, Y: number) => void)[][]; fittings: Fitting[] }
const layouts = new WeakMap<Model, Layout>();

class Build {
  readonly city: City; readonly m: Model; readonly Y: number; readonly L: Layout; readonly like: Win;
  private ids = new Map<string, number>();
  constructor(city: City, m: Model) {
    this.city = city; this.m = m; this.Y = m.base; this.like = m.detail![NORTH].style.win;
    this.L = { brick: material('brick_tan', '#c8744a', flat(BRICKC, SURF.brick3)), doors: m.doors ?? [], jobs: m.masses.map(() => []), solids: m.masses.map(() => []), fittings: [] };
  }
  on(i: number, j: Job) { this.L.jobs[i].push(j); }
  solid(i: number, j: (b: MeshBuf, Y: number) => void) { this.L.solids[i].push(j); }
  court?: Court;
  g(x: number, z: number) { const y = this.court?.at(x, z) ?? NaN; return (Number.isNaN(y) ? this.city.groundY(x, z) : y) - this.Y; }
  d(i: number): Detail { return this.m.detail![i]; }
  grid(bw: number, fh: number, o: Partial<Win>): Grid {
    const win: Win = {
      ...this.like, mode: MODE.ribbon, floorH: fh, w: bw, h: fh, sill: 0, recess: 0.02, cols: 1, rows: 1, trim: WHITE.c, trimBits: 0, frame: 0xf0efe8,
      frameW: 0.035, seed: 41, lit: 0.5, band: 0, glass: 0x3a4650, group: 1, lift: 0, fit: 0, uneven: 0, barred: true, deep: false, base: this.Y, ...o,
    };
    const key = JSON.stringify(win);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(win)));
    return { id, bw, fh, wall: WHITE };
  }
  wall(i: number, nx: number, nz: number, p: XZ): Wall {
    let best = this.d(i).walls[0], bd = Infinity;
    for (const w of this.d(i).walls) {
      if (w.e.nx * nx + w.e.nz * nz < 0.9 || w.e.len < 0.5) continue;
      const e = w.e, s = Math.max(0, Math.min(e.len, (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz)), [x, z] = pt2(e, s);
      const d = Math.hypot(x - p[0], z - p[1]);
      if (d < bd) { bd = d; best = w; }
    }
    return best;
  }
}

const hide = (w: Wall) => fitOf(w).cuts.push({ s0: -1, s1: w.e.len + 1, y0: -1e4, y1: 1e4 });
const along = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;
const pen = (c: Ctx, e: Edge) => { const p = new Pen(c.b, e, c.Y, c.lod, c.close); p.soft = true; return p; };
const run = (c: Ctx, p: Path) => new Run(c.b, p, c.Y, c.lod, c.close);
const BLUE: Partial<Win> = { mode: MODE.curtain, glass: 0x142c5c, lit: 0.85 };
const CLEAR: Partial<Win> = { mode: MODE.ribbon, glass: 0x8aa8a8, lit: 1.2 };
const SHADE: Partial<Win> = { mode: MODE.ribbon, glass: 0x4a5a58, lit: 1.1 };
const DEEP: Partial<Win> = { mode: MODE.curtain, glass: 0x1a2428, lit: 1.1 };
const OFFICE: Partial<Win> = { mode: MODE.ribbon, glass: 0x34404a, lit: 0.7 };
const onCurve = (w: Wall) => w.e.nx < -0.8 && w.e.a[1] > 573 && w.e.len > 5;


function sheet(B: Build, s0: number, s1: number, y0: number, y1: number, pitch: number, look: Partial<Win>, rows = 1) {
  const n = Math.max(1, Math.round((s1 - s0) / pitch)), bw = (s1 - s0) / n;
  return { n, bw, s0, s1, y0, y1, g: B.grid(bw, y1 - y0, { ...look, rows: 1, frameW: 0.01 }), far: B.grid(bw, y1 - y0, { ...look, rows, frameW: 0.06 }), rows };
}
type Sheet = ReturnType<typeof sheet>;
function glaze(r: Run, S: Sheet, o: number, bars: number[] = [], t = 0.07, d = 0.07, frame = true) {
  r.glass(r.lod ? S.far : S.g, S.s0, S.s1, S.y0, S.y1, o);
  if (r.lod) return;
  r.use(WHITE);
  if (!r.close) {
    const h = Math.max(t, 0.1) / 2, z = o + d;
    for (let i = frame ? 0 : 1; i <= (frame ? S.n : S.n - 1); i++) { const x = S.s0 + i * S.bw; r.rect(x - h, x + h, S.y0, S.y1, z); }
    for (const y of bars) r.rect(S.s0, S.s1, y - h, y + h, z - 0.01);
    if (frame) { r.rect(S.s0, S.s1, S.y0, S.y0 + 2 * h, z - 0.01); r.rect(S.s0, S.s1, S.y1 - 2 * h, S.y1, z - 0.01); }
    return;
  }
  const w = Math.max(t, 0.085);
  for (let i = frame ? 0 : 1; i <= (frame ? S.n : S.n - 1); i++) cap(r, S.s0 + i * S.bw, w, S.y0, S.y1, o, o + d);
  for (const y of bars) r.box(S.s0, S.s1, y - w / 2, y + w / 2, o, o + d - 0.01, SKIP.ends | SKIP.top);
  if (frame) { r.box(S.s0, S.s1, S.y0, S.y0 + t, o, o + d, SKIP.under | SKIP.ends); r.box(S.s0, S.s1, S.y1 - t, S.y1, o, o + d, SKIP.top | SKIP.ends); }
}

interface Entry { e: Edge; s: number; w: number; h: number; y: number; o: number }
const entry = (e: Edge, s: number, y: number, w: number, h: number, o = 0.12): Entry => ({ e, s, w, h, y, o });
const ALU: DoorOpts = { kind: 'storefront', color: WHITE.c, frame: WHITE.c, inside: true, handle: 'pull', mid: 1.05, closer: true, kick: WHITE2, metal: STEEL, frameW: 0.09, stile: 0.11, keep: true };
function storefront(c: Ctx, d: EdgeSpot, o: DoorOpts) {
  const b = c.k.m, i0 = b.nv, k = tone(WHITE, 0.95).c;
  craftDoor(c.k, d, o);
  for (let i = i0 * 4; i < b.nv * 4; i += 4) {
    if (b.c[i] !== 0x15 || b.c[i + 1] !== 0x15 || b.c[i + 2] !== 0x15 || b.c[i + 3] !== 0) continue;
    b.c[i] = k >> 16; b.c[i + 1] = (k >> 8) & 255; b.c[i + 2] = k & 255;
  }
}
function leaves(c: Ctx, D: Entry) {
  storefront(c, { e: D.e, s0: D.s - D.w / 2 - 0.07, s1: D.s + D.w / 2 + 0.07, y0: D.y, y1: D.y + D.h + 0.07 }, { ...ALU, o: D.o });
}
function pair(c: Ctx, e: Edge, s: number, y: number, transom: number, run?: [number, number]) {
  const f = 0.06, a = run?.[0] ?? s - PAIR_W / 2 - f, b = run?.[1] ?? s + PAIR_W / 2 + f;
  storefront(c, { e, s0: a, s1: b, y0: y, y1: y + PAIR_H + 0.07 + transom + f }, { ...ALU, run, at: s, width: PAIR_W, height: PAIR_H, leaves: 2, bay: 0.8, transom, o: -0.015, frameW: f, threshold: false, closer: false });
}
function farFront(c: Ctx, e: Edge, g: Grid, s0: number, s1: number, y0: number, y1: number, at: number, w: number, head: number, bay = 1.5) {
  pane(c, e, g, s0, s1, y0, y1, 0.2);
  const p = pen(c, e).use(WHITE), t = c.lod ? 0.1 : 0.065, o = 0.26, l = at - w / 2, r = at + w / 2;
  const up = (x: number, h = t) => p.rect(x - h, x + h, y0, y1, o);
  up(s0 + t); up(l, t * 1.3); up(at); up(r, t * 1.3); up(s1 - t);
  for (const [a, b] of [[s0, l], [r, s1]]) { const n = Math.round((b - a) / bay); for (let i = 1; i < n; i++) up(a + ((b - a) * i) / n); }
  p.rect(s0, s1, head - t * 1.3, head + t * 1.3, o + 0.01); p.rect(s0, s1, y0, y0 + 0.16, o + 0.01); p.rect(s0, s1, y1 - 2 * t, y1, o + 0.01);
  p.rect(l, r, y0 + 1.05 - t, y0 + 1.05 + t, o + 0.01);
}
const world = (c: Ctx) => Rails.frame({ m: c.b, lod: c.lod, close: c.close }, undefined, { base: c.Y });
const GUARD: Rails.GuardOpts = { kind: 'bars', gap: 0.12, round: true, surf: WHITE, pitch: 1.6 };

function opening(B: Build, w: Wall, s0: number, s1: number, y0: number, y1: number) { fitOf(w).cuts.push({ s0, s1, y0: B.Y + y0, y1: B.Y + y1 }); }
function reveal(p: Pen, s0: number, s1: number, y0: number, y1: number, d: number, look: Surf) {
  p.use(look);
  p.quad(s0, y0, 0, s0, y0, -d, s0, y1, -d, s0, y1, 0, 1, 0, 0);
  p.quad(s1, y0, -d, s1, y0, 0, s1, y1, 0, s1, y1, -d, -1, 0, 0);
  p.quad(s0, y1, -d, s1, y1, -d, s1, y1, 0, s0, y1, 0, 0, -1, 0);
  p.quad(s0, y0, 0, s1, y0, 0, s1, y0, -d, s0, y0, -d, 0, 1, 0);
}
function downlight(p: Pen, s: number, y: number, o: number) {
  const [x, Y, z] = p.P(s, y, o), b = p.b, n = p.close ? 12 : 8;
  const disc = (r: number, h: number) => {
    const c = b.v(x, Y - h, z, 0, -1, 0, 0, 0);
    for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; b.v(x + r * Math.cos(t), Y - h, z + r * Math.sin(t), 0, -1, 0, 0, 0); }
    for (let i = 0; i < n; i++) b.tri(c, c + 1 + i, c + 1 + ((i + 1) % n));
  };
  b.paint(STEEL); disc(0.14, 0.006);
  b.paint(DARK); disc(0.115, 0.01);
  b.paint(LAMP); disc(0.085, 0.014);
}
const pane = (c: Ctx, e: Edge, g: Grid, s0: number, s1: number, y0: number, y1: number, o: number, k = 0) =>
  c.b.paint(g.wall, g.id, g.bw).wall(e, s0, s1, c.Y + y0, c.Y + y1, (k % 23) * g.bw, 0, o || 1e-4);


function band(r: Run, s0: number, s1: number, y0: number, y1: number) {
  const o = 0.7, lip = y1 - 0.24;
  if (r.lod) {
    r.use(WHITE).rect(s0, s1, lip - 0.04, y1, o);
    if (r.lod === 1) { r.use(WHITE2).strip(s0, s1, 0.05, y0, o, lip - 0.04); }
    else r.rect(s0, s1, y0, lip, o);
    return;
  }
  r.use(WHITE2).strip(s0, s1, 0, y0, o - 0.04, lip);
  r.use(WHITE);
  if (r.close) r.mould(s0, s1, [[o - 0.04, lip], [o, lip + 0.04], [o, y1 - 0.03], [o - 0.03, y1], [0, y1 + 0.03]], false);
  else r.mould(s0, s1, [[o - 0.04, lip], [o, lip + 0.04], [o, y1], [0, y1 + 0.03]], false);
  for (const [s, k] of [[s0, -1], [s1, 1]]) r.end(s, [[0, y0], [o - 0.04, lip], [o, lip + 0.04], [o, y1], [0, y1 + 0.03]], k);
}

function curtain(B: Build) {
  const C = curve(CURVE, BAYS), bw = C.len / BAYS, mid = C.thin(4), far = C.thin(12);
  const tier = B.grid(bw, TALL, { ...BLUE, rows: 1, frameW: 0.01 }), far3 = B.grid(bw, TALL, { ...BLUE, rows: 2, frameW: 0.06 });
  const cler = B.grid(bw * 2, CLER1 - CLER0, { ...CLEAR, frameW: 0.01 }), clerFar = B.grid(bw * 2, CLER1 - CLER0, { ...CLEAR, frameW: 0.06 });
  const half = C.thin(2), pick = (c: Ctx) => (c.lod === 0 ? (c.close ? C : half) : c.lod === 1 ? mid : far);
  B.on(HIGH, (c) => {
    const r = run(c, pick(c)), L = C.len;
    r.use(WHITE);
    if (c.lod) { r.rect(0, L, SOFF - 0.05, TIER0, 0.4); if (c.lod === 1) r.deck(0, L, SOFF - 0.05, -2.4, 0.4, false); }
    else r.mould(0, L, [[-2.6, SOFF - 0.05], [0.36, SOFF - 0.05], [0.42, SOFF + 0.01], [0.42, TIER0 - 0.05], [0.37, TIER0], [0, TIER0]]);
    for (let t = 0; t < 3; t++) {
      const y = TIER0 + t * PITCH;
      r.glass(c.lod ? far3 : tier, 0, L, y, y + TALL, 0, -t * 5 * bw);
      if (t < 2) band(r, 0, L, y + TALL, y + PITCH);
    }
    band(r, 0, L, TIER0 + 2 * PITCH + TALL, CLER0);
    r.glass(c.lod ? clerFar : cler, 0, L, CLER0, CLER1, 0);
    r.use(WHITE);
    if (c.lod) r.rect(0, L, CLER1, TOP, 0.28);
    else {
      r.mould(0, L, [[0, CLER1 + 0.04], [0.24, CLER1], [0.28, CLER1 + 0.04], [0.28, TOP - 0.04], [0.24, TOP], [-0.4, TOP], [-0.4, 15]]);
      for (let i = 0; i <= BAYS; i += 2) cap(r, i * bw, c.close ? 0.09 : 0.12, CLER0, CLER1, 0, 0.1);
      for (const s of [0.06, L - 0.06]) cap(r, s, 0.12, TIER0, CLER0, 0, 0.14);
    }
  });
  for (let t = 0; t < 3; t++) B.on(HIGH, (c) => {
    if (c.lod) return;
    const r = run(c, pick(c)).use(WHITE), y = TIER0 + t * PITCH;
    for (let i = 1; i < BAYS; i++) cap(r, i * bw, c.close ? 0.08 : 0.11, y, y + TALL, 0, 0.08);
    for (const f of [0.27, 0.73]) {
      const v = y + TALL * f;
      if (c.close) r.mould(0, C.len, [[0, v - 0.045], [0.05, v - 0.04], [0.065, v - 0.028], [0.065, v + 0.028], [0.05, v + 0.04]], false);
      else r.rect(0, C.len, v - 0.05, v + 0.05, 0.06);
    }
  });
  B.on(HIGH, (c) => {
    if (c.lod) return;
    const r = run(c, C).use(WHITE);
    for (let t = 0; t < 3; t++) {
      const y = TIER0 + t * PITCH + TALL, y1 = t < 2 ? TIER0 + (t + 1) * PITCH : CLER0;
      for (const s of [0.12, C.len - 0.12]) r.pen(s).cheek([[0, y - 0.4], [0.6, y1 - 0.26], [0, y + 0.05]], s - 0.06, s + 0.06);
    }
  });
  return C;
}


function colonnade(B: Build, C: Path, doors: Door[]) {
  const G = C.off(-1.8), n = 40, bw = G.len / n, mid = G.thin(4), far = G.thin(12);
  const cols: { x: number; z: number; g: number; s: number }[] = [];
  for (let i = 3; i <= 11; i++) {
    const B0 = B.m.masses[i].box, x = (B0.minX + B0.maxX) / 2, z = (B0.minZ + B0.maxZ) / 2;
    cols.push({ x, z, g: B.g(x, z), s: G.near([x, z]) });
  }
  cols.sort((a, b) => a.s - b.s);
  const W = 2.6, ground: number[] = [];
  const K = B.court!, sunk = COURT_Y - B.Y;
  for (let i = 0; i <= n; i++) ground.push(Math.max(...[0.1, 1.3, W].map((o) => B.g(...G.xz(i * bw, o)))));
  const low = -0.5, head = SOFF - 0.05, rail = 2.3, split = 0.3;
  const upper = B.grid(bw, head - split, { ...DEEP, frameW: 0.04 });
  const lower = B.grid(bw, split - sunk, { ...DEEP, frameW: 0.04, seed: 12 });
  const south = B.grid(bw, head - split, { ...DEEP, frameW: 0.035, seed: 23 });
  const cut = Math.round(G.near([-69.5, 607.8]) / bw), cs = cut * bw;
  const floor = Array.from({ length: n }, (_, i) => Math.ceil((Math.max(ground[i], ground[i + 1]) + 0.03) / 0.16) * 0.16);
  const low_ = (o: Door) => pt2(o.wall.e, o.s)[1] < 590;
  for (const o of doors) if (low_(o)) reseat(o, COURT_DOOR, 1, 0, COURT_Y, 0.98, 2.34);
  const ents = doors.filter((o) => !low_(o)).map((o) => { const s = G.near(pt2(o.wall.e, o.s)); return entry(G.edge(s, 0.02), s, o.ground + o.rise - B.Y, o.w, o.h); });
  for (let i = 1; i < n; i++) if (i > 6) floor[i] = Math.max(floor[i], floor[i - 1]);
  for (const D of ents) {
    const near = floor.map((_, i) => i).filter((i) => Math.abs((i + 0.5) * bw - D.s) < D.w / 2 + bw * 0.6);
    const y = Math.max(D.y - 0.01, ...near.map((i) => floor[i]));
    for (const i of near) floor[i] = y;
    D.y = y + 0.01;
  }
  const inDoor = (s: number) => ents.find((D) => Math.abs(s - D.s) < D.w / 2 + 0.15);
  const clear = (a: number, b: number, y: number) => {
    const out: [number, number][] = [];
    for (const D of ents) if (y > D.y - 0.1 && y < D.y + D.h + 0.15 && D.s > a && D.s < b) { out.push([a, D.s - D.w / 2 - 0.1]); a = D.s + D.w / 2 + 0.1; }
    out.push([a, b]);
    return out;
  };

  B.on(LOW, (c) => {
    const r = run(c, c.lod === 0 ? G : c.lod === 1 ? mid : far), L = G.len;
    r.glass(upper, 0, cs, split, head, 0);
    r.glass(south, cs, L, split, head, 0);
    r.glass(lower, 0, cs, sunk, split, 0);
    r.use(CONC).rect(cs, L, split - 1.5, split, 0.02);
    if (c.lod === 2) return;
    r.use(WHITE);
    for (const [a, b] of clear(0, cs, split)) r.box(a, b, split - 0.08, split + 0.08, 0, 0.1, SKIP.ends);
    r.box(0, cs, sunk + 2.4, sunk + 2.5, 0, 0.08, SKIP.ends | SKIP.top);
    if (c.lod) { for (const [a, b] of clear(0, L, rail)) r.rect(a, b, rail - 0.05, rail + 0.05, 0.08); return; }
    for (const [a, b] of clear(0, L, rail)) r.box(a, b, rail - 0.03, rail + 0.03, 0, 0.06, SKIP.ends | SKIP.top);
    for (let i = 0; i <= n; i++) {
      const s = i * bw, D = inDoor(s), y = D ? D.y + D.h : Math.min(floor[Math.min(n - 1, i)], floor[Math.max(0, i - 1)]);
      post(r, s, 0.06, y, head, 0, 0.07);
    }
    r.box(0, L, head - 0.12, head, 0, 0.12, SKIP.top | SKIP.ends);
  });
  const runs: [number, number, number][] = [];
  for (let i = 0; i < n; i++) {
    if (G.xz((i + 1) * bw)[1] <= K.end) continue;
    const last = runs[runs.length - 1]; if (last && Math.abs(last[2] - floor[i]) < 1e-3) last[1] = (i + 1) * bw; else runs.push([i * bw, (i + 1) * bw, floor[i]]);
  }
  if (runs.length) runs[0][0] = G.near([K.gx(K.end), K.end]);
  B.on(LOW, (c) => K.draw(c.b, c.lod, c.close));
  B.solid(LOW, (b) => K.collide(b));
  B.on(LOW, (c) => {
    if (c.lod === 2) return;
    const r = run(c, c.lod ? mid : G);
    r.use(PAVE);
    for (const [a, b, y] of runs) r.box(a, b, low - 1, y, 0, W, SKIP.under);
    if (c.lod) return;
    r.use(WHITE);
    for (const [a, b, y] of runs) r.box(a, b, y, y + 0.1, 0, 0.1, SKIP.under | SKIP.ends);
    if (c.close) {
      r.use(tone(PAVE, 0.8));
      for (let i = 1; i < n; i++) if (floor[i] === floor[i - 1] && runs.length && i * bw > runs[0][0]) r.deck(i * bw - 0.012, i * bw + 0.012, floor[i] + 0.004, 0.1, W);
    }
  });
  B.solid(LOW, (b, Y) => {
    const r = new Run(b, mid, Y, 1);
    for (const [a, z, y] of runs) r.box(a, z, y - 1.5, y, 0, W, SKIP.under);
  });
  B.on(LOW, (c) => {
    for (const D of ents) leaves(c, D);
    for (const q of cols) {
      const y0 = c.Y + q.g - 1, h = c.Y + head - y0;
      c.b.paint(WHITE).cyl(q.x, y0, q.z, 0.32, 0.32, h, c.close ? 24 : c.lod ? 8 : 12, false);
      if (c.close) {
        c.b.paint(WHITE2).cyl(q.x, c.Y + head - 0.12, q.z, 0.36, 0.36, 0.12, 24, false);
      }
    }
    if (c.lod) return;
    c.b.paint(LAMP);
    for (let i = 0; i + 1 < cols.length; i++) { const [x, z] = G.xz((cols[i].s + cols[i + 1].s) / 2, 0.9); c.b.cyl(x, c.Y + head - 0.03, z, 0.14, 0.14, 0.03, 10, false); c.b.faceTo(Array.from({ length: 8 }, (_, j): P3 => [x + 0.14 * Math.cos(j * 0.785), c.Y + head - 0.03, z + 0.14 * Math.sin(j * 0.785)]), 0, -1, 0); }
  });
  const D = ents[ents.length - 1];
  if (D) B.on(LOW, (c) => c.k.castLight(pen(c, D.e).P(D.s, 3.9, 1.2), { color: 0xffe2b8, intensity: 4, range: 16 }));
  return G;
}


function stairTower(B: Build) {
  const top = 14.4, foot = 0.45, head = 14.05, post_ = 0.05;
  const faces: [Wall, number, number, number][] = [];
  for (const w of B.d(STAIR).walls) {
    hide(w);
    for (const r of w.runs) if (r.hide < B.Y + 13.9) faces.push([w, r.s0, r.s1, r.hide - B.Y]);
  }
  for (const [w, s0, s1, under] of faces) {
    const P = Path.of(w.e), y0 = Math.max(foot, under), lo = y0 > foot ? y0 : -1;
    const west = w.e.nx < -0.9, duct = west ? 2.3 : 0, a = s0 + (duct || post_), b = s1 - post_;
    const span = b - a, side = Math.min(0.55, span * 0.16), mid = span - 2 * side, nm = Math.max(1, Math.round(mid / 1.9));
    const crown = head - y0 > 4 ? head - 1.1 : head, nr = Math.max(1, Math.round((crown - y0) / 2.7));
    const look = { ...CLEAR, frameW: 0.035 };
    const parts = [sheet(B, a, a + side, y0, crown, side, look, nr), sheet(B, a + side, b - side, y0, crown, mid / nm, look, nr), sheet(B, b - side, b, y0, crown, side, look, nr)];
    if (crown < head) parts.push(...parts.map((T) => sheet(B, T.s0, T.s1, crown, head, T.bw, look, 1)));
    const D = duct ? sheet(B, s0 + post_, s0 + duct - 0.12, y0, head, 2, { ...CLEAR, glass: 0x6f8a8c, frameW: 0.04, seed: 5 }, 4) : undefined;
    const rows = (T: Sheet) => Array.from({ length: T.rows - 1 }, (_, i) => T.y0 + ((T.y1 - T.y0) * (i + 1)) / T.rows);
    const l = s0 - (s0 < 0.01 ? 0.05 : 0), rt = s1 + (s1 > w.e.len - 0.01 ? 0.05 : 0);
    B.on(STAIR, (c) => {
      const r = run(c, P), p = pen(c, w.e);
      r.use(WHITE);
      if (c.lod) r.rect(s0, s1, lo, top, 0);
      else { r.rect(s0, s1, lo, y0, 0); r.rect(s0, s1, head, top, 0); }
      for (const S of parts) r.glass(c.lod ? S.far : S.g, S.s0, S.s1, S.y0, S.y1, 0.02);
      if (!c.lod) {
        r.use(WHITE);
        for (const S of parts.slice(0, 3)) for (let i = 0; i < S.n; i++) if (S.s0 + i * S.bw > a + 0.01) cap(r, S.s0 + i * S.bw, c.close ? 0.07 : 0.1, y0, head, 0.02, 0.11);
        for (const y of [...rows(parts[1]), ...(crown < head ? [crown] : [])]) {
          if (c.close) r.box(a, b, y - 0.035, y + 0.035, 0.02, 0.1, SKIP.ends | SKIP.top); else r.rect(a, b, y - 0.05, y + 0.05, 0.1);
        }
      }
      if (D) glaze(r, D, 0.02, rows(D), 0.07, 0.08);
      if (c.lod === 2) return;
      p.use(WHITE);
      p.pad(l, s0 + post_ + 0.02, lo, top, 0, 0.05, SKIP.under);
      p.pad(s1 - post_ - 0.02, rt, lo, top, 0, 0.05, SKIP.under);
      if (duct) p.pad(s0 + duct - 0.14, s0 + duct + 0.02, lo, top, 0, 0.08, SKIP.under);
      p.pad(l, rt, head, top, 0, 0.13);
      if (y0 === foot) p.pad(s0, s1, lo, foot, 0, 0.1, SKIP.under);
    });
  }
  B.on(STAIR, (c) => {
    if (c.lod === 2) return;
    c.b.paint(WHITE).sweep(B.m.masses[STAIR].poly[0], [[0, c.Y + 14], [0, c.Y + top], [-0.35, c.Y + top], [-0.35, c.Y + 14]]);
  });
}

function southEntry(B: Build, door: Door | undefined) {
  const w = B.d(LINK).walls.find((q) => q.e.nz > 0.9);
  if (!w) return;
  const e = w.e, P = Path.of(e), len = e.len, top = 13.2, y = SOUTH_Y - B.Y, head = y + 3.0;
  const E2 = edgeAB([e.a[0], SOUTH_DOOR[1]], [e.b[0], SOUTH_DOOR[1]]), at = SOUTH_DOOR[0] - e.a[0], s = along(e, SOUTH_DOOR);
  const back = (x: number) => pt2(e, (x / E2.len) * len)[1] - SOUTH_DOOR[1];
  if (door) reseat(door, SOUTH_DOOR, 1, 0, SOUTH_Y, PAIR_W, PAIR_H);
  opening(B, w, 0.12, len - 0.12, y - 0.3, head);
  const S = sheet(B, 0.12, len - 0.12, head + 0.4, top - 0.4, 1.7, { ...CLEAR, frameW: 0.045, seed: 17 }, 4);
  const farG = B.grid(len, 3, { ...DEEP, frameW: 0.01 });
  const bars = [1, 2, 3].map((j) => S.y0 + ((S.y1 - S.y0) * j) / 4);
  B.on(LINK, (c) => {
    const r = run(c, P), p = pen(c, e);
    glaze(r, S, c.lod ? 0.06 : 0.03, bars, 0.07, 0.08);
    if (!c.close) farFront(c, e, farG, 0.12, len - 0.12, y, head, s, 1.9, head - 0.7, 0.8);
    else {
      pair(c, E2, at, y, head - y - PAIR_H - 0.13, [0.12, E2.len - 0.12]);
      const q = pen(c, E2).use(WHITE2), a = 0.12, b = E2.len - 0.12, da = back(a), db = back(b);
      q.poly([[a, y - 0.3, 0], [a, y - 0.3, da + 0.05], [a, head, da + 0.05], [a, head, 0]], 1, 0, 0);
      q.poly([[b, y - 0.3, 0], [b, y - 0.3, db + 0.05], [b, head, db + 0.05], [b, head, 0]], -1, 0, 0);
      q.poly([[a, head, 0], [b, head, 0], [b, head, db + 0.05], [a, head, da + 0.05]], 0, -1, 0);
      q.use(PAVER).poly([[a, y, 0], [b, y, 0], [b, y, 0.15], [a, y, 0.15]], 0, 1, 0);
    }
    if (c.lod === 2) return;
    p.use(WHITE);
    p.box(0, len, head, head + 0.4, 0, 0.3, SKIP.ends);
    p.box(0, len, top - 0.4, top + 0.4, 0, 0.15, SKIP.ends);
    p.box(0, 0.12, y - 0.5, top, 0, 0.14, SKIP.caps); p.box(len - 0.12, len, y - 0.5, top, 0, 0.14, SKIP.caps);
    if (c.lod) return;
    p.use(WHITE2).rect(0, len, head + 0.18, head + 0.22, 0.305);
    pen(c, E2).use(DARK).box(at + 0.91, at + 0.95, y + 1.1, y + 1.24, 0.08, 0.12);
  });
  B.solid(LINK, (m, Y) => {
    const q = new Pen(m, E2, Y, 1), a = 0.12, b = E2.len - 0.12;
    q.poly([[a, y, 0], [b, y, 0], [b, y, 0.15], [a, y, 0.15]], 0, 1, 0);
  });
  const F = edgeAB([-64.6, 632.9], [-60.7, 632.9]), rows: number[] = [];
  for (let o = 0; o <= 25; o += 2.5) rows.push(o);
  const hs = rows.map((o) => [0, 1.95, 3.9].map((x) => (o ? Math.max(B.g(...pt2(F, x, o)), B.g(...pt2(F, x, o + 1.2)), B.g(...pt2(F, x, o - 1.2))) + 0.02 + 0.06 * Math.min(1, o / 5) : y)));
  const edgeL = (o: number) => (o < 7.5 ? 0 : 0.2), edgeR = (o: number) => (o < 15 ? 3.9 : 3.6);
  B.solid(LINK, (m, Y) => {
    const W = (x: number, h: number, o: number): P3 => { const [px, pz] = pt2(F, x, o); return [px, Y + h, pz]; };
    for (let i = 0; i + 1 < rows.length; i++) {
      const o0 = rows[i], o1 = rows[i + 1], a = edgeL(o0), b = edgeR(o0), A = hs[i], Z = hs[i + 1];
      m.faceTo([W(a, A[0], o0), W(1.95, A[1], o0), W(1.95, Z[1], o1), W(a, Z[0], o1)], 0, 1, 0);
      m.faceTo([W(1.95, A[1], o0), W(b, A[2], o0), W(b, Z[2], o1), W(1.95, Z[1], o1)], 0, 1, 0);
    }
  });
  B.on(LINK, (c) => {
    if (c.lod === 2) return;
    const p = pen(c, F);
    for (let i = 0; i + 1 < rows.length; i++) {
      const o0 = rows[i], o1 = rows[i + 1], a = edgeL(o0), b = edgeR(o0), A = hs[i], Z = hs[i + 1];
      p.use(PAVER);
      p.poly([[a, A[0], o0], [1.95, A[1], o0], [1.95, Z[1], o1], [a, Z[0], o1]], 0, 1, 0);
      p.poly([[1.95, A[1], o0], [b, A[2], o0], [b, Z[2], o1], [1.95, Z[1], o1]], 0, 1, 0);
      if (a > 0) p.poly([[a, A[0] - 0.3, o0], [a, Z[0] - 0.3, o1], [a, Z[0], o1], [a, A[0], o0]], -1, 0, 0);
      if (b < 3.9) p.poly([[b, A[2] - 0.3, o0], [b, Z[2] - 0.3, o1], [b, Z[2], o1], [b, A[2], o0]], 1, 0, 0);
      if (c.lod) continue;
      const H = (x: number, t: number) => { const k = x / 1.95, j = Math.min(1, Math.floor(k)), f = k - j, u = A[j] + (A[j + 1] - A[j]) * f, v = Z[j] + (Z[j + 1] - Z[j]) * f; return u + (v - u) * t + 0.008; };
      const lay = (l: number, m: number, t0: number, t1: number, lift = 0) => p.poly([[l, H(l, t0) + lift, o0 + 2.5 * t0], [m, H(m, t0) + lift, o0 + 2.5 * t0], [m, H(m, t1) + lift, o0 + 2.5 * t1], [l, H(l, t1) + lift, o0 + 2.5 * t1]], 0, 1, 0);
      if (o0 >= 7.5) { p.use(CONC); lay(a, a + 0.3, 0, 1, 0.004); }
      if (!c.close) continue;
      if (i > 7) continue;
      const l0 = o0 >= 7.5 ? a + 0.3 : a, n = 6, cw = 0.42;
      for (let k = 0; k < n; k++) {
        const t0 = k / n, t1 = (k + 1) / n;
        p.use(tone(PAVER, 0.82));
        lay(l0, 1.95, t0, t0 + 0.006); lay(1.95, b, t0, t0 + 0.006);
        for (let x = l0 + (k % 2 ? cw / 2 : cw), j = 0; x < b - 0.05; x += cw, j++) {
          const v = rnd(i * 31 + k * 7 + j * 1.3);
          p.use(tone(PAVER, 0.82)); lay(x - 0.008, x + 0.008, t0, t1);
          if (v < 0.22 && x + cw < b && (x + cw < 1.95 || x > 1.95)) { p.use(tone(PAVER, v < 0.11 ? 0.94 : 1.05)); lay(x + 0.01, x + cw - 0.01, t0 + 0.008, t1 - 0.002); }
        }
      }
    }
    const Z = hs[hs.length - 1], o = rows[rows.length - 1];
    p.use(PAVER).poly([[0.2, Z[0] - 0.3, o], [3.6, Z[2] - 0.3, o], [3.6, Z[2], o], [0.2, Z[0], o]], 0, 0, 1);
  });
}

function monitor(B: Build) {
  for (const w of B.d(HIGH).walls) for (const q of w.runs) {
    const y0 = q.hide - B.Y + 0.2, y1 = 14.75;
    if (onCurve(w) || q.hide === -Infinity || y1 - y0 < 0.6 || q.s1 - q.s0 < 1.5) continue;
    const S = sheet(B, q.s0 + 0.3, q.s1 - 0.3, y0, y1, 1.4, { ...SHADE, frameW: 0.05 }), P = Path.of(w.e);
    B.on(HIGH, (c) => glaze(run(c, P), S, c.lod ? 0.06 : 0.03, [], 0.08, 0.06));
  }
}


interface Tall { s: number; k: number; slot?: boolean }

function course(p: Pen, a: number, b: number, y0: number, y1: number) {
  p.use(STONE);
  if (p.lod) { p.rect(a, b, y0, y1, 0.04); return; }
  p.mould(a, b, [[0, y0 - 0.02], [0.04, y0 + 0.02]], false);
  p.use(STONE, joints(JOINT.stone, 1.5)).rect(a, b, y0 + 0.02, y1, 0.04);
  p.use(STONE).mould(a, b, [[0.04, y1], [0, y1 + 0.03]], false);
}

function wash(p: Pen, a: number, b: number, from: number, to: number, k: number, o = 0.008, feather = 0) {
  const m = p.b, i = m.nv, down = to < from, n = Math.max(feather ? 4 : 1, Math.round((b - a) / (feather ? 0.5 : 1.6)));
  p.use(BRICK);
  for (let j = 0; j <= n; j++) {
    const x = a + ((b - a) * j) / n, end = from + (to - from) * (0.7 + 0.6 * rnd(x * 1.7 + from)), lo = down ? end : from, hi = down ? from : end;
    const f = feather ? Math.min(1, Math.min(x - a, b - x) / feather) : 1, dark = tone(BRICK, 1 - (1 - k) * f * (0.8 + 0.4 * rnd(x * 2.3))).c;
    m.col = down ? BRICK.c : dark; p.v(x, lo, o, 0, 0, 1, x, lo + p.Y);
    m.col = down ? dark : BRICK.c; p.v(x, hi, o, 0, 0, 1, x, hi + p.Y);
  }
  for (let j = 0; j < n; j++) { const q = i + 2 * j; m.q(q, q + 2, q + 3, q + 1); }
  m.col = BRICK.c;
}

function brickFace(B: Build, lo: number, hi: number, nx: number, nz: number, at: XZ, centres: number[], slots: number[] = [], o: { holes?: boolean; cler?: boolean; w?: number; sill?: number; ends?: [number, number]; base?: boolean; plain?: boolean; tucked?: boolean } = {}) {
  const w = B.wall(lo, nx, nz, at), u = B.wall(hi, nx, nz, at), e = w.e, W = o.w ?? 2.1, sill = o.sill ?? SILL, d = 0.4;
  const list: Tall[] = centres.map((s, k) => ({ s, k: k + lo * 3 + w.i, slot: slots.includes(k) }));
  const g = B.grid(W, HEAD - sill, { ...OFFICE, cols: 1, rows: 1, frameW: 0.01 }), g3 = B.grid(W, HEAD - sill, { ...OFFICE, cols: 2, rows: 3, frameW: 0.05 });
  const gs = B.grid(2.2, BRICKTOP - 1.6, { ...SHADE, cols: 2, rows: 4, frameW: 0.06 });
  const gc = B.grid(2.2, CL1 - 11.05, { ...SHADE, cols: 2, frameW: 0.06 });
  for (const T of list) {
    if (T.slot) { opening(B, w, T.s - 1.1, T.s + 1.1, 1.6, BRICKTOP); opening(B, u, T.s - 1.1, T.s + 1.1, BRICKTOP, CL1); }
    else opening(B, w, T.s - W / 2, T.s + W / 2, sill, HEAD);
  }
  const small: [number, number][] = [];
  if (o.holes !== false) for (let i = 0; i + 1 < list.length; i++) {
    if (list[i + 1].s - list[i].s < 4.4) continue;
    for (const q of [-0.65, 0.65]) { const x = (list[i].s + list[i + 1].s) / 2 + q, y = HEAD - 0.8; small.push([x, y]); }
  }
  const lv = Array.from({ length: Math.max(2, Math.ceil(e.len / 6) + 1) }, (_, i) => i).map((i, _, l) => B.g(...pt2(e, (e.len * i) / (l.length - 1), 0.4)));
  const ground = Math.max(...lv), groundAt = (s: number) => { const t = Math.max(0, Math.min(lv.length - 1.001, (s / e.len) * (lv.length - 1))), i = Math.floor(t); return lv[i] + (lv[i + 1] - lv[i]) * (t - i); };
  const [e0, e1] = o.ends ?? [0, e.len];
  const doors = o.tucked ? [] : (B.m.doors ?? []).filter((D) => D.wall === w).map((D) => [D.s - D.w / 2 - 0.12, D.s + D.w / 2 + 0.12]);
  const free = (gaps: number[][]) => {
    const out: [number, number][] = [];
    let a = e0;
    for (const [l, r] of [...gaps].sort((p, q) => p[0] - q[0])) { if (l > a + 0.05) out.push([a, l]); a = Math.max(a, r); }
    if (e1 > a + 0.05) out.push([a, e1]);
    return out;
  };
  const slotGaps = list.filter((T) => T.slot).map((T) => [T.s - 1.45, T.s + 1.45]);
  const piers = free(list.map((T) => (T.slot ? [T.s - 1.45, T.s + 1.45] : [T.s - W / 2, T.s + W / 2])));
  if (list.length > 1) piers.forEach(([a, b], i) => {
    const k = [0.98, 1.02, 1, 0.99, 1.02][(i + w.i) % 5];
    if (k !== 1) fitOf(w).cuts.push({ s0: a, s1: b, y0: B.Y + SILL - 0.15, y1: B.Y + BAND + 0.15, coat: tone(B.L.brick, k), blank: true });
  });
  B.on(lo, (c) => {
    const p = pen(c, e), n0 = c.lod === 0;
    for (const T of list) {
      const s = T.s;
      if (T.slot) {
        const a = s - 1.1, b = s + 1.1, r = n0 ? 0.4 : 0;
        pane(c, e, gs, a, b, 1.6, BRICKTOP, -r, T.k);
        if (n0) reveal(p, a, b, 1.6, BRICKTOP, r, WHITE2);
        if (c.lod === 2) continue;
        p.use(WHITE);
        for (const q of [-1, 1]) p.pad(s + q * 1.1, s + q * 1.45, 1.3, BRICKTOP, 0, 0.35, SKIP.top);
        p.pad(a - 0.35, b + 0.35, 1.3, 1.6, -r, 0.36);
        p.pad(a - 0.5, b + 0.5, 9.2, 9.6, -r, 0.7);
        if (n0) {
          p.box(s - 0.06, s + 0.06, 1.6, BRICKTOP, -r, -r + 0.1, SKIP.caps);
          for (let j = 1; j < 4; j++) { const y = 1.6 + ((BRICKTOP - 1.6) * j) / 4; p.box(a, b, y - 0.05, y + 0.05, -r, -r + 0.09, SKIP.ends); }
        }
        continue;
      }
      const a = s - W / 2, b = s + W / 2, r = n0 ? d : 0;
      pane(c, e, n0 ? g : g3, a, b, sill, HEAD, -r, T.k);
      if (c.lod === 2) continue;
      p.use(STONE);
      if (sill > SILL) p.pad(a - 0.06, b + 0.06, sill - 0.12, sill, -r, 0.06);
      else if (n0) p.box(a, b, sill - 0.1, sill + 0.01, -r, 0.02, SKIP.ends | SKIP.under);
      if (!n0) continue;
      reveal(p, a, b, sill, HEAD, r, tone(BRICK, 0.95));
      p.use(WHITE);
      const f = -r + 0.08, t = 0.08, bar = c.close ? SKIP.ends : SKIP.ends | SKIP.caps;
      p.box(s - 0.05, s + 0.05, sill, HEAD, -r, f, SKIP.caps);
      for (const y of [sill + 1.0, HEAD - 0.9]) p.box(a, b, y - 0.04, y + 0.04, -r, f - 0.01, bar);
      p.box(a, a + t, sill, HEAD, -r, f, SKIP.caps | SKIP.left); p.box(b - t, b, sill, HEAD, -r, f, SKIP.caps | SKIP.right);
      p.box(a + t, b - t, sill, sill + t, -r, f, SKIP.under | SKIP.ends); p.box(a + t, b - t, HEAD - t, HEAD, -r, f, SKIP.top | SKIP.ends);
      if (c.close) {
        for (const q of [0, 1]) {
          const x0 = a + (q ? W / 2 + 0.05 : t), x1 = q ? b - t : s - 0.05, y0 = sill + t, y1 = sill + 0.96, v = 0.035, z = -r + 0.03;
          p.rect(x0, x0 + v, y0, y1, z); p.rect(x1 - v, x1, y0, y1, z); p.rect(x0 + v, x1 - v, y0, y0 + v, z); p.rect(x0 + v, x1 - v, y1 - v, y1, z);
        }
      }
      const u = rnd(T.k * 5.3 + s);
      if (u < 0.4) {
        p.use(flat(0x84847e));
        for (const q of [0, 1]) {
          const x0 = a + (q ? W / 2 + 0.05 : t), x1 = q ? b - t : s - 0.05, drop = 1.2 + ((u * 9.7 + q * 0.23) % 1) * 2.6;
          p.rect(x0, x1, HEAD - drop, HEAD - t, -r + 0.015);
        }
      }
      if (o.base !== false && !o.plain) {
        const y = SILL - 0.36, len = 0.7 + rnd(T.k * 3 + s) * 0.6;
        wash(p, a - 0.4, b + 0.4, y, y - len, 0.84, 0.008, 0.8);
      }
    }
    if (c.lod < 2) for (const [x, y] of small) {
      p.use(STONE);
      if (!n0) { p.disc(x, y, 0.26, 0.26, 6, 0.04); continue; }
      p.boss(x, y, c.close
        ? [[0.27, 0, 0.85], [0.27, 0.07, 0.95], [0.25, 0.09, 1.03], [0.215, 0.09, 1.03], [0.2, 0.03, 0.72], [0, 0.03, 0.76]]
        : [[0.27, 0, 0.9], [0.24, 0.09, 1.03], [0.2, 0.03, 0.74], [0, 0.03, 0.78]], c.close ? 20 : 10);
      p.rosette(x, y, 0.19, 0.032, 0.04, c.close ? 8 : 6);
      if (c.close) p.boss(x, y, [[0.05, 0.04, 0.9], [0.04, 0.08, 1], [0, 0.09, 1.03]], 8);
    }
    if (c.lod === 2) return;
    for (const [a, b] of free(slotGaps)) {
      course(p, a, b, BAND, BAND + 0.34);
      if (n0) wash(p, a, b, BRICKTOP - 0.1, BRICKTOP - 0.8, 0.84);
    }
    if (n0) for (const [a, b] of piers) wash(p, a, b, BAND - 0.02, BAND - 0.7, 0.86);
    if (o.base === false) return;
    for (const [a, b] of free([...slotGaps, ...doors])) {
      course(p, a, b, SILL - 0.34, SILL);
      p.use(tone(CONC, 0.82));
      const n = c.lod ? 1 : Math.max(1, Math.ceil((b - a) / 6));
      for (let i = 0; i < n; i++) {
        const x0 = a + ((b - a) * i) / n, x1 = a + ((b - a) * (i + 1)) / n, t0 = Math.min(2.5, groundAt(x0) + 0.22), t1 = Math.min(2.5, groundAt(x1) + 0.22);
        p.quad(x0, -3, 0.03, x1, -3, 0.03, x1, t1, 0.03, x0, t0, 0.03, 0, 0, 1);
        if (n0) {
          p.quad(x0, t0, 0.03, x1, t1, 0.03, x1, t1, 0, x0, t0, 0, 0, 1, 0);
          const m = c.b, i = m.nv;
          p.use(BRICK);
          m.col = tone(BRICK, 0.78).c; p.v(x0, t0, 0.006, 0, 0, 1, x0, t0 + p.Y); p.v(x1, t1, 0.006, 0, 0, 1, x1, t1 + p.Y);
          m.col = BRICK.c; p.v(x1, t1 + 0.8, 0.006, 0, 0, 1, x1, t1 + 0.8 + p.Y); p.v(x0, t0 + 0.8, 0.006, 0, 0, 1, x0, t0 + 0.8 + p.Y);
          m.q(i, i + 1, i + 2, i + 3);
          p.use(tone(CONC, 0.82));
        }
      }
      if (!n0 || o.plain) continue;
      p.use(tone(BRICK, 0.94));
      for (let y = SILL - 1.3; y > ground + 0.85; y -= 0.9) p.rect(a, b, y, y + 0.16, 0.016);
    }
  });
  if (o.cler === false) return;
  const even = Math.max(1, Math.round((e1 - e0) / (o.plain ? 5.2 : 6)));
  const cs: Tall[] = list.length && !o.plain ? list : Array.from({ length: even }, (_, k) => ({ s: e0 + ((e1 - e0) * (k + 0.5)) / even, k }));
  const pitch = cs.length > 1 ? cs[1].s - cs[0].s : e1 - e0;
  const gaps = cs.map((T, i) => {
    const l = i ? (cs[i - 1].s + T.s) / 2 : Math.max(e0 + 0.1, T.s - pitch / 2), r = i + 1 < cs.length ? (cs[i + 1].s + T.s) / 2 : Math.min(e1 - 0.1, T.s + pitch / 2);
    const hw = Math.min(T.s - l, r - T.s) - 0.3;
    return { T, a: T.s - hw, b: T.s + hw };
  });
  const lights = gaps.filter((q) => !q.T.slot && q.b - q.a > 1).map((q) => {
    const wd = Math.round((q.b - q.a) * 20) / 20;
    const n = o.plain ? 3 : 2;
    return { ...q, n, a: q.T.s - wd / 2, b: q.T.s + wd / 2, g: B.grid(wd / n, CL1 - CL0, { ...OFFICE, frameW: 0.06 }) };
  });
  for (const q of lights) opening(B, u, q.a, q.b, CL0, CL1);
  B.on(hi, (c) => {
    const p = pen(c, u.e), n0 = c.lod === 0, r = n0 ? 0.3 : 0;
    for (const T of list) if (T.slot) {
      pane(c, u.e, gc, T.s - 1.1, T.s + 1.1, 11.05, CL1, n0 ? -0.4 : 0, T.k);
      p.use(WHITE2).rect(T.s - 1.1, T.s + 1.1, BRICKTOP - 0.01, 11.05, n0 ? -0.4 : 0);
      if (n0) reveal(p, T.s - 1.1, T.s + 1.1, BRICKTOP, CL1, 0.4, WHITE2);
      if (c.lod < 2) { p.use(WHITE); for (const q of [-1, 1]) p.pad(T.s + q * 1.1, T.s + q * 1.45, BRICKTOP, CL1, 0, 0.35, SKIP.caps); }
    }
    for (const q of lights) {
      pane(c, u.e, q.g, q.a, q.b, CL0, CL1, -r, q.T.k);
      if (!n0) continue;
      reveal(p, q.a, q.b, CL0, CL1, r, WHITE2);
      p.use(WHITE);
      for (let j = 1; j < q.n; j++) { const x = q.a + j * q.g.bw; p.box(x - 0.06, x + 0.06, CL0, CL1, -r, -r + 0.12, SKIP.caps); }
      p.box(q.a, q.b, CL0, CL0 + 0.08, -r, -r + 0.08, SKIP.under | SKIP.ends); p.box(q.a, q.b, CL1 - 0.08, CL1, -r, -r + 0.08, SKIP.top | SKIP.ends);
    }
  });
}

function fascia(B: Build, hi: number) {
  const d = B.d(hi), ring = B.m.masses[hi].poly[0];
  const open = d.walls.map((w) => w.runs.some((r) => r.hide < B.Y + BARTOP - 0.3));
  B.on(hi, (c) => {
    const Y = c.Y, skip = (i: number) => !open[i], F = c.b.facade;
    c.b.facade = null;
    c.b.paint(WHITE);
    if (c.lod) c.b.sweep(ring, [[0.35, Y + CL1], [0.35, Y + BARTOP + 0.45]], skip);
    else {
      c.b.sweep(ring, c.close ? [[0, Y + CL1], [0.4, Y + CL1], [0.4, Y + BARTOP + 0.45], [-0.35, Y + BARTOP + 0.45], [-0.35, Y + BARTOP]] : [[0, Y + CL1 + 0.05], [0.4, Y + CL1], [0.4, Y + BARTOP + 0.45], [-0.35, Y + BARTOP + 0.6]], skip);
      c.b.sweep(ring, [[0, Y + BRICKTOP - 0.12], [0.12, Y + BRICKTOP - 0.04], [0.12, Y + CL0], [0, Y + CL0]], skip);
      d.walls.forEach((w, i) => {
        if (!open[i]) return;
        const p = pen(c, w.e), n = open.length;
        for (const [s, k, j] of [[0, -1, (i + n - 1) % n], [w.e.len, 1, (i + 1) % n]]) if (!open[j]) p.poly([[s, CL1, 0], [s, CL1, 0.4], [s, BARTOP + 0.45, 0.4], [s, BARTOP + 0.45, 0]], k, 0, 0);
      });
    }
    c.b.facade = F;
  });
}

const spread = (a: number, b: number, n: number) => Array.from({ length: n }, (_, i) => a + ((b - a) * i) / Math.max(1, n - 1));

const eastBays = (e: Edge) => spread(4.8, e.len - 3.6, 12);

function bars(B: Build) {
  let e = B.wall(NORTH, 0, -1, [-80, 555]).e;
  brickFace(B, NORTH, NORTH_TOP, 0, -1, [-80, 555], spread(3.6, e.len - 3.6, 6));
  e = B.wall(EAST, 1, 0, [-52, 600]).e;
  brickFace(B, EAST, EAST_TOP, 1, 0, [-52, 600], eastBays(e), [2, 7]);
  e = B.wall(NORTH, -1, 0, [-100.4, 558]).e;
  brickFace(B, NORTH, NORTH_TOP, -1, 0, [-100.4, 558], [e.len / 2], [], { holes: false });
  e = B.wall(NORTH, -1, 0, [-103, 565]).e;
  brickFace(B, NORTH, NORTH_TOP, -1, 0, [-103, 565], [e.len / 2], [], { holes: false, w: 2.6, sill: 4.2 });
  brickFace(B, NORTH, NORTH_TOP, 0, -1, [-101.6, 561.8], [], [], { holes: false, cler: false });
  brickFace(B, NORTH, NORTH_TOP, 0, 1, [-100.4, 568], [], [], { holes: false });
  brickFace(B, NORTH, NORTH_TOP, 1, 0, [-64, 560], [], [], { holes: false });
  e = B.wall(EAST, 0, 1, [-58, 648.5]).e;
  brickFace(B, EAST, EAST_TOP, 0, 1, [-58, 648.5], [e.len / 2], [], { holes: false });
  brickFace(B, EAST, EAST_TOP, 0, 1, [-53.7, 646.5], [], [], { holes: false });
  brickFace(B, EAST, EAST_TOP, 1, 0, [-55.2, 647.5], [], [], { holes: false, cler: false });
  brickFace(B, EAST, EAST_TOP, -1, 0, [-61, 640], [4.2, 10.4], [], { holes: false, plain: true, w: 2.3, tucked: true });
  brickFace(B, EAST, EAST_TOP, 0, -1, [-56, 566.5], [], [], { holes: false, ends: [0, 4.8] });
  fascia(B, NORTH_TOP); fascia(B, EAST_TOP);
  const N = B.wall(NORTH, 0, -1, [-80, 555]), Ea = B.wall(EAST, 1, 0, [-52, 600]);
  const nc = spread(3.6, N.e.len - 3.6, 6), ec = eastBays(Ea.e);
  const ge = B.g(...pt2(Ea.e, ec[1], 0.5));
  B.L.fittings.push((_, on) => {
    const n = on(N), q = on(Ea), louvre = { kind: 'louvre' as const, width: 1.0, h: 0.7, o: 0.01 };
    if (n) {
      for (const i of [1, 3]) Parts.vent(n, (nc[i] + nc[i + 1]) / 2, 1.7, louvre);
    }
    if (q) {
      for (const i of [0, 4, 9]) Parts.vent(q, (ec[i] + ec[i + 1]) / 2, 1.8, louvre);
      Parts.meter(q, 3.2, ge + 1.0, { kind: 'gas', ground: ge, o: 0.05 });
      Parts.conduit(q, [[ec[0] - 0.4, ge], [ec[0] - 0.4, 2.2], [ec[0] + 0.4, 2.2]], { count: 2, o: 0.05 });
    }
  });
}


function entrances(B: Build, doors: Map<string, Door>) {
  const take = (o: Door, o2 = 0.12) => entry(o.wall.e, o.s, o.ground + o.rise - B.Y, o.w, o.h, o2);
  const M = doors.get('main');
  if (M) {
    const D = take(M), e = M.wall.e, s0 = along(e, [-57.6, 566.55]), s1 = along(e, [-63.95, 566.65]);
    const E2 = edgeAB(pt2(e, s0), pt2(e, s1)), P = Path.of(E2), len = E2.len;
    const at0 = along(E2, MAIN_DOOR);
    const up = sheet(B, 0.15, len - 0.1, 4.02, 10.6, 1.5, { ...SHADE }, 3);
    const crown = sheet(B, len - 2.75, len - 0.15, 11.2, 14.6, 1.3, { ...SHADE }, 2);
    const gpost = B.g(...pt2(E2, 0.2, 3.2));
    const seat = 0, apron = landing(E2, B.Y, -0.2, len + 0.1, seat, (s, o) => B.g(...pt2(E2, s, o)), CONC);
    D.h = MAIN_H; D.y = seat; D.w = MAIN_W;
    reseat(M, pt2(E2, at0), E2.tx, E2.tz, B.Y + seat, MAIN_W, D.h);
    const farG = B.grid(len, 3.6 - seat, { ...DEEP, frameW: 0.01 }), soff = 3.6, lid = 4.02;
    B.on(EAST, (c) => {
      const r = run(c, P), p = pen(c, E2);
      glaze(r, up, 0.06, [6.21, 8.41], 0.09, 0.08);
      glaze(r, crown, 0.14, [12.9], 0.1, 0.08);
      if (!c.close) farFront(c, E2, farG, 0.2, len, D.y, soff, at0, D.w, D.y + D.h);
      else storefront(c, { e: E2, s0: 0.2, s1: len, y0: D.y, y1: 3.5 }, { ...ALU, run: [0.2, len], at: at0, width: D.w, bay: 1.5, transom: 3.5 - D.y - D.h - 0.14, o: 0.04 });
      if (c.lod < 2) apron(c.b);
      c.k.castLight(p.P(len * 0.4, 1.9, 3.0), { color: 0xffe2b8, intensity: 2.4, range: 14 });
      if (c.lod === 2) return;
      p.use(WHITE);
      p.box(-0.2, len, c.lod ? soff : soff - 0.03, lid, 0, 3.5);
      p.soft = false; p.box(0.15, len + 0.05, 3.44, soff + 0.1, 0, 0.3, SKIP.top | SKIP.ends); p.soft = true;
      p.box(len - 3.0, len, 14.6, TOP, 0, 0.3);
      p.box(len - 3.0, len - 2.75, 11, 14.6, 0, 0.3, SKIP.caps);
      p.cyl(0.1, 3.2, gpost - 0.5, soff - 0.03, 0.12, 0.12, c.lod ? 8 : 16, false);
      p.box(-0.2, 0.2, -0.6, 10.9, 0, 0.3, SKIP.under);
      p.box(-0.2, len, 10.6, 11, 0, 0.6);
      Signs.lettering(Signs.frame(c.k, E2), 'TEMPLE HOYNE BUELL HALL', len / 2 - 0.1, (soff + lid) / 2, { face: 'bold', h: 0.22, w: len - 1.6, track: 0.08, color: 0x1c2430, on: WHITE, o: 3.5, style: 'flat', keep: 0.2 });
      if (c.lod) return;
      const under = (a: number, b: number, o0: number, o1: number, y: number) => p.quad(a, y, o0, b, y, o0, b, y, o1, a, y, o1, 0, -1, 0);
      const nx = 5, no = 3, m0 = 0.1, m1 = len - 0.25, q0 = 0.45, q1 = 3.25, cw = (m1 - m0) / nx, co = (q1 - q0) / no, face = soff - 0.045;
      p.use(JOINTC); under(m0, m1, q0, q1, face + 0.008);
      for (let i = 0; i < nx; i++) for (let j = 0; j < no; j++) {
        p.use(tone(SOFFIT, 0.97 + 0.05 * rnd(i * 3 + j)));
        under(m0 + i * cw + 0.015, m0 + (i + 1) * cw - 0.015, q0 + j * co + 0.015, q0 + (j + 1) * co - 0.015, face);
      }
      for (const i of [0, 2, 4]) for (const j of [0, 2]) downlight(p, m0 + (i + 0.5) * cw, face, q0 + (j + 0.5) * co);
      const panels = (a: number, b: number, y0: number, y1: number, cols: number, rows: number) => {
        const w = (b - a) / cols, h = (y1 - y0) / rows, gap = 0.04;
        p.use(JOINTC).rect(a, b, y0, y1, 0.2);
        for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) p.use(tone(WHITE2, 0.99 + 0.03 * rnd(i * 7 + j * 3 + y0))).rect(a + i * w + gap, a + (i + 1) * w - gap, y0 + j * h + gap, y0 + (j + 1) * h - gap, 0.22);
      };
      panels(-0.2, len - 3.0, 11, BARTOP, 3, 2);
      p.use(WHITE).box(-0.2, len - 3.0, BARTOP, BARTOP + 0.2, 0, 0.3, SKIP.right);
      p.use(JOINTC);
      if (c.close) for (const x of [len - 2.0, len - 1.0]) p.rect(x, x + 0.03, 14.62, TOP - 0.02, 0.31);
      p.use(STEEL).cyl(0.1, 3.2, gpost - 0.3, gpost + 0.08, 0.16, 0.16, 16);
      const q = at0 - D.w / 2 - 0.45;
      p.use(STEEL).box(q - 0.08, q + 0.08, D.y - 0.3, D.y + 1.35, 0.5, 0.62, SKIP.under);
      p.use(flat(0x1f5aa6)).disc(q, D.y + 0.95, 0.06, 0.06, 12, 0.625);
      p.use(DARK).box(q - 0.05, q + 0.05, D.y + 1.12, D.y + 1.28, 0.62, 0.65);
    });
    B.solid(EAST, (b, Y) => { apron(b, true); new Pen(b, E2, Y, 1).box(-0.02, 0.22, gpost - 0.5, 3.6, 3.08, 3.32, SKIP.caps, true); });
  }
  for (const key of ['se', 'nw']) {
    const o = doors.get(key);
    if (!o) continue;
    const D = take(o), a = Math.max(0.05, D.s - D.w / 2 - 0.5), b = Math.min(D.e.len - 0.05, D.s + D.w / 2 + 0.5);
    B.on(o.mass, (c) => {
      leaves(c, D);
      if (c.lod === 2) return;
      const p = pen(c, D.e);
      if (o.rise > 0.03) p.use(CONC).box(D.s - D.w / 2 - 0.3, D.s + D.w / 2 + 0.3, D.y - 0.6, D.y, 0, 1.2, SKIP.under);
    });
    B.L.fittings.push((_, on) => {
      const w = on(o.wall);
      if (!w) return;
      Parts.canopy(w, a, b, D.y + D.h + 0.25, { kind: 'metal', depth: 1.2, thick: 0.2, surf: WHITE, under: SOFFIT, lights: true, over: true });
      const side = D.s + D.w / 2 + 0.5 < D.e.len ? D.s + D.w / 2 + 0.35 : D.s - D.w / 2 - 0.35;
      Parts.intercom(w, side, D.y + 1.15, { o: 0.04, over: true });
    });
  }
}


function panelBay(B: Build, C: Path, G: Path, door: Door | undefined, westDoor: Door | undefined) {
  const w = B.wall(BAY, 0, 1, [-92, 576]), e = w.e, P = Path.of(e);
  const X = (x: number) => x + 98, deck = door ? door.ground + door.rise - B.Y : 0;
  const lowG = COURT_Y - B.Y, end = X(-84.1);
  const west = sheet(B, 0.5, 7.6, deck + 0.08, 3.6, 3.6, { ...DEEP, lit: 1.4, frameW: 0.03 });
  const slot = sheet(B, X(-87.2), end - 0.1, lowG, 14.2, 1.6, { ...DEEP, seed: 9 }, 8);
  const D = door ? entry(e, door.s, deck, door.w, door.h) : undefined;
  const pa = 3.4, pb = X(-87.2), py0 = 4.0, py1 = 13.2, out = 0.7;
  const corner = pt2(e, end), tip = C.xz(0), back: XZ = [-84.1, 573.6], g0 = G.xz(0), g1 = G.xz(2.2);
  const dz = COURT_DOOR[1], R1 = edgeAB(back, tip), R2 = edgeAB([corner[0], dz], [B.court!.gx(dz) + 0.05, dz]), court = lowG;
  const up = sheet(B, 0.1, R1.len - 0.1, SOFF, 14.6, 1.6, { ...DEEP, seed: 3 }, 4);
  const ds = COURT_DOOR[0] - corner[0], da = ds - 0.55, db = ds + 0.55, dh = court + 2.4, look = { ...DEEP, seed: 4 };
  const dn = [sheet(B, 0.1, da, court, dh, 1.3, look), sheet(B, db, R2.len - 0.1, court, dh, 1.3, look), sheet(B, 0.1, R2.len - 0.1, dh, SOFF - 0.05, 1.3, look, 3)];
  const rows = (T: Sheet) => Array.from({ length: T.rows - 1 }, (_, i) => T.y0 + ((T.y1 - T.y0) * (i + 1)) / T.rows);
  B.on(BAY, (c) => {
    const r1 = run(c, Path.of(R1)), r2 = run(c, Path.of(R2));
    r1.use(WHITE).rect(-0.05, R1.len + 0.05, SOFF - 0.05, TOP, 0);
    glaze(r1, up, 0.03, rows(up), 0.07, 0.07);
    r2.use(WHITE);
    r2.rect(-0.05, da, court - 0.3, SOFF, 0); r2.rect(db, R2.len + 0.05, court - 0.3, SOFF, 0); r2.rect(da, db, dh, SOFF, 0);
    for (const S of dn) glaze(r2, S, 0.03, rows(S), 0.07, 0.07);
    reveal(pen(c, R2), da, db, court, dh, 0.12, WHITE2);
    storefront(c, { e: R2, s0: da, s1: db, y0: court, y1: dh }, { ...ALU, o: -0.12, leaves: 1, latch: 'left', frameW: 0.06, threshold: false });
    c.b.paint(WHITE);
    for (const q of [[corner, back, tip], [corner, tip, g1], [tip, g0, g1], [corner, g1, R2.b]]) c.b.faceTo(q.map(([x, z]): P3 => [x, c.Y + SOFF - 0.05, z]), 0, -1, 0);
  });
  B.solid(BAY, (b, Y) => new Pen(b, R2, Y, 1).rect(0, R2.len, court - 0.5, SOFF, 0));
  B.on(BAY, (c) => {
    const p = pen(c, e), r = run(c, P), n0 = c.lod === 0, o = c.lod ? 0.06 : 0.03;
    p.use(BUFF).rect(e.len - 0.05, end, -4.5, 14.6, 0.005);
    glaze(r, west, o, [deck + 2.85], 0.06, 0.07);
    glaze(r, slot, o, rows(slot), 0.07, 0.07);
    if (D) leaves(c, D);
    const nx = 6, ny = 7, cw = (pb - pa) / nx, ch = (py1 - py0) / ny;
    const brackets = [[1, 6], [3, 6], [5, 6], [3, 4]].map(([i, j]) => [pa + i * cw - 0.3, py0 + (j + 1) * ch - 0.35]);
    p.use(PANEL).box(pa, pb, py0, py1, out - 0.06, out, n0 ? SKIP.front : 0, true);
    if (n0) {
      for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
        const v = 0.97 + rnd(i * 7.1 + j * 3.3) * 0.07, x0 = pa + i * cw, y0 = py0 + j * ch, q = c.b.nv;
        c.b.col = tone(PANEL, v * 0.95).c; p.v(x0, y0, out, 0, 0, 1, x0, y0); p.v(x0 + cw, y0, out, 0, 0, 1, x0 + cw, y0);
        c.b.col = tone(PANEL, v * 1.05).c; p.v(x0 + cw, y0 + ch, out, 0, 0, 1, x0 + cw, y0 + ch); p.v(x0, y0 + ch, out, 0, 0, 1, x0, y0 + ch);
        c.b.q(q, q + 1, q + 2, q + 3);
      }
    }
    p.use(tone(PANEL, 1.12));
    p.box(pa - 0.04, pb + 0.04, py1, py1 + 0.06, out - 0.1, out + 0.03, 0, true);
    p.box(pa - 0.04, pb + 0.04, py0 - 0.06, py0, out - 0.1, out + 0.03, 0, true);
    if (c.lod < 2) for (const x of [pa - 0.04, pb]) p.box(x, x + 0.04, py0, py1, out - 0.1, out + 0.03, SKIP.caps, true);
    if (c.lod < 2) {
      p.use(SEAM);
      for (let i = 1; i < nx; i++) p.rect(pa + i * cw - 0.045, pa + i * cw + 0.045, py0, py1, out + 0.012);
      for (let j = 1; j < ny; j++) { const t = j === 2 || j === 5 ? 0.08 : 0.04; p.rect(pa, pb, py0 + j * ch - t, py0 + j * ch + t, out + 0.014); }
      if (n0) {
        p.use(WHITE2);
        for (const i of [0.5, 3, 5.5]) for (const y of [py0 + 0.6, py1 - 0.8]) p.box(pa + i * cw - 0.06, pa + i * cw + 0.06, y, y + 0.12, 0, out - 0.06);
        p.use(WHITE);
        for (const [x, y] of brackets) p.cheek([[out, y - 0.22], [out + 0.6, y + 0.08], [out + 0.6, y + 0.16], [out, y + 0.16]], x - 0.1, x + 0.1);
      }
    }
    p.use(WHITE);
    const levels = [TIER0 - 0.45, TIER0 + TALL, TIER0 + PITCH + TALL, TIER0 + 2 * PITCH + TALL];
    const Z0 = C.xz(0.1, 0.12);
    for (const y of levels) {
      p.pad(0, pa, y, y + 0.35, 0, 0.12);
      if (c.lod === 2) continue;
      p.box(pb, end, y + 0.02, y + 0.38, 0.15, 0.45, SKIP.left, true);
      const A = pt2(e, end - 0.1, 0.3), E3 = edgeAB(A, Z0);
      c.b.paint(WHITE).box((A[0] + Z0[0]) / 2, c.Y + y + 0.03, (A[1] + Z0[1]) / 2, E3.len + 0.2, 0.34, 0.28, E3.tx, E3.tz, 0);
    }
    p.use(WHITE).pad(0.3, 7.8, 3.6, 3.88, 0, 0.5);
    p.pad(0, end, 14.2, 14.9, 0, 0.15);
    if (!n0) return;
    p.box(end - 0.15, end + 0.1, -4.5, 14.9, -0.1, 0.16, SKIP.under);
    for (const y of [6.4, 8.95, 11.5]) {
      p.use(BUFF2).box(1.5, 2.1, y - 0.3, y + 0.3, 0, 0.04);
      p.use(DARK);
      for (const i of [-0.11, 0.11]) for (const j of [-0.11, 0.11]) p.rect(1.8 + i - 0.09, 1.8 + i + 0.09, y + j - 0.09, y + j + 0.09, 0.05);
    }
    if (c.close) {
      p.use(BUFF2);
      for (let y = 1.2; y < 14; y += 1.2) { p.rect(0, pa, y, y + 0.02, 0.01); if (y < 3.9) p.rect(7.8, pb, y, y + 0.02, 0.01); }
      for (let x = 1.7; x < pb; x += 1.7) if (x < pa || x > 7.9) p.rect(x, x + 0.02, x < pa ? 4 : deck, x < pa ? 14.2 : 3.9, 0.012);
    }
  });

  const x0 = -98, x1 = -88.2, z0 = 576, z1 = 580.6, F = edgeAB([x0, z1], [x1, z1]), L = x1 - x0, Dp = z1 - z0, foot = lowG - 0.3;
  const Sp = new Spiral([-90.4, z1], [0, 1], COURT_Y, B.Y + deck), [ga, gb] = Sp.opening(0.1);
  const rails: P3[][] = [[[x0 + 0.1, deck, z0 + 0.1], [x0 + 0.1, deck, z1 - 0.1], [ga[0], deck, ga[1]]], [[gb[0], deck, gb[1]], [x1 - 0.1, deck, z1 - 0.1], [x1 - 0.1, deck, z0 + 0.1]]];
  B.on(BAY, (c) => Sp.draw(c.b, c.lod, c.close));
  B.solid(BAY, (b) => Sp.collide(b));
  B.on(BAY, (c) => {
    const b = c.b, Y = c.Y;
    b.paint(flat(0xc2a57e, SURF.dressed)).box((x0 + x1) / 2, Y + foot, (z0 + z1) / 2, L - 0.2, deck - 0.25 - foot, Dp - 0.1);
    b.paint(WHITE).box((x0 + x1) / 2, Y + deck - 0.25, (z0 + z1) / 2, L + 0.06, 0.23, Dp + 0.06, 1, 0, 2);
    b.paint(PAVE).faceTo([[x0 - 0.03, Y + deck, z0 - 0.1], [x1 + 0.03, Y + deck, z0 - 0.1], [x1 + 0.03, Y + deck, z1 + 0.03], [x0 - 0.03, Y + deck, z1 + 0.03]], 0, 1, 0);
    b.paint(WHITE).faceTo([[x0 - 0.03, Y + deck - 0.02, z1 + 0.03], [x1 + 0.03, Y + deck - 0.02, z1 + 0.03], [x1 + 0.03, Y + deck, z1 + 0.03], [x0 - 0.03, Y + deck, z1 + 0.03]], 0, 0, 1);
    if (c.lod === 2) return;
    const H = world(c);
    for (const R of rails) Rails.guard(H, R, GUARD);
    const S = pen(c, F).use(BUFF2), E = pen(c, edgeAB([x1 - 0.1, z1 - 0.05], [x1 - 0.1, z0 + 0.05])).use(BUFF2);
    for (const y of [deck - 1.1, deck - 2.4]) { E.rect(0, E.e.len, y, y + 0.03, 0.012); S.rect(0.1, L - 0.1, y, y + 0.03, -0.04); }
    E.rect(E.e.len / 2, E.e.len / 2 + 0.03, foot, deck - 0.25, 0.012);
    if (c.close) for (let s = 2; s < L; s += 2.4) S.rect(s, s + 0.025, foot, deck - 0.25, -0.04);
  });
  B.solid(BAY, (b, Y) => {
    b.box((x0 + x1) / 2, Y + foot, (z0 + z1) / 2, L, deck - foot, Dp);
    const H = Rails.frame({ m: b, lod: 0 }, undefined, { base: Y, solid: true });
    for (const R of rails) Rails.guard(H, R, GUARD);
  });

  const ww = B.wall(BAY, -1, 0, [-98, 572]), we = ww.e, WP = Path.of(we), s = along(we, WEST_DOOR);
  const wy = WEST_Y - B.Y, wh = PAIR_W / 2 + 0.06, wt = wy + 3.0, wd = WEST_DOOR[0] - pt2(we, s)[0] + 0.015;
  const W2 = edgeAB(pt2(we, s - wh, -wd), pt2(we, s + wh, -wd));
  if (westDoor) reseat(westDoor, WEST_DOOR, 0, 1, WEST_Y, PAIR_W, PAIR_H);
  opening(B, ww, s - wh, s + wh, wy - 0.3, wt);
  const stripRows = [5.4, 8.1, 10.8];
  const strip = sheet(B, s - 1.0, s + 1.0, wt, 13.6, 2.0, { ...SHADE, lit: 1.4 }, 4);
  const side = sheet(B, 3.4, 7.2, 4.2, 13.2, 1.9, { ...CLEAR }, 4);
  const apron = landing(we, B.Y, 0, 2.8, wy, (x, o) => B.g(...pt2(we, x, o)), PAVE);
  B.solid(BAY, (b) => apron(b, true));
  B.on(BAY, (c) => {
    const r = run(c, WP), p = pen(c, we), o = c.lod ? 0.06 : 0.03;
    glaze(r, strip, o, stripRows, 0.1, 0.08);
    glaze(r, side, o, [6.45, 8.7, 10.95], 0.1, 0.1);
    pair(c, W2, wh, wy, wt - wy - PAIR_H - 0.13);
    reveal(p, s - wh, s + wh, wy, wt, wd, WHITE2);
    if (c.lod < 2) apron(c.b);
    if (c.lod === 2) return;
    p.use(WHITE).box(0, 7.95, 8.55, 8.9, 0, 0.5);
    p.pad(3.4, 7.2, 3.85, 4.2, 0, 0.2);
    if (c.close) { p.use(BUFF2); for (let y = 1.2; y < 3.8; y += 1.2) p.rect(3.4, 7.2, y, y + 0.02, 0.01); p.use(WHITE); }
    p.box(0, 3.0, 3.3, 3.65, 0, 1.2);
    if (!c.lod) { downlight(p, s, 3.3, 0.6); p.use(WHITE); }
    p.pad(2.9, 3.4, -1, 14.9, 0, 0.3, SKIP.under); p.pad(7.2, 7.95, -1, 14.9, 0, 0.3, SKIP.under);
    p.pad(0, 7.95, 14.2, 14.9, 0, 0.15);
  });
}


function roofs(B: Build, C: Path) {
  const S = C.off(-4.6), y0 = 15, y1 = 16.3, a = 2, b = S.len - 12, n = Math.round((b - a) / 1.3);
  const g = B.grid((b - a) / n, 0.9, { ...SHADE, frameW: 0.05 });
  const back = new Path(S.st.map((q): XZ => [q.x, q.z]).reverse(), S.st.map((q): XZ => [-q.nx, -q.nz]).reverse());
  const mid = back.thin(4), far = back.thin(12);
  B.on(HIGH, (c) => {
    const r = run(c, c.lod === 0 ? back : c.lod === 1 ? mid : far), s0 = back.len - b, s1 = back.len - a;
    r.glass(g, s0, s1, y0 + 0.1, y0 + 1.0, 0);
    r.use(WHITE).rect(s0, s1, y0 - 0.05, y0 + 0.1, 0.01);
    r.mould(s0, s1, [[0, y0 + 1.0], [0.12, y0 + 1.0], [0.12, y1], [-0.3, y1]]);
    r.use(SKYGLASS).strip(s0, s1, -0.3, y1, -2.6, y0);
    r.use(WHITE);
    for (const [s, k] of [[s0, -1], [s1, 1]]) r.end(s, [[0, y0], [0, y1], [-0.3, y1], [-2.6, y0]], k);
    if (!c.close) return;
    for (let i = 0; i <= n; i += 2) { const s = s0 + i * g.bw; c.b.beam(r.P(s, y1 + 0.02, -0.3), r.P(s, y0 + 0.02, -2.6), 0.06); }
  });
  const ring = B.m.masses[HIGH].poly[0], curved = B.d(HIGH).walls.map(onCurve);
  B.on(HIGH, (c) => {
    if (c.lod === 2) return;
    c.b.paint(WHITE).sweep(ring, [[0.02, c.Y + 14.95], [0.02, c.Y + TOP], [-0.35, c.Y + TOP], [-0.35, c.Y + 15]], (i) => curved[i]);
  });
  const E = Path.of(edgeAB([-59.6, 622], [-59.6, 569])), sg = B.grid(53 / 44, 0.9, { ...SHADE, frameW: 0.05 });
  B.on(EAST_TOP, (c) => {
    const r = run(c, E);
    r.use(WHITE).rect(0, 53, BARTOP - 0.05, 13.9, 0);
    r.glass(sg, 0, 53, 13.9, 14.8, 0);
    r.use(WHITE).mould(0, 53, [[0, 14.8], [0.1, 14.8], [0.1, 15.05], [-0.2, 15.05]], false);
    r.use(SKYGLASS).strip(0, 53, -0.2, 15.05, -1.6, 15.6);
    r.use(WHITE);
    for (const [s, k] of [[0, -1], [53, 1]]) r.end(s, [[0, BARTOP], [0, 15.05], [-1.6, 15.6], [-1.6, BARTOP]], k);
    if (!c.close) return;
    for (let i = 0; i <= 44; i++) { const s = i * sg.bw; c.b.beam(r.P(s, 15.07, -0.2), r.P(s, 15.62, -1.6), 0.06); }
  });
  B.on(HIGH, (c) => {
    if (c.lod === 2) return;
    const b = c.b, Y = c.Y + 15, k = c.lod ? 8 : 16, tag = c.lod ? 0 : FIN.enamel;
    for (const [x, z] of [[-65.2, 578.5], [-64.6, 585]]) {
      b.paint(tone(PLANT, 0.7), tag).cyl(x, Y, z, 0.8, 0.8, 0.6, k, false);
      b.paint(PLANT, tag);
      lathe(b, x, Y + 0.6, z, c.lod ? [[1.2, 0], [1.1, 0.8], [0, 1.3]] : [[0.8, 0], [1.25, 0.05], [1.25, 0.5], [1.05, 1.0], [0.6, 1.3], [0, 1.38]], k);
    }
    b.paint(WHITE).cyl(-65.5, Y, 572.5, 2.3, 2.3, 0.35, k, false);
    b.paint(SKYGLASS);
    lathe(b, -65.5, Y + 0.35, 572.5, [[2.2, 0], [1.8, 0.45], [1.0, 0.75], [0, 0.85]], k);
    if (c.lod) return;
    b.paint(PLANT, tag);
    tube(b, [[-70, Y + 0.4, 569.5], [-62.5, Y + 0.4, 569.5], [-62.5, Y + 0.4, 575]], 0.3, 8, true);
  });
  B.L.fittings.push((k) => {
    Parts.rooftopUnit(k, -74, 570.5, { y: 15, along: 0, width: 2.6, depth: 1.5, h: 1.0, surf: PLANT });
    for (let z = 574; z < 640; z += 11) Parts.roofVent(k, -56, z, { y: BARTOP, kind: 'mushroom' });
    for (let x = -94; x < -70; x += 11) Parts.roofVent(k, x, 560, { y: BARTOP, kind: 'mushroom' });
  });
  const ix = -67.4, iz = 643.6, ig = B.g(ix, iz), bx = -64.85, bz = 646.4, bg = B.g(bx, bz);
  B.on(STAIR, (c) => {
    if (c.lod === 2) return;
    const b = c.b, k = c.lod ? 12 : c.close ? 40 : 24;
    const DRUM = flat(0x77766f, SURF.concrete), Y = c.Y + ig;
    b.paint(DRUM);
    const rows: [number, number, number][] = [[2.0, -0.5, 0.7], [2.0, 0.15, 0.78], [2.0, 0.5, 1], [2.0, 0.8, 0.86], [1.97, 0.83, 1.05], [1.8, 0.83, 1.05], [1.78, 0.8, 0.8], [1.78, 0.7, 0.7]];
    const i0 = b.nv;
    for (let i = 0; i <= k; i++) {
      const t = (-i / k) * Math.PI * 2, x = Math.cos(t), z = Math.sin(t), streak = c.lod ? 1 : 0.84 + 0.26 * rnd((i % k) * 3.7);
      rows.forEach(([R, h, v], j) => {
        b.col = tone(DRUM, v * (j < 4 ? streak : 0.95 + 0.1 * rnd(i % k))).c;
        const up = j === 4 || j === 5 ? 1 : 0, out = j >= 6 ? -1 : up ? 0 : 1;
        b.v(ix + x * R, Y + h, iz + z * R, x * out, up, z * out, (i / k) * 12.5, h + (2 - R));
      });
    }
    for (let i = 0; i < k; i++) for (let j = 0; j + 1 < rows.length; j++) { const q = i0 + i * rows.length + j; b.q(q, q + rows.length, q + rows.length + 1, q + 1); }
    b.paint(flat(0x16181a)).cyl(ix, Y, iz, 1.8, 1.8, 0.74, k);
    if (!c.lod) {
      b.paint(flat(0x2e3033));
      const n = c.close ? 18 : 9, step = 3.5 / (2 * n);
      for (let i = -n + 1; i < n; i++) { const h = Math.sqrt(Math.max(0, 1.78 * 1.78 - (i * step) ** 2)); b.box(ix + i * step, Y + 0.74, iz, 0.03, 0.03, 2 * h); }
      if (c.close) for (let i = -4; i <= 4; i++) { const h = Math.sqrt(1.78 * 1.78 - (i * 0.38) ** 2); b.box(ix, Y + 0.745, iz + i * 0.38, 2 * h, 0.02, 0.02); }
      b.box(ix, Y + 0.74, iz, 3.56, 0.05, 0.12);
    }
    const BIN = flat(0xa39d92, SURF.concrete), yb = c.Y + bg, kb = c.lod ? 8 : 16;
    b.paint(tone(BIN, 0.8)); lathe(b, bx, yb, bz, [[0.27, -0.1], [0.27, 0.08], [0.31, 0.12]], kb);
    b.paint(BIN); lathe(b, bx, yb, bz, [[0.31, 0.12], [0.33, 0.86], [0.31, 0.9], [0.2, 0.9], [0.13, 0.84]], kb);
    b.paint(DARK).cyl(bx, yb + 0.8, bz, 0.14, 0.14, 0.05, 10);
  });
  B.solid(STAIR, (b, Y) => { b.cyl(ix, Y + ig - 0.5, iz, 2.0, 2.0, 1.25, 10); b.cyl(bx, Y + bg - 0.1, bz, 0.32, 0.32, 1.0, 8); });
}


function arrange(city: City, m: Model, reg: Reg) {
  if (!m.detail || m.masses.length !== 22 || m.masses.some((q, i) => q.part !== i)) return;
  factsOf(ID).heads = [];
  const B = new Build(city, m);
  BRICK = B.L.brick;
  m.detail.forEach((d, i) => {
    const st = d.style;
    bare(st); plainWall(st); st.plinthH = 0; st.parapet = 0; st.trimGiven = false; st.spans = undefined;
    st.feat.add('no_sign'); st.feat.add('no_clutter');
    st.wall = i === NORTH || i === EAST ? BRICK : i === BAY ? BUFF : WHITE;
    st.trim = WHITE; st.roof = ROOF; st.deck = ROOF;
    reg(d, st);
    for (const w of d.walls) w.style = st;
    d.elements = [];
    if (d.arcs) { for (const w of d.walls) w.arc = undefined; d.arcs = undefined; }
  });
  for (const i of [LOW, HIGH]) for (const w of B.d(i).walls) if (onCurve(w)) hide(w);
  for (let i = 3; i <= 11; i++) for (const w of B.d(i).walls) hide(w);
  for (const i of [SKY, SPINE]) {
    const d = B.d(i);
    for (const w of d.walls) hide(w);
    d.roof = { ...d.roof, faces: [], walls: [], flat: [], ridges: [], eaves: [] };
  }
  const doors = new Map<string, Door>(), court: Door[] = [];
  for (const o of m.doors ?? []) {
    o.kind = 'store'; o.color = 0xdedcd8;
    const [x, z] = pt2(o.wall.e, o.s);
    if (o.main) doors.set('main', o);
    else if (o.mass === LOW) court.push(o);
    else if (o.mass === BAY) doors.set(o.wall.e.nx < -0.9 ? 'west' : 'bay', o);
    else doors.set(x < -90 ? 'nw' : z > 640 ? 'se' : 'sw', o);
    if (o.rise > 0.08 && o.mass === BAY && o.wall.e.nx > -0.9) (m.terraces ??= []).push({ at: pt2(o.wall.e, o.s, 1), tx: o.wall.e.tx, tz: o.wall.e.tz, hw: 1.5, hd: 1.5, top: o.ground + o.rise });
  }
  court.sort((a, b) => pt2(a.wall.e, a.s)[1] - pt2(b.wall.e, b.s)[1]);
  const C = curtain(B);
  B.court = new Court(C.off(-1.8), (x, z) => city.geo.grade(x, z));
  const G = colonnade(B, C, court);
  for (const i of [LOW, HIGH]) for (const w of B.d(i).walls) if (w.e.nz > 0.9 && w.e.a[1] < 580) hide(w);
  for (const w of B.d(WEDGE).walls) if (w.e.nz > 0.9) hide(w);
  for (const w of B.d(SLIVER).walls) hide(w);
  B.d(SLIVER).roof = { ...B.d(SLIVER).roof, faces: [], walls: [], flat: [], ridges: [], eaves: [] };
  stairTower(B);
  southEntry(B, doors.get('sw'));
  monitor(B);
  bars(B);
  entrances(B, doors);
  panelBay(B, C, G, doors.get('bay'), doors.get('west'));
  roofs(B, C);
  layouts.set(m, B.L);
}

export default site({
  id: ID,
  style(st) { st.bands = false; st.cornice = 0; st.feat.add('no_sign'); st.feat.add('no_clutter'); },
  arrange,
  *build(k) {
    const L = layouts.get(k.raw.model);
    if (!L) return;
    const on = (w: Wall) => k.walls.find((q) => q.raw === w);
    for (const f of L.fittings) { f(k, on); yield; }
  },
  *draw(k: MassSite) {
    const L = layouts.get(k.model);
    if (!L) return;
    const lod = k.lod === 0 && !k.fine ? 1 : k.lod, c: Ctx = { k, b: k.m, Y: k.model.base, lod, close: lod === 0 && k.close };
    for (const o of L.doors) if (o.mass === k.index) hideGeneratedDoor(k, o);
    for (const j of L.jobs[k.index]) { BRICK = L.brick; j(c); yield; }
  },
  collide(k) {
    const L = layouts.get(k.model);
    if (L) for (const j of L.solids[k.index]) j(k.m, k.model.base);
  },
});
