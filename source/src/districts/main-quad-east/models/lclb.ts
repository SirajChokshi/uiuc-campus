import { M, edgesOf, mat, rect, type Kit } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { farRow, leaves, span, transomWin } from './_common.ts';

const brick = mat('brick', 0x82503f), brickD = mat('brick', 0x6c4034), brickL = mat('brick', 0x8e5a4a), soffit = mat('plain', 0xc9c3b8), edge = mat('plain', 0x2a2522);
const frame = mat('plain', 0x332c28, { r: 0.5, m: 0.3 }), fins = mat('metal', 0x45484b), finL = mat('metal', 0x5d6063);
const deck = mat('concrete', 0xd2d3d2), pavers = mat('pavers', 0x7c4c40);

const L = 70.8, D = 36.5, HL = L / 2, HD = D / 2;
const Y2 = 3.5, Y3 = 7.0, Y4 = 10.4, TOP = 15.4, I3 = 1.7, I2 = 3.1, I1 = 4.7, BIG = 1.15, SMALL = 0.8;

const glassO = { frame, rows: 1, lit: 0.35, mid: false };

function win(k: Kit, u: number, y: number, h: number, d: number) {
  const z = -d + 0.04;
  if (k.mid) k.panel(frame, u - 1.0, y - 0.12, u + 1.0, y + h + 0.12, z - 0.01);
  transomWin(k, u, y, 1.75, h, { ...glassO, z: z + 0.02 });
  if (k.hi) {
    k.panel(brickD, u - 0.9, y - 0.62, u + 0.9, y - 0.16, z);
    k.relief(brickD, u - 0.95, y - 0.16, u + 0.95, y - 0.08, 0.12, z);
  }
}

function glazed(k: Kit, a: number, b: number, door = true) {
  const z = -I1 + 0.05;
  k.panel({ ...M.glass, glow: 0.9 }, a, 0.05, b, Y2 - 0.05, z);
  if (!k.mid) return;
  k.panel(frame, a, 2.45, b, 2.57, z + 0.03);
  const bars = Math.round((b - a) / 1.2);
  for (let i = 0; i <= bars; i++) { const u = a + ((b - a) * i) / bars; k.panel(frame, u - 0.06, 0, u + 0.06, Y2, z + 0.03); }
  if (door) leaves(k, (a + b) / 2, 0, 2.2, 2.45, frame, z + 0.02);
}

interface Side { len: number; big: number[]; small: number[]; top: number[]; glass?: number[]; block?: number; centre?: boolean }

function side(k: Kit, s: Side) {
  const h = s.len / 2;
  const pier = (u: number, w: number, d: number, top: number) => {
    k.box(brick, u - w, -3, -I1, u + w, top, -d, 'btn');
    k.solid(u - w, -3, -I1, u + w, top, -d);
  };
  for (const u of s.big) pier(u, BIG, 0, Y4);
  for (const u of s.small) pier(u, SMALL, I3, Y3);

  if (k.mid) {
    for (const [y, d] of [[Y4, 0], [Y3, I3], [Y2, I2]]) k.panel(edge, -h + d, y, h - d, y + 0.1, -d + 0.03);
    if (k.hi) for (const y of [14.15, 12.9]) k.panel(brickL, -h, y, h, y + 0.22, 0.02);
  }
  const cuts: [number, number][] = s.big.map((u) => [u - BIG, u + BIG]);
  if (s.block) cuts.push([-s.block, s.block]);
  const gaps = (c: [number, number][], lim: number) => {
    const e = [-lim, ...c.sort((p, q) => p[0] - q[0]).flat(), lim], out: [number, number][] = [];
    for (let i = 0; i < e.length; i += 2) out.push([e[i], e[i + 1]]);
    return out;
  };
  const high = gaps([...cuts], h - I3), low = gaps([...cuts, ...s.small.map((u): [number, number] => [u - SMALL, u + SMALL])], h - I3 - 3.2);
  const four = (a: number, b: number) => [a + 1.4, (a + b) / 2 - 1.75, (a + b) / 2 + 1.75, b - 1.4];

  if (k.lo) {
    farRow(k, -h + 1.5, h - 1.5, 12.0, 13.9, brick.c);
    farRow(k, -h + I3 + 0.5, h - I3 - 0.5, 8.4, 10.2, brick.c, -I3 + 0.06);
    farRow(k, -h + I2 + 1.5, h - I2 - 1.5, 5.0, 6.8, brick.c, -I2 + 0.06);
  } else {
    for (const u of s.top) win(k, u, 11.95, 1.9, 0);
    for (const [a, b] of high) {
      const w = b - a, c = (a + b) / 2;
      const us = s.centre && a < 0 && b > 0 ? four(a + 0.4, b - 0.4) : w > 12 ? [a + 1.1, c - 1.9, c + 1.9, b - 1.1] : w > 8 ? [a + 1.4, c, b - 1.1] : w > 4.5 ? [a + 1.3, b - 1.3] : w > 2.2 ? [c] : [];
      for (const u of us) win(k, u, 8.4, 1.8, I3);
    }
    for (const [a, b] of low) {
      const w = b - a;
      for (const u of w > 12 ? four(a + 0.4, b - 0.4) : w > 4.4 ? [a + 1.1, b - 1.1] : w > 2 ? [(a + b) / 2] : []) win(k, u, 5.0, 1.8, I2);
    }
  }
  for (const [a, b] of low) {
    if (s.centre && a < 0 && b > 0) { glazed(k, a + 2.4, b - 2.4, false); continue; }
    if (s.glass?.some((u) => u > a && u < b)) {
      const c = (a + b) / 2, w = Math.min(2.6, (b - a) / 2 - 0.3);
      glazed(k, c - w, c + w);
      k.light([c, 3, -2.5], 0xffd9a8, 1, 12);
    }
    if (k.hi) k.cbox(M.lamp, (a + b) / 2, Y2 - 0.12, -I1 + 0.8, 0.4, 0.12, 0.4, 't');
  }
}

const storey = (i: number) => rect(-HL + i, -HD + i, HL - i, HD - i);

export default {
  key: 'lclb', name: 'Literatures, Cultures & Linguistics Building', ids: ['osm:way/49898804'], match: /(?!)/,
  ref: [51.7, 116.6, 123.1, 154.2], height: 15.4, view: [-1, 0], ownCollision: true,
  doors: [{ at: [123, 135.6], main: true }],
  build(k, s) {
    for (const d of s.doors) d.done = true;
    k.at(87.4, 0, 135.4, 0.0155, () => {
      k.prism(brick, storey(I1), -3, Y2, null); k.solidPrism(storey(I1), -3, Y2);
      if (k.mid) k.cap(pavers, storey(0.3), 0.06);
      for (const [i, y0, y1] of [[I2, Y2, Y3], [I3, Y3, Y4], [0, Y4, TOP]]) {
        for (const e of edgesOf(storey(i))) k.wall(brick, e, y0, y1);
        k.cap(soffit, storey(i), y0, true);
        k.solidPrism(storey(i), y0, y1);
      }
      for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        const x = sx * (HL - I3 - 1.6), z = sz * (HD - I3 - 1.6), r = rect(x - 1.6, z - 1.6, x + 1.6, z + 1.6);
        k.prism(brick, r, -3, Y3, null); k.solidPrism(r, -3, Y3);
      }
      k.cap(deck, storey(0), TOP - 0.4);
      if (k.mid) k.parapet(brickD, storey(0.01), TOP - 0.4, 0.5, 0.4);
      else k.cap(deck, storey(0), TOP);

      const axes = Array.from({ length: 7 }, (_, i) => -27 + 9 * i);
      const long: Omit<Side, 'glass'> = { len: L, big: axes.filter((_, i) => i % 2 === 0), small: axes.filter((_, i) => i % 2), top: [-HL + 2.6, ...axes.flatMap((u) => [u - 1.8, u + 1.8]), HL - 2.6] };
      k.face(0, HD, 0, 1, () => side(k, { ...long, glass: [-13.5, 4.5, 13.5] }));
      k.face(0, -HD, 0, -1, () => side(k, { ...long, glass: [13.5, -4.5] }));
      const c = 8.1;
      k.face(-HL, 0, -1, 0, () => side(k, { len: D, big: [-c, c], small: [], centre: true, glass: [11], top: [-15.6, -11, -5.6, -1.9, 1.9, 5.6, 11, 15.6] }));
      k.face(HL, 0, 1, 0, () => side(k, { len: D, big: [], small: [], block: 6.2, top: [-15.5, -11.8, -8.2, 8.2, 11.8, 15.5] }));

      const gap = 1.25, tx = HL + 2.8, tz = 0.8;
      for (const e of [-1, 1]) {
        const z0 = tz + e * gap, z1 = tz + e * 6.1;
        k.box(brick, HL - 5, -3, z0, tx, TOP + 0.7, z1, 'b', M.membrane); k.solid(HL - 5, -3, z0, tx, TOP + 0.7, z1);
        if (k.mid) for (const y of [3, 8, 13]) k.cbox(M.lamp, tx, y, tz + e * (gap + 0.5), 0.2, 0.35, 0.2, '');
      }
      k.box(edge, HL - 5, -3, tz - gap, HL + 1, TOP - 0.3, tz + gap, 'bns'); k.solid(HL - 5, -3, tz - gap, HL + 1, TOP, tz + gap);
      k.face(HL + 1, tz, 1, 0, () => {
        leaves(k, 0, 0, 1.9, 2.6, M.steel);
        k.panel(soffit, -gap, 2.8, gap, 3.6, 0.06);
        for (const y of span(3.8, TOP - 0.5, 3)) transomWin(k, 0, y - 1.6, 2.1, 3.2, { frame: M.steel, rows: 1, lit: 1 });
        k.light([0, 3.2, 2.5]);
      });

      const P = rect(-HL + 7, -7.6, HL - 3, 7.6);
      k.prism(fins, P, TOP - 0.4, 19.2, deck); k.solidPrism(P, TOP, 19.2);
      if (k.mid) for (const e of edgesOf(P)) k.on(e, () => {
        k.relief(finL, 0, 19, e.len, 19.25, 0.2);
        if (k.hi) for (const u of span(0, e.len, Math.round(e.len / 0.9))) k.relief(finL, u - 0.05, TOP, u + 0.05, 19, 0.16);
      });
      k.hvac(-HL + 14, 19.2, 0.5, 5, 3.5, 1.0);
    });
  },
} satisfies Model;
