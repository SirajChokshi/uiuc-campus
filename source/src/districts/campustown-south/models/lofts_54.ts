import { M, mat, rect, sides, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';

const red = mat('brick', 0x84453c);
const charcoal = mat('brick', 0x5d5f62);
const sand = mat('brick', 0xc09a70);
const tan = mat('brick', 0x9c7658);
const cream = mat('plain', 0xd6cdb8, { r: 0.85 });
const plinth = mat('plain', 0xbfbab0, { r: 0.9 });
const slabM = mat('plain', 0xb9bcbe, { r: 0.7 });
const alu = mat('plain', 0xa9b0b4, { r: 0.4, m: 0.4 });
const sill = mat('plain', 0xcfcac0);
const glass = mat('glass', 0x4a5a62);
const maroon = mat('plain', 0x9c3a3c, { r: 0.6 });
const roof = mat('concrete', 0x5f6166);
const turf = mat('grass', 0x5f8f3a);
const rail = mat('plain', 0x2e2a28, { r: 0.5, m: 0.5 });
const shed = mat('metal', 0x5b5c63, { r: 0.5, m: 0.4 });
const slate = mat('plain', 0x71848f, { r: 0.5, m: 0.2 });
const wire = mat('plain', 0xd5d8d8, { r: 0.5, m: 0.3 });
const doorM = mat('plain', 0x44464a, { r: 0.5 });
const deck = mat('wood', 0x7a4c3c);
const sail = mat('plain', 0xd9c3a0, { r: 0.9 });
const pave = mat('pavers', 0xa7a6a2);

const F = 3.15, G = 3.2, H6 = G + 5 * F, H5 = G + 4 * F;
const SPAN = (n: number) => Array.from({ length: n }, (_, i) => G + i * F);

function grid(k: Kit, e: Edge, n: number, bay = 3.8, u0 = 0, u1 = e.len) {
  const floors = SPAN(n + 1);
  k.facade(u0 || u1 < e.len ? e.sub(u0, u1) : e, G, floors[n], { floors, bay, w: 1.9, h: 1.9, sillH: 0.7, margin: 1.4, frame: alu, trim: sill, cols: 2, rows: 2, lit: 0.5, glass });
}

function slot(k: Kit, e: Edge, u: number, w: number, n: number) {
  const a = u - w / 2, b = u + w / 2;
  k.curtain(e, G, G + n * F, { u0: a, u1: b, glass, frame: alu, bay: 1.1, row: F / 2, d: 0.05 });
  if (k.mid) k.on(e, () => { for (let f = 0; f <= n; f++) k.panel(slate, a - 0.06, G + f * F - 0.4, b + 0.06, G + f * F + 0.35, 0.18); });
}

function wallDoor(k: Kit, u: number, y: number) { k.panel(doorM, u - 0.5, y, u + 0.5, y + 2.15, 0.11); }

function block(k: Kit, m: Mat, x0: number, z0: number, x1: number, z1: number, h: number, top: Mat = roof) {
  k.box(m, x0, -3, z0, x1, h, z1, 'b', top);
  k.box(plinth, x0 - 0.06, -3, z0 - 0.06, x1 + 0.06, G - 0.4, z1 + 0.06, 'bt');
  k.solid(x0, -3, z0, x1, h, z1);
  return sides(x0, z0, x1, z1);
}

function gallery(k: Kit, e: Edge, n: number, d = 2.4, awnings = false) {
  const top = G + (n - 1) * F, step = e.len / Math.max(1, Math.round(e.len / 6.5));
  k.on(e, () => {
    k.panel(cream, 0, G - 0.4, e.len, G + n * F, 0.03);
    for (let f = 1; f < n; f++) {
      const y = G + f * F;
      if (k.lo) { k.panel(slabM, 0, y, e.len, y + 1, d); continue; }
      k.box(slabM, 0, y - 0.25, 0, e.len, y, d, 'n');
      k.box(wire, 0, y + 0.15, d - 0.06, e.len, y + 1, d, 'bt');
    }
    if (k.lo) return;
    for (let f = 0; f < n; f++) {
      const y = G + f * F;
      for (let u = step / 2; u < e.len; u += step) {
        wallDoor(k, u - 1, y);
        if (step > 4) k.panel(glass, u + 0.2, y + 0.9, u + 1.8, y + 2.3, 0.06);
        if (awnings && f === n - 1) k.extrude(maroon, [[u - 1.9, y + 2.2], [u - 0.1, y + 2.2], [u - 1, y + 3]], 0.05, 0.9);
      }
    }
    for (let u = step; u < e.len; u += step) k.cbox(rail, Math.min(u, e.len - 0.2), G, d - 0.2, 0.25, top - G, 0.25, 'bt');
  });
}

function stairwell(k: Kit, e: Edge, n: number) {
  if (k.lo) return;
  k.on(e, () => {
    for (let f = 1; f < n; f++) { const y = G + f * F; k.box(slabM, 0, y - 0.25, -1.8, e.len, y, 0, 'ns'); k.box(wire, 0, y + 0.15, -0.06, e.len, y + 1, 0, 'bt'); }
  });
}

function fence(k: Kit, e: Edge, y: number) { k.on(e, () => k.rail(wire, [0.2, y, -0.2], [e.len - 0.2, y, -0.2], 1.1)); }

export default {
  key: 'lofts_54',
  name: 'Lofts 54',
  ids: ['osm:way/621492905'],
  match: /(?!)/,
  ref: [-1104.3, 44.3, -1065.5, 93],
  height: H6,
  ownCollision: true,
  view: [-0.8, 0.8],
  doors: [{ at: [-1077, 90.7], main: true }],
  doorStyle: { trim: alu, leaf: alu, canopy: true },
  build(k, s) {
    const E = block(k, charcoal, -1077, 44.5, -1065.7, 80, H6);
    const SE = block(k, charcoal, -1075, 80, -1065.7, 92.9, H6);
    grid(k, E.E, 5); grid(k, SE.E, 5); grid(k, E.N, 5); grid(k, SE.S, 5, 4.2);
    if (k.mid) k.on(E.E, () => { for (const u of [8, 20]) { k.panel(M.steel, u - 2.4, 0, u + 2.4, 2.6, 0.1); k.box(alu, u - 2.8, 2.7, 0, u + 2.8, 2.95, 1.4, 'n'); } });
    gallery(k, E.W.sub(0, E.W.len), 5, 2.4, true);

    const N = block(k, sand, -1104.2, 44.5, -1077, 58.6, H6);
    grid(k, N.N, 5);
    slot(k, N.W, 12.2, 3.4, 5);
    gallery(k, N.S.sub(10.2, N.S.len - 2.4), 5, 2.4, true);
    k.wall(cream, N.S.sub(0, 10.2), G - 0.4, H6, 0.03);
    stairwell(k, sides(-1098, 58.6, -1096, 61.4).W, 5);

    const C = block(k, red, -1102.1, 80, -1079.2, 93, H5);
    grid(k, C.S, 4, 3.6);
    k.on(C.W, () => { for (const y of SPAN(4)) k.win(5.4, y + 0.7, { w: 1.9, h: 1.9, frame: alu, trim: null, sill: true, cols: 2, rows: 1, glass }); });
    k.band(mat('plain', 0x4d5258), rect(-1102.1, 80, -1079.2, 93), H5 - 0.3, H5 + 0.25, 0.08);
    k.cap(deck, rect(-1087, 80.4, -1079.6, 92.6), H5 + 0.04);
    k.cap(turf, rect(-1101.6, 80.5, -1087, 92.5), H5 + 0.05);
    fence(k, C.S, H5); fence(k, C.W, H5); fence(k, C.N.sub(1.5, C.N.len), H5);
    slot(k, C.W, 1.8, 3.2, 4);
    gallery(k, C.N.sub(2.4, 14.8), 4);
    k.wall(cream, C.N, G - 0.4, H5, 0.01);
    stairwell(k, sides(-1098, 77.2, -1096, 80).W, 4);

    const D = block(k, cream, -1079.2, 80, -1075, 90.7, H6);
    slot(k, D.S, D.S.len / 2, 3.4, 5);
    const PX0 = -1082, PX1 = -1075.5, PZ0 = 80.4, PZ1 = 90.4;
    k.box(cream, PX0, H5, PZ0, PX1, H5 + 3, PZ1, 'bt');
    k.solid(PX0, H5, PZ0, PX1, H5 + 3, PZ1);
    const P = sides(PX0, PZ0, PX1, PZ1);
    for (const e of [P.W, P.N, P.S]) k.curtain(e, H5 + 0.2, H5 + 2.9, { glass, frame: wire, bay: 1.4, row: 2.7 });
    k.face(PX0, PZ0, 0, 1, () => k.extrude(cream, [[0, H5 + 3], [PX1 - PX0, H5 + 3], [PX1 - PX0, H5 + 4.4]], 0, PZ1 - PZ0, [], true));
    k.quad2(maroon, [PX0 - 1.8, H5 + 2.7, PZ0 - 0.4], [PX0 - 1.8, H5 + 2.7, PZ1 + 0.4], [PX1 + 0.2, H5 + 4.5, PZ1 + 0.4], [PX1 + 0.2, H5 + 4.5, PZ0 - 0.4]);
    k.box(cream, -1088, H5, 88, -1085, H5 + 2.6, 91, 'b', roof);
    if (k.mid) {
      const s0: V3 = [PX0 - 2, H5 + 3.2, 81], s1: V3 = [PX0 - 2, H5 + 2.6, 87.5], s2: V3 = [-1087.5, H5 + 3.4, 87.5], s3: V3 = [-1087.5, H5 + 2.7, 81];
      k.quad2(sail, s0, s1, s2, s3);
      for (const p of [s2, s3]) k.beam(rail, [p[0], H5, p[2]], p, 0.12);
    }

    for (const [z0, z1] of [[61.4, 65.8], [72.8, 77.2]] as const) {
      const x = -1100.8, cap = -1094, top = H5 + 1.6, zc = (z0 + z1) / 2;
      k.box(tan, x, -3, z0, cap, top, z1, 'b', roof);
      k.solid(x, -3, z0, cap, top, z1);
      k.parapet(tan, rect(x, z0, cap, z1), top, 0.5, 0.3);
      const T = sides(x, z0, cap, z1);
      k.on(T.W, () => {
        k.panel(wire, 1.6, 5, 2.8, top - 1, 0.03);
        k.panel(mat('glass', 0x2c3338), 1.7, 5.1, 2.7, top - 1.1, 0.05);
        if (k.mid) for (let y = 7.6; y < top - 2; y += F) k.panel(slate, 1.7, y, 2.7, y + 0.3, 0.07);
      });
      if (k.mid) k.cone(shed, x + 4, top + 0.1, zc, 0.5, 0.8, 10);
      const o = zc < 69 ? zc - 3.5 : zc + 3.5;
      k.box(tan, -1100, -3, o - 1.4, -1099.4, G, o + 1.4, 'bns');
      k.face(-1100, o, -1, 0, () => wallDoor(k, 0, 0.1));
    }
    k.box(tan, -1094, G, 61.4, -1089.5, H5 - F + 0.6, 65.8, 'bw', roof);
    k.solid(-1094, G, 61.4, -1089.5, H5 - F + 0.6, 65.8);
    const X = sides(-1094, 61.4, -1089.5, 65.8).S;
    slot(k, X, 1, 1.4, 3);
    if (k.mid) k.on(X, () => wallDoor(k, 3.4, G));
    k.box(tan, -1100.8, -3, 65.8, -1099.4, G, 72.8, 'bns', pave);
    k.solid(-1100.8, -3, 58.6, -1077, G, 80);
    k.cap(pave, rect(-1099.4, 58.6, -1077, 80), G);
    if (k.mid) {
      k.face(-1100.8, 69.3, -1, 0, () => { k.rail(alu, [-3.5, G, -0.2], [3.5, G, -0.2], 1.1); k.sign({ text: 'LOFTS 54', fg: 0x55585c, bg: 0xd9d9d6, font: 'bold', glow: 0.3 }, 0, 1.9, 3.4, 1.2, 0.05); });
      k.cap(turf, rect(-1100, 67, -1095.5, 71.6), G + 0.03);
      k.cap(turf, rect(-1086.5, 64.5, -1081.5, 74), G + 0.03);
      const x0 = -1094, x1 = -1087.5, z0 = 65.3, z1 = 73.3, y = G + 3.2;
      k.hip(shed, x0, z0, x1, z1, y, 2.4, 0.5);
      k.box(rail, x0 - 0.2, y - 0.35, z0 - 0.2, x1 + 0.2, y, z1 + 0.2, 't');
      for (const x of [x0 + 0.3, x1 - 0.3]) for (const z of [z0 + 0.3, z1 - 0.3]) k.cbox(rail, x, G, z, 0.3, 3.2, 0.3, 'bt');
      for (const [x, z] of [[-1096, 55], [-1075.5, 63], [-1082, 56]] as const) {
        k.cbox(slabM, x, H6, z, 3, 0.6, 1.2);
        if (k.hi) for (const o of [-0.9, 0, 0.9]) k.ball(wire, x + o, H6 + 1.1, z, 0.1, 0.5, 0.5, 8);
      }
    }

    s.adopt([D.S, C.S, SE.S, E.E, SE.E, N.N, N.W, C.W], 3);
    for (const d of s.doors) if (d.edge === D.S) {
      d.done = true;
      k.on(D.S, () => {
        const u = D.S.len / 2;
        k.panel({ ...glass, glow: 1.2 }, u - 1.4, 0, u + 1.4, 2.8, 0.12);
        k.box(maroon, u - 2, 2.9, 0, u + 2, 3.3, 1.8, 'n');
        k.light([u, 2.6, 1.2]);
      });
    }
    for (const d of s.doors) if (!d.done) k.door(d, { trim: alu, leaf: alu });
  },
} satisfies Model;
