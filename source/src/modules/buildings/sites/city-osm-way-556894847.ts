
import { MODE, SURF, TRIM, at, edgeAB, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const FRAME = paint(0x2c2927);
const RAIL = paint(0xd2cbbd);
const TIMBER = paint(0x6e5440, SURF.wood);
const DECK = paint(0x8a7560, SURF.wood);
const TAN = paint(0xa08a6c);
const TAUPE = paint(0x9a8670);
const CASING = paint(0xa89580);
const DARKGLASS = paint(0x3a444a, SURF.glass);
const LAMP = paint(0xffc98a, SURF.lamp);
const CONC = paint(0xb0a898, SURF.concrete);
const GRAVEL = paint(0xc4bcae, SURF.gravel);
const BLOCK = paint(0xa89a86, SURF.block);
const SOFFIT = paint(0xbfb6a4);
const ASIDE: boolean = false;
const HALF = ASIDE ? 0.95 : 1.1;
const SHIFT = ASIDE ? -0.36 : 0;
const PIER = ASIDE ? 0.42 : 0.3;
const LAND = 1.0, TREAD = 0.3, RUN = ASIDE ? 1.05 : 1.1, CHEEK = 0.24;
const PLINTH = 0.3, LOGGIA = 1.6, JOG = 0.45, LIP = 0.12;

const dim = (s: Surf, k: number): Surf => ({ s: s.s, c: shade(s.c, k) });
const front = (m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) => m.wall(e, s0, s1, y0, y1, s0, y0, o);
const flat = (m: MeshBuf, e: Edge, s0: number, s1: number, y: number, o0: number, o1: number, up: number) =>
  m.faceTo([at(e, s0, y, o0), at(e, s1, y, o0), at(e, s1, y, o1), at(e, s0, y, o1)], 0, up, 0);
const cheek = (m: MeshBuf, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, k: number) =>
  m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * k, 0, e.tz * k);

function strip(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, d: number) {
  const m = k.m;
  front(m, e, s0, s1, y0, y1, o + d);
  if (k.lod) return;
  if (s1 - s0 > y1 - y0) { flat(m, e, s0, s1, y1, o, o + d, 1); flat(m, e, s0, s1, y0, o, o + d, -1); }
  else { cheek(m, e, s0, y0, y1, o, o + d, -1); cheek(m, e, s1, y0, y1, o, o + d, 1); }
}

function boards(m: MeshBuf, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, c: number) {
  if (s1 - s0 < 0.02 || y1 - y0 < 0.02) return;
  m.paint(paint(c, SURF.siding));
  const v = (s: number, y: number) => m.v(...at(e, s, y, o), e.nx, 0, e.nz, y, s * 0.8);
  m.q(v(s0, y0), v(s1, y0), v(s1, y1), v(s0, y1));
}

function pane(k: MassSite, win: Win, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (s1 - s0 < 0.15 || y1 - y0 < 0.15) return;
  k.pane(e, s0, s1, y0, y1, o, win, MODE.punched, FRAME);
}

type Fit = NonNullable<Wall['fit']>;
type Panel = Fit['panels'][number];
interface Seg { kind: 'stair' | 'balc' | 'cols' | 'slot' | 'wall'; s0: number; s1: number; o: number; surf: Surf; brick: boolean; p?: Panel; door?: Door; face: Edge }
interface Face { w: Wall; segs: Seg[]; brick: Surf; walk: number; main: boolean }
const faces = new WeakMap<Wall, Face>();
const isStair = (o: Door) => o.kind === 'flush' && o.rise > 0.5 && o.src.kind !== 'service';

function findWalk(city: City, e: Edge, s: number) {
  for (let d = 2.5; d <= 9; d += 0.2) {
    const hit = city.geo.roadsNear(...pt2(e, s, d), 4).find((h) => h.dist < h.road.width / 2);
    if (hit) return hit.road.kind === 'footway' ? d + 0.15 : 0;
  }
  return 0;
}

function read(city: City, w: Wall, doors: Door[]): Face | undefined {
  const fit = w.fit, e = w.e;
  if (!fit || !doors.length) return;
  const segs: Seg[] = [];
  const add = (g: Omit<Seg, 'face'>) => segs.push({ ...g, face: g.o ? edgeAB(pt2(e, 0, g.o), pt2(e, e.len, g.o)) : e });
  for (const p of fit.panels) {
    const door = doors.find((o) => o.s > p.s0 && o.s < p.s1), brick = !!p.src.material?.startsWith('brick');
    const cols = !!p.win && !!(p.win.trimBits & TRIM.spandrel);
    if (cols && p.win) p.id = city.addStyle({ ...p.win, trimBits: 0 });
    add({ kind: door ? 'stair' : cols ? (brick ? 'slot' : 'cols') : 'wall', s0: p.s0, s1: p.s1, o: p.depth, surf: p.wall, brick, p, door });
  }
  for (const b of fit.balconies) {
    if (segs.some((g) => g.kind === 'balc' && Math.abs(g.s0 - b.s0) < 0.05)) continue;
    add({ kind: 'balc', s0: b.s0, s1: b.s1, o: Math.min(0, LOGGIA - b.depth), surf: w.style.wall, brick: false });
  }
  segs.sort((a, b) => a.s0 - b.s0);
  segs.forEach((g, i) => { if (i) g.s0 = segs[i - 1].s1; else g.s0 = 0; if (i === segs.length - 1) g.s1 = e.len; });
  const brick = segs.find((g) => g.brick)?.surf ?? paint(0x9a5f45, SURF.brick);
  return { w, segs, brick, walk: findWalk(city, e, doors[0].s), main: doors.some((o) => o.main) };
}

function moveLamp(m: MeshBuf, o: Door, to: number) {
  const e = o.wall.e, s = o.s + o.w / 2 + 0.45, y = o.ground + o.rise + 1.8;
  for (let i = 0; i < m.nv; i++) {
    const j = i * 10, h = m.f[j + 1];
    if (h < y - 0.01 || h > y + 0.37) continue;
    const dx = m.f[j] - e.a[0], dz = m.f[j + 2] - e.a[1], u = dx * e.tx + dz * e.tz, d = dx * e.nx + dz * e.nz;
    if (Math.abs(u - s) > 0.11 || d < -0.01 || d > 0.26) continue;
    const q = at(e, o.s - SHIFT + (u - s) * 0.8, to + (h - y) * 0.75, d + 0.1);
    m.f[j] = q[0]; m.f[j + 1] = q[1]; m.f[j + 2] = q[2];
  }
}

function bay(k: MassSite, F: Face, g: Seg) {
  const { m, lod } = k, e = F.w.e, o = g.door!, win = { ...o.wall.style.win, frame: FRAME.c };
  const c = o.s - SHIFT, y = o.ground + o.rise, top = k.mass.y1 - 0.1, a = c - HALF, b = c + HALF;
  const da = o.s - o.w / 2 - 0.06, db = o.s + o.w / 2 + 0.06, head = y + o.h + 0.06, foot = k.mass.foot - 1;
  if (lod === 2) { m.paint(DARKGLASS); front(m, e, g.s0, g.s1, foot, k.mass.y1, 0); return; }
  m.paint(F.brick, 0, k.gr); front(m, e, g.s0, g.s1, foot, k.mass.y1, 0);
  const gl = 0.03, f = 0.2;
  const t0 = head + 0.08, t1 = t0 + 0.7, u0 = t1 + 0.28, u2 = top - 0.72, u1 = u2 - 0.26;
  if (!lod) moveLamp(m, o, t1 + 0.02);
  m.paint(FRAME); front(m, e, a, b, y, top, 0.015);
  pane(k, win, e, a + 0.06, b - 0.06, y + 0.04, head, gl);
  for (const [lo, hi] of [[t0, t1], [u0, u1], [u2, top - 0.08]]) pane(k, win, e, a + 0.06, b - 0.06, lo, hi, gl);
  m.paint(FRAME);
  const lo = ASIDE ? t0 : u0;
  for (const q of ASIDE ? [db] : [c - HALF / 2 - 0.03, c + HALF / 2 - 0.03]) {
    if (lod) front(m, e, q, q + 0.06, lo, top, 0.05);
    else strip(k, e, q, q + 0.06, lo, top, 0, 0.09);
  }
  if (lod) return;
  if (ASIDE) {
    const mid = u0 + (u1 - u0) * 0.4;
    strip(k, e, a, b, mid, mid + 0.05, 0, 0.08);
    strip(k, e, db - 0.06, db + 0.04, y, head, 0, 0.12);
  }
  strip(k, e, a, b, head, t0, 0, 0.19);
  strip(k, e, a, b, t1, u0, 0, 0.1); strip(k, e, a, b, u1, u2, 0, 0.1); strip(k, e, a, b, top - 0.08, top, 0, 0.1);
  strip(k, e, a, a + 0.06, y, top, 0, 0.12); strip(k, e, b - 0.06, b, y, top, 0, 0.12);
  m.paint(F.brick, 0, k.gr);
  m.relief(e, g.s0, a, foot, k.mass.y1, f); m.relief(e, b, g.s1, foot, k.mass.y1, f);
}

function board(m: MeshBuf, e: Edge, s: number, t: number, o0: number, y0: number, o1: number, y1: number, h: number, under = true) {
  const side = (q: number): P3[] => [at(e, q, y0, o0), at(e, q, y1, o1), at(e, q, y1 + h, o1), at(e, q, y0 + h, o0)];
  const A = side(s - t), B = side(s + t);
  m.faceTo(A, -e.tx, 0, -e.tz); m.faceTo(B, e.tx, 0, e.tz);
  m.faceTo([A[3], A[2], B[2], B[3]], 0, 1, 0);
  if (under) m.faceTo([A[0], A[1], B[1], B[0]], 0, -1, 0);
}

function path(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number) {
  if (o1 - o0 < 0.2) return;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  const n = Math.max(1, Math.ceil((o1 - o0) / 2));
  k.m.paint(dim(CONC, 0.92));
  for (let i = 0; i < n; i++) {
    const p = o0 + ((o1 - o0) * i) / n, q = o0 + ((o1 - o0) * (i + 1)) / n;
    k.m.faceTo([P(s0, p), P(s1, p), P(s1, q), P(s0, q)], 0, 1, 0);
  }
}

function stair(k: MassSite, F: Face, o: Door) {
  const { m, lod } = k, e = o.wall.e, c = o.s - SHIFT, top = o.ground + o.rise + 0.01, a = c - RUN, b = c + RUN;
  if (lod === 2 && !k.col) return;
  const ground = Math.min(o.ground, k.groundY(...pt2(e, c, 3))), n = Math.max(2, Math.ceil((top - ground) / 0.18)), r = (top - ground) / n;
  const split = ASIDE && n > 3 ? Math.floor(n / 2) : 0;
  const full = LAND + (n - 1) * TREAD + (split ? 0.9 - TREAD : 0) + 0.15, fit = F.walk ? Math.max(0.7, Math.min(1, (F.walk + 0.1) / full)) : 1, land = LAND * fit;
  const treads: [number, number, number][] = [[0, land, top]];
  const line: [number, number][] = [[0, top + 0.12], [land, top + 0.12]];
  let q = land;
  for (let i = 1; i < n; i++) {
    const y = top - i * r, len = (i === split ? 0.9 : TREAD) * fit;
    if (i === split) line.push([q, y + 0.2], [q + len, y + 0.2]);
    treads.push([q, q + len, y]); q += len;
  }
  const end = q + 0.15, lo = ground + 0.4, foot = ground - 0.6, o1 = end - 0.1;
  line.push([end, lo]);
  m.paint(CONC);
  if (k.col || lod) {
    const ramp: [number, number][] = [[0, top], [land, top]];
    if (split) { const [p0, p1, y] = treads[split]; ramp.push([p0, y], [p1, y]); }
    ramp.push([q + TREAD * fit, ground]);
    for (let i = 1; i < ramp.length; i++) {
      const [p0, y0] = ramp[i - 1], [p1, y1] = ramp[i];
      m.faceTo([at(e, a, y0, p0), at(e, b, y0, p0), at(e, b, y1, p1), at(e, a, y1, p1)], 0, 1, 0);
    }
  } else {
    treads.forEach(([p0, p1, y], i) => {
      m.paint(CONC); flat(m, e, a, b, y, p0, p1, 1);
      m.paint(dim(CONC, 0.88)); front(m, e, a, b, i < n - 1 ? y - r : foot, y, p1);
    });
  }
  const yAt = (d: number) => {
    for (let i = 1; i < line.length; i++) {
      const [p0, y0] = line[i - 1], [p1, y1] = line[i];
      if (d <= p1) return y0 + ((y1 - y0) * (d - p0)) / (p1 - p0);
    }
    return lo;
  };
  if (F.walk && !k.col) path(k, e, a, b, q - 0.1, F.walk);
  for (const sg of [-1, 1]) {
    const c0 = sg < 0 ? a - CHEEK : b, c1 = c0 + CHEEK, s = (c0 + c1) / 2;
    for (let i = 1; i < line.length; i++) {
      const [p0, y0] = line[i - 1], [p1, y1] = line[i];
      const r0 = Math.max(p0, 0.2), r1 = Math.min(p1, o1), h0 = yAt(r0), h1 = yAt(r1);
      if (k.col) { m.faceTo([at(e, s, y0 - 0.1, p0), at(e, s, y1 - 0.1, p1), at(e, s, y1 + 0.8, p1), at(e, s, y0 + 0.8, p0)], e.tx, 0, e.tz); continue; }
      m.paint(F.brick);
      for (const [x, d] of [[c0, -1], [c1, 1]]) m.faceTo([at(e, x, foot, p0), at(e, x, foot, p1), at(e, x, y1, p1), at(e, x, y0, p0)], e.tx * d, 0, e.tz * d);
      m.faceTo([at(e, c0, y0, p0), at(e, c1, y0, p0), at(e, c1, y1, p1), at(e, c0, y1, p1)], e.nx * 0.3, 1, e.nz * 0.3);
      m.paint(RAIL);
      board(m, e, s, 0.025, r0, h0 + 0.6, r1, h1 + 0.6, 0.14, !lod);
      if (lod) continue;
      board(m, e, s, 0.06, r0, h0 + 0.74, r1, h1 + 0.74, 0.04, false);
      board(m, e, s, 0.02, r0, h0 + 0.1, r1, h1 + 0.1, 0.05, false);
    }
    if (k.col) continue;
    m.paint(F.brick); front(m, e, c0, c1, foot, lo, end);
    if (lod) continue;
    m.paint(RAIL);
    for (let d = 0.3; d < o1 - 0.08; d += F.main ? 0.16 : 0.22) for (const t of [-1, 1]) cheek(m, e, s + t * 0.012, yAt(d) + 0.12, yAt(d) + 0.62, d, d + 0.03, t);
    m.ebox(e, s - 0.045, s + 0.045, yAt(o1), yAt(o1) + 0.8, o1 - 0.05, o1 + 0.04, 1);
  }
}

function lantern(k: MassSite, e: Edge, s: number, y: number, o: number) {
  k.m.paint(FRAME); front(k.m, e, s - 0.08, s + 0.08, y - 0.04, y + 0.3, o + 0.01);
  k.m.paint(LAMP); front(k.m, e, s - 0.05, s + 0.05, y, y + 0.2, o + 0.02);
}

function patio(k: MassSite, F: Face, i: number) {
  const g = F.segs[i], L = F.segs[i - 1], R = F.segs[i + 1];
  const side = L?.kind === 'stair' ? -1 : R?.kind === 'stair' ? 1 : 0;
  const dir = side || ((g.s0 + g.s1) / 2 < F.w.e.len / 2 ? -1 : 1);
  const reach = side ? HALF + PIER - RUN - CHEEK : 0;
  const g0 = dir < 0 ? g.s0 - reach : g.s0 + 1.15, g1 = dir < 0 ? g.s1 - 1.15 : g.s1 + reach;
  const gy = k.groundY(...pt2(F.w.e, (g0 + g1) / 2, 1));
  return { side, dir, g0, g1, gy, out: 1.15, r0: dir < 0 ? g1 - 0.22 : g0 };
}

function patioWalls(k: MassSite, F: Face, i: number) {
  const m = k.m, e = F.w.e, g = F.segs[i], P = patio(k, F, i);
  m.paint(F.brick);
  if (k.col) { m.ebox(e, P.g0, P.g1, P.gy - 0.6, P.gy + 0.95, 0, P.out, 1); return; }
  if (k.lod) { front(m, e, P.g0, P.g1, P.gy - 0.4, P.gy + 0.95, P.out); flat(m, e, P.g0, P.g1, P.gy + 0.95, P.out - 0.22, P.out, 1); return; }
  m.ebox(e, P.g0, P.g1, P.gy - 0.6, P.gy + 0.95, P.out - 0.22, P.out, 1);
  m.ebox(e, P.r0, P.r0 + 0.22, P.gy - 0.6, P.gy + 0.95, g.o, P.out - 0.22, 1);
  if (P.side && g.o < -0.05) { const s = P.side < 0 ? g.s0 : g.s1 - 0.22; m.ebox(e, s, s + 0.22, P.gy - 0.6, P.gy + 0.95, g.o, 0.2, 1); }
}

function stack(k: MassSite, F: Face, i: number) {
  const { m, lod } = k, e = F.w.e, g = F.segs[i], { s0, s1, o } = g, y0 = k.mass.y0, top = k.mass.y1;
  const st = F.w.style, fh = (top - y0) / 3, wallC = st.wall.c, bk = o - LOGGIA, ceil = top - LIP;
  if (lod === 2) {
    m.paint(paint(shade(wallC, 0.42))); front(m, e, s0, s1, k.mass.foot - 1, top, 0);
    m.paint(dim(RAIL, 0.85));
    for (const f of [1, 2]) front(m, e, s0, s1, y0 + f * fh - 0.1, y0 + f * fh + 0.7, 0.12);
    return;
  }
  const P = patio(k, F, i), floor = Math.max(P.gy + 0.05, Math.min(y0, P.gy + 0.25));
  for (const [n, s, d] of [[F.segs[i - 1], s0, 1], [F.segs[i + 1], s1, -1]] as const) {
    const brick = !!n?.brick;
    m.paint(brick ? dim(F.brick, 0.9) : paint(shade(wallC, 0.8)));
    cheek(m, e, s, floor - 0.6, top, bk, Math.max(o, n?.o ?? 0), d);
  }
  m.paint(dim(SOFFIT, 0.85)); flat(m, e, s0, s1, ceil, bk, 0, -1);
  m.paint(SOFFIT); front(m, e, s0, s1, ceil, top, 0);
  const c = (s0 + s1) / 2, dw = Math.min(0.9, (s1 - s0 - 0.6) / 2), inner = shade(wallC, 0.84);
  if (lod) { m.paint(paint(inner)); front(m, e, s0, s1, floor - 0.6, ceil, bk); }
  else {
    boards(m, e, s0, c - dw, floor - 0.6, ceil, bk, inner); boards(m, e, c + dw, s1, floor - 0.6, ceil, bk, inner);
  }
  let below = floor - 0.6;
  for (let f = 0; f < 3; f++) {
    const y = f ? y0 + f * fh : floor, head = f < 2 ? y0 + (f + 1) * fh - 0.24 : ceil, dh = Math.min(2.05, head - y - 0.2);
    if (!lod) boards(m, e, c - dw, c + dw, below, y + 0.02, bk, inner);
    below = y + dh;
    if (f || lod) k.pane(e, c - dw, c + dw, y + 0.02, y + dh, bk + 0.02, st.win);
    else {
      const p = P.dir > 0 ? c : c - dw, q = p + dw;
      pane(k, st.win, e, P.dir > 0 ? c - dw : c, P.dir > 0 ? c : c + dw, y + 0.02, y + dh, bk + 0.02);
      pane(k, { ...st.win, frame: TAN.c }, e, p, q, y + 0.02, y + dh, bk + 0.02);
      m.paint(TAN);
      front(m, e, p, p + 0.14, y, y + dh, bk + 0.04); front(m, e, q - 0.14, q, y, y + dh, bk + 0.04);
      front(m, e, p + 0.14, q - 0.14, y, y + 0.3, bk + 0.04); front(m, e, p + 0.14, q - 0.14, y + dh - 0.14, y + dh, bk + 0.04);
    }
    if (!lod && (F.main || !f)) lantern(k, e, P.dir > 0 ? c + dw + 0.35 : c - dw - 0.35, y + 1.65, bk);
    if (!f) continue;
    m.paint(DECK); flat(m, e, s0, s1, y, bk, o, 1);
    m.paint(dim(TIMBER, 0.8)); flat(m, e, s0, s1, y - 0.24, bk, o, -1);
    m.paint(RAIL);
    if (lod) { front(m, e, s0, s1, y - 0.24, y + 0.02, o); front(m, e, s0, s1, y + 0.8, y + 1.02, o - 0.05); continue; }
    strip(k, e, s0, s1, y - 0.24, y + 0.02, o - 0.04, 0.06);
    strip(k, e, s0, s1, y + 0.82, y + 1.0, o - 0.1, 0.05);
    front(m, e, s0, s1, y + 0.14, y + 0.2, o - 0.06);
    const n = Math.round((s1 - s0) / (F.main ? 0.17 : 0.24));
    for (let j = 1; j < n; j++) { const s = s0 + ((s1 - s0) * j) / n; front(m, e, s - 0.018, s + 0.018, y + 0.2, y + 0.82, o - 0.07); }
    if (F.main && k.close) {
      m.paint(dim(TIMBER, 0.95));
      for (let s = s0 + 0.4; s < s1 - 0.2; s += 0.5) { cheek(m, e, s, y - 0.4, y - 0.24, bk, o - 0.04, -1); cheek(m, e, s + 0.05, y - 0.4, y - 0.24, bk, o - 0.04, 1); flat(m, e, s, s + 0.05, y - 0.4, bk, o - 0.04, -1); }
    }
  }
  if (!lod) boards(m, e, c - dw, c + dw, below, ceil, bk, inner);
  m.paint(CONC); flat(m, e, s0, s1, floor, bk, P.out - 0.1, 1);
  if (!lod) front(m, e, s0, s1, floor - 0.5, floor, P.out - 0.1);
  patioWalls(k, F, i);
  if (F.walk && !lod) { if (P.dir < 0) path(k, e, P.g1, s1 - 0.1, P.out - 0.15, F.walk); else path(k, e, s0 + 0.1, P.g0, P.out - 0.15, F.walk); }
}

function cladding(k: MassSite, g: Seg) {
  const { m } = k, p = g.p!, f = g.face, top = k.mass.y1, foot = k.mass.foot - 1;
  m.paint(g.surf, 0, k.gr);
  if (!p.win || !p.id) { front(m, f, g.s0, g.s1, foot, top, 0); return; }
  const a = Math.max(g.s0, p.a), b = Math.min(g.s1, p.a + p.n * p.bw), hi = Math.min(top, p.base + p.rows * p.win.floorH);
  front(m, f, g.s0, g.s1, foot, p.base, 0);
  if (a - g.s0 > 0.005) front(m, f, g.s0, a, p.base, hi, 0);
  if (g.s1 - b > 0.005) front(m, f, b, g.s1, p.base, hi, 0);
  if (top - hi > 0.005) front(m, f, g.s0, g.s1, hi, top, 0);
  m.paint(g.surf, p.id, p.bw).wall(f, a, b, p.base, hi, a - p.a + p.bw * (p.index % 20), 0);
}

function columns(k: MassSite, F: Face, g: Seg) {
  const { m, lod } = k, p = g.p!, win = p.win!, f = g.face, y0 = k.mass.y0, top = k.mass.y1, foot = k.mass.foot - 1;
  const plinth = y0 + PLINTH, lo = plinth + 0.1, t = 0.13, hi = Math.min(top, p.base + p.rows * win.floorH);
  if (lod === 2) {
    m.paint(g.surf); front(m, f, g.s0, g.s1, foot, top, 0);
    for (let i = 0; i < p.n; i++) {
      const c = p.a + p.bw * (i + 0.5), a = c - win.w / 2 - t, b = c + win.w / 2 + t;
      m.paint(TAUPE, p.id, p.bw).wall(f, a, b, p.base, hi, a - p.a, 0, 0.12);
    }
    return;
  }
  m.paint(dim(CONC, 0.85), 0, k.gr); front(m, f, g.s0, g.s1, foot, plinth, 0);
  m.paint(F.brick); strip(k, f, g.s0, g.s1, plinth, lo, 0, 0.06);
  let s = g.s0;
  for (let i = 0; i < p.n; i++) {
    const c = p.a + p.bw * (i + 0.5), a = c - win.w / 2, b = c + win.w / 2;
    m.paint(g.surf); front(m, f, s, a, lo, top, 0);
    s = b;
    front(m.paint(TAUPE), f, a, b, lo, p.base + win.sill, 0);
    m.paint(TAUPE, p.id, p.bw).wall(f, a, b, p.base + win.sill, hi, a - p.a + p.bw * (p.index % 20), win.sill);
    if (top - hi > 0.005) front(m.paint(TAUPE), f, a, b, hi, top, 0);
    if (lod) continue;
    let y = lo;
    for (let r = 0; r <= p.rows; r++) {
      const sill = p.base + r * win.floorH + win.sill, h = r < p.rows ? sill : top;
      if (h - y > 0.1) {
        boards(m, f, a, b, y, h, 0.012, shade(TAUPE.c, 0.94));
        m.paint(CASING);
        if (r < p.rows) strip(k, f, a, b, h - 0.12, h, 0, 0.05);
        if (r > 0) strip(k, f, a, b, y, y + 0.12, 0, 0.05);
        if (k.close) { m.paint(dim(TAUPE, 0.72)); for (let x = a + 0.15; x < b - 0.1; x += 0.15) front(m, f, x, x + 0.018, y + 0.12, h - (r < p.rows ? 0.12 : 0), 0.02); }
        if (F.main && r === 1) { m.paint(paint(0xb8b4ac, SURF.louver)); front(m, f, c - 0.17, c + 0.17, y + 0.4, y + 0.6, 0.03); }
      }
      y = sill + win.h;
    }
    m.paint(CASING);
    strip(k, f, a - t, a, lo, top, 0, 0.06); strip(k, f, b, b + t, lo, top, 0, 0.06);
  }
  m.paint(g.surf); front(m, f, s, g.s1, lo, top, 0);
}

function slot(k: MassSite, g: Seg) {
  const { m, lod } = k, f = g.face, win = g.p!.win!, y0 = k.mass.y0, top = k.mass.y1, foot = k.mass.foot - 1;
  const c = (g.s0 + g.s1) / 2, a = c - 0.4, b = c + 0.4, lo = y0 + 0.6, hi = top - 0.4, fh = (hi - lo) / 3;
  m.paint(g.surf, 0, k.gr); front(m, f, g.s0, g.s1, foot, top, 0);
  m.paint(FRAME); front(m, f, a, b, lo, hi, lod === 2 ? 0.12 : 0.015);
  if (lod === 2) return;
  for (let i = 0; i < 3; i++) pane(k, win, f, a + 0.06, b - 0.06, lo + i * fh + 0.08, lo + (i + 1) * fh - 0.08, 0.03);
  if (!lod) { m.paint(LAMP); front(m, f, b + 0.1, b + 0.26, lo + fh - 0.08, lo + fh + 0.08, 0.03); }
}

function bedOf(k: MassSite, F: Face, i: number): [number, number, number, number] | undefined {
  const g = F.segs[i], L = F.w.e.len;
  if (g.kind !== 'cols') return;
  const left = F.segs[i - 1]?.kind === 'wall' && i === 1, right = F.segs[i + 1]?.kind === 'wall' && i === F.segs.length - 2;
  if (!left && !right) return;
  const b0 = left ? 0 : g.s0 + 0.25, b1 = left ? g.s1 - 0.25 : L;
  return [b0, b1, k.groundY(...pt2(F.w.e, (b0 + b1) / 2, 1.5)), F.main ? 1.5 : 1.2];
}

function bed(k: MassSite, F: Face, i: number) {
  const B = bedOf(k, F, i);
  if (!B) return;
  const [b0, b1, gy, out] = B, m = k.m, e = F.w.e;
  if (k.col) { m.ebox(e, b0, b1, gy - 0.6, gy + 0.5, 0, out, 1); return; }
  m.paint(BLOCK);
  if (k.lod) front(m, e, b0, b1, gy - 0.5, gy + 0.5, out);
  else {
    m.ebox(e, b0, b1, gy - 0.6, gy + 0.5, out - 0.25, out, 1);
    m.ebox(e, b0, b0 + 0.25, gy - 0.6, gy + 0.5, -0.3, out - 0.25, 1); m.ebox(e, b1 - 0.25, b1, gy - 0.6, gy + 0.5, -0.3, out - 0.25, 1);
  }
  m.paint(GRAVEL); flat(m, e, b0, b1, gy + 0.45, -0.3, out - 0.2, 1);
}

function jog(k: MassSite, F: Face, s0: number, s1: number) {
  const { m, lod } = k, e = F.w.e, R = k.detail.roof, y = k.mass.y1;
  const other = k.detail.walls.find((w) => w.e.nx * e.nx + w.e.nz * e.nz < -0.9);
  const span = other ? Math.abs((other.e.a[0] - e.a[0]) * e.nx + (other.e.a[1] - e.a[1]) * e.nz) : 16;
  const pitch = (R.top - R.eave) / (span / 2), over = lod === 2 ? 0 : k.detail.style.overhang || 0.4;
  const a = s0 - 0.15, b = s1 + 0.15, o0 = -0.2, o1 = over + JOG, Y = (o: number) => y - o * pitch + 0.03, th = 0.2;
  m.paint(k.detail.style.roof);
  m.faceTo([at(e, a, Y(o0), o0), at(e, b, Y(o0), o0), at(e, b, Y(o1), o1), at(e, a, Y(o1), o1)], 0, 1, 0);
  if (lod === 2) return;
  const u = Y(o1) - th;
  m.paint(SOFFIT); flat(m, e, a, b, u, 0, o1, -1);
  m.paint(k.detail.style.trim); front(m, e, a, b, u, Y(o1), o1);
  for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([at(e, s, u, 0), at(e, s, u, o1), at(e, s, Y(o1), o1), at(e, s, Y(0), 0)], e.tx * d, 0, e.tz * d);
  if (!lod) { m.paint(k.detail.style.trim); front(m, e, s0, s1, u, y, 0.005); }
}

function drawFace(k: MassSite, F: Face) {
  const { m, lod } = k, e = F.w.e, top = k.mass.y1, foot = k.mass.foot - 1;
  F.segs.forEach((g, i) => {
    if (g.kind === 'stair') { bay(k, F, g); stair(k, F, g.door!); }
    else if (g.kind === 'balc') stack(k, F, i);
    else {
      if (g.kind === 'cols') columns(k, F, g);
      else if (g.kind === 'slot') slot(k, g);
      else if (g.brick || lod === 2) cladding(k, g);
      else {
        m.paint(dim(CONC, 0.85), 0, k.gr); front(m, g.face, g.s0, g.s1, foot, k.mass.y0 + PLINTH, 0);
        m.paint(g.surf); front(m, g.face, g.s0, g.s1, k.mass.y0 + PLINTH, top, 0);
      }
      if (g.o < -0.05 && lod < 2) {
        m.paint(dim(SOFFIT, 0.85)); flat(m, e, g.s0, g.s1, top - LIP, g.o, 0, -1);
        m.paint(SOFFIT); front(m, e, g.s0, g.s1, top - LIP, top, 0);
      }
    }
    const n = F.segs[i + 1];
    if (n && lod < 2 && g.kind !== 'balc' && n.kind !== 'balc' && Math.abs(g.o - n.o) > 0.02) {
      const out = g.o > n.o ? g : n;
      m.paint(dim(out.surf, 0.92), 0, k.gr); cheek(m, e, g.s1, foot, top, Math.min(g.o, n.o), Math.max(g.o, n.o), out === g ? 1 : -1);
    }
    if (g.kind === 'stair') {
      const L = F.segs[i - 1], R = F.segs[i + 1];
      jog(k, F, L?.kind === 'balc' && L.o > -0.05 ? L.s0 : g.s0, R?.kind === 'balc' && R.o > -0.05 ? R.s1 : g.s1);
    }
    if (lod < 2) bed(k, F, i);
    if (!lod && g.kind === 'cols' && bedOf(k, F, i)) {
      const s = g.s0 < e.len / 2 ? g.s1 - 0.14 : g.s0 + 0.06;
      m.paint(RAIL); strip(k, g.face, s, s + 0.08, k.mass.y0 + PLINTH + 0.1, top, 0, 0.08);
    }
  });
}

export default {
  id: 'osm:way/556894847',
  keepCorrections: true,

  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSteps: isStair, noSign: true });
    for (const [i, d] of (model.detail ?? []).entries()) for (const w of d.walls) {
      const F = read(city, w, (model.doors ?? []).filter((o) => o.wall === w && isStair(o)));
      if (!F) continue;
      faces.set(w, F);
      w.fit = { ...w.fit!, cuts: [{ s0: 0, s1: w.e.len, y0: -1e4, y1: model.masses[i].y1 }], panels: [], balconies: [] };
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    for (const w of k.detail.walls) { const F = faces.get(w); if (F) drawFace(k, F); }
  },
  collide(k) {
    if (k.index !== 0) return;
    for (const w of k.detail.walls) {
      const F = faces.get(w);
      F?.segs.forEach((g, i) => {
        if (g.door) stair(k, F, g.door);
        if (g.kind === 'balc') patioWalls(k, F, i);
        bed(k, F, i);
      });
    }
  },
} satisfies Site;
