import type { XZ } from '../../../core/data.ts';
import { Edge, edgesOf, inside, mat, rect, sides, tint, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bars, bays, campusSign, glassDoor, glazing, slab, wallTo } from './_util.ts';

const brick = mat('brick', 0x94543e);
const buff = mat('stone', 0xcdbfa0);
const buffT = mat('plain', 0xcbbd9e);
const zinc = mat('metal', 0x5d6266, { r: 0.55, m: 0.3 });
const zincE = mat('plain', 0x4d5256, { r: 0.5, m: 0.3 });
const zincR = mat('metal', 0x7d8288, { r: 0.55, m: 0.35 });
const alu = mat('plain', 0xb4b8ba, { r: 0.4, m: 0.4 });
const glass = mat('glass', 0x4a5a62, { r: 0.14, m: 0.4 });
const wood = mat('wood', 0xb08458);
const deckM = mat('concrete', 0x8a8a88);
const white = mat('plain', 0xdcdcd6);
const pale = mat('concrete', 0xc8cbce);
const solar = mat('plain', 0x1f2a3e, { r: 0.25, m: 0.5 });

function win(k: Kit, u: number, y: number, w: number, h: number, trim = true) {
  k.panel(k.glassFor({ glass, lit: 0.4 }), u - w / 2, y, u + w / 2, y + h, 0.05);
  if (k.lo) return;
  if (trim) { k.panel(buffT, u - w / 2 - 0.12, y - 0.18, u + w / 2 + 0.12, y, 0.07); k.panel(buffT, u - w / 2 - 0.12, y + h, u + w / 2 + 0.12, y + h + 0.22, 0.07); }
  if (!k.hi) return;
  k.panel(alu, u - w / 2, y + h * 0.3, u + w / 2, y + h * 0.3 + 0.08, 0.08);
  k.panel(alu, u - w / 2, y, u - w / 2 + 0.07, y + h, 0.08); k.panel(alu, u + w / 2 - 0.07, y, u + w / 2, y + h, 0.08);
  k.relief(tint(brick, 0.8), u - w / 2 - 0.1, y, u - w / 2, y + h, 0.1);
}

function wing(k: Kit, e: Edge, rows: number[], split: number, top: number, transom: boolean, skip: [number, number][] = []) {
  const n = Math.max(1, Math.round((e.len - 1) / 5.3)), us = bays(0.5, e.len - 0.5, n), dx = 1.3;
  k.wall(brick, e, -3, split); k.wall(zinc, e, split, top);
  k.on(e, () => {
    k.relief(buffT, 0, split - 0.05, e.len, split + 0.25, 0.14);
    k.relief(buffT, 0, -0.6, e.len, 0.5, 0.08);
    if (k.lo) {
      const rowsN = rows.length + 2;
      k.panel({ s: 'facade', c: glass.c, r: 0.3, m: 0.3, glow: 0.6 }, 0.5, 0, e.len - 0.5, split + (split / (rowsN - 1)), 0.08, [[0, 0], [n * 2, 0], [n * 2, rowsN], [0, rowsN]]);
      return;
    }
    for (const u of us) {
      const out = skip.some(([a, b]) => u > a && u < b);
      if (!out && e.clear(u, 3.6, 1.2)) for (const s of [-1, 1]) win(k, u + s * dx, 1, 1.1, 1.7);
      rows.forEach((y, i) => {
        if (out && i === 0) return;
        for (const s of [-1, 1]) win(k, u + s * dx, y, 1.1, 2.3);
        if (transom) { k.panel({ ...glass, glow: 0.4 }, u - 1.85, y + 2.6, u + 1.85, y + 3.15, 0.05); k.panel(buffT, u - 2, y + 3.15, u + 2, y + 3.4, 0.07); }
      });
      for (const s of [-1, 1]) win(k, u + s * dx, split + 0.8, 1.4, 1.4, false);
    }
  });
}

function entry(k: Kit, e: Edge, u: number, w = 2.2, canopy = false, leaf: Mat = alu) {
  if (k.lo) return;
  k.on(e, () => {
    glassDoor(k, u, 0, w, 2.7, leaf, glass, 0.12);
    k.relief(leaf, u - w / 2, 2.8, u + w / 2, 3.4, 0.1);
    if (canopy) k.box(zincE, u - w / 2 - 0.8, 3.4, 0, u + w / 2 + 0.8, 3.75, 1.8, 'n');
    k.light([u, 3.2, 1.2], 0xffc98a, 0.8, 10);
  });
}

const XW = -357.3, XG = -342.5, A0 = -337.5, A1 = -300.3, XT = -293.8, XE = -280, XN = -281.9;
const ZN = 389.8, ZA = 402.8, ZG = 424.9, ZF = 433, ZW = 442.2, ZS = 480.2;
const yNW = (x: number, z: number) => 13.6 + 0.23 * Math.min(x - XW, z - ZN);
const yE = (x: number) => 18.7 + 0.24 * (XE - x);
const yA = (_x: number, z: number) => 23 - 1.2 * Math.min(1, (z - 401) / 30);

export default {
  key: 'south_quad_bif',
  name: 'Business Instructional Facility',
  ids: ['osm:way/1112153050'],
  match: /(?!)/,
  ref: [-360.9, 389.4, -279.5, 480.4],
  height: 13,
  ownCollision: true,
  view: [0, 1],
  doors: [{ at: [XE, 416.2], main: true }],
  build(k, s) {
    const N = new Edge([XN, ZN], [XW, ZN]), W = new Edge([XW, ZN], [XW, ZW]);
    s.adopt([N, W]);
    wing(k, N, [5.3], 10.2, 13.3, false);
    wing(k, W, [5.0], 10.2, 13.3, true);
    for (const d of N.doors) { entry(k, N, d.u, 2.4, true); d.done = true; }
    for (const d of W.doors) { entry(k, W, d.u, 1.9); d.done = true; }
    const under = (x: number, z: number) => yNW(x, z) - 0.4;
    const NE = new Edge([XN, ZA], [XN, ZN]);
    wallTo(k, brick, NE, -3, 10.2); wallTo(k, zinc, NE, 10.2, under);
    const S = new Edge([XW, ZW], [XG, ZW]);
    wallTo(k, buff, S, -3, 5); wallTo(k, zinc, S, 5, under);
    glazing(k, S, 5.2, 14.8, { glass, frame: alu, u0: 11.3, u1: 13.3, bay: 1, row: 1.9, lit: 0.8 });
    wallTo(k, zinc, new Edge([XN, ZA], [XW + (ZA - ZN), ZA]), 12, under);
    wallTo(k, zinc, new Edge([XG, ZW], [XG, ZA]), 14, under);
    const o = 1.6, dIn = XG - XW;
    slab(k, zincR, zincE, zincE, [[XW - o, ZN - o], [XN + 1, ZN - o], [XN + 1, ZA], [XW + (ZA - ZN), ZA]], yNW, 0.5);
    slab(k, zincR, zincE, zincE, [[XW - o, ZN - o], [XW + (ZA - ZN), ZA], [XG + 0.2, ZN + dIn + 0.2], [XG + 0.2, ZW + 1], [XW - o, ZW + 1]], yNW, 0.5);
    k.solid(XW, -3, ZN, XN, 13.5, ZA); k.solid(XW, -3, ZA, XG, 13.5, ZW);

    const G = sides(XG, ZA, A0, ZW);
    k.box(brick, XG, -3, ZA, A0, 15.2, ZW, 'b', deckM);
    k.on(G.S, () => { k.relief(buffT, 0, 14.9, G.S.len, 15.2, 0.1); win(k, 2.5, 1, 1.2, 1.7); });
    k.on(G.E, () => { k.relief(buffT, 0, 14.9, G.E.len, 15.2, 0.1); for (const u of [8, 13]) for (const y of [1.1, 5.5, 10]) win(k, u, y, 1, 1.4, false); });
    entry(k, G.E, G.E.u(A0, 427.8), 1.9);
    k.solid(XG, -3, ZA, A0, 15, ZW);

    const F = new Edge([A0, ZG], [A1, ZG]), FH = yA(0, ZG) - 1;
    glazing(k, F, 0.6, FH, { glass: { ...glass, c: 0x52656e }, frame: alu, bay: 3.1, row: 1.5, lit: 1 });
    k.wall(zincE, F, -3, 0.6);
    k.on(F, () => {
      for (let i = 1; i < 6; i++) {
        const u = (F.len * i) / 6;
        k.panel({ ...white, c: 0xa9adae, glow: 0.25 }, u - 0.35, 0.6, u + 0.35, FH, 0.06);
        if (k.mid) k.relief(zincE, u - 0.07, 0.6, u + 0.07, FH, 0.16);
      }
      if (k.mid) for (const y of [5.1, 10.1, 15.1]) k.relief(zincE, 0, y - 0.2, F.len, y + 0.2, 0.3);
    });
    entry(k, F, F.len * 0.6, 5.6);
    entry(k, F, 3.2, 1.9);
    const clere = (e: Edge, y0: number) => {
      k.wall(zinc, e, -3, y0);
      glazing(k, e, y0, (u) => { const [x, z] = e.at(u); return yA(x, z) - 1; }, { glass, frame: alu, bay: 1.9, row: 2, lit: 0.9 });
    };
    clere(new Edge([A1, ZA], [A0, ZA]), 16.2);
    clere(new Edge([A0, ZA], [A0, ZG]), 15.1);
    clere(new Edge([A1, ZG], [A1, ZA]), 18.6);
    const th = (_x: number, z: number) => 0.5 + 0.5 * Math.min(1, Math.max(0, (ZF - z) / (ZF - ZG)));
    slab(k, pale, wood, zincE, rect(A0 - 1.6, 401.2, A1 + 2.2, ZF), yA, th);
    if (k.hi) for (let x = A0 - 1.6 + 2.5; x < A1 + 2; x += 2.5) k.beam(zincE, [x, yA(x, ZF) - th(x, ZF) - 0.03, ZF - 0.1], [x, yA(x, ZG) - 1.03, ZG], 0.08, 0.06);
    k.solid(A0, -3, ZA, A1, 22, ZG);

    const SPLIT = 14.8, rows = [5.2, 9.8];
    const E = new Edge([XE, ZS], [XE, 397.7]);
    s.adopt([E]);
    const b0 = E.u(XE, 419), b1 = E.u(XE, 397.7);
    wing(k, E.sub(0, E.u(XE, ZA)), rows, SPLIT, 18.3, true, [[b0 - 1.5, Infinity]]);
    k.wall(brick, E.sub(E.u(XE, ZA), E.len), -3, 13.5);
    k.box(buff, XE - 0.1, -3, 397.7, XE + 0.5, 9.4, 419, 'bw');
    const EB = new Edge([XE + 0.5, 419], [XE + 0.5, 397.7]);
    entry(k, EB, EB.u(XE, 416.2), 2.8, true, wood);
    for (const d of E.doors) d.done = true;
    k.on(EB, () => {
      k.relief(buffT, 0, 9.1, EB.len, 9.5, 0.12);
      for (const u of bays(6, EB.len - 1, 5)) { win(k, u, 1, 1.1, 1.8); win(k, u, 5.4, 1.1, 1.8); }
    });
    k.solid(XE - 0.1, -3, 397.7, XE + 0.5, 9.4, 419);

    const ES = new Edge([XT, ZS], [XE, ZS]);
    wallTo(k, brick, ES, -3, SPLIT); wallTo(k, zinc, ES, SPLIT, (x) => yE(x) - 0.4);
    wallTo(k, zinc, new Edge([XE, ZA], [XT, ZA]), 13, (x) => yE(x) - 0.4);
    wallTo(k, zinc, new Edge([XT, ZA], [XT, ZS]), 18, (x) => yE(x) - 0.4);
    k.on(ES, () => {
      k.relief(buffT, 0, SPLIT - 0.05, ES.len, SPLIT + 0.25, 0.14);
      for (const u of bays(1, ES.len - 1, 4)) { win(k, u, 1, 1.1, 1.7); for (const y of rows) win(k, u, y + 0.2, 1.1, 2.3); win(k, u, SPLIT + 0.8, 1.2, 1.4, false); }
    });
    slab(k, zincR, zincE, zincE, rect(XT - 0.4, ZA - 1, XE + 1.8, ZS + 1.2), yE, 0.5);
    const C = new Edge([A1, ZG], [A1, 471]), ST = 15;
    k.wall(brick, C, -3, ST);
    k.on(C, () => {
      k.relief(buffT, 0, ST - 0.3, C.len, ST, 0.12);
      k.relief(buffT, 0, -0.6, C.len, 0.6, 0.08);
      if (k.mid) k.panel(buffT, 0, 4.2, C.len, 4.45, 0.05);
      const us = bays(0.8, C.len - 0.8, 17);
      if (k.lo) k.panel({ s: 'facade', c: glass.c, glow: 0.6 }, 0.8, 0.5, C.len - 0.8, ST - 0.5, 0.08, [[0, 0], [17, 0], [17, 3], [0, 3]]);
      else for (const u of us) { if (Math.abs(u - C.u(A1, 467)) > 2.2) win(k, u, 1.1, 1.1, 1.9); for (const y of rows) win(k, u, y, 1.1, 2.5); }
    });
    entry(k, C, C.u(A1, 467), 1.9);
    k.box(zinc, A1 + 1.4, ST, ZA, XT, 18.7, 471, 'be', tint(pale, 0.8));
    k.cap(tint(pale, 0.8), rect(A1, ZA, A1 + 1.4, 471), ST);
    const C4 = new Edge([A1 + 1.4, ZG], [A1 + 1.4, 471]);
    k.on(C4, () => { if (k.mid) for (const u of bays(0.8, C4.len - 0.8, 12)) win(k, u, ST + 1, 1.4, 1.4, false); });
    k.wall(brick, new Edge([A1, ZA], [A1, ZG]), -3, 18.6);
    k.box(buff, A1 - 0.3, -3, 471, XT, 19.6, ZS, 'b', tint(buffT, 0.9));
    k.on(new Edge([A1 - 0.3, 471], [A1 - 0.3, ZS]), () => { for (let y = 6; y < 18; y += 4.5) win(k, 4.5, y, 1, 1.1, false); });
    k.solid(A1, -3, ZA, XE, 18.5, ZS);

    k.box(buff, -355.4, -3, ZW, -339.6, 5, 452, 'bn', zincE);
    entry(k, new Edge([-339.6, 452], [-339.6, ZW]), 4.2, 4, true, zincE);
    entry(k, new Edge([-355.4, ZW], [-355.4, 452]), 2.4, 1.9);
    k.solid(-355.4, -3, ZW, -339.6, 5, 450);
    oval(k);

    for (const d of s.doors) d.done = true;
    campusSign(k, -274.5, 424, 1, 0, 'Gies College of Business', 0x13294b);
  },
} satisfies Model;

function oval(k: Kit) {
  const cx = -349.1, cz = 462.3, a = 0.28, n = k.pick(36, 20, 12);
  const R: XZ[] = Array.from({ length: n }, (_, i) => {
    const t = (i / n) * Math.PI * 2, u = Math.cos(t) * 11.2, v = Math.sin(t) * 14.2;
    return [cx + u * Math.cos(a) - v * Math.sin(a), cz + u * Math.sin(a) + v * Math.cos(a)];
  });
  const y = (_x: number, z: number) => 10.3 - 0.0115 * Math.max(0, z - 455) ** 2;
  const edgeM = edgesOf(R);
  edgeM.forEach((e, i) => {
    wallTo(k, buff, e, -3, (x, z) => y(x, z) - 0.6);
    const out = new Edge(e.at(-0.03, 0.25), e.at(e.len + 0.03, 0.25));
    wallTo(k, zincE, out, (x, z) => y(x, z) - 0.7, y);
    if (k.mid && i % k.pick(5, 4, 9) === 2 && e.nz > -0.3) k.on(e, () => {
      const w = k.hi ? 1.6 : 1.4; k.panel({ ...glass, glow: 0.9 }, e.len / 2 - w, 1.4, e.len / 2 + w, 2.1, 0.15);
      if (k.hi) bars(k, alu, e.len / 2 - w, 1.4, e.len / 2 + w, 2.1, 3, 1, 0.06, 0.2);
    });
  });
  const core: XZ[] = R.map(([x, z]) => [cx + (x - cx) * 0.55, cz + (z - cz) * 0.55]);
  const big = edgesOf(R.map(([x, z]): XZ => [cx + (x - cx) * 1.025, cz + (z - cz) * 1.02]));
  const sm = edgesOf(core), P = (p: XZ, d = 0): V3 => [p[0], y(p[0], p[1]) + d, p[1]];
  const deck = mat('metal', 0x45484d, { r: 0.6, m: 0.3 });
  big.forEach((e, i) => {
    k.quad(deck, P(e.a), P(e.b), P(sm[i].b), P(sm[i].a));
    k.poly(deck, [P(sm[i].a), P(sm[i].b), P([cx, cz])]);
    if (k.mid) k.quad(zincE, P(e.b, -0.7), P(e.a, -0.7), P(edgeM[i].a, -0.7), P(edgeM[i].b, -0.7));
  });
  if (k.mid) for (let i = 0; i < 7; i++) {
    const z = 452.5 + i * 3.4;
    let x0 = cx, x1 = cx;
    while (inside(R, x0 - 2, z + (x0 - cx) * 0.25) && inside(R, x0 - 2, z - 1.5 + (x0 - cx) * 0.25)) x0 -= 0.5;
    while (inside(R, x1 + 2, z + (x1 - cx) * 0.25) && inside(R, x1 + 2, z - 1.5 + (x1 - cx) * 0.25)) x1 += 0.5;
    if (x1 - x0 < 3) continue;
    const q = (x: number, dz: number, h: number): V3 => { const zz = z + dz + (x - cx) * 0.25; return [x, y(x, zz) + h, zz]; };
    k.quad2(solar, q(x0, 1, 0.25), q(x1, 1, 0.25), q(x1, -1, 1.0), q(x0, -1, 1.0));
  }
  k.solidPrism(R.filter((_, i) => n < 20 || i % 2 === 0), -3, 6);
}
