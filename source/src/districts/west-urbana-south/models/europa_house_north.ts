import { M, edgesOf, mat, type Kit, type Mat, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const stucco = mat('plain', 0xe2c896);
const coping = mat('plain', 0x8d877c);
const roof = mat('slate', 0x85705c, { r: 0.9 });
const fascia = mat('plain', 0x5a3e2e, { r: 0.7 });
const soffit = mat('plain', 0xcdbb95);
const transom = mat('glass', 0xc4c3ae, { r: 0.45, m: 0.1 });
const slider = mat('glass', 0x8a8f8a, { r: 0.25, m: 0.3 });
const trimWood = mat('plain', 0x7d5a3a);
const podium = mat('concrete', 0xa59f92);
const deck = mat('concrete', 0xb9b3a8);
const stoneBed = mat('stone', 0xaaa496);
const railM = mat('plain', 0xcfcfc8, { r: 0.5, m: 0.3 });
const inner = mat('concrete', 0x4a4741);
const planter = mat('plain', 0x4a3426);
const shrub = mat('foliage', 0x5d6b3c);
const mulch = mat('concrete', 0x9c978c);
const fieldstone = mat('stone', 0xcfcabd);
const bayGlass = mat('glass', 0x5d6866);
const lidM = mat('concrete', 0x5f5a54);

const OX = 778, OZ = -47.5, S = Math.SQRT1_2;
const DECK = 2.7, CLEAR = 2.2;
const X0 = 762.6, X1 = 793.4, Z0 = -56.3, Z1 = -38.8;
const U = [-9.2, -5.05, -0.85, 3.4, 7.7, 11.7];
const W = [-11.1, -7.1, -3.2, 1.15, 5.4, 9.65, 13.7];
const T = 0.34, INSET = 0.9;
const XS = X1 - 1.2, SZ0 = -41.0, NZ = -54.6;

const SIDES: V3[] = [[0, 0, -1], [1, 0, 0], [0, 0, 1], [-1, 0, 0]];

function hull(k: Kit, m: Mat, lo: V3[], hi: V3[], top: Mat = m, bottom?: Mat) {
  k.polyTo(top, hi, [0, 1, 0]);
  if (bottom) k.polyTo(bottom, lo, [0, -1, 0]);
  SIDES.forEach((n, i) => { const j = (i + 1) % 4; k.polyTo(m, [lo[i], lo[j], hi[j], hi[i]], n); });
}
const ring = (x0: number, x1: number, z0: number, z1: number, yb: number, yf = yb): V3[] => [[x0, yb, z0], [x1, yb, z0], [x1, yf, z1], [x0, yf, z1]];
const wedge = (k: Kit, x0: number, x1: number, z0: number, z1: number, yb: number, yf: number, top: Mat = roof) => hull(k, stucco, ring(x0, x1, z0, z1, 0), ring(x0, x1, z0, z1, yb, yf), top);
const fall = (z0: number, z1: number, yb: number, yf: number) => (z: number) => yb + ((yf - yb) * (z - z0)) / (z1 - z0);
function slab(k: Kit, x0: number, x1: number, z0: number, z1: number, y: (z: number) => number, t = 0.24) {
  hull(k, fascia, ring(x0, x1, z0, z1, y(z0) - t, y(z1) - t), ring(x0, x1, z0, z1, y(z0) + 0.02, y(z1) + 0.02), roof, soffit);
}
function skylight(k: Kit, x: number, z: number, y: (z: number) => number) {
  if (k.lo) return;
  const r = 0.55, at = (d: number) => ring(x - r, x + r, z - r, z + r, y(z - r) + d, y(z + r) + d);
  hull(k, fascia, at(-0.05), at(0.16), M.glass);
}

function unitFront(k: Kit, cx: number, hw: number, top: number, d = 0.95, head = 2.4) {
  const y1 = top - 0.1, g = k.glassFor({ glass: slider, lit: 0.5 });
  k.panel(g, cx - d, 0.04, cx + d, head - 0.28, 0.03);
  k.quad({ ...transom, glow: g.glow ? 0.35 : 0 }, [cx - d, head, 0.03], [cx + d, head, 0.03], [cx + hw, y1, 0.03], [cx - hw, y1, 0.03]);
  if (k.lo) return;
  k.panel(trimWood, cx - d, head - 0.28, cx + d, head, 0.04);
  k.panel(M.darkFrame, cx - 0.05, head, cx + 0.05, y1, 0.06);
  k.panel(M.frame, cx - 0.05, 0.04, cx + 0.05, head - 0.28, 0.06);
  if (!k.hi) return;
  for (const s of [-1, 1]) {
    k.panel(M.frame, cx + s * d - 0.05, 0.04, cx + s * d + 0.05, head - 0.28, 0.06);
    k.beam(M.darkFrame, [cx + s * d, head, 0.05], [cx + s * hw, y1, 0.05], 0.08);
  }
  k.panel(M.frame, cx - d, head - 0.36, cx + d, head - 0.28, 0.06);
  k.panel(M.darkFrame, cx - d, head - 0.03, cx + d, head + 0.05, 0.07);
}

function frontUnit(k: Kit, i: number) {
  const x0 = U[i], x1 = U[i + 1], z0 = W[i + 1], z1 = W[i + 3], zw = z1 - INSET, cx = (x0 + x1) / 2;
  const y = fall(z0, z1, i === 3 ? 6.1 : 5.8, 3.95);
  wedge(k, x0, x1, z0, zw, y(z0) - 0.2, y(zw) - 0.2, stucco);
  k.solid(x0, 0, z0, x1, 4, zw);
  k.at(0, 0, zw, 0, () => unitFront(k, cx, (x1 - x0) / 2 - T / 2, y(zw) - 0.24));
  slab(k, x0, x1, z0, z1 - 0.12, y);
  const party = (x: number) => {
    wedge(k, x - T / 2, x + T / 2, z0, z1, y(z0) + 0.4, y(z1) + 0.4, coping);
    k.solid(x - T / 2, 0, zw, x + T / 2, 4, z1);
  };
  party(x0);
  if (i === 3) party(x1);
  k.box(stucco, x0 - T / 2, y(z0) - 0.8, z0 - 0.15, x1 + T / 2, y(z0) + 0.4, z0 + 0.18, 'b', coping);
  skylight(k, cx, z0 + 2.1, y);
}

function backUnit(k: Kit, i: number) {
  k.at(0, 0, 0, Math.PI / 2, () => {
    const x0 = -W[i + 1], x1 = -W[i], z0 = i ? U[i + 1] : U[0], z1 = U[i + 2], cx = (x0 + x1) / 2;
    if (i === 3) {
      const y = fall(z0, z1, 6.0, 3.7), zw = z1 - INSET;
      wedge(k, x0, x1, z0, zw, y(z0) - 0.32, y(zw) - 0.32, stucco);
      k.solid(x0, 0, z0, x1, 3.5, zw);
      for (const x of [x0 + T / 2, x1 - T / 2]) {
        wedge(k, x - T / 2, x + T / 2, zw, z1, y(zw), y(z1), coping);
        k.solid(x - T / 2, 0, zw, x + T / 2, 3.5, z1);
      }
      slab(k, x0 + 0.02, x1 - 0.02, z0, z1 - 0.05, (z) => y(z) - 0.12);
      k.at(0, 0, zw, 0, () => unitFront(k, cx, (x1 - x0) / 2 - T, y(zw) - 0.36, 0.8, 2.3));
      return;
    }
    const y = fall(z0, z1, 6.0, 3.1);
    wedge(k, x0, x1, z0, z1, y(z0), y(z1));
    k.solid(x0, 0, z0, x1, 3.5, z1);
    slab(k, x0, x1 + 0.3, z1 - 1.2, z1 + 0.35, y);
    skylight(k, cx, U[i + 1] + 1.6, y);
    k.at(0, 0, z1, 0, () => k.win(cx, 0.95, { w: 1.8, h: 1.35, frame: M.darkFrame, trim: null, cols: 2, rows: 1 }));
  });
}

const WALL = 836.6, EAVE_X = 792.9, CANOPY = 3.0;
const DOOR_X = 790.5, DOOR_Z = -49.57;
const onWall = (z: number): P2 => [z + WALL, z];

function endBay(k: Kit) {
  const lit = k.glassFor({ glass: bayGlass, lit: 0.7 });
  const tip = 792.4, root = 791.4, z0 = -48.4, pitch = 1.2;
  const pts: P2[] = [[root, z0], ...[0, 1, 2].flatMap((i): P2[] => [[tip, z0 + (i + 0.45) * pitch], i < 2 ? [root, z0 + (i + 1) * pitch] : onWall(z0 + 3 * pitch)])];
  const body = [onWall(z0), ...pts];
  k.prism(stucco, body, 0, 0.55);
  k.solidPrism(body, 0, CANOPY);
  for (const e of edgesOf(body)) {
    if (e.nx < 0.05) continue;
    k.wall(lit, e, 0.55, CANOPY);
    if (k.mid) k.on(e, () => {
      k.panel(fascia, 0, 0.55, e.len, 0.65, 0.02);
      if (k.hi) k.panel(fascia, 0, CANOPY - 0.08, e.len, CANOPY, 0.02);
    });
  }

  const south: P2[] = [[791.6, z0 - 0.35], [791.6, z0], onWall(z0), onWall(z0 - 0.35)];
  const north: P2[] = [[791.0, z0 - 2.35], [791.0, z0 - 2.0], [789.6, z0 - 2.0], [789.6, z0 - 2.35]];
  for (const c of [south, north]) { k.prism(fieldstone, c, 0, CANOPY, null); k.solidPrism(c, 0, CANOPY); }
  k.box(stucco, DOOR_X - 1.8, 0, z0 - 2.0, DOOR_X, CANOPY, z0 - 0.35, 'bt');
  k.solid(DOOR_X - 1.8, 0, z0 - 2.0, DOOR_X, CANOPY, z0 - 0.35);
  k.at(DOOR_X, 0, DOOR_Z, Math.PI / 2, () => {
    k.win(0, 0.1, { w: 1.1, h: 2.1, frame: M.darkFrame, trim: null, cols: 1, rows: 1, lit: 0.8 });
    k.panel(M.glass, -0.55, 2.3, 0.55, 2.85, 0.04);
    if (k.mid) k.box(deck, -0.82, 0, 0, 0.82, 0.1, 0.5, 'bn');
  });

  const lid: P2[] = [onWall(-50.9), [EAVE_X, -50.9], onWall(EAVE_X - WALL)];
  k.prism(fascia, lid, CANOPY, CANOPY + 0.5, lidM);
  k.cap(soffit, lid, CANOPY, true);
  if (k.hi) k.band(trimWood, lid, CANOPY + 0.22, CANOPY + 0.28, 0.03);
}

function guard(k: Kit, a: V3, b: V3, h = 1) {
  k.rail(railM, a, b, h);
  if (!k.hi) return;
  const n = Math.floor(Math.hypot(b[0] - a[0], b[2] - a[2]) / 0.16);
  for (let i = 1; i < n; i++) {
    const x = a[0] + ((b[0] - a[0]) * i) / n, z = a[2] + ((b[2] - a[2]) * i) / n, y = a[1] + ((b[1] - a[1]) * i) / n;
    k.box(railM, x - 0.012, y, z - 0.012, x + 0.012, y + h, z + 0.012, 'btw');
  }
}

function block(k: Kit, m: Mat, x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, top: Mat = m) {
  k.box(m, x0, y0, z0, x1, y1, z1, y0 < 0 ? 'b' : '', top);
  k.solid(x0, y0, z0, x1, y1, z1);
  if (y0 > 0) k.solidQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]);
}

function base(k: Kit) {
  const open0 = 764.4, open1 = 786.8, back = SZ0 - 3.8;
  block(k, podium, X0, -3, Z0, X1, DECK, back, deck);
  block(k, podium, X0, -3, back, open0, DECK, Z1, deck);
  block(k, podium, open0, CLEAR, back, open1, DECK, Z1, deck);
  block(k, podium, open1, -3, back, X1, DECK, SZ0, deck);
  block(k, podium, open1, -3, SZ0, XS, DECK, Z1, deck);
  k.panel(inner, open0, -1.5, open1, CLEAR, back + 0.02);
  for (let i = 1; i < 4; i++) {
    const x = open0 + ((open1 - open0) * i) / 4;
    block(k, podium, x - 0.25, -3, Z1 - 0.5, x + 0.25, CLEAR, Z1 - 0.02);
  }
  const e = 0.1;
  guard(k, [X0 + e, DECK, Z1 - e], [XS - e, DECK, Z1 - e]);
  guard(k, [X0 + e, DECK, Z0 + e], [X0 + e, DECK, Z1 - e]);
}

function stair(k: Kit, xs: number, zc: number, hw: number) {
  const foot = Math.max(-1, Math.min(1, k.terrain(X1 + 4, zc))), half = (DECK + foot) / 2, rest = xs < X1 ? 1.1 : 0.6, len = (X1 + (xs < X1 ? 4.2 : 4.8) - xs - rest) / 2;
  k.at(xs, 0, zc, Math.PI / 2, () => {
    const flight = (d0: number, hi: number, lo: number) => {
      const d1 = d0 + len, n = 8, run = len / n;
      if (k.lo) hull(k, podium, ring(-hw, hw, d0, d1, -3), ring(-hw, hw, d0, d1, hi, lo));
      else for (let i = 0; i < n; i++) k.box(podium, -hw, -3, d0 + i * run, hw, hi - ((hi - lo) * i) / n - 0.05, d0 + (i + 1) * run, 'bn', deck);
      k.ramp(-hw, hw, d0, d1, hi, lo);
      for (const s of [-1, 1]) guard(k, [s * (hw - 0.06), hi, d0], [s * (hw - 0.06), lo, d1], 0.95);
      return d1;
    };
    const d = flight(0, DECK, half);
    block(k, podium, -hw, -3, d, hw, half, d + rest, deck);
    for (const s of [-1, 1]) guard(k, [s * (hw - 0.06), half, d], [s * (hw - 0.06), half, d + rest], 0.95);
    flight(d + rest, half, foot);
  });
}

function terrace(k: Kit, x0: number, x1: number, y: number, spots: number[]) {
  block(k, stoneBed, x0, -3, NZ, x1, y, SZ0, mulch);
  if (k.lo) return;
  for (const z of spots) {
    k.box(planter, x1 - 0.4, y - 0.35, z - 0.65, x1 + 0.12, y + 0.05, z + 0.65, 'w');
    k.ball(shrub, x1 - 0.15, y + 0.15, z, 0.3, 0.2, 0.6, 6);
  }
}

const model: Model = {
  key: 'europa_house_north',
  name: 'Europa House',
  ref: [763, -56, 794, -38.5],
  match: /(?!)/,
  ids: ['osm:way/264252195'],
  landings: [{ at: [DOOR_X + 0.5, DOOR_Z], y: DECK, out: [1, 0] }],
  ownDoors: true,
  view: [0.7, 0.7],
  ownCollision: true,
  height: DECK + 4,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    base(k);
    stair(k, XS, (SZ0 + Z1) / 2 + 0.05, (Z1 - SZ0) / 2 - 0.15);
    stair(k, X1, (Z0 + NZ) / 2, (NZ - Z0) / 2 - 0.1);
    terrace(k, X1, X1 + 1.4, 2.1, [-52.6, -47.6]);
    terrace(k, X1 + 1.4, X1 + 2.6, 1.6, []);
    terrace(k, X1 + 2.6, X1 + 3.9, 1.0, [-50.2, -44.2]);
    k.at(0, DECK, 0, 0, () => endBay(k));
    k.at(OX, DECK, OZ, Math.PI / 4, () => {
      for (let i = 0; i < 4; i++) {
        frontUnit(k, i);
        backUnit(k, i);
      }
      k.at(U[0], 0, -5.9, -Math.PI / 2, () => {
        wedge(k, -1.8, 1.8, 0, 2.8, 4.4, 3.4);
        k.solid(-1.8, 0, 0, 1.8, 3.4, 2.8);
      });
    });
  },
};
export default model;
