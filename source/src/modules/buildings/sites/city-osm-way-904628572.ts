import { SURF, edgeAB, pt2, type Edge, type MassSite, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X0 = 1350.2, X1 = 1359.6, XC = (X0 + X1) / 2;
const ZN = 69.5, ZR = 74.9, ZC = 80.3, ZS = 83.6;
const FRONT = 2.55, CROSS = 3.0, O = 0.35;
const KF = FRONT / (X1 - XC), KC = CROSS / (ZC - ZR);
const WALK_END = 94.8;
const WALK: Surf = { s: SURF.concrete, c: 0xaaa59b };
const JOINT: Surf = { s: SURF.plain, c: 0x8a867e };

const front = (x: number) => FRONT - KF * Math.abs(x - XC);
const cross = (z: number) => CROSS - KC * Math.abs(z - ZR);

function crossRoof(model: Model) {
  const i = model.masses.findIndex((q) => q.part === 0), d = model.detail?.[i];
  if (!d || d.roof.shape !== 'gabled') return;
  const R = d.roof, y = R.eave;
  const F = (x: number, z: number): P3 => [x, y + front(x), z];
  const C = (x: number, z: number): P3 => [x, y + cross(z), z];
  const zv = ZC - FRONT / KC, V = C(XC, zv);
  const faces: P3[][] = [
    [C(X0, ZN), C(X1, ZN), C(X1, ZR), C(X0, ZR)],
    [C(X0, ZC), V, C(XC, ZR), C(X0, ZR)],
    [V, C(X1, ZC), C(X1, ZR), C(XC, ZR)],
    [F(X0, ZC), F(X0, ZS), F(XC, ZS), V],
    [F(X1, ZS), F(X1, ZC), V, F(XC, ZS)],
  ];
  const end = (a: XZ, b: XZ, rise: number) => {
    const e = edgeAB(a, b), h = e.len / 2, m = pt2(e, h);
    const piece = { e, pts: [[a[0], y, a[1]], [b[0], y, b[1]], [m[0], y + rise, m[1]]] as P3[] };
    return { piece, end: { e, pieces: [piece], base: y, apex: h, top: y + rise, s0: 0, s1: e.len, segs: [{ s0: 0, y0: y, s1: h, y1: y + rise }, { s0: h, y0: y + rise, s1: e.len, y1: y }] } };
  };
  const ends = [end([X0, ZS], [X1, ZS], FRONT), end([X1, ZC], [X1, ZN], CROSS), end([X0, ZN], [X0, ZC], CROSS)];
  const rake = (P: (x: number, z: number) => P3, a: XZ, b: XZ, dx: number, dz: number) => ({ rake: true, q: [P(...a), P(...b), P(b[0] + dx, b[1] + dz), P(a[0] + dx, a[1] + dz)] });
  const level = (P: (x: number, z: number) => P3, a: XZ, b: XZ, dx: number, dz: number) => ({ ...rake(P, a, b, dx, dz), rake: false });
  const eaves = [
    level(C, [X1 + O, ZN], [X0 - O, ZN], 0, -O),
    level(F, [X1, ZS + O], [X1, ZC], O, 0),
    level(F, [X0, ZC], [X0, ZS + O], -O, 0),
    rake(F, [X0 - O, ZS], [XC, ZS], 0, O), rake(F, [X1 + O, ZS], [XC, ZS], 0, O),
    rake(C, [X1, ZC + O], [X1, ZR], O, 0), rake(C, [X1, ZN - O], [X1, ZR], O, 0),
    rake(C, [X0, ZN - O], [X0, ZR], -O, 0), rake(C, [X0, ZC + O], [X0, ZR], -O, 0),
  ];
  d.roof = {
    ...R, faces, eaves, walls: ends.map((g) => g.piece), top: y + CROSS, withGable: undefined,
    ridges: [[C(X0, ZR), C(X1, ZR)], [V, F(XC, ZS)]],
    heightAt: (x, z) => y + Math.max(0, cross(z), z > ZR ? front(x) : 0),
  };
  const east = d.walls.find((w) => w.e.nx > 0.9);
  if (east) (east.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: 1.2, s1: ZS - ZC + 0.5, y0: -900, y1: -899 });
  const lit = d.gables?.find((g) => g.lights);
  if (lit?.lights) {
    const L = lit.lights;
    d.gables = ends.map((g) => ({ under: lit.under, end: g.end, lights: { ...L, a: g.end.apex - (L.n * L.bw) / 2 } }));
  }
}

function lowPorch(model: Model) {
  const o = model.doors?.find((q) => q.kind === 'porch');
  if (!o) return;
  const deck = o.ground + o.rise, ceiling = deck + o.h + 0.15;
  if (o.cols) { o.cols.y0 = deck; o.cols.h = ceiling - deck; }
  o.fit = { ceiling, beam: 0.22, pitch: 0.4, gable: 0 };
}

function walk(k: MassSite) {
  if (k.lod > 1) return;
  const o = k.doors.find((q) => q.main);
  if (!o) return;
  const e: Edge = o.wall.e, m = k.m, from = o.depth + Math.ceil(o.rise / 0.17) * 0.32 - 0.3, to = WALK_END - e.a[1];
  const n = Math.ceil((to - from) / (k.lod ? 5 : 1.4));
  const P = (s: number, out: number, dy = 0.05): P3 => { const [x, z] = pt2(e, o.s + s, out); return [x, k.groundY(x, z) + dy, z]; };
  for (let i = 0; i < n; i++) {
    const a = from + ((to - from) * i) / n, b = from + ((to - from) * (i + 1)) / n;
    m.paint(WALK).faceTo([P(-0.7, a), P(0.7, a), P(0.7, b), P(-0.7, b)], 0, 1, 0);
    if (k.lod) continue;
    for (const s of [-0.7, 0.7]) m.faceTo([P(s, a, -0.25), P(s, b, -0.25), P(s, b), P(s, a)], e.tx * s, 0, e.tz * s);
    if (i) m.paint(JOINT).faceTo([P(-0.7, a, 0.058), P(0.7, a, 0.058), P(0.7, a + 0.03, 0.058), P(-0.7, a + 0.03, 0.058)], 0, 1, 0);
  }
}

export default {
  id: 'osm:way/904628572',
  keepCorrections: true,
  arrange(city, model, reg) {
    D.prepare(city, model, reg, { doors: 'none', bands: true });
    crossRoof(model);
    lowPorch(model);
  },
  draw: walk,
} satisfies Site;
