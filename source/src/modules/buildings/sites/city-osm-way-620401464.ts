import { SURF, at, pt2, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CONC: Surf = { s: SURF.concrete, c: 0xb4b0a6 };
const ASPHALT: Surf = { s: SURF.concrete, c: 0x7c7a76 };
const GREEN: Surf = { s: SURF.plain, c: 0x2f4a3a };
const DARK: Surf = { s: SURF.plain, c: 0x2e3033 };
const LAMP: Surf = { s: SURF.lamp, c: 0xfff0d8 };
const LINE: Surf = { s: SURF.plain, c: 0xe8e6de };

const G = (k: MassSite, e: Edge, s: number, o: number) => { const [x, z] = pt2(e, s, o); return k.groundY(x, z); };
const on = (k: MassSite, e: Edge, s: number, o: number, up: number): P3 => at(e, s, G(k, e, s, o) + up, o);

function pave(k: MassSite, e: Edge, paint: Surf, s0: number, s1: number, o0: number, o1: number, up = 0.07) {
  const m = k.m.paint(paint), ns = k.lod ? 1 : Math.ceil((s1 - s0) / 3), no = k.lod ? 1 : Math.ceil((o1 - o0) / 3), r = 0.5;
  const cuts = (a: number, b: number, n: number) => [a - r, ...Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n), b + r];
  const S = cuts(s0, s1, ns), O = cuts(o0, o1, no);
  const q = (i: number, j: number) => on(k, e, S[i], O[j], i === 0 || j === 0 || i === S.length - 1 || j === O.length - 1 ? -0.1 : up);
  for (let i = 0; i < S.length - 1; i++) for (let j = 0; j < O.length - 1; j++) m.faceTo([q(i, j), q(i + 1, j), q(i + 1, j + 1), q(i, j + 1)], 0, 1, 0);
}

function lamp(k: MassSite, e: Edge, s: number, y: number) {
  k.m.paint(DARK).relief(e, s - 0.13, s + 0.13, y - 0.2, y + 0.2, 0.16, k.lod > 0);
  k.m.paint(LAMP).wall(e, s - 0.09, s + 0.09, y - 0.14, y + 0.1, 0, 0, 0.175);
}

function entry(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  const { m } = k, e = d.wall.e, c = d.s, y = d.ground + d.rise, top = k.model.base + 2.95;
  D.canopy(k, d.wall, { s0: c - 2.0, s1: c + 2.0, y: top, depth: 1.3, h: 0.32, color: GREEN, under: 0xd8d4ca });
  const w = 1.3, run = 1.2, foot = Math.min(y, G(k, e, c, run) + 0.04);
  m.paint(CONC);
  m.faceTo([at(e, c - w, y, 0), at(e, c + w, y, 0), at(e, c + w, foot, run), at(e, c - w, foot, run)], 0, 1, 0);
  for (const g of [-1, 1]) m.faceTo([at(e, c + g * w, y - 0.6, 0), at(e, c + g * w, y - 0.6, run), at(e, c + g * w, foot, run), at(e, c + g * w, y, 0)], e.tx * g, 0, e.tz * g);
  if (k.col || k.lod === 2) return;
  pave(k, e, CONC, c - 1.8, c + 1.8, 0, 1.25, 0.04);
  D.entrance(k, d, { kind: 'modern', head: 'plain', transom: 0.35, color: { s: SURF.plain, c: 0x8d8f8c } });
  const b = k.model.base;
  m.paint(DARK).relief(e, c - 2.48, c + 2.48, b + 3.52, b + 4.43, 0.05, true);
  for (const g of [-1, 1]) lamp(k, e, c + g * 1.7, b + 2.3);
  if (k.lod) return;
  m.paint(LAMP);
  for (const g of [-1.1, 1.1]) m.faceTo([at(e, c + g - 0.25, top - 0.02, 0.6), at(e, c + g + 0.25, top - 0.02, 0.6), at(e, c + g + 0.25, top - 0.02, 0.85), at(e, c + g - 0.25, top - 0.02, 0.85)], 0, -1, 0);
}

function parking(k: MassSite) {
  const w = k.detail.walls.find((q) => q.e.nx < -0.9);
  if (!w || k.col) return;
  const e = w.e, { m } = k, s0 = 3.2, bw = 2.8, n = 4, o0 = 2.0, o1 = 7.6, up = 0.07;
  pave(k, e, ASPHALT, s0 - 0.2, s0 + n * bw + 0.2, o0, o1, up);
  if (k.lod === 2) return;
  pave(k, e, CONC, -1.0, s0 + n * bw + 0.2, 0.2, o0, up + 0.02);
  const flat = (a: number, b: number, p: number, q: number) => m.faceTo([on(k, e, a, p, up + 0.03), on(k, e, b, p, up + 0.03), on(k, e, b, q, up + 0.03), on(k, e, a, q, up + 0.03)], 0, 1, 0);
  m.paint(LINE);
  for (let i = 0; i <= n; i++) flat(s0 + i * bw - 0.06, s0 + i * bw + 0.06, o0 + 0.1, o1 - 0.4);
  for (const s of D.piers(k, w)) lamp(k, e, s, k.model.base + 3.4);
  if (k.lod) return;
  m.paint(CONC);
  for (let i = 0; i < n; i++) {
    const c = s0 + (i + 0.5) * bw, g = G(k, e, c, o0 + 0.6);
    m.ebox(e, c - 0.9, c + 0.9, g, g + up + 0.12, o0 + 0.5, o0 + 0.7, 1);
  }
}

function build(k: MassSite) {
  if (k.index !== 0) return;
  entry(k);
  parking(k);
  if (k.col || k.lod === 2) return;
  const walls = D.outerWalls(k);
  D.head(k, D.windows(k, walls), { kind: 'soldier', color: { s: k.detail.style.wall.s, c: k.detail.style.wall.c } });
}

export default {
  id: 'osm:way/620401464',
  keepCorrections: true,
  arrange(city, model, reg) { D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
