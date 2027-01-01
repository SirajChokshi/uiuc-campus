
import { SURF, at, edgeAB, type MassSite, type MeshBuf, type P3, type Site, type Surf } from './_api.ts';
import * as D from './_city-0-kit.ts';

const S = (s: number, c: number): Surf => ({ s, c });
const BRICK = S(SURF.brick, 0xc8a88c), CAP = S(SURF.concrete, 0x9c9488), FLUE = S(SURF.plain, 0x8a7c70);
const WALK = S(SURF.concrete, 0xc2b29c), RISER = S(SURF.concrete, 0xb0a28e), CURB = S(SURF.concrete, 0xb3a592);
const TRIM = S(SURF.plain, 0xb5ab98);
const N = edgeAB([1545.8, 1394.8], [1518.6, 1394.8]);
const WS = 16.4, MID = 6.2, END = 11.8, TREADS = 5;

const P = (s: number, y: number, o: number): P3 => at(N, s, y, o);
const ground = (k: MassSite, s: number, o: number) => { const p = at(N, s, 0, o); return k.groundY(p[0], p[2]); };

function chimney(k: MassSite) {
  const m = k.m, x0 = 1531.4, x1 = 1535.8, z = 1401.6, d = 1.2, y = k.model.base + 4.0, top = k.model.base + 5.65;
  m.paint(BRICK).box((x0 + x1) / 2, y, z, x1 - x0, top - y, d);
  if (k.lod === 2) return;
  m.box((x0 + x1) / 2, top - 0.24, z, x1 - x0 + 0.08, 0.16, d + 0.08, 1, 0, 0);
  m.paint(CAP).box((x0 + x1) / 2, top - 0.08, z, x1 - x0 + 0.12, 0.1, d + 0.12, 1, 0, 0);
  m.paint(FLUE);
  for (const x of [1531.8, 1534.4, 1535.0]) m.box(x, top + 0.02, z, 0.42, 0.24, 0.42);
}

function slab(m: MeshBuf, a: number, b: number, o0: number, o1: number, y0: number, y1: number, sides: boolean, front: Surf, paint: Surf) {
  m.paint(paint).faceTo([P(a, y0, o0), P(b, y0, o0), P(b, y1, o1), P(a, y1, o1)], 0, 1, 0);
  m.paint(front);
  const tilt = front === RISER ? 0.35 : 0.6, out = Math.sqrt(1 - tilt * tilt);
  const v = m.nv;
  for (const [s, y] of [[a, y1 - 0.45], [b, y1 - 0.45], [b, y1], [a, y1]]) { const p = P(s, y, o1); m.v(p[0], p[1], p[2], N.nx * out, tilt, N.nz * out, s, y); }
  m.q(v, v + 1, v + 2, v + 3);
  if (!sides) return;
  m.paint(paint);
  for (const [s, d] of [[a, -1], [b, 1]]) m.faceTo([P(s, y0 - 0.45, o0), P(s, y1 - 0.45, o1), P(s, y1, o1), P(s, y0, o0)], N.tx * d, 0, N.tz * d);
}

function walk(k: MassSite) {
  const m = k.m, g = (o: number) => Math.max(ground(k, WS - 0.8, o), ground(k, WS + 0.8, o)), lift = 0.06;
  const y0 = g(0) + lift, ym = g(MID) + lift + 0.12, ye = g(END) + lift;
  slab(m, 15.3, 17.5, -0.8, 0.3, y0, y0, true, WALK, WALK);
  const y3 = g(3.2) + lift;
  slab(m, WS - 0.75, WS + 0.75, 0.3, 3.2, y0, y3, true, WALK, WALK);
  slab(m, WS - 0.75, WS + 0.75, 3.2, MID, y3, ym, true, RISER, WALK);
  const n = k.lod ? 1 : TREADS, L = (END - MID) / n, drop = (ym - ye) / (n + 0.5);
  if (k.lod) { slab(m, WS - 0.9, WS + 0.9, MID, END, ym, ye, true, WALK, WALK); return; }
  for (let i = 0; i < n; i++) {
    const o0 = MID + L * i, o1 = o0 + L, y = Math.max(ym - drop * (i + 1), g(o0) + 0.03);
    slab(m, WS - 0.78, WS + 0.78, o0, o1, y, y, false, RISER, WALK);
  }
  for (const d of [-1, 1]) {
    const a = WS + d * 0.78, b = WS + d * 0.92;
    slab(m, Math.min(a, b), Math.max(a, b), MID, END, ym, ye + 0.02, true, CURB, CURB);
  }
}

function bands(k: MassSite) {
  const wall = D.wallsFacing(k, 'N')[0];
  if (!wall || k.lod === 2) return;
  const m = k.m, e = wall.e, wins = D.windows(k, wall, { all: true }).sort((p, q) => p.s0 - q.s0);
  m.paint(TRIM);
  for (const run of [wins.filter((w) => w.s < 15.5), wins.filter((w) => w.s > 17.5)]) {
    if (!run.length) continue;
    const a = run[0].s0, b = run[run.length - 1].s1, y0 = run[0].y0, y1 = run[0].y1;
    m.relief(e, a - 0.12, b + 0.12, y0 - 0.12, y0, 0.1, !!k.lod);
    if (k.lod) continue;
    m.relief(e, a - 0.12, b + 0.12, y1, Math.min(y1 + 0.2, k.mass.y1), 0.05);
    m.relief(e, a - 0.12, a, y0, y1, 0.06);
    m.relief(e, b, b + 0.12, y0, y1, 0.06);
    for (let i = 1; i < run.length; i++) m.relief(e, run[i - 1].s1, run[i].s0, y0, y1, 0.06);
  }
}

function sides(k: MassSite) {
  if (k.lod === 2) return;
  const m = k.m;
  m.paint(TRIM);
  for (const w of D.windows(k, D.outerWalls(k), { all: true, where: (x) => x.wall.e.nz > -0.5 })) {
    const e = w.wall.e, n = Math.max(2, Math.round(w.width / 1.5));
    m.relief(e, w.s0 - 0.08, w.s1 + 0.08, w.y0 - 0.1, w.y0, 0.08, !!k.lod);
    if (k.lod) continue;
    for (let i = 1; i < n; i++) { const s = w.s0 + (w.width * i) / n; m.relief(e, s - 0.05, s + 0.05, w.y0, w.y1, 0.03); }
  }
}

export default {
  id: 'osm:way/904617875',
  keepCorrections: true,
  draw(k) {
    if (k.index !== 0) return;
    bands(k);
    const f = k.m.facade, c = k.m.cuts; k.m.facade = null; k.m.cuts = null;
    sides(k); chimney(k);
    if (k.lod < 2) walk(k);
    k.m.facade = f; k.m.cuts = c;
  },
} satisfies Site;
