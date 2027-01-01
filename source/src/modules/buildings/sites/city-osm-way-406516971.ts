import { MODE, SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const TIMBER: Surf = { s: SURF.plain, c: 0x94504c };
const STONE: Surf = { s: SURF.dressed, c: 0xd8ceb8 };
const STONE2: Surf = { s: SURF.dressed, c: shade(0xd8ceb8, 0.8) };
const CREAM: Surf = { s: SURF.plain, c: 0xd9d5c8 };
const SLOPE = 4.8 / 4.5;
const face = (k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) => k.m.wall(e, a, b, y0, y1, a, y0, o);

function grid(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o: number, cols: number, transom = false) {
  const m = k.m, w = s1 - s0, h = y1 - y0;
  const id = k.kit.id(`howard|${w.toFixed(2)}|${h.toFixed(2)}|${cols}`, { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.03, cols: cols * 2, rows: 4, group: 1, trimBits: 0, frame: CREAM.c, frameW: 0.04, trim: CREAM.c, lift: 0.6 });
  m.paint(CREAM, id, w).wall(e, s0, s1, y0, y1, 0, 0, o);
  if (k.lod === 2) return;
  const f = 0.05, q = o + 0.02;
  m.paint(CREAM);
  face(k, e, s0 - f, s1 + f, y1, y1 + f, q); face(k, e, s0 - f, s1 + f, y0 - f, y0, q);
  face(k, e, s0 - f, s0, y0, y1, q); face(k, e, s1, s1 + f, y0, y1, q);
  for (let i = 1; i < cols; i++) face(k, e, s0 + (w * i) / cols - 0.03, s0 + (w * i) / cols + 0.03, y0, y1, q);
  if (transom) face(k, e, s0, s1, y1 - h * 0.25 - 0.04, y1 - h * 0.25 + 0.04, q);
  if (k.lod === 0) m.paint(STONE2).ebox(e, s0 - 0.1, s1 + 0.1, y0 - 0.15, y0 - f, o - 0.03, o + 0.07);
}

function dormer(k: MassSite, e: Edge, c: number, w: number, gabled: boolean) {
  const m = k.m, y = k.mass.y1, roof = k.detail.style.roof, o = gabled ? -0.8 : -0.6, h = gabled ? 1.4 : 2.3;
  const foot = y - o * SLOPE, head = foot + h, back = Math.max(-4.3, -(head - y) / SLOPE - 0.2), a = c - w / 2, b = c + w / 2;
  m.paint(gabled ? TIMBER : { s: SURF.plain, c: 0x5a4a44 }).ebox(e, a, b, y - 0.6, head, back, o, 3);
  m.paint(TIMBER); face(k, e, a, b, y - 0.6, head, o + 0.01);
  if (gabled) {
    const top = head + 0.8, far = Math.max(-4.4, -(top - y) / SLOPE - 0.2);
    m.faceTo([at(e, a, head, o), at(e, b, head, o), at(e, c, top, o)], e.nx, 0, e.nz);
    m.paint(roof);
    for (const s of [a - 0.12, b + 0.12]) m.faceTo([at(e, s, head - 0.1, o + 0.15), at(e, c, top + 0.05, o + 0.15), at(e, c, top + 0.05, far), at(e, s, head - 0.1, far)], 0, 1, 0);
  } else {
    m.paint(roof).ebox(e, a - 0.15, b + 0.15, head, head + 0.15, back, o + 0.3);
    grid(k, edgeAB(pt2(e, a, o - 1.6), pt2(e, a, o - 0.3)), 0, 1.3, foot + 1.3, head - 0.25, 0.03, 2);
    grid(k, edgeAB(pt2(e, b, o - 0.3), pt2(e, b, o - 1.6)), 0, 1.3, foot + 1.3, head - 0.25, 0.03, 2);
  }
  grid(k, e, a + 0.25, b - 0.25, foot + 0.25, head - 0.25, o + 0.03, gabled ? 2 : 3);
}

function apron(k: MassSite, e: Edge, a: number, b: number) {
  const y = k.mass.y1, d = 2.75, m = k.m.paint(k.detail.style.roof);
  m.faceTo([at(e, a, y + 0.02, d), at(e, b, y + 0.02, d), at(e, b, y + 1.2 * SLOPE, -1.2), at(e, a, y + 1.2 * SLOPE, -1.2)], 0, 1, 0);
}

function portal(k: MassSite) {
  const m = k.m;
  for (const d of k.doors) {
    const e = d.wall.e, c = d.s, b = d.ground + d.rise, t = b + d.h, r = d.w / 2 - 0.03, j = 0.42, o = d.depth + 0.04, top = t + 0.4;
    m.paint(STONE);
    m.relief(e, c - r - j, c - r, b - 0.05, top, o);
    m.relief(e, c + r, c + r + j, b - 0.05, top, o);
    m.relief(e, c - r, c + r, t - 0.06, top, o);
    m.relief(e, c - r - j - 0.06, c + r + j + 0.06, top, top + 0.1, o + 0.07);
    const ny = top + 0.25;
    m.relief(e, c - 0.95, c + 0.95, ny, ny + 0.28, 0.05);
    if (k.lod === 0) k.signs.push({ text: 'HOWARD', p: at(e, c, ny + 0.14, 0.07), nx: e.nx, nz: e.nz, w: 1.8, h: 0.24, fg: 0x6e6656, bg: 0xd2c8b2, serif: true, lit: false });
    if (k.lod === 2) continue;
    const n = k.lod ? 3 : 6, rise = 0.42, apex = t - 0.04;
    const Y = (u: number) => apex - rise * (0.35 * u + 0.65 * Math.pow(u, 4));
    for (const q of [-1, 1]) for (let i = 0; i < n; i++) {
      const u0 = i / n, u1 = (i + 1) / n;
      const P = (u: number, y: number, z: number): P3 => at(e, c + q * u * r, y, z);
      m.paint(STONE).faceTo([P(u0, Y(u0), o), P(u1, Y(u1), o), P(u1, t, o), P(u0, t, o)], e.nx, 0, e.nz);
      m.paint(STONE2).faceTo([P(u0, Y(u0), o), P(u1, Y(u1), o), P(u1, Y(u1), 0), P(u0, Y(u0), 0)], 0, -1, 0);
      if (!k.lod) m.paint(STONE2).faceTo([P(u0, Y(u0) + 0.06, o + 0.01), P(u1, Y(u1) + 0.06, o + 0.01), P(u1, Y(u1) + 0.12, o + 0.01), P(u0, Y(u0) + 0.12, o + 0.01)], e.nx, 0, e.nz);
    }
    if (k.lod) continue;
    m.paint(STONE2);
    for (const q of [-1, 1]) {
      face(k, e, Math.min(c + q * (r + 0.06), c + q * (r + 0.12)), Math.max(c + q * (r + 0.06), c + q * (r + 0.12)), b, Y(1) + 0.12, o + 0.01);
      face(k, e, Math.min(c + q * (r + 0.26), c + q * (r + 0.32)), Math.max(c + q * (r + 0.26), c + q * (r + 0.32)), b, top - 0.1, o + 0.01);
    }
    face(k, e, c - r - 0.32, c + r + 0.32, top - 0.16, top - 0.1, o + 0.01);
  }
}

export default {
  id: 'osm:way/406516971',
  keepCorrections: true,
  style(st) { st.bands = false; },
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none' });
    for (const d of model.doors ?? []) if (d.kind === 'recess') d.depth = 0.45;
  },
  draw(k) {
    const { m, mass, detail } = k, part = mass.part ?? 0;
    if (part === 0) {
      for (const w of detail.walls) {
        const e = w.e;
        if (e.nx < -0.5) grid(k, e, e.len / 2 - 1.1, e.len / 2 + 1.1, mass.y0 + 5.0, mass.y0 + 7.2, 0.03, 3, true);
        if (Math.abs(e.nz) < 0.5) continue;
        const S = (x: number) => (x - e.a[0]) * e.tx;
        apron(k, e, Math.min(S(1582.8), S(1587)), Math.max(S(1582.8), S(1587)));
        if (k.lod === 2) continue;
        dormer(k, e, S(1576.8), 2.6, false);
        dormer(k, e, S(1593.0), 2.6, false);
        dormer(k, e, S(1583.9), 1.4, true);
        dormer(k, e, S(1585.9), 1.4, true);
      }
    }
    if (part === 3) portal(k);
    if (part > 4) for (const w of detail.walls) {
      const e = w.e;
      if (w.runs[0].clear < 1) continue;
      if (mass.kind === 'wing') {
        const L = e.len, g = Math.min(0.5, L * 0.17), n = Math.max(3, Math.round((L - 2 * g) / 0.5));
        for (const [lo, hi] of [[0.6, 2.2], [3.7, 5.6], [6.9, 8.8]]) grid(k, e, g, L - g, mass.y0 + lo, mass.y0 + hi, 0.03, n, true);
      }
      if (Math.abs(e.nz) < 0.5 || k.lod === 2) continue;
      for (const s of [0, e.len]) {
        const x = e.a[0] + e.tx * s;
        if (x > 1576 && x < 1594) m.paint(detail.style.wall).ebox(e, s - 0.08, s + 0.08, mass.y0 - 0.5, mass.y1, -0.05, 0.22, 3);
      }
    }
    if (k.lod === 2) return;
    for (const g of detail.gables ?? []) {
      const { e, s0, s1, base, apex, top } = g.end;
      m.paint(TIMBER);
      for (const s of [s0, s1]) m.beam(at(e, s, base, 0.3), at(e, apex, top, 0.3), 0.3);
      m.ebox(e, s0, s1, base - 0.05, base + 0.22, 0, 0.12);
    }
  },
} satisfies Site;
