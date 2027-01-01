import { M, edgesOf, mat, rect, tint, type Edge, type Kit, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { E, N, S, W, arched, bar, block, cornice, disc, flat, flight, glow, handrail, leaves, oculus, pediment, quoins, roofA, row, sash, slab, slope, squared } from './_kit.ts';

const brick = mat('brick', 0x8e4a3c);
const brickD = tint(brick, 0.8);
const stone = mat('stone', 0xd6cdbb);
const trim = mat('plain', 0xd6cdbb);
const trimD = mat('plain', 0xbdb3a0);
const fr = mat('plain', 0xe6e4dc, { r: 0.55 });
const slate = mat('slate', 0x63646a);
const copper = mat('plain', 0x7fa89a, { r: 0.55, m: 0.2 });
const capM = mat('plain', 0x5c5d63, { r: 0.5, m: 0.3 });
const stained = mat('glass', 0x4c5862, { r: 0.25, m: 0.3 });

const CX = -242.15, X0 = -252, X1 = -232.3, Z0 = 177.5, Z1 = 208.35, FX0 = -247.45, FX1 = -236.85, ZF = 212.35, ZB = 171.9;
const TOP = 11.9, RISE = 4.9, GRISE = 3.3, FL = 1.45;

const win = { fr, sill: trim, key: trim, cols: 2, rows: 4, pad: 0.1 };
const big = (k: Kit, cx: number, y: number, w: number, h: number) =>
  arched(k, cx, y, w, h, { fr, sill: trim, key: trim, impost: trim, ring: brickD, ringT: 0.35, cols: 3, rows: Math.round(h / 1.1), fan: 6, gl: k.glassFor({ glass: stained, lit: 0.5 }) });

function nave(k: Kit, e: Edge) {
  k.wall(brick, e, -3, TOP);
  const us = row(0.6, e.len - 0.6, 7);
  k.on(e, () => {
    slab(k, stone, 0, -1, e.len, 0.55, 0.12);
    cornice(k, trim, 0, e.len, TOP - 0.1, 0.7, 1.1, 0.75, 0.75);
    quoins(k, trim, 0, 1, 0.55, TOP - 1.1, 1.1, 1.05, 0.1); quoins(k, trim, e.len, -1, 0.55, TOP - 1.1, 1.1, 1.05, 0.1);
    const last = e.side === 'W' ? us.length - 1 : 0;
    us.forEach((u, i) => {
      if (i === last) { big(k, u, 5.6, 1.9, 4.3); sash(k, u, 3.3, 1.9, 1.3, { ...win, cols: 3, rows: 2, key: null }); }
      else big(k, u, 3.9, 1.9, 6);
      if (k.mid) sash(k, u, 0.9, 1.5, 1.1, { ...win, rows: 2, cols: 2, sill: null });
      if (k.hi && (i === 2 || i === 4)) k.box(M.steel, u + 2.05, 0.5, 0.05, u + 2.2, TOP - 1, 0.2, 'nbt');
    });
  });
}

function tablet(k: Kit, c: number, y: number, w: number, h: number) {
  flat(k, trim, [[c - w / 2, y + 0.2], [c + w / 2, y + 0.2], [c + w / 2, y + h], [c - w / 2, y + h]], 0.06);
  flat(k, trim, [[c - w / 2, y], [c - w / 2 + 0.4, y], [c - w / 2 + 0.4, y + 0.2], [c - w / 2, y + 0.2]], 0.06);
  flat(k, trim, [[c + w / 2 - 0.4, y], [c + w / 2, y], [c + w / 2, y + 0.2], [c + w / 2 - 0.4, y + 0.2]], 0.06);
}

const model: Model = {
  key: 'st_johns_chapel', name: "St. John's Chapel", ids: ['osm:way/260125649'], match: /(?!)/,
  ref: [-252.2, 171.8, -232.2, 212.4], height: TOP, view: [-0.7, 0.7], ownCollision: true,
  build(k, s) {
    for (const d of s.doors) d.done = true;
    squared(k, s, -242, 193, 0.012, (f) => {
      k.solid(X0, -3, Z0, X1, TOP, Z1); k.solid(FX0, -3, ZB, FX1, TOP, ZF);
      nave(k, W(X0, Z0, Z1)); nave(k, E(X1, Z0, Z1));

      for (const e of edgesOf(rect(X0, Z0, X1, Z1))) {
        if (e.side === 'E' || e.side === 'W') continue;
        k.wall(brick, e, -3, TOP);
        const c = e.len / 2, half = (FX1 - FX0) / 2;
        k.on(e, () => {
          cornice(k, trim, 0, c - half, TOP - 0.1, 0.7, 1.1, 0.75, 0.4); cornice(k, trim, c + half, e.len, TOP - 0.1, 0.7, 1.1, 0.75, 0.4);
          for (const [x, d] of [[0, 1], [e.len, -1]]) {
            quoins(k, trim, x, d, e.side === 'S' ? 6 : 0.5, TOP - 1.1, 1.1, 1.05, 0.1);
            if (e.side === 'S') sash(k, x + d * 2.5, 7.6, 1.2, 2.3, win);
          }
        });
      }
      for (const [a, b] of [[X0, FX0], [FX1, X1]]) {
        k.box(brick, a, -3, Z1, b, 6, Z1 + 1.8, 'bn', slate); k.solid(a, -3, Z1, b, 6, Z1 + 1.8);
        for (const e of edgesOf(rect(a, Z1, b, Z1 + 1.8))) if (e.side !== 'N') k.on(e, () => {
          slab(k, stone, 0, -1, e.len, 0.55, 0.08); slab(k, trim, 0, 5, e.len, 5.25, 0.1); block(k, trim, 0, 5.85, e.len, 6.1, 0.15);
        });
      }

      const back: [Edge, boolean][] = [[W(FX0, Z1, ZF), true], [E(FX1, Z1, ZF), true], [W(FX0, ZB, Z0), false], [E(FX1, ZB, Z0), false]];
      for (const [e, front] of back) {
        k.wall(brick, e, -3, TOP);
        k.on(e, () => {
          cornice(k, trim, 0, e.len, TOP, 0.6, 1.1, 0.75, 0.3);
          if (!front) return;
          const east = e.side === 'E';
          quoins(k, trim, east ? 0 : e.len, east ? 1 : -1, 0.5, TOP - 1.1, 0.9, 1.05, 0.1);
          slab(k, stone, 0, -1, e.len, FL, 0.1);
        });
      }
      k.wall(brick, N(FX0, FX1, ZB), -3, TOP);
      const fe = S(FX0, FX1, ZF), c = fe.len / 2, pitch = 2.9, ent = 10.05;
      k.wall(brick, fe, -3, TOP);
      k.on(fe, () => {
        const g = f.g(fe, c, 5), end = flight(k, mat('concrete', 0xc9c1b1), c, 10.2, FL, g, 1.8);
        for (const s of [-1.5, 1.5, -4.9, 4.9]) handrail(k, c + s, FL, 1.8, g, end);
        [-1, 0, 1].forEach((i) => {
          const u = c + i * pitch, w = 1.75, h = 3.7;
          arched(k, u, FL, w, h, { fr, gl: glow, ring: trim, ringT: 0.28, key: trim, cols: 1, rows: 1, fan: 7, head: FL + h - w / 2 - 0.05 });
          if (k.mid) for (const s of [-1, 1]) k.box(trim, u + s * (w / 2 + 0.14) - 0.14, FL, 0, u + s * (w / 2 + 0.14) + 0.14, FL + h - w / 2, 0.14, 'nbt');
          leaves(k, u, FL, i ? 1.2 : 1.6, 2.7, fr, i ? 1 : 2, 0.3, 0.1);
          if (i && k.mid) k.panel(fr, u - w / 2, FL, u + w / 2, FL + 2.8, 0.08);
          tablet(k, u, 6, 1.8, 1.05);
          sash(k, u, 7.9, 1, 1.65, { ...win, cols: 1, rows: 2 });
        });
        for (const i of [-1.5, -0.5, 0.5, 1.5]) {
          const u = c + i * pitch;
          k.box(trim, u - 0.45, FL, 0, u + 0.45, ent, 0.22, 'nbt');
          if (k.mid) { k.box(trim, u - 0.55, FL, 0, u + 0.55, FL + 0.4, 0.32, 'nb'); k.box(trim, u - 0.6, ent - 0.75, 0, u + 0.6, ent, 0.38, 'nt'); }
          if (k.hi) for (const j of [-1, 0, 1]) disc(k, trimD, u + j * 0.33, ent - 0.42, 0.13, 0.36, 0.2, 8);
        }
        k.box(trim, c - 5, ent, 0, c + 5, TOP - 0.25, 0.3, 'nt');
        cornice(k, trim, c - 5.3, c + 5.3, TOP, 0.85, 1.1, 0.7, 0.3);
        quoins(k, trim, 0, 1, FL, ent, 0.4, 1.05, 0.1); quoins(k, trim, fe.len, -1, FL, ent, 0.4, 1.05, 0.1);
        pediment(k, c, fe.len, TOP, GRISE, brick, trim, { t: 0.55, d: 0.7, over: 0.55, modillions: true });
        if (k.mid) oculus(k, c, TOP + 1.35, 0.5, trim, fr, 0.5, 4);
        if (k.hi) for (const u of [-3.6, -1.3, 1.3, 3.6]) k.lathe(trimD, c + u, TOP, 0.4, [[0.14, 0], [0.1, 0.15], [0.22, 0.4], [0.15, 0.62], [0.22, 0.7], [0, 0.95]], 8);
        const ay = TOP + GRISE + 0.15;
        k.cbox(trim, c, ay - 0.1, 0.3, 0.5, 0.35, 0.4);
        k.cbox(trim, c, ay + 0.25, 0.3, 0.22, 1.5, 0.2);
        k.cbox(trim, c, ay + 1.1, 0.3, 0.95, 0.22, 0.22, '');
        k.light([c, FL + 3.5, 1.5], 0xffc98a, 1, 14);
      });

      const o = 0.7, ye = TOP - 0.15, yr = TOP + RISE, r0: V3 = [CX, yr, 184], r1: V3 = [CX, yr, 202];
      const [a, b, c2, d2] = ([[X0 - o, Z0 - o], [X1 + o, Z0 - o], [X1 + o, Z1 + o], [X0 - o, Z1 + o]]).map(([x, zz]): V3 => [x, ye, zz]);
      slope(k, slate, [a, b, r0]); slope(k, slate, [b, c2, r1, r0]); slope(k, slate, [c2, d2, r1]); slope(k, slate, [d2, a, r0, r1]);
      k.cap(trimD, rect(X0 - o, Z0 - o, X1 + o, Z1 + o), ye, true);
      roofA(k, slate, 'z', ZB, ZF + 0.65, FX0 - 0.55, FX1 + 0.55, TOP + 0.2 - 0.38, TOP + GRISE + 0.22);
      k.poly(brick, [[FX1, TOP, ZB], [FX0, TOP, ZB], [CX, TOP + GRISE, ZB]]);

      const z = 193, h = 1.7, y0 = 20.2;
      k.cbox(slate, CX, 15.5, z, h * 2, y0 - 15.5, h * 2, 'bt');
      for (const e of edgesOf(rect(CX - h, z - h, CX + h, z + h))) k.on(e, () => {
        disc(k, fr, h, 18.8, 0.6, 0.06);
        if (k.hi) { bar(k, M.iron, [h, 18.8], [h, 19.25], 0.04, 0.08); bar(k, M.iron, [h, 18.8], [h + 0.32, 18.75], 0.04, 0.08); }
        if (k.mid) k.balustrade(copper, 0.05, 2 * h - 0.05, y0 + 0.2, -0.1, 0.6);
      });
      k.cbox(copper, CX, y0, z, h * 2 + 0.3, 0.2, h * 2 + 0.3, '');
      const r = 1.35, ly = y0 + 0.2;
      k.lathe(copper, CX, ly, z, [[r, 0], [r, 2.5], [r + 0.22, 2.55], [r + 0.22, 2.85], [r - 0.05, 2.95]], 8, { flat: true, a0: Math.PI / 8, a1: Math.PI * 2 + Math.PI / 8 });
      if (k.mid) for (let i = 0; i < 8; i++) k.at(CX, ly, z, (i * Math.PI) / 4, () => {
        const d = r * 0.924 + 0.02;
        k.panel(tint(copper, 0.7), -0.38, 0.7, 0.38, 2.3, d);
        if (k.hi) for (let j = 0; j < 7; j++) k.panel(copper, -0.38, 0.8 + j * 0.22, 0.38, 0.88 + j * 0.22, d + 0.015);
      });
      k.lathe(capM, CX, ly + 2.95, z, [[1.3, 0], [0.95, 0.35], [0.75, 1.0], [0.4, 1.6], [0.08, 2.0], [0.05, 2.9], [0, 3.2]], 8, { flat: true, a0: Math.PI / 8, a1: Math.PI * 2 + Math.PI / 8 });
    });
  },
};
export default model;
