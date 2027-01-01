import { MODE, SURF, at, edgeAB, pt2, shade, type Door, type Edge, type Wall, type MassSite, type P3, type Site, type Surf, type Win, type XZ } from './_api.ts';

const O: XZ = [1099.9, -898.2], A = Math.atan2(6.7, 116), CA = Math.cos(A), SA = Math.sin(A);
const U0 = 6.7, U1 = 115.8, VM = 18.5, VN = 37, FH = 3.0, SILL = 1.3, OPEN = 1.35, PAR = 1.15, OUT = 0.45;
const CONC: Surf = { s: SURF.concrete, c: 0xc6c2ba }, REVEAL: Surf = { s: SURF.concrete, c: 0x9a968f };
const BRICK: Surf = { s: SURF.brick3, c: 0xdcaa8c }, JOINT: Surf = { s: SURF.plain, c: 0x8e8a83 }, YELLOW: Surf = { s: SURF.plain, c: 0xd9ad1f }, DECK: Surf = { s: SURF.concrete, c: 0xb4b1aa };
const LINE: Surf = { s: SURF.plain, c: 0xe6e4dc }, STEEL: Surf = { s: SURF.metal, c: 0x55585a }, LAMP: Surf = { s: SURF.lamp, c: 0xfff2d8 };

type Prof = [number, number][];
const NORTH: Prof[] = [[[U0, 7.1], [36, 7.1], [60, 9.0], [73.5, 9.0]], [[73.5, 6.3], [82, 6.3], [104, 7.1], [U1, 7.1]]];
const SOUTH: Prof[] = [[[U0, 7.1], [50.8, 7.1]], [[50.8, 10.1], [66, 10.1], [98, 7.1], [U1, 7.1]]];
const BAYS_N = [U0, 21.3, 36, 50.6, 62, 73.5, 87.3, 101.5, U1];
const BAYS_S = [U0, 21.4, 36.1, 50.8, 66, 82, 98, U1];

const W = (u: number, v: number): XZ => [O[0] + u * CA + v * SA, O[1] + u * SA - v * CA];
const P = (u: number, v: number, y: number): P3 => [O[0] + u * CA + v * SA, y, O[1] + u * SA - v * CA];
const Uof = (p: XZ) => (p[0] - O[0]) * CA + (p[1] - O[1]) * SA;

function seg(ps: Prof[], u: number) { return ps.find((p) => u >= p[0][0] && u <= p[p.length - 1][0])!; }
function hAt(p: Prof, u: number) {
  for (let i = 1; i < p.length; i++) if (u <= p[i][0]) return p[i - 1][1] + ((p[i][1] - p[i - 1][1]) * (u - p[i - 1][0])) / (p[i][0] - p[i - 1][0]);
  return p[p.length - 1][1];
}
function edge(a: XZ, b: XZ, inside: XZ): Edge {
  const e = edgeAB(a, b);
  return (inside[0] - a[0]) * e.nx + (inside[1] - a[1]) * e.nz > 0 ? edgeAB(b, a) : e;
}
const sOf = (e: Edge, p: XZ) => (p[0] - e.a[0]) * e.tx + (p[1] - e.a[1]) * e.tz;

function deckId(k: MassSite) {
  const w: Win = { ...k.detail.style.win, mode: MODE.parking, floorH: FH, w: 40, h: OPEN, sill: SILL, recess: 0.3, cols: 1, rows: 1, trimBits: 0, lit: 1, band: 0, group: 1, lift: 0, fit: 0, uneven: 0, seed: 5 };
  return k.kit.id('carle-south-deck', w);
}

const dim = (f: number): Surf => ({ s: SURF.concrete, c: shade(CONC.c, f) });
const CARS = [0x5a5d60, 0x6b2a26, 0x2c3440, 0x8a8a86, 0x1e2022, 0x3d4a3c];
const flat = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, up: number) =>
  k.m.faceTo([at(e, s0, y0, o0), at(e, s1, y1, o0), at(e, s1, y1, o1), at(e, s0, y0, o1)], 0, up, 0);
const cheek = (k: MassSite, e: Edge, s: number, y0: number, y1: number, o0: number, o1: number, d: number) =>
  k.m.faceTo([at(e, s, y0, o0), at(e, s, y0, o1), at(e, s, y1, o1), at(e, s, y1, o0)], e.tx * d, 0, e.tz * d);

function joints(k: MassSite, e: Edge, s0: number, s1: number, lo0: number, lo1: number, hi0: number, hi1: number, o: number) {
  k.m.paint(JOINT);
  for (let s = Math.ceil(s0 / 3.6) * 3.6; s < s1; s += 3.6) {
    const t = (s - s0) / (s1 - s0);
    k.m.wall(e, s - 0.025, s + 0.025, lo0 + (lo1 - lo0) * t, hi0 + (hi1 - hi0) * t, 0, 0, o + 0.012);
  }
}

function car(k: MassSite, e: Edge, x: number, y: number, o: number, c: number) {
  const m = k.m, body: Surf = { s: SURF.plain, c }, glass: Surf = { s: SURF.plain, c: 0x2a3036 };
  const ring = (h: number, w: number, f: number, b: number): P3[] => [at(e, x - w, y + h, o - f), at(e, x + w, y + h, o - f), at(e, x + w, y + h, o - b), at(e, x - w, y + h, o - b)];
  const loft = (A: P3[], B: P3[]) => {
    m.faceTo([A[0], A[1], B[1], B[0]], e.nx, 0.2, e.nz);
    m.faceTo([A[1], A[2], B[2], B[1]], e.tx, 0.2, e.tz);
    m.faceTo([A[3], A[0], B[0], B[3]], -e.tx, 0.2, -e.tz);
  };
  const r0 = ring(0.35, 0.9, 0, 2.6), r1 = ring(0.95, 0.9, 0.05, 2.6), r2 = ring(1.12, 0.78, 0.9, 2.6), r3 = ring(1.55, 0.62, 1.5, 2.6);
  m.paint(body); loft(r0, r1); loft(r1, r2);
  m.faceTo(r3, 0, 1, 0);
  m.paint(glass); loft(r2, r3);
}

function inside(k: MassSite, e: Edge, s0: number, s1: number, f0: number, f1: number, r: number) {
  const m = k.m, D = -3.4, up = SILL + OPEN + 0.1, low = f0 + 0.03, low1 = f1 + 0.03;
  m.paint(dim(0.5)); flat(k, e, s0, s1, low, low1, D, 0, 1);
  m.faceTo([at(e, s0, low, 0), at(e, s1, low1, 0), at(e, s1, f1 + SILL, 0), at(e, s0, f0 + SILL, 0)], -e.nx, 0, -e.nz);
  m.paint(dim(0.62)); flat(k, e, s0, s1, f0 + up, f1 + up, D, 0, -1);
  m.paint(dim(0.5)); cheek(k, e, s0, low, f0 + up, D, 0, 1); cheek(k, e, s1, low1, f1 + up, D, 0, -1);
  m.paint(dim(0.36)).wall(e, s0, s1, low, f0 + up, 0, 0, D, f1 + up, low1);
  for (let s = Math.ceil(s0 / 2.9) * 2.9 + 1; s < s1 - 1.1; s += 2.9) {
    if (s < s0 + 1.1) continue;
    const i = Math.round(s / 2.9), y = f0 + ((f1 - f0) * (s - s0)) / (s1 - s0), h = (i * 7 + r * 3 + Math.round(e.a[0])) % 10;
    if (i % 3 === 0) { m.paint(dim(0.68)).ebox(e, s - 1.4, s - 0.9, y, y + up, -2.6, -2.1, 3); continue; }
    if (i % 3 === 1) { m.paint(LAMP); flat(k, e, s - 0.6, s + 0.6, y + up - 0.05, y + up - 0.05, -1.6, -1.35, -1); m.wall(e, s - 0.6, s + 0.6, y + up - 0.12, y + up - 0.04, 0, 0, -1.35); }
    if (h > 5) continue;
    car(k, e, s, y + 0.1, -0.5, CARS[h]);
  }
}

function bay(k: MassSite, e: Edge, id: number, s0: number, s1: number, d0: number, d1: number, floor: number, rows: number) {
  const m = k.m, near = k.lod < 2, out = near ? OUT : 0.06;
  const lo0 = d0 - rows * FH + SILL, lo1 = d1 - rows * FH + SILL;
  m.paint(CONC).wall(e, s0, s1, floor, lo0, s0, floor, out, lo1, floor);
  if (k.lod === 0) {
    joints(k, e, s0, s1, floor, floor, lo0, lo1, out);
    m.wall(e, s0, s1, lo0 - 1.6, lo0 - 1.55, 0, 0, out + 0.012, lo1 - 1.55, lo1 - 1.6);
    m.paint(REVEAL).wall(e, s0, s1, floor, lo0 - 2.6, s0, 0, out + 0.03, lo1 - 2.6, floor);
  }
  for (let r = 0; r < rows; r++) {
    const f0 = d0 - (rows - r) * FH, f1 = d1 - (rows - r) * FH;
    const a0 = f0 + SILL, a1 = f1 + SILL, b0 = a0 + OPEN, b1 = a1 + OPEN;
    const t0 = r === rows - 1 ? d0 + PAR : f0 + FH + SILL, t1 = r === rows - 1 ? d1 + PAR : f1 + FH + SILL;
    if (k.lod === 0 && s1 - s0 > 3) inside(k, e, s0, s1, f0, f1, r);
    else m.paint(CONC, id, 40).wall(e, s0, s1, a0, b0, s0, SILL + r * FH, 0.05, b1, a1);
    if (k.lod === 0) joints(k, e, s0, s1, b0, b1, t0, t1, out);
    m.paint(CONC).wall(e, s0, s1, b0, t0, s0, b0, out, t1, b1);
    if (near) {
      m.paint(REVEAL); flat(k, e, s0, s1, a0, a1, 0, out, 1);
      flat(k, e, s0, s1, b0, b1, 0, out, -1);
      if (k.lod === 0 && k.fine) {
        m.paint(STEEL);
        for (const q of [0.4, 0.8]) m.wall(e, s0, s1, a0 + q, a0 + q + 0.04, 0, 0, 0.14, a1 + q + 0.04, a1 + q);
      }
    }
  }
  m.paint(CONC).faceTo([at(e, s0, d0 + PAR, out), at(e, s1, d1 + PAR, out), at(e, s1, d1 + PAR, -0.1), at(e, s0, d0 + PAR, -0.1)], 0, 1, 0);
  m.faceTo([at(e, s0, d0, -0.1), at(e, s1, d1, -0.1), at(e, s1, d1 + PAR, -0.1), at(e, s0, d0 + PAR, -0.1)], -e.nx, 0, -e.nz);
}

function pier(k: MassSite, e: Edge, s: number, top: number, floor: number) {
  const hw = 0.75, d = 0.95;
  if (k.lod === 2) { k.m.paint(BRICK).wall(e, s - hw, s + hw, floor, top, 0, 0, 0.2); return; }
  k.m.paint(BRICK).ebox(e, s - hw, s + hw, floor, top, -0.3, d, 1);
  if (k.lod === 0) k.m.paint(CONC).ebox(e, s - hw - 0.04, s + hw + 0.04, top, top + 0.12, -0.34, d + 0.04, 1);
}

function longSide(k: MassSite, id: number, ps: Prof[], bays: number[], v: number) {
  const base = k.model.base, e = edge(W(U0, v), W(U1, v), W(60, VM)), floor = base - 2;
  const S = (u: number) => sOf(e, W(u, v));
  for (let i = 0; i + 1 < bays.length; i++) {
    const p = seg(ps, (bays[i] + bays[i + 1]) / 2);
    const cuts = [bays[i], ...p.map((q) => q[0]).filter((u) => u > bays[i] + 0.1 && u < bays[i + 1] - 0.1), bays[i + 1]];
    if (S(bays[i + 1]) < S(bays[i])) cuts.reverse();
    const rows = v === 0 && Math.min(hAt(p, bays[i]), hAt(p, bays[i + 1])) > 8.4 ? 3 : 2;
    for (let j = 0; j + 1 < cuts.length; j++) bay(k, e, id, S(cuts[j]), S(cuts[j + 1]), base + hAt(p, cuts[j]), base + hAt(p, cuts[j + 1]), floor, rows);
  }
  for (const u of bays) {
    const h = Math.max(...ps.filter((p) => u >= p[0][0] && u <= p[p.length - 1][0]).map((p) => hAt(p, u)));
    pier(k, e, S(u), base + h + PAR + 0.45, floor);
  }
}

function endSide(k: MassSite, id: number, u: number, v0: number, v1: number, h: number, n: number) {
  const base = k.model.base, e = edge(W(u, v0), W(u, v1), W(60, VM)), d = base + h;
  const doors = k.doors.filter((o) => u > 60 && Uof(pt2(o.wall.e, o.s)) > u - 1).map((o) => ({ s: sOf(e, pt2(o.wall.e, o.s)), hw: o.w / 2 + (o.w > 3 ? 0 : 0.5), head: o.ground + o.h + (o.w > 3 ? 0 : 0.4) }));
  if (!doors.length) {
    for (let i = 0; i < n; i++) bay(k, e, id, (e.len * i) / n, (e.len * (i + 1)) / n, d, d, base - 2, 2);
    for (let i = 1; i < n; i++) pier(k, e, (e.len * i) / n, d + PAR + 0.45, base - 2);
    return;
  }
  const m = k.m, out = k.lod < 2 ? OUT : 0.06, a = d - FH + SILL, b = a + OPEN;
  for (let i = 0; i < n; i++) {
    const s0 = (e.len * i) / n, s1 = (e.len * (i + 1)) / n;
    m.paint(CONC).wall(e, s0, s1, k.mass.y1 - 0.5, a, s0, 0, out);
    m.wall(e, s0, s1, b, d + PAR, s0, 0, out);
    if (k.lod === 0) { inside(k, e, s0, s1, a - SILL, a - SILL, 1); joints(k, e, s0, s1, b, b, d + PAR, d + PAR, out); }
    else m.paint(CONC, id, 40).wall(e, s0, s1, a, b, s0, SILL, 0.05);
    if (k.lod < 2) { m.paint(REVEAL); flat(k, e, s0, s1, a, a, 0, out, 1); flat(k, e, s0, s1, b, b, 0, out, -1); }
  }
  m.paint(CONC).ebox(e, 0, e.len, d, d + PAR, -0.1, out - 0.01);
  let cur = 0;
  for (const o of [...doors].sort((p, q) => p.s - q.s)) {
    const p = o.s - o.hw, q = o.s + o.hw, head = o.head;
    if (p > cur) { m.paint(CONC).wall(e, cur, p, base - 2, a, cur, 0, out - 0.005); if (k.lod === 0) joints(k, e, cur, p, base - 1, base - 1, a, a, out); }
    m.paint(CONC).wall(e, p, q, head, a, p, 0, out - 0.005);
    {
      for (const [s, dir] of [[p, 1], [q, -1]]) m.faceTo([at(e, s, base - 2, 0), at(e, s, base - 2, out), at(e, s, head, out), at(e, s, head, 0)], e.tx * dir, 0, e.tz * dir);
      m.faceTo([at(e, p, head, 0), at(e, q, head, 0), at(e, q, head, out), at(e, p, head, out)], 0, -1, 0);
    }
    cur = q;
  }
  if (e.len > cur) { m.wall(e, cur, e.len, base - 2, a, cur, 0, out - 0.005); if (k.lod === 0) joints(k, e, cur, e.len, base - 1, base - 1, a, a, out); }
  const g = doors.filter((o) => o.hw > 2).sort((p, q) => p.s - q.s);
  if (g.length === 2) {
    const s0 = g[0].s + g[0].hw + 0.7, s1 = g[1].s - g[1].hw - 0.7, lo = a - FH;
    m.paint(CONC, id, 40).wall(e, s0, s1, lo, lo + OPEN, s0, SILL, out + 0.02);
    for (const s of [s0, s1]) pier(k, e, s, d + PAR + 0.45, base - 2);
    if (k.lod === 0) {
      const c = (s0 + s1) / 2, y = (b + d + PAR) / 2;
      m.paint({ s: SURF.plain, c: 0xf4f2ee }).ebox(e, c - 3.4, c + 3.4, y - 0.55, y + 0.55, out - 0.05, out + 0.1);
      k.signs.push({ text: 'South Garage', p: at(e, c, y, out + 0.11), nx: e.nx, nz: e.nz, w: 6.8, h: 1.1, fg: 0xb5123f, bg: 0xf4f2ee, serif: false, lit: true });
    }
  }
}

function roof(k: MassSite) {
  const m = k.m, base = k.model.base;
  for (const [ps, v0, v1] of [[SOUTH, 0, VM], [NORTH, VM, VN]] as [Prof[], number, number][]) {
    for (const p of ps) for (let i = 0; i + 1 < p.length; i++) {
      const [ua, ha] = p[i], [ub, hb] = p[i + 1];
      m.paint(DECK).faceTo([P(ua, v0, base + ha), P(ub, v0, base + hb), P(ub, v1, base + hb), P(ua, v1, base + ha)], 0, 1, 0);
      const ma = Math.max(ua, 24), mb = Math.min(ub, 106);
      if (mb > ma) {
        const ya = base + hAt(p, ma) + 1.05, yb = base + hAt(p, mb) + 1.05, w = v0 === 0 ? VM : VM + 0.3, sg = v0 === 0 ? 1 : -1;
        m.paint(CONC).faceTo([P(ma, w, base + 3.9), P(mb, w, base + 3.9), P(mb, w, yb), P(ma, w, ya)], SA * sg, 0, -CA * sg);
        m.faceTo([P(ma, VM, ya), P(mb, VM, yb), P(mb, VM + 0.3, yb), P(ma, VM + 0.3, ya)], 0, 1, 0);
      }
      if (k.lod === 0) {
        m.paint(LINE);
        for (let u = Math.ceil((ua - 1) / 2.7) * 2.7 + 1; u < ub; u += 2.7) {
          if (u < 20 || u > 106) continue;
          const y = base + hAt(p, u) + 0.03;
          for (const [q0, q1] of [[v0 + 0.4, v0 + 5.8], [v1 - 5.8, v1 - 0.4]]) m.faceTo([P(u, q0, y), P(u + 0.12, q0, y), P(u + 0.12, q1, y), P(u, q1, y)], 0, 1, 0);
        }
      }
    }
    const u = ps[0][ps[0].length - 1][0], ha = ps[0][ps[0].length - 1][1], hb = ps[1][0][1], dir = ha > hb ? 1 : -1, top = base + Math.max(ha, hb) + 1.05;
    m.paint(CONC).faceTo([P(u, v0, base + 3.9), P(u, v1, base + 3.9), P(u, v1, top), P(u, v0, top)], CA * dir, 0, SA * dir);
    m.faceTo([P(u - 0.3 * dir, v0, base + 3.9), P(u - 0.3 * dir, v1, base + 3.9), P(u - 0.3 * dir, v1, top), P(u - 0.3 * dir, v0, top)], -CA * dir, 0, -SA * dir);
    m.faceTo([P(u, v0, top), P(u, v1, top), P(u - 0.3 * dir, v1, top), P(u - 0.3 * dir, v0, top)], 0, 1, 0);
  }
  m.paint(CONC).faceTo([P(U0, 0, base + 3.9), P(U0, VN, base + 3.9), P(U0, VN, base + 7.1 + PAR), P(U0, 0, base + 7.1 + PAR)], -CA, 0, -SA);
  if (k.lod < 2) for (const u of [22, 40, 58, 84, 104]) {
    const y = base + Math.max(hAt(seg(SOUTH, u), u), hAt(seg(NORTH, u), u)), [x, z] = W(u, VM + 0.15);
    m.paint(STEEL).box(x, y, z, 0.18, 8, 0.18, CA, SA, 3);
    m.box(x, y + 8, z, 0.5, 0.15, 2.2, CA, SA, 0);
    if (k.lod === 0) m.paint(LAMP).box(x, y + 7.94, z, 0.4, 0.06, 2.0, CA, SA, 2);
  }
}

const fitOf = (w: Wall) => (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] });

function unleaf(k: MassSite, e: Edge, o: Door) {
  const m = k.m, F = m.f;
  for (let v = m.nv - 1, seen = 0; v >= 0 && seen < 4000; v--, seen++) {
    const i = v * 10, dx = F[i] - e.a[0], dz = F[i + 2] - e.a[1], s = dx * e.tx + dz * e.tz, p = dx * e.nx + dz * e.nz, y = F[i + 1] - o.ground;
    if (p < -0.02 || p > 0.27 || Math.abs(s - o.s) > o.w / 2 + 0.22 || y < -0.02 || y > o.h + 0.27) continue;
    const j = v * 4, c = (m.c[j] << 16) | (m.c[j + 1] << 8) | m.c[j + 2];
    if (c === 0x151515 || c === 0xd8b020 || (m.c[j] < 0x50 && m.c[j + 1] < 0x50 && m.c[j + 2] < 0x50)) { F[i] -= e.nx * 8; F[i + 2] -= e.nz * 8; }
  }
}

function gates(k: MassSite) {
  const m = k.m, out = k.lod < 2 ? OUT : 0.06;
  for (const o of k.doors) {
    const e = o.wall.e, a = o.s - o.w / 2, b = o.s + o.w / 2, y = o.ground, head = y + o.h;
    if (o.leaf !== 'open') {
      if (k.lod === 0) {
        m.paint(CONC).ebox(e, a - 0.9, b + 0.9, head + 0.4, head + 0.65, 0, 1.6);
        m.paint(LAMP); flat(k, e, o.s - 0.3, o.s + 0.3, head + 0.38, head + 0.38, 0.9, 1.2, -1);
      }
      continue;
    }
    const D = -7, fl = y + 0.06;
    m.paint({ s: SURF.concrete, c: 0x77746e }); flat(k, e, a, b, fl, fl, D, out, 1);
    m.wall(e, a, b, fl - 1, fl, 0, 0, out);
    m.paint(dim(0.58)); flat(k, e, a, b, head, head, D, 0.02, -1);
    m.paint(dim(0.3)).wall(e, a, b, fl - 0.5, head, 0, 0, D);
    m.paint(dim(0.65)); cheek(k, e, a, fl - 0.5, head, D, 0.02, 1); cheek(k, e, b, fl - 0.5, head, D, 0.02, -1);
    if (k.lod === 2) continue;
    for (const d of [-1.6, -4.4]) { m.paint(LAMP); flat(k, e, o.s - 1, o.s + 1, head - 0.04, head - 0.04, d - 0.15, d + 0.15, -1); }
    if (k.lod > 0) continue;
    m.paint(dim(0.5));
    for (const d of [-3, -5.6]) m.ebox(e, a, b, head - 0.3, head, d - 0.2, d + 0.2, 2);
    m.paint(dim(0.45));
    for (const s of [a + 1, b - 1.6]) m.ebox(e, s, s + 0.6, fl, head, D, D + 0.6, 3);
    m.paint({ s: SURF.plain, c: 0x5a2a26 }).ebox(e, o.s - 1.2, o.s + 0.8, fl + 0.2, fl + 1.0, D, D + 1.3, 1);
    m.paint({ s: SURF.plain, c: 0x1f2326 }).ebox(e, o.s - 1.0, o.s + 0.6, fl + 1.0, fl + 1.45, D, D + 0.9, 1);
    m.paint(YELLOW).ebox(e, o.s - 1.8, o.s + 1.8, head - 0.28, head - 0.12, 0.1, 0.2);
    const g = a + 0.8, gd = -1.8;
    m.paint(dim(0.85)).ebox(e, a, a + 1.2, fl, fl + 0.16, -3.6, -0.3, 1);
    m.paint(YELLOW).ebox(e, a + 1.12, a + 1.22, fl, fl + 0.17, -3.6, -0.3, 1);
    m.paint({ s: SURF.metal, c: 0x4b4f55 }).ebox(e, g - 0.2, g + 0.2, fl + 0.16, fl + 1.45, -1.0, -0.6, 1);
    m.paint({ s: SURF.lamp, c: 0x9fd0ff }).ebox(e, g + 0.2, g + 0.22, fl + 1.05, fl + 1.3, -0.92, -0.68);
    m.paint(YELLOW).ebox(e, g - 0.18, g + 0.18, fl + 0.16, fl + 1.15, gd - 0.18, gd + 0.18, 1);
    const L = b - 0.3 - (g + 0.18), N = 10;
    for (let i = 0; i < N; i++) {
      const p = g + 0.18 + (L * i) / N;
      m.paint({ s: SURF.plain, c: i % 2 ? 0xc8261e : 0xf2f2ee }).ebox(e, p, p + L / N, fl + 0.95, fl + 1.05, gd - 0.03, gd + 0.03);
    }
    for (const s of [a + 0.25, b - 0.25]) { const [x, z] = pt2(e, s, -0.15); m.paint(YELLOW).cyl(x, fl, z, 0.1, 0.1, 1.1, 8); }
  }
}

function tower(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m, top = k.mass.y1, base = k.model.base;
  for (const w of k.detail.walls) {
    const e = w.e;
    m.paint(CONC).ebox(e, -0.08, e.len + 0.08, top - 0.1, top + 0.48, -0.35, 0.08);
    for (const r of w.runs) {
      if (r.s1 - r.s0 < 5 || r.clear < 3) continue;
      const c = (r.s0 + r.s1) / 2, y0 = base + 1.2, y1 = top - 1.2;
      k.pane(e, c - 0.8, c + 0.8, y0, y1, 0.03, { ...k.detail.style.win, frame: 0x3b3430 });
      m.paint({ s: SURF.metal, c: 0x3b3430 });
      for (let y = y0; y <= y1 + 0.01; y += (y1 - y0) / Math.round((y1 - y0) / 1.6)) m.ebox(e, c - 0.85, c + 0.85, y - 0.05, y + 0.05, 0, 0.08);
      for (const s of [c - 0.85, c, c + 0.85]) m.ebox(e, s - 0.05, s + 0.05, y0, y1, 0, 0.08, 3);
    }
  }
}

export default {
  id: 'osm:way/643246831',
  style(st, { mass }) {
    if (mass.kind !== 'main') return;
    st.win = { ...st.win, mode: MODE.none };
    st.parapet = 0;
    st.ground = undefined;
  },
  arrange(_city, model) {
    const q = model.masses[0];
    for (const w of model.detail![0].walls) {
      if (w.e.nx > 0.7 || w.e.len < 5) continue;
      fitOf(w).cuts.push({ s0: 0, s1: w.e.len, y0: q.y0 + 1.6, y1: q.y1 });
    }
    for (const o of model.doors ?? []) if (o.leaf === 'open') fitOf(o.wall).cuts.push({ s0: o.s - o.w / 2, s1: o.s + o.w / 2, y0: -1e4, y1: o.ground + o.h });
  },
  draw(k) {
    if (k.mass.kind !== 'main') { tower(k); return; }
    for (const o of k.doors) if (o.leaf === 'open') unleaf(k, o.wall.e, o);
    const id = deckId(k);
    longSide(k, id, NORTH, BAYS_N, VN);
    longSide(k, id, SOUTH, BAYS_S, 0);
    endSide(k, id, U0, 11.9, VN, 7.1, 2);
    endSide(k, id, U1, 7.9, VN, 7.1, 3);
    roof(k);
    gates(k);
  },
  collide(k) {
    if (k.mass.kind !== 'main') return;
    const base = k.model.base;
    for (const [ps, v] of [[NORTH, VN], [SOUTH, 0]] as [Prof[], number][]) {
      const e = edge(W(U0, v), W(U1, v), W(60, VM));
      for (const p of ps) for (let i = 0; i + 1 < p.length; i++) {
        let [ua, ha] = p[i], [ub, hb] = p[i + 1];
        if (sOf(e, W(ub, v)) < sOf(e, W(ua, v))) [ua, ha, ub, hb] = [ub, hb, ua, ha];
        k.m.wall(e, sOf(e, W(ua, v)), sOf(e, W(ub, v)), base + 3.5, base + ha + PAR, 0, 0, OUT, base + hb + PAR, base + 3.5);
      }
    }
  },
} satisfies Site;
