import { Edge, M, mat, rect, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, doorsOn, flight, glassDoor, pane, plainDoor, slab } from './_shared.ts';

const brick = mat('brick', 0xb98058);
const brickD = mat('brick', 0xa5714e);
const steel = mat('plain', 0x30343a, { r: 0.45, m: 0.45 });
const canopy = mat('plain', 0x3b3f45, { r: 0.6, m: 0.3 });
const soffit = mat('plain', 0xb4b0a6, { r: 0.8 });
const glass = mat('glass', 0x4a6070);
const dark = mat('glass', 0x3a4c5a);
const spandrel = mat('plain', 0x39444d, { r: 0.3, m: 0.4 });
const concrete = mat('concrete', 0xc6c3bb);
const concreteD = mat('concrete', 0xb3b0a8);
const roofL = mat('concrete', 0xb8b8b6);
const fr = mat('plain', 0x2a2d31, { r: 0.5, m: 0.3 });

const X0 = -126.5, X1 = -57.8, Z0 = -566, Z1 = -542.8, ZS = -533.3, BX0 = -126.1, BX1 = -58;
const G = 4.6, F2 = 10, TOP = 20.4, SPINE = 26.8;
const GX0 = -122.5, GX1 = -59.6, GZ = -564.2, GZ2 = -561.4;
const BAYS = 8, END = 2.6, BAY = (X1 - X0 - 2 * END) / BAYS;

function piers(k: Kit, e: Edge, b0: number, b1: number, y0: number, y1: number) {
  k.on(e, () => {
    const pitch = BAY / 3, gw = 1.05;
    for (let b = b0; b < b1; b++) for (let i = 0; i < 3; i++) {
      const a = END + b * BAY + i * pitch, mid = k.glassFor({ glass: dark, lit: 0.45 });
      if (k.mid) {
        k.box(brick, a + gw, y0, -0.5, a + pitch, y1, 0, 'ntb');
        k.panel(mid, a, y0, a + gw, y1, -0.45);
        if (y1 - y0 > 8) { slab(k, spandrel, a, 15, a + gw, 15.8, 0.05, -0.45); }
        if (k.hi) for (let y = y0 + 2.2; y < y1 - 0.5; y += 2.6) k.panel(fr, a, y, a + gw, y + 0.08, -0.4);
      } else k.panel(mid, a, y0, a + gw, y1, 0.08);
    }
  });
}

function wallGlass(k: Kit, e: Edge, y0: number, y1: number, o: { u0?: number; u1?: number; lit?: number; g?: Mat } = {}) {
  k.curtain(e, y0, y1, { u0: o.u0, u1: o.u1, glass: o.g ?? glass, frame: fr, bay: 1.55, row: 2.6, lit: o.lit ?? 0.6 });
}

function slot(k: Kit, e: Edge, cx: number, y0: number, y1: number, w: number) {
  k.on(e, () => {
    pane(k, k.glassFor({ glass: dark, lit: 0.4 }), fr, cx - w / 2, y0, cx + w / 2, y1, 1, Math.round((y1 - y0) / 2.5));
    if (k.hi) k.box(brickD, cx + w / 2, y0, 0, cx + w / 2 + 0.12, y1, 0.3, 'n');
  });
}

export default {
  key: 'campus_instructional',
  name: 'Campus Instructional Facility',
  ids: ['osm:way/886109954'],
  match: /(?!)/,
  ref: [-129.9, -568.8, -53.7, -533.2],
  height: 20,
  ownCollision: true,
  view: [-0.6, -0.8],
  doors: [{ at: [GX0, -546.5], main: true }, { at: [-55.2, -546.5] }],
  build(k, s) {
    const inset = k.mid ? 0.5 : 0;
    k.box(brick, BX0, -3, Z1, BX1, SPINE, ZS, 'b', roofL);
    k.solid(BX0, -3, Z1, BX1, SPINE, ZS);
    if (k.mid) k.box(brickD, BX0 - 0.05, SPINE - 0.25, Z1 - 0.05, BX1 + 0.05, SPINE + 0.05, ZS + 0.05, 'bt');
    const south = S(BX0, BX1, ZS), mid = south.len / 2;
    k.on(south, () => {
      if (k.mid) {
        k.box(brickD, 10, TOP + 0.2, 0, south.len - 10, TOP + 0.6, 0.35, 'n');
        for (const u of [10, south.len - 10.4]) k.box(brickD, u, 0, 0, u + 0.4, TOP + 0.2, 0.35, 'nbt');
      }
      for (const { u } of doorsOn(s, [south], 3)) plainDoor(k, u, Math.max(0, s.ground(...south.at(u, 1))));
    });
    for (const sg of [-1, 1]) for (const o of [6.5, 9.5, 12.5, 15.5, 21.5]) slot(k, south, mid + sg * o, 3.2, TOP - 0.4, 0.9);
    const mx = BX0 + mid;
    k.box(steel, mx - 4, G, ZS, mx + 4, TOP, ZS + 1.6, 'n');
    k.solid(mx - 4, G, ZS, mx + 4, TOP, ZS + 1.6);
    wallGlass(k, S(mx - 4, mx + 4, ZS + 1.6), G + 0.4, TOP - 0.4);
    wallGlass(k, E(mx + 4, ZS, ZS + 1.6), G + 0.4, TOP - 0.4);
    wallGlass(k, W(mx - 4, ZS, ZS + 1.6), G + 0.4, TOP - 0.4);
    for (const e of [E(BX1, Z1, ZS), W(BX0, Z1, ZS)]) {
      const c = e.u(BX0, ZS - 3);
      slot(k, e, c, 2.8, SPINE - 0.4, 1.8);
      k.on(e, () => glassDoor(k, c, 0, 1.8, 2.8, fr));
    }

    const XM = X1 - (END + 4 * BAY);
    k.box(spandrel, GX0, -3, GZ2, XM, F2, Z1, 'bs');
    k.box(spandrel, XM, -3, GZ, GX1, F2, Z1, 'bs');
    k.solid(GX0, -3, GZ2, XM, F2, Z1);
    k.solid(XM, -3, GZ, GX1, F2, Z1);
    wallGlass(k, N(GX0, XM, GZ2), 0, F2, { lit: 0.9, g: mat('glass', 0x56666e) });
    wallGlass(k, N(XM, GX1, GZ), 0, G);
    wallGlass(k, W(XM, GZ, GZ2), 0, F2);
    wallGlass(k, W(GX0, GZ2, Z1), 0, F2, { lit: 0.8 });
    wallGlass(k, E(GX1, GZ, Z1), 0, G, { lit: 0.8 });

    const CX = -124.7, CZ0 = -565.2, CZ1 = -550.6, SX0 = -118, SX1 = -107, CH = 4.8;
    k.box(concrete, CX, -3, CZ0, SX0, CH, CZ1, 'b');
    k.solid(CX, -3, CZ0, SX0, CH, CZ1);
    k.box(concrete, CX, -3, CZ1, GX0, 0.8, Z1);
    if (k.hi) {
      for (let y = 0.6; y < CH; y += 0.6) { k.quad(concreteD, [CX - 0.01, y, CZ0], [CX - 0.01, y, CZ1], [CX - 0.01, y + 0.04, CZ1], [CX - 0.01, y + 0.04, CZ0]); k.quad(concreteD, [SX0, y, CZ0 - 0.01], [CX, y, CZ0 - 0.01], [CX, y + 0.04, CZ0 - 0.01], [SX0, y + 0.04, CZ0 - 0.01]); }
    }
    k.on(W(CX, CZ0, CZ1), () => {
      slab(k, mat('plain', 0x1f2124), 2.2, 3.1, 13.2, 4.1, 0.03);
      k.sign({ text: 'UNIVERSITY OF ILLINOIS', fg: 0xd8d8d8, bg: 0x1f2124, font: 'bold' }, 7.7, 3.6, 10.6, 0.9, 0.08);
    });
    for (const { e, u } of doorsOn(s, [N(SX1, XM, GZ2)], 12)) k.on(e, () => glassDoor(k, Math.max(2, u), 0, 3, 3, fr, 0.22));
    const west = W(GX0, CZ1, Z1);
    k.on(west, () => {
      k.box(concrete, 0, -3, 0, west.len, 0.8, 2.2, 'bn');
      k.solid(0, -3, 0, west.len, 0.8, 2.2);
      glassDoor(k, west.len / 2, 0.8, 4.8, 3, fr, 0.22);
      k.box(steel, 0.6, 4.2, 0, west.len - 0.6, 4.7, 1.8, 'n');
      const end = flight(k, concreteD, west.len / 2, 5.6, 0.8, Math.min(0.6, s.ground(CX - 3, -546.7)), 2.2);
      for (const o of [-2.7, 0, 2.7]) k.rail(M.steel, [west.len / 2 + o, 0.8, 2.2], [west.len / 2 + o, Math.min(0.6, s.ground(CX - 3, -546.7)), end], 0.9);
      k.light([west.len / 2, 3.8, 3], 0xffd9a8, 1.2, 16);
    });
    k.on(new Edge([SX0, CZ0], [SX0, GZ2]), () => {
      const L = GZ2 - CZ0, g = 0;
      flight(k, concreteD, L / 2, L, CH, g, 0, (SX1 - SX0) / 30);
      for (const u of [0.1, L / 2, L - 0.1]) k.rail(steel, [u, CH, 0], [u, g, SX1 - SX0], 1);
    });
    k.rail(steel, [CX + 0.1, CH, CZ0 + 0.1], [SX0, CH, CZ0 + 0.1], 1.05);
    k.rail(steel, [CX + 0.1, CH, CZ0 + 0.1], [CX + 0.1, CH, CZ1 - 0.1], 1.05);
    k.rail(steel, [CX + 0.1, CH, CZ1 - 0.1], [GX0, CH, CZ1 - 0.1], 1.05);

    k.box(brick, XM, G, Z0 + inset, X1, F2, Z1, 'bsnt');
    k.box(brick, X0, F2, Z0 + inset, X1, TOP, Z1, 'bs');
    k.solid(XM, G, Z0, X1, F2, Z1);
    k.solid(X0, F2, Z0, X1, TOP, Z1);
    k.box(steel, XM - 0.3, G - 0.7, Z0 - 0.3, X1 + 0.3, G, Z1, '');
    k.box(steel, X0 - 0.3, F2 - 0.8, Z0 - 0.3, XM, F2, Z1, '');
    if (k.mid) {
      k.cap(soffit, rect(X0 + 0.2, Z0 + 0.2, XM, Z1), F2 - 0.83, true);
      k.cap(soffit, rect(XM, Z0 + 0.2, X1 - 0.2, GZ), G - 0.73, true);
    }
    k.box(steel, X0 - 0.1, TOP - 0.6, Z0 - 0.15, X1 + 0.1, TOP + 0.4, Z1, '', canopy);
    const north = N(X0, X1, Z0);
    piers(k, north, 0, 4, G, TOP - 0.6);
    piers(k, north, 4, BAYS, F2, TOP - 0.6);
    k.on(north, () => {
      if (k.mid) {
        k.box(brick, 0, G, -0.6, END, TOP - 0.6, 0, 'ntb');
        k.box(brick, north.len - END, F2, -0.6, north.len, TOP - 0.6, 0, 'ntb');
      }
      for (let b = 0; b <= BAYS; b++) {
        const u = END + b * BAY;
        k.box(steel, u - 0.2, -3, -0.1, u + 0.2, TOP + 1, 0.45, 'bt');
        if (b >= 4) k.solid(u - 0.25, -1, 0, u + 0.25, 4, 0.45);
      }
    });
    const ee = E(X1, Z0, Z1), we = W(X0, Z0, Z1);
    wallGlass(k, ee, G, TOP - 0.6, { u0: 8.6, u1: ee.len - 1.4 });
    wallGlass(k, we, F2, TOP - 0.6, { u0: 1.4, u1: we.len - 7.6 });
    k.on(ee, () => { for (const y of [F2, 15.4]) slab(k, spandrel, 8.6, y - 0.45, ee.len - 1.4, y + 0.45, 0.16); });
    k.on(we, () => { slab(k, spandrel, 1.4, 15, we.len - 7.6, 15.8, 0.16); slab(k, brickD, we.len - 1, F2, we.len, TOP - 0.6, 0.2); });

    const LX = -55.2, LZ = -551.2;
    k.box(spandrel, -61, 3.6, LZ, LX, TOP + 0.4, Z1, '', canopy);
    k.solid(-61, 3.6, LZ, LX, TOP, Z1);
    k.box(spandrel, -61, -3, LZ, LX - 2.2, 3.6, Z1);
    k.solid(-61, -3, LZ, LX - 2.2, 3.6, Z1);
    for (const e of [E(LX, LZ, Z1), N(X1, LX, LZ), S(-61, LX, Z1)]) {
      wallGlass(k, e, 3.8, TOP + 0.3, { lit: 0.9, g: mat('glass', 0x6a86a0) });
      k.on(e, () => { for (const y of [F2 - 0.5, 14.8]) slab(k, spandrel, 0, y, e.len, y + 0.8, 0.15); });
    }
    const ld = E(LX - 2.2, LZ, Z1);
    k.on(ld, () => { glassDoor(k, ld.len / 2, 0, 6, 3.4, fr, 0.1); k.light([ld.len / 2, 3, 3], 0xffd9a8, 1.2, 16); });
    const lounge = E(GX1, GZ, LZ);
    k.on(lounge, () => glassDoor(k, lounge.len / 2, 0, 3.6, 3, fr, 0.22));

    k.box(steel, X0 + 1, TOP + 0.4, Z0 + 1, X1 - 1, TOP + 1.4, Z1);
    k.box(canopy, -129.6, TOP + 1.4, -568.6, -54, TOP + 1.8, Z1 - 0.2, '');
    if (k.hi) for (let u = 6; u < 60; u += 12) k.light([-122 + u, F2 - 1.5, -565], 0xffe2b8, 0.7, 14);

    for (const d of s.doors) d.done = true;
  },
} satisfies Model;
