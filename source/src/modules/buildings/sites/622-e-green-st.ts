import type { Fit } from '../place.ts';
import { site, type KitWall, type SiteKit } from '../realism/mf-site-kit.ts';
import * as P from '../realism/mf-parts.ts';
import { hasModelledFront } from '../realism/mf-standin.ts';
import { coat, draw as signDraw, frame as signFrame, letters, surfOf } from '../realism/mf-craft-signs-draw.ts';
import { layout, type Block, type Layout, type Line } from '../realism/mf-craft-signs-type.ts';
import { dropTrimBand } from '../realism/mf-craft-trimband.ts';
import * as G from '../realism/roofwork-gear.ts';
import { carries } from '../realism/mf-palette.ts';
import { within } from '../style.ts';
import { FIN, Frame, hash, turnDeck } from '../realism/roofwork-kit.ts';
import * as api from './_api.ts';
import { MODE, ROOM, SURF, at, material, mixc, pt2, shade, type Edge, type MassSite, type MeshBuf, type P3, type Surf, type Wall, type Win, type XZ } from './_api.ts';

const surf = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const clad: typeof api.cladPanels = (api as Partial<typeof api>).cladPanels ?? (() => 0);
const BRICK = 'brick_crisp_neutral', BUFFC = 0xd6a47e, REDC = 0xc4674c;
const hex = (c: number) => `#${c.toString(16).padStart(6, '0')}`;
let BUFF = surf(BUFFC, SURF.brick3), RED = surf(REDC, SURF.brick3), MIX = surf(mixc(BUFFC, REDC, 0.5), SURF.brick3);
const BLOCK = surf(0xa3957f, SURF.block_split), PROUD = 0.022;
const COURSE = 0.2;
const BED = 0.1016;

const masonryOf = () => within('osm:way/138520003', () => {
  BUFF = material(BRICK, hex(BUFFC), BUFF);
  RED = material(BRICK, hex(REDC), RED);
  MIX = material(BRICK, hex(mixc(BUFFC, REDC, 0.5)), MIX);
});
function course(k: MassSite) {
  const b = k.m, f = b.f, c = b.c, y0 = k.model.base + PLINTH, fit = carries('osm:way/138520003', BUFF.s) ? 0.2032 / COURSE : 1;
  for (let i = b.nv - 1; i >= 0; i--) {
    const j = i * 10, x = f[j], z = f[j + 2];
    if (x < -179 || x > -156 || z < -363 || z > -320) break;
    if (c[i * 4 + 3] !== BUFF.s || f[j + 9] || Math.abs(f[j + 4]) > 0.5) continue;
    f[j + 6] = ((x + 168) * f[j + 5] - (z + 340) * f[j + 3]) * fit;
    f[j + 7] = (f[j + 1] - y0) * fit;
  }
}
const COPING = surf(0xb3a898, SURF.metal);
const ALU = surf(0xc9cdd0, SURF.metal);
const WHITE = surf(0xdfe1df, SURF.metal);
const FROST = surf(0x8fa2aa, SURF.metal);
const SHELL = surf(0x9da2a7, SURF.metal), FASCIA = surf(0x8a9096), DRIP = surf(0xb9bdc1), RETURN = surf(0xb6bbc0);
const SOFFIT = surf(0x7c8084, SURF.plain), UNDER = surf(0xb8bcc0, SURF.plain);
const DARK = surf(0x2b2d2f, SURF.metal);
const UNIT = surf(0xa9aba8, SURF.metal);
const LAMP = surf(0xffd9a0, SURF.lamp);
const LINTEL = surf(0x7d6a5c, SURF.metal);
const FLOOR = surf(0x8f8c86, SURF.concrete);
const DOOR = surf(0x9c8272), DOORFRAME = surf(0x8a7366, SURF.metal);
const BRONZE = surf(0x3d3f41, SURF.metal);
const ALARM = surf(0xa8281f);


const PLINTH = 1.6, STRIPE = COURSE, PITCH = 2 * COURSE, FIRST = PLINTH + COURSE;
const HIGH: [number, number] = [5.4, 8.5];
const ROOF = 10.6, CROWN = 10.8, RAISED = 11.3;
const SPLIT = 3.9, SILL = 5.1, EAVE = 11.85, GLASS = 0.12, FRAME = GLASS + 0.065, MULL = 0.03;
const ROWS = [5.1, 6.95, 8.7, 10.5];
const TE = 5.5, TS = 5.8;
const MULLS_S = [-162.75, -160.75, -160.35, -158.0], MULLS_E = [-322.0, -325.2];

interface Opening { s0: number; s1: number; y0: number; y1: number }
interface Face {
    stripes: [number, number][];
    base: [number, number][];
    crown: [number, number][];
    raised: [number, number][];
  wins: Opening[];
}
const col = (s0: number, s1: number, ...rows: [number, number][]) => rows.map(([y0, y1]) => ({ s0, s1, y0, y1 }));

const SOUTH: Face = {
  stripes: [[0, 3.6]],
  base: [[0, 0.8], [2.1, 4.2], [11.4, 13.9]],
  crown: [[0, 19.7 - TS]],
  raised: [],
  wins: [...col(4.5, 7.5, HIGH), ...col(8.1, 11.1, HIGH)],
};
const NORTH: [number, number] = [31.6, 36.2], STEP = 0.4;
const EAST: Face = {
  stripes: [[TE, 20.0], NORTH],
  base: [[13.2, 38.5], [40.7, 41.2]],
  crown: [[TE, 41.2]],
  raised: [[NORTH[0], 41.2]],
  wins: [16.45, 22.45, 27.75].flatMap((c) => col(c - 1.3, c + 1.3, [0.7, 4.0], [5.3, 8.6])),
};
const stepAt = (F: Face, s: number) => (F.raised.some(([a, b]) => s > a && s < b) ? STEP : 0);

const facing = (walls: Wall[], nx: number, nz: number) => walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.95);
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

function stripesUpTo(top: number) {
  const out: number[] = [];
  for (let i = 0; FIRST + i * PITCH < top - 0.01; i++) out.push(FIRST + i * PITCH);
  return out;
}

const glazing = (o: Partial<Win>): Win => ({
  mode: MODE.punched, floorH: 3, w: 3, h: 3, sill: 0, recess: 0.16, cols: 3, rows: 3, trim: 0xe2e3e1, trimBits: 0,
  frame: 0xe2e3e1, frameW: 0.07, seed: 622, lit: 0.6, room: ROOM.office, band: 0, glass: 0x46525a, group: 1,
  shutter: 0, accent: 0, lift: 0, fit: 0, uneven: 0, barred: true, deep: true, base: -0.1, ...o,
});

const clear = (o: Partial<Win>) => glazing({ mode: MODE.ribbon, sill: 0, recess: 0.02, cols: 1, rows: 1, frame: 0xc9cdd0, trim: 0xc9cdd0, accent: 0xc9cdd0, frameW: 0.01, lit: 1, glass: 0x2c363b, deep: false, ...o });
const LOBBY = clear({ w: 8, h: 3.4, floorH: 3.6, room: ROOM.hall });
const TOWER = glazing({ mode: MODE.curtain, w: 8, h: 8, floorH: 8, sill: 0, recess: 0.04, cols: 1, rows: 1, frame: 0xc9cdd0, trim: 0xc9cdd0, accent: 0xc9cdd0, frameW: 0.02, lit: 1, room: ROOM.hall, glass: 0x3c4a52, deep: false, seed: 7 });

class W {
  readonly e: Edge; readonly b: MeshBuf; readonly y: number; readonly lod: number;
  constructor(k: MassSite, e: Edge) { this.e = e; this.b = k.m; this.y = k.model.base; this.lod = k.lod; }
  p(s: number, h: number, o = 0): P3 { return at(this.e, s, this.y + h, o); }
  flat(f: Surf, s0: number, s1: number, h0: number, h1: number, o = 0.015) {
    if (s1 - s0 > 0.005 && h1 - h0 > 0.005) this.b.paint(f).wall(this.e, s0, s1, this.y + h0, this.y + h1, s0, h0 - PLINTH, o);
  }
  rock(s0: number, s1: number, h0: number, h1: number, o: number) {
    if (s1 - s0 < 0.005 || h1 - h0 < 0.005) return;
    const e = this.e;
    this.b.paint(BLOCK);
    const V = (s: number, h: number) => this.b.v(...this.p(s, h, o), e.nx, 0, e.nz, s, h - PLINTH + BED);
    this.b.q(V(s0, h0), V(s1, h0), V(s1, h1), V(s0, h1));
  }
  box(f: Surf, s0: number, s1: number, h0: number, h1: number, o0: number, o1: number, open = 0) {
    if (s1 - s0 > 0.005 && h1 - h0 > 0.005) this.b.paint(f).ebox(this.e, s0, s1, this.y + h0, this.y + h1, o0, o1, open);
  }
  bar(f: Surf, s0: number, s1: number, h0: number, h1: number, o0: number, o1: number) {
    if (s1 - s0 < 0.005 || h1 - h0 < 0.005) return;
    this.flat(f, s0, s1, h0, h1, o1);
    if (this.lod) return;
    const e = this.e, P = (s: number, h: number, o: number) => this.p(s, h, o);
    const long = s1 - s0 > h1 - h0;
    if (long) {
      this.b.faceTo([P(s0, h1, o0), P(s1, h1, o0), P(s1, h1, o1), P(s0, h1, o1)], 0, 1, 0);
      this.b.faceTo([P(s0, h0, o0), P(s1, h0, o0), P(s1, h0, o1), P(s0, h0, o1)], 0, -1, 0);
    } else {
      this.b.faceTo([P(s0, h0, o0), P(s0, h1, o0), P(s0, h1, o1), P(s0, h0, o1)], -e.tx, 0, -e.tz);
      this.b.faceTo([P(s1, h0, o0), P(s1, h1, o0), P(s1, h1, o1), P(s1, h0, o1)], e.tx, 0, e.tz);
    }
  }
}

function free(a: number, b: number, h0: number, h1: number, holes: Opening[]): [number, number][] {
  let out: [number, number][] = [[a, b]];
  for (const o of holes) {
    if (o.y1 <= h0 || o.y0 >= h1) continue;
    out = out.flatMap(([p, q]): [number, number][] => (o.s1 <= p || o.s0 >= q ? ([[p, q]] as [number, number][]) : [[p, o.s0], [o.s1, q]] as [number, number][]).filter(([m, n]) => n - m > 0.01));
  }
  return out;
}

function stripes(f: W, a: number, b: number, h0: number, h1: number, o: number, all: Opening[] = []) {
  for (const y of stripesUpTo(h1)) {
    const lo = Math.max(y, h0), hi = Math.min(y + STRIPE, h1);
    if (hi - lo < 0.005) continue;
    const ys = [lo, ...all.flatMap((q) => [q.y0, q.y1]).filter((v) => v > lo && v < hi), hi].sort((m0, m1) => m0 - m1);
    for (let i = 0; i + 1 < ys.length; i++) for (const [p, q] of free(a, b, ys[i], ys[i + 1], all)) f.flat(RED, p, q, ys[i], ys[i + 1], o);
  }
}
const lid = (f: W, m: Surf, a: number, b: number, h: number, o0: number, o1: number, up = 1) =>
  f.b.paint(m).faceTo([f.p(a, h, o0), f.p(b, h, o0), f.p(b, h, o1), f.p(a, h, o1)], 0, up, 0);

function masonry(k: MassSite, w: Wall, F: Face) {
  const f = new W(k, w.e), lod = k.lod;
  const holes = (w.fit?.panels ?? []).filter((p) => p.depth < 0).map((p) => ({ s0: p.s0, s1: p.s1, y0: -5, y1: p.y1 - k.model.base }));
  const all = [...holes, ...F.wins], o = lod ? 0.03 : 0.015;
  for (const [a, b, top] of copings(F)) {
    if (top > CROWN) f.box(BUFF, a, b, CROWN, top, -0.3, 0, 3);
    if (lod > 1) f.flat(COPING, a, b, top - 0.08, top + 0.05, 0.1 + stepAt(F, (a + b) / 2));
  }
  for (const [a, b] of F.raised) {
    const beside = free(a, b, -5, PLINTH, holes);
    for (const [p, q] of beside) f.flat(BUFF, p, q, PLINTH, RAISED, STEP);
    for (const h of holes) if (h.s0 > a && h.s1 < b) f.flat(BUFF, h.s0, h.s1, h.y1, RAISED, STEP);
    for (const [s, d] of [[a, -1], [b, 1]]) {
      cheek(f, BUFF, s, PLINTH, RAISED, 0, STEP, d);
      cheek(f, BLOCK, s, -0.8, PLINTH, 0, STEP + PROUD, d);
    }
    if (!lod) for (const y of stripesUpTo(RAISED)) cheek(f, RED, a - 0.008, y, Math.min(y + STRIPE, RAISED), 0, STEP, -1);
    if (lod < 2) lid(f, COPING, a, b, RAISED, 0, STEP);
    for (const [p, q] of beside) {
      f.rock(p, q, -0.8, PLINTH, STEP + PROUD);
      if (!lod) lid(f, BLOCK, p, q, PLINTH, STEP, STEP + PROUD);
    }
    if (lod > 1) for (const h of holes) if (h.s0 > a && h.s1 < b) f.flat(BRONZE, h.s0, h.s1, -0.8, h.y1, STEP);
  }
  for (const [a, b] of F.stripes) {
    const out = stepAt(F, (a + b) / 2), top = out ? RAISED : CROWN;
    if (lod < 2) stripes(f, a, b, PLINTH, top, out + o, all);
    else for (const [p, q] of free(a, b, 0, 20, F.wins)) f.flat(MIX, p, q, PLINTH, top, out + 0.06);
  }

  let base = F.base;
  if (F === SOUTH && hasModelledFront('atomic-wings')) base = [[0, 0.8], [2.1, 4.5], [7.5, 8.1], [11.1, 13.9]];
  if (F === EAST && hasModelledFront('digiso')) base = [[TE, 5.915], [7.005, 38.5], [40.7, 41.2]];
  const hidden = [...F.wins, ...F.raised.map(([s0, s1]) => ({ s0, s1, y0: -5, y1: 20 }))];
  for (const [a, b] of base) for (const [p, q] of free(a, b, -5, PLINTH, hidden)) {
    if (lod > 1) { f.rock(p, q, -0.8, PLINTH, 0.06); continue; }
    f.rock(p, q, -0.8, PLINTH, PROUD);
    if (lod) continue;
    lid(f, BLOCK, p, q, PLINTH, 0, PROUD);
    cheek(f, BLOCK, p, -0.8, PLINTH, 0, PROUD, -1); cheek(f, BLOCK, q, -0.8, PLINTH, 0, PROUD, 1);
  }
  if (lod > 1) return;
  for (const o of F.wins) {
    if (o.y0 < PLINTH) f.rock(o.s0, o.s1, -0.8, o.y0 - 0.04, PROUD);
  }
}

function copings(F: Face): [number, number, number][] {
  const out: [number, number, number][] = [];
  for (const [c0, c1] of F.crown) {
    let s = c0;
    for (const [a, b] of F.raised) {
      if (a - s > 0.05) out.push([s, a, CROWN]);
      out.push([a, b, RAISED]);
      s = b;
    }
    if (c1 - s > 0.05) out.push([s, c1, CROWN]);
  }
  return out;
}

const OVER = { over: true };

function trim(w: KitWall, F: Face) {
  for (const [s0, s1, y] of copings(F)) {
    const out = stepAt(F, (s0 + s1) / 2);
    P.coping(w, { kind: 'metal', surf: COPING, s0, s1, y, h: 0.13, lip: 0.045, thick: 0.3 + out, o: out });
  }
  const lowSill = { kind: 'metal', surf: ALU, h: 0.04, d: 0.06, ext: 0, over: true } as const;
  const highSill = { kind: 'metal', surf: ALU, h: 0.05, d: 0.05, ext: 0.02, over: true } as const;
  const head = { kind: 'steel', surf: LINTEL, h: 0.03, d: 0.025, ext: 0.05, over: true } as const;
  if (!w.kit.lod) for (const o of F.wins) {
    P.sill(w, o, o.y0 < PLINTH ? lowSill : highSill);
    P.lintel(w, o, head);
  }
}

function cheek(f: W, m: Surf, s: number, h0: number, h1: number, o0: number, o1: number, d: number) {
  const e = f.e, b = f.b.paint(m), v = (m === BLOCK ? BED : 0) - PLINTH;
  const V = (h: number, o: number) => b.v(...f.p(s, h, o), e.tx * d, 0, e.tz * d, o, h + v);
  quadTo(b, V(h0, o0), V(h0, o1), V(h1, o1), V(h1, o0));
}

function quadTo(b: MeshBuf, i: number, j: number, k: number, l: number) {
  const f = b.f, A = i * 10, B = j * 10, C = k * 10;
  const ux = f[B] - f[A], uy = f[B + 1] - f[A + 1], uz = f[B + 2] - f[A + 2], vx = f[C] - f[A], vy = f[C + 1] - f[A + 1], vz = f[C + 2] - f[A + 2];
  const d = (uy * vz - uz * vy) * f[A + 3] + (uz * vx - ux * vz) * f[A + 4] + (ux * vy - uy * vx) * f[A + 5];
  if (d < 0) b.q(i, l, k, j); else b.q(i, j, k, l);
}

function glazed(k: MassSite, f: W, key: string, s0: number, s1: number, h0: number, h1: number, o: number, win: Win, bay: number, u = 0, v = 0) {
  k.m.paint(ALU, k.kit.id(key, win), bay).wall(f.e, s0, s1, f.y + h0, f.y + h1, u, v, o);
}

function recess(k: MassSite, w: Wall, west: boolean) {
  const p = w.fit?.panels.find((q) => q.depth < 0);
  if (!p) return undefined;
  const mid = (p.s0 + p.s1) / 2, top = p.y1 - k.model.base;
  const g = Math.max(...[p.s0, mid, p.s1].flatMap((s) => [p.depth, 0.5].map((q) => k.groundY(...pt2(w.e, s, q))))) - k.model.base + 0.06;
  const hw = west ? 0.56 : 0.95, head = west ? top - 0.07 : Math.min(g + 2.25, top - 0.6);
  return { s0: p.s0, s1: p.s1, o: p.depth, mid, g, top, a: mid - hw, b: mid + hw, head, light: west ? head : top - 0.1 };
}

function entry(k: MassSite, w: Wall, west: boolean) {
  const r = recess(k, w, west);
  if (!r || k.lod > 1) return;
  const f = new W(k, w.e), { s0, s1, o, g, top } = r;
  const face = west ? 0 : STEP;
  f.box(FLOOR, s0, s1, g - 0.6, g, o, face + 0.02, 1);
  const sides: [number, number][] = [[s0 + 0.012, 1], [s1 - 0.012, -1]];
  const rows: [Surf, number, number][] = [];
  if (west) {
    rows.push([BUFF, PLINTH, FIRST]);
    for (const y of stripesUpTo(top)) rows.push([RED, y, Math.min(y + STRIPE, top)], [BUFF, y + STRIPE, Math.min(y + PITCH, top)]);
  } else rows.push([BUFF, PLINTH, top]);
  f.rock(s0, s1, g, PLINTH, o + 0.01);
  for (const [m, h0, h1] of rows) if (!west || m === RED) f.flat(m, s0, s1, h0, h1, o + 0.01);
  for (const [s, d] of sides) {
    cheek(f, BLOCK, s, g, PLINTH, o, face + PROUD, d);
    if (west) cheek(f, BUFF, s - d * 0.004, PLINTH, top, o, 0, d);
    for (const [m, h0, h1] of rows) if (h1 - h0 > 0.005 && (!west || m === RED)) cheek(f, m, s, h0, h1, o, face, d);
  }
  f.b.paint(SOFFIT).faceTo([f.p(s0, top - 0.01, o), f.p(s1, top - 0.01, o), f.p(s1, top - 0.01, face), f.p(s0, top - 0.01, face)], 0, -1, 0);
  if (west) f.flat(DOOR, r.a, r.b, g, r.head, o + 0.03);
  else glazed(k, f, 'g622-lobby', r.a, r.b, g, r.light, o + 0.03, LOBBY, 8, 4 - (r.b - r.a) / 2, 0.1);
  if (k.lod) {
    f.flat(west ? DOOR : BRONZE, r.a, r.b, g, g + 0.25, o + 0.05);
    if (!west) { f.flat(BRONZE, r.mid - 0.06, r.mid + 0.06, g, r.head, o + 0.05); f.flat(BRONZE, r.a, r.b, r.head - 0.05, r.head + 0.05, o + 0.05); }
  }
}

function pull(g: P.Brush, s: number, y: number, o: number, len = 0.4) {
  g.tube([[s, y - len / 2, o], [s, y - len / 2, o + 0.06], [s, y + len / 2, o + 0.06], [s, y + len / 2, o]], 0.014, 8);
}

function doorway(w: KitWall, west: boolean) {
  const r = recess(w.kit, w.raw, west);
  if (!r) return;
  const { s0, s1, o, mid, g: y, top, a, b, head, light } = r;
  if (!west) P.lintel(w, { s0, s1, y0: 0, y1: top }, { kind: 'steel', surf: LINTEL, h: 0.035, d: 0.025, ext: 0.08, over: true, o: STEP });
  w.castLight(mid, top - 0.4, o / 2 + 0.2, { intensity: 1.2, range: 7 });
  if (w.kit.lod) return;
  P.part(w, [s0, s1, y, top, o, 0.05], OVER, (g) => {
    const z = o + 0.03;
    g.use(ALU).box(a - 0.06, b + 0.06, y - 0.01, y + 0.015, o, z + 0.16, 0.006);
    const fr = west ? DOORFRAME : BRONZE;
    g.use(fr).frameOn([[a, y], [a, light], [b, light], [b, y]], [[0, z - 0.02], [0, z + 0.06], [0.012, z + 0.072], [0.06, z + 0.072], [0.07, z + 0.06], [0.07, z - 0.02]]);
    if (west) {
      g.use(DOOR).box(a + 0.008, b - 0.008, y + 0.015, head - 0.008, z, z + 0.04, 0.006);
      g.use(ALU);
      const hx = a + 0.09, hy = y + 1.0, fz = z + 0.04;
      g.disc(hx, hy, fz, fz + 0.012, 0.035, 12);
      g.tube([[hx, hy, fz + 0.01], [hx, hy, fz + 0.065], [hx + 0.13, hy, fz + 0.065]], 0.012, 8);
      if (g.close) {
        g.disc(hx, hy + 0.16, fz, fz + 0.015, 0.028, 12);
        for (const v of [0.3, 1.1, 1.9]) g.cyl(b - 0.004, fz + 0.005, y + v - 0.06, y + v + 0.06, 0.012, 8);
        g.use(P.MAT.dark).front(hx - 0.004, hx + 0.004, hy + 0.148, hy + 0.172, fz + 0.017);
        g.use(P.MAT.dark).front(a, b, y + 0.012, y + 0.03, fz + 0.003);
      }
    } else {
      g.use(BRONZE).rail(head + 0.02, 0.07, a, b, z + 0.065, z);
      for (const [p, q] of [[a, mid], [mid, b]]) {
        g.use(BRONZE);
        g.box(p + 0.005, p + 0.1, y + 0.015, head - 0.015, z, z + 0.05, 0.006);
        g.box(q - 0.1, q - 0.005, y + 0.015, head - 0.015, z, z + 0.05, 0.006);
        g.box(p + 0.1, q - 0.1, y + 0.015, y + 0.27, z, z + 0.05, 0.006);
        g.box(p + 0.1, q - 0.1, head - 0.12, head - 0.015, z, z + 0.05, 0.006);
        g.box(p + 0.1, q - 0.1, y + 0.95, y + 1.07, z, z + 0.045, 0.006);
        if (g.close) g.use(P.MAT.dark).frame(p + 0.1, q - 0.1, y + 0.27, head - 0.12, 0.015, z + 0.02, z);
      }
      g.use(BRONZE).post(mid, 0.06, head, light, z + 0.06, z);
      g.use(ALU);
      pull(g, mid - 0.06, y + 1.05, z + 0.05, 0.5); pull(g, mid + 0.06, y + 1.05, z + 0.05, 0.5);
      if (g.close) {
        g.use(P.MAT.steel);
        for (const d of [-1, 1]) { const c = mid + d * 0.6; g.box(c - 0.14, c + 0.14, head - 0.1, head - 0.04, z + 0.05, z + 0.1, 0.008); }
      }
    }
    if (west) return;
    const c = o / 2;
    g.use(DARK).lathe(mid, c, [[0, top - 0.03], [0.14, top - 0.03], [0.15, top - 0.01]], 14);
    g.use(LAMP).lathe(mid, c, [[0, top - 0.04], [0.11, top - 0.04], [0.11, top - 0.03]], 14);
    if (g.close) {
      const r0 = Math.min(Math.max(y + 1.1, PLINTH + 0.08), top - 0.3);
      g.use(DARK).box(s1 - 0.04, s1 - 0.01, r0, r0 + 0.14, o + 0.22, o + 0.31, 0.006);
      g.use(surf(0x5fbf7a, SURF.lamp)).box(s1 - 0.044, s1 - 0.04, r0 + 0.1, r0 + 0.115, o + 0.245, o + 0.285, 0);
    }
  });
  if (!west) P.intercom(w, s0 - 0.35, Math.max(y + 1.4, PLINTH + 0.2), { o: STEP + 0.03, buttons: 4 });
}

function strobe(w: KitWall, s: number, y: number) {
  P.part(w, [s - 0.1, s + 0.1, y - 0.15, y + 0.15, 0, 0.12], { o: STEP + 0.015 }, (g) => {
    g.use(ALARM).box(s - 0.09, s + 0.09, y - 0.13, y + 0.13, 0, 0.08, 0.012);
    g.use(surf(0xe8e4dc)).box(s - 0.06, s + 0.06, y + 0.02, y + 0.1, 0.08, 0.11, 0.01);
    if (g.close) { g.use(P.MAT.dark); for (let i = 0; i < 4; i++) g.front(s - 0.06, s + 0.06, y - 0.1 + i * 0.025, y - 0.088 + i * 0.025, 0.083); }
  });
}

function fittingsEast(w: KitWall) {
  P.vent(w, 25.1, 4.1, { kind: 'louvre', width: 0.9, h: 0.7, surf: surf(0xa4a8aa, SURF.metal) });
  if (w.kit.lod) return;
  strobe(w, 32.4, 4.4);
  const x = 32.8;
  P.part(w, [x - 0.2, x + 0.2, 0.6, 0.85, 0, 0.06], { o: STEP + 0.03 }, (g) => {
    g.use(P.MAT.steel, 0.8).box(x - 0.18, x + 0.18, 0.62, 0.82, 0, 0.02, 0.005);
    if (g.close) { g.use(P.MAT.dark); for (const u of [x - 0.14, x + 0.14]) g.disc(u, 0.72, 0.02, 0.024, 0.01, 6); }
  });
}

function frost(f: W, a: number, z: number) {
  const b = f.b, e = f.e;
  b.paint(FROST);
  const V = (s: number, h: number, c: number) => { b.col = c; return b.v(...f.p(s, h, GLASS), e.nx, 0, e.nz, s, h); };
  const lo = shade(FROST.c, 0.8);
  b.q(V(a, SPLIT, lo), V(z, SPLIT, lo), V(z, SILL, FROST.c), V(a, SILL, FROST.c));
}

const NAVY = surfOf(0x1c2c66, 0x1c2c66), INK = 0xf1f1ec, RECESS = 0.16, RIM = 0.065, MUNTIN = 0.028;
const ln = (text: string, size = 1, gap = 0): Line => ({ text, size, gap });
const VINYL: Line[][][] = [
  [
    [ln('Get your', 0.85), ln('NURSING', 1.15), ln('DEGREE', 1.15), ln('here', 0.85), ln('217.333.2507', 0.9, 0.15)],
    [ln("ILLINOIS'"), ln('#1 NURSING'), ln('PROGRAM')],
    [ln('BSN', 1.1), ln('MS', 1.1), ln('Graduate Entry', 0.95), ln('DNP', 1.1)],
  ],
  [
    [ln('HAVE A'), ln("BACHELOR'S?"), ln('NOT A NURSE?'), ln('Become one with', 0.85, 0.2), ln("a master's in", 0.85), ln('2.5 years.', 0.85)],
    [ln('BIG 10', 1.7), ln('NURSING', 1.7), ln('in', 0.8, 0.1), ln('URBANA-CHAMPAIGN', 0.8)],
    [ln('nursing.uic.edu', 1.1), ln('urbana@uic.edu', 0.85, 0.2), ln('217.333.2507', 1.2, 0.3)],
  ],
];
const blocks = new Map<string, Block>();
function lettering(i: number, c: number, w: number, h: number, level: number) {
  const key = `${i}${c}${level}`;
  let B = blocks.get(key);
  if (!B) blocks.set(key, (B = layout(VINYL[i][c], { face: 'bold', h: 0.1, w: w - 0.17, box: h - 0.26, lead: 1.45, stretch: 0.92 }, level)));
  return B;
}
const pane = (o: Partial<Win>) => glazing({ w: 3, h: 3.1, floorH: 3.1, sill: 0, recess: 0.05, cols: 1, rows: 1, frameW: 0.05, lit: 0.8, lift: 0.25, barred: false, deep: false, ...o });
const OFFICE = pane({}), UPPER = pane({ w: 2.6, h: 3.3, floorH: 3.3, lit: 0.7 }), LOWER = pane({ w: 2.6, h: 3.3, floorH: 3.3, lit: 0.9, room: ROOM.shop });

function text(t: string, o: Layout, level: number) {
  const key = `${t}|${o.w}|${level}`;
  let B = blocks.get(key);
  if (!B) blocks.set(key, (B = layout(t, o, level)));
  return B;
}
const ring = (s: number, y: number, r: number, n: number): [number, number][] => Array.from({ length: n }, (_, i) => [s + r * Math.cos((i / n) * 6.2832), y + r * Math.sin((i / n) * 6.2832)]);
const UICRED = 0xc8202f, UICNAVY = 0x1b2a5c;

function windows(k: MassSite, e: Edge, F: Face) {
  const f = new W(k, e), b = k.m, lod = k.lod, on = signFrame(k, e), film0 = F === SOUTH;
  const glass = lod > 1 ? 0 : -RECESS, film = glass + (lod ? 0.015 : 0.008), face = glass + (lod ? 0.035 : 0.055);
  F.wins.forEach((o, i) => {
    const east = !film0 && (i === 3 || i === 5), filmed = film0 || east;
    const { s0, s1, y0, y1 } = o, W3 = (s1 - s0) / 3, H3 = (y1 - y0) / 3, low = y0 + H3, from = filmed && lod < 2 ? H3 : 0;
    const id = film0 ? k.kit.id('g622-office', OFFICE) : y0 < 2 ? k.kit.id('g622-lower', LOWER) : k.kit.id('g622-upper', UPPER);
    b.paint(WHITE, id, W3 * 3).wall(e, s0, s1, f.y + y0 + from, f.y + y1, 0, from, glass);
    if (lod > 1) { if (filmed) f.flat(NAVY, s0, s1, y0, low, 0.05); return; }
    cheek(f, BUFF, s0, y0, y1, glass, 0, 1); cheek(f, BUFF, s1, y0, y1, glass, 0, -1);
    b.paint(surf(shade(BUFF.c, 0.7), BUFF.s)).faceTo([f.p(s0, y1, glass), f.p(s1, y1, glass), f.p(s1, y1, 0), f.p(s0, y1, 0)], 0, -1, 0);
    b.paint(ALU).faceTo([f.p(s0, y0, glass), f.p(s1, y0, glass), f.p(s1, y0, 0), f.p(s0, y0, 0)], 0, 1, 0);
    if (filmed) f.flat(NAVY, s0, s1, y0, low, film);
    const member = (a: number, z: number, h0: number, h1: number, d = 0) => (lod ? f.flat(WHITE, a, z, h0, h1, face + d) : f.bar(WHITE, a, z, h0, h1, glass, face + d));
    if (!lod) {
      member(s0, s0 + RIM, y0, y1); member(s1 - RIM, s1, y0, y1);
      member(s0 + RIM, s1 - RIM, y0, y0 + RIM); member(s0 + RIM, s1 - RIM, y1 - RIM, y1);
    }
    for (const n of [1, 2]) {
      member(s0 + n * W3 - MUNTIN, s0 + n * W3 + MUNTIN, y0 + RIM, y1 - RIM, -0.006);
      member(s0 + RIM, s1 - RIM, y0 + n * H3 - MUNTIN, y0 + n * H3 + MUNTIN, -0.01);
    }
    if (east) {
      signDraw(on, [s0, s1, y0, y1, 0, 0.1], { o: film }, (g) => {
        const cx = (s0 + s1) / 2, cy = y1 - H3 / 2, n = g.close ? 20 : 10;
        coat(g, surfOf(0xe9e9e4, 0)); g.face(ring(cx, cy, 0.3, n).map(([x, y]) => [x, y, 0]), [0, 0, 1]);
        if (lod) return;
        coat(g, surfOf(0x4a5a8c, 0)); g.face(ring(cx, cy, 0.2, n).map(([x, y]) => [x, y, 0.006]), [0, 0, 1]);
        coat(g, surfOf(0xe9e9e4, 0)); g.face(ring(cx, cy, 0.15, n).map(([x, y]) => [x, y, 0.012]), [0, 0, 1]);
        coat(g, surf(mixc(INK, NAVY.c, 0.45)));
        for (let c = 0; c < 3; c++) for (let l = 0; l < 4; l++) {
          const x = s0 + (c + 0.5) * W3, y = y0 + 0.72 - l * 0.14, hw = 0.26 - ((c + l + i) % 3) * 0.05;
          g.front(x - hw, x + hw, y, y + 0.05, 0.006);
        }
      });
      return;
    }
    if (!film0 || lod) return;
    signDraw(on, [s0, s1, y0, low, 0, 0.1], { o: film }, (g) => {
      VINYL[i].forEach((lines, c) => {
        const B = lettering(i, c, W3, H3, g.close ? 1 : 2), x = s0 + (c + 0.5) * W3, y = y0 + H3 / 2 + 0.02;
        const ink = { style: 'flat', color: INK, on: NAVY } as const;
        if (g.close || !g.hi) { letters(g, B, x, y, 0, ink, NAVY); return; }
        const large = (l: number) => (lines[l].size ?? 1) >= 1.1;
        letters(g, { ...B, glyphs: B.glyphs.filter((q) => large(q.line)) }, x, y, 0, ink, NAVY);
        g.lod = 1;
        letters(g, { ...B, cap: 0.1, words: B.words.filter((q) => !large(q.line)) }, x, y, -0.012, ink, NAVY);
        g.lod = 0;
      });
    });
  });
}

function nursing(k: MassSite, w: Wall) {
  const f = new W(k, w.e), b = k.m, lod = k.lod, on = signFrame(k, w.e);
  const R = 0.8, cx = NORTH[1] + R - 0.05, cy = RAISED - 2.1, out = 0.22;
  const tx = (cx + R + 41.0) / 2 + 0.05, tw = 41.0 - (cx + R) - 0.2;
  if (lod > 1) {
    f.flat(surfOf(UICRED, 0), cx - 0.7, cx + 0.7, cy - 0.7, cy + 0.7, STEP + 0.1);
    f.flat(surfOf(UICNAVY, 0), tx - tw / 2, tx + tw / 2, cy, cy + 0.6, STEP + 0.1);
  } else signDraw(on, [cx - R, 41.1, cy - R, cy + R, 0, out], { o: STEP }, (g) => {
    const n = lod ? 8 : g.close ? 28 : 14, disc = ring(cx, cy, R, n), lv = g.close ? 1 : 2;
    if (!lod) g.use(DARK).slab(disc, 0.02, out - 0.01, true);
    coat(g, surfOf(UICRED, 0, true)); g.face(disc.map(([x, y]) => [x, y, out]), [0, 0, 1]);
    letters(g, text('UIC', { face: 'bold', w: 1.2, h: 0.52, stretch: 0.95 }, lv), cx, cy, out, { style: 'flat', color: 0xf4f4f0, lit: true, keep: 1 }, BUFF);
    const ink = { style: 'channel', color: UICNAVY, side: 0x141c38, depth: 0.1, gap: 0.02, shadow: false, keep: 0.5 } as const;
    letters(g, text('NURSING', { face: 'condensed', w: tw, h: 0.72, stretch: 1.1 }, lv), tx, cy + 0.3, 0, ink, BUFF);
    letters(g, text('URBANA CAMPUS', { face: 'condensed', w: tw, h: 0.3, stretch: 1.05 }, lv), tx, cy - 0.42, 0, { ...ink, style: 'raised', depth: 0.05, keep: 1 }, BUFF);
  });
  const r = recess(k, w, false);
  if (!r) return;
  const a = r.s0 - 0.1, z = r.s1 + 0.1, lo = r.top - 0.05, val = lo + 0.25, hi = val + 0.95, D = STEP + 1.05, back = STEP;
  const CLOTH = surfOf(0xa81c2a, 0), SIDE = surf(shade(CLOTH.c, 0.85));
  b.paint(CLOTH).faceTo([f.p(a, val, D), f.p(z, val, D), f.p(z, hi, back), f.p(a, hi, back)], w.e.nx, 1, w.e.nz);
  f.flat(CLOTH, a, z, lo, val, D);
  for (const [s, d] of [[a, -1], [z, 1]]) b.paint(SIDE).faceTo([f.p(s, lo, back), f.p(s, lo, D), f.p(s, val, D), f.p(s, hi, back)], w.e.tx * d, 0, w.e.tz * d);
  if (lod > 1) return;
  lid(f, surf(shade(CLOTH.c, 0.5)), a, z, lo, back, D, -1);
  const m = (a + z) / 2, rise = hi - val, run = D - back, len = Math.hypot(rise, run), mid = val + rise / 2;
  const onSlope = (u: number, v: number, lift: number) => { const t = 0.5 + v / len; return f.p(m + u, val + rise * t + (lift * run) / len, D - run * t + (lift * rise) / len); };
  const pale = surf(0xf0eeea);
  b.paint(pale).faceTo(ring(0, 0, 0.5, lod ? 8 : 16).map(([u, v]) => onSlope(u, v, 0.015)), w.e.nx, 1, w.e.nz);
  if (!lod) {
    const e = f.e, from = b.nv;
    signDraw(on, [m - 0.5, m + 0.5, mid - 0.5, mid + 0.5, 0, 0.1], {}, (g) => letters(g, text('UIC', { face: 'bold', w: 0.7, h: 0.3, stretch: 0.95 }, g.close ? 1 : 2), m, mid, 0.02, { style: 'flat', color: 0x3a3f4c }, pale));
    for (let i = from; i < b.nv; i++) {
      const j = i * 10, dx = b.f[j] - e.a[0], dz = b.f[j + 2] - e.a[1];
      const q = onSlope(dx * e.tx + dz * e.tz - m, b.f[j + 1] - f.y - mid, dx * e.nx + dz * e.nz);
      b.f.set([q[0], q[1], q[2], (e.nx * rise) / len, run / len, (e.nz * rise) / len], j);
    }
  }
  if (!lod) f.flat(surf(0xe6dcd8), a + 0.25, z - 0.25, lo + 0.08, lo + 0.17, D + 0.01);
}

function sconce(w: KitWall, s: number, y: number) {
  const H = 0.15, D = 0.11, body = surf(0xa9a59c, SURF.metal);
  P.part(w, [s - 0.16, s + 0.16, y - 0.16, y + 0.16, 0, 0.14], OVER, (g) => {
    if (!g.hi) { g.use(body).box(s - 0.15, s + 0.15, y - H, y + H, 0, D, 0); return; }
    g.use(DARK).box(s - 0.14, s + 0.14, y - H + 0.01, y + H - 0.01, 0, 0.04, 0);
    for (const d of [-1, 1]) {
      const a = d < 0 ? s - 0.15 : s + 0.008, z = d < 0 ? s - 0.008 : s + 0.15;
      g.use(body).cheek([[0.03, y - H], [D, y - H + 0.02], [D + 0.02, y], [D, y + H - 0.02], [0.03, y + H]], a, z, 1, true);
      g.use(LAMP).q([a + 0.02, y - H - 0.004, 0.045], [z - 0.02, y - H - 0.004, 0.045], [z - 0.02, y - H + 0.008, D - 0.02], [a + 0.02, y - H + 0.008, D - 0.02], [0, -1, 0.2]);
      g.q([a + 0.02, y + H + 0.004, 0.045], [z - 0.02, y + H + 0.004, 0.045], [z - 0.02, y + H - 0.008, D - 0.02], [a + 0.02, y + H - 0.008, D - 0.02], [0, 1, 0.2]);
    }
  });
}

function tower(k: MassSite, S: Edge, E: Edge) {
  const b = k.m, lod = k.lod, Y = k.model.base;
  const south = new W(k, S), east = new W(k, E);
  const C = (u: number, v: number): XZ => pt2(S, S.len - u, -v);
  const P = (u: number, h: number, v: number): P3 => { const [x, z] = C(u, v); return [x, Y + h, z]; };

  const U0 = -1.6, U1 = TS + 1.2, V0 = -0.9, V1 = TE + 1.5, RISE = 1.1, THICK = 0.28;
  const UM = (U0 + U1) / 2, HALF = (U1 - U0) / 2, RAD = (HALF * HALF + RISE * RISE) / (2 * RISE);
  const arch = (u: number) => EAVE + RISE - RAD + Math.sqrt(RAD * RAD - (u - UM) ** 2);
  const side = arch(-GLASS);

  const modelled = hasModelledFront('panda-express');
  if (!modelled && lod < 2) {
    south.box(surf(0xb9bdc0, SURF.metal), S.len, S.len + 0.45, -0.2, SPLIT, 0, 0.45, 3);
    south.box(ALU, S.len - TS, S.len + 0.48, SPLIT - 0.02, SPLIT + 0.08, 0, 0.48);
    east.box(ALU, 0.48, TE, SPLIT - 0.02, SPLIT + 0.08, 0, 0.48);
  }

  const faces: [W, number, number, number[]][] = [
    [south, S.len - TS, S.len + GLASS, MULLS_S.map((x) => (x - S.a[0]) / S.tx)],
    [east, -GLASS, TE, MULLS_E.map((z) => (z - E.a[1]) / E.tz)],
  ];
  for (const [f, a, z, cuts] of faces) {
    const L = z - a, top = (s: number) => (f === south ? arch(S.len - s) : side) + 0.1;
    b.paint(ALU, k.kit.id('g622-tower', TOWER), 8);
    const n = f === south ? (lod ? 5 : 12) : 1;
    for (let j = 0; j < n; j++) {
      const p = a + (L * j) / n, q = a + (L * (j + 1)) / n;
      b.wall(f.e, p, q, Y + SILL, Y + top(p), 1 + p - a, 0, GLASS, Y + top(q));
    }
    frost(f, a, z);
    if (lod > 1) continue;
    for (const s of cuts) f.bar(ALU, s - MULL, s + MULL, SPLIT, top(s), GLASS, FRAME);
    if (!modelled) f.bar(ALU, a, f === south ? S.len + FRAME + 0.008 : z, SPLIT - 0.05, SPLIT + 0.04, 0, FRAME + 0.008);
    for (const y of ROWS) f.bar(ALU, a, f === south ? S.len + FRAME - 0.01 : z, y - MULL, y + MULL, GLASS, FRAME - 0.006);
  }
  const foot = modelled ? SPLIT : SPLIT - 0.06;
  south.box(ALU, S.len + GLASS - 0.04, S.len + FRAME, foot, side + 0.05, GLASS - 0.04, FRAME, 3);
  east.box(ALU, TE - 0.06, TE, foot, side + 0.05, 0, FRAME + 0.005, 3);
  south.box(ALU, S.len - TS, S.len - TS + 0.06, foot, arch(TS) + 0.05, 0, FRAME + 0.005, 3);

  const crown = arch(TS) + 0.05, BAYW = TE / 3;
  const ret = (m: Surf, v0: number, v1: number, h0: number, h1: number, o: number) => {
    b.paint(m);
    const V = (v: number, h: number) => b.v(...P(TS + o, h, v), -S.tx, 0, -S.tz, v, h - CROWN);
    quadTo(b, V(v0, h0), V(v1, h0), V(v1, h1), V(v0, h1));
  };
  let from = b.nv;
  ret(RETURN, 0, TE, ROOF, crown, 0);
  clad(b, { from, uv: true, width: BAYW, height: 0, joint: 0.5, vary: 0.3, sheen: 0.3 });
  if (lod < 2) {
    for (const v of [BAYW, 2 * BAYW, TE - MULL]) ret(WHITE, v - MULL, v + MULL, CROWN, crown, 0.02);
    ret(WHITE, 0.02, TE, CROWN - 0.02, CROWN + 0.1, 0.03);
    ret(WHITE, 0.02, TE, arch(TS) - 0.1, crown, 0.03);
  }
  b.paint(SHELL);
  const nb = lod ? 3 : 6;
  for (let i = 0; i < nb; i++) {
    const u0 = (TS * i) / nb, u1 = (TS * (i + 1)) / nb;
    b.faceTo([P(u0, ROOF, TE), P(u1, ROOF, TE), P(u1, arch(u1) + 0.05, TE), P(u0, arch(u0) + 0.05, TE)], -S.nx, 0, -S.nz);
  }
  b.faceTo([P(0, ROOF, 0), P(0, ROOF, TE), P(0, side + 0.05, TE), P(0, side + 0.05, 0)], S.tx, 0, S.tz);

  const n = lod === 0 ? 18 : lod === 1 ? 10 : 5, PANEL = (U1 - U0) / 6, BAY = (V1 - V0) / 4;
  const us = Array.from({ length: n + 1 }, (_, i) => U0 + ((U1 - U0) * i) / n);
  const skin = (m: Surf, up: number, dir: number) => {
    const from = b.nv;
    b.paint(m);
    const row = us.map((u) => {
      const t = ((u - UM) / RAD) * dir, nx = -S.tx * t, nz = -S.tz * t, ny = (Math.sqrt(RAD * RAD - (u - UM) ** 2) / RAD) * dir;
      return [V0, V1].map((v) => b.v(...P(u, arch(u) + up, v), nx, ny, nz, u - U0, v - V0));
    });
    for (let i = 0; i < n; i++) quadTo(b, row[i][0], row[i + 1][0], row[i + 1][1], row[i][1]);
    clad(b, dir > 0 ? { from, uv: true, width: 0, height: 0.45, joint: 0.7, vary: 0.15, sheen: 0.5 } : { from, uv: true, width: PANEL, height: BAY, joint: 0.75, vary: 0.35, sheen: 0.45 });
  };
  skin(SHELL, THICK, 1); skin(UNDER, 0, -1);
  const band = (m: Surf, u0: number, u1: number, v: number, lo: number, hi: number, dir: number, k0 = 1, k1 = 1) => {
    b.paint(m);
    const steps = Math.max(1, Math.round((n * (u1 - u0)) / (U1 - U0)));
    const row = Array.from({ length: steps + 1 }, (_, i) => {
      const u = u0 + ((u1 - u0) * i) / steps;
      return [[lo, k0], [hi, k1]].map(([h, t]) => { b.col = shade(m.c, t); return b.v(...P(u, arch(u) + h, v), S.nx * dir, 0, S.nz * dir, u - U0, h); });
    });
    for (let i = 0; i < steps; i++) quadTo(b, row[i][0], row[i + 1][0], row[i + 1][1], row[i][1]);
  };
  const flank = (m: Surf, u: number, v0: number, v1: number, lo: number, hi: number, dir: number, k0 = 1, k1 = 1) => {
    b.paint(m);
    const V = (v: number, h: number, t: number) => { b.col = shade(m.c, t); return b.v(...P(u, arch(u) + h, v), S.tx * dir, 0, S.tz * dir, v - V0, h); };
    quadTo(b, V(v0, lo, k0), V(v1, lo, k0), V(v1, hi, k1), V(v0, hi, k1));
  };
  const LIP = lod ? THICK : THICK - 0.08;
  from = b.nv;
  band(FASCIA, U0, U1, V0, 0, LIP, 1, 0.9, 1.02);
  band(FASCIA, U0, U1, V1, 0, THICK, -1, 0.9, 1.02);
  clad(b, { from, uv: true, width: PANEL, height: 0, joint: 0.7, vary: 0.3, sheen: 0.7 });
  from = b.nv;
  flank(FASCIA, U0, V0, V1, 0, LIP, 1, 0.9, 1.02);
  flank(FASCIA, U1, V0, V1, 0, LIP, -1, 0.9, 1.02);
  clad(b, { from, uv: true, width: BAY, height: 0, joint: 0.7, vary: 0.3, sheen: 0.7 });
  if (!lod) {
    from = b.nv;
    band(DRIP, U0, U1, V0, LIP, THICK, 1);
    flank(DRIP, U0, V0, V1, LIP, THICK, 1);
    flank(DRIP, U1, V0, V1, LIP, THICK, -1);
    clad(b, { from, width: 0, height: 0, sheen: 0.8 });
  }
  if (lod) return;
  const HEAD = surf(0xb4b8bb);
  band(HEAD, -GLASS, TS, -FRAME - 0.01, -0.1, 0.1, 1);
  b.paint(surf(0x8f9396));
  for (let i = 0; i < 12; i++) {
    const u0 = -GLASS + ((TS + GLASS) * i) / 12, u1 = -GLASS + ((TS + GLASS) * (i + 1)) / 12, g0 = arch(u0) - 0.1, g1 = arch(u1) - 0.1;
    b.faceTo([P(u0, g0, -FRAME - 0.01), P(u1, g1, -FRAME - 0.01), P(u1, g1, -GLASS), P(u0, g0, -GLASS)], 0, -1, 0);
  }
  east.bar(HEAD, -GLASS, TE, side - 0.1, side + 0.1, GLASS, FRAME + 0.01);
  east.box(ALU, TE + 0.9, TE + 1.02, CROWN, arch(-0.25) + 0.05, -0.3, -0.18, 3);
}

const PLANT: [number, number, number, number, number][] = [
  [-162.5, -358.5, 2.6, 1.6, 1.3], [-168.5, -353.5, 2.2, 1.4, 1.2], [-161.5, -349.5, 2.4, 1.5, 1.3],
  [-170.5, -346.5, 2.6, 1.6, 1.4], [-173.5, -341.5, 5.0, 2.2, 1.6], [-162.5, -334.5, 3.2, 1.4, 1.2],
  [-172.5, -327.0, 1.2, 1.0, 0.9], [-169.5, -326.5, 1.0, 1.0, 0.9],
  [-167.0, -342.5, 1.1, 1.0, 0.9], [-165.5, -341.0, 1.1, 1.0, 0.9], [-163.5, -343.0, 1.1, 1.0, 0.9], [-162.0, -343.2, 1.1, 1.0, 0.9],
  [-167.5, -335.0, 1.2, 1.0, 0.9],
];

function roof(k: MassSite) {
  const b = k.m, y = k.mass.y1, lod = k.lod, deck = k.detail.style.deck, v0 = b.nv;
  const gear = (x: number, z: number, draw: (f: Frame) => void, turn = false) => {
    const f = new Frame(b, x, y, z, turn ? 0 : 1, turn ? 1 : 0);
    f.lite = true;
    draw(f);
  };
  for (const [x, z, w, d, h] of PLANT) {
    if (lod && w < 2) continue;
    if (lod > 1 && z < -350) continue;
    const seed = hash(x, z);
    if (w > 2) {
      if (lod) b.paint(UNIT).box(x, y, z, w, h + 0.2, d);
      else if (z === -346.5) gear(x, z, (f) => G.rtu(f, w, h + 0.3, d, deck, 2.4, seed, UNIT.c));
      else gear(x, z, (f) => G.rtuFar(f, w, h + 0.3, d, seed, UNIT.c, 0));
    }
    else if (w > 1.15) gear(x, z, (f) => G.mushroom(f, 0.45));
    else gear(x, z, (f) => {
      const r = 0.45, top = 1.0;
      f.paint(0x62645f, FIN.coil).box(-r, 0, -r, r, top - 0.08, r, 3, 0.75);
      f.paint(UNIT.c).box(-r - 0.03, top - 0.08, -r - 0.03, r + 0.03, top, r + 0.03);
      f.paint(0x2a2c2e, FIN.hollow).quad(Array.from({ length: 6 }, (_, i): P3 => [Math.cos(i * 1.0472) * 0.36, top + 0.015, Math.sin(i * 1.0472) * 0.36]), [0, 1, 0]);
    });
  }
  if (lod > 1) return;
  for (const w of k.detail.walls) {
    if (w.e.nx > 0.95 || w.e.nz > 0.95) continue;
    new W(k, w.e).box(COPING, 0, w.e.len, CROWN - 0.08, CROWN + 0.04, -0.35, 0.0, 1);
  }
  if (lod) return;
  gear(-174, -350, (f) => G.hatch(f, deck));
  gear(-174, -349.3, (f) => G.walkway(f, 14, deck, 0.4), true);
  gear(-170, -356, (f) => G.flue(f, 1.1));
  gear(-164, -339, (f) => G.gooseneck(f, 1.2));
  gear(-170.5, -345.6, (f) => G.pipeRun(f, [[0, 0], [0, 6.6], [8, 6.6], [8, 10.3]], 0xb59a3a, 0.035, 0.25));
  turnDeck(b, v0, 1, 0);
}

export default site({
  id: 'osm:way/138520003',
  style(st) {
    masonryOf();
    st.wall = { ...BUFF };
    st.bands = false; st.cornice = 0; st.second = undefined; st.plinthH = 0;
    st.win = { ...st.win, mode: MODE.none };
    if (st.ground) st.ground = { ...st.ground, wall: { ...BUFF }, win: { ...st.ground.win, mode: MODE.none } };
  },
  arrange(_city, model) {
    const d = model.detail?.[0];
    if (!d) return;
    const Y = model.base;
    masonryOf();
    for (const [w, F] of [[facing(d.walls, 0, 1), SOUTH], [facing(d.walls, 1, 0), EAST]] as const) {
      if (!w) continue;
      const fit = fitOf(w);
      dropTrimBand(w);
      for (const p of fit.panels) if (p.depth < 0) p.y0 -= 1;
      for (const o of F.wins) fit.cuts.push({ s0: o.s0, s1: o.s1, y0: Y + o.y0, y1: Y + o.y1 });
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    const S = facing(k.detail.walls, 0, 1), E = facing(k.detail.walls, 1, 0);
    if (!S || !E) return;
    masonryOf();
    masonry(k, S, SOUTH); masonry(k, E, EAST);
    entry(k, S, true); entry(k, E, false);
    tower(k, S.e, E.e);
    windows(k, S.e, SOUTH); windows(k, E.e, EAST);
    nursing(k, E);
    course(k);
    roof(k);
  },
  build(k: SiteKit) {
    if (k.raw.col) return;
    const S = k.wall('S'), E = k.wall('E');
    if (!S || !E) return;
    trim(S, SOUTH); trim(E, EAST);
    doorway(S, true); doorway(E, false);
    fittingsEast(E);
    if (hasModelledFront('atomic-wings')) sconce(S, 7.8, 3.05);
    sconce(S, 13.2, 3.05);
    P.houseNumber(S, '622', 2.85, 1.9, { h: 0.13, o: 0.015, color: '#e8e6e0' });
  },
});
