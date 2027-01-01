import { layout } from '../model.ts';
import { SURF, at, edgeAB, pt2, type Edge, type MassSite, type MeshBuf, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const BLOCK: Surf = { s: SURF.block, c: 0xd4d3cb };
const WEB: Surf = { s: SURF.plain, c: 0xcfcfc8 };
const WEB_FAR: Surf = { s: SURF.concrete, c: 0x9d9d97 };
const STEEL: Surf = { s: SURF.metal, c: 0x2c2f33 };
const GREY: Surf = { s: SURF.metal, c: 0x6a6e70 };
const WHITE: Surf = { s: SURF.plain, c: 0xe4e3dd };
const SLAB: Surf = { s: SURF.concrete, c: 0xd6d5cf };
const WALK: Surf = { s: SURF.concrete, c: 0xb4b2ab };
const TREAD: Surf = { s: SURF.concrete, c: 0xa9a8a2 };
const ROOF: Surf = { s: SURF.membrane, c: 0x3a3c3f };
const LAMP: Surf = { s: SURF.lamp, c: 0xffd9a0 };

const OUT = 1.9;
const DECK = 3.16;
const SCREEN = 2.3;
const WEST = 2.1;
const V0 = 0.9, V1 = 3.9, WTOP = 5.0;

interface Frame { e: Edge; base: number; top: number }
function frameOf(k: MassSite): Frame | undefined {
  const n = k.detail.walls.find((w) => w.e.nz < -0.9);
  if (!n) return undefined;
  const e = n.e, west = e.a[0] < e.b[0] ? e.a : e.b, east = e.a[0] < e.b[0] ? e.b : e.a;
  const f = edgeAB([east[0] + e.nx * OUT, east[1] + e.nz * OUT], [west[0] + e.nx * OUT, west[1] + e.nz * OUT]);
  return { e: f, base: k.model.base, top: k.mass.y1 };
}
const P = (F: Frame, u: number, y: number, v: number): P3 => at(F.e, F.e.len - u, F.base + y, -v);
const ground = (k: MassSite, F: Frame, u: number, v: number) => { const [x, z] = pt2(F.e, F.e.len - u, -v); return k.groundY(x, z) - F.base; };
const box = (m: MeshBuf, F: Frame, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, open = 0) => m.ebox(F.e, F.e.len - u1, F.e.len - u0, F.base + y0, F.base + y1, -v1, -v0, open);

const DIRS: Record<number, number[][]> = Object.fromEntries([4, 8].map((n) => [n, Array.from({ length: n + 1 }, (_, q) => {
  const c = Math.cos((q / n) * Math.PI * 2), s = Math.sin((q / n) * Math.PI * 2);
  return [c, s, 1 / (Math.abs(c) + Math.abs(s))];
})]));

function ribbon(m: MeshBuf, p: P3, q: P3, w: number) {
  const h = w / 2, dx = q[0] - p[0], dz = q[2] - p[2], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
  const r: P3[] = [[p[0], p[1] - h, p[2]], [q[0], q[1] - h, q[2]], [q[0], q[1] + h, q[2]], [p[0], p[1] + h, p[2]]];
  m.faceTo(r, nx, 0, nz); m.faceTo(r, -nx, 0, -nz);
}
const bar = (k: MassSite, p: P3, q: P3, w: number) => (k.lod ? ribbon(k.m, p, q, w) : k.m.beam(p, q, w));

function screen(k: MassSite, e: Edge, foot: number, top: number, jamb: number, sill: number, head: number, face: number) {
  const m = k.m, L = e.len, t = 0.14, a = jamb, b = L - jamb, lo = sill, hi = top - head;
  const sheet = (g: number, x0: number, x1: number, y0: number, y1: number, o: number) => m.faceTo([at(e, x0, y0, o * g), at(e, x1, y0, o * g), at(e, x1, y1, o * g), at(e, x0, y1, o * g)], e.nx * g, 0, e.nz * g);
  m.paint(BLOCK);
  if (k.lod === 2) {
    m.ebox(e, 0, L, foot, top, -t, t, 1);
    m.paint(WEB_FAR); sheet(1, a, b, lo, hi, t + 0.03); sheet(-1, a, b, lo, hi, t + 0.03);
    return;
  }
  m.ebox(e, 0, a, foot, top, -t, t, 1); m.ebox(e, b, L, foot, top, -t, t, 1);
  m.ebox(e, a, b, foot, lo, -t, t, 1); m.ebox(e, a, b, hi, top, -t, t, 0);
  const near = k.lod === 0, cell = near ? 0.54 : 1.1;
  const W = b - a, H = hi - lo;
  const nx = Math.max(2, Math.round(W / cell)), ny = Math.max(2, Math.round(H / cell)), cw = W / nx, ch = H / ny;
  m.paint(WEB);
  const hand = e.tx * e.nz - e.tz * e.nx > 0 ? 1 : -1;
  const vert = (g: number, x: number, y: number) => {
    const s = Math.min(b, Math.max(a, x)), o = 0.05 * g;
    return m.v(e.a[0] + e.tx * s + e.nx * o, Math.min(hi, Math.max(lo, y)), e.a[1] + e.tz * s + e.nz * o, e.nx * g, 0, e.nz * g, s, y);
  };
  const quad = (g: number, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) => {
    const i = vert(g, x0, y0); vert(g, x1, y1); vert(g, x2, y2); vert(g, x3, y3);
    if (((x2 - x0) * (y3 - y1) - (x3 - x1) * (y2 - y0)) * g * hand > 0) m.q(i, i + 1, i + 2, i + 3); else m.q(i, i + 3, i + 2, i + 1);
  };
  const strip = (g: number, x0: number, y0: number, x1: number, y1: number, w: number) => {
    const l = Math.hypot(x1 - x0, y1 - y0), px = (-(y1 - y0) / l) * w, py = ((x1 - x0) / l) * w;
    quad(g, x0 - px, y0 - py, x1 - px, y1 - py, x1 + px, y1 + py, x0 + px, y0 + py);
  };
  if (!near) {
    for (const g of [face, -face]) for (const d of [1, -1]) for (let c = 1; c < nx + ny; c++) {
      const i0 = Math.max(0, c - ny), i1 = Math.min(nx, c);
      const Y = (i: number) => lo + (d > 0 ? c - i : ny - (c - i)) * ch;
      strip(g, a + i0 * cw, Y(i0), a + i1 * cw, Y(i1), 0.11);
    }
    return;
  }
  const n = k.close ? 8 : 4, r0 = cw * 0.17, r1 = cw * 0.33;
  const ring = (g: number, cx: number, cy: number, seg: number) => {
    const d = DIRS[seg];
    for (let q = 0; q < seg; q++) {
      const [c0, s0, o0] = d[q], [c1, s1, o1] = d[q + 1];
      quad(g, cx + c0 * r0, cy + s0 * r0, cx + o0 * c0 * r1, cy + o0 * s0 * r1, cx + o1 * c1 * r1, cy + o1 * s1 * r1, cx + c1 * r0, cy + s1 * r0);
    }
  };
  const tie = (g: number, x0: number, y0: number, x1: number, y1: number, full: boolean) => {
    const l = Math.hypot(x1 - x0, y1 - y0), ux = (x1 - x0) / l, uy = (y1 - y0) / l, s = r1 * 0.55;
    const end = x1 > a + 0.01 && x1 < b - 0.01 && y1 > lo + 0.01 && y1 < hi - 0.01 ? s : 0;
    for (const o of full ? [-0.065, 0.065] : [0]) strip(g, x0 + ux * s - uy * o, y0 + uy * s + ux * o, x1 - ux * end - uy * o, y1 - uy * end + ux * o, full ? 0.02 : 0.045);
  };
  for (const g of [face, -face]) {
    const full = g === face && k.close, seg = full ? n : 4;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const cx = a + (i + 0.5) * cw, cy = lo + (j + 0.5) * ch;
      ring(g, cx, cy, seg);
      for (const [sx, sy] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) tie(g, cx, cy, cx + (sx * cw) / 2, cy + (sy * ch) / 2, full);
      if (i && j) ring(g, a + i * cw, lo + j * ch, seg);
    }
  }
}

const northScreen = (F: Frame) => edgeAB(pt2(F.e, F.e.len - SCREEN, -0.16), pt2(F.e, F.e.len, -0.16));
const westScreen = (F: Frame) => edgeAB(pt2(F.e, F.e.len + WEST, -V0), pt2(F.e, F.e.len + WEST, -V1));

function rail(k: MassSite, F: Frame, u0: number, v0: number, u1: number, v1: number, y: number) {
  const w = k.detail.walls.find((q) => q.e.nz < -0.9);
  const pt = (u: number, v: number): D.FloorPt => [F.e.len - u, F.base + y, OUT - v];
  if (w) D.railing(k, w, { path: [pt(u0, v0), pt(u1, v1)], kind: 'iron', h: 1.0, color: STEEL });
}

function draw(k: MassSite) {
  if (k.index !== 0) return;
  const F = frameOf(k);
  if (!F) return;
  const m = k.m, lod = k.lod, H = F.top - F.base, L = F.e.len, g = ground(k, F, -1, 1), foot = Math.min(g, 0) - 0.8;

  m.paint(WHITE); box(m, F, 0, L, H - 0.42, H + 0.02, -0.2, 0.0, 0);
  box(m, F, 0, 0.12, H - 0.42, H + 0.02, 0.0, OUT, 0); box(m, F, L - 0.12, L, H - 0.42, H + 0.02, 0.0, OUT, 0);
  if (k.close) {
    m.paint({ s: SURF.plain, c: 0x8e8f8c });
    for (const y of [H - 0.14, H - 0.28]) {
      m.wall(F.e, 0, L, F.base + y, F.base + y + 0.025, 0, 0, 0.205);
      m.faceTo([P(F, -0.005, y, -0.2), P(F, -0.005, y, OUT), P(F, -0.005, y + 0.025, OUT), P(F, -0.005, y + 0.025, -0.2)], F.e.tx, 0, F.e.tz);
    }
  }
  m.paint(ROOF).faceTo([P(F, 0, H + 0.03, -0.2), P(F, L, H + 0.03, -0.2), P(F, L, H + 0.03, OUT), P(F, 0, H + 0.03, OUT)], 0, 1, 0);

  const ns = northScreen(F), ws = westScreen(F);
  screen(k, ns, F.base + foot, F.base + H - 0.42, 0.28, F.base + g + 0.45, 0.3, ns.nz < 0 ? 1 : -1);
  const gw = ground(k, F, -WEST, (V0 + V1) / 2);
  screen(k, ws, F.base + Math.min(gw, 0) - 0.8, F.base + WTOP, 0.4, F.base + gw + 0.9, 0.35, ws.nx < 0 ? 1 : -1);

  m.paint(SLAB); box(m, F, -WEST + 0.14, 0, DECK - 0.2, DECK, 0.3, OUT + 0.1);
  if (lod === 2) return;
  rail(k, F, -WEST + 0.2, 0.36, 0, 0.36, DECK);
  m.paint(STEEL); box(m, F, -WEST + 0.2, -WEST + 0.3, foot, DECK - 0.2, 0.32, 0.42, 3);

  const gu = -WEST, a = V0 + 0.15, b = V1 - 0.15, c = (a + b) / 2, y = WTOP + 0.07, rise = 1.25;
  m.paint(GREY);
  bar(k, P(F, gu, y, a), P(F, gu, y + rise, c), 0.11); bar(k, P(F, gu, y + rise, c), P(F, gu, y, b), 0.11);
  bar(k, P(F, gu, y, a), P(F, 0.05, y, a), 0.16); bar(k, P(F, gu, y, b), P(F, 0.05, y, b), 0.12);
  if (!lod) m.beam(P(F, gu, y, b), P(F, 0.02, y, a), 0.05);
  box(m, F, -0.08, 0.02, y - 0.5, y + 0.1, a - 0.06, a + 0.06, 3);

  const s0 = OUT + 0.1, run = 3.4, u0 = -1.45, u1 = -0.1, low = ground(k, F, -0.8, s0 + run), drop = DECK - low;
  const Y = (t: number) => DECK - drop * t;
  m.paint(STEEL);
  bar(k, P(F, u0, DECK + 1, s0), P(F, u0, low + 1, s0 + run), 0.05);
  if (!lod) m.beam(P(F, -0.07, DECK + 0.95, s0), P(F, -0.07, low + 0.95, s0 + run), 0.045);
  const posts = lod ? 2 : 8;
  for (let i = 0; i <= posts; i++) { const t = i / posts, v = s0 + run * t; box(m, F, u0 - 0.02, u0 + 0.02, Y(t) - 0.1, Y(t) + 1, v - 0.02, v + 0.02, 3); }
  m.paint(TREAD);
  m.faceTo([P(F, u0, DECK - 0.3, s0), P(F, u1, DECK - 0.3, s0), P(F, u1, low - 0.3, s0 + run), P(F, u0, low - 0.3, s0 + run)], 0, -1, 0);
  m.faceTo([P(F, u0, DECK, s0), P(F, u0, low, s0 + run), P(F, u0, low - 0.3, s0 + run), P(F, u0, DECK - 0.3, s0)], F.e.tx, 0, F.e.tz);
  if (lod) m.faceTo([P(F, u0, DECK, s0), P(F, u1, DECK, s0), P(F, u1, low, s0 + run), P(F, u0, low, s0 + run)], 0, 1, 0);
  else {
    const n = Math.round(drop / 0.19), st = run / n, rs = drop / n;
    for (let i = 0; i < n; i++) {
      const v = s0 + st * i, yy = DECK - rs * i, y2 = yy - rs - 0.08;
      m.faceTo([P(F, u0, yy, v), P(F, u1, yy, v), P(F, u1, yy, v + st), P(F, u0, yy, v + st)], 0, 1, 0);
      m.faceTo([P(F, u0, y2, v + st), P(F, u1, y2, v + st), P(F, u1, yy, v + st), P(F, u0, yy, v + st)], -F.e.nx, 0, -F.e.nz);
      m.faceTo([P(F, u0, y2, v), P(F, u0, y2, v + st), P(F, u0, yy, v + st), P(F, u0, yy, v)], F.e.tx, 0, F.e.tz);
    }
  }
  rail(k, F, -WEST + 0.2, s0, u0, s0, DECK);

  const gp = ground(k, F, -2.6, 0.2);
  m.paint(k.detail.style.wall); box(m, F, -2.9, -2.3, gp - 0.5, gp + 1.3, -0.1, 0.5, 1);
  m.paint(SLAB); box(m, F, -2.95, -2.25, gp + 1.3, gp + 1.38, -0.15, 0.55, 1);
  const [px, py, pz] = P(F, -2.6, gp + 1.38, 0.2);
  m.paint({ s: SURF.foliage, c: 0x4f6a3a });
  if (lod) m.cyl(px, py, pz, 0.34, 0.2, 0.22, 6);
  else { m.cyl(px, py, pz, 0.28, 0.36, 0.1, 10, false); m.cyl(px, py + 0.1, pz, 0.36, 0.2, 0.12, 10); }
  if (k.close) {
    for (let i = 0; i < 12; i++) {
      const ang = i * 2.4, r = 0.12 + (i % 3) * 0.11;
      m.paint({ s: SURF.plain, c: i % 2 ? 0xc8405a : 0xf0ece4 }).box(px + Math.cos(ang) * r, py + 0.24 - r * 0.4, pz + Math.sin(ang) * r, 0.09, 0.07, 0.09, 0.8, 0.6);
    }
    m.paint(WHITE); box(m, F, -2.92, -2.9, gp + 0.8, gp + 1.2, 0.05, 0.35, 3);
  }

  walk(k, F);
  stalls(k, F);
  const rest = k.detail.walls.filter((q) => q.e.nz > -0.9);
  D.cornice(k, rest, { kind: 'modern', y: F.top, h: 0.3, d: 0.08, color: WHITE });
  const wins = D.windows(k, rest);
  if (!lod) D.surround(k, wins, { sill: 'stone', head: false, casing: 0.05, color: WHITE });
  else {
    m.paint(WHITE);
    for (const o of wins) m.wall(o.wall.e, o.s0 - 0.15, o.s1 + 0.15, o.y0 - 0.14, o.y0 + 0.02, 0, 0, o.o + 0.12);
  }
  lowerLevel(k);
  unitDoors(k);
  const cols = k.model.columns?.find((q) => q.kind === 'porch_posts');
  if (cols) {
    const us = cols.at.map((s) => L - s).sort((p, q) => p - q);
    for (let i = 1; i < us.length; i++) {
      if (us[i - 1] < SCREEN + 1) continue;
      m.paint({ s: SURF.plain, c: 0x4a4c4e }).wall(F.e, L - us[i] + 0.08, L - us[i - 1] - 0.08, F.base + DECK + 1.5, F.base + H - 0.42, 0, 0, -0.12);
      m.faceTo([P(F, us[i - 1] + 0.08, DECK + 1.5, 0.15), P(F, us[i] - 0.08, DECK + 1.5, 0.15), P(F, us[i] - 0.08, H - 0.42, 0.15), P(F, us[i - 1] + 0.08, H - 0.42, 0.15)], -F.e.nx, 0, -F.e.nz);
      if (lod === 0) { m.paint(STEEL); box(m, F, us[i - 1] + 0.06, us[i] - 0.06, DECK + 1.46, DECK + 1.51, 0.1, 0.17, 2); }
    }
  }
}

function walk(k: MassSite, F: Frame) {
  const m = k.m, L = F.e.len, n = k.lod ? 4 : 24, edge = -0.45, kerb = k.lod ? 0 : 0.18;
  const Y = (u: number) => Math.max(ground(k, F, u, edge), ground(k, F, u, OUT - 0.2)) + 0.08;
  let y0 = Y(0);
  for (let i = 1; i <= n; i++) {
    const u0 = (L * (i - 1)) / n, u1 = (L * i) / n, y1 = Y(u1);
    m.paint(WALK).faceTo([P(F, u0, y0, edge + kerb), P(F, u1, y1, edge + kerb), P(F, u1, y1, OUT), P(F, u0, y0, OUT)], 0, 1, 0);
    m.paint(SLAB);
    if (kerb) m.faceTo([P(F, u0, y0, edge), P(F, u1, y1, edge), P(F, u1, y1, edge + kerb), P(F, u0, y0, edge + kerb)], 0, 1, 0);
    m.wall(F.e, L - u1, L - u0, F.base + y1 - 0.5, F.base + y1, 0, 0, -edge, F.base + y0, F.base + y0 - 0.5);
    if (k.close && i < n) m.paint({ s: SURF.plain, c: 0x8c8a84 }).faceTo([P(F, u1 - 0.012, y1 + 0.006, edge), P(F, u1 + 0.012, y1 + 0.006, edge), P(F, u1 + 0.012, y1 + 0.006, OUT), P(F, u1 - 0.012, y1 + 0.006, OUT)], 0, 1, 0);
    y0 = y1;
  }
  for (const [u, g] of [[0, 1], [L, -1]]) { const y = Y(u); m.paint(SLAB).faceTo([P(F, u, y - 0.5, edge), P(F, u, y - 0.5, OUT), P(F, u, y, OUT), P(F, u, y, edge)], F.e.tx * g, 0, F.e.tz * g); }
}

function slots(w: Wall): number[] {
  const st = w.style, [n, bw, a] = layout(0, w.e.len, st.bay, st.margin, st.win);
  return Array.from({ length: n }, (_, i) => a + (i + 0.5) * bw - 1.9).filter((s) => s < w.e.len - SCREEN - 0.8);
}

const DIGITS: Record<string, number[][]> = {
  0: [[0.5, 0, 1.5, 0, 2, 0.7, 2, 3.3, 1.5, 4, 0.5, 4, 0, 3.3, 0, 0.7, 0.5, 0]],
  1: [[0.3, 3.2, 1.1, 4, 1.1, 0]],
  2: [[0, 3.3, 0.6, 4, 1.5, 4, 2, 3.4, 2, 2.6, 0, 0, 2, 0]],
  3: [[0.1, 3.6, 0.6, 4, 1.5, 4, 2, 3.4, 2, 2.7, 1.3, 2.1, 2, 1.5, 2, 0.6, 1.5, 0, 0.5, 0, 0, 0.5], [1.3, 2.1, 0.7, 2.1]],
  4: [[1.5, 0, 1.5, 4, 0, 1.2, 2, 1.2]],
  5: [[1.9, 4, 0.3, 4, 0.1, 2.1, 0.8, 2.5, 1.5, 2.5, 2, 1.9, 2, 0.7, 1.4, 0, 0.6, 0, 0, 0.5]],
  6: [[1.8, 3.7, 1.3, 4, 0.6, 4, 0, 3.2, 0, 0.6, 0.5, 0, 1.5, 0, 2, 0.6, 2, 1.7, 1.5, 2.3, 0.6, 2.3, 0, 1.7]],
  7: [[0, 4, 2, 4, 0.7, 0]],
  8: [[1, 2.1, 0.2, 2.7, 0.2, 3.5, 0.7, 4, 1.3, 4, 1.8, 3.5, 1.8, 2.7, 1, 2.1, 0, 1.4, 0, 0.6, 0.6, 0, 1.4, 0, 2, 0.6, 2, 1.4, 1, 2.1]],
};

function digits(m: MeshBuf, e: Edge, text: string, s: number, y: number, h: number, o: number) {
  const u = h / 4, adv = 3.1 * u, w = 0.3 * u;
  let x0 = s - (text.length * adv - 1.1 * u) / 2;
  for (const ch of text) {
    for (const p of DIGITS[ch]) for (let i = 2; i < p.length; i += 2) {
      const ax = x0 + p[i - 2] * u, ay = y - h / 2 + p[i - 1] * u, bx = x0 + p[i] * u, by = y - h / 2 + p[i + 1] * u;
      const l = Math.hypot(bx - ax, by - ay), dx = ((bx - ax) / l) * w, dy = ((by - ay) / l) * w;
      m.faceTo([at(e, ax - dx + dy, ay - dy - dx, o), at(e, bx + dx + dy, by + dy - dx, o), at(e, bx + dx - dy, by + dy + dx, o), at(e, ax - dx - dy, ay - dy + dx, o)], e.nx, 0, e.nz);
    }
    x0 += adv;
  }
}

const LEAF: Surf = { s: SURF.plain, c: 0x8a4634 };
const PANEL: Surf = { s: SURF.plain, c: 0x7a3c2e };
const BRASS: Surf = { s: SURF.plain, c: 0xe2c27a };

function leaf(k: MassSite, e: Edge, s: number, y: number, w: number, h: number, o: number, num: number) {
  const m = k.m, a = s - w / 2, b = s + w / 2, f = o + 0.012;
  m.paint(LEAF).wall(e, a, b, y, y + h, 0, 0, f);
  if (!k.close) return;
  m.paint(PANEL);
  for (const [p, q] of [[a + 0.13, s - 0.06], [s + 0.06, b - 0.13]]) {
    m.wall(e, p, q, y + 0.2, y + 0.85, 0, 0, f + 0.006);
    m.wall(e, p, q, y + 1.05, y + 1.5, 0, 0, f + 0.006);
  }
  m.paint(BRASS);
  m.wall(e, b - 0.12, b - 0.06, y + 0.95, y + 1.01, 0, 0, f + 0.05);
  m.wall(e, b - 0.11, b - 0.07, y + 1.12, y + 1.18, 0, 0, f + 0.01);
  digits(m, e, String(num), s, y + 1.76, 0.15, f + 0.008);
}

function porchLight(m: MeshBuf, e: Edge, c: number, y: number) {
  m.paint(STEEL).wall(e, c - 0.09, c + 0.09, y - 0.06, y + 0.3, 0, 0, 0.02);
  m.paint(LAMP).ebox(e, c - 0.07, c + 0.07, y, y + 0.22, 0.03, 0.17, 3);
  m.paint(STEEL).relief(e, c - 0.09, c + 0.09, y + 0.22, y + 0.27, 0.19);
}

function unitDoors(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nz < -0.9);
  if (!w) return;
  const m = k.m, e = w.e, deck = w.fit?.balconies.find((b) => b.access?.kind === 'gallery');
  const all = slots(w);
  all.forEach((s, i) => {
    const num = all.length - i;
    const door = k.doors.find((o) => Math.abs(o.s - s) < 1.2);
    if (door) {
      const y = door.ground + door.rise, a = door.s - door.w / 2, b = door.s + door.w / 2;
      leaf(k, e, door.s, y, door.w, door.h, 0.1, 100 + num);
      if (!k.lod) {
        m.paint(WHITE);
        m.relief(e, a - 0.13, a + 0.005, y - 0.2, y + door.h, 0.19, true); m.relief(e, b - 0.005, b + 0.13, y - 0.2, y + door.h, 0.19, true);
        m.relief(e, a - 0.15, b + 0.15, y + door.h - 0.005, y + door.h + 0.14, 0.21, true);
        porchLight(m, e, a - 0.45, y + 1.8);
      }
    }
    if (deck) {
      const y = deck.y + 0.06;
      leaf(k, e, s, y, 0.9, 2.05, 0.04, 200 + num);
      if (!k.lod) {
        m.paint(WHITE);
        m.relief(e, s - 0.55, s - 0.45, y, y + 2.05, 0.11, true); m.relief(e, s + 0.45, s + 0.55, y, y + 2.05, 0.11, true);
        m.relief(e, s - 0.55, s + 0.55, y + 2.05, y + 2.15, 0.12, true);
        porchLight(m, e, s - 0.85, y + 1.75);
      }
    }
  });
}

function stalls(k: MassSite, F: Frame) {
  const m = k.m, seg = k.lod ? 1 : 4, v0 = -0.75, len = 4.6, slant = 3.6;
  m.paint({ s: SURF.plain, c: 0xbdbab0 });
  const pt = (u: number, t: number, d: number) => { const U = u + slant * t + d, V = v0 - len * t; return P(F, U, ground(k, F, U, V) + 0.07, V); };
  for (let u = 4; u + slant < F.e.len - 1; u += 3.6) for (let i = 0; i < seg; i++) {
    const t0 = i / seg, t1 = (i + 1) / seg;
    m.faceTo([pt(u, t0, -0.06), pt(u, t0, 0.06), pt(u, t1, 0.06), pt(u, t1, -0.06)], 0, 1, 0);
  }
}

function lowerLevel(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9);
  if (!w) return;
  const m = k.m, e = w.e, win = k.detail.style.win;
  const g = k.groundY(...pt2(e, 8.3, 0.5)), top = g + 2.3, y = top + 0.1;
  m.paint({ s: SURF.stucco, c: 0xc08a84 }).wall(e, 6.0, e.len, g - 0.6, y, 0, 0, 0.02);
  for (const [a, b] of [[6.5, 8.1], [8.9, 10.5]]) {
    m.paint(WHITE).wall(e, a - 0.08, b + 0.08, g - 0.3, top + 0.06, 0, 0, 0.04);
    k.pane(e, a, b, g + 0.05, top, 0.06, win);
    if (k.lod === 0) m.paint(WHITE).wall(e, a, b, g + 1.0, g + 1.06, 0, 0, 0.07);
    if (k.lod === 0) m.paint(WHITE).relief(e, (a + b) / 2 - 0.04, (a + b) / 2 + 0.04, g, top, 0.09);
  }
  const o = 1.3;
  for (const [a, b] of [[6.1, 8.5], [8.6, 11.3]]) {
    const c = (a + b) / 2, r = y + 0.95;
    m.paint({ s: SURF.plain, c: 0x8a847c }).ebox(e, a, b, y, y + 0.07, 0, o);
    m.paint(STEEL);
    bar(k, at(e, a, y + 0.07, o), at(e, c, r, o), 0.06); bar(k, at(e, c, r, o), at(e, b, y + 0.07, o), 0.06);
    bar(k, at(e, c, r, o), at(e, c, r, 0), 0.06);
    if (!k.lod) m.beam(at(e, a, y + 0.1, o), at(e, b, y + 0.1, o), 0.04);
    if (b > e.len) bar(k, at(e, b, y + 0.07, 0), at(e, c, r, 0), 0.06);
    for (const s of [a + 0.04, b - 0.04]) m.ebox(e, s - 0.03, s + 0.03, g - 0.3, y, o - 0.07, o - 0.01, 3);
  }
}

function collide(k: MassSite) {
  if (k.index !== 0) return;
  const F = frameOf(k);
  if (!F) return;
  const m = k.m, foot = -1.5;
  box(m, F, 0, SCREEN, foot, F.top - F.base - 0.42, 0.02, 0.3, 1);
  box(m, F, -WEST - 0.14, -WEST + 0.14, foot, WTOP, V0, V1, 1);
  box(m, F, -2.9, -2.3, foot, 1.0, -0.1, 0.5, 1);
  box(m, F, -1.45, -0.15, foot, 1.4, OUT + 1.8, OUT + 3.5, 1);
}

export default {
  id: 'osm:way/618536004',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    for (const w of model.detail![0].walls) for (const b of w.fit?.balconies ?? []) {
      if (b.access?.kind !== 'gallery') continue;
      b.access.ends[1] = false;
      b.access.doors = slots(w);
      if (b.access.roof) b.access.roof.out = OUT;
      const st = w.style, [n, bw, a] = layout(0, w.e.len, st.bay, st.margin, st.win);
      const spots: number[] = [0.12];
      for (let i = 0; i < n; i++) for (const s of [a + (i + 0.5) * bw - 0.6, a + (i + 0.5) * bw + 2.2]) if (s < w.e.len - SCREEN - 0.2) spots.push(s);
      for (const c of model.columns ?? []) if (c.kind === 'porch_posts') c.at = spots;
    }
  },
  draw,
  collide,
} satisfies Site;
