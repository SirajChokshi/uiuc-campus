
import { MODE, SURF, TRIM, at, pt2, shade, type City, type Door, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const FRAME = paint(0x2c2927);
const RAIL = paint(0xcdc6b8);
const TIMBER = paint(0x6e5440, SURF.wood);
const DECK = paint(0x8a7560, SURF.wood);
const TAN = paint(0xa08a6c);
const TAUPE = paint(0xa39684);
const DARKGLASS = paint(0x3a444a, SURF.glass);
const LAMP = paint(0xffc98a, SURF.lamp);
const CONC = paint(0xb0a898, SURF.concrete);
const GRAVEL = paint(0xc4bcae, SURF.gravel);
const BLOCK = paint(0xa89a86, SURF.block);
const ASIDE: boolean = false;
const HALF = ASIDE ? 0.95 : 1.1;
const SHIFT = ASIDE ? 0.36 : 0;
const PIER = ASIDE ? 0.42 : 0.32;
const LAND = 1.0, TREAD = 0.3, RUN = ASIDE ? 1.05 : 1.1, CHEEK = 0.24;
const PLINTH = 0.85;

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
  m.paint(paint(c, SURF.siding));
  const v = (s: number, y: number) => m.v(...at(e, s, y, o), e.nx, 0, e.nz, y, s * 0.8);
  m.q(v(s0, y0), v(s1, y0), v(s1, y1), v(s0, y1));
}

function pane(k: MassSite, win: Win, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number) {
  if (s1 - s0 < 0.15 || y1 - y0 < 0.15) return;
  k.pane(e, s0, s1, y0, y1, o, win, MODE.punched, FRAME);
}

const stairs = (doors: Door[]) => doors.filter((o) => o.kind === 'flush' && o.rise > 0.8 && o.src.kind !== 'service');
type Fit = NonNullable<Wall['fit']>;
type Balc = Fit['balconies'][number];
type Panel = Fit['panels'][number];

const brickOf = (w: Wall): Surf => w.fit?.panels.find((p) => !!p.src.material?.startsWith('brick'))?.wall ?? paint(0x9a5f45, SURF.brick);
const isFront = (k: MassSite, w: Wall) => k.doors.some((o) => o.main && o.wall === w);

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

function bay(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, win = { ...o.wall.style.win, frame: FRAME.c };
  const c = o.s - SHIFT, y = o.ground + o.rise, top = k.mass.y1 - 0.1, a = c - HALF, b = c + HALF;
  const da = o.s - o.w / 2 - 0.06, db = o.s + o.w / 2 + 0.06, head = y + o.h + 0.06;
  const brick = brickOf(o.wall);
  if (lod === 2) { m.paint(DARKGLASS); front(m, e, a, b, y, top, 0.05); return; }
  const g = 0.03, f = 0.2;
  const t0 = head + 0.08, t1 = t0 + 0.7, u0 = t1 + 0.28, u2 = top - 0.72, u1 = u2 - 0.26;
  if (!lod) moveLamp(m, o, t1 + 0.02);
  m.paint(FRAME); front(m, e, a, b, y, top, 0.015);
  pane(k, win, e, a + 0.06, b - 0.06, y + 0.04, head, g);
  for (const [lo, hi] of [[t0, t1], [u0, u1], [u2, top - 0.08]]) pane(k, win, e, a + 0.06, b - 0.06, lo, hi, g);
  m.paint(FRAME);
  for (const q of ASIDE ? [da - 0.03] : [da, db - 0.06]) {
    if (lod) front(m, e, q, q + 0.06, t0, top, 0.05);
    else strip(k, e, q, q + 0.06, t0, top, 0, 0.09);
  }
  if (lod) return;
  if (ASIDE) {
    const mid = u0 + (u1 - u0) * 0.4;
    strip(k, e, a, b, mid, mid + 0.05, 0, 0.08);
    strip(k, e, da - 0.04, da + 0.06, y, head, 0, 0.12);
  }
  strip(k, e, a, b, head, t0, 0, 0.19);
  strip(k, e, a, b, t1, u0, 0, 0.1); strip(k, e, a, b, u1, u2, 0, 0.1); strip(k, e, a, b, top - 0.08, top, 0, 0.1);
  strip(k, e, a, a + 0.06, y, top, 0, 0.12); strip(k, e, b - 0.06, b, y, top, 0, 0.12);
  m.paint(brick);
  m.relief(e, a - PIER, a, o.ground - 0.5, k.mass.y1, f); m.relief(e, b, b + PIER, o.ground - 0.5, k.mass.y1, f);
}

function board(m: MeshBuf, e: Edge, s: number, t: number, o0: number, y0: number, o1: number, y1: number, h: number, under = true) {
  const side = (q: number): P3[] => [at(e, q, y0, o0), at(e, q, y1, o1), at(e, q, y1 + h, o1), at(e, q, y0 + h, o0)];
  const A = side(s - t), B = side(s + t);
  m.faceTo(A, -e.tx, 0, -e.tz); m.faceTo(B, e.tx, 0, e.tz);
  m.faceTo([A[3], A[2], B[2], B[3]], 0, 1, 0);
  if (under) m.faceTo([A[0], A[1], B[1], B[0]], 0, -1, 0);
}

const walks = new WeakMap<Door, number>();
function findWalk(city: City, o: Door) {
  for (let d = 2.5; d <= 9; d += 0.2) {
    const hit = city.geo.roadsNear(...pt2(o.wall.e, o.s, d), 4).find((h) => h.dist < h.road.width / 2);
    if (!hit) continue;
    if (hit.road.kind === 'footway') walks.set(o, d + 0.15);
    return;
  }
}

function path(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number) {
  if (o1 - o0 < 0.2) return;
  const P = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  const n = Math.max(1, Math.ceil((o1 - o0) / 1.5));
  k.m.paint(dim(CONC, 0.92));
  for (let i = 0; i < n; i++) {
    const p = o0 + ((o1 - o0) * i) / n, q = o0 + ((o1 - o0) * (i + 1)) / n;
    k.m.faceTo([P(s0, p), P(s1, p), P(s1, q), P(s0, q)], 0, 1, 0);
  }
}

function stair(k: MassSite, o: Door) {
  const { m, lod } = k, e = o.wall.e, c = o.s - SHIFT, top = o.ground + o.rise + 0.01;
  const run = (y: number, ground: number, out: number, landing: number) =>
    D.steps(k, o.wall, { s0: c - RUN, s1: c + RUN, top: y, ground, out, landing, tread: TREAD, rails: 'none', color: CONC });
  const line: [number, number][] = [[0, top + 0.12], [LAND, top + 0.12]];
  let F: D.Flight | null;
  if (ASIDE) {
    const n = Math.ceil((top - o.ground) / 0.18), mid = top - ((top - o.ground) * Math.floor(n / 2)) / n;
    const A = run(top, mid, 0, LAND);
    if (!A) return;
    F = run(mid, o.ground, A.end + TREAD, 0.75);
    if (!F) return;
    line.push([A.end + TREAD, mid + 0.2], [F.landing, mid + 0.2]);
  } else F = run(top, o.ground, 0, LAND);
  if (!F || (lod === 2 && !k.col)) return;
  const end = F.end + 0.15, lo = o.ground + 0.4, foot = o.ground - 0.6, o1 = end - 0.1;
  line.push([end, lo]);
  const yAt = (q: number) => {
    for (let i = 1; i < line.length; i++) {
      const [p0, y0] = line[i - 1], [p1, y1] = line[i];
      if (q <= p1) return y0 + ((y1 - y0) * (q - p0)) / (p1 - p0);
    }
    return lo;
  };
  const walk = walks.get(o);
  if (walk && !k.col) path(k, e, c - RUN, c + RUN, F.end - 0.1, walk);
  for (const sg of [-1, 1]) {
    const edge = sg < 0 ? F.s0 : F.s1, c0 = sg < 0 ? edge - CHEEK : edge, c1 = c0 + CHEEK, s = (c0 + c1) / 2;
    for (let i = 1; i < line.length; i++) {
      const [p0, y0] = line[i - 1], [p1, y1] = line[i];
      const r0 = Math.max(p0, 0.2), r1 = Math.min(p1, o1), h0 = yAt(r0), h1 = yAt(r1);
      if (k.col) m.faceTo([at(e, s, y0 - 0.1, p0), at(e, s, y1 - 0.1, p1), at(e, s, y1 + 0.8, p1), at(e, s, y0 + 0.8, p0)], e.tx, 0, e.tz);
      m.paint(brickOf(o.wall));
      for (const [q, d] of [[c0, -1], [c1, 1]]) m.faceTo([at(e, q, foot, p0), at(e, q, foot, p1), at(e, q, y1, p1), at(e, q, y0, p0)], e.tx * d, 0, e.tz * d);
      m.faceTo([at(e, c0, y0, p0), at(e, c1, y0, p0), at(e, c1, y1, p1), at(e, c0, y1, p1)], e.nx * 0.3, 1, e.nz * 0.3);
      if (k.col) continue;
      m.paint(RAIL);
      board(m, e, s, 0.025, r0, h0 + 0.6, r1, h1 + 0.6, 0.14, !lod);
      if (lod) continue;
      board(m, e, s, 0.06, r0, h0 + 0.74, r1, h1 + 0.74, 0.04, false);
      board(m, e, s, 0.02, r0, h0 + 0.1, r1, h1 + 0.1, 0.05, false);
    }
    m.paint(brickOf(o.wall)); front(m, e, c0, c1, foot, lo, end);
    if (k.col || lod) continue;
    m.paint(RAIL);
    for (let q = 0.3; q < o1 - 0.08; q += 0.15) for (const d of [-1, 1]) cheek(m, e, s + d * 0.012, yAt(q) + 0.12, yAt(q) + 0.62, q, q + 0.03, d);
    m.ebox(e, s - 0.045, s + 0.045, yAt(o1), yAt(o1) + 0.8, o1 - 0.05, o1 + 0.04, 1);
  }
}

function lantern(k: MassSite, e: Edge, s: number, y: number, o: number) {
  k.m.paint(FRAME); front(k.m, e, s - 0.08, s + 0.08, y - 0.04, y + 0.3, o + 0.01);
  k.m.paint(LAMP); front(k.m, e, s - 0.05, s + 0.05, y, y + 0.2, o + 0.02);
}

function pierSide(piers: number[], b: Balc) {
  for (const p of piers) {
    if (Math.abs(b.s0 - (p + HALF + PIER)) < 0.3) return -1;
    if (Math.abs(b.s1 - (p - HALF - PIER)) < 0.3) return 1;
  }
  return 0;
}

function patio(k: MassSite, w: Wall, b: Balc, side: number): [number, number, number, number] {
  const reach = isFront(k, w) ? HALF + PIER - RUN - CHEEK : 0, dir = side || ((b.s0 + b.s1) / 2 < w.e.len / 2 ? 1 : -1);
  const g0 = dir < 0 ? b.s0 - (side ? reach : 0) : b.s0 + 1.15, g1 = dir < 0 ? b.s1 - 1.15 : b.s1 + (side ? reach : 0);
  return [g0, g1, k.groundY(...pt2(w.e, (g0 + g1) / 2, 1)), side ? -dir : dir];
}

function patioWalls(k: MassSite, w: Wall, b: Balc, side: number) {
  const m = k.m, e = w.e, [g0, g1, gy, ret] = patio(k, w, b, side);
  const r0 = ret < 0 ? (side ? b.s0 - 0.22 : g0) : side ? b.s1 : g1 - 0.22;
  m.paint(brickOf(w));
  m.ebox(e, g0, g1, gy - 0.6, gy + 0.95, 1.0, 1.22, 1);
  m.ebox(e, r0, r0 + 0.22, gy - 0.6, gy + 0.95, 0, 1.22, 1);
}

function balcony(k: MassSite, w: Wall, b: Balc, side: number, rich: boolean) {
  const { m, lod } = k, e = w.e, { s0, s1, y, h, depth: d } = b;
  const upper = y > k.mass.y0 + 1.5;
  if (lod === 2) return;
  if (upper) {
    m.paint(RAIL);
    if (lod) { front(m, e, s0, s1, y - 0.2, y + 0.02, 0.03); front(m, e, s0, s1, y + 0.82, y + 1.02, -0.05); }
    else {
      strip(k, e, s0, s1, y - 0.2, y + 0.02, -0.02, 0.05);
      strip(k, e, s0, s1, y + 0.82, y + 1.0, -0.1, 0.05);
      front(m, e, s0, s1, y + 0.14, y + 0.2, -0.06);
      const n = Math.round((s1 - s0) / (rich ? 0.17 : 0.24));
      for (let i = 1; i < n; i++) { const s = s0 + ((s1 - s0) * i) / n; front(m, e, s - 0.018, s + 0.018, y + 0.2, y + 0.82, -0.07); }
    }
  }
  if (lod) { if (!upper) { const [g0, g1, gy] = patio(k, w, b, side); m.paint(brickOf(w)); front(m, e, g0, g1, gy - 0.4, gy + 0.95, 1.2); flat(m, e, g0, g1, gy + 0.95, 1.0, 1.2, 1); } return; }
  const wallC = shade(w.style.wall.c, 0.86), c = (s0 + s1) / 2, win = w.style.win;
  const dw = Math.min(s1 - s0 - 0.5, Math.max(1.6, win.w)) / 2, dh = Math.min(2.3, h - 0.45), back = -d + 0.01;
  boards(m, e, s0, c - dw, y, y + h, back, wallC); boards(m, e, c + dw, s1, y, y + h, back, wallC); boards(m, e, c - dw, c + dw, y + dh, y + h, back, wallC);
  m.paint(side < 0 ? dim(brickOf(w), 0.9) : paint(wallC)); cheek(m, e, s0 + 0.01, y, y + h, -d, 0, 1);
  m.paint(side > 0 ? dim(brickOf(w), 0.9) : paint(wallC)); cheek(m, e, s1 - 0.01, y, y + h, -d, 0, -1);
  if (rich && k.fine && y + h < k.mass.y1 - 1) {
    m.paint(dim(TIMBER, 0.85));
    for (let s = s0 + 0.4; s < s1 - 0.2; s += 0.5) { cheek(m, e, s, y + h - 0.2, y + h, -d, -0.02, -1); cheek(m, e, s + 0.05, y + h - 0.2, y + h, -d, -0.02, 1); flat(m, e, s, s + 0.05, y + h - 0.2, -d, -0.02, -1); }
  }
  if (rich) lantern(k, e, side > 0 ? c + dw + 0.4 : c - dw - 0.4, y + 1.65, back);
  if (upper) { m.paint(DECK); flat(m, e, s0, s1, y + 0.01, -d, 0, 1); return; }
  const p = side > 0 ? c : c - dw, q = p + dw;
  m.paint(TAN); front(m, e, p, q, y + 0.05, y + dh, -d + 0.03);
  pane(k, { ...win, frame: TAN.c }, e, p + 0.22, q - 0.22, y + 0.5, y + dh - 0.2, -d + 0.04);
  const [, , gy] = patio(k, w, b, side);
  m.paint(CONC); flat(m, e, s0, s1, Math.max(gy + 0.05, y - 0.01), 0, 1.0, 1);
  patioWalls(k, w, b, side);
  const walk = rich ? walks.get(k.doors.find((o) => o.main)!) : undefined;
  if (walk) { const [g0, g1] = patio(k, w, b, side); if (g0 > s0 + 0.5) path(k, e, s0 + 0.1, g0, 1.0, walk); else path(k, e, g1, s1 - 0.1, 1.0, walk); }
}

function columns(k: MassSite, w: Wall, p: Panel, rich: boolean) {
  const { m, lod } = k, e = w.e, win = p.win!, o = p.depth, foot = k.mass.y0 + PLINTH, top = k.mass.y1;
  if (lod === 2) return;
  for (let i = 0; i < p.n; i++) {
    const c = p.a + p.bw * (i + 0.5), a = c - win.w / 2, b = c + win.w / 2;
    let lo = foot + 0.1;
    for (let r = 0; r <= p.rows; r++) {
      const y0 = p.base + r * win.floorH + win.sill, hi = r < p.rows ? y0 : top;
      const hole = p.holes?.some((q) => q.s0 < b && q.s1 > a && q.y1 > lo && q.y0 < y0 + win.h);
      if (!hole && hi - lo > 0.12) {
        if (lod) { m.paint(TAUPE); front(m, e, a, b, lo, hi, o + 0.02); }
        else {
          boards(m, e, a, b, lo, hi, o + 0.015, TAUPE.c);
          m.paint(dim(TAUPE, 1.04));
          if (r < p.rows) strip(k, e, a - 0.1, b + 0.1, hi - 0.12, hi, o, 0.05);
          if (r > 0) strip(k, e, a - 0.1, b + 0.1, lo, lo + 0.12, o, 0.05);
          if (rich && k.fine && r === 1) { m.paint(paint(0xb8b4ac, SURF.louver)); front(m, e, c - 0.17, c + 0.17, lo + 0.35, lo + 0.55, o + 0.03); }
        }
      }
      lo = y0 + win.h;
    }
    if (lod) continue;
    m.paint(dim(TAUPE, 1.04));
    strip(k, e, a - 0.1, a, foot + 0.1, top, o, 0.05); strip(k, e, b, b + 0.1, foot + 0.1, top, o, 0.05);
  }
}

function plinth(k: MassSite, w: Wall, p: Panel, bed: boolean) {
  const { m, lod } = k, e = w.e, o = p.depth, y = k.mass.y0 + PLINTH, { s0, s1 } = p;
  if (lod === 2) return;
  const gaps = k.doors.filter((d) => d.wall === w && d.s > s0 && d.s < s1).map((d) => [d.s - d.w / 2 - 0.15, d.s + d.w / 2 + 0.15]);
  let a = s0;
  for (const [g0, g1] of [...gaps, [s1, s1]]) {
    if (g0 - a > 0.1) {
      m.paint(dim(CONC, 0.85)); front(m, e, a, g0, k.mass.y0 - 0.6, y, o + 0.02);
      m.paint(brickOf(w)); strip(k, e, a, g0, y, y + 0.1, o, 0.06);
    }
    a = g1;
  }
  if (!bed) return;
  const [b0, b1, gy, out] = bedOf(k, w, p);
  m.paint(BLOCK);
  if (lod) { front(m, e, b0, b1, gy - 0.5, gy + 0.5, out); }
  else {
    m.ebox(e, b0, b1, gy - 0.6, gy + 0.5, out - 0.25, out, 1);
    m.ebox(e, b0, b0 + 0.25, gy - 0.6, gy + 0.5, 0, out - 0.25, 1); m.ebox(e, b1 - 0.25, b1, gy - 0.6, gy + 0.5, 0, out - 0.25, 1);
  }
  m.paint(GRAVEL); flat(m, e, b0, b1, gy + 0.45, o, out - 0.2, 1);
}
function bedOf(k: MassSite, w: Wall, p: Panel): [number, number, number, number] {
  const left = p.s0 < w.e.len / 2, b0 = left ? 0 : p.s0 + 0.25, b1 = left ? p.s1 - 0.25 : w.e.len;
  return [b0, b1, k.groundY(...pt2(w.e, (b0 + b1) / 2, 1.5)), 1.6];
}

function eachWall(k: MassSite, f: (w: Wall, fit: Fit, piers: number[]) => void) {
  for (const w of k.detail.walls) {
    const piers = (w.fit?.panels ?? []).filter((p) => !!p.src.material?.startsWith('brick') && Math.abs(p.s1 - p.s0 - 2 * (HALF + PIER)) < 0.1).map((p) => (p.s0 + p.s1) / 2);
    if (piers.length && w.fit) f(w, w.fit, piers);
  }
}
const isCols = (p: Panel) => !!p.win && !!(p.win.trimBits & TRIM.spandrel) && p.src.material === 'siding';
const hasBed = (k: MassSite, w: Wall, p: Panel, piers: number[]) => isFront(k, w) && (p.s1 < Math.min(...piers) || p.s0 > Math.max(...piers));

export default {
  id: 'osm:way/556894845',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noSteps: (o) => stairs([o]).length > 0, noSign: true });
    for (const o of stairs(model.doors ?? [])) findWalk(city, o);
    for (const d of model.detail ?? []) for (const w of d.walls) for (const b of w.fit?.balconies ?? []) {
      const cut = w.fit!.cuts.find((q) => !q.coat && q.s0 === b.s0 && q.s1 === b.s1 && Math.abs(q.y0 - b.y) < 0.01);
      if (!cut || b.kind !== 'loggia') continue;
      const above = w.fit!.balconies.some((q) => q.s0 === b.s0 && q.y > b.y + 1);
      b.h += above ? 0.2 : 0.15; cut.y1 = b.y + b.h;
    }
  },
  draw(k) {
    if (k.index !== 0) return;
    for (const o of stairs(k.doors)) { bay(k, o); stair(k, o); }
    eachWall(k, (w, fit, piers) => {
      const rich = isFront(k, w);
      for (const p of fit.panels) if (isCols(p)) { plinth(k, w, p, hasBed(k, w, p, piers)); columns(k, w, p, rich); }
      for (const b of fit.balconies) balcony(k, w, b, pierSide(piers, b), rich);
      if (k.lod === 0 && rich) {
        k.m.paint(RAIL);
        for (const p of fit.panels) if (isCols(p) && hasBed(k, w, p, piers)) {
          const s = p.s0 < w.e.len / 2 ? p.s1 - 0.12 : p.s0 + 0.04;
          strip(k, w.e, s, s + 0.08, k.mass.y0 + PLINTH + 0.1, k.mass.y1, 0, 0.08);
        }
      }
    });
  },
  collide(k) {
    if (k.index !== 0) return;
    for (const o of stairs(k.doors)) stair(k, o);
    eachWall(k, (w, fit, piers) => {
      for (const b of fit.balconies) if (b.y < k.mass.y0 + 1.5) patioWalls(k, w, b, pierSide(piers, b));
      for (const p of fit.panels) if (isCols(p) && hasBed(k, w, p, piers)) { const [b0, b1, gy, out] = bedOf(k, w, p); k.m.ebox(w.e, b0, b1, gy - 0.6, gy + 0.5, 0, out, 1); }
    });
  },
} satisfies Site;
