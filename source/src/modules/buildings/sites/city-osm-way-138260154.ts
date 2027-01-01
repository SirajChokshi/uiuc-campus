import { MODE, SURF, TRIM, at, edgeAB, type City, type Door, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type Wall, type Win, type XZ } from './_api.ts';
import { triangulate } from '../poly.ts';

const GLASS: Partial<Win> = { frame: 0xc8cbcc, frameW: 0.06, glass: 0x4c5e68, trim: 0xb4b8b8, recess: 0.12 };
type Fit = NonNullable<Wall['fit']>;
const fitOf = (w: Wall): Fit => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
const surf = (s: number, c: number): Surf => ({ s, c });

class Plan {
  private ids = new Map<string, number>();
  private n = 0;
  city: City; model: Model;
  constructor(city: City, model: Model) { this.city = city; this.model = model; }
  lights(w: Wall, s0: number, s1: number, y: number, n: number, rows: number, win: Partial<Win>, wall: Surf = w.style.wall, depth = 0) {
    const bw = (s1 - s0) / n, cont = win.mode === MODE.curtain || win.mode === MODE.ribbon;
    const like = w.style.win;
    const full: Win = {
      ...like, deep: undefined, splay: undefined, slab: undefined, keep: undefined,
      mode: MODE.punched, floorH: 4, w: bw - 0.4, h: 2, sill: 0.8, recess: 0.18, cols: 1, rows: 1, trim: 0xcfc8b8, trimBits: 0, frame: 0xc8c8c4, frameW: 0.06,
      band: 0, glass: 0x3f5560, group: 1, shutter: 0x333333, accent: 0x4a4d50, lift: 0, uneven: 0, fit: 1, barred: true, base: this.model.base,
      ...GLASS, ...win,
    };
    if (cont && (full.lift ?? 0) > -1.5) full.w = bw;
    const key = JSON.stringify(full);
    let id = this.ids.get(key);
    if (id === undefined) this.ids.set(key, (id = this.city.addStyle(full)));
    const f = fitOf(w), y1 = y + rows * full.floorH;
    f.cuts.push({ s0, s1, y0: y, y1 });
    f.panels.push({ src: {}, index: this.n++, s0, s1, y0: y, y1, wall, depth, win: full, id, rows, n, bw, a: s0, base: y, pattern: cont ? 'curtain' : 'punched', blank: false });
  }
  one(w: Wall, s0: number, s1: number, y0: number, y1: number, win: Partial<Win> = {}, wall?: Surf, pad = 0.1, depth = 0) {
    this.lights(w, s0 - pad, s1 + pad, y0 - pad, 1, 1, { floorH: y1 - y0 + 2 * pad, w: s1 - s0, h: y1 - y0, sill: pad, ...win }, wall, depth);
  }
  coat(w: Wall, s0: number, s1: number, y0: number, y1: number, coat: Surf) {
    const f = fitOf(w);
    f.cuts.push({ s0, s1, y0, y1, coat, blank: true });
    f.panels.push({ src: {}, index: this.n++, s0, s1, y0, y1, wall: coat, depth: 0, id: 0, rows: 0, n: 0, bw: 0, a: s0, base: y0, pattern: 'none', blank: true });
  }
}


const SALMON = surf(SURF.brick, 0xec9e68), CREAM = surf(SURF.plain, 0xe6d8bc), GREY = surf(SURF.plain, 0x92979a), WHITE = surf(SURF.plain, 0xe8e8e4);
const JOINT = surf(SURF.plain, 0x73787a), RAIL = surf(SURF.plain, 0xc8cbcc), PIER = surf(SURF.plain, 0xd8d0bc);
const BANDS = [0.9, 3.3, 5.7, 8.1], BH = 0.75;
const LO_Y = 0.9, MID_Y = 5.0, HI_Y = 8.95;
const BOARDS: [number, number, number][] = [[-1078.8, -1070.1, 1821.6], [-1096.2, -1087.5, 1802.9]];

interface Stack { a: number; b: number; n: number; door?: Door; high?: boolean }

function stacks(model: Model, w: Wall): Stack[] {
  const e = w.e, L = e.len, out: Stack[] = [], o = model.doors!.find((d) => d.wall === w);
  const add = (c: number, wd: number, n: number) => {
    const a = c - wd / 2, b = c + wd / 2, x0 = e.a[0] + e.tx * a, x1 = e.a[0] + e.tx * b;
    const high = BOARDS.some(([p, q, z]) => Math.abs(z - e.a[1]) < 0.5 && Math.max(x0, x1) > p && Math.min(x0, x1) < q);
    out.push({ a, b, n, high, door: o && o.s > a && o.s < b ? o : undefined });
  };
  if (e.nz > 0.9) { add(41.3, 3.4, 3); add(47.6, 3, 2); add(51.6, 0.9, 1); add(L - 1.1, 2.2, 2); }
  else if (e.nx > 0.9) add(1.1, 2.2, 2);
  else if (e.nz < -0.9) for (let i = 0; i < 6; i++) { const c = 31.7 + (i - 3) * 9; add(c, 3, 2); if (i < 5) add(c + 4.5, 0.9, 1); }
  else add(3.6, 3, 2);
  return out;
}

interface Gap { a: number; b: number; y0: number; y1: number }
function gaps(k: MassSite, w: Wall): Gap[] {
  const out: Gap[] = k.doors.filter((o) => o.wall === w).map((o) => ({ a: o.s - o.w / 2 - 0.05, b: o.s + o.w / 2 + 0.05, y0: o.ground - 1, y1: o.ground + o.rise + o.h + 0.05 }));
  for (const p of w.fit?.panels ?? []) {
    if (p.wall.c === GREY.c) out.push({ a: p.s0, b: p.s1, y0: p.y0, y1: p.y1 });
    else if (p.win) { const c = (p.s0 + p.s1) / 2, y = p.base + p.win.sill; out.push({ a: c - p.win.w / 2, b: c + p.win.w / 2, y0: y, y1: y + p.win.h }); }
  }
  return out.sort((p, q) => p.a - q.a);
}

function arrange(city: City, model: Model) {
  const P = new Plan(city, model), B = model.base;
  for (const o of model.doors!) {
    if (o.main) { o.kind = 'flush'; o.hood = undefined; o.shade = undefined; o.cols = undefined; o.w = 2.2; o.h = 2.6; o.color = 0xc8cbcc; }
    else if (o.wall.e.nz < -0.9) { o.w = 1.8; o.h = 2.4; o.leaf = 'glass'; o.color = 0xc8cbcc; }
  }
  const mass = (i: number) => model.detail![model.masses.findIndex((q) => q.part === i)];
  const cell = (w: Wall, a: number, b: number, c0: number, c1: number, y0: number, y1: number, win: Partial<Win>, wall: Surf = GREY, pad = 0.1) =>
    P.lights(w, a, b, B + c0, 1, 1, { floorH: c1 - c0, w: b - a - 2 * pad, h: y1 - y0, sill: y0 - c0, ...win }, wall);
  const win = (w: Wall, a: number, b: number, y0: number, y1: number, cols: number, rows: number) => P.one(w, a + 0.1, b - 0.1, B + y0, B + y1, { cols, rows }, GREY, 0.1);
  for (const w of mass(0).walls) {
    if (w.e.nx > 0.9) cell(w, 15.6, 17.6, 0.4, 1.6, 0.5, 1.5, { cols: 2 });
    for (const q of stacks(model, w)) {
      if (q.n === 1) {
        const a = q.a - 0.05, b = q.b + 0.05, brick = w.style.wall;
        if (!q.high) cell(w, a, b, LO_Y, MID_Y, 1.65, 4.05, { rows: 2 }, brick, 0.05);
        cell(w, a, b, MID_Y, HI_Y, 6.45, 8.85, { rows: 2 }, brick, 0.05);
        continue;
      }
      if (q.door) {
        const o = q.door, l = o.s - o.w / 2 - 0.14, r = o.s + o.w / 2 + 0.14, y = o.ground - B;
        P.coat(w, q.a, q.b, B + y, B + MID_Y, GREY);
        for (const [a, b] of [[q.a, l], [r, q.b]]) if (b - a > 0.4) win(w, a, b, y + 0.15, y + o.h, 1, 1);
      } else if (!q.high) cell(w, q.a, q.b, LO_Y, MID_Y, 1.65, 4.05, { cols: q.n, trimBits: TRIM.transom });
      cell(w, q.a, q.b, MID_Y, HI_Y, 5.9, 8.3, { cols: q.n });
    }
  }
  for (const w of mass(7).walls) for (const r of w.runs) {
    if (r.hide > B + 5) continue;
    const L = r.s1 - r.s0;
    if (L > 4) cell(w, 0, L, 8.3, 10.4, 8.6, 10.1, { cols: 3 }, GREY, 0.25);
    else P.lights(w, r.s0, r.s1, B + 3.3, 1, 2, { floorH: 3.55, w: L - 0.3, h: 2.9, sill: 0.35, rows: 2 }, GREY);
  }
  for (const w of mass(1).walls) if (w.e.nx > 0.9 && w.e.len < 4) {
    P.lights(w, 0, w.e.len, B, 1, 2, { floorH: 4.2, w: w.e.len - 0.6, h: 2.8, sill: 0.6, cols: 2, rows: 2 }, GREY);
    P.coat(w, 0, w.e.len, B + 8.4, B + 9, GREY);
  }
  for (const w of mass(1).walls) if (w.e.nz > 0.9) {
    const [a, b, n] = grid(w.e);
    P.lights(w, a, b, B + 0.2, n, 2, { floorH: 4.2, w: (b - a) / n - 1.3, h: 2.7, sill: 0.7, cols: 2 });
  }
  for (const w of mass(2).walls) {
    if (w.e.nz > 0.9) P.one(w, 1.6, 2.3, B + 4.6, B + 8.6, { rows: 3 });
    if (w.e.nx < -0.9) P.one(w, 11.4, 12.1, B + 4.6, B + 8.6, { rows: 3 });
  }
  for (const w of mass(3).walls) for (const r of w.runs) {
    if (r.hide > B + 5) continue;
    const a = r.s0 + 0.8, b = r.s1 - 0.8, n = Math.round((b - a) / 3);
    P.coat(w, r.s0, r.s1, B + 4.6, B + 8.3, GREY);
    P.lights(w, a, b, B + 5.0, n, 1, { floorH: 2.8, w: (b - a) / n - 0.12, h: 2.6, sill: 0.1, cols: 2, rows: 2 }, GREY);
    const k = Math.round((b - a) / 6);
    P.lights(w, a, b, B + 0.6, k, 1, { floorH: 3, w: 3, h: 2.1, sill: 0.3, cols: 3, trim: 0xd8ccb4, trimBits: TRIM.sill });
  }
}

const grid = (e: Edge): [number, number, number] => { const a = e.nx > 0.05 ? 0 : 0.6, b = e.len - (e.nx > 0.05 ? 0.6 : 0); return [a, b, Math.round((b - a) / 3.4)]; };

function disc(k: MassSite, e: Edge, s: number, y: number, r: number, o: number, n: number) {
  const p: P3[] = [];
  for (let i = 0; i < n; i++) { const t = (i / n) * Math.PI * 2; p.push(at(e, s + Math.cos(t) * r, y + Math.sin(t) * r, o)); }
  k.m.faceTo(p, e.nx, 0, e.nz);
}

function gable(k: MassSite, e: Edge) {
  const m = k.m, B = k.model.base, y0 = B + 10.5, y1 = B + 16, o = k.lod ? 0.08 : 0.04;
  m.paint(SALMON);
  m.faceTo([at(e, 0, y0, o), at(e, 7.05, y0, o), at(e, 7.05, y1, o)], e.nx, 0, e.nz);
  m.faceTo([at(e, 11.65, y0, o), at(e, 18.7, y0, o), at(e, 11.65, y1, o)], e.nx, 0, e.nz);
  if (k.lod === 2) return;
  m.paint(CREAM);
  m.wall(e, 0, 18.7, y0 - 0.12, y0 + 0.04, 0, 0, o + 0.02);
  for (const s of [7.05, 11.65]) m.wall(e, s - 0.08, s + 0.08, y0, y1, 0, 0, o + 0.02);
  const n = k.lod ? 10 : 20, y = B + 12.6;
  for (const s of [7.05, 11.65]) {
    m.paint(CREAM); disc(k, e, s, y, 1.15, o + 0.05, n);
    m.paint(surf(SURF.plain, 0x8f9294)); disc(k, e, s, y, 0.98, o + 0.08, n);
    if (k.lod) continue;
    m.paint(surf(SURF.plain, 0xc4c6c6));
    for (let d = -0.8; d <= 0.81; d += 0.16) { const h = Math.sqrt(0.98 * 0.98 - d * d); m.wall(e, s - h, s + h, y + d - 0.04, y + d + 0.04, 0, 0, o + 0.1); }
  }
}

function bands(k: MassSite, w: Wall) {
  const m = k.m, B = k.model.base, o = [0.015, 0.05, 0.15][k.lod], stop = gaps(k, w);
  const strip = (c: Surf, y0: number, y1: number) => {
    m.paint(c, 0, k.gr);
    const hit = stop.filter((g) => g.y0 < y1 - 0.01 && g.y1 > y0 + 0.01);
    for (const r of w.runs) {
      if (y0 < r.hide) continue;
      let s = r.s0;
      for (const g of hit) {
        if (g.a >= r.s1) break;
        if (g.a > s + 0.05) m.wall(w.e, s, Math.min(g.a, r.s1), y0, y1, s, y0 - B, o);
        s = Math.max(s, g.b);
      }
      if (r.s1 > s + 0.05) m.wall(w.e, s, r.s1, y0, y1, s, y0 - B, o);
    }
  };
  for (const h of BANDS) {
    strip(SALMON, B + h, B + h + BH);
    if (k.lod === 0) { strip(CREAM, B + h - 0.1, B + h); strip(CREAM, B + h + BH, B + h + BH + 0.1); }
  }
}

function rails(k: MassSite, w: Wall, pick: (y: number, cols: number) => boolean) {
  const m = k.m;
  m.paint(RAIL);
  for (const p of w.fit?.panels ?? []) {
    const v = p.win;
    if (!v || v.rows > 1 || v.trimBits) continue;
    const seat = m.facade?.seat(v) ?? 0, o = seat < 0 ? seat : k.lod ? 0.05 : 0.015;
    for (let j = 0; j < p.rows; j++) for (let i = 0; i < p.n; i++) {
      const c = p.a + (i + 0.5) * p.bw, y = p.base + j * v.floorH + v.sill;
      if (pick(y - k.model.base, v.cols)) m.wall(w.e, c - v.w / 2, c + v.w / 2, y + 0.62, y + 0.69, 0, 0, o);
    }
  }
}

function joints(k: MassSite, w: Wall) {
  const B = k.model.base;
  k.m.paint(JOINT);
  for (const q of stacks(k.model, w)) {
    if (q.n < 2) continue;
    for (const h of q.high ? [5.45] : [4.6, 5.25]) k.m.wall(w.e, q.a + 0.1, q.b - 0.1, B + h, B + h + 0.03, 0, 0, 0.012);
    if (q.n > 2 || q.door) continue;
    const c = (q.a + q.b) / 2;
    k.m.wall(w.e, c - 0.015, c + 0.015, B + (q.high ? MID_Y : 4.05), B + 5.9, 0, 0, 0.012);
  }
}

const CAN = edgeAB([-1084.4, 1821.6], [-1078.9, 1821.6]);
const POSTS: [number, number][] = [[5.3, 3.0], [5.3, 0.4], [3.9, 3.0], [0.9, 3.0]];

function canopy(k: MassSite, col: boolean) {
  const m = k.m, B = k.model.base, y = B + 4.0;
  m.paint(WHITE);
  if (!col) {
    m.ebox(CAN, 0, 5.5, y, y + 0.32, 0, 3.2);
    if (k.lod === 2) return;
    if (k.lod === 0) {
      m.paint(surf(SURF.plain, 0xc9c9c4));
      for (const o of [1.1, 2.2]) m.ebox(CAN, 0.1, 5.4, y - 0.06, y, o - 0.06, o + 0.06);
      m.paint(surf(SURF.lamp, 0xfff0d8));
      for (const s of [1.6, 3.9]) m.ebox(CAN, s - 0.15, s + 0.15, y - 0.03, y, 1.5, 1.8);
      m.paint(WHITE);
    }
  }
  for (const [s, o] of POSTS) { const p = at(CAN, s, 0, o); m.cyl(p[0], B - 0.5, p[2], 0.08, 0.08, 4.5, k.lod ? 5 : 8, false); }
}

type Font = Record<string, [number, ...number[][][]]>;
const HI: Font = {
  'E': [86,[[8,-3,8,103,83,103,83,80,34,80,34,62,76,62,76,39,34,39,34,20,84,20,84,-3]]],
  'N': [106,[[8,-3,8,103,33,103,76,37,74,103,100,103,100,-3,77,-3,32,66,34,-3]]],
  'T': [83,[[30,-3,30,79,0,79,0,103,86,103,86,79,56,79,56,-3]]],
  'R': [94,[[8,-3,8,103,62,103,80,95,89,82,90,65,83,48,74,41,94,-3,66,-3,50,36,34,36,34,-3],[34,57,61,61,64,66,62,76,55,81,34,82]]],
  'P': [88,[[8,-3,8,103,56,103,75,95,89,75,85,48,62,34,35,33,35,-3],[34,54,57,56,64,65,62,75,53,81,34,82]]],
  'I': [41,[[8,-3,8,103,34,103,34,-3]]],
  'S': [94,[[49,-4,17,5,2,32,30,32,34,23,45,18,58,19,64,23,62,33,20,45,8,63,7,78,17,94,49,104,77,97,86,88,92,68,66,68,60,79,48,82,38,80,35,70,79,55,89,43,92,29,82,7]]],
  'W': [132,[[30,-3,-1,103,24,103,41,37,58,103,76,103,93,37,110,103,135,103,104,-3,84,-3,67,62,50,-3]]],
  'O': [103,[[53,-4,35,-2,14,13,4,50,14,86,35,102,53,104,71,102,92,86,102,50,92,13,71,-2],[53,18,67,25,74,50,67,75,53,82,38,74,32,50,38,25]]],
  'K': [97,[[8,-3,8,103,35,103,33,58,68,103,97,102,65,61,100,-3,71,-3,46,42,35,28,35,-3]]],
  'L': [78,[[8,-3,8,103,35,103,35,20,78,20,78,-3]]],
  'A': [98,[[0,-3,38,103,63,103,101,-3,75,-3,66,20,34,20,26,-3],[41,44,59,44,50,77]]],
  'C': [97,[[52,-4,34,-1,20,8,6,31,4,51,13,87,34,102,52,104,80,96,92,80,97,64,70,64,63,78,56,81,46,81,38,75,33,62,33,40,41,22,56,19,63,23,70,38,97,38,90,16,81,3]]],
  'H': [105,[[8,-3,8,103,34,103,34,63,72,63,72,103,98,103,98,-3,72,-3,72,40,34,40,34,-3]]],
};
const LO: Font = {
  'E': [86,[[8,-3,8,103,83,103,83,80,34,80,34,62,76,62,76,39,34,39,34,20,84,20,84,-3]]],
  'N': [106,[[8,-3,8,103,33,103,76,37,74,103,100,103,100,-3,77,-3,32,66,34,-3]]],
  'T': [83,[[30,-3,30,79,0,79,0,103,86,103,86,79,56,79,56,-3]]],
  'R': [94,[[8,-3,8,103,76,99,93,-3,66,-3,50,36,34,36,34,-3],[34,57,60,61,60,78,34,82]]],
  'P': [88,[[8,-3,8,103,70,99,89,67,79,41,35,33,35,-3],[34,55,59,59,59,77,34,81]]],
  'I': [41,[[8,-3,8,103,34,103,34,-3]]],
  'S': [94,[[49,-5,4,30,63,21,5,71,49,105,90,70,49,81,38,67,94,29]]],
  'W': [132,[[30,-3,-1,103,24,103,41,37,58,103,76,103,93,37,110,103,135,103,104,-3,84,-3,67,62,50,-3]]],
  'O': [103,[[53,-4,9,20,4,50,9,79,53,104,96,79,102,50,96,20],[53,20,73,50,53,80,33,50]]],
  'K': [97,[[8,-3,8,103,35,103,33,58,68,103,97,102,65,61,100,-3,71,-3,47,42,34,-3]]],
};
const cut = new Map<number[][], XZ[][]>();
const INK = surf(SURF.plain, 0x1a1d26);
const width = (f: Font, text: string, q: number, small: number) => [...text].reduce((t, ch) => t + (ch === ' ' ? 40 : f[ch.toUpperCase()][0] + 2) * (ch < 'a' ? 1 : small) * q, 0);
function line(k: MassSite, f: Font, e: Edge, text: string, x: number, y: number, q: number, small = 1) {
  for (const ch of text) {
    if (ch === ' ') { x += 40 * q; continue; }
    const g = f[ch.toUpperCase()], z = ch < 'a' ? q : q * small;
    for (const poly of g.slice(1) as number[][][]) {
      let tris = cut.get(poly);
      if (!tris) cut.set(poly, (tris = triangulate(poly.map((r) => { const out: XZ[] = []; for (let i = 0; i < r.length; i += 2) out.push([r[i], r[i + 1]]); return out; }))));
      for (const t of tris) k.m.faceTo(t.map((p) => at(e, x + p[0] * z, y + p[1] * z, k.lod ? 0.08 : 0.04)), e.nx, 0, e.nz);
    }
    x += (g[0] + 2) * z;
  }
}
function name(k: MassSite, e: Edge, B: number) {
  const f = k.lod ? LO : HI, text = 'EnterpriseWorks', q = (e.len - 0.8) / width(f, text, 1, 0.8);
  k.m.paint(INK);
  line(k, f, e, text, 0.4, B + 6.75, q, 0.8);
  if (k.lod) { k.m.wall(e, 1.5, 3.3, B + 7.62, B + 7.88, 0, 0, 0.08); return; }
  line(k, f, e, 'ILLINOIS', 1.5, B + 7.62, 0.003);
  const x = 1.5 + width(f, 'ILLINOIS', 0.003, 1) + 0.14;
  line(k, f, e, 'RESEARCH', x, B + 7.8, 0.0014);
  line(k, f, e, 'PARK', x, B + 7.62, 0.0014);
}

export default {
  id: 'osm:way/138260154',
  style(st, { mass }) {
    st.cornice = 0; st.bands = false;
    if (mass.part <= 3) st.plinthH = 0;
    if (mass.part === 0) st.trim = surf(SURF.plain, 0xdcdcd6);
    if (mass.part === 4 || mass.part === 5) st.roof = surf(SURF.seam, 0xcfd3d8);
  },
  arrange,
  draw(k) {
    const m = k.m, B = k.model.base;
    if (k.mass.part === 1 && k.lod < 2) for (const w of k.detail.walls) if (w.e.nz > 0.9) {
      const [a, b, n] = grid(w.e);
      m.paint(PIER);
      for (let i = 0; i <= n; i++) {
        const s = a + ((b - a) * i) / n;
        if (k.lod) m.wall(w.e, s - 0.22, s + 0.22, B - 0.6, B + 9, 0, 0, 0.06); else m.relief(w.e, s - 0.22, s + 0.22, B - 0.8, B + 9, 0.15);
      }
      rails(k, w, () => true);
    }
    if (k.mass.part === 1 && k.lod < 2) for (const w of k.detail.walls) if (w.e.nx > 0.9 && w.e.len > 5) name(k, w.e, B);
    if (k.mass.part === 7) for (const w of k.detail.walls) if (w.e.nx > 0.9) bands(k, w);
    if (k.mass.part !== 0) return;
    for (const w of k.detail.walls) {
      const e = w.e;
      bands(k, w);
      if (k.lod < 2) rails(k, w, (y) => y > 5);
      if (k.lod === 0) joints(k, w);
      if (Math.abs(e.nx) > 0.9) { gable(k, e); continue; }
      if (k.lod > 0) continue;
      m.paint(WHITE);
      for (const q of stacks(k.model, w)) {
        if (q.n < 2) continue;
        const s = q.b + 1.6;
        if (s < e.len - 3 && !stacks(k.model, w).some((t) => s > t.a - 0.3 && s < t.b + 0.3)) {
          const x = e.a[0] + e.tx * s, board = BOARDS.some(([p, q, z]) => Math.abs(z - e.a[1]) < 0.5 && x > p && x < q);
          m.relief(e, s - 0.07, s + 0.07, B + (board ? 4.3 : -0.3), B + 10.4, 0.12);
        }
      }
    }
    canopy(k, false);
    m.paint(surf(SURF.louver, 0xb8bcbe)).box(-1102, B + 16, 1812.25, 12, 1.7, 4.2);
    m.paint(GREY).box(-1102, B + 17.7, 1812.25, 12.2, 0.15, 4.4);
    if (k.lod < 2) { m.paint(WHITE); for (const x of [-1086, -1090]) m.cyl(x, B + 14.5, 1815.5, 0.25, 0.25, 2.6, 8); }
  },
  collide(k) { if (k.mass.part === 0) canopy(k, true); },
} satisfies Site;
