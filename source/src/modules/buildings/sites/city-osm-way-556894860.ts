import { MODE, SURF, at, pt2, shade, type City, type Door, type Model, type Edge, type MassSite, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TAN: Surf = { s: SURF.siding, c: shade(0xb09c80, 0.9) };
const SAGE: Surf = { s: SURF.siding, c: 0x87967a };
const CREAM: Surf = { s: SURF.plain, c: 0xe8e1cf };
const WHITE: Surf = { s: SURF.plain, c: 0xf0eee8 };
const BLOCK: Surf = { s: SURF.block_split, c: 0xb3a58c };
const CONC: Surf = { s: SURF.concrete, c: 0xb5b1a8 };
const ROOF: Surf = { s: SURF.shingle, c: 0x77736c };
const AC: Surf = { s: SURF.plain, c: 0xbdb9ae };
const GRILLE: Surf = { s: SURF.plain, c: 0x3e4144 };
const GRILLE_FAR: Surf = { s: SURF.plain, c: 0x7c7d7b };
const LAMP: Surf = { s: SURF.lamp, c: 0xd8ccb0 };
const FIELD: Surf = { s: SURF.siding, c: 0xb09c80 };

const slab = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, a, y, o0), at(e, b, y, o0), at(e, b, y, o1), at(e, a, y, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);
const flat = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const board = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.04) => (k.lod ? flat(k, e, a, b, y0, y1, d) : k.m.relief(e, a, b, y0, y1, d));

interface Recess { s0: number; s1: number; y: number; h: number; depth: number }
interface Light { id: number; win: Win }
interface Glazing { slide: Light; door: Light; win: Win }
const glazing = new WeakMap<Model, Glazing>();
const CELL = 4;

function takeBalconies(city: City, model: Model) {
  let like: Win | undefined;
  for (const d of model.detail ?? []) for (const w of d.walls) {
    like ??= w.fit?.panels.find((p) => p.win && p.win.w > 1.2)?.win;
    for (const b of w.fit?.balconies ?? []) if (b.kind === 'loggia' && !b.access) b.rail = 'none';
  }
  if (!like) return;
  const make = (w: number, h: number, sill: number, cols: number): Light => {
    const win: Win = { ...like, mode: MODE.punched, floorH: 3.1, w, h, sill, cols, rows: 1, trimBits: 0, group: 1, fit: 1 };
    return { id: city.addStyle(win), win };
  };
  glazing.set(model, { slide: make(1.3, 1.3, 0.8, 2), door: make(0.95, 2.05, 0.05, 1), win: like });
}

function foldPanes(k: MassSite) {
  const { f, idx } = k.m, box = k.mass.box, walls = k.detail.walls.filter((w) => w.fit?.balconies.length);
  const inside = (v: number) => {
    const q = v * 10;
    if (f[q + 9] < 1) return false;
    for (const w of walls) {
      const e = w.e, dx = f[q] - e.a[0], dz = f[q + 2] - e.a[1], o = dx * e.nx + dz * e.nz;
      if (o > -1 || o < -2 || f[q + 3] * e.nx + f[q + 5] * e.nz < 0.99) continue;
      const s = dx * e.tx + dz * e.tz, y = f[q + 1];
      if (w.fit!.balconies.some((b) => b.kind === 'loggia' && Math.abs(o + b.depth - 0.02) < 0.01 && s > b.s0 && s < b.s1 && y > b.y - 0.01 && y < b.y + b.h)) return true;
    }
    return false;
  };
  for (let i = k.m.ni - 3; i >= 0; i -= 3) {
    const q = idx[i] * 10;
    if (f[q] < box.minX - 12 || f[q] > box.maxX + 12 || f[q + 2] < box.minZ - 12 || f[q + 2] > box.maxZ + 12) break;
    if (inside(idx[i]) && inside(idx[i + 1]) && inside(idx[i + 2])) idx[i + 1] = idx[i + 2] = idx[i];
  }
}

function light(k: MassSite, e: Edge, L: Light, s: number, floor: number, cell: number, o: number) {
  const { w, h, sill, floorH } = L.win, m = k.m, a = s - w / 2, b = s + w / 2, y0 = floor + sill, y1 = y0 + h, c = 0.08;
  const row = Math.round((floor - k.mass.y0) / floorH);
  m.paint(WHITE);
  if (k.lod) flat(k, e, a - c, b + c, y0 - (sill > 0.5 ? c : 0), y1 + c, o);
  else {
    m.ebox(e, a - c, b + c, y1, y1 + c, o - 0.01, o + 0.04);
    m.ebox(e, a - c, a, y0, y1, o - 0.01, o + 0.04, 3); m.ebox(e, b, b + c, y0, y1, o - 0.01, o + 0.04, 3);
    if (sill > 0.5) m.ebox(e, a - c, b + c, y0 - c, y0, o - 0.01, o + 0.05);
  }
  m.paint(WHITE, L.id, CELL).wall(e, a, b, y0, y1, cell * CELL + (CELL - w) / 2, row * floorH + sill, o + 0.012);
}

function bars(k: MassSite, e: Edge, b: Recess, front: boolean) {
  const m = k.m.paint(WHITE), a = b.s0 + 0.03, z = b.s1 - 0.03, L = z - a, y = b.y, o = -0.08, mid = (a + z) / 2;
  if (k.lod) {
    flat(k, e, a, z, y + 0.9, y + 1.05, o);
    flat(k, e, a, z, y + 0.08, y + 0.15, o);
    const n = front ? 10 : 6;
    for (let i = 0; i < n; i++) { const t = a + (L * (i + 0.5)) / n; flat(k, e, t - 0.035, t + 0.035, y + 0.15, y + 0.9, o); }
    return;
  }
  m.ebox(e, a, z, y + 1.0, y + 1.06, o - 0.035, o + 0.035);
  flat(k, e, a, z, y + 0.88, y + 0.92, o);
  flat(k, e, a, z, y + 0.08, y + 0.13, o);
  for (const t of [a + 0.02, mid, z - 0.02]) {
    if (k.close) m.ebox(e, t - 0.03, t + 0.03, y, y + 1.0, o - 0.03, o + 0.03, 3);
    else flat(k, e, t - 0.03, t + 0.03, y, y + 1.0, o + 0.01);
  }
  const n = Math.round(L / 2 / (k.close ? 0.13 : front ? 0.17 : 0.26)), hw = k.close ? 0.014 : front ? 0.018 : 0.026;
  for (const p of [a, mid]) for (let i = 1; i < n; i++) { const t = p + (L / 2) * (i / n); flat(k, e, t - hw, t + hw, y + 0.13, y + 0.88, o); }
}

function slabEdge(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o0: number, o1: number) {
  if (k.lod === 0) { k.m.ebox(e, a, b, y0, y1, o0, o1); return; }
  k.m.wall(e, a, b, y0, y1, a, y0, o1);
}

function balcony(k: MassSite, w: Wall, b: Recess, all: Recess[], cell: number) {
  const { e } = w, m = k.m, front = e.nx < -0.7, d = b.depth - 0.035, W = b.s1 - b.s0, G = glazing.get(k.model);
  const door = k.doors.find((o) => o.main), low = b.y < k.mass.y0 + 1;
  const y = low && door ? Math.max(b.y, door.ground + door.rise) : b.y, floor = y - 0.05;
  m.paint(TAN).wall(e, b.s0, b.s1, b.y, b.y + b.h, b.s0, 0, -d);
  if (front || !k.lod) { m.paint(SAGE); cheek(k, e, b.s0 + 0.012, b.y, b.y + b.h, -d, -0.1, 1); cheek(k, e, b.s1 - 0.012, b.y, b.y + b.h, -d, -0.1, -1); }
  if (G && W > 3) {
    light(k, e, G.slide, b.s0 + 1.0, floor, cell, -d + 0.012);
    light(k, e, G.door, b.s1 - 0.85, floor, cell, -d + 0.012);
  }
  bars(k, e, { ...b, y }, front);
  const below = all.some((q) => Math.abs(q.s0 - b.s0) < 0.1 && q.y < b.y - 1 && q.y > b.y - 4);
  const above = all.some((q) => Math.abs(q.s0 - b.s0) < 0.1 && q.y > b.y + 1);
  m.paint(CREAM);
  if (below) slabEdge(k, e, b.s0, b.s1, b.y - 0.44, b.y + 0.03, -0.25, 0.05);
  if (low) {
    m.paint(CONC); slab(k, e, b.s0, b.s1, y + 0.02, -d, 0, 1);
    m.wall(e, b.s0, b.s1, b.y - 1, y + 0.02, 0, 0, 0.01);
  }
  if (!above) {
    const foot = Math.min(...all.filter((q) => Math.abs(q.s0 - b.s0) < 0.1).map((q) => q.y)) - 0.05, top = k.mass.y1;
    m.paint(CREAM);
    board(k, e, b.s0 - 0.11, b.s0, foot, top); board(k, e, b.s1, b.s1 + 0.11, foot, top);
    flat(k, e, b.s0, b.s1, b.y + b.h, top, 0.012);
  }
  if (k.lod === 0) {
    m.paint(CREAM); cheek(k, e, b.s0 + 0.02, y, b.y + b.h, -0.12, 0, 1); cheek(k, e, b.s1 - 0.02, y, b.y + b.h, -0.12, 0, -1);
    if (front || k.close) m.paint(LAMP).ebox(e, b.s0, b.s0 + 0.12, b.y + 1.85, b.y + 2.07, -0.75, -0.57);
  }
}

function cooler(k: MassSite, e: Edge, c: number, top: number, hw: number, front: boolean) {
  const m = k.m, lo = top - 0.44;
  if (k.lod) { m.paint(GRILLE_FAR); flat(k, e, c - hw, c + hw, lo, top, 0.04); return; }
  m.paint(AC).relief(e, c - hw, c + hw, lo, top, 0.07);
  const a = c - hw + 0.05, z = c + hw - 0.05, y0 = lo + 0.05, y1 = top - 0.05;
  m.paint(GRILLE); flat(k, e, a, z, y0, y1, 0.08);
  m.paint(AC);
  for (let q = 1; q < 3; q++) { const y = y0 + ((y1 - y0) * q) / 3; flat(k, e, a, z, y - 0.014, y + 0.014, 0.09); }
  const n = front || k.close ? 4 : 2;
  for (let q = 1; q < n; q++) { const s = a + ((z - a) * q) / n; flat(k, e, s - 0.014, s + 0.014, y0, y1, 0.09); }
}

function pickets(k: MassSite, e: Edge, s0: number, o0: number, y0: number, s1: number, o1: number, y1: number) {
  const m = k.m.paint(WHITE), L = Math.hypot(s1 - s0, o1 - o0);
  const P = (t: number, h: number): P3 => at(e, s0 + (s1 - s0) * t, y0 + (y1 - y0) * t + h, o0 + (o1 - o0) * t);
  if (k.lod) {
    const strip = (t0: number, h0: number, t1: number, h1: number) => m.faceTo([P(t0, h0), P(t1, h0), P(t1, h1), P(t0, h1)], e.nx, 0, e.nz);
    strip(0, 0.915, 1, 0.985);
    const n = Math.max(1, Math.round(L / 1.2));
    for (let i = 0; i <= n; i++) { const w = (i === 0 || i === n ? 0.045 : 0.02) / L; strip(i / n - w, i === 0 || i === n ? 0 : 0.12, i / n + w, 0.95); }
    return;
  }
  m.beam(P(0, 0.95), P(1, 0.95), 0.07);
  m.beam(P(0, 0.12), P(1, 0.12), 0.05);
  const n = Math.max(1, Math.round(L / (k.lod ? 1.2 : 0.2)));
  for (let i = 0; i <= n; i++) m.beam(P(i / n, i === 0 || i === n ? 0 : 0.12), P(i / n, 0.95), i === 0 || i === n ? 0.09 : 0.035);
}

const fieldOver = (o: Door) => o.wall.fit?.panels.find((p) => p.win && p.s0 < o.s && p.s1 > o.s && p.y0 > o.ground + 2);
const openingAt = (o: Door) => o.wall.fit?.portals.find((p) => p.s0 > o.s)?.s0 ?? o.s + 1.7;

function entry(o: Door) {
  const f = fieldOver(o), c = f ? (f.s0 + f.s1) / 2 : o.s + 0.3, x0 = f ? f.s0 : o.s - 0.85, x1 = openingAt(o);
  const y = o.ground + o.rise, a = x0 - 0.1, b = x1 - 0.1, len = Math.max(3.2, o.rise * 8), side = o.s + o.w / 2 + 0.12;
  return { e: o.wall.e, y, a, b, end: b + len, d: 1.4, side, c, x0, x1 };
}

function entryFrame(k: MassSite, o: Door) {
  const { e, y, side } = entry(o), m = k.m, a = o.s - o.w / 2, r = o.s + o.w / 2, z = side + 0.5, t = y + o.h, c = 0.12, F = 0.2, g = 0.12;
  const G = glazing.get(k.model);
  m.paint(WHITE);
  board(k, e, a - c, a, y, t + c, F); board(k, e, r, side, y, t + c, F); board(k, e, z, z + c, y, t + c, F);
  board(k, e, a, r, t, t + c, F); board(k, e, side, z, t, t + c, F);
  if (G) k.pane(e, side, z, y + 0.05, t, 0.1, G.win, MODE.punched);
  m.paint(WHITE);
  flat(k, e, side, z, y, y + 0.2, g);
  flat(k, e, a, r, y, y + 0.24, g);
  flat(k, e, a, r, y + 0.95, y + 1.05, g);
  flat(k, e, a, r, t - 0.1, t, g);
  flat(k, e, a, a + 0.11, y, t, g + 0.005); flat(k, e, r - 0.11, r, y, t, g + 0.005);
  if (!k.lod) m.paint(AC).relief(e, z + c + 0.1, z + c + 0.32, y + 1.05, y + 1.5, 0.07);
}

function entryWall(k: MassSite, o: Door) {
  const { e, y, side, x0, x1 } = entry(o), m = k.m, l = o.s - o.w / 2 - 0.08, rr = side + 0.58, hi = k.mass.y0 + 3.1, base = k.mass.y0 + 0.3;
  const patio = o.wall.fit?.balconies.filter((q) => q.s1 < o.s && q.y < k.mass.y0 + 1).reduce((t, q) => Math.max(t, q.s1), x0 - 0.3) ?? x0;
  const left = Math.min(x0, patio);
  m.paint(FIELD).wall(e, left, l, base, hi, left, 0, 0.02);
  m.wall(e, rr, x1, base, hi, rr, 0, 0.02);
  m.wall(e, l, rr, y + o.h + 0.08, hi, l, 0, 0.02);
  m.paint(CONC).wall(e, left, x1, o.ground - 0.6, base, left, 0, 0.025);
}

function pier(k: MassSite, o: Door) {
  const { e, x1 } = entry(o), top = o.wall.fit?.portals.find((p) => p.s0 > o.s)?.top;
  if (top === undefined) return;
  const a = x1 - 0.02, b = x1 + 1.05, g = o.ground - 0.6;
  k.m.paint(BLOCK);
  if (k.lod === 2 && !k.col) { k.m.wall(e, a, b, g, top, a, 0, 0.04); return; }
  k.m.ebox(e, a, b, g, top, -0.7, 0.04, 3);
}

function spout(k: MassSite, e: Edge, s: number, foot: number, over: number) {
  const m = k.m.paint(WHITE), top = k.mass.y1 - 0.45;
  if (k.lod) { flat(k, e, s - 0.05, s + 0.05, foot, top, 0.1); return; }
  m.ebox(e, s - 0.05, s + 0.05, foot, top - 0.3, 0.03, 0.12, 3);
  m.beam(at(e, s, top - 0.32, 0.075), at(e, s, top + 0.02, over - 0.05), 0.09);
}

function landing(k: MassSite, o: Door) {
  const { e, y, a, b, end, d } = entry(o), g = o.ground, m = k.m.paint(CONC);
  if (k.lod === 2 && !k.col) { m.wall(e, a, b, g - 0.8, y, a, g, d); return; }
  m.ebox(e, a, b, g - 0.8, y, 0, d, 1);
  m.faceTo([at(e, b, y, 0), at(e, end, g, 0), at(e, end, g, d), at(e, b, y, d)], 0, 1, 0);
  m.faceTo([at(e, b, g - 0.8, d), at(e, end, g - 0.8, d), at(e, end, g, d), at(e, b, y, d)], e.nx, 0, e.nz);
  if (k.col) m.faceTo([at(e, b, g - 0.8, 0), at(e, end, g - 0.8, 0), at(e, end, g, 0), at(e, b, y, 0)], -e.nx, 0, -e.nz);
}

function piers(k: MassSite) {
  const rows = (k.model.columns ?? []).filter((c) => c.mass === k.index && c.wall.e.nx < -0.7);
  if (!rows.length) return undefined;
  return { e: rows[0].wall.e, out: rows[0].out, at: rows.flatMap((c) => c.at).sort((p, q) => p - q) };
}

function knees(k: MassSite) {
  if (k.lod === 2 && !k.col) return;
  const row = piers(k), from = row && k.detail.walls.find((w) => w.e === row.e)?.fit?.portals[0]?.s0;
  if (!row || from === undefined || row.at.length < 3) return;
  const { e, out, at: s } = row;
  for (const [a, b] of [[from + 1.0, s[0]], [s[s.length - 2], s[s.length - 1]]]) {
    const [x, z] = pt2(e, (a + b) / 2, out), g = k.groundY(x, z);
    k.m.paint(BLOCK);
    if (k.lod && !k.col) { k.m.wall(e, a, b, g - 0.6, g + 0.8, a, g, out + 0.15); slab(k, e, a, b, g + 0.8, out - 0.15, out + 0.15, 1); }
    else k.m.ebox(e, a, b, g - 0.6, g + 0.8, out - 0.15, out + 0.15, 1);
  }
}

function hood(k: MassSite, o: Door) {
  if (k.lod === 2) return;
  const { e, y, c } = entry(o), m = k.m, hw = 1.15, t = y + o.h + 0.32, r = t + 0.72, d = 1.3;
  m.paint(CREAM);
  if (k.lod) { m.wall(e, c - hw, c + hw, t - 0.18, t, c, t, d); slab(k, e, c - hw, c + hw, t - 0.18, 0, d, -1); }
  else m.ebox(e, c - hw, c + hw, t - 0.18, t, 0, d);
  m.paint(SAGE).faceTo([at(e, c - hw, t, d), at(e, c + hw, t, d), at(e, c, r, d)], e.nx, 0, e.nz);
  for (const q of [-1, 1]) {
    const lo = c + q * (hw + 0.12);
    m.paint(ROOF).faceTo([at(e, lo, t - 0.04, 0), at(e, lo, t - 0.04, d + 0.12), at(e, c, r + 0.05, d + 0.12), at(e, c, r + 0.05, 0)], e.tx * q, 1, e.tz * q);
    m.paint(CREAM).faceTo([at(e, lo, t - 0.06, 0), at(e, lo, t - 0.06, d + 0.12), at(e, c, r + 0.03, d + 0.12), at(e, c, r + 0.03, 0)], -e.tx * q, -1, -e.tz * q);
    if (k.lod === 1) m.faceTo([at(e, lo, t - 0.15, d + 0.18), at(e, c, r - 0.07, d + 0.18), at(e, c, r + 0.07, d + 0.18), at(e, lo, t - 0.01, d + 0.18)], e.nx, 0, e.nz);
    if (k.lod === 0) {
      m.beam(at(e, lo, t - 0.08, d + 0.12), at(e, c, r, d + 0.12), 0.14);
    }
  }
}

function parking(k: MassSite) {
  const h = k.detail.hollows?.find((x) => x.kind === 'tuck_under');
  const west = k.detail.walls.find((w) => w.e.nx < -0.7)?.e, south = k.detail.walls.find((w) => w.e.nz > 0.7)?.e;
  if (!h || !west || !south) return;
  const pts = h.pieces.flatMap((p) => p.pts).map(([x, z]) => (x - west.a[0]) * west.tx + (z - west.a[1]) * west.tz);
  if (!pts.length) return;
  const s0 = Math.min(...pts), s1 = west.len, W = south.len;
  const P = (s: number, o: number, up = 0.08): P3 => { const [x, z] = pt2(west, s, o); return [x, k.groundY(x, z) + up, z]; };
  const grid = (a: number, b: number, o0: number, o1: number, step: number) => {
    const ns = Math.max(1, Math.ceil((b - a) / step)), no = Math.max(1, Math.ceil((o1 - o0) / step));
    for (let i = 0; i < ns; i++) for (let j = 0; j < no; j++) {
      const p = a + ((b - a) * i) / ns, q = a + ((b - a) * (i + 1)) / ns, u = o0 + ((o1 - o0) * j) / no, v = o0 + ((o1 - o0) * (j + 1)) / no;
      k.m.faceTo([P(p, u), P(q, u), P(q, v), P(p, v)], 0, 1, 0);
    }
  };
  k.m.paint({ s: SURF.concrete, c: k.lod === 2 ? 0x55575a : 0x9d9a93 });
  const step = k.lod === 0 ? 3 : k.lod === 1 ? 7 : 12;
  grid(s0, s1, -W, 0, step);
  const row = piers(k);
  if (!row || row.at.length < 3) return;
  const at4 = [s0 + 1.0, ...row.at];
  if (k.lod === 2) return;
  grid(at4[1], at4[2], 0, 4.5, k.lod ? 7 : 2);
  grid(s1, s1 + 5, -W + 0.5, -0.5, k.lod ? 7 : 2.5);
  if (k.lod) return;
  k.m.paint({ s: SURF.plain, c: 0xe4e2da });
  for (let i = 0; i < at4.length - 1; i++) {
    const c = (at4[i] + at4[i + 1]) / 2;
    for (const [u, v] of [[-W + 1, -W + 6], [-6, -1]]) k.m.faceTo([P(c - 0.06, u, 0.11), P(c + 0.06, u, 0.11), P(c + 0.06, v, 0.11), P(c - 0.06, v, 0.11)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/556894860',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'main', noSteps: true, noLamp: true });
    takeBalconies(city, model);
    for (const d of model.detail ?? []) for (const h of d.hollows ?? []) if (h.kind === 'tuck_under') h.road ??= 'site';
  },
  draw(k) {
    const m = k.m, door = k.doors.find((o) => o.main);
    if (k.lod < 2) {
      foldPanes(k);
      D.eaves(k, D.outerWalls(k), { fascia: 0.26, frieze: 0.18, color: CREAM, soffit: 0xd8d0bc });
      D.surround(k, D.windows(k, D.wallsFacing(k, 'W')), { casing: { width: 0.08, color: WHITE }, sill: { kind: 'wood', color: WHITE }, head: false });
    }
    knees(k);
    parking(k);
    if (door) {
      landing(k, door); hood(k, door); pier(k, door);
      if (k.lod < 2) {
        const { e, y, a, b, end, d } = entry(door), r = d - 0.06;
        entryWall(k, door);
        entryFrame(k, door);
        pickets(k, e, a + 0.06, r, y, b, r, y);
        pickets(k, e, b, r, y, end, r, door.ground);
        pickets(k, e, b + 1.5, 0.12, y - door.rise * (1.5 / (end - b)), end, 0.12, door.ground);
      }
    }
    if (k.lod === 2) return;
    for (const w of k.detail.walls) {
      const e = w.e, front = e.nx < -0.7;
      const all = (w.fit?.balconies ?? []).filter((b) => b.kind === 'loggia' && !b.access);
      for (const b of all) balcony(k, w, b, all, Math.round(b.s0 / CELL));
      const strips = (w.fit?.panels ?? []).filter((p) => p.win && p.y0 > k.mass.y0 + 2);
      for (const p of strips) {
        const win = p.win!, over = !!door && door.wall === w && p.s0 < door.s && p.s1 > door.s;
        m.paint(CREAM);
        if (!over) {
          for (let j = 0; j <= p.n; j++) {
            const s = p.a + p.bw * j, hw = j === 0 || j === p.n ? 0.06 : 0.1;
            board(k, e, s - hw, s + hw, p.y0, p.y1);
          }
        } else {
          spout(k, e, p.s1 + 0.22, k.mass.y0 + 0.3, 0.5);
          spout(k, e, p.s0 - 0.14, p.y0, 0.5);
        }
        if (over) continue;
        for (let j = 0; j < p.n; j++) for (let i = 0; i < p.rows; i++) {
          cooler(k, e, p.a + p.bw * (j + 0.5), p.base + i * win.floorH + win.sill - 0.2, Math.min(0.55, p.bw / 2 - 0.25), front);
        }
      }
    }
  },
  collide(k) {
    knees(k);
    const door = k.doors.find((o) => o.main);
    if (door) { landing(k, door); pier(k, door); }
  },
} satisfies Site;
