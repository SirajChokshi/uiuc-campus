import { clean, edgesOf, mat, type Edge, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { block, serviceDoors, strip, wallFace } from './_common.ts';

const roofM = mat('metal', 0xdcdedf, { r: 0.55, m: 0.25 });
const seamM = mat('plain', 0xbfc2c4, { r: 0.5, m: 0.2 });
const tan = mat('plain', 0xb3a898);
const panelM = mat('plain', 0x8c9296, { r: 0.45, glow: 0.16 });
const bar = mat('plain', 0x8a847b, { r: 0.5 });
const brick = mat('brick', 0x8a5040);
const leaf = mat('plain', 0x6a6864);
const plinth = mat('concrete', 0xcfc8b8);
const pier = mat('concrete', 0xd8d0bc);
const coping = mat('plain', 0xd6d6d2, { r: 0.5 });

const X0 = -628.1, Z0 = 707.7, W = 66.3, L = 107.4, SK = 0.009;
const EAVE = 10.3, BASE = 4.2, MID = W / 2, HALF = 6.4, LIFT = 2.8, PLINTH = 3, CLERE = 7.6, BAYS = 18;
const CREST = 64, RISE = 8.8, ARC = 282;
const inner = (t: number) => EAVE + RISE - (ARC - Math.sqrt(ARC * ARC - (t - CREST) ** 2));
const crown = (t: number) => inner(t) + LIFT;
const P = (a: number, y: number, t: number): V3 => [X0 + a + t * SK, y, Z0 + t - a * SK * 2];
const wall = (a0: number, t0: number, a1: number, t1: number, nx: number, nz: number) => {
  const p = P(a0, 0, t0), q = P(a1, 0, t1);
  return wallFace([p[0], p[2]], [q[0], q[2]], nx, nz);
};

function panels(k: Kit, u0: number, u1: number, y0: number, top: (u: number) => number, d = 0.04) {
  const n = Math.max(1, Math.round((u1 - u0) / k.pick(3, 6, 40)));
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n;
    k.quad(panelM, [a, y0, d], [b, y0, d], [b, top(b), d], [a, top(a), d]);
    if (k.mid) k.panel(bar, a - 0.07, y0, a + 0.07, top(a), d + 0.05);
    if (k.hi) for (let y = y0 + 1.5; y < Math.min(top(a), top(b)) - 0.2; y += 1.5) k.panel(bar, a, y - 0.06, b, y + 0.06, d + 0.06);
  }
}

function side(k: Kit, e: Edge, covered: [number, number][] = []) {
  k.wall(plinth, e, -3, PLINTH);
  k.wall(brick, e, PLINTH, CLERE);
  k.wall(tan, e, CLERE, EAVE);
  const bw = e.len / BAYS;
  k.on(e, () => {
    if (k.lo) k.panel(panelM, 0, CLERE + 0.3, e.len, EAVE - 0.8);
    else for (let i = 0; i < BAYS; i++) panels(k, i * bw + 0.5, (i + 1) * bw - 0.5, CLERE + 0.3, () => EAVE - 0.8);
    if (k.mid) for (let i = 0; i <= BAYS; i++) {
      const broad = i % 2 === 0, h = broad ? 0.6 : 0.25;
      const u = Math.min(Math.max(i * bw, h), e.len - h);
      const z = e.at(u)[1];
      if (!e.clear(u, 2, 0.2) || covered.some(([z0, z1]) => z > z0 - 1 && z < z1 + 1)) continue;
      const a = u - h, b = u + h, d0 = broad ? 1.2 : 0.6, d1 = broad ? 0.45 : 0.3, t = EAVE - 0.3;
      k.polyTo(pier, [[a, -3, d0], [b, -3, d0], [b, 0, d0], [a, 0, d0]], [0, 0, 1]);
      k.polyTo(pier, [[a, 0, d0], [b, 0, d0], [b, t, d1], [a, t, d1]], [0, 0.1, 1]);
      k.polyTo(pier, [[a, -3, 0], [a, -3, d0], [a, 0, d0], [a, t, d1], [a, t, 0]], [-1, 0, 0]);
      k.polyTo(pier, [[b, -3, 0], [b, -3, d0], [b, 0, d0], [b, t, d1], [b, t, 0]], [1, 0, 0]);
    } else for (let i = 0; i <= BAYS; i += 2) k.panel(pier, i * bw - 0.7, 0, i * bw + 0.7, EAVE, 0.1);
    k.relief(coping, 0, EAVE - 0.45, e.len, EAVE + 0.05, 0.8);
    k.solid(0, -3, 0, e.len, EAVE, 1);
  });
}

function end(k: Kit, e: Edge, t: number) {
  const yc = inner(t), L0 = MID - HALF, R0 = MID + HALF, base = t ? BASE : CLERE;
  const roofline = (u: number) => {
    const [x] = e.at(u), a = x - X0 - t * SK;
    return EAVE + (yc - EAVE) * Math.min(1, Math.min(a, W - a) / L0);
  };
  if (!t) k.wall(plinth, e, -3, PLINTH);
  k.wall(brick, e, t ? -3 : PLINTH, base);
  k.wall(tan, e, base, EAVE);
  const o: V3 = [e.nx, 0, e.nz];
  for (const [a, b] of [[0, L0], [R0, W]]) {
    const A = a ? yc : EAVE, B = a ? EAVE : yc;
    if (Math.max(A, B) > EAVE + 0.05) k.polyTo(tan, [P(a, EAVE, t), P(b, EAVE, t), P(b, B, t), P(a, A, t)], o);
  }
  k.polyTo(tan, [P(L0, EAVE - 0.1, t), P(R0, EAVE - 0.1, t), P(R0, crown(t), t), P(L0, crown(t), t)], o);
  const c = e.len / 2, head = (u: number) => roofline(u) - 0.7;
  k.on(e, () => {
    strip(k, coping, 0, e.len, base - 0.15, base + 0.2, 0.12);
    if (t) {
      const n = 9, bw = e.len / n;
      for (let i = 0; i < n; i++) panels(k, i * bw + 0.6, (i + 1) * bw - 0.6, 7, head);
      panels(k, c - HALF + 0.6, c + HALF - 0.6, yc + 0.2, () => crown(t) - 0.6);
    } else {
      const bw = (L0 - 1) / 5;
      for (let i = 0; i < 5; i++) for (const u of [1 + i * bw, R0 + i * bw]) panels(k, u + 0.3, u + bw - 0.3, CLERE + 0.5, head);
      for (const u of [0, e.len - 1]) k.relief(pier, u, -3, u + 1, EAVE - 0.3, 0.15);
    }
    for (const [a, b] of [[0, L0], [L0, R0], [R0, e.len]]) {
      const ya = a === L0 ? crown(t) : roofline(a), yb = a === L0 ? crown(t) : roofline(b);
      k.beam(coping, [a, ya - 0.15, 0.3], [b, yb - 0.15, 0.3], 0.6, 0.4);
    }
  });
}

function portal(k: Kit, s: Site) {
  const [c, , z] = P(MID, 0, 0), back = z + 0.8, foot = 702.7, face = 704.4, top = crown(0) + 0.3, tip = 705.8, o = 6.2, i = 3.2;
  const white = mat('concrete', 0xbdbdba);
  block(k, pier, c - i, face, c + i, back, top, white);
  const at = (y: number) => foot + ((tip - foot) * Math.max(0, y)) / top;
  for (const sd of [-1, 1]) {
    const x0 = c + sd * i, x1 = c + sd * o;
    k.polyTo(pier, [[x0, -3, foot], [x1, -3, foot], [x1, 0, foot], [x0, 0, foot]], [0, 0, -1]);
    k.polyTo(pier, [[x0, 0, foot], [x1, 0, foot], [x1, top, tip], [x0, top, tip]], [0, 0.2, -1]);
    k.polyTo(white, [[x0, top, tip], [x1, top, tip], [x1, top, back], [x0, top, back]], [0, 1, 0]);
    for (const [x, n] of [[x0, -sd], [x1, sd]]) k.polyTo(pier, [[x, -3, back], [x, -3, foot], [x, 0, foot], [x, top, tip], [x, top, back]], [n, 0, 0]);
    k.solidPrism([[Math.min(x0, x1), foot + 0.3], [Math.max(x0, x1), foot + 0.3], [Math.max(x0, x1), back], [Math.min(x0, x1), back]], -3, 6);
  }
  k.box(pier, c - i, top - 1.2, at(top - 1.2), c + i, top, face, 'ew', white);
  const f = wallFace([c - i, face], [c + i, face], 0, -1);
  s.adopt([f], 3);
  const d = s.doors.find((q) => q.main && q.edge === f), y = Math.max(0, s.ground(c, 701));
  if (d) k.door(d, { w: 3.6, h: 2.8, y, trim: coping, leaf: bar, lamps: false });
  k.on(f, () => {
    k.relief(coping, 0, y + 4, f.len, y + 4.5, at(y + 4) - face < -2 ? 2 : face - at(y + 4) + 0.3);
    panels(k, 0.7, f.len - 0.7, y + 5.6, () => top - 2);
  });
}

const ADDITIONS: [P2, P2, number, Mat, Mat][] = [
  [[-635.3, 721.9], [-635.1, 733.4], 6, brick, mat('concrete', 0xc4c4c1)],
  [[-638.4, 745.3], [-637.6, 796], 8, mat('concrete', 0xc2bbab), roofM],
];

function addition(k: Kit, s: Site, [a, b, h, m, top]: (typeof ADDITIONS)[number]) {
  const back = (z: number): P2 => [P(0.5, 0, z - Z0)[0], z - 0.1];
  const ring = clean([back(a[1]), back(b[1]), b, a]);
  k.prism(m, ring, -3, h, top);
  k.solidPrism(ring, -3, h);
  const faces = s.adopt(edgesOf(ring).filter((e) => e.side !== 'E'), 2);
  if (k.mid) for (const e of faces) k.on(e, () => strip(k, coping, 0, e.len, h - 0.35, h + 0.1, 0.1));
}

export default {
  key: 'athletics_irwin', name: 'Irwin Indoor Football Facility', ids: ['osm:way/137367398'], match: /(?!)/,
  ref: [-638.9, 702.9, -560.9, 815.1], view: [-0.6, -1], height: 12, range: 1.3, ownCollision: true,
  doors: [{ at: [-594.6, 702.9], main: true }],
  build(k, s) {
    const N = k.pick(24, 14, 8), L0 = MID - HALF, R0 = MID + HALF;
    const ts = Array.from({ length: N + 1 }, (_, i) => (L * i) / N);
    const surf = (m: Mat, f: (t: number) => V3[]) => k.grid(m, ts.map(f));
    surf(roofM, (t) => [P(L0, inner(t), t), P(-0.5, EAVE - 0.1, t)]);
    surf(roofM, (t) => [P(W + 0.5, EAVE - 0.1, t), P(R0, inner(t), t)]);
    surf(roofM, (t) => [P(R0 + 0.4, crown(t), t), P(L0 - 0.4, crown(t), t)]);
    for (let i = 0; i < N; i++) {
      const a = ts[i], b = ts[i + 1];
      k.polyTo(panelM, [P(L0, inner(a), a), P(L0, inner(b), b), P(L0, crown(b), b), P(L0, crown(a), a)], [-1, 0, 0]);
      k.polyTo(panelM, [P(R0, inner(a), a), P(R0, inner(b), b), P(R0, crown(b), b), P(R0, crown(a), a)], [1, 0, 0]);
    }
    if (k.mid) for (let i = 2; i < BAYS; i += 2) {
      const t = (L * i) / BAYS;
      k.polyTo(seamM, [P(0, EAVE + 0.04, t - 0.12), P(L0, inner(t) + 0.04, t - 0.12), P(L0, inner(t) + 0.04, t + 0.12), P(0, EAVE + 0.04, t + 0.12)], [0, 1, 0]);
      k.polyTo(seamM, [P(W, EAVE + 0.04, t - 0.12), P(R0, inner(t) + 0.04, t - 0.12), P(R0, inner(t) + 0.04, t + 0.12), P(W, EAVE + 0.04, t + 0.12)], [0, 1, 0]);
      if (k.hi) for (const [a, o] of [[L0, -0.05], [R0, 0.05]]) k.polyTo(bar, [P(a + o, inner(t), t - 0.1), P(a + o, inner(t), t + 0.1), P(a + o, crown(t), t + 0.1), P(a + o, crown(t), t - 0.1)], [o, 0, 0]);
    }
    const [w, e, n, so] = s.adopt([wall(0, 0, 0, L, -1, 0), wall(W, 0, W, L, 1, 0), wall(0, 0, W, 0, 0, -1), wall(0, L, W, L, 0, 1)], 3);
    for (const q of ADDITIONS) addition(k, s, q);
    side(k, w, ADDITIONS.map(([a, b]) => [a[1], b[1]])); side(k, e); end(k, n, 0); end(k, so, L);

    portal(k, s);
    serviceDoors(k, s, leaf, coping, (q) => q !== so);
    k.solidPrism([P(0, 0, 0), P(W, 0, 0), P(W, 0, L), P(0, 0, L)].map((p) => [p[0], p[2]]), -3, EAVE + 2);
    k.solid(-600, EAVE + 2, 735, -588, 20, 805);
  },
} satisfies Model;
