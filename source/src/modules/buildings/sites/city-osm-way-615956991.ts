
import { SURF, at, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf, type Wall } from './_api.ts';
import * as D from './_city-0-kit.ts';

const G = 4.2, F = 3.95;
const CREAM: Surf = { s: SURF.plain, c: 0xe2dccb };
const BEIGE: Surf = { s: SURF.stucco, c: 0xbfae90 };
const STONE: Surf = { s: SURF.dressed, c: 0xd8cfba };
const RAIL: Surf = { s: SURF.metal, c: 0xa89878 };
const DARK: Surf = { s: SURF.glass, c: 0x1e2124 };
const SHINGLE: Surf = { s: SURF.shingle, c: 0x3b3532 };
const WALK: Surf = { s: SURF.concrete, c: 0xb5b0a6 };
const LAMP: Surf = { s: SURF.lamp, c: 0xffe2b0 };

const front = (k: MassSite): Wall | undefined => k.detail.walls.filter((w) => !w.ring && w.e.nz > 0.9).sort((a, b) => b.e.len - a.e.len)[0];
const S = (e: Edge, m: number) => ((1311 + m - e.a[0]) * e.tx + (-549.4 - m * 0.01 - e.a[1]) * e.tz);

function quad(k: MassSite, e: Edge, q: [number, number, number][], ds: number, dy: number, dout: number) {
  k.m.faceTo(q.map(([s, y, o]): P3 => at(e, s, y, o)), e.tx * ds + e.nx * dout, dy, e.tz * ds + e.nz * dout);
}
function box(k: MassSite, e: Edge, s0: number, s1: number, y0: number, y1: number, o0: number, o1: number) {
  if (k.lod === 0 || k.col) k.m.ebox(e, s0, s1, y0, y1, o0, o1);
  else k.m.relief(e, s0, s1, y0, y1, o1, k.lod === 2);
}

const COLS = 1.8, OUT = 0.7, SPRING = 2.75, RISE = 1.0;

function entrance(k: MassSite, e: Edge, c: number, y: number) {
  const { m } = k, n = k.lod === 0 ? 14 : k.lod === 1 ? 8 : 4, dep = 1.15, t = 0.24;
  const arc = (i: number, grow: number, o: number): [number, number, number] => {
    const a = (Math.PI * i) / n;
    return [c + (COLS + grow) * Math.cos(a), y + SPRING + (RISE + grow) * Math.sin(a), o];
  };
  for (let i = 0; i < n; i++) {
    const mid = (Math.PI * (i + 0.5)) / n, cs = Math.cos(mid), sn = Math.sin(mid);
    m.paint(SHINGLE); quad(k, e, [arc(i, t + 0.1, 0), arc(i + 1, t + 0.1, 0), arc(i + 1, t + 0.1, dep + 0.08), arc(i, t + 0.1, dep + 0.08)], cs, sn, 0);
    quad(k, e, [arc(i, t, dep + 0.08), arc(i + 1, t, dep + 0.08), arc(i + 1, t + 0.1, dep + 0.08), arc(i, t + 0.1, dep + 0.08)], 0, 0, 1);
    if (k.lod === 0) quad(k, e, [arc(i, t, dep), arc(i + 1, t, dep), arc(i + 1, t, dep + 0.08), arc(i, t, dep + 0.08)], -cs, -sn, 0);
    m.paint(CREAM); quad(k, e, [arc(i, 0, dep), arc(i + 1, 0, dep), arc(i + 1, t, dep), arc(i, t, dep)], 0, 0, 1);
    quad(k, e, [arc(i, 0, 0), arc(i + 1, 0, 0), arc(i + 1, 0, dep), arc(i, 0, dep)], -cs, -sn, 0);
    m.paint(DARK);
    const a = arc(i, -0.2, 0.04), b = arc(i + 1, -0.2, 0.04);
    quad(k, e, [[a[0], y + 2.7, 0.04], [b[0], y + 2.7, 0.04], [b[0], Math.max(b[1], y + 2.7), 0.04], [a[0], Math.max(a[1], y + 2.7), 0.04]], 0, 0, 1);
  }
  for (const g of [-1, 1]) {
    const s = c + g * COLS, p = at(e, s, 0, OUT);
    m.paint(CREAM).cyl(p[0], y - 0.3, p[2], 0.21, 0.2, SPRING + 0.3, k.lod === 0 ? 12 : 6, false);
    const w0 = g < 0 ? s - 0.6 : s - 0.3, w1 = g < 0 ? s + 0.3 : s + 0.6;
    box(k, e, w0, w1, y + SPRING - 0.05, y + SPRING + 0.2, 0, dep + 0.1);
    m.paint(SHINGLE); box(k, e, w0, w1, y + SPRING + 0.2, y + SPRING + 0.28, 0, dep + 0.1);
    m.paint(CREAM); box(k, e, s - 0.3, s + 0.3, y + SPRING - 0.2, y + SPRING - 0.05, 0, dep);
    if (k.lod === 0) {
      m.paint(STONE).box(p[0], y - 0.3, p[2], 0.52, 0.5, 0.52, e.tx, e.tz);
      m.paint({ s: SURF.plain, c: 0x7a3b32 }).cyl(p[0], y + 0.2, p[2], 0.23, 0.23, 0.06, 12, false);
    }
  }
  if (k.lod === 0) {
    const p = at(e, c, 0, 0.5), top = y + SPRING + RISE;
    m.paint({ s: SURF.plain, c: 0x26282a }).cyl(p[0], top - 0.3, p[2], 0.02, 0.02, 0.32, 4, false);
    m.paint({ s: SURF.plain, c: 0xe8e6e0 }).cyl(p[0], top - 0.55, p[2], 0.13, 0.13, 0.26, 8);
  }
}

function balcony(k: MassSite, w: Wall, c: number, width: number, f: number) {
  const { m } = k, e = w.e, a = c - width / 2, b = c + width / 2, d = 1.9, ch = 1.1, th = 0.32, top = f + 0.15;
  m.paint(CREAM); box(k, e, a, b, f - 0.28, top, 0, d);
  for (const g of [-1, 1]) {
    const o = g < 0 ? a : b, i = o - g * ch, j = o - g * th;
    const lo = Math.min(o, i), hi = Math.max(o, i), l2 = Math.min(o, j), h2 = Math.max(o, j);
    m.paint(BEIGE);
    box(k, e, lo, hi, top, top + 1.1, d - th, d);
    if (k.lod < 2) box(k, e, l2, h2, top, top + 1.1, 0, d - th);
    if (k.lod < 2) {
      m.paint(CREAM);
      box(k, e, lo - 0.03, hi + 0.03, top + 1.1, top + 1.28, d - th - 0.03, d + 0.03);
      box(k, e, l2 - 0.03, h2 + 0.03, top + 1.1, top + 1.28, 0, d - th - 0.03);
    }
  }
  if (k.lod === 2) return;
  m.paint(BEIGE); box(k, e, a + ch, b - ch, top, top + 0.12, d - 0.15, d);
  D.railing(k, w, { path: [[a + ch, top + 0.1, d - 0.08], [b - ch, top + 0.1, d - 0.08]], kind: 'picket', h: 0.95, color: RAIL });
  if (k.lod === 0) m.paint(LAMP).relief(e, a + ch + 0.1, a + ch + 0.25, top + 2.1, top + 2.3, 0.12);
}

function draw(k: MassSite) {
  const w = front(k);
  if (!w || k.index !== 0) return;
  const e = w.e, y = k.mass.y0, { m } = k, door = D.mainDoor(k);
  const c = door && door.wall === w ? door.s : S(e, 7.5);
  entrance(k, e, c, door ? door.ground : y);
  for (const [mid, width] of [[2.6, 4.3], [15.5, 5.0]]) for (const f of [G, G + F]) balcony(k, w, S(e, mid), width, y + f + 0.1);
  for (const p of w.fit?.portals ?? []) {
    const r = 0.55, n = k.lod === 0 ? 6 : 2;
    m.paint(STONE);
    for (const g of [-1, 1]) {
      const s = g < 0 ? p.s0 : p.s1, cs = s - g * r, cy = p.top - r;
      for (let i = 0; i < n; i++) {
        const A = (Math.PI / 2) * (i / n), B = (Math.PI / 2) * ((i + 1) / n);
        quad(k, e, [[s, p.top, 0.02], [cs + g * r * Math.cos(A), cy + r * Math.sin(A), 0.02], [cs + g * r * Math.cos(B), cy + r * Math.sin(B), 0.02]], 0, 0, 1);
      }
    }
  }
  if (k.lod === 2) return;
  const drive = w.fit?.portals[0], p0 = c - COLS - 0.6, p1 = (drive?.s1 ?? S(e, 17.6)) + 0.3;
  const g0 = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.06, z]; };
  m.paint(WALK);
  for (let i = 0; i < 5; i++) for (let j = 0; j < 2; j++) {
    const a = p0 + ((p1 - p0) * i) / 5, b = p0 + ((p1 - p0) * (i + 1)) / 5;
    m.faceTo([g0(a, j * 2.2), g0(b, j * 2.2), g0(b, j * 2.2 + 2.2), g0(a, j * 2.2 + 2.2)], 0, 1, 0);
  }
  const brick: Surf = { s: k.detail.style.wall.s, c: shade(k.detail.style.wall.c, 0.82) };
  const cap = (w.fit?.portals[0]?.top ?? y + 3.2) + 0.02;
  for (const [a, b] of [[0, c - COLS - 0.3], [c + COLS + 0.3, e.len]]) {
    m.paint(STONE).relief(e, a, b, cap, cap + 0.22, 0.08);
    m.paint(k.detail.style.wall).wall(e, a, b, cap + 0.22, y + G + 0.02, a, 0, 0.02);
    m.paint(brick).wall(e, a, b, cap + 0.22, cap + 0.45, a, 0, 0.04);
  }
  const wins = D.windows(k, w, { where: (o) => o.y0 > y + G });
  for (const o of wins) {
    m.paint(brick).relief(e, o.s0 - 0.08, o.s1 + 0.08, o.y1, o.y1 + 0.26, 0.04);
    if (o.height < 2.5 && o.width > 1.3) m.paint({ s: SURF.plain, c: 0xe9e4d6 }).wall(e, o.s - 0.05, o.s + 0.05, o.y0, o.y1, 0, 0, o.o + 0.01);
    if (o.height < 2.5) m.paint(STONE).relief(e, o.s0 - 0.06, o.s1 + 0.06, o.y0 - 0.1, o.y0, 0.08);
  }
  for (const cr of w.fit?.crests ?? []) {
    const g = cr.gable, L = g?.lights;
    if (!g || !L) continue;
    const s = L.a + L.bw / 2, cy = L.y + L.win.sill + L.win.h / 2, ge = g.end.e, r = L.win.w / 2;
    const P = (t: number, d: number, o: number): [number, number, number] => [s + Math.cos(t) * d, cy + Math.sin(t) * d, o];
    const n = k.lod ? 10 : 20;
    m.paint(brick);
    for (let i = 0; i < n; i++) { const A = (2 * Math.PI * i) / n, B = (2 * Math.PI * (i + 1)) / n; quad(k, ge, [P(A, r + 0.04, 0.03), P(B, r + 0.04, 0.03), P(B, r + 0.28, 0.03), P(A, r + 0.28, 0.03)], 0, 0, 1); }
    m.paint(STONE);
    for (let i = 0; i < 4; i++) {
      const t = (i * Math.PI) / 2, ri = r + 0.02, ro = r + 0.34, o = 0.09;
      const q = (z: number) => [P(t - 0.12, ri, z), P(t + 0.12, ri, z), P(t + 0.15, ro, z), P(t - 0.15, ro, z)];
      const F0 = q(0), F1 = q(o);
      quad(k, ge, F1, 0, 0, 1);
      if (k.lod) continue;
      for (let j = 0; j < 4; j++) {
        const l = (j + 1) % 4, ms = (F1[j][0] + F1[l][0]) / 2 - (s + Math.cos(t) * (r + 0.19)), my = (F1[j][1] + F1[l][1]) / 2 - (cy + Math.sin(t) * (r + 0.19));
        quad(k, ge, [F0[j], F0[l], F1[l], F1[j]], ms, my, 0);
      }
    }
  }
  D.eaves(k, w, { fascia: 0.3, color: { s: SURF.plain, c: 0xb9ae98 } });
}

function collide(k: MassSite) {
  const w = front(k);
  if (!w || k.index !== 0) return;
  const e = w.e, door = D.mainDoor(k), c = door && door.wall === w ? door.s : S(e, 7.5);
  for (const g of [-1, 1]) k.m.ebox(e, c + g * COLS - 0.22, c + g * COLS + 0.22, k.mass.y0 - 0.3, k.mass.y0 + SPRING, OUT - 0.22, OUT + 0.22);
}

export default {
  id: 'osm:way/615956991',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main' }); },
  draw,
  collide,
} satisfies Site;
