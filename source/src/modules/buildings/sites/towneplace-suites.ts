
import { yawFromDir } from '../../../core/geo.ts';
import { albedo } from '../fixes/brick-albedo.ts';
import { ALL, B, L, R, T } from '../realism/facades-mesh.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { letters } from '../realism/mf-craft-signs-draw.ts';
import { layout } from '../realism/mf-craft-signs-type.ts';
import { Brush, type P2 } from '../realism/mf-parts-core.ts';
import * as P from '../realism/mf-parts.ts';
import { SiteKit } from '../realism/mf-site-kit.ts';
import { modelledFrontDepth } from '../realism/mf-standin.ts';
import { MODE, SURF, TRIM, at, edgeAB, material, pt2, shade, type City, type Edge, type MassSite, type MeshBuf, type Model, type P3, type Site, type Style, type Surf, type Wall, type Win, type XZ } from './_api.ts';
import { CLOTH, MARK, canopy } from './_towneplace-suites-canopy.ts';
import { ALU, DARK, LAMP, camera, chair, doorKit, downlight, globeLamp, grill, kerb, notchedSill, planter, sconce, screen, sillBlock, slider, table } from './_towneplace-suites-fittings.ts';
import { blocks, boss, cast, continued, fitted, lintel, panel, pilaster, spandrel } from './_towneplace-suites-stone.ts';

const sf = (s: number, c: number): Surf => ({ s, c });
const dim = (a: Surf, k: number): Surf => ({ s: a.s, c: shade(a.c, k) });

const FRONTS = ['ebisu', 'caffe-bene', 'towneplace-suites'];
function frontOut() {
  const d = Math.max(0, ...FRONTS.map((b) => modelledFrontDepth(b) ?? 0));
  return d < 0.1 ? 0 : Math.min(0.4, d);
}

const FINISH = {
  proud: { brick: '#b25e3a', stone: sf(SURF.concrete, 0xb3a991), joint: 0.78, plinth: 1.12, base: 0.02 },
  flush: { brick: '#ac6438', stone: sf(SURF.dressed, 0xd6ccb6), joint: 0.8, plinth: 1.15, base: 0.05 },
};
let OUT = 0, BRICK = sf(SURF.brick, 0xac6438), STONE = FINISH.flush.stone, JOINT = dim(STONE, 0.8), PLINTH = 1.15, BASE = 0.05;
function dress(out: number) {
  const f = out ? FINISH.proud : FINISH.flush;
  OUT = out; BRICK = material('brick_blend', f.brick, sf(SURF.brick, 0xac6438));
  STONE = f.stone; JOINT = dim(STONE, f.joint); PLINTH = f.plinth; BASE = f.base;
}
const dressed = new WeakMap<Model, number>();

function redress(k: MassSite, out: number) {
  const was = k.model.detail![0].style.wall;
  dress(out);
  dressed.set(k.model, out);
  if (was.c === BRICK.c && was.s === BRICK.s) return;
  const swap = (f: Surf): Surf => (f.c === was.c && f.s === was.s ? { ...BRICK } : f);
  const restyle = (st: Style) => {
    st.wall = swap(st.wall);
    if (st.ground) st.ground = { ...st.ground, wall: swap(st.ground.wall) };
    if (st.top) st.top = { ...st.top, wall: swap(st.top.wall) };
  };
  for (const d of k.model.detail!) { restyle(d.style); for (const w of d.walls) restyle(w.style); }
  const { c, f, nv } = k.m, box = k.model.box;
  const r = was.c >> 16, g = (was.c >> 8) & 255, b = was.c & 255;
  for (let i = nv - 1; i >= 0; i--) {
    const x = f[i * 10], z = f[i * 10 + 2];
    if (x < box.minX - 2 || x > box.maxX + 2 || z < box.minZ - 2 || z > box.maxZ + 2) break;
    const j = i * 4;
    if (c[j] === r && c[j + 1] === g && c[j + 2] === b && c[j + 3] === was.s) { c[j] = BRICK.c >> 16; c[j + 1] = (BRICK.c >> 8) & 255; c[j + 2] = BRICK.c & 255; c[j + 3] = BRICK.s; }
  }
}

const FRAME_C = 0xcfcfc8;
const FRAME = sf(SURF.plain, FRAME_C), MULLION = sf(SURF.plain, 0xa4a6a6);
const SLIM_C = 0xb4b7b7, SLIM = sf(SURF.plain, SLIM_C);
const PIPE = sf(SURF.metal, 0x3e2a24);
const VENT = sf(SURF.plain, 0x4a2c24);
const PLANT = sf(SURF.stucco, 0xcfc8b8);
const SOFFIT = sf(SURF.plain, 0xd8d6d0);
const PAVE = sf(SURF.concrete, 0xa8a59e);
const INK = 0xf4f2ec;

const PANE = 512, PAINTED = 1024, LINES = 4096, MEMBER = 32768;
const TOP = 24.3, LOW = 9.5, PODIUM = 6.2, FH = 3.4, FRIEZE = 1.3;
const FF = 3.5;


interface Glass { w: Win; bay: number; near: number; mid: number; far: number; member: number }
type Kind = 'guest' | 'front' | 'tall' | 'arch' | 'wide' | 'stair' | 'door' | 'patio' | 'pool';
const KINDS: Record<Kind, Partial<Win> & { w: number; h: number; sill: number }> = {
  guest: { w: 2.0, h: 2.05, sill: 0.75, cols: 2 },
  front: { w: 2.1, h: 2.1, sill: 0.75, cols: 2, floorH: FF },
  tall: { w: 2.3, h: 3.4, sill: 0, cols: 2, lift: 0.3 },
  arch: { w: 3.5, h: 2.75, sill: 0.7, cols: 4, floorH: 4, frame: SLIM_C, frameW: 0.05, recess: 0.26 },
  wide: { w: 3.6, h: 2.5, sill: 0.8, cols: 4, floorH: 4, frame: SLIM_C, frameW: 0.05, recess: 0.32 },
  stair: { w: 1.1, h: 3.4, sill: 0, cols: 1, lift: 0.3 },
  door: { w: 2.8, h: 2.52, sill: 0.12, cols: 4, floorH: 4, frame: 0xb4b8ba },
  patio: { w: 2.2, h: 2.4, sill: 0.2, cols: 2, floorH: 4 },
  pool: { w: 2.4, h: 1.8, sill: 1.6, cols: 2, floorH: 4.5 },
};
const FOUR = [0.21, 0.5, 0.79];
function stripRails(h: number): [number, number][] {
  const out: [number, number][] = [], p = 3.6;
  for (let y = 1.5; y < h - 0.5; y += p) for (const [r, t] of [[0, 0.11], [1.5, 0.055], [2.15, 0.055]]) if (y + r < h - 0.5) out.push([y + r, t]);
  return out;
}
const styles = new WeakMap<Model, Record<Kind, Glass>>();

function glaze(city: City, m: Model) {
  const out = {} as Record<Kind, Glass>;
  const shared = m.detail![0].style.win;
  (Object.keys(KINDS) as Kind[]).forEach((k, i) => {
    const w: Win = { ...shared, mode: MODE.punched, floorH: FH, recess: 0.15, cols: 2, rows: 1, trim: STONE.c, trimBits: 0, frame: FRAME_C, frameW: 0.07, seed: shared.seed + i * 17.3, band: 0, group: 1, shutter: 0, accent: STONE.c, base: m.base, ...KINDS[k] };
    const bay = Math.max(4.4, w.w + 1);
    const far: Win = { ...w, trimBits: k === 'guest' || k === 'front' ? TRIM.spandrel : 0, cut: 0 };
    const uneven = k === 'arch' || k === 'wide';
    out[k] = { w, bay, near: city.addStyle({ ...w, trimBits: PANE | (uneven ? LINES : 0) }), mid: city.addStyle({ ...w, trimBits: PANE | PAINTED }), far: city.addStyle(far),
      member: city.addStyle({ ...w, recess: 0.08, trimBits: PANE | MEMBER }) };
  });
  styles.set(m, out);
}


interface Ctx { k: MassSite; b: MeshBuf; Y: number; lod: number; g: Record<Kind, Glass>; cell: number; pen: Brush; cut?: (e: Edge, s0: number, s1: number, y0: number, y1: number) => void }

const Q = new Float64Array(12);
const corner = (i: number, s: number, y: number, o: number) => { Q[i] = s; Q[i + 1] = y; Q[i + 2] = o; };

class GridBrush extends Brush {
  override v(s: number, y: number, o: number, ns: number, ny: number, no: number, ao = 1, u?: number, w?: number) {
    const e = this.e, k = 0.5 + 0.5 * (ao < 0 ? 0 : ao > 1 ? 1 : ao);
    if (u === undefined && this.grid) { u = s + this.du; w = y + this.dv; }
    y += this.base; o += this.off;
    if (u === undefined) {
      const a = ns < 0 ? -ns : ns, b = ny < 0 ? -ny : ny, c = no < 0 ? -no : no;
      if (c >= a && c >= b) { u = s; w = y; } else if (a >= b) { u = ns > 0 ? s - o : s + o; w = y; } else { u = s; w = ny > 0 ? y - o : y + o; }
    }
    return this.m.v(e.a[0] + e.tx * s + e.nx * o, y, e.a[1] + e.tz * s + e.nz * o, (e.tx * ns + e.nx * no) * k, ny * k, (e.tz * ns + e.nz * no) * k, u, w!);
  }
  override front(s0: number, s1: number, y0: number, y1: number, o = 0, a0 = 1, a1 = a0) {
    if (s1 - s0 < 1e-4 || y1 - y0 < 1e-4) return;
    const m = this.m, mem = this.member !== 0 && !m.style, bay = m.bay;
    if (mem) { m.style = this.member; m.bay = this.memberBay; this.grid = true; }
    const i = this.v(s0, y0, o, 0, 0, 1, a0);
    this.v(s1, y0, o, 0, 0, 1, a0); this.v(s1, y1, o, 0, 0, 1, a1); this.v(s0, y1, o, 0, 0, 1, a1);
    m.q(i, i + 1, i + 2, i + 3);
    if (mem) { m.style = 0; m.bay = bay; this.grid = false; }
  }
  override quad(p: ArrayLike<number>, ds: number, dy: number, dout: number, a = 1, b = a) {
    const ux = p[3] - p[0] + p[6] - p[9], uy = p[4] - p[1] + p[7] - p[10], uz = p[5] - p[2] + p[8] - p[11];
    const vx = p[9] - p[0] + p[6] - p[3], vy = p[10] - p[1] + p[7] - p[4], vz = p[11] - p[2] + p[8] - p[5];
    let ns = uy * vz - uz * vy, ny = uz * vx - ux * vz, no = ux * vy - uy * vx;
    const l = Math.sqrt(ns * ns + ny * ny + no * no);
    if (l < 1e-9) return;
    const flip = ns * ds + ny * dy + no * dout < 0, k = (flip ? -1 : 1) / l;
    ns *= k; ny *= k; no *= k;
    const m = this.m, mem = this.member !== 0 && !m.style && no > 0.95, bay = m.bay;
    if (mem) { m.style = this.member; m.bay = this.memberBay; this.grid = true; }
    const i = this.v(p[0], p[1], p[2], ns, ny, no, a);
    this.v(p[3], p[4], p[5], ns, ny, no, a); this.v(p[6], p[7], p[8], ns, ny, no, b); this.v(p[9], p[10], p[11], ns, ny, no, b);
    if (flip) m.q(i, i + 3, i + 2, i + 1); else m.q(i, i + 1, i + 2, i + 3);
    if (mem) { m.style = 0; m.bay = bay; this.grid = false; }
  }
  override ring(s0: number, s1: number, y0: number, y1: number, oa: number, d: number, ob: number, inward: boolean, a = 1, b = a, sides = ALL, under = 1, db = d, dt = d) {
    const f = inward ? 1 : -1, q = s0 + d, r = s1 - d, lo = y0 + db, hi = y1 - dt;
    if (sides & L) { corner(0, s0, y0, oa); corner(3, s0, y1, oa); corner(6, q, hi, ob); corner(9, q, lo, ob); this.quad(Q, f, 0, 0.01, a, b); }
    if (sides & R) { corner(0, s1, y1, oa); corner(3, s1, y0, oa); corner(6, r, lo, ob); corner(9, r, hi, ob); this.quad(Q, -f, 0, 0.01, a, b); }
    if (sides & B) { const u = inward ? 1 : under; corner(0, s1, y0, oa); corner(3, s0, y0, oa); corner(6, q, lo, ob); corner(9, r, lo, ob); this.quad(Q, 0, f, 0.01, a * u, b * u); }
    if (sides & T) { const u = inward ? under : 1; corner(0, s0, y1, oa); corner(3, s1, y1, oa); corner(6, r, hi, ob); corner(9, q, hi, ob); this.quad(Q, 0, -f, 0.01, a * u, b * u); }
  }
}

class Face {
  c: Ctx; e: Edge;
  constructor(c: Ctx, e: Edge) { this.c = c; this.e = e; }
  get near() { return this.c.lod === 0; }
  get close() { return this.c.lod === 0 && this.c.k.close; }
  get g() { const g = this.c.pen; g.on(this.c.b, this.e); this.c.b.style = 0; this.c.b.bay = 0; return g; }
  p(s: number, y: number, o = 0): P3 { return at(this.e, s, y + this.c.Y, o); }
  out = 0;
  cut(s0: number, s1: number, y0: number, y1: number) { this.c.cut!(this.out ? edgeAB(pt2(this.e, 0, -this.out), pt2(this.e, this.e.len, -this.out)) : this.e, s0, s1, y0, y1); }
  front(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    if (s1 - s0 < 1e-3 || y1 - y0 < 1e-3) return;
    this.c.b.paint(f).wall(this.e, s0, s1, y0 + this.c.Y, y1 + this.c.Y, s0, y0, o || 1e-4);
  }
  flat(f: Surf, s0: number, s1: number, y: number, o0: number, o1: number, up: number) {
    this.g.use(f).quad([s0, y, o0, s1, y, o0, s1, y, o1, s0, y, o1], 0, up, 0);
  }
  back(f: Surf, s0: number, s1: number, y0: number, y1: number, o: number) {
    this.g.use(f).quad([s0, y0, o, s1, y0, o, s1, y1, o, s0, y1, o], 0, 0, -1, 0.9);
  }
  side(f: Surf, s: number, y0: number, y1: number, o0: number, o1: number, k: number) {
    this.g.use(f).quad([s, y0, o1, s, y1, o1, s, y1, o0, s, y0, o0], k, 0, 0);
  }
  box(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL, bev = 0.012) {
    this.g.use(f).block(s0, s1, y0, y1, o0, o1, bev, 1, sides);
  }
  trim(f: Surf, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL) {
    if (this.near) this.box(f, s0, s1, y0, y1, o0, o1, sides); else this.front(f, s0, s1, y0, y1, o1);
  }
  reveal(f: Surf, s0: number, s1: number, y0: number, y1: number, d: number, sides = ALL, o = 0) {
    this.g.use(f, 0.92).ring(s0, s1, y0, y1, o, 0, -d, true, 1, 0.55, sides);
  }
  glass(kind: Kind, s0: number, y0: number, o: number, i: number, j: number, top?: P2[]) {
    const G = this.c.g[kind], w = G.w, b = this.c.b, e = this.e;
    const u0 = i * G.bay + (G.bay - w.w) / 2, v0 = j * w.floorH + w.sill;
    b.paint(FRAME, this.near ? G.near : G.mid, G.bay);
    if (!top) { b.wall(e, s0, s0 + w.w, y0 + this.c.Y, y0 + w.h + this.c.Y, u0, v0, o); return; }
    const V = (s: number, y: number) => b.v(...this.p(s, y, o), e.nx, 0, e.nz, u0 + s - s0, v0 + y - y0);
    const a = V(s0, y0), z = V(s0 + w.w, y0), arc = top.map(([s, y]) => V(s, y));
    b.tri(a, z, arc[arc.length - 1]);
    for (let n = 0; n < arc.length - 1; n++) b.tri(a, arc[n + 1], arc[n]);
  }
  members(kind: Kind, s0: number, y0: number, i: number, j: number) {
    const g = this.g, G = this.c.g[kind];
    if (this.near && G.member) {
      g.member = G.member; g.memberBay = G.bay;
      g.du = i * G.bay + (G.bay - G.w.w) / 2 - s0; g.dv = j * G.w.floorH + G.w.sill - y0;
    }
    return g.use(sf(SURF.plain, G.w.frame));
  }
  run(kind: Kind, s0: number, n: number, pitch: number, y0: number, rows: number, i: number) {
    const G = this.c.g[kind];
    this.c.b.paint(BRICK, G.far, pitch).wall(this.e, s0, s0 + n * pitch, y0 + this.c.Y, y0 + rows * G.w.floorH + this.c.Y, i * pitch, 0, 0.04);
  }
  bars(g: Brush, s0: number, s1: number, y0: number, y1: number, o: number, cols: number | number[], rails: number[], t = 0.07) {
    const slim = typeof cols !== 'number', q = o + (slim ? 0.04 : 0.06), m = slim ? cols : Array.from({ length: cols - 1 }, (_, i) => (i + 1) / cols);
    if (!this.near) {
      const h = slim ? 0.03 : 0.045;
      for (const r of rails) g.front(s0 + t, s1 - t, y0 + r - h, y0 + r + h, q);
      if (slim) for (const k of m) { const s = s0 + (s1 - s0) * k; g.front(s - 0.03, s + 0.03, y0 + t, y1 - t, q + 0.005); }
      return;
    }
    const high = y0 > PODIUM;
    g.frame(s0, s1, y0, y1, t, q, o, 1, ALL, t, this.close && !high);
    if (high && this.close) g.ring(s0 + t, s1 - t, y0 + t, y1 - t, q, 0, o, true, 0.8, 0.55, L | R | T, 0.7);
    const pw = slim ? 0.05 : 0.09, rh = slim ? 0.05 : 0.07;
    for (const k of m) this.post(g, s0 + (s1 - s0) * k, pw, y0 + t, y1 - t, q, o);
    for (const r of rails) this.rail(g, y0 + r, rh, s0 + t, s1 - t, q - 0.01, o);
  }
  post(g: Brush, s: number, w: number, y0: number, y1: number, o: number, back: number) {
    if (this.close) g.post(s, w, y0, y1, o, back); else g.front(s - w / 2, s + w / 2, y0, y1, o);
  }
  rail(g: Brush, y: number, h: number, s0: number, s1: number, o: number, back: number) {
    if (!this.close) { g.front(s0, s1, y - h / 2, y + h / 2, o, 0.95); return; }
    if (y < PODIUM) { g.rail(y, h, s0, s1, o, back); return; }
    const lo = y - h / 2;
    g.front(s0, s1, lo, y + h / 2, o);
    corner(0, s1, lo, o); corner(3, s0, lo, o); corner(6, s0, lo, back); corner(9, s1, lo, back);
    g.quad(Q, 0, -1, 0, 0.65, 0.5);
  }
  sashes(g: Brush, s0: number, s1: number, y0: number, y1: number, o: number, cols: number, r: number) {
    if (!this.close) return;
    const w = (s1 - s0) / cols;
    for (let i = 0; i < cols; i++) {
      const a = s0 + i * w + (i ? 0.05 : 0.07), z = s0 + (i + 1) * w - (i < cols - 1 ? 0.05 : 0.07);
      g.frame(a, z, y0 + 0.07, y0 + r - 0.04, 0.025, o + 0.03, o, 0.85, ALL, 0.025, false);
      g.frame(a, z, y0 + r + 0.04, y1 - 0.07, 0.02, o + 0.025, o, 0.85, ALL, 0.02, false);
    }
  }
  plaque(s: number, y: number, r = 0.19, h = 0.26) {
    if (!this.near) { this.front(STONE, s - r, s + r, y - h, y + h, 0.04); return; }
    boss(this.g, STONE, s, y, r, h);
  }
}


function strip(F: Face, kind: Kind, s: number, y0: number, rows: number, foot: number) {
  const street = kind === 'front', fh = street ? FF : FH;
  const w = KINDS[kind], a = s - w.w / 2, z = s + w.w / 2, head = y0 + (rows - 1) * fh + w.sill + w.h, d = street ? 0.2 : 0.17, rail = w.h * 0.29;
  if (F.c.cut) { F.cut(a, z, foot, head); return; }
  const i = F.c.cell++;
  if (F.c.lod === 2) { const p = street ? w.w + 0.4 : 4.4; F.run(kind, s - p / 2, 1, p, y0, rows, i); return; }
  F.reveal(BRICK, a, z, foot, head, d);
  let y = foot;
  for (let r = 0; r < rows; r++) {
    const lo = y0 + r * fh + w.sill;
    spandrel(F.g, STONE, a, z, y, lo, street ? -0.05 : -0.06, -d, street || F.close);
    F.glass(kind, a, lo, -d, i, r);
    const g = F.members(kind, a, lo, i, r);
    F.bars(g, a, z, lo, lo + w.h, -d, w.cols ?? 1, [rail]);
    if (street) F.sashes(g, a, z, lo, lo + w.h, -d, w.cols ?? 1, rail);
    y = lo + w.h;
  }
  lintel(F.g, STONE, a - 0.14, z + 0.14, head);
}

function row(F: Face, s0: number, n: number, pitch: number) {
  const foot = PODIUM + 0.12, y0 = LOW - FH - 0.3;
  if (F.c.lod === 2) { F.run('guest', s0, n, pitch, y0, 5, F.c.cell); F.c.cell += n; return; }
  for (let i = 0; i < n; i++) strip(F, 'guest', s0 + (i + 0.5) * pitch, y0, 5, foot);
}

function curtain(F: Face, kind: 'tall' | 'stair', s: number, foot: number, rows: number, rise: number, trim = 0) {
  const w = KINDS[kind], a = s - w.w / 2, z = s + w.w / 2, spring = foot + rows * FH - rise - trim, head = spring + rise, d = 0.16;
  if (F.c.cut) { F.cut(a, z, foot, head); return; }
  const i = F.c.cell++;
  if (F.c.lod === 2) { F.run(kind, s - 2.2, 1, 4.4, foot - trim, rows, i); return; }
  F.reveal(BRICK, a, z, foot, spring, d, rise ? L | R : L | R | T);
  const tall = kind === 'tall';
  for (let r = 0; r < rows; r++) {
    const lo = foot + r * FH, last = r === rows - 1;
    if (last && rise) F.glass(kind, a, lo, -d, i, r, arcOf(s, w.w, spring, rise, arcSteps(F)));
    else if (last && trim) F.glass(kind, a, lo, -d, i, r, [[a, spring], [z, spring]]);
    else F.glass(kind, a, lo, -d, i, r);
  }
  const g = F.g.use(tall ? MULLION : FRAME), q = -d + 0.05, rails = stripRails(spring - foot);
  if (F.near) {
    g.frame(a, z, foot, spring, 0.055, q, -d, 1, rise ? L | R | B : ALL, 0.055, F.close);
    if (tall) F.post(g, s, 0.06, foot + 0.06, spring, q, -d);
    for (const [r, t] of rails) F.rail(g, foot + r, t, a + 0.06, z - 0.06, q - 0.01, -d);
  } else {
    if (tall) g.front(s - 0.04, s + 0.04, foot, head, q);
    for (const [r, t] of rails) g.front(a, z, foot + r - t * 0.6, foot + r + t * 0.6, q + 0.005);
  }
  if (rise) {
    head_(F, s, w.w, spring, rise, d);
    if (F.near) F.post(F.g.use(MULLION), s, 0.07, spring - 0.02, head, -d + 0.05, -d);
  } else F.trim(STONE, a - 0.12, z + 0.12, head, head + 0.22, 0, 0.05);
  if (tall) notchedSill(F.g, STONE, a - 0.2, z + 0.2, foot - 0.3, foot, -d, 0.15);
  else sillBlock(F.g, STONE, a - 0.18, z + 0.18, foot - 0.3, foot, -d, 0.13);
}

function arcOf(s: number, w: number, spring: number, rise: number, n: number, grow = 0): P2[] {
  const hw = w / 2, rad = (hw * hw + rise * rise) / (2 * rise), cy = spring + rise - rad, A = Math.asin(hw / rad);
  return Array.from({ length: n + 1 }, (_, i): P2 => { const t = -A + (2 * A * i) / n; return [s + (rad + grow) * Math.sin(t), cy + (rad + grow) * Math.cos(t)]; });
}

const arcSteps = (F: Face) => (F.close ? 12 : F.near ? 8 : 5);

function head_(F: Face, s: number, w: number, spring: number, rise: number, d: number) {
  const n = arcSteps(F), arc = arcOf(s, w, spring, rise, n), top = spring + rise, g = F.g, ring = 0.22;
  g.use(BRICK);
  for (let i = 0; i < n; i++) {
    const [p, q] = [arc[i], arc[i + 1]];
    g.poly([p, q, [q[0], top], [p[0], top]], 0);
  }
  g.use(BRICK, 0.92).loop(arc, 0, arc, -d, true, 0.9, 0.5, false);
  g.use(STONE).frameOn(arc, F.close ? [[0, 0], [0, 0.03], [0.06, 0.03], [0.07, 0.06], [ring - 0.015, 0.06], [ring, 0.045], [ring, 0]] : F.near ? [[0, 0], [0, 0.06], [ring, 0.06], [ring, 0]] : [[0, 0.06], [ring, 0.06]], false, 1, true);
  if (!F.near) return;
  if (F.close) {
    const k = w < 3 ? 3 : 4, lo = arcOf(s, w, spring, rise, k, 0.07), hi = arcOf(s, w, spring, rise, k, ring - 0.015);
    g.use(JOINT);
    for (let i = 1; i < k; i++) {
      const [p, q] = [lo[i], hi[i]], l = Math.hypot(q[0] - p[0], q[1] - p[1]), x = ((q[1] - p[1]) / l) * 0.008, y = (-(q[0] - p[0]) / l) * 0.008;
      g.poly([[p[0] - x, p[1] - y], [p[0] + x, p[1] + y], [q[0] + x, q[1] + y], [q[0] - x, q[1] - y]], 0.066);
    }
  }
  if (!F.close) for (const [k, dir] of [[0, -1], [n, 1]]) {
    const p = arc[k], u = arcOf(s, w, spring, rise, n, ring)[k];
    g.quad([p[0], p[1], 0, u[0], u[1], 0, u[0], u[1], 0.06, p[0], p[1], 0.06], dir, -1, 0, 0.85);
  }
  g.use(w < 3 ? MULLION : SLIM);
  const inner = arcOf(s, w, spring, rise, n, w < 3 ? -0.08 : -0.06);
  g.loop(arc, -d + 0.05, inner, -d + 0.05, true, 1, 1, false);
  if (F.close) g.loop(inner, -d + 0.05, inner, -d, true, 0.8, 0.55, false);
}

function arched(F: Face, s: number, y0: number) {
  const w = KINDS.arch, a = s - w.w / 2, z = s + w.w / 2, top = y0 + w.h, rise = 0.7, spring = top - rise, d = 0.26;
  if (F.c.cut) { F.cut(a, z, y0, top); return; }
  const i = F.c.cell++;
  if (F.c.lod === 2) { F.glass('arch', a, y0, 0.04, i, 0, arcOf(s, w.w, spring, rise, 4)); return; }
  F.reveal(BRICK, a, z, y0, spring, d, L | R);
  F.glass('arch', a, y0, -d, i, 0, arcOf(s, w.w, spring, rise, arcSteps(F)));
  head_(F, s, w.w, spring, rise, d);
  const g = F.members('arch', a, y0, i, 0), q = -d + 0.06, hw = w.w / 2, rad = (hw * hw + rise * rise) / (2 * rise);
  if (F.near) g.frame(a, z, y0, spring, 0.06, q, -d, 1, L | R | B, 0.06, F.close);
  for (const k of FOUR) {
    const x = a + w.w * k, up = top - rad + Math.sqrt(rad * rad - (x - s) ** 2) - 0.03;
    if (F.near) F.post(g, x, k === 0.5 ? 0.08 : 0.055, y0 + 0.06, up, q, -d); else g.front(x - 0.035, x + 0.035, y0, up, q);
  }
  if (F.near) F.rail(g, y0 + 0.75, 0.055, a + 0.06, z - 0.06, q - 0.01, -d); else g.rail(y0 + 0.75, 0.055, a + 0.06, z - 0.06, q - 0.01, -d, 1, true);
  sillBlock(F.g, STONE, a - 0.12, z + 0.12, y0 - 0.32, y0, -d, 0.1, 2);
}

function punched(F: Face, kind: Kind, s: number, y0: number, rails: number[] = [0.6], dressed = true) {
  const w = KINDS[kind], a = s - w.w / 2, z = s + w.w / 2, d = 0.16;
  if (F.c.cut) { F.cut(a, z, y0, y0 + w.h); return; }
  const i = F.c.cell++;
  if (F.c.lod === 2) { F.glass(kind, a, y0, 0.04, i, 0); return; }
  F.reveal(BRICK, a, z, y0, y0 + w.h, d);
  F.glass(kind, a, y0, -d, i, 0);
  F.bars(F.members(kind, a, y0, i, 0), a, z, y0, y0 + w.h, -d, w.cols ?? 1, rails);
  if (!dressed) return;
  sillBlock(F.g, STONE, a - 0.1, z + 0.1, y0 - 0.15, y0, -d, 0.08);
  F.trim(STONE, a - 0.1, z + 0.1, y0 + w.h, y0 + w.h + 0.2, 0, 0.04);
}

function downspout(F: Face, s: number, y0: number) {
  if (!F.near) { F.front(PIPE, s - 0.07, s + 0.07, y0, TOP - FRIEZE, 0.1); return; }
  const y1 = TOP - FRIEZE, g = F.g;
  if (!F.close) {
    g.use(PIPE).block(s - 0.2, s + 0.2, y1 + 0.02, y1 + 0.32, 0.05, 0.3, 0, 1, L | R | B);
    g.block(s - 0.12, s + 0.12, y1 - 0.3, y1 + 0.02, 0.06, 0.34, 0, 1, L | R | B);
    g.post(s, 0.12, y0, y1 - 0.3, 0.18, 0.06);
    return;
  }
  g.use(PIPE).block(s - 0.11, s + 0.11, y1 + 0.1, y1 + 0.32, 0.05, 0.3, 0.01);
  g.block(s - 0.2, s + 0.2, y1 + 0.02, y1 + 0.1, 0.05, 0.36, 0, 1, L | R | T | B);
  g.slab([[s - 0.08, y1 - 0.3], [s + 0.08, y1 - 0.3], [s + 0.18, y1 + 0.02], [s - 0.18, y1 + 0.02]], 0.06, 0.34);
  g.post(s, 0.12, y0, y1 - 0.3, 0.18, 0.06);
  g.use(PIPE, 0.75);
  for (let y = y0 + 1.5; y < y1 - 1; y += 3.4) g.block(s - 0.09, s + 0.09, y, y + 0.05, 0, 0.195, 0, 1, L | R);
}

function vents(F: Face, s: number, rows: number, y0: number) {
  if (!F.near) return;
  const g = F.g.use(VENT);
  for (let r = 0; r < rows; r++) for (const k of [-0.4, 0.4]) {
    const x = s + k * 1.2, y = y0 + r * FH + 2.55;
    if (F.close) g.run(x - 0.09, x + 0.09, [[0, y], [0.07, y], [0.07, y + 0.05], [0.02, y + 0.17]]);
    else g.front(x - 0.09, x + 0.09, y, y + 0.17, 0.05);
  }
}

function painted(F: Face, text: string, s: number, y: number, cap: number, em: number, o = 0, on = BRICK, flat = false) {
  if (F.c.lod > 1) return;
  const h = cap / 0.72, w = Math.max((em * cap) / 0.72 / 0.9, h * 5.1 * (text.includes(' ') ? 1 : 0));
  const depth = flat ? 0 : Math.min(0.14, Math.max(0.04, cap * 0.16));
  F.c.k.signs.push({ text, p: F.p(s, y, o + (flat ? 0.012 : F.near ? 0.03 : 0.06) + depth), nx: F.e.nx, nz: F.e.nz, w, h, fg: INK, bg: on.c, serif: false, lit: !flat,
    bare: { depth: flat ? 0.001 : depth, layers: !flat && F.near ? (F.c.k.fine ? 4 : 2) : 0, markColor: 0xe9e6df, shadow: shade(albedo(on.c, on.s), 0.5) } });
}

function paintedLogo(F: Face, s: number, y: number, W: number, o = 0, on = BRICK) {
  const cap = W / 10.4, wall = on !== CLOTH, half = W * 0.26, air = wall ? 1.12 : 1, r = y - cap * 0.8 * air, t = cap * 0.16;
  painted(F, 'TOWNEPLACE', s, y + cap * 1.5 * air, cap, 7.5, o, on, !wall);
  painted(F, 'SUITES', s, y, cap, 3.9, o, on, !wall);
  painted(F, 'BY MARRIOTT', s, y - cap * 1.44 * air, cap * 0.58, 7.1, o, on, !wall);
  const depth = wall ? 0.03 + Math.min(0.14, cap * 0.16) : 0.012;
  if (wall && F.near) F.box(sf(SURF.plain, 0x6d6c6a), s - half, s + half, r - t / 2, r + t / 2, o, o + depth - 0.005);
  F.c.k.signs.push({ text: ' ', p: F.p(s, r, o + depth + (F.near || !wall ? 0 : 0.03)), nx: F.e.nx, nz: F.e.nz, w: half * 2, h: t, fg: INK, bg: INK, serif: false, lit: wall });
}

function line(g: Brush, text: string, s: number, y: number, cap: number, w: number, o: number, level: number) {
  const face = 'bold', stretch = Math.min(1.12, Math.max(0.9, w / Signs.measure(text, { face, h: cap }).w));
  const B = layout(text, { face, h: cap, w, stretch, justify: true }, level);
  letters(g, B, s, y, o, { color: INK, style: 'flat' }, CLOTH);
}

function logo(F: Face, s: number, y: number, W: number, o = 0, wall = true) {
  if (F.c.lod > 1) return;
  if (wall || !F.near) { paintedLogo(F, s, y, W, o, wall ? BRICK : CLOTH); return; }
  const cap = W / 10.4, half = W * 0.23, r = y - cap * 0.8, t = cap * 0.14, g = F.g, level = F.close ? 0 : 1;
  line(g, 'TOWNEPLACE', s, y + cap * 1.4, cap, W, o, level);
  line(g, 'SUITES', s, y, cap * 0.92, W * 0.46, o, level);
  line(g, 'BY MARRIOTT', s, y - cap * 1.42, cap * 0.56, W * 0.6, o, level);
  g.use(sf(SURF.plain, INK)).front(s - half, s + half, r - t / 2, r + t / 2, o + 0.006);
}


function mould(c: Ctx, f: Surf, path: XZ[], prof: P2[], closed = false) {
  const n = path.length, segs = closed ? n : n - 1;
  const N = Array.from({ length: segs }, (_, i): XZ => { const a = path[i], b = path[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]); return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  const nrm = (i: number) => N[i % n];
  const off = (i: number, d: number): XZ => {
    const p = path[i % n], A = closed || i > 0 ? nrm((i + n - 1) % n) : nrm(i), Z = closed || i < n - 1 ? nrm(i) : A, k = d / Math.max(0.35, 1 + A[0] * Z[0] + A[1] * Z[1]);
    return [p[0] + (A[0] + Z[0]) * k, p[1] + (A[1] + Z[1]) * k];
  };
  const Pt = (i: number, [d, y]: P2): P3 => { const q = off(i, d); return [q[0], y + c.Y, q[1]]; };
  for (let j = 0; j < prof.length - 1; j++) {
    const [d0, y0] = prof[j], [d1, y1] = prof[j + 1], under = d1 > d0 && y1 - y0 < d1 - d0;
    c.b.paint(under ? dim(f, 0.86) : f);
    for (let i = 0; i < segs; i++) {
      const [nx, nz] = nrm(i), up = d0 - d1, out = y1 - y0, i0 = c.b.nv;
      c.b.faceTo([Pt(i, prof[j]), Pt(i + 1, prof[j]), Pt(i + 1, prof[j + 1]), Pt(i, prof[j + 1])], nx * out, up, nz * out);
      if (under) for (let v = i0 * 10; v < c.b.nv * 10; v += 10) { c.b.f[v + 3] = nx * 0.95; c.b.f[v + 4] = -0.31; c.b.f[v + 5] = nz * 0.95; }
    }
  }
  if (!closed && c.lod === 0) for (const [i, k] of [[0, -1], [n - 1, 1]]) {
    const [nx, nz] = nrm(k < 0 ? 0 : n - 2);
    c.b.paint(f).faceTo(prof.map((q) => Pt(i, q)), nz * k, 0, -nx * k);
  }
}

function joints(F: Face, s0: number, s1: number, y0: number, y1: number, o: number, pitch = 1.2, toned = false) {
  if (!F.close) return;
  const g = F.g, n = Math.max(1, Math.round((s1 - s0) / pitch)), w = (s1 - s0) / n;
  if (!toned) {
    g.use(JOINT);
    for (let i = 1; i < n; i++) { const x = s0 + w * i; g.front(x - 0.008, x + 0.008, y0, y1, o + 0.008); }
    return;
  }
  g.use(JOINT).front(s0, s1, y0, y1, o + 0.006);
  for (let i = 0; i < n; i++) {
    const seed = F.e.a[0] + F.e.a[1];
    if (OUT) g.use(cast(STONE, s0 + i, seed)); else g.use(STONE, 0.95 + P.hash(s0 + i, seed) * 0.07);
    g.front(s0 + w * i + 0.008, s0 + w * (i + 1) - 0.008, y0, y1, o + 0.012, OUT ? 0.9 : 0.8, 1);
  }
}

const band = (c: Ctx, y0: number, y1: number, d: number): P2[] => (c.lod ? [[d, y0], [d, y1], [0, y1]]
  : [[0, y0], [d - 0.015, y0], [d, y0 + 0.015], [d, y1 - 0.025], [d - 0.02, y1 - 0.005], [0, y1 + 0.01]]);
const plinth = (c: Ctx): P2[] => {
  const cap = BASE + (OUT ? 0.02 : 0.03);
  return c.lod ? [[BASE + 0.01, -1], [BASE + 0.01, PLINTH], [0, PLINTH]]
    : [[BASE, -1], [BASE, PLINTH - 0.14], [cap, PLINTH - 0.13], [cap, PLINTH - 0.05], [0, PLINTH]];
};
function cornice(c: Ctx, top: number): P2[] {
  const y = top - FRIEZE;
  if (c.lod === 2) return [[0.08, y], [0.08, top]];
  if (c.lod === 1) return [[0, y], [0.07, y], [0.07, top - 0.4], [0.15, top - 0.4], [0.15, top], [-0.35, top]];
  return [[0, y], [0.07, y], [0.07, top - 0.4], [0.13, top - 0.39], [0.13, top - 0.09], [0.16, top - 0.08], [0.16, top], [-0.35, top]];
}
const course = (c: Ctx, y0: number, y1: number, split: number, d: number): P2[] => (c.lod ? band(c, y0, y1, d)
  : !c.k.close ? [[0, y0], [d - 0.03, y0], [d - 0.03, split], [d + 0.01, split + 0.01], [d + 0.01, y1 - 0.01], [0, y1 + 0.01]]
  : [[0, y0], [d - 0.03, y0], [d - 0.03, split], [d + 0.01, split + 0.01], [d + 0.01, y1 - 0.025], [d - 0.01, y1 - 0.005], [0, y1 + 0.01]]);
const beltOf = (c: Ctx): P2[] => (c.lod ? band(c, LOW - 0.4, LOW, 0.1)
  : [[0, LOW - 0.4], [0.06, LOW - 0.4], [0.06, LOW - 0.1], [0.11, LOW - 0.09], [0.11, LOW - 0.01], [0.1, LOW], [0, LOW + 0.01]]);
const crownOf = (c: Ctx, out: number): P2[] => (c.lod ? [[0, 9.08], [0.1, 9.08], [0.1, 9.62], [-0.45 - out, 9.62]]
  : [[0, 9.08], [0.06, 9.08], [0.06, 9.46], [0.13, 9.48], [0.13, 9.6], [0.11, 9.62], [-0.5 - out, 9.62]]);

const CROWN: XZ[] = [[-332, -319.8], [-325.4, -319.8], [-325.4, -321.2], [-311.4, -321.2], [-311.4, -319.8], [-304.8, -319.8], [-304.8, -332], [-306.7, -332], [-306.7, -354], [-305.1, -354], [-305.1, -369], [-320.6, -369], [-320.6, -367.6], [-327.3, -367.6], [-327.3, -350], [-326, -350], [-326, -332], [-332, -332]];


const face = (c: Ctx, a: XZ, b: XZ) => new Face(c, edgeAB(a, b));

function skin(S: Face) {
  const foot = 4.9, aw = KINDS.arch, ww = KINDS.wide, gap = (14 - 3 * ww.w) / 2;
  const holes: [number, number, number, number][] = [3.3, 23.9].map((m): [number, number, number, number] => [m - aw.w / 2, m + aw.w / 2, 5.75, 5.75 + aw.h]);
  for (let i = 0; i < 3; i++) { const a = 6.6 + i * (ww.w + gap); holes.push([a, a + ww.w, foot, LOW]); }
  holes.sort((p, q) => p[0] - q[0]);
  let x = 0;
  for (const [a, z, lo, hi] of holes) { S.front(BRICK, x, a, foot, LOW, 0); S.front(BRICK, a, z, foot, lo, 0); S.front(BRICK, a, z, hi, LOW, 0); x = z; }
  S.front(BRICK, x, S.e.len, foot, LOW, 0);
  S.side(BRICK, 0, foot, LOW, -S.out, 0, -1); S.side(BRICK, S.e.len, foot, LOW, -S.out, 0, 1);
  S.flat(dim(BRICK, 0.8), 0, S.e.len, foot, -S.out, 0, -1);
  S.flat(STONE, 0, S.e.len, LOW, -S.out, 0, 1);
}

function facades(c: Ctx) {
  const cut = !!c.cut, far = c.lod === 2;
  const out = OUT, S = face(c, [-332, -319.8 + out], [-304.8, -319.8 + out]);
  S.out = out;
  if (out && !cut && !far) skin(S);
  for (const m of [3.3, 23.9]) {
    arched(S, m, 5.75);
    if (!cut && !far) for (const k of [-2.6, 2.6]) S.plaque(m + k, 8.7);
  }
  const bw = KINDS.wide.w, gap = (14 - 3 * bw) / 2;
  for (let i = 0; i < 3; i++) {
    const a = 6.6 + i * (bw + gap), z = a + bw, lo = 5.75, hi = lo + KINDS.wide.h, d = out ? 0.3 : 0.32;
    if (cut) { S.cut(a, z, lo, hi); continue; }
    const cell = c.cell++;
    if (far) { S.front(STONE, a, z, 4.9, LOW, 0.03); S.glass('wide', a, lo, 0.07, cell, 0); continue; }
    S.reveal(BRICK, a, z, lo, hi, d, L | R);
    S.reveal(STONE, a, z, lo, hi, d, T | B);
    S.glass('wide', a, lo, -d, cell, 0);
    S.bars(S.members('wide', a, lo, cell, 0), a, z, lo, hi, -d, FOUR, [0.72], 0.055);
    const g = S.g.use(STONE);
    if (out) {
      const third = (i ? bw : bw - 0.06) / 3;
      continued(g, STONE, a, z, a + third, a + 2 * third, 4.9, lo, 5.39, 0);
      continue;
    }
    fitted(g, STONE, a, z, 4.9, lo, 0.06);
  }
  if (!cut && !far) {
    const W = (s: number, o: number): XZ => [-332 + s, -319.8 + out + o], g = S.g, f = 0.06, p = 0.12;
    for (let i = 0; i < 3; i++) {
      const a = 6.6 + i * (bw + gap), z = a + bw;
      if (i) {
        g.use(STONE).ring(a - gap, a, 8.25, 9.1, p, 0, -out, false, 0.9, 0.75, L | R | B);
        blocks(g, STONE, a - gap, a, 8.25, 9.08, p, 1, 1, 0.97, 0.93, 0.2);
      }
      g.use(STONE).ring(a, z, 8.25, 9.1, f, 0, -out, false, 0.92, 0.75, B | (i ? 0 : L) | (i < 2 ? 0 : R));
      if (S.near) {
        panel(g, STONE, a, z, 8.25, 9.08, f, 0.14, 0.12, 3, 0.02);
        if (!S.close) continue;
        if (i) blocks(g, STONE, a - gap + 0.007, a - 0.007, 9.08, 9.46, 0.152, 1, 1, 0.95, 0.92);
        blocks(g, STONE, i ? a + 0.007 : a, i < 2 ? z - 0.007 : z, 9.08, 9.46, 0.152, 3, 1, 0.95, 0.92);
      } else g.front(a, z, 8.25, 9.1, f);
    }
    if (S.close) g.use(JOINT).front(6.6, 20.6, 9.08, 9.46, 0.146, 0.8);
    mould(c, STONE, [W(6.6, 0.08), W(20.6, 0.08)], crownOf(c, out));
    if (S.near) for (const [x, k] of [[6.6, -1], [20.6, 1]]) S.side(STONE, x, LOW, 9.62, -1.4 - out, -0.3 - out, -k);
  }

  for (const x of [-332, -311.4]) {
    const F = face(c, [x, -319.8], [x + 6.6, -319.8]);
    curtain(F, 'tall', 3.3, LOW + 0.3, 4, 0.42, 0.85);
    if (!cut && !far) for (const k of [-2.6, 2.6]) F.plaque(3.3 + k, 22.4, 0.22, 0.22);
  }
  const M = face(c, [-325.4, -321.2], [-311.4, -321.2]);
  const foot = LOW + 0.12, y0 = LOW - 0.4, pierW = 1.1, pitch = 5.0;
  const top = y0 + 3 * FF + KINDS.front.sill + KINDS.front.h + 0.27;
  for (let i = 0; i < 3; i++) {
    const s = 7 + (i - 1) * pitch;
    strip(M, 'front', s, y0, 4, foot);
    if (i && !cut) {
      const q = s - pitch / 2;
      if (far) M.front(STONE, q - pierW / 2, q + pierW / 2, LOW, top, 0.05); else pilaster(M.g, STONE, q, pierW / 2, LOW, top, 4, 0.08);
    }
  }

  const E0 = face(c, [-304.8, -319.8], [-304.8, -332]);
  curtain(E0, 'stair', 10.9, LOW + 0.3, 4, 0, 0.85);

  const E1 = face(c, [-306.7, -332], [-306.7, -354]);
  row(E1, 0, 5, 4.4);
  const E2 = face(c, [-305.1, -354], [-305.1, -369]);
  row(E2, 0.6, 1, 4.4);
  const N1 = face(c, [-305.1, -369], [-320.6, -369]);
  row(N1, 0.85, 3, 4.6);
  const N2 = face(c, [-320.6, -367.6], [-327.3, -367.6]);
  curtain(N2, 'stair', 2.5, PODIUM + 0.45, 5, 0, 1.0);
  const W1 = face(c, [-327.3, -367.6], [-327.3, -350]);
  row(W1, 3.9, 3, 4.5);
  const W2 = face(c, [-326, -350], [-326, -332]);
  row(W2, 0, 4, 4.5);

  const G = face(c, [-305.1, -369], [-327.3, -369]);
  patio(c, G);
  const GW = face(c, [-332, -365], [-332, -332]);
  punched(GW, 'pool', 2.4, 1.8, []);
  const GN = face(c, [-327.3, -365], [-332, -365]);
  const GE = face(c, [-305.1, -332], [-305.1, -365.8]);
  entrance(G, DOOR);
  if (cut) return;

  GW.trim(sf(SURF.louver, 0x8a8a86), 6.7, 9.1, 1.0, 2.6, 0, 0.04);
  GW.trim(STONE, 6.6, 9.2, 2.6, 2.8, 0, 0.05);
  downspout(E1, 8.1, PODIUM);
  for (const s of [13.2, 17.6]) { downspout(E1, s, PODIUM); vents(E1, s, 5, LOW - FH - 0.4); }
  vents(E1, 4.4, 5, LOW - FH - 0.4);
  downspout(E2, 10, PODIUM);
  downspout(N2, 0.22, PODIUM);
  downspout(W1, 4.7, PODIUM); downspout(W1, 12.9, PODIUM);
  downspout(W2, 9, PODIUM); vents(W2, 4.5, 5, LOW - FH - 0.4); vents(W2, 13.5, 5, LOW - FH - 0.4);

  const W0 = face(c, [-332, -332], [-332, -319.8]);
  logo(W0, 7.4, 20.6, 7.2);
  logo(E0, 5.6, 20.6, 6.2);

  mould(c, STONE, CROWN, cornice(c, TOP), true);
  if (!far) {
    if (c.lod === 0 && c.k.close) CROWN.forEach((p, i) => {
      const F = face(c, p, CROWN[(i + 1) % CROWN.length]), n = Math.round(F.e.len / 1.5);
      if (F.e.len > 3 && p[1] > -333) {
        blocks(F.g, STONE, 0, F.e.len, TOP - FRIEZE, TOP - 0.4, 0.082, n, 1, 0.97, 0.93, 0.15);
        blocks(F.g, STONE, 0, F.e.len, TOP - 0.39, TOP - 0.09, 0.142, n, 1, 0.97, 0.95);
      }
    });
    const belt = beltOf(c);
    const zs = -319.8 + out;
    mould(c, STONE, [[-326, -332], [-332, -332], [-332, zs], [-325.4, zs]], belt);
    mould(c, STONE, [[-311.4, zs], [-304.8, zs], [-304.8, -332], [-306.7, -332]], belt);
    for (const [F, a, z] of [[S, 0, 6.6], [S, 20.6, 27.2], [E0, -out, 12.2], [W0, 0, 12.2 + out]] as [Face, number, number][]) if (F.close) blocks(F.g, STONE, a, z, LOW - 0.4, LOW - 0.1, 0.072, Math.round((z - a) / 1.1), 1, 0.95, 0.9);
    const cap = course(c, PODIUM - 0.5, PODIUM + 0.12, PODIUM - 0.2, 0.08);
    mould(c, STONE, [[-305.1, -332], [-305.1, -369], [-327.3, -369], [-327.3, -365], [-332, -365], [-332, -332]], cap);
    for (const F of [G, GN, GW, GE]) {
      joints(F, 0, F.e.len, PODIUM - 0.5, PODIUM - 0.2, 0.05, 1.1);
      joints(F, 0, F.e.len, PODIUM - 0.19, PODIUM + 0.09, 0.09, 1.1);
    }
    const base = plinth(c), X = (s: number) => -305.1 - s;
    mould(c, STONE, [[-304.8, -319.8], [-304.8, -332], [-305.1, -332], [-305.1, -365.8]], base);
    mould(c, STONE, [[X(PATIO), -369], [X(DOOR - NOOK), -369]], base);
    mould(c, STONE, [[X(DOOR + NOOK), -369], [-327.3, -369], [-327.3, -365], [-332, -365], [-332, -319.8]], base);
    for (const [F, a, z] of [[G, PATIO, DOOR - NOOK], [G, DOOR + NOOK, G.e.len], [GE, 0, 33.8], [E0, 0, 12.2], [W0, 0, 12.2], [GW, 0, 33], [GN, 0, 4.7]] as [Face, number, number][])
      joints(F, a, z, -0.3, PLINTH - 0.14, BASE, 1.5, true);
  }
  roof(c);
}

const PATIO = 10, DEEP = 3.2, CEIL = 4.15, DOOR = 13.0, NOOK = 1.8, INSET = 0.66, HOOD = 2.2, REACH = 2.3, END = 15.5;
const SILL = 0.12;
const POTS = 0.03, POT_OUT = 1.7;
const GLOBES: P2[] = [[9.2, 4.2], [17.2, 3.7]];

function groundAt(F: Face, s: number, o: number) { const [x, , z] = F.p(s, 0, o); return F.c.k.groundY(x, z) - F.c.Y; }

function parapet(F: Face, s0: number, s1: number) {
  const y = PLINTH - 0.12;
  F.box(BRICK, s0, s1, -1, y, -0.35, 0, 0, 0);
  F.back(BRICK, s0, s1, -0.5, y, -0.35);
  F.g.use(STONE).cube(s0, s1, y, PLINTH, -0.4, 0.05, 0.02, T | B);
  joints(F, s0, s1, y + 0.02, PLINTH - 0.02, 0.05, 1.5);
}

function pier(F: Face, s0: number, s1: number, o0: number, o1: number) {
  const g = F.g;
  g.use(BRICK).cube(s0, s1, -1, CEIL, o0, o1, 0, L | R);
  if (F.c.lod === 2) return;
  g.use(STONE);
  g.cube(s0 - 0.05, s1 + 0.05, -1, PLINTH - 0.12, o0 - 0.05, o1 + 0.05, 0, L | R);
  g.cube(s0 - 0.08, s1 + 0.08, PLINTH - 0.12, PLINTH, o0 - 0.08, o1 + 0.08, 0.02);
  g.cube(s0 - 0.04, s1 + 0.04, CEIL - 0.36, CEIL - 0.1, o0 - 0.04, o1 + 0.04, 0.01, L | R | B);
  g.cube(s0 - 0.07, s1 + 0.07, CEIL - 0.1, CEIL, o0 - 0.07, o1 + 0.07, 0.01, L | R | B);
}

function patio(c: Ctx, F: Face) {
  const back = face(c, [-305.1, -369 + DEEP], [-315.1, -369 + DEEP]), doors = [3.2, 7.2], hw = KINDS.patio.w / 2;
  for (const s of doors) punched(back, 'patio', s, KINDS.patio.sill, [2.05], false);
  if (c.cut) return;
  const E = face(c, [-305.1, -369 + DEEP], [-305.1, -369]), far = c.lod === 2;
  pier(F, 0, 0.7, -0.7, 0);
  pier(F, 3.1, 3.75, -0.65, 0);
  pier(E, 0, 0.6, -0.6, 0);
  parapet(F, 0.7, 3.1); parapet(F, 3.75, PATIO); parapet(E, 0.6, DEEP - 0.7);
  if (far) return;
  const y = Math.max(0.12, groundAt(F, 5, -1.6) + 0.08);
  F.flat(PAVE, 0, PATIO, y, -DEEP, -0.3, 1);
  F.flat(SOFFIT, 0, PATIO, CEIL - 0.02, -DEEP, 0, -1);
  mould(c, STONE, [[-305.1, -369 + DEEP], [-305.1, -369], [-305.1 - END, -369]], course(c, CEIL, CEIL + 0.66, CEIL + 0.55, 0.09));
  if (F.close) { blocks(F.g, STONE, 0, END, CEIL, CEIL + 0.55, 0.072, 8, 1, 0.97, 0.95, 0.15); blocks(E.g, STONE, 0, DEEP, CEIL, CEIL + 0.55, 0.072, 2, 1, 0.97, 0.95, 0.15); }
  screen(E.g, 0.6, DEEP - 0.7, PLINTH, 2.35, -0.2);
  const [d0, d1] = doors;
  for (const s of [0.4, 9.6]) {
    back.box(BRICK, s - 0.3, s + 0.3, -0.5, CEIL, 0, 0.3, L | R, 0);
    back.box(STONE, s - 0.34, s + 0.34, CEIL - 0.36, CEIL, 0, 0.34, L | R | B);
  }
  c.k.castLight(F.p(5, 2.1, -1.3), { color: 0xffcf96, intensity: 2.2, range: 10 });
  for (const [a, z] of [[0, d0 - hw], [d0 + hw, d1 - hw], [d1 + hw, PATIO]]) back.box(STONE, a, z, -0.5, 0.95, 0, 0.04, L | R | T, 0);
  if (!F.near) return;
  const g = F.g;
  if (F.close) {
    g.use(PAVE, 0.75);
    for (let s = 1.25; s < PATIO; s += 1.25) g.quad([s, y + 0.008, -DEEP, s + 0.015, y + 0.008, -DEEP, s + 0.015, y + 0.008, -0.35, s, y + 0.008, -0.35], 0, 1, 0);
    for (const o of [-2.3, -1.3]) g.quad([0.35, y + 0.01, o, PATIO, y + 0.01, o, PATIO, y + 0.01, o + 0.015, 0.35, y + 0.01, o + 0.015], 0, 1, 0);
    g.use(SOFFIT, 0.82);
    for (let s = 0.6; s < PATIO; s += 0.6) g.quad([s, CEIL - 0.028, -DEEP, s + 0.02, CEIL - 0.028, -DEEP, s + 0.02, CEIL - 0.028, 0, s, CEIL - 0.028, 0], 0, -1, 0);
    for (let o = -2.8; o < -0.2; o += 0.6) g.quad([0, CEIL - 0.03, o, PATIO, CEIL - 0.03, o, PATIO, CEIL - 0.03, o + 0.02, 0, CEIL - 0.03, o + 0.02], 0, -1, 0);
  }
  for (const s of [2.1, 4.5, 6.3, 8.7]) downlight(g, s, CEIL - 0.02, -1.3);
  camera(g, 9.7, CEIL - 0.02, -0.5);
  sconce(g, 0.35, 2.7); sconce(g, 3.42, 2.7);
  for (const [s, o, h] of [[2.0, -1.5, 0.74], [8.3, -1.5, 1.02]]) {
    table(g, s, y, o, h);
    for (const a of [0, Math.PI, Math.PI / 2]) chair(g, s - Math.cos(a) * 0.72, y, o - Math.sin(a) * 0.72, a, h - 0.29);
  }
  grill(g, 5.2, y, -DEEP + 0.1);
}

function entrance(F: Face, s: number) {
  const w = KINDS.door, a = s - w.w / 2, z = s + w.w / 2, y0 = SILL, c = F.c, top = y0 + w.h, A = s - NOOK, Z = s + NOOK, d = INSET;
  if (c.cut) { F.cut(A, Z, -1, CEIL); return; }
  const far = c.lod === 2;
  if (far) { F.front(dim(BRICK, 0.8), A, Z, 0, CEIL, 0.02); F.glass('door', a, y0, 0.05, 0, 0); }
  else {
    F.reveal(BRICK, A, Z, -0.5, CEIL, d, L | R);
    F.flat(SOFFIT, A, Z, CEIL, -d, 0, -1);
    const lip = Math.min(y0, groundAt(F, s, 0.1) + 0.01);
    F.g.use(PAVE).q([A, lip, 0.05], [Z, lip, 0.05], [Z, y0, -d + 0.14], [A, y0, -d + 0.14], [0, 1, 0]);
    F.flat(PAVE, A, Z, y0, -d, -d + 0.14, 1);
    F.front(PAVE, A, Z, -0.6, lip, 0.05);
    const g = F.g.use(BRICK);
    g.front(A, a, -0.5, CEIL, -d, 0.92, 0.8); g.front(z, Z, -0.5, CEIL, -d, 0.92, 0.8); g.front(a, z, top, CEIL, -d, 0.92, 0.8);
    g.use(STONE);
    g.block(A, a, -0.5, PLINTH, -d, -d + 0.05, 0.01, 0.85, R | T); g.block(z, Z, -0.5, PLINTH, -d, -d + 0.05, 0.01, 0.85, L | T);
    g.cube(A, A + 0.05, -0.5, PLINTH, -d, 0.05, 0, R | T, 0.9); g.cube(Z - 0.05, Z, -0.5, PLINTH, -d, 0.05, 0, L | T, 0.9);
    for (const [p, q, back] of [[PATIO, A, A], [Z, END, Z - 0.06]]) {
      g.block(p - 0.03, q + 0.03, CEIL - 0.36, CEIL - 0.1, 0, 0.04, 0.01, 1, L | R | B);
      g.block(p - 0.06, q + 0.06, CEIL - 0.1, CEIL, 0, 0.06, 0.01, 1, L | R | B);
      g.cube(back, back + 0.06, CEIL - 0.1, CEIL, -d, 0, 0, L | R | B, 0.85);
      g.cube(back + 0.01, back + 0.05, CEIL - 0.36, CEIL - 0.1, -d, 0, 0, L | R | B, 0.85);
    }
    g.cube(PATIO - 0.04, PATIO, CEIL - 0.36, CEIL - 0.1, -0.8, 0.04, 0, L | B, 0.85);
    g.cube(PATIO - 0.07, PATIO, CEIL - 0.1, CEIL, -0.8, 0.06, 0, L | B, 0.85);
    F.glass('door', a, y0, -d, 3, 0);
    slider(F.g, s, y0, top, -d);
    for (const k of [-1, 1]) {
      sconce(F.g, s + k * (NOOK + 0.36), 2.25);
      planter(F.g, s + k * 1.6, POTS, POT_OUT);
    }
    sconce(F.g, END + 1.0, 2.9);
    c.k.castLight(F.p(s, 2.3, 1.2), { color: 0xffcf96, intensity: 5, range: 11 });
    if (F.near) {
      doorKit(F.g, z + 0.2, 1.9, -d);
      downlight(F.g, s, CEIL, -d / 2);
      Signs.lettering(F.g, '603', s - 0.35, y0 + 2.05, { face: 'sans', h: 0.1, o: -d + 0.006, color: INK, style: 'flat' });
    }
  }
  canopy(F.g, s, HOOD, REACH, (x, o) => groundAt(F, x, o));
  logo(F, s, MARK, 1.6, REACH, false);
  if (!far) dropOff(F);
}

function dropOff(F: Face) {
  const g = F.g;
  for (const [s, o] of GLOBES) globeLamp(g, s, groundAt(F, s, o), o);
  if (!F.near) return;
  const at = (s: number): P3 => [s, groundAt(F, s, kerbAt(s)), kerbAt(s)];
  for (const [a, z] of [[1, 10.6], [15.3, 22]]) {
    const n = Math.round((z - a) / (F.close ? 1.8 : 3.6)), w = (z - a) / n;
    for (let i = 0; i < n; i++) kerb(g, at(a + i * w + 0.01), at(a + (i + 1) * w - 0.01), 0.94 + P.hash(a, i) * 0.1);
  }
}
const kerbAt = (s: number) => 5.35 - s * 0.068;

function block(c: Ctx, f: Surf, x0: number, z0: number, x1: number, z1: number, y0: number, y1: number) {
  c.b.paint(f).box((x0 + x1) / 2, y0 + c.Y, (z0 + z1) / 2, x1 - x0, y1 - y0, z1 - z0);
}

function roof(c: Ctx) {
  const far = c.lod === 2, near = c.lod === 0;
  const house = (x0: number, z0: number, x1: number, z1: number, h: number) => {
    block(c, PLANT, x0, z0, x1, z1, TOP, TOP + h);
    if (far) return;
    block(c, sf(SURF.metal, 0x9c9a94), x0 - 0.06, z0 - 0.06, x1 + 0.06, z1 + 0.06, TOP + h, TOP + h + 0.1);
    if (!near) return;
    block(c, sf(SURF.membrane, 0xb9bbb9), x0 - 0.03, z0 - 0.03, x1 + 0.03, z1 + 0.03, TOP, TOP + 0.3);
    const F = face(c, [x0, z1], [x1, z1]), g = F.g;
    g.use(sf(SURF.metal, 0x8d8a84)).front(0.8, 1.8, TOP + 0.3, TOP + 2.1, 0.03);
    g.use(sf(SURF.louver, 0x8e9296)).front(2.4, 3.4, TOP + 1.0, TOP + 1.9, 0.03);
    g.use(LAMP).block(1.2, 1.4, TOP + 2.18, TOP + 2.3, 0, 0.12, 0);
  };
  house(-326.6, -367.0, -321.2, -363.4, 2.4);
  house(-319.6, -354.2, -315.6, -348.4, 2.7);
  if (far) { block(c, sf(SURF.metal, 0xa9adb0), -318.6, -342.8, -315.8, -339.4, TOP, TOP + 1.8); return; }
  const kit = new SiteKit({ ...c.k, close: false }), y = TOP, solid = false;
  P.rooftopUnit(kit, -321.3, -351.3, { y, along: 90, width: 4.2, depth: 2.1, h: 1.1, solid, duct: false });
  P.rooftopUnit(kit, -317.2, -341.1, { y, along: 90, width: 3.4, depth: 2.6, h: 1.6, solid });
  const units: XZ[] = [[-321.5, -346.5], [-319.8, -346.8], [-318.2, -346.2], [-321.8, -344.6], [-320, -344.4], [-321.4, -342.4], [-320.6, -340.6], [-314.2, -345.5], [-313.6, -343.6]];
  const unit = sf(SURF.metal, 0xa9adb0), fan = sf(SURF.plain, 0x3a3c3e), lid = TOP + 0.9 + c.Y;
  for (const [x, z] of units) {
    block(c, unit, x - 0.5, z - 0.5, x + 0.5, z + 0.5, TOP, TOP + 0.88);
    if (near) c.b.paint(fan).faceTo([[x - 0.34, lid, z - 0.34], [x - 0.34, lid, z + 0.34], [x + 0.34, lid, z + 0.34], [x + 0.34, lid, z - 0.34]], 0, 1, 0);
  }
  for (const z of [-347, -345.6]) P.condenser(kit, -329.6, z, { y: PODIUM, width: 1.0 });
  if (!near) return;
  block(c, ALU, -316.6, -348.4, -316.0, -342.8, TOP + 0.3, TOP + 0.8);
  for (const z of [-347, -344.5]) block(c, DARK, -316.7, z, -315.9, z + 0.2, TOP, TOP + 0.3);
  for (const [x, z] of [[-323, -358], [-310, -360], [-311, -336], [-322, -328]]) block(c, ALU, x - 0.3, z - 0.3, x + 0.3, z + 0.3, TOP, TOP + 0.5);
  for (const [x, z] of [[-328, -326], [-309, -326], [-310.5, -350], [-310, -364]]) block(c, DARK, x - 0.08, z - 0.08, x + 0.08, z + 0.08, TOP, TOP + 0.7);
  P.roofVent(kit, -314, -357, { y, kind: 'gooseneck', h: 1.0 });
  const pad = sf(SURF.membrane, 0xa9acab);
  const walk = (x0: number, z0: number, x1: number, z1: number) => c.b.paint(pad).faceTo([[x0, TOP + 0.02 + c.Y, z0], [x0, TOP + 0.02 + c.Y, z1], [x1, TOP + 0.02 + c.Y, z1], [x1, TOP + 0.02 + c.Y, z0]], 0, 1, 0);
  walk(-312.6, -366, -311.8, -336.8); walk(-324.6, -337.6, -312.6, -336.8); walk(-324.6, -362.5, -323.8, -337.6); walk(-321.2, -366, -312.6, -365.2);
}


const along = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;
const outOf = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.nx + (z - e.a[1]) * e.nz;

function fitOf(w: Wall) { return (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }); }

export default {
  id: 'osm:way/742693635',
  style(st) {
    dress(frontOut() ? 0 : 0.28);
    dress(frontOut());
    st.wall = { ...BRICK };
    st.cornice = 0; st.bands = false; st.parapet = 0; st.trimGiven = false;
    st.feat = new Set([...st.feat].filter((f) => f !== 'cornice' && f !== 'awnings').concat('no_cornice', 'no_clutter'));
    if (st.ground) st.ground = { ...st.ground, wall: { ...BRICK } };
    st.plinthH = 0;
  },
  arrange(city, model) {
    dress(frontOut());
    dressed.set(model, OUT);
    glaze(city, model);
    const c = { Y: model.base, lod: 0, g: styles.get(model)!, cell: 0 } as Ctx;
    c.cut = (e, s0, s1, y0, y1) => {
      const A = pt2(e, s0), Z = pt2(e, s1);
      model.detail!.forEach((d, i) => {
        const q = model.masses[i], lo = Math.max(y0 + model.base, q.y0), hi = Math.min(y1 + model.base, q.y1);
        if (hi - lo < 0.01) return;
        for (const w of d.walls) {
          if (w.e.nx * e.nx + w.e.nz * e.nz < 0.99 || Math.abs(outOf(w.e, ...A)) > 0.05) continue;
          const a = Math.max(0, along(w.e, ...A)), b = Math.min(w.e.len, along(w.e, ...Z));
          if (b - a > 0.01) fitOf(w).cuts.push({ s0: a, s1: b, y0: lo, y1: hi });
        }
      });
    };
    facades(c);
    const e = edgeAB([-305.1, -369], [-327.3, -369]);
    for (const o of model.doors ?? []) {
      const W = o.wall.e, [x, z] = pt2(W, o.s);
      if (W.nz > -0.99 || Math.abs(along(e, x, z) - DOOR) > 1 || Math.abs(outOf(e, x, z)) > 0.1) continue;
      o.s = along(W, ...pt2(e, DOOR));
      o.seat = -INSET - 0.7; o.rise = 0; o.ramp = false; o.shade = undefined;
      o.declared = { id: 'alcove', at: pt2(e, DOOR, -INSET + 0.09), y: model.base + SILL, yaw: yawFromDir(e.nx, e.nz), width: 1.4, height: 2.3, leaf: 'glass', material: 'glass', color: o.color, leaves: 2, hinge: -1 };
      fitOf(o.wall).portals.push({ s0: o.s - NOOK, s1: o.s + NOOK, top: model.base + CEIL, arch: false, trim: false, vault: 0 });
    }
  },
  draw(k) {
    const g = styles.get(k.model);
    if (k.index !== 0 || !g) return;
    const out = frontOut();
    if (dressed.get(k.model) === out) dress(out); else redress(k, out);
    const was = k.m.facade, lod = Math.min(2, k.lod), pen = new GridBrush();
    pen.base = k.model.base; pen.lod = lod; pen.hi = lod === 0; pen.close = lod === 0 && k.close;
    k.m.facade = null;
    try { facades({ k, b: k.m, Y: k.model.base, lod, g, cell: 0, pen }); } finally { k.m.facade = was; }
  },
  collide(k) {
    if (k.index !== 0) return;
    const e = edgeAB([-305.1, -369], [-327.3, -369]), Y = k.model.base;
    k.m.ebox(e, 0, PATIO, Y - 1, Y + 1.3, -0.4, 0);
    k.m.ebox(e, 0, 0.4, Y - 1, Y + 1.3, -DEEP, -0.4);
    k.m.ebox(e, 0, 0.7, Y - 1, Y + CEIL, -0.7, 0);
    k.m.ebox(e, 3.1, 3.75, Y - 1, Y + CEIL, -0.65, 0);
    k.m.ebox(e, DOOR - NOOK - 0.2, DOOR - NOOK + 0.05, Y - 1, Y + CEIL, -INSET, 0);
    k.m.ebox(e, DOOR + NOOK - 0.05, DOOR + NOOK + 0.2, Y - 1, Y + CEIL, -INSET, 0);
    k.m.ebox(e, DOOR - NOOK, DOOR + NOOK, Y - 1, Y + CEIL, -INSET - 0.2, -INSET + 0.1);
    k.m.ebox(e, DOOR - NOOK, DOOR + NOOK, Y + CEIL, Y + CEIL + 0.2, -INSET, 0);
    for (const d of [-1, 1]) {
      const [x, z] = pt2(e, DOOR + d * (HOOD - 0.1), REACH - 0.1);
      k.m.box(x, Y - 0.5, z, 0.14, 4, 0.14);
      const [px, pz] = pt2(e, DOOR + d * 1.6, POT_OUT);
      k.m.box(px, Y - 0.5, pz, 0.7, 1.4, 0.7);
    }
    for (const [s, o] of GLOBES) { const [x, z] = pt2(e, s, o); k.m.box(x, Y - 0.5, z, 0.3, 4, 0.3); }
  },
} satisfies Site;
