import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE: Surf = { s: SURF.plain, c: 0xebe9e2 };
const GLASS: Surf = { s: SURF.glass, c: 0x4e5c56 };
const LEAD: Surf = { s: SURF.plain, c: 0x3c3e3a };
const GREEN: Surf = { s: SURF.plain, c: 0x3a4a40 };
const BRACE: Surf = { s: SURF.plain, c: 0x7c8c72 };
const STONE: Surf = { s: SURF.concrete, c: 0xc4beb2 };
const STEP: Surf = { s: SURF.concrete, c: 0xb0a898 };
const FRONT = edgeAB([1389.2, 723.6], [1401.4, 723.6]);
const RISE = 2.6, HALF = 0.95, SPLIT = 7.55, LEFT = 0.8;

const quad = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) => k.m.wall(e, s0, s1, y0, y1, s0, y0, d);
const bar = (k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, d: number) => (k.lod ? quad(k, e, s0, s1, y0, y1, d) : k.m.relief(e, s0, s1, y0, y1, d));

function stoop(k: MassSite) {
  const o = k.doors[0];
  if (!o) return;
  const m = k.m, e = o.wall.e, c = o.s, floor = o.ground + o.rise, back = o.seat ?? 0, n = 4, r = o.rise / n, land = 0.6, t = 0.32;
  if (k.lod === 2 && !k.col) { m.paint(STEP).ebox(e, c - HALF - 0.4, c + HALF + 0.4, o.ground - 0.6, floor, 0, 1.2, 1); return; }
  m.paint(STEP).ebox(e, c - HALF, c + HALF, o.ground - 0.6, floor, back, land, 1);
  for (let i = 1; i < n; i++) m.ebox(e, c - HALF, c + HALF, o.ground - 0.6, floor - i * r, land + (i - 1) * t, land + i * t, 1);
  const end = land + (n - 1) * t, top = floor + 0.55;
  for (const d of [-1, 1]) {
    const s = c + d * (HALF + 0.22);
    m.paint(k.detail.style.wall).ebox(e, s - 0.22, s + 0.22, o.ground - 0.6, top, 0, end, 1);
    if (k.lod < 2 && !k.col) m.paint(STONE).ebox(e, s - 0.26, s + 0.26, top, top + 0.09, 0, end + 0.04);
  }
}

function oval(k: MassSite, e: Edge, s: number, y: number, rx: number, ry: number, d: number) {
  const n = k.lod ? 8 : 18;
  const p: P3[] = Array.from({ length: n }, (_, i) => at(e, s + rx * Math.cos((i / n) * 6.2832), y + ry * Math.sin((i / n) * 6.2832), d));
  k.m.faceTo(p, e.nx, 0, e.nz);
}

function entry(k: MassSite) {
  const o = k.doors[0], m = k.m, e = o.wall.e, c = o.s, y = o.ground + o.rise, top = k.model.base + 3.05, d = (o.seat ?? 0) + 0.22;
  m.paint(WHITE);
  quad(k, e, c - HALF, c + HALF, y, top, d);
  const h = top - y, mid = y + h * 0.6, ry = h * 0.3;
  for (const [s, rx, q] of [[0, 0.28, ry], [-0.73, 0.1, ry * 0.82], [0.73, 0.1, ry * 0.82]]) {
    m.paint(LEAD); oval(k, e, c + s, mid, rx + 0.035, q + 0.035, d + 0.01);
    m.paint(GLASS); oval(k, e, c + s, mid, rx, q, d + 0.02);
    if (k.lod) continue;
    m.paint({ s: SURF.plain, c: 0x8e9a90 });
    const w = rx * 0.55, v = q * 0.45, z = d + 0.03;
    const pts: [number, number][] = [[0, v], [w, 0], [0, -v], [-w, 0]];
    for (let i = 0; i < 4; i++) {
      const [a, b] = pts[i], [f, g] = pts[(i + 1) % 4];
      m.faceTo([at(e, c + s + a, mid + b, z), at(e, c + s + f, mid + g, z), at(e, c + s + f * 0.8, mid + g * 0.9, z), at(e, c + s + a * 0.8, mid + b * 0.9, z)], e.nx, 0, e.nz);
    }
    quad(k, e, c + s - 0.008, c + s + 0.008, mid - q, mid + q, z);
  }
  if (k.lod) return;
  m.paint({ s: SURF.plain, c: 0x8c8a82 });
  for (const s of [-0.52, 0.52]) quad(k, e, c + s - 0.02, c + s + 0.02, y, top, d + 0.01);
  m.paint({ s: SURF.metal, c: 0x8a7440 }).ebox(e, c - 0.44, c - 0.38, y + 0.95, y + 1.1, d, d + 0.07);
  m.paint(GREEN).relief(e, c - HALF - 0.1, c + HALF + 0.1, top, top + 0.14, 0.06);
  const [lx, lz] = pt2(e, c - 1.3, 0.16), ly = top - 0.75;
  m.paint({ s: SURF.metal, c: 0x2a2a2a }).ebox(e, c - 1.33, c - 1.27, ly, ly + 0.3, 0, 0.12);
  m.paint({ s: SURF.lamp, c: 0xe8d8b0 }).cyl(lx, ly, lz, 0.07, 0.09, 0.26, 6);
  m.paint({ s: SURF.metal, c: 0x2a2a2a }).cyl(lx, ly + 0.26, lz, 0.11, 0.02, 0.1, 6);
}


function sash(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, d: number, hung: boolean) {
  const m = k.m, t = 0.06, l = a + t, r = b - t, lo = y0 + t, hi = y1 - t, mid = hung ? (lo + hi) / 2 : lo;
  m.paint(WHITE); quad(k, e, a, b, y0, y1, d);
  k.pane(e, l, r, lo, hi, d + 0.01, { ...k.detail.style.win, frame: 0x2e3a40 }, MODE.punched);
  m.paint(WHITE);
  if (hung) quad(k, e, l, r, mid - 0.03, mid + 0.03, d + 0.02);
  for (const q of [1, 2]) { const s = l + ((r - l) * q) / 3; quad(k, e, s - 0.016, s + 0.016, mid, hi, d + 0.02); }
}

function windows(k: MassSite) {
  const m = k.m, e = FRONT, t = 0.12, sw = 0.74, gap = 0.12;
  for (const [c, n, y, h] of [[3.2, 4, 1.55, 1.4], [9.9, 3, 1.6, 1.65]]) {
    const w = n * sw + (n - 1) * gap, a = c - w / 2, b = c + w / 2, y0 = k.model.base + y, y1 = y0 + h;
    m.paint(GREEN);
    bar(k, e, a - t, b + t, y1, y1 + t, 0.1); bar(k, e, a - t, a, y0, y1, 0.1); bar(k, e, b, b + t, y0, y1, 0.1);
    for (let i = 1; i < n; i++) { const u = a + i * (sw + gap); bar(k, e, u - gap, u, y0, y1, 0.08); }
    m.paint(n === 3 ? STONE : GREEN);
    bar(k, e, a - t - (n === 3 ? 0.1 : 0), b + t + (n === 3 ? 0.1 : 0), y0 - 0.12, y0, 0.14);
    for (let i = 0; i < n; i++) { const u = a + i * (sw + gap); sash(k, e, u, u + sw, y0, y1, 0.02, true); }
  }
}

function brace(k: MassSite, s: number, top: number, drop = 0.65) {
  const P = (y: number, d: number) => at(FRONT, s, y, d);
  k.m.paint(BRACE);
  k.m.beam(P(top - 0.08, 0), P(top - 0.08, 0.75), 0.15);
  k.m.beam(P(top - drop, 0.06), P(top, 0.06), 0.15);
  k.m.beam(P(top - drop + 0.05, 0.08), P(top - 0.12, 0.6), 0.13);
}

function gable(k: MassSite) {
  const m = k.m, eave = k.mass.y1, L = FRONT.len, mid = L / 2, pitch = RISE / mid;
  const roofAt = (s: number) => eave + pitch * Math.min(s, L - s);
  if (k.lod === 2) return;
  m.paint({ s: SURF.plain, c: 0xd8cfc4 });
  for (const { q, rake } of k.detail.roof.eaves) {
    if (!rake || q[2][2] < 723.6) continue;
    const F = (p: P3, h: number): P3 => [p[0], p[1] + h, p[2] + 0.06];
    m.faceTo([F(q[3], -0.28), F(q[2], -0.28), F(q[2], 0.02), F(q[3], 0.02)], 0, 0, 1);
  }
  m.paint(GREEN); bar(k, FRONT, LEFT, SPLIT, eave - 0.2, eave + 0.02, 0.08);
  const g0 = eave + 0.6, g1 = g0 + 0.8;
  m.paint(GREEN); bar(k, FRONT, mid - 1.05, mid + 1.05, g0 - 0.16, g1 + 0.16, 0.04);
  for (const c of [mid - 0.46, mid + 0.46]) sash(k, FRONT, c - 0.38, c + 0.38, g0, g1, 0.05, false);
  if (k.lod) return;
  for (const s of [0.3, 3.2, L - 3.2, L - 0.3]) brace(k, s, roofAt(s) - 0.05);
  brace(k, mid, roofAt(mid) - 0.12, 0.6);
  if (!k.close) return;
  m.paint({ s: SURF.plain, c: shade(0x9fb48c, 0.86) });
  const w = 0.3, row = 0.24;
  for (let j = 0; j < 10; j++) {
    const y = eave + 0.1 + j * row, inset = (j * row + 0.3) / pitch;
    for (let s = mid - Math.floor((mid - inset) / w) * w + (j % 2) * w * 0.5; s + w < L - inset; s += w) {
      if (s + w > mid - 1.1 && s < mid + 1.1 && y > g0 - 0.2 && y < g1 + 0.25) continue;
      const P = (u: number, v: number) => at(FRONT, s + u * w, y + v, 0.02);
      m.faceTo([P(0, 0.06), P(0.5, 0), P(1, 0.06)], 0, 0, 1);
    }
  }
}

function lattice(k: MassSite) {
  const m = k.m, y = k.model.base, a = LEFT + 0.1, b = 5.2, y0 = y - 0.3, y1 = y + 0.6;
  m.paint({ s: SURF.plain, c: 0x5a564e }); quad(k, FRONT, a, b, y0, y1, 0.02);
  m.paint(WHITE); bar(k, FRONT, a - 0.05, b + 0.05, y1, y1 + 0.1, 0.06);
  if (k.lod) { quad(k, FRONT, a, b, y0, y1, 0.03); return; }
  const h = y1 - y0, t = 0.05;
  for (let s = a - h; s < b; s += 0.22) for (const dir of [1, -1]) {
    const u0 = Math.max(0, a - s), u1 = Math.min(h, b - s - t);
    if (u1 - u0 < 0.05) continue;
    const Y = (u: number) => (dir > 0 ? y0 + u : y1 - u), d = dir > 0 ? 0.035 : 0.04;
    m.faceTo([at(FRONT, s + u0, Y(u0), d), at(FRONT, s + u0 + t, Y(u0), d), at(FRONT, s + u1 + t, Y(u1), d), at(FRONT, s + u1, Y(u1), d)], 0, 0, 1);
  }
}

function walk(k: MassSite) {
  const o = k.doors[0], x = at(o.wall.e, o.s, 0)[0], n = k.lod ? 4 : 12, z0 = 725.0, z1 = 743.4;
  const P = (dx: number, i: number): P3 => { const z = z0 + ((z1 - z0) * i) / n; return [x + dx, k.groundY(x + dx, z) + 0.07, z]; };
  k.m.paint({ s: SURF.concrete, c: 0x9a968e });
  for (let i = 0; i < n; i++) k.m.faceTo([P(-0.75, i), P(0.75, i), P(0.75, i + 1), P(-0.75, i + 1)], 0, 1, 0);
}

export default {
  id: 'osm:way/897350434',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', noLamp: 'all' });
    for (const o of model.doors ?? []) {
      o.rise = 0.75;
      const e = o.wall.e;
      model.terraces = [...(model.terraces ?? []), { at: pt2(e, o.s, 1), tx: e.tx, tz: e.tz, hw: 0.3, hd: 0.3, top: o.ground + o.rise }];
    }
  },
  draw(k) {
    if (!k.doors[0]) return;
    stoop(k); gable(k);
    if (k.lod === 2) return;
    entry(k); windows(k); lattice(k); walk(k);
  },
  collide: stoop,
} satisfies Site;
