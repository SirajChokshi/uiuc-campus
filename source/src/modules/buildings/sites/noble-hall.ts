
import { MODE, ROOM, SURF, TRIM, at, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type Model, type Site, type Surf, type Wall, type Win } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ c, s });
const BRICK = paint(0xc08674, SURF.brick);
const COPING = paint(0xb9b6b0);
const SILL = paint(0xb5b0a8, SURF.concrete);
const FOOTING = paint(0xa9a59c, SURF.concrete);
const PAVING = paint(0xb3afa6, SURF.concrete);
const FRAME_C = 0xe6e5df;
const FRAME = paint(FRAME_C);
const ANGLE = paint(0x4a4744, SURF.metal);
const BRONZE_C = 0x2e3033;
const BRONZE = paint(BRONZE_C, SURF.metal);
const FASCIA = paint(0x3c3e40, SURF.metal);
const FASCIA_LIP = paint(0x55585a, SURF.metal);
const SOFFIT = paint(0xd6d2c6);
const DECK = paint(0x55565a, SURF.membrane);
const AC = paint(0xc9c8c2);
const GRILLE = paint(0x55575a, SURF.louver);
const STEEL = paint(0xa4a7a8, SURF.metal);
const LAMP = paint(0xffd9a8, SURF.lamp);
const PLAQUE = paint(0x2b2b2b);

const SILL0 = 0.45, PITCH = 2.68, TALL = 1.32;
const sillOf = (row: number) => SILL0 + row * PITCH;
const ALL = [0, 1, 2, 3, 4];
const SIDE = 0.15, BELOW = 0.13, ABOVE = 0.09, RECESS = 0.18;
const SET_BACK = 512;

const CAN = { x: -608.6, z0: 577.0, z1: 580.4, y0: 4.85, y1: 5.17 };
const PIER = { w: 0.5, d: 0.85, inset: 0.12 };

type Dir = 'N' | 'E' | 'S' | 'W';
const NORMAL: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };

interface Col { part: number; dir: Dir; c: number; n: number; w?: number; rows?: number[]; drop?: number; h?: number; stair?: boolean; ac?: Record<number, number> }

const SASH = 0.87;
const widthOf = (n: number) => (n === 1 ? 0.95 : n * SASH);
const MAIN = 2, SHAFT = 0;

const COLS: Col[] = [
  { part: MAIN, dir: 'W', c: 555.0, n: 4, w: 3.52, ac: { 4: 2, 3: 1, 2: -2 } },
  { part: MAIN, dir: 'W', c: 559.2, n: 3, w: 2.6, ac: {} },
  { part: MAIN, dir: 'W', c: 563.8, n: 3, w: 2.55, ac: { 3: 1 } },
  { part: MAIN, dir: 'W', c: 567.15, n: 3, w: 2.55, ac: { 0: 0 } },
  { part: MAIN, dir: 'W', c: 570.5, n: 3, w: 2.55, ac: { 3: 1, 2: 1 } },
  { part: MAIN, dir: 'W', c: 584.2, n: 2, w: 1.72, ac: { 4: 1 } },
  { part: MAIN, dir: 'W', c: 587.05, n: 3, w: 2.55, ac: { 4: 1, 3: 1, 2: 1 } },
  { part: MAIN, dir: 'W', c: 592.3, n: 1, ac: { 4: 0, 3: 0, 2: 0 } },
  { part: MAIN, dir: 'W', c: 595.3, n: 4, w: 3.44, ac: { 4: 2, 3: 1, 2: 1 } },
  { part: SHAFT, dir: 'N', c: -606.7, n: 2, w: 1.72, rows: [0, 2, 3, 4], stair: true },
  { part: MAIN, dir: 'N', c: -600.4, n: 2 },
  { part: MAIN, dir: 'N', c: -592.3, n: 2 },
  { part: MAIN, dir: 'N', c: -596.6, n: 1, rows: [2, 3, 4], drop: 0.95, h: 1.2, stair: true },
  { part: MAIN, dir: 'S', c: -599.6, n: 2 },
  { part: MAIN, dir: 'S', c: -592.3, n: 2 },
  { part: MAIN, dir: 'S', c: -595.9, n: 1, rows: [2, 3, 4], drop: 0.95, h: 1.2, stair: true },
  { part: MAIN, dir: 'E', c: 554.9, n: 4, w: 3.48 },
  { part: MAIN, dir: 'E', c: 559.05, n: 3, w: 2.6 },
  ...Array.from({ length: 8 }, (_, i): Col => ({ part: MAIN, dir: 'E', c: 562.875 + i * 3.45, n: 3, w: 2.55 })),
  { part: MAIN, dir: 'E', c: 591.9, n: 3, w: 2.6 },
  { part: MAIN, dir: 'E', c: 595.5, n: 3, w: 2.6 },
];

interface Group { e: Edge; s0: number; s1: number; y0: number; y1: number; n: number; ac: number; high: boolean; seed: number; glass: number }
interface Plan { groups: Group[][]; like: Win }
const plans = new WeakMap<Model, Plan>();

const alongX = (e: Edge) => Math.abs(e.tx) > Math.abs(e.tz);
const sAt = (e: Edge, t: number) => (alongX(e) ? (t - e.a[0]) / e.tx : (t - e.a[1]) / e.tz);
const hash = (a: number, b: number) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

function findWall(m: Model, mi: number, dir: Dir, t: number): Wall | undefined {
  const [nx, nz] = NORMAL[dir];
  let best: Wall | undefined;
  for (const w of m.detail![mi].walls) {
    if (w.e.nx * nx + w.e.nz * nz < 0.95) continue;
    const s = sAt(w.e, t);
    if (s < 0 || s > w.e.len) continue;
    if (!best || w.e.len > best.e.len) best = w;
  }
  return best;
}

function squareCorners(m: Model) {
  const mi = m.masses.findIndex((q) => q.part === SHAFT), w = mi < 0 ? undefined : findWall(m, mi, 'W', 574.3);
  if (!w) return;
  const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
  for (const s of [-0.2, w.e.len + 0.1]) fit.cuts.push({ s0: s, s1: s + 0.1, y0: m.base - 2, y1: m.base - 1.9 });
}

function arrange(city: City, m: Model) {
  const ids = new Map<string, number>();
  const main = m.masses.findIndex((q) => q.part === MAIN);
  if (main < 0) return;
  const like = { ...m.detail![main].style.win };
  const plan: Plan = { groups: m.masses.map(() => []), like };
  const style = (win: Win) => {
    const key = JSON.stringify(win);
    let id = ids.get(key);
    if (id === undefined) ids.set(key, (id = city.addStyle(win)));
    return id;
  };
  let index = 0;
  COLS.forEach((col, ci) => {
    const mi = m.masses.findIndex((q) => q.part === col.part);
    const w = mi < 0 ? undefined : findWall(m, mi, col.dir, col.c);
    if (!w) return;
    const fit = (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });
    const W = col.w ?? widthOf(col.n), h = col.h ?? TALL, mid = sAt(w.e, col.c), bw = W + 2 * SIDE;
    const win: Win = {
      mode: MODE.punched, floorH: h + BELOW + ABOVE, w: W, h, sill: BELOW, recess: RECESS, deep: true,
      cols: col.n, rows: 2, trim: SILL.c, trimBits: col.n === 1 ? TRIM.rail : 0, frame: FRAME_C, frameW: col.n === 1 ? 0.07 : 0.05, seed: 412, lit: col.stair ? 0.6 : 0.42,
      room: col.stair ? ROOM.hall : ROOM.home, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift: 0, fit: 0, uneven: 0, barred: true, base: m.base,
    };
    const id = style(win);
    const glass = col.n > 1 ? style({ ...win, floorH: PITCH, w: W / col.n, sill: 0.9, recess: 0.06, cols: 1, rows: 2, trimBits: SET_BACK, frameW: 0.05 }) : 0;
    for (const row of col.rows ?? ALL) {
      const y0 = m.base + sillOf(row) - (col.drop ?? 0), s0 = mid - W / 2, s1 = mid + W / 2;
      const base = y0 - BELOW, top = base + win.floorH, a = s0 - SIDE;
      fit.cuts.push({ s0: a, s1: a + bw, y0: base, y1: top });
      fit.panels.push({ src: {}, index: index++, s0: a, s1: a + bw, y0: base, y1: top, wall: BRICK, depth: 0, win, id, rows: 1, n: 1, bw, a, base, pattern: 'punched', blank: false });
      let ac = -1, high = false;
      if (col.ac) { const v = col.ac[row]; if (v !== undefined) { ac = v < 0 ? -v - 1 : v; high = v < 0; } }
      else if (!col.stair && row > 0 && hash(ci, row) < 0.28) ac = Math.floor(hash(row, ci + 9) * col.n);
      plan.groups[mi].push({ e: w.e, s0, s1, y0, y1: y0 + h, n: col.n, ac, high, seed: index, glass });
    }
  });
  for (const o of m.doors ?? []) o.color = BRONZE_C;
  squareCorners(m);
  plans.set(m, plan);
}


const flat = (b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => b.wall(e, s0, s1, y0, y1, s0, y0, o);
const lid = (b: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up = 1) =>
  b.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (b: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) =>
  b.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);
function post(b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  flat(b, e, s0, s1, y0, y1, o1); cheek(b, e, s0, y0, y1, o0, o1, -1); cheek(b, e, s1, y0, y1, o0, o1, 1);
}
function rail(b: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, ends = false) {
  flat(b, e, s0, s1, y0, y1, o1); lid(b, e, s0, s1, y1, o0, o1); lid(b, e, s0, s1, y0, o0, o1, -1);
  if (ends) { cheek(b, e, s0, y0, y1, o0, o1, -1); cheek(b, e, s1, y0, y1, o0, o1, 1); }
}
function sill(b: MeshBuf, e: Edge, s0: number, s1: number, y: number, back: number) {
  const d = 0.07, t = 0.075;
  b.faceTo([at(e, s0, y + 0.03, back), at(e, s1, y + 0.03, back), at(e, s1, y, d), at(e, s0, y, d)], 0, 1, 0);
  flat(b, e, s0, s1, y - t, y, d); lid(b, e, s0, s1, y - t, 0, d, -1);
  for (const [s, k] of [[s0, -1], [s1, 1]]) b.faceTo([at(e, s, y - t, 0), at(e, s, y - t, d), at(e, s, y, d), at(e, s, y + 0.012, 0)], e.tx * k, 0, e.tz * k);
}

function cooler(k: MassSite, e: Edge, c: number, y: number, back: number, high: boolean) {
  const b = k.m, hw = 0.27, h = 0.37, out = 0.34;
  b.paint(AC).ebox(e, c - hw, c + hw, y, y + h, back, out);
  if (k.lod) return;
  b.paint(GRILLE);
  flat(b, e, c - hw + 0.05, c + hw - 0.05, y + 0.05, y + h - 0.05, out + 0.008);
  cheek(b, e, c - hw - 0.006, y + 0.08, y + h - 0.08, 0.06, out - 0.08, -1);
  cheek(b, e, c + hw + 0.006, y + 0.08, y + h - 0.08, 0.06, out - 0.08, 1);
  if (!k.close) return;
  b.paint(STEEL);
  for (const s of [c - 0.2, c + 0.2]) {
    b.beam(at(e, s, y - 0.015, 0), at(e, s, y - 0.015, out - 0.06), 0.025);
    if (!high) b.beam(at(e, s, y - 0.015, out - 0.08), at(e, s, y - 0.32, 0.01), 0.02);
  }
}

function group(k: MassSite, g: Group, carved: boolean) {
  const b = k.m, { e, s0, s1, y0, y1, n } = g, cell = (s1 - s0) / n, back = carved ? -RECESS : 0, mid = (y0 + y1) / 2;
  if (k.lod === 2) return;
  if (k.lod === 1) {
    b.paint(FRAME);
    for (let i = 1; i < n; i++) flat(b, e, s0 + i * cell - 0.07, s0 + i * cell + 0.07, y0, y1, 0.03);
    flat(b.paint(SILL), e, s0, s1, y0 - 0.09, y0, 0.03);
  } else if (!carved) {
    b.paint(FRAME);
    for (let i = 1; i < n; i++) post(b, e, s0 + i * cell - 0.06, s0 + i * cell + 0.06, y0, y1, 0, 0.03);
    sill(b.paint(SILL), e, s0 - 0.06, s1 + 0.06, y0, 0);
  } else if (!k.close) {
    b.paint(FRAME);
    for (let i = 1; i < n; i++) flat(b, e, s0 + i * cell - 0.05, s0 + i * cell + 0.05, y0, y1, back + 0.11);
    if (n > 1) flat(b, e, s0, s1, mid - 0.04, mid + 0.04, back + 0.105);
    sill(b.paint(SILL), e, s0 - 0.06, s1 + 0.06, y0, back + 0.1);
  } else {
    if (g.glass) {
      const per = Math.max(1, Math.floor(3.4 / cell + 0.5)), room = (g.seed * 7) % 400;
      b.paint(BRICK, g.glass, cell);
      for (let i = 0; i < n; i++) {
        const u = (room * per + (i % per)) * cell;
        b.wall(e, s0 + i * cell, s0 + (i + 1) * cell, y0, y1, u, 0.9 + PITCH * (g.seed % 5), back + 0.015);
      }
      b.paint(FRAME);
      const F = 0.075, M = 0.045, face = back + 0.11, rail0 = back + 0.09, up = back + 0.075, dn = back + 0.045, t = 0.04, close = k.close && y0 - k.model.base < 6;
      for (let i = 1; i < n; i++) post(b, e, s0 + i * cell - M, s0 + i * cell + M, y0 + F - 0.01, y1 - F + 0.01, back, face);
      for (let i = 0; i < n; i++) {
        const p = s0 + i * cell + (i ? M : F - 0.01), q = s0 + (i + 1) * cell - (i < n - 1 ? M : F - 0.01), lo = y0 + F - 0.01, hi = y1 - F + 0.01;
        flat(b, e, p, q, mid - 0.034, mid + 0.034, rail0);
        b.faceTo([at(e, p, mid - 0.05, dn), at(e, q, mid - 0.05, dn), at(e, q, mid - 0.034, rail0), at(e, p, mid - 0.034, rail0)], e.nx, -1, e.nz);
        flat(b, e, p, p + t, mid + 0.03, hi, up); flat(b, e, q - t, q, mid + 0.03, hi, up);
        flat(b, e, p + t, q - t, hi - t, hi, up);
        flat(b, e, p, p + t, lo, mid - 0.03, dn); flat(b, e, q - t, q, lo, mid - 0.03, dn);
        flat(b, e, p + t, q - t, lo, lo + 0.055, dn);
        if (close) {
          cheek(b, e, p + t, mid + 0.03, hi - t, back, up, 1); cheek(b, e, q - t, mid + 0.03, hi - t, back, up, -1);
          lid(b, e, p + t, q - t, hi - t, back, up, -1);
        }
      }
    }
    sill(b.paint(SILL), e, s0 - 0.06, s1 + 0.06, y0, back + 0.1);
    b.paint(ANGLE);
    b.faceTo([at(e, s0 - 0.08, y1 - 0.015, 0), at(e, s1 + 0.08, y1 - 0.015, 0), at(e, s1 + 0.08, y1 - 0.005, 0.025), at(e, s0 - 0.08, y1 - 0.005, 0.025)], e.nx, -1, e.nz);
    flat(b, e, s0 - 0.08, s1 + 0.08, y1 - 0.005, y1 + 0.035, 0.025);
  }
  if (g.ac >= 0) cooler(k, e, s0 + (g.ac + 0.5) * cell, g.high ? y1 - 0.52 : y0 + 0.1, back + (carved ? 0.05 : 0), g.high);
}

function minus(a: number, z: number, holes: [number, number][]): [number, number][] {
  const out: [number, number][] = [];
  let t = a;
  for (const [p, q] of [...holes].sort((u, v) => u[0] - v[0])) { if (p > t + 0.05) out.push([t, Math.min(p, z)]); t = Math.max(t, q); }
  if (z > t + 0.05) out.push([t, z]);
  return out;
}

function footing(k: MassSite) {
  const b = k.m.paint(FOOTING, 0, k.gr), base = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e, doors = k.doors.filter((o) => o.wall === w);
    for (const r of w.runs) {
      if (r.hide > k.mass.y0 + 0.5) continue;
      const foot = Math.max(base + 0.2, r.g1 + 0.1);
      const gaps = doors.map((o): [number, number] => (o.main ? [o.s - 1.6, o.s + 1.6] : [o.s - o.w / 2 - 0.12, o.s + o.w / 2 + 0.12]));
      for (const [p, q] of minus(r.s0, r.s1, gaps)) {
        if (k.lod) flat(b, e, p, q, foot - 1, foot, 0.03); else rail(b, e, p, q, foot - 1, foot, 0, 0.025, true);
      }
    }
  }
}

function coping(k: MassSite) {
  if (k.lod === 0 && k.fine) return;
  if (k.lod === 2) return;
  k.m.paint(COPING);
  for (const w of k.detail.walls) for (const r of w.runs) if (r.hide < k.top - 0.3) flat(k.m, w.e, r.s0, r.s1, k.top - 0.16, k.top, 0.07);
}


function slab(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number, lights: [number, number][]) {
  const b = k.m;
  b.paint(FASCIA);
  flat(b, e, s0, s1, y0, y1, d); cheek(b, e, s0, y0, y1, -0.05, d, -1); cheek(b, e, s1, y0, y1, -0.05, d, 1);
  lid(b.paint(DECK), e, s0, s1, y1, -0.05, d);
  lid(b.paint(SOFFIT), e, s0, s1, y0, -0.05, d, -1);
  if (k.lod) return;
  b.paint(FASCIA_LIP);
  for (const [p, q] of [[y1 - 0.05, y1 + 0.015], [y0 - 0.01, y0 + 0.035]]) {
    flat(b, e, s0 - 0.015, s1 + 0.015, p, q, d + 0.015);
    cheek(b, e, s0 - 0.015, p, q, 0, d + 0.015, -1); cheek(b, e, s1 + 0.015, p, q, 0, d + 0.015, 1);
    lid(b, e, s0 - 0.015, s1 + 0.015, p, d - 0.06, d + 0.015, -1);
  }
  lid(b, e, s0 - 0.015, s1 + 0.015, y1 + 0.015, d - 0.1, d + 0.015);
  for (const [s, o] of lights) {
    lid(b.paint(BRONZE), e, s - 0.16, s + 0.16, y0 - 0.012, o - 0.16, o + 0.16, -1);
    lid(b.paint(LAMP), e, s - 0.12, s + 0.12, y0 - 0.022, o - 0.12, o + 0.12, -1);
  }
}

function leaves(k: MassSite, o: Door) {
  if (k.lod) return;
  const b = k.m, e = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2, z = o.s + o.w / 2, top = y + o.h;
  b.paint(BRONZE);
  rail(b, e, a - 0.13, z + 0.13, top, top + 0.13, 0, 0.2, true);
  post(b, e, a - 0.13, a, y, top, 0, 0.2); post(b, e, z, z + 0.13, y, top, 0, 0.2);
  const n = o.w < 1.5 ? 1 : 2, lw = o.w / n;
  for (let i = 0; i < n; i++) {
    const p = a + i * lw, q = p + lw;
    b.paint(BRONZE);
    post(b, e, p, p + 0.09, y + 0.06, top, 0.1, 0.14); post(b, e, q - 0.09, q, y + 0.06, top, 0.1, 0.14);
    rail(b, e, p + 0.09, q - 0.09, top - 0.1, top, 0.1, 0.14); rail(b, e, p + 0.09, q - 0.09, y + 0.06, y + 0.28, 0.1, 0.14);
    rail(b, e, p + 0.09, q - 0.09, y + 1.0, y + 1.07, 0.1, 0.135);
    const h = i % 2 ? p + 0.06 : q - 0.06;
    b.paint(STEEL).ebox(e, h - 0.018, h + 0.018, y + 0.85, y + 1.3, 0.14, 0.2);
  }
  rail(b.paint(STEEL), e, a, z, y + 0.04, y + 0.075, 0.05, 0.24);
}

function light(k: MassSite, like: Win, e: Edge, s0: number, s1: number, y0: number, y1: number, n = 1) {
  const b = k.m, o = 0.1, t = 0.06;
  k.pane(e, s0, s1, y0, y1, o, { ...like, frame: BRONZE_C, room: ROOM.hall });
  b.paint(BRONZE);
  if (k.lod) return;
  post(b, e, s0, s0 + t, y0, y1, 0, o + 0.06); post(b, e, s1 - t, s1, y0, y1, 0, o + 0.06);
  rail(b, e, s0, s1, y1 - t, y1, 0, o + 0.06); rail(b, e, s0, s1, y0, y0 + t, 0, o + 0.06);
  for (let i = 1; i < n; i++) post(b, e, s0 + ((s1 - s0) * i) / n - 0.03, s0 + ((s1 - s0) * i) / n + 0.03, y0, y1, o, o + 0.05);
}

const WEST = edgeAB([-603.47, 570], [-603.47, 590]);
const ws = (z: number) => z - 570, wo = (x: number) => -603.47 - x;

function piers(b: MeshBuf, base: number, gr = 0) {
  b.paint(BRICK, 0, gr);
  for (const z of [CAN.z0 + PIER.inset, CAN.z1 - PIER.inset - PIER.w]) b.box(CAN.x + PIER.inset + PIER.d / 2, base - 1, z + PIER.w / 2, PIER.d, CAN.y0 + 1, PIER.w);
}

const CHEEK = 0.32, REVEAL = 0.5, HEAD = 3.35;
function cheeks(b: MeshBuf, o: Door, base: number, gr = 0) {
  const e = o.wall.e, y = o.ground + o.rise, half = o.w / 2 + 0.13, top = base + CAN.y0;
  b.paint(BRICK, 0, gr);
  b.ebox(e, o.s - half - 0.9, o.s - half, y - 1, top, -0.02, REVEAL, 3);
  b.ebox(e, o.s + half, o.s + half + CHEEK + 0.3, y - 1, top, -0.02, REVEAL, 3);
  b.ebox(e, o.s - half, o.s + half, y + HEAD, top, -0.02, REVEAL, 2);
}

function pad(k: MassSite, e: Edge, s0: number, s1: number, y: number, d: number) {
  const b = k.m.paint(PAVING), [x, z] = pt2(e, (s0 + s1) / 2, d), g = k.groundY(x, z), top = Math.max(y, g + 0.15), end = g + 0.15, lo = end - 0.8;
  b.faceTo([at(e, s0, top, 0), at(e, s1, top, 0), at(e, s1, end, d), at(e, s0, end, d)], 0, 1, 0);
  if (k.col) { b.faceTo([at(e, s0, end, d), at(e, s1, end, d), at(e, s1, g - 0.05, d + 0.5), at(e, s0, g - 0.05, d + 0.5)], 0, 1, 0); return; }
  flat(b, e, s0, s1, lo, end, d);
  for (const [s, q] of [[s0, -1], [s1, 1]]) b.faceTo([at(e, s, lo, 0), at(e, s, lo, d), at(e, s, end, d), at(e, s, top, 0)], e.tx * q, 0, e.tz * q);
  if (k.lod || !k.close) return;
  b.paint(paint(0x8f8b83, SURF.concrete));
  const Y = (o: number) => top + ((end - top) * o) / d + 0.006;
  for (let o = 1.5; o < d - 0.4; o += 1.5) b.faceTo([at(e, s0, Y(o), o), at(e, s1, Y(o), o), at(e, s1, Y(o + 0.02), o + 0.02), at(e, s0, Y(o + 0.02), o + 0.02)], 0, 1, 0);
}
const END_DEPTH = 2.2;
function landing(k: MassSite, o: Door) {
  const y = o.ground + o.rise + 0.065;
  if (o.main) pad(k, WEST, ws(CAN.z0) + 0.02, ws(CAN.z1), y, wo(CAN.x) + 0.4);
  else pad(k, o.wall.e, o.s - 1.15, o.s + 1.15, y, END_DEPTH);
}

function entrance(k: MassSite, o: Door, like: Win) {
  const b = k.m, e = o.wall.e, base = k.model.base, y = o.ground + o.rise, a = o.s - o.w / 2, z = o.s + o.w / 2, top = y + o.h;
  const s0 = ws(CAN.z0), s1 = ws(CAN.z1), d = wo(CAN.x), mid = (s0 + s1) / 2;
  piers(b, base, k.gr);
  slab(k, WEST, s0, s1, base + CAN.y0, base + CAN.y1, d, [[mid, 1.4], [mid, 2.9], [mid, 4.3]]);
  if (k.lod === 2) return;
  cheeks(b, o, base, k.gr);
  landing(k, o);
  leaves(k, o);
  light(k, like, e, a - 0.13, z + 0.13, top + 0.13, y + HEAD, 2);
  if (k.lod) return;
  const r = z + 0.13 + 0.31, f = REVEAL;
  b.paint(BRONZE).ebox(e, r - 0.05, r + 0.05, y + 1.2, y + 1.35, f, f + 0.04);
  b.paint(STEEL).ebox(e, r - 0.07, r + 0.07, y + 0.95, y + 1.09, f, f + 0.02);
  flat(b.paint(paint(0x2f5fa8)), e, r - 0.045, r + 0.045, y + 0.975, y + 1.065, f + 0.026);
  b.paint(PLAQUE).ebox(e, o.s - 0.4, o.s + 0.4, y + HEAD + 0.3, y + HEAD + 0.62, f, f + 0.03);
  k.signs.push({ text: '1209', p: at(e, o.s, y + HEAD + 0.46, f + 0.04), nx: e.nx, nz: e.nz, w: 0.74, h: 0.28, fg: 0xf0f0f0, bg: PLAQUE.c, serif: false, lit: false });
}

function endDoor(k: MassSite, o: Door, like: Win) {
  const b = k.m, e = o.wall.e, y = o.ground + o.rise, a = o.s - o.w / 2, z = o.s + o.w / 2, top = y + o.h, c0 = y + 2.95;
  const d = END_DEPTH;
  slab(k, e, o.s - 1.3, o.s + 1.3, c0, c0 + 0.22, d, [[o.s, d / 2]]);
  if (k.lod === 2) return;
  landing(k, o);
  leaves(k, o);
  light(k, like, e, a - 0.13, z + 0.13, top + 0.13, top + 0.55);
  if (k.lod) return;
  const l = z + 0.45;
  b.paint(BRONZE).ebox(e, l - 0.13, l + 0.13, y + 1.76, y + 2.2, 0, 0.27);
  flat(b.paint(LAMP), e, l - 0.09, l + 0.09, y + 1.82, y + 2.08, 0.278);
}


function plaque(k: MassSite) {
  const w = findWall(k.model, k.index, 'W', 553.1);
  if (!w || k.lod) return;
  const e = w.e, s = sAt(e, 553.1), y = k.model.base + 2.42, hw = 0.55, hh = 0.21;
  k.m.paint(PLAQUE).ebox(e, s - hw, s + hw, y - hh, y + hh, 0, 0.04);
  k.signs.push({ text: 'NOBLE HALL', lines: ['NOBLE HALL', '1209 S. FOURTH ST.'], p: at(e, s, y, 0.05), nx: e.nx, nz: e.nz, w: hw * 2 - 0.06, h: hh * 2 - 0.06, fg: 0xf0f0f0, bg: PLAQUE.c, serif: false, lit: false });
}

const UNIT: [number, number] = [-604.35, 571.2];
function condenser(k: MassSite) {
  const [x, z] = UNIT, g = k.groundY(x, z), b = k.m;
  b.paint(PAVING).box(x, g - 0.5, z, 1.1, 0.6, 1.1);
  b.paint(paint(0x8d908c, SURF.metal)).box(x, g + 0.1, z, 0.85, 0.95, 0.85);
  if (k.lod) return;
  b.paint(GRILLE).box(x, g + 0.22, z, 0.87, 0.7, 0.7, 1, 0, 3);
  b.box(x, g + 0.22, z, 0.7, 0.7, 0.87, 1, 0, 3);
  b.paint(BRONZE).cyl(x, g + 1.05, z, 0.32, 0.32, 0.02, 12);
  b.paint(STEEL).beam([x + 0.4, g + 0.4, z], [x + 0.85, g + 0.4, z], 0.06);
}

function fittings(k: MassSite) {
  if (!k.close) return;
  const b = k.m, base = k.model.base;
  const on = (dir: Dir, t: number, f: (e: Edge, s: number) => void) => { const w = findWall(k.model, k.index, dir, t); if (w) f(w.e, sAt(w.e, t)); };
  const louver = (dir: Dir, t: number, y: number, hw: number, h: number) => on(dir, t, (e, s) => {
    rail(b.paint(STEEL), e, s - hw - 0.04, s + hw + 0.04, base + y - 0.04, base + y + h + 0.04, 0, 0.04, true);
    flat(b.paint(GRILLE), e, s - hw, s + hw, base + y, base + y + h, 0.05);
  });
  const pack = (dir: Dir, t: number, y: number) => on(dir, t, (e, s) => {
    b.paint(BRONZE).ebox(e, s - 0.16, s + 0.16, base + y, base + y + 0.24, 0, 0.16);
    flat(b.paint(LAMP), e, s - 0.12, s + 0.12, base + y + 0.03, base + y + 0.15, 0.168);
  });
  louver('W', 581.9, 2.1, 0.45, 0.6);
  pack('E', 568.05, 2.25);
  pack('E', 581.85, 2.25);
  pack('W', 565.47, 2.25);
  on('N', -601.85, (e, s) => {
    const [x, z] = pt2(e, s, 0.3), g = k.groundY(x, z);
    b.paint(paint(0x9a9c98, SURF.metal)).ebox(e, s - 0.25, s + 0.25, g - 0.3, g + 0.75, 0.08, 0.4, 1);
    post(b.paint(STEEL), e, s - 0.02, s + 0.02, g + 0.75, g + 2.0, 0, 0.05);
  });
  on('S', -590.0, (e, s) => {
    b.paint(paint(0x8e918f, SURF.metal)).ebox(e, s - 0.4, s + 0.4, base + 1.1, base + 1.8, 0, 0.2);
    for (const d of [-0.2, 0.2]) post(b.paint(STEEL), e, s + d - 0.025, s + d + 0.025, base - 0.3, base + 1.1, 0, 0.06);
  });
}

function roofGear(k: MassSite) {
  if (k.lod === 2) return;
  const b = k.m, y = k.mass.y1, n = k.lod ? 6 : 12;
  const curb = (x: number, z: number, w: number, d: number, h: number) => {
    b.paint(paint(0x6c6d70, SURF.metal)).box(x, y, z, w, 0.25, d);
    b.paint(STEEL).box(x, y + 0.25, z, w + 0.08, h, d + 0.08, 1, 0, 0);
  };
  curb(-595.0, 556.0, 1.1, 1.1, 0.3);
  curb(-594.6, 594.2, 1.1, 1.1, 0.3);
  for (const [x, z] of [[-598.6, 574.5], [-596.6, 576.2]]) {
    curb(x, z, 1.0, 1.0, 0.15);
    b.paint(STEEL).cyl(x, y + 0.4, z, 0.3, 0.3, 0.5, n, false);
    b.cyl(x, y + 0.9, z, 0.5, 0.2, 0.3, n);
  }
  curb(-598.0, 583.0, 1.4, 0.9, 0.5);
  if (k.lod) return;
  b.paint(paint(0x3a3b3d, SURF.metal));
  for (const [x, z] of [[-600.5, 566], [-592.5, 570], [-592.8, 585], [-599, 558], [-598.5, 592]]) b.cyl(x, y, z, 0.06, 0.06, 0.45, 6);
}

function draw(k: MassSite) {
  const plan = plans.get(k.model);
  if (!plan) return;
  const groups = plan.groups[k.index], carved = !!k.m.facade?.whole;
  for (const g of groups) group(k, g, carved);
  if (k.lod < 2) footing(k);
  coping(k);
  for (const o of k.doors) if (o.main) entrance(k, o, plan.like); else endDoor(k, o, plan.like);
  if (k.mass.part === MAIN) {
    plaque(k); fittings(k); roofGear(k);
    if (k.lod < 2) condenser(k);
  } else if (k.mass.part === SHAFT && k.lod === 0) {
    const w = findWall(k.model, k.index, 'S', -606.7);
    if (w) {
      const s = sAt(w.e, -606.7), y = k.model.base + 13.5;
      rail(k.m.paint(STEEL), w.e, s - 0.5, s + 0.5, y, y + 0.6, 0, 0.04, true);
      flat(k.m.paint(GRILLE), w.e, s - 0.45, s + 0.45, y + 0.05, y + 0.55, 0.05);
    }
  }
}

function collide(k: MassSite) {
  if (!plans.has(k.model)) return;
  for (const o of k.doors) landing(k, o);
  for (const o of k.doors) if (o.main) {
    piers(k.m, k.model.base);
    cheeks(k.m, o, k.model.base);
    k.m.ebox(WEST, ws(CAN.z0), ws(CAN.z1), k.model.base + CAN.y0, k.model.base + CAN.y1, 0, wo(CAN.x));
  }
  if (k.mass.part === MAIN) k.m.box(UNIT[0], k.groundY(UNIT[0], UNIT[1]) - 0.5, UNIT[1], 0.85, 1.55, 0.85);
}

export default {
  id: 'osm:way/138062549',
  style(st) {
    st.wall = { ...BRICK };
    st.trim = { ...COPING };
    st.trimGiven = true;
    st.win = { ...st.win, mode: MODE.none, frame: FRAME_C };
    st.pattern = 'none'; st.bays = undefined; st.exact = true;
    st.ground = st.top = st.second = undefined;
    st.plinthH = 0; st.cornice = 0; st.bands = false; st.parapet = 0.3;
    st.doorColor = BRONZE_C;
    st.feat = new Set(['no_cornice', 'no_clutter', 'no_sign']);
  },
  arrange,
  draw,
  collide,
} satisfies Site;
