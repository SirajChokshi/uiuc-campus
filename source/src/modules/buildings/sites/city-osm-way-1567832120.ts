
import { MODE, SURF, TRIM, at, mixc, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Win } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xf0ebdd };
const CREAM: Surf = { s: SURF.plain, c: 0xf6ecd2 };
const SOFFIT: Surf = { s: SURF.plain, c: 0xfff3d6 };
const SLAB: Surf = { s: SURF.plain, c: 0xfbf6ea };
const IRON: Surf = { s: SURF.metal, c: 0x26272a };
const WALK: Surf = { s: SURF.concrete, c: 0xb4aea2 };
const DRIVE: Surf = { s: SURF.concrete, c: 0x9c978d };
const GRAVEL: Surf = { s: SURF.gravel, c: 0x8f877a };
const FASCIA = 0.24, H = 1.65, WIDE = 2.6, NARROW = 1.05, WIDE_X = 1536.3, NARROW_X = 1540.5, SIGN_X = 1541.75;
const SIDEWALK_Z = 224.0;
const along = (e: Edge, x: number) => (x - e.a[0]) / e.tx;

function walk(k: MassSite, e: Edge, s0: number, s1: number, o0: number, o1: number) {
  const len = Math.abs(s1 - s0), n = k.lod ? 2 : Math.ceil(len / 1.5);
  const P = (s: number, o: number, dy = 0.05): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + dy, z]; };
  for (let i = 0; i < n; i++) {
    const a = s0 + ((s1 - s0) * i) / n, b = s0 + ((s1 - s0) * (i + 1)) / n;
    k.m.paint(WALK).faceTo([P(a, o0), P(b, o0), P(b, o1), P(a, o1)], 0, 1, 0);
    if (k.lod) continue;
    k.m.faceTo([P(a, o0, -0.2), P(b, o0, -0.2), P(b, o0), P(a, o0)], -e.nx, 0, -e.nz);
    k.m.faceTo([P(a, o1, -0.2), P(b, o1, -0.2), P(b, o1), P(a, o1)], e.nx, 0, e.nz);
  }
}

function pave(k: MassSite, c: Surf, rows: [number, number, number][]) {
  const step = k.lod ? 14 : 3, nu = Math.max(1, Math.ceil(Math.max(...rows.map((r) => r[2] - r[1])) / step));
  const P = (r: [number, number, number], i: number, dy = 0.05): P3 => { const x = r[1] + ((r[2] - r[1]) * i) / nu; return [x, k.groundY(x, r[0]) + dy, r[0]]; };
  k.m.paint(c);
  for (let j = 0; j + 1 < rows.length; j++) {
    const a = rows[j], b = rows[j + 1], nv = Math.max(1, Math.ceil((b[0] - a[0]) / step));
    const M = (t: number): [number, number, number] => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
    for (let q = 0; q < nv; q++) {
      const p0 = M(q / nv), p1 = M((q + 1) / nv);
      for (let i = 0; i < nu; i++) k.m.faceTo([P(p0, i), P(p0, i + 1), P(p1, i + 1), P(p1, i)], 0, 1, 0);
      if (k.lod) continue;
      k.m.faceTo([P(p0, 0, -0.2), P(p1, 0, -0.2), P(p1, 0), P(p0, 0)], -1, 0, 0);
      k.m.faceTo([P(p0, nu, -0.2), P(p1, nu, -0.2), P(p1, nu), P(p0, nu)], 1, 0, 0);
    }
  }
}

function lot(k: MassSite) {
  if (k.lod > 1) return;
  pave(k, DRIVE, [[SIDEWALK_Z + 0.3, 1528.3, 1531.7], [240, 1528.3, 1531.7]]);
  pave(k, GRAVEL, [[240, 1528.3, 1531.7], [241.5, 1528.0, 1532.8], [243, 1527.9, 1533.6], [248.3, 1528.3, 1533.95]]);
  pave(k, GRAVEL, [[248.3, 1528.3, 1544.2], [250, 1528.8, 1545.3], [252.5, 1529.9, 1545.7], [257, 1530.2, 1545.4], [260.5, 1530.5, 1545.2], [262.3, 1531.2, 1544.5], [263.4, 1532.8, 1543.0]]);
}

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const m = k.m, e = d.wall.e, floor = d.ground + d.rise, y = floor + d.h + 0.25, foot = d.ground - 0.6;
  const dir = e.tz < 0 ? 1 : -1, U = (u: number) => d.s + dir * u;
  const S = (u0: number, u1: number): [number, number] => (dir > 0 ? [U(u0), U(u1)] : [U(u1), U(u0)]);
  const back = -1.0, front = 1.1, pier = 1.2, edge = 2.7, out = 3.1, tread = 0.32;
  const [gx, gz] = pt2(e, U(front + 1), 1.8), g = k.groundY(gx, gz);
  const n = Math.max(2, Math.round((floor - g) / 0.17)), r = (floor - g) / n, end = front + (n - 1) * tread;

  m.paint(WALK).ebox(e, ...S(back, front), foot, floor, 0, edge, 1);
  if (k.lod < 2) for (let i = 1; i < n; i++) m.ebox(e, ...S(front + (i - 1) * tread, front + i * tread), foot, floor - i * r, pier, edge, 1);
  const wall = k.detail.style.wall;
  m.paint({ s: wall.s, c: mixc(shade(wall.c, 0.9), 0x8a7468, 0.35) }).ebox(e, ...S(front - 0.4, front), foot, y, 0, pier, 3);
  if (k.col) return;

  const [a, b] = S(back - 0.2, front + 0.1);
  m.paint(SLAB).ebox(e, a, b, y, y + 0.24, 0, out, 1);
  m.paint(SOFFIT).faceTo([at(e, a, y, 0), at(e, b, y, 0), at(e, b, y, out), at(e, a, y, out)], 0, -1, 0);
  walk(k, e, U(end), (SIDEWALK_Z - e.a[1]) / e.tz, pier + 0.05, edge - 0.05);
  if (k.lod > 0) return;
  const o = edge - 0.08, R = (u: number, h: number) => at(e, U(u), h, o);
  m.paint(IRON);
  m.beam(R(back + 0.1, floor + 0.9), R(front, floor + 0.9), 0.04);
  m.beam(R(front, floor + 0.9), R(end, g + 0.9), 0.04);
  m.beam(R(back + 0.1, floor), R(back + 0.1, floor + 0.9), 0.035);
  m.beam(R(front, floor), R(front, floor + 0.9), 0.035);
  m.beam(R(end, g - 0.1), R(end, g + 0.9), 0.035);
  m.beam(at(e, U(back + 0.1), floor + 0.9, 0.1), R(back + 0.1, floor + 0.9), 0.04);
}

function eaves(k: MassSite) {
  const list = k.detail.roof.eaves, y = (list[0]?.q[2][1] ?? k.top - 0.3) - FASCIA;
  if (k.lod > 1) return y;
  for (const { q: [A, B, C, E] } of list) {
    const ox = (C[0] + E[0] - A[0] - B[0]) / 2, oz = (C[2] + E[2] - A[2] - B[2]) / 2, l = Math.hypot(ox, oz) || 1;
    const nx = ox / l, nz = oz / l, L = (p: P3, h: number, o = 0): P3 => [p[0] + nx * o, h, p[2] + nz * o];
    k.m.paint(SOFFIT).faceTo([L(A, y), L(B, y), L(C, y), L(E, y)], 0, -1, 0);
    k.m.paint(CREAM).faceTo([L(E, y, 0.01), L(C, y, 0.01), L(C, C[1] - 0.1, 0.01), L(E, E[1] - 0.1, 0.01)], nx, 0, nz);
  }
  return y;
}

function windowAt(k: MassSite, e: Edge, c: number, y: number, row: number, parts: [number, boolean][], cap: number) {
  const total = parts.reduce((t, p) => t + p[0], 0), a = c - total / 2, b = c + total / 2, src = k.detail.style.win;
  let s = a;
  const joins: number[] = [];
  parts.forEach(([w, rail], i) => {
    const win: Win = { ...src, mode: MODE.punched, floorH: 3, sill: 0.9, h: H, w, cols: 1, rows: 1, group: 1, band: 0, recess: 0.04, frame: WHITE.c, frameW: 0.06, trimBits: rail ? TRIM.rail : 0, lift: 0, uneven: 0, barred: true };
    k.m.paint(WHITE, k.kit.id(`w115f|${w}|${rail}`, win), 3.4).wall(e, s, s + w, y, y + H, (3.4 - w) / 2 + 3.4 * (2 + i), 0.9 + row * 3, 0.03);
    if (s > a) joins.push(s);
    s += w;
  });
  if (k.lod > 1) return;
  const m = k.m.paint(WHITE), t = 0.09, f = 0.08, top = cap || y + H + t;
  if (k.lod > 0) {
    m.wall(e, a - t, b + t, y - 0.09, top, a, y, 0.015);
    return;
  }
  m.relief(e, a - t, a, y, y + H, f); m.relief(e, b, b + t, y, y + H, f);
  m.relief(e, a - t - 0.04, b + t + 0.04, y - 0.09, y, f + 0.06);
  for (const j of joins) m.relief(e, j - 0.06, j + 0.06, y, y + H, f - 0.02);
  if (cap) m.paint(CREAM).relief(e, a - t, b + t, y + H, cap, f);
  else m.relief(e, a - t, b + t, y + H, top, f);
}

const rand = (seed: number) => () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

function flecks(k: MassSite, e: Edge, y0: number, y1: number, n: number, seed: number, keep: number[][]) {
  const rnd = rand(seed), put: [number, number][] = [], wall = k.detail.style.wall;
  const tones: Surf[] = [0.42, 0.48, 0.54, 0.6].map((t) => ({ s: wall.s, c: mixc(shade(wall.c, t), 0x5a4a42, 0.6) }));
  const L = 0.203, C = 0.0677, rows = Math.floor((y1 - y0) / C), cols = Math.floor((e.len - 0.4) / L);
  for (let i = 0; i < n * 4 && put.length < n; i++) {
    const row = Math.floor(rnd() * rows), s = 0.1 + Math.floor(rnd() * cols) * L + (row % 2) * (L / 2), y = y0 + row * C;
    if (keep.some(([a, b, lo, hi]) => s + L > a && s < b && y + C > lo && y < hi)) continue;
    if (put.some(([p, q]) => Math.abs(p - s) < 0.3 && Math.abs(q - y) < 0.2)) continue;
    put.push([s, y]);
    k.m.paint(tones[Math.floor(rnd() * 4)]).wall(e, s + 0.006, s + L - 0.006, y + 0.004, y + C - 0.002, s, y, 0.008);
  }
}

export default {
  id: 'osm:way/1567832120',
  keepCorrections: true,
  arrange(city, model, reg) {
    const d = model.doors!.find((o) => o.main);
    if (d) d.rise = Math.max(d.rise, 0.5);
    D.prepare(city, model, reg, { doors: 'main', noSteps: true });
    model.b = { ...model.b, yearBuilt: 2010 };
  },
  draw(k) {
    entry(k);
    lot(k);
    const soffit = eaves(k);
    const w = D.wallsFacing(k, 'N')[0];
    if (!w) return;
    const e = w.e, base = k.model.base, c = along(e, WIDE_X), n = along(e, NARROW_X), g = along(e, SIGN_X);
    const rows = [soffit - 0.1 - H - 2.8, soffit - 0.1 - H];
    rows.forEach((y, i) => {
      const cap = i ? soffit : 0;
      windowAt(k, e, c, y, i, [[0.65, true], [WIDE - 1.3, false], [0.65, true]], cap);
      windowAt(k, e, n, y, i, [[NARROW, true]], cap);
    });
    const east = D.wallsFacing(k, 'E')[0], side = east ? [2.4, 10.6, 13.8] : [];
    if (east) for (const q of side) rows.forEach((y, i) => windowAt(k, east.e, q, y, i, [[0.8, true]], i ? soffit : 0));
    if (k.lod > 1) return;
    const lo = rows[0] + H + 0.2, hw = 0.5, m = k.m;
    const P = (col: number, a: number, b: number, p: number, q: number, o = 0.035) => m.paint({ s: SURF.plain, c: col }).wall(e, g + a, g + b, lo + p, lo + q, 0, 0, o);
    m.paint({ s: SURF.plain, c: 0xd4d6d4 }).relief(e, g - hw, g + hw, lo, lo + 0.66, 0.025, true);
    P(0x4a86c0, -hw, hw, 0.17, 0.36);
    if (k.lod > 0) return;
    P(0x6f9a5a, 0.12, 0.42, 0.46, 0.58);
    P(0x7d8a96, -0.4, 0.05, 0.53, 0.57); P(0x7d8a96, -0.4, 0.0, 0.45, 0.48);
    P(0xb8cde0, -0.35, 0.3, 0.25, 0.29, 0.045);
    P(0x8a8f94, -0.38, 0.38, 0.07, 0.11);
    const keep = [[g - 0.55, g + 0.55, lo - 0.05, lo + 0.71]];
    for (const y of rows) keep.push([c - WIDE / 2 - 0.15, c + WIDE / 2 + 0.15, y - 0.12, y + H + 0.12], [n - 0.68, n + 0.68, y - 0.12, y + H + 0.12]);
    flecks(k, e, base + 0.3, soffit - 0.1, 140, 115, keep);
    if (east) {
      const off = side.flatMap((q) => rows.map((y) => [q - 0.55, q + 0.55, y - 0.12, y + H + 0.12]));
      for (const d of k.doors) off.push([d.s - 1.3, d.s + 1.3, base - 1, base + 3.3]);
      flecks(k, east.e, base + 0.3, soffit - 0.1, 150, 9, off);
    }
    if (!k.close) return;
    [D.wallsFacing(k, 'W')[0], D.wallsFacing(k, 'S')[0]].forEach((q, i) => {
      if (!q) return;
      const off = D.windows(k, q, { all: true }).map((o) => [o.s0 - 0.15, o.s1 + 0.15, o.y0 - 0.15, o.y1 + 0.15]);
      flecks(k, q.e, base + 0.3, soffit - 0.1, i ? 70 : 100, 31 + i, off);
    });
  },
  collide: entry,
} satisfies Site;
