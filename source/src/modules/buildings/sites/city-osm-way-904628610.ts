
import { SURF, at, pt2, type Door, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const CREAM: Surf = { s: SURF.plain, c: 0xe8e2cc }, BRICK: Surf = { s: SURF.brick2, c: 0x9c846c };
const SKIRT: Surf = { s: SURF.concrete, c: 0x8f8676 }, DECK: Surf = { s: SURF.wood, c: 0x857c6c };
const CHEEK: Surf = { s: SURF.wood, c: 0xa39b88 }, WALK: Surf = { s: SURF.concrete, c: 0xb8b5ad };
const DEP = 2.5, HALF = 0.85, BAY = 1.85;

function oval(k: MassSite, e: Edge, s: number, y: number, y0: number, y1: number) {
  if (k.col || k.lod > 1) return;
  const m = k.m, n = k.lod ? 10 : 20;
  const ring = (a: number, b: number, o: number): P3[] => Array.from({ length: n }, (_, i) => at(e, s + a * Math.cos((i / n) * 2 * Math.PI), y + b * Math.sin((i / n) * 2 * Math.PI), o));
  m.paint(CREAM).faceTo(ring(0.5, 0.62, 0.06), e.nx, 0, e.nz);
  m.paint({ s: SURF.glass, c: 0x3b4650 }).faceTo(ring(0.35, 0.47, 0.08), e.nx, 0, e.nz);
  m.paint(CREAM);
  const lite = k.lod > 0, w = 1.05;
  for (const x of [s - w, s + w - 0.1]) m.relief(e, x, x + 0.1, y0, y1, 0.05, lite);
  m.relief(e, s - w, s + w, y1 - 0.1, y1, 0.05, lite);
  if (lite) return;
  for (const [u, v, r] of [[1, 0, 0.46], [-1, 0, 0.46], [0, 1, 0.58]]) {
    const Q = (d: number, t: number) => at(e, s + u * d + v * t, y + v * d + u * t, 0.07);
    m.faceTo([Q(r, -0.06), Q(r + 0.2, -0.06), Q(r + 0.2, 0.06), Q(r, 0.06)], e.nx, 0, e.nz);
    m.faceTo([Q(r + 0.17, -0.06), Q(r + 0.27, -0.12), Q(r + 0.27, 0.12), Q(r + 0.17, 0.06)], e.nx, 0, e.nz);
  }
}

function porch(k: MassSite, d: Door) {
  const { m, lod } = k, e = d.wall.e, L = e.len, c = d.s, g = d.ground, floor = g + d.rise + 0.02, foot = g - 0.6;
  const ceil = floor + 2.35, beam = ceil + 0.24, po = DEP - 0.25;
  const P = (s: number, y: number, o: number) => at(e, s, y, o);
  const flat = (s0: number, s1: number, y: number, o0: number, o1: number, up = 1) => m.faceTo([P(s0, y, o0), P(s1, y, o0), P(s1, y, o1), P(s0, y, o1)], 0, up, 0);
  const n = Math.max(2, Math.round((floor - g) / 0.17)), t = 0.3, end = DEP + (n - 1) * t;
  const posts = [0.25, c - BAY, c + BAY, L - 0.25];
  const rails = () => {
    const R = (path: [number, number, number][]) => D.railing(k, d.wall, { path, kind: 'picket', h: 0.9, pitch: 4, color: CREAM });
    R([[0.25, floor, 0.05], [0.25, floor, po], [c - BAY, floor, po], [c - HALF - 0.1, floor, po]]);
    R([[c + HALF + 0.1, floor, po], [c + BAY, floor, po], [L - 0.25, floor, po], [L - 0.25, floor, 0.05]]);
  };
  if (k.col) {
    m.ebox(e, 0, L, foot, floor, 0, DEP, 1);
    m.faceTo([P(c - HALF, floor, DEP), P(c + HALF, floor, DEP), P(c + HALF, g, end + 0.2), P(c - HALF, g, end + 0.2)], 0, 1, 0);
    for (const s of posts) m.ebox(e, s - 0.22, s + 0.22, floor, ceil, po - 0.22, po + 0.22, 3);
    for (const s of [c - HALF - 0.1, c + HALF + 0.1]) m.faceTo([P(s, foot, DEP), P(s, foot, end), P(s, g + 0.9, end), P(s, floor + 0.9, DEP)], e.tx, 0, e.tz);
    rails();
    return end;
  }
  m.paint(SKIRT);
  if (lod === 2) m.wall(e, 0, L, foot, floor, 0, 0, DEP);
  else { m.ebox(e, 0.04, L - 0.04, foot, floor - 0.15, 0, DEP - 0.04, 3); m.paint(DECK).ebox(e, 0, L, floor - 0.15, floor, 0, DEP, 1); }
  if (lod < 2) {
    m.paint(DECK);
    for (let i = 1; i < n; i++) m.ebox(e, c - HALF, c + HALF, foot, floor - ((floor - g) * i) / n, DEP + (i - 1) * t, DEP + i * t, 1);
    m.paint(CHEEK);
    for (const s of [c - HALF - 0.1, c + HALF + 0.1]) {
      const a = s - 0.08, b = s + 0.08, hi = floor + 0.8, lo = g + 0.7;
      for (const [x, dir] of [[a, -1], [b, 1]]) m.faceTo([P(x, foot, po), P(x, foot, end), P(x, lo, end), P(x, hi, po)], e.tx * dir, 0, e.tz * dir);
      m.wall(e, a, b, foot, lo, 0, 0, end);
      m.paint(CREAM).faceTo([P(a - 0.03, hi + 0.02, po), P(b + 0.03, hi + 0.02, po), P(b + 0.03, lo + 0.02, end + 0.03), P(a - 0.03, lo + 0.02, end + 0.03)], 0, 1, 0);
      m.paint(CHEEK);
    }
  }
  rails();
  for (const s of posts) {
    const top = floor + 1.15;
    m.paint(BRICK);
    if (lod === 2) { m.wall(e, s - 0.25, s + 0.25, floor, top, 0, 0, po + 0.25); continue; }
    m.ebox(e, s - 0.25, s + 0.25, foot, top, po - 0.25, po + 0.29, 3);
    m.paint(CREAM).ebox(e, s - 0.3, s + 0.3, top, top + 0.1, po - 0.3, po + 0.34, lod ? 1 : 0);
    m.ebox(e, s - 0.11, s + 0.11, top + 0.1, ceil, po - 0.11, po + 0.11, 3);
    if (lod === 0) m.ebox(e, s - 0.15, s + 0.15, ceil - 0.12, ceil, po - 0.15, po + 0.15, 2);
  }
  const st = k.detail.style, A = -0.2, B = L + 0.2, O = DEP + 0.2, up = beam + 0.35;
  m.paint(CREAM);
  if (lod === 2) m.wall(e, A, B, ceil, beam, 0, 0, O); else m.ebox(e, A, B, ceil, beam, 0, O, 2);
  m.paint(st.roof);
  m.faceTo([P(A, beam, O), P(B, beam, O), P(B - 1.4, up, 0), P(A + 1.4, up, 0)], 0, 1, 0);
  m.faceTo([P(A, beam, O), P(A + 1.4, up, 0), P(A, beam, 0)], 0, 1, 0);
  m.faceTo([P(B, beam, O), P(B - 1.4, up, 0), P(B, beam, 0)], 0, 1, 0);
  const gw = 2.2, peak = beam + 0.62, f = O - 0.1;
  m.paint(st.wall).faceTo([P(c - gw, beam, f), P(c + gw, beam, f), P(c, peak, f)], e.nx, 0, e.nz);
  m.paint(st.roof);
  for (const x of [-1, 1]) m.faceTo([P(c + x * (gw + 0.15), beam - 0.03, f + 0.12), P(c, peak + 0.04, f + 0.12), P(c, peak + 0.04, 0), P(c + x * (gw + 0.15), beam - 0.03, 0)], 0, 1, 0);
  if (lod < 2) {
    m.paint(CREAM);
    for (const x of [-1, 1]) {
      const q = [P(c + x * (gw + 0.15), beam - 0.12, f + 0.13), P(c, peak - 0.12, f + 0.13), P(c, peak + 0.06, f + 0.13), P(c + x * (gw + 0.15), beam + 0.06, f + 0.13)];
      m.faceTo(q, e.nx, 0, e.nz);
    }
  }
  return end;
}

function walk(k: MassSite, d: Door, from: number) {
  const e = d.wall.e, to = -157.8 + 169.9, n = k.lod ? 1 : 5;
  const G = (s: number, o: number): P3 => { const [x, z] = pt2(e, s, o); return [x, k.groundY(x, z) + 0.05, z]; };
  k.m.paint(WALK);
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
    k.m.faceTo([G(d.s - 0.7, a), G(d.s + 0.7, a), G(d.s + 0.7, b), G(d.s - 0.7, b)], 0, 1, 0);
  }
}

function build(k: MassSite) {
  const d = D.mainDoor(k);
  if (!d) return;
  if (!k.model.b.parts?.length) return;
  D.budget(k, [2000, 300, 100]);
  const end = porch(k, d);
  if (k.col) return;
  if (k.lod < 2) walk(k, d, end - 0.2);
  oval(k, d.wall.e, d.s, k.model.base + 5.6, k.model.base + 4.3, k.mass.y1 - 0.25);
  D.entrance(k, d, { kind: 'casing', color: 0xe8e2cc });
  D.eaves(k, D.outerWalls(k), { color: 0xe8e2cc });
}

export default {
  id: 'osm:way/904628610',
  arrange(city, model, reg) { if (model.b.parts?.length) D.prepare(city, model, reg, { doors: 'main', noSteps: true }); },
  draw: build,
  collide: build,
} satisfies Site;
