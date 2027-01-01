
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site, type Surf, type Win, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const P = (c: number, s: number = SURF.plain): Surf => ({ s, c });

const S = (e: Edge, x: number, z: number) => (x - e.a[0]) * e.tx + (z - e.a[1]) * e.tz;


function backing(k: MassSite, w: Wall) {
  if (k.lod === 2 || !w.fit?.panels.length) return;
  const e = w.e, gaps = k.doors.filter((o) => o.wall === w).map((o) => [o.s - o.w / 2 - 0.3, o.s + o.w / 2 + 0.3]).concat(w.taken.map(([a, b]) => [a, b])).sort((a, b) => a[0] - b[0]);
  k.m.paint(w.style.wall);
  let s = 0.1;
  for (const [a, b] of [...gaps, [e.len - 0.1, e.len]]) { if (a - s > 3) k.m.wall(e, s, a, k.mass.y0, k.top - 0.1, s, 0, -0.4); s = Math.max(s, b); }
}


const WHITE = P(0xece8dc), SASH = 0x7e2c42, MAROON = P(0x98304a), PALE = P(0xb8c2d8, SURF.shingle_wood), BAND = P(0x5e6e96, SURF.shingle_wood), GREY = P(0x9a968e, SURF.concrete);
const EAVE = 6.3, RISE = 3.8, LEN = 8.6, DEPTH = 10.5, HALF = DEPTH / 2, PITCH = RISE / HALF, CLIP = 2.9, OVER = 0.35;
const UX = 8.5 / Math.hypot(8.5, 1.7), UZ = 1.7 / Math.hypot(8.5, 1.7);
const plan = (s: number, d: number): [number, number] => [1036.3 + UX * s + UZ * d, -739.1 + UZ * s - UX * d];
const edge = (s0: number, d0: number, s1: number, d1: number): Edge => edgeAB(plan(s0, d0), plan(s1, d1));
const FRONT = edge(0, 0, LEN, 0), EAST = edge(LEN, 0, LEN, DEPTH), NORTH = edge(LEN, DEPTH, 0, DEPTH), WEST = edge(0, DEPTH, 0, 0);
type Q = [number, number, number];
type V = [number, number];

function face(k: MassSite, e: Edge, pts: Q[], ds: number, dy: number, dout: number) {
  k.m.faceTo(pts.map(([s, y, o]) => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
const flat = (k: MassSite, e: Edge, pts: [number, number][], o: number) => face(k, e, pts.map(([s, y]): Q => [s, y, o]), 0, 0, 1);
const rect = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);
const lid = (k: MassSite, e: Edge, a: number, b: number, y: number, o0: number, o1: number, up: number) => face(k, e, [[a, y, o0], [b, y, o0], [b, y, o1], [a, y, o1]], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) => face(k, e, [[s, y0, o0], [s, y0, o1], [s, y1, o1], [s, y1, o0]], d, 0, 0);

function trim(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.06, o = 0) {
  if (k.lod) { rect(k, e, a, b, y0, y1, o + d); return; }
  rect(k, e, a, b, y0, y1, o + d);
  if (y1 - y0 > b - a) { cheek(k, e, a, y0, y1, o, o + d, -1); cheek(k, e, b, y0, y1, o, o + d, 1); }
  else { lid(k, e, a, b, y1, o, o + d, 1); lid(k, e, a, b, y0, o, o + d, -1); }
}
function board(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d = 0.05) {
  rect(k, e, a, b, y0, y1, d);
  if (k.lod) return;
  lid(k, e, a, b, y1, 0, d, 1); lid(k, e, a, b, y0, 0, d, -1);
}

function glass(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o = 0.03, cols = 1, rows = 2, frame = SASH) {
  const w = Math.round((b - a) * 20) / 20, h = Math.round((y1 - y0) * 20) / 20, lift = Math.round(Math.max(0.3, y0 - k.model.base) * 2) / 2;
  const win: Win = { mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.08, cols, rows, trim: frame, trimBits: 0, frame, frameW: 0.085, seed: 5, lit: 0.45, room: 1, band: 0, glass: 0x2e3a40, group: 1, shutter: 0, accent: 0, lift, barred: true };
  const id = k.kit.id(`m602|${w}|${h}|${lift}|${cols}|${rows}|${frame}`, win);
  k.m.paint(P(frame), id, b - a).wall(e, a, b, y0, y1, (b - a) * (Math.abs(Math.round(a * 7 + e.a[0] + e.a[1])) % 16), 0, o);
}

function wins(k: MassSite, e: Edge, c: number, y: number, n: number, w: number, h: number, o = 0, cols = 1, rows = 2, t = 0.13) {
  const gap = 0.16, W = n * w + (n - 1) * gap, a = c - W / 2, b = c + W / 2, m = k.m;
  if (k.lod === 2) return;
  if (k.lod) { m.paint(WHITE); rect(k, e, a - t, b + t, y - 0.08, y + h + t, o + 0.04); glass(k, e, a, b, y, y + h, o + 0.08, n); return; }
  for (let i = 0; i < n; i++) glass(k, e, a + i * (w + gap), a + i * (w + gap) + w, y, y + h, o + 0.03, cols, rows);
  m.paint(WHITE);
  for (let i = 1; i < n; i++) { const s = a + i * (w + gap) - gap; rect(k, e, s, s + gap, y, y + h, o + 0.05); }
  trim(k, e, a - t, a, y, y + h, 0.07, o); trim(k, e, b, b + t, y, y + h, 0.07, o);
  trim(k, e, a - t - 0.03, b + t + 0.03, y + h, y + h + t + 0.03, 0.1, o);
  trim(k, e, a - t - 0.04, b + t + 0.04, y - 0.08, y, 0.12, o);
}

const GA = 0.1, GB = 4.4, GC = (GA + GB) / 2, GR = 2.3;
const DC = 4.9, DW = 1.4, DD = 1.45, DE = 2.5, DT = 3.68;
const slope = (d: number) => PITCH * (HALF - Math.abs(d - HALF));
const disc = (c: number, y: number, rx: number, ry: number, n: number, a0 = 0, a1 = Math.PI * 2): V[] =>
  Array.from({ length: n + (a1 - a0 < 6.28 ? 1 : 0) }, (_, i): V => { const a = a0 + ((a1 - a0) * i) / n; return [c + Math.cos(a) * rx, y + Math.sin(a) * ry]; });
const rakeStrip = (k: MassSite, e: Edge, s0: number, y0: number, s1: number, y1: number, t: number, o: number) => flat(k, e, [[s0, y0 - t], [s1, y1 - t], [s1, y1], [s0, y0]], o);

function gableRoof(k: MassSite, c: number, w: number, y: number, r: number, front: number, back: number, over: number, line = true) {
  const e = FRONT, m = k.m, p = r / w, lo = y - over * p, top = y + r + 0.03, f = -front + over, b = -back, t = 0.14;
  for (const d of [-1, 1]) {
    const s = c + d * (w + over), q: Q[] = [[s, lo, f], [c, top, f], [c, top, b], [s, lo, b]], u = q.map(([a, h, o]): Q => [a, h - t, o]);
    m.paint(k.detail.style.roof); face(k, e, q, d * p, 1, 0);
    if (k.lod === 2) continue;
    m.paint(WHITE);
    face(k, e, [q[0], q[1], u[1], u[0]], 0, 0, 1);
    if (k.lod) continue;
    face(k, e, u, -d * p, -1, 0);
    face(k, e, [q[0], q[3], u[3], u[0]], d, 0, 0);
    if (line) { m.paint(MAROON); rakeStrip(k, e, c + d * (w - 0.3), y + 0.3 * p - 0.2, c, top - 0.23, 0.13, -front + 0.03); }
  }
}

function dormer(k: MassSite) {
  const e = FRONT, m = k.m, y = k.top, f = -DD, back = -(DE / PITCH) - 0.1, foot = y + slope(DD) - 0.15, a = DC - DW, b = DC + DW;
  m.paint(k.detail.style.wall);
  rect(k, e, a, b, foot, y + DE, f);
  for (const [s, d] of [[a, -1], [b, 1]]) face(k, e, [[s, foot, f], [s, y + DE, f], [s, y + DE, back]], d, 0, 0);
  m.paint(PALE); flat(k, e, [[a, y + DE], [b, y + DE], [DC, y + DT]], f);
  gableRoof(k, DC, DW, y + DE, DT - DE, DD, DT / PITCH + 0.1, 0.22);
  if (k.lod === 2) return;
  wins(k, e, DC, y + 1.3, 2, 0.85, 0.95, f, 1, 2, 0.11);
  if (k.lod) return;
  m.paint(WHITE);
  trim(k, e, a - 0.08, b + 0.08, y + DE - 0.12, y + DE + 0.04, 0.12, f);
  rect(k, e, a, a + 0.12, foot, y + DE - 0.12, f + 0.03); rect(k, e, b - 0.12, b, foot, y + DE - 0.12, f + 0.03);
}

function chimney(k: MassSite) {
  const y = k.top + RISE + 0.6, s = DC + 0.1, o = -HALF - 0.4;
  k.m.paint(P(0x8a5040, SURF.brick)).ebox(FRONT, s - 0.35, s + 0.35, y - 1.6, y + 1.5, o - 0.3, o + 0.3, 1);
  if (k.lod) return;
  k.m.ebox(FRONT, s - 0.4, s + 0.4, y + 1.25, y + 1.4, o - 0.35, o + 0.35);
  k.m.paint(GREY).ebox(FRONT, s - 0.37, s + 0.37, y + 1.5, y + 1.57, o - 0.32, o + 0.32);
}

function post(k: MassSite, s: number, o: number, y0: number, y1: number) {
  const e = FRONT, m = k.m.paint(WHITE), [x, , z] = at(e, s, 0, o);
  if (k.col || k.lod) { m.ebox(e, s - 0.07, s + 0.07, y0, y1, o - 0.07, o + 0.07, 3); return; }
  m.ebox(e, s - 0.1, s + 0.1, y0, y0 + 0.95, o - 0.1, o + 0.1, 1);
  m.cyl(x, y0 + 0.95, z, 0.1, 0.07, 0.15, 8, false);
  m.cyl(x, y0 + 1.1, z, 0.07, 0.06, y1 - y0 - 1.3, 8, false);
  m.paint(MAROON).cyl(x, y0 + 1.5, z, 0.085, 0.085, 0.08, 8, false);
  m.paint(WHITE).ebox(e, s - 0.1, s + 0.1, y1 - 0.2, y1, o - 0.1, o + 0.1, 2);
}

function rail(k: MassSite, s0: number, o0: number, s1: number, o1: number, y: number) {
  const e = FRONT, m = k.m.paint(WHITE), along = Math.abs(s1 - s0) > Math.abs(o1 - o0), L = Math.hypot(s1 - s0, o1 - o0);
  const bar = (u0: number, u1: number, h0: number, h1: number, w: number, open: number) => along
    ? m.ebox(e, s0 + u0, s0 + u1, y + h0, y + h1, o0 - w, o0 + w, open) : m.ebox(e, s0 - w, s0 + w, y + h0, y + h1, o0 + u0, o0 + u1, open);
  bar(0, L, 0.8, 0.87, 0.05, 0);
  if (k.lod) return;
  bar(0, L, 0.1, 0.16, 0.04, 0);
  const n = Math.round(L / 0.16);
  for (let i = 1; i < n; i++) {
    const u = (i / n) * L, w = 0.022;
    for (const d of [-1, 1]) {
      if (along) face(k, e, [[s0 + u - w, y + 0.16, o0], [s0 + u + w, y + 0.16, o0], [s0 + u + w, y + 0.8, o0], [s0 + u - w, y + 0.8, o0]], 0, 0, d);
      else cheek(k, e, s0, y + 0.16, y + 0.8, o0 + u - w, o0 + u + w, d);
    }
  }
}

function porch(k: MassSite) {
  const door = k.doors[0];
  if (!door) return;
  const e = FRONT, m = k.m, y = k.model.base, fl = door.ground + door.rise, g = door.ground, foot = g - 0.5;
  const c = S(e, ...pt2(door.wall.e, door.s)), a = 2.5, b = LEN, F = 2.4, po = F - 0.12, ceil = Math.max(y + 2.95, fl + door.h + 0.2), top = ceil + 0.3;
  const n = Math.max(2, Math.round((fl - g) / 0.17)), tread = 0.32, end = F + (n - 1) * tread, sa = a + 0.1, sb = Math.max(c + 0.95, 4.5), posts = [sb + 0.05, 6.7, b - 0.12];
  if (k.col) {
    m.ebox(e, a, b, foot, fl, 0, F, 1); m.ebox(e, 0, a, foot, top - 0.16, 0, F, 1);
    face(k, e, [[sa, fl, F], [sb, fl, F], [sb, g, end + tread], [sa, g, end + tread]], 0, 1, 0.5);
    for (const s of posts.slice(1)) post(k, s, po, fl, ceil);
    return;
  }
  m.paint(P(0x9a9892, SURF.concrete)); m.ebox(e, a, b, foot, fl - 0.12, 0, F - 0.03, 3);
  m.paint(P(0x8a8680, SURF.wood)); m.ebox(e, a, b, fl - 0.12, fl, 0, F, 1);
  m.paint(GREY);
  if (k.lod === 1) face(k, e, [[sa, fl, F], [sb, fl, F], [sb, g + 0.1, end], [sa, g + 0.1, end]], 0, 1, 0.5);
  else if (!k.lod) for (let i = 1; i < n; i++) m.ebox(e, sa, sb, foot, fl - (i * (fl - g)) / n, F + (i - 1) * tread, F + i * tread, 1);

  const A = -0.3, B = b + 0.3, O = F + 0.3, r = top + 0.4, hip = 1.1;
  m.paint(WHITE);
  m.ebox(e, A, B, top - 0.16, top, 0, O, 2);
  if (k.lod < 2) {
    m.ebox(e, a, b, ceil, top - 0.16, po - 0.1, po + 0.1, 2);
    m.ebox(e, b - 0.22, b - 0.02, ceil, top - 0.16, 0, po - 0.1, 2);
  }
  m.paint(k.detail.style.roof);
  face(k, e, [[A, top, O], [B, top, O], [B - hip, r, 0], [A + hip, r, 0]], 0, 1, 0.2);
  face(k, e, [[A, top, O], [A + hip, r, 0], [A, top, 0]], -0.4, 1, 0);
  face(k, e, [[B, top, O], [B - hip, r, 0], [B, top, 0]], 0.4, 1, 0);

  const gc = 4.5, gw = 2.2, gr = 0.72, gf = O - 0.12;
  m.paint(WHITE);
  flat(k, e, [[gc - gw, top], [gc + gw, top], [gc, top + gr]], gf);
  gableRoof(k, gc, gw, top, gr, -gf, 0, 0.15, false);
  if (k.lod === 2) return;
  const seg = k.lod ? 6 : 12, rx = 0.95, ry = 0.4, fy = top + 0.04;
  m.paint(P(0x7a3a50)); flat(k, e, disc(gc, fy, rx, ry, seg, 0, Math.PI), gf + 0.02);
  if (!k.lod) {
    m.paint(MAROON);
    for (const d of [-1, 1]) rakeStrip(k, e, gc + d * (gw - 0.45), top + (0.45 * gr) / gw - 0.13, gc, top + gr - 0.13, 0.07, gf + 0.02);
    const out = disc(gc, fy, rx + 0.06, ry + 0.06, seg, 0, Math.PI), inn = disc(gc, fy, rx - 0.02, ry - 0.02, seg, 0, Math.PI);
    for (let i = 0; i < seg; i++) flat(k, e, [inn[i], out[i], out[i + 1], inn[i + 1]], gf + 0.04);
    m.paint(P(0x3e2a3a));
    for (let i = 1; i < 9; i++) {
      const t = (i / 9) * Math.PI, px = Math.cos(t) * rx, py = Math.sin(t) * ry;
      flat(k, e, [[gc - 0.02, fy], [gc + 0.02, fy], [gc + px + 0.025, fy + py], [gc + px - 0.025, fy + py]], gf + 0.035);
    }
    m.paint(WHITE); flat(k, e, disc(gc, fy, 0.22, 0.12, 6, 0, Math.PI), gf + 0.05);
    trim(k, e, gc - gw, gc + gw, top - 0.2, top + 0.03, 0.04, O);
  }
  for (const s of posts.slice(1)) post(k, s, po, fl, ceil);
  rail(k, sb, po, posts[1], po, fl); rail(k, posts[1], po, posts[2], po, fl); rail(k, posts[2], 0, posts[2], po, fl);
  if (k.lod) return;
  m.paint(WHITE).ebox(e, sb - 0.06, sb + 0.06, fl, fl + 1.0, po - 0.06, po + 0.06, 1);
}

function closedEnd(k: MassSite) {
  const e = edge(0, -2.4, 2.5, -2.4), y = k.model.base, m = k.m, door = k.doors[0];
  if (!door) return;
  const top = Math.max(y + 2.95, door.ground + door.rise + door.h + 0.2) + 0.14, st = k.detail.style;
  m.paint(st.plinth); m.ebox(FRONT, 0, 2.5, door.ground - 0.5, y + 0.6, 0, 2.4, 3);
  m.paint(st.wall); m.ebox(FRONT, 0, 2.5, y + 0.6, top, 0, 2.4, 3);
  if (k.lod === 2) return;
  wins(k, e, 1.25, top - 1.1, 1, 1.1, 0.5, 0, 1, 1, 0.12);
  if (k.lod) return;
  const h = top - 1.18;
  m.paint(PALE); flat(k, e, disc(1.25, h, 0.68, 0.75, 10, Math.PI, Math.PI * 2 - 1e-4), 0.02);
  m.paint(BAND);
  for (let r = 0; r < 3; r++) for (let i = 0; i < 5 - r; i++) {
    const cnt = 5 - r, s = 1.25 + (i - (cnt - 1) / 2) * 0.22;
    flat(k, e, disc(s, h - 0.12 - r * 0.16, 0.08, 0.09, 4, Math.PI, Math.PI * 2 - 1e-4), 0.035);
  }
  m.paint(WHITE);
  for (const f of [e, edge(2.5, -2.4, 2.5, 0), edge(0, 0, 0, -2.4)]) {
    rect(k, f, 0, 0.14, y + 0.6, top, 0.03); rect(k, f, f.len - 0.14, f.len, y + 0.6, top, 0.03);
    rect(k, f, 0, f.len, top - 0.2, top, 0.035); rect(k, f, 0, f.len, y + 0.6, y + 0.74, 0.035);
  }
}

function course(k: MassSite, e: Edge, gaps: [number, number][]) {
  if (k.lod) return;
  const y = k.top - 1.3;
  k.m.paint(BAND);
  let s = 0.14;
  for (const [a, b] of [...gaps, [e.len - 0.14, e.len]]) { if (a > s) rect(k, e, s, a, y - 0.22, y + 0.22, 0.015); s = b; }
}

function trimAround(k: MassSite, e: Edge, from = 0) {
  if (k.lod === 2) return;
  const y = k.top;
  k.m.paint(WHITE);
  rect(k, e, 0, e.len, y - 0.5, y, 0.03);
  if (k.lod) return;
  k.m.paint(MAROON); rect(k, e, 0, e.len, y - 0.4, y - 0.32, 0.045);
  k.m.paint(WHITE);
  trim(k, e, from, e.len, y - 2.4, y - 2.3, 0.05);
  trim(k, e, from, e.len, k.model.base + 0.6, k.model.base + 0.74, 0.05);
  rect(k, e, 0, 0.14, from ? y - 2.6 : k.model.base + 0.74, y - 0.5, 0.03); rect(k, e, e.len - 0.14, e.len, k.model.base + 0.74, y - 0.5, 0.03);
}

function body(k: MassSite) {
  porch(k); closedEnd(k); dormer(k); chimney(k);
  gableRoof(k, GC, GB - GC, k.top, GR, 0, GR / PITCH + 0.3, 0.3);
  if (k.lod === 2) return;
  const y = k.top, up = y - 2.15, lo = y - 5.05, door = k.doors[0];
  trimAround(k, FRONT, 2.5); trimAround(k, EAST); trimAround(k, WEST); trimAround(k, NORTH);
  course(k, FRONT, [[1.25, 3.15], [5.85, 6.95]]);
  wins(k, FRONT, 2.2, up, 2, 0.72, 1.6);
  wins(k, FRONT, 6.4, up, 1, 0.8, 1.6);
  wins(k, FRONT, 6.4, lo, 2, 0.8, 1.5);
  const cols = [2.6, 5.6, 8.6];
  course(k, EAST, cols.map((c): [number, number] => [c - 0.55, c + 0.55]));
  for (const c of cols) wins(k, EAST, c, up, 1, 0.8, 1.6);
  wins(k, EAST, 2.6, lo, 1, 0.8, 1.6); wins(k, EAST, 8.6, lo, 1, 0.8, 1.6);
  for (const e of [EAST, WEST]) {
    wins(k, e, HALF, y + 0.7, 3, 0.55, 1.3, 0, 1, 2, 0.12);
    if (k.lod) continue;
    k.m.paint(MAROON);
    const w = (RISE - CLIP) / PITCH;
    rakeStrip(k, e, 0.5, y + 0.5 * PITCH - 0.2, HALF - w, y + CLIP - 0.2, 0.12, 0.03);
    rakeStrip(k, e, DEPTH - 0.5, y + 0.5 * PITCH - 0.2, HALF + w, y + CLIP - 0.2, 0.12, 0.03);
    rect(k, e, HALF - w, HALF + w, y + CLIP - 0.32, y + CLIP - 0.2, 0.03);
  }
  if (!k.lod) { D.budget(k, [300, 0, 0]); D.surround(k, D.windows(k, D.outerWalls(k)), { head: 'cap', casing: 0.12, color: WHITE }); }
  if (door) D.entrance(k, door, { kind: 'casing', head: 'plain', width: 0.15, color: WHITE });
}

export default {
  id: 'osm:way/651220144',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { noSteps: true });
    const i = model.masses.findIndex((q) => q.part === 0), d = model.detail?.[i];
    if (!d || d.roof.shape !== 'gabled') return;
    const wall = (f: Edge) => d.walls.find((w) => w.e.nx * f.nx + w.e.nz * f.nz > 0.95)?.e;
    const S_ = wall(FRONT), E_ = wall(EAST), W_ = wall(WEST);
    if (!S_ || !E_ || !W_) return;
    const y = d.roof.eave, R = (s: number, t: number, h = 0): P3 => { const [x, z] = plan(s, t); return [x, y + h, z]; };
    const w = (RISE - CLIP) / PITCH, t0 = HALF - w, t1 = HALF + w, inset = RISE - CLIP;
    const faces: P3[][] = [], walls = [], eaves: { q: P3[]; rake: boolean }[] = [];
    for (const [t, tc] of [[0, t0], [DEPTH, t1]]) {
      faces.push([R(0, t), R(LEN, t), R(LEN, tc, CLIP), R(0, tc, CLIP)], [R(0, tc, CLIP), R(LEN, tc, CLIP), R(LEN - inset, HALF, RISE), R(inset, HALF, RISE)]);
    }
    const drop = -OVER * PITCH;
    for (const [s, o, e] of [[0, -1, W_], [LEN, 1, E_]] as [number, number, Edge][]) {
      faces.push([R(s, t0, CLIP), R(s, t1, CLIP), R(s - o * inset, HALF, RISE)]);
      walls.push({ e, pts: [R(s, 0, -0.05), R(s, DEPTH, -0.05), R(s, DEPTH), R(s, t1, CLIP), R(s, t0, CLIP), R(s, 0)], surf: PALE });
      const out = s + o * OVER;
      eaves.push({ rake: true, q: [R(s, -OVER, drop), R(s, t0, CLIP), R(out, t0, CLIP), R(out, -OVER, drop)] });
      eaves.push({ rake: true, q: [R(s, DEPTH + OVER, drop), R(s, t1, CLIP), R(out, t1, CLIP), R(out, DEPTH + OVER, drop)] });
      eaves.push({ rake: false, q: [R(s, t0, CLIP), R(s, t1, CLIP), R(out, t1, CLIP - OVER), R(out, t0, CLIP - OVER)] });
    }
    eaves.push({ rake: false, q: [R(0, 0), R(LEN, 0), R(LEN + OVER, -OVER, drop), R(-OVER, -OVER, drop)] });
    eaves.push({ rake: false, q: [R(LEN, DEPTH), R(0, DEPTH), R(-OVER, DEPTH + OVER, drop), R(LEN + OVER, DEPTH + OVER, drop)] });
    walls.push({ e: S_, pts: [R(GA, 0, -0.05), R(GB, 0, -0.05), R(GB, 0), R(GC, 0, GR), R(GA, 0)], surf: PALE });
    d.roof = {
      shape: 'gabled', eave: y, top: y + RISE, faces, walls, flat: [], flatY: y, eaves, box: d.roof.box,
      ridges: [[R(inset, HALF, RISE), R(LEN - inset, HALF, RISE)]],
      heightAt: (x, z) => {
        const dx = x - 1036.3, dz = z + 739.1, s = dx * UX + dz * UZ, t = dx * UZ - dz * UX;
        return y + Math.max(0, Math.min(slope(t), CLIP + Math.min(s, LEN - s)));
      },
    };
    d.gables = undefined;
  },
  collide(k) { if (k.mass.part === 0) porch(k); },
  draw(k) {
    if (k.mass.part === 0) body(k);
  },
} satisfies Site;
