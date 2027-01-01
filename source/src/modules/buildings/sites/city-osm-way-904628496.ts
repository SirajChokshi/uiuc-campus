import { SURF, at, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const WHITE = { s: SURF.plain, c: 0xf1efe8 };
const DECK = { s: SURF.plain, c: 0x8a8f94 };
const SHINGLE = { s: SURF.shingle, c: 0x6c6e72 };

function backPorch(k: MassSite) {
  const d = k.doors.find((o) => !o.main);
  if (!d) return;
  const e = d.wall.e, m = k.m, lod = k.lod;
  const P = (s: number, y: number, o: number): P3 => at(e, s, y, o);
  const box = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, open = 1) => m.ebox(e, s0, s1, y0, y1, o0, o1, open);
  const floor = d.ground + d.rise, foot = d.ground - 0.5, dep = 1.8;
  const a = d.s - 1.3, b = d.s + 2.39, end = d.s + 4.19, sa = d.s - 0.7, sb = d.s + 0.7;
  const n = Math.max(1, Math.round(d.rise / 0.17)), r = d.rise / n, t = 0.3;
  const ceil = k.mass.y0 + 2.9, hi = k.mass.y0 + 3.45, lo = ceil + 0.18, out = dep + 0.25;
  m.paint(DECK);
  box(a, b, foot, floor, 0, dep);
  if (k.col) {
    m.faceTo([P(sa, floor, dep), P(sb, floor, dep), P(sb, d.ground, dep + n * t), P(sa, d.ground, dep + n * t)], e.nx, 2, e.nz);
  } else if (lod < 2) {
    for (let i = 1; i < n; i++) box(sa, sb, foot, floor - i * r, dep + (i - 1) * t, dep + i * t);
  }
  m.paint(WHITE);
  if (lod < 2 || k.col) for (const s of [a + 0.1, sb + 0.1]) box(s - 0.08, s + 0.08, floor, ceil, dep - 0.18, dep - 0.02, 3);
  if (k.col) return;
  const s0 = a - 0.2, s1 = end + 0.2;
  m.paint(SHINGLE);
  m.faceTo([P(s0, hi, 0), P(s1, hi, 0), P(s1, lo, out), P(s0, lo, out)], e.nx, 3, e.nz);
  m.paint(WHITE);
  m.faceTo([P(s0, ceil, 0), P(s1, ceil, 0), P(s1, ceil, out), P(s0, ceil, out)], 0, -1, 0);
  m.wall(e, s0, s1, ceil, lo, s0, ceil, out);
  if (lod < 2) for (const [s, g] of [[s0, -1], [s1, 1]]) m.faceTo([P(s, ceil, 0), P(s, ceil, out), P(s, lo, out), P(s, hi, 0)], e.tx * g, 0, e.tz * g);
}

export default {
  id: 'osm:way/904628496',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: (o) => !o.main, noSteps: (o) => !o.main }); },
  draw(k) {
    backPorch(k);
    const d = k.doors.find((o) => o.main);
    if (!d || k.lod === 2) return;
    const e = d.wall.e, m = k.m, y = d.ground + d.rise + 2.95, h = 1.9, r = 1.2, o = d.depth + 0.2;
    const A = at(e, d.s - h, y, o), B = at(e, d.s + h, y, o), C = at(e, d.s, y + r, o);
    const A2 = at(e, d.s - h, y, 0), B2 = at(e, d.s + h, y, 0), C2 = at(e, d.s, y + r, 0);
    m.paint({ s: SURF.siding, c: 0x6f9cc8 }).faceTo([A, B, C], e.nx, 0, e.nz);
    m.paint({ s: SURF.shingle, c: 0x6c6e72 });
    m.faceTo([A, C, C2, A2], -e.tx, 1, -e.tz); m.faceTo([B, C, C2, B2], e.tx, 1, e.tz);
    m.paint({ s: SURF.plain, c: 0xf1efe8 });
    m.beam(A, C, 0.2); m.beam(B, C, 0.2); m.beam(A, B, 0.22);
  },
  collide: backPorch,
} satisfies Site;
