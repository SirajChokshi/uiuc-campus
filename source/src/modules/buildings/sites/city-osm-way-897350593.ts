
import { FIN } from '../realism/roofwork-kit.ts';
import { MODE, SURF, at, edgeAB, pt2, type Edge, type MassSite, type P3, type Site } from './_api.ts';
import * as D from './_city-0-kit.ts';

const X0 = 1185.6, XW = 1192.0, X1 = 1197.2, Z0 = 535.6, ZM = 538.6, Z1 = 545.9, BRICK = 3.3;
const E = edgeAB([X1, Z1], [X1, ZM]), N = edgeAB([XW, Z0], [X0, Z0]), S = edgeAB([X0, Z1], [XW, Z1]);
const RUNS: [Edge, number, number][] = [
  [E, 0, E.len], [edgeAB([X1, ZM], [XW, ZM]), 0, X1 - XW], [edgeAB([XW, ZM], [XW, Z0]), 0, ZM - Z0],
  [N, 0, N.len], [edgeAB([X0, Z0], [X0, Z1]), 0, Z1 - Z0], [edgeAB([X0, Z1], [X1, Z1]), 0, X1 - X0],
];
const TRIM = { s: SURF.wood, c: 0x6a4442 }, FRAME = 0xe8e4dc;

function light(k: MassSite, e: Edge, a: number, b: number, y0: number, y1: number, o: number) {
  const w = b - a, h = y1 - y0;
  const id = k.kit.id(`i415-${w.toFixed(2)}-${h.toFixed(2)}`, { ...k.detail.style.win, mode: MODE.punched, floorH: h, w, h, sill: 0, recess: 0.04, cols: 1, rows: 2, group: 1, trimBits: 0, band: 0, lift: 0, frame: FRAME, frameW: 0.06, lit: 0.45 });
  k.m.paint({ s: SURF.plain, c: FRAME }, id, w).wall(e, a, b, y0, y1, 0, 0, o);
}

function upper(k: MassSite, e: Edge, c: number, y0: number, y1: number) {
  const m = k.m;
    const a = c - 0.4, b = a + 0.8;
    if (k.lod < 2) {
      m.paint(TRIM).wall(e, a - 0.1, b + 0.1, y0 - 0.08, y1 + 0.12, 0, 0, 0.04);
      if (k.lod === 0) { m.ebox(e, a - 0.14, b + 0.14, y0 - 0.12, y0 - 0.04, 0, 0.1); m.ebox(e, a - 0.14, b + 0.14, y1 + 0.1, y1 + 0.18, 0, 0.09); }
    }
    light(k, e, a, b, y0, y1, 0.055);
}
function pair(k: MassSite, e: Edge, gap: number) {
  const y0 = k.mass.y1 - 1.2;
  for (const g of [-1, 1]) upper(k, e, e.len / 2 + g * gap, y0, y0 + 1.6);
}

function bay(k: MassSite) {
  const m = k.m, st = k.detail.style, B = k.mass.y0, c = 2.75, top = B + 2.85, d = 0.85;
  if (k.col) { m.ebox(E, c - 1.3, c + 1.3, B - 0.5, top, 0, d); return; }
  const ring = (g: number): [number, number][] => [[c - 1.6 - g, 0], [c - 1.0 - g / 2, d + g], [c + 1.0 + g / 2, d + g], [c + 1.6 + g, 0]];
  const edge = (r: [number, number][], i: number) => edgeAB(pt2(E, ...r[i]), pt2(E, ...r[i + 1]));
  const r = ring(0), q = ring(0.12);
  for (let i = 0; i < 3; i++) {
    const e = edge(r, i), n = i === 1 ? 2 : 1, w = e.len / n;
    m.paint(st.wall).wall(e, 0, e.len, B - 0.5, top, 0, B - 0.5, 0);
    for (let j = 0; j < n; j++) {
      const a = j * w + 0.17, b = (j + 1) * w - 0.17;
      if (k.lod < 2) m.paint(TRIM).wall(e, a - 0.07, b + 0.07, B + 1.02, B + 2.62, 0, 0, 0.015);
      light(k, e, a, b, B + 1.1, B + 2.55, 0.03);
    }
    const f = edge(q, i);
    m.paint(TRIM).wall(f, 0, f.len, top, top + 0.16, 0, 0, 0);
  }
  const P = (p: [number, number], y: number): P3 => at(E, p[0], y, p[1]);
  m.paint(TRIM).faceTo(q.map((p) => P(p, top)), 0, -1, 0);
  const y = top + 0.16, hi = top + 0.55, L = P([c - 0.9, 0], hi), R = P([c + 0.9, 0], hi);
  m.paint(st.roof, k.fine ? FIN.slope : 0);
  m.faceTo([P(q[1], y), P(q[2], y), R, L], E.nx, 1, E.nz);
  m.faceTo([P(q[0], y), P(q[1], y), L], -E.tx, 1, -E.tz);
  m.faceTo([P(q[2], y), P(q[3], y), R], E.tx, 1, E.tz);
}

function draw(k: MassSite) {
  if (k.mass.part !== 0) return;
  const m = k.m, y = k.mass.y0 + BRICK, T = k.mass.y1;
  const siding = k.detail.roof.walls[0]?.surf ?? { s: SURF.siding, c: 0xb08a88 };
  for (const [e, a, b] of RUNS) {
    m.paint(siding).wall(e, a, b, y, T, a, y, 0.02);
    if (k.lod < 2) m.paint(TRIM).wall(e, a, b, y - 0.06, y + 0.1, a, y, 0.035);
  }
  pair(k, E, 0.85); pair(k, N, 0.75);
  if (k.lod < 2) pair(k, S, 0.75);
  const lo = y + 0.45, hi = T - 0.4;
  upper(k, RUNS[1][0], 1.5, lo, hi);
  if (k.lod < 2) {
    for (const c of [3, 7.3]) upper(k, RUNS[4][0], c, lo, hi);
    for (const c of [8, 10.2]) upper(k, RUNS[5][0], c, lo, hi);
  }
  m.paint(k.detail.style.wall).box(1190.6, T + 0.8, 539.0, 0.6, 2.5, 0.8);
  if (k.lod < 2) m.paint({ s: SURF.concrete, c: 0x8c8680 }).box(1190.6, T + 3.3, 539.0, 0.7, 0.1, 0.9, 1, 0, 0);
  bay(k);
  const door = D.mainDoor(k);
  if (door) { D.entrance(k, door, { kind: 'casing', color: TRIM }); D.hood(k, door, { kind: 'gable', width: 1.9, depth: 1.0 }); }
}

export default {
  id: 'osm:way/897350593', keepCorrections: true,
  arrange(city, model, reg) {
    const R = model.detail?.[0]?.roof;
    if (R) R.eaves = R.eaves.filter((v) => v.rake || v.q.some((p) => p[0] > XW + 0.5)).map((v) => (v.rake ? v : { ...v, q: v.q.map((p) => [Math.max(p[0], XW), p[1], p[2]] as P3) as typeof v.q }));
    D.prepare(city, model, reg, { doors: 'main', fits: (k, d) => D.hood(k, d, { kind: 'gable', width: 1.9, depth: 1.0 }) }); },
  draw, collide: (k: MassSite) => { if (k.mass.part === 0) bay(k); },
} satisfies Site;
