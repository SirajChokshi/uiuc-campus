import { SURF, edgeAB, pt2, type MassSite, type Model, type P3, type Site, type Surf, type XZ } from './_api.ts';

const X0 = 1507.1, XW = 1512.8, X1 = 1517.9, XC = (X0 + XW) / 2;
const ZN = 5.8, ZM = 8.4, ZS = 16, ZR = 12.6;
const MAIN = 3.3, FRONT = 1.6, O = 0.4;
const KM = MAIN / (ZR - ZM), KS = MAIN / (ZS - ZR), KF = FRONT / (XW - XC);
const WALK_END = -0.7;
const WALK: Surf = { s: SURF.concrete, c: 0xaaa59b };
const JOINT: Surf = { s: SURF.plain, c: 0x8a867e };

const main = (z: number) => MAIN - (z < ZR ? KM : KS) * Math.abs(z - ZR);
const front = (x: number) => FRONT - KF * Math.abs(x - XC);

function crossRoof(model: Model) {
  const d = model.detail?.[0];
  if (!d || d.roof.shape !== 'gabled') return;
  const R = d.roof, y = R.eave;
  const M = (x: number, z: number): P3 => [x, y + main(z), z];
  const F = (x: number, z: number): P3 => [x, y + front(x), z];
  const V = M(XC, ZM + FRONT / KM);
  const faces: P3[][] = [
    [M(X0, ZS), M(X1, ZS), M(X1, ZR), M(X0, ZR)],
    [M(XW, ZM), M(X1, ZM), M(X1, ZR), M(XW, ZR)],
    [M(XW, ZM), M(XW, ZR), M(XC, ZR), V],
    [M(X0, ZM), V, M(XC, ZR), M(X0, ZR)],
    [F(X0, ZN), F(X0, ZM), V, F(XC, ZN)],
    [F(XW, ZM), F(XW, ZN), F(XC, ZN), V],
  ];
  const end = (a: XZ, b: XZ, rise: number, h = Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) => {
    const e = edgeAB(a, b), m = pt2(e, h);
    const piece = { e, pts: [[a[0], y, a[1]], [b[0], y, b[1]], [m[0], y + rise, m[1]]] as P3[] };
    return { piece, end: { e, pieces: [piece], base: y, apex: h, top: y + rise, s0: 0, s1: e.len, segs: [{ s0: 0, y0: y, s1: h, y1: y + rise }, { s0: h, y0: y + rise, s1: e.len, y1: y }] } };
  };
  const ends = [end([XW, ZN], [X0, ZN], FRONT), end([X1, ZS], [X1, ZM], MAIN, ZS - ZR), end([X0, ZM], [X0, ZS], MAIN, ZR - ZM)];
  const strip = (P: (x: number, z: number) => P3, a: XZ, b: XZ, dx: number, dz: number, rake = true) => ({ rake, q: [P(...a), P(...b), P(b[0] + dx, b[1] + dz), P(a[0] + dx, a[1] + dz)] });
  const k = (O * KF) / KM;
  const eaves = [
    strip(M, [X0 - O, ZS], [X1 + O, ZS], 0, O, false),
    { rake: false, q: [M(X1 + O, ZM), M(XW, ZM), M(XW + O, ZM - k), M(X1 + O, ZM - k)] },
    { rake: false, q: [F(XW, ZM), F(XW, ZN - O), F(XW + O, ZN - O), F(XW + O, ZM - k)] },
    strip(F, [X0, ZN - O], [X0, ZM], -O, 0, false),
    strip(F, [X0 - O, ZN], [XC, ZN], 0, -O), strip(F, [XW + O, ZN], [XC, ZN], 0, -O),
    strip(M, [X1, ZS + O], [X1, ZR], O, 0), strip(M, [X1, ZM - k], [X1, ZR], O, 0),
    strip(M, [X0, ZS + O], [X0, ZR], -O, 0), strip(M, [X0, ZM - O], [X0, ZR], -O, 0),
  ];
  d.roof = {
    ...R, faces, eaves, walls: ends.map((g) => g.piece), top: y + MAIN, withGable: undefined,
    ridges: [[M(X0, ZR), M(X1, ZR)], [F(XC, ZN), V]],
    heightAt: (x, z) => y + Math.max(0, main(z), z < ZR ? front(x) : 0),
  };
  for (const w of d.walls) if (w.e.nx < -0.9 || w.e.nz < -0.9 || (w.e.nx > 0.9 && w.e.len < 4)) (w.fit ??= { cuts: [], panels: [], balconies: [], shades: [], crests: [], portals: [], dormers: [], bows: [], bands: [], crossings: [] }).cuts.push({ s0: 0, s1: w.e.len, y0: -900, y1: -899 });
  for (const w of d.walls) for (const D of w.fit?.dormers ?? []) {
    const dy = y + KM * D.inset - D.y;
    D.y += dy; D.head += dy;
    if (D.lights) D.lights = { ...D.lights, y: D.lights.y + dy };
    D.back = Math.min(ZR - ZM, (D.head - y + D.rise) / KM + 0.2);
  }
  const lit = d.gables?.find((g) => g.lights);
  if (lit?.lights) {
    const L = lit.lights;
    d.gables = ends.slice(1).map((g) => ({ under: lit.under, end: g.end, lights: { ...L, a: g.end.apex - (L.n * L.bw) / 2 } }));
  }
}

function cornerPorch(model: Model) {
  const o = model.doors?.find((q) => q.kind === 'porch');
  if (!o?.cols) return;
  const deck = o.ground + o.rise, ceiling = deck + o.h + 0.12, L = o.wall.e.len;
  o.cols.at = [0.3, o.s - 1.1, L - 0.25];
  o.cols.y0 = deck; o.cols.h = ceiling - deck;
  o.fit = { ceiling, beam: 0.2, pitch: 0.35, gable: 0 };
}

function chimney(k: MassSite) {
  const x = 1514.7, z = 13.0, y = k.detail.roof.eave + MAIN + 0.7, foot = k.detail.roof.heightAt(x, z) - 0.8;
  k.m.paint({ s: SURF.brick, c: 0x7a4a3e }).box(x, foot, z, 0.7, y - foot, 0.6);
  if (k.lod < 2) k.m.paint(WALK).box(x, y, z, 0.8, 0.1, 0.7);
}

function walk(k: MassSite) {
  if (k.lod > 1) return;
  const o = k.doors.find((q) => q.main);
  if (!o) return;
  const e = o.wall.e, m = k.m, from = o.depth + Math.ceil(o.rise / 0.17) * 0.32 - 0.3, to = e.a[1] - WALK_END;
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
  id: 'osm:way/904628519',
  keepCorrections: true,
  arrange(_city, model) { crossRoof(model); cornerPorch(model); },
  draw(k) { chimney(k); walk(k); },
} satisfies Site;
