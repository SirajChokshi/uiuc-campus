import { M, mat, rect, sides, type Edge, type Kit, type P2 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { carve, claim, farRow, flight, groundOn, ionic, leaves, oval, pediment, sash, span, wall } from './_common.ts';

const brick = mat('brick', 0x86544a), brickD = mat('brick', 0x6e463e);
const buff = mat('plain', 0xc9ab7c), buffD = mat('plain', 0xa98c62);
const stone = mat('stone', 0xc4bdb0), step = mat('plain', 0xb9b3a8);
const slate = mat('slate', 0x6f747c), deck = mat('concrete', 0xc9cacb);
const frame = mat('plain', 0xebeae3, { r: 0.5 }), INK = 0x7d6544;

const BASE = 1.7, R1 = 2.15, R2 = 5.65, H12 = 2.3, E0 = 8.1, E1 = 9.55, R3 = 9.95, H3 = 1.95, C0 = 12.45, EAVE = 13.1;

const RING: P2[] = [[55.2, -4.2], [75.7, -4.2], [75.7, 25.6], [87, 25.6], [87, 41.4], [75.7, 41.4], [75.7, 70], [55.2, 70], [55.2, 57], [58.1, 57], [58.1, 41.4], [54.85, 41.4], [54.85, 25.6], [58.1, 25.6], [58.1, 9.4], [55.2, 9.4]];

function group(k: Kit, c: number, n: number, y: number, h: number, o: { w?: number; pitch?: number; cap?: boolean; sill?: boolean; key?: boolean } = {}) {
  const w = o.w ?? 1.25, p = o.pitch ?? 1.7, half = ((n - 1) * p + w) / 2;
  if (k.lo) return farRow(k, c - half, c + half, y, y + h, brick.c);
  for (let i = 0; i < n; i++) {
    const u = c + (i - (n - 1) / 2) * p;
    sash(k, u, y, w, h, { frame, mid: false });
    if (o.key && k.hi) {
      k.panel(brickD, u - w / 2 - 0.1, y + h, u + w / 2 + 0.1, y + h + 0.32, 0.03);
      k.relief(buff, u - 0.11, y + h, u + 0.11, y + h + 0.36, 0.1);
    }
  }
  if (o.cap && k.hi) for (let i = 0; i <= n; i++) { const u = c + (i - n / 2) * p, g = (p - w) / 2; k.relief(buff, u - g - 0.03, y + h - 0.45, u + g + 0.03, y + h + 0.1, 0.1); }
  if (o.sill !== false && k.hi) k.relief(buff, c - half - 0.1, y - 0.18, c + half + 0.1, y, 0.14);
}

function main(k: Kit, e: Edge, groups: [number, number][]) {
  doors(k, e);
  k.on(e, () => {
    const L = e.len;
    k.relief(stone, 0, -3, L, BASE, 0.08);
    if (k.mid) {
      k.relief(step, 0, BASE - 0.2, L, BASE, 0.16);
      if (k.hi) for (const y of [0.5, 1.0]) k.panel(mat('plain', 0x9d978c), 0, y, L, y + 0.04, 0.1);
    }
    for (const [c, n] of groups) {
      if (e.clear(c, n * 1.7, 1.4)) {
        group(k, c, n, R1, H12);
        if (k.hi) for (let i = 0; i < n; i++) sash(k, c + (i - (n - 1) / 2) * 1.7, 0.55, 1.1, 0.8, { frame, z: 0.12, rows: 1, lit: 0.1 });
      }
      group(k, c, n, R2, H12, { cap: true });
      group(k, c, n, R3, H3, { cap: true });
    }
    if (k.mid) k.relief(buff, 0, R3 + H3, L, R3 + H3 + 0.2, 0.06);
  });
}
const doors = (k: Kit, e: Edge) => { for (const d of e.doors) if (!d.done) k.door(d, { trim: buff, leaf: frame, w: 1.8, h: 2.7 }); };

function pilaster(k: Kit, u: number, y0: number, y1: number, w = 0.8) {
  if (k.lo) return;
  k.relief(brick, u - w / 2, y0, u + w / 2, y1, 0.14);
  k.relief(buff, u - w / 2 - 0.08, y1 - 0.32, u + w / 2 + 0.08, y1, 0.24);
  if (k.hi) k.relief(buff, u - w / 2 - 0.05, y0, u + w / 2 + 0.05, y0 + 0.22, 0.2);
}

function entablature(k: Kit) {
  k.band(buff, RING, E0 + 0.1, E1 - 0.3, 0.1);
  if (k.mid) k.band(buff, RING, E0, E0 + 0.25, 0.16);
  k.band(buff, RING, E1 - 0.3, E1, 0.42);
  if (k.mid) k.band(buff, RING, C0, C0 + 0.3, 0.14);
  k.band(buff, RING, C0 + 0.3, EAVE, 0.5);
}

function loggia(k: Kit, s: Site) {
  const e = wall(54.85, 25.6, 54.85, 41.4), c = e.len / 2, o0 = 3.2, o1 = e.len - 3.2, D = 3.2, FL = 1.0, AT = 13.2, TOP = 14.9;
  const g = groundOn(s, e, c, 3.5), bay = (o1 - o0) / 3;
  for (const [a, b] of [[25.6, 25.6 + o0], [25.6 + o1, 41.4]]) { k.box(brick, 54.85, -3, a, 54.85 + D, E0, b, 'bte'); k.solid(54.85, -3, a, 54.85 + D, E0, b); }
  k.box(brick, 54.85, E0, 25.6, 62, AT, 41.4, '', deck);
  k.box(step, 54.85, -3, 25.6 + o0, 54.85 + D, FL, 25.6 + o1, 'bnse');
  k.solid(54.85, -3, 25.6 + o0, 54.85 + D, FL, 25.6 + o1);
  k.on(e, () => {
    for (const [a, b] of [[0, o0], [o1, e.len]]) {
      const m = (a + b) / 2;
      k.relief(stone, a, -3, b, BASE - 0.3, 0.1);
      pilaster(k, a + 0.5, BASE - 0.3, E0 - 0.2); pilaster(k, b - 0.5, BASE - 0.3, E0 - 0.2);
      for (const y of [3.0, 6.1]) {
        sash(k, m, y, 0.7, 1.3, { frame });
        if (k.mid) k.relief(buff, m - 0.5, y + 1.3, m + 0.5, y + 1.7, 0.12);
        if (k.hi) k.relief(buff, m - 0.45, y - 0.15, m + 0.45, y, 0.12);
      }
      k.relief(buff, m - 0.8, 10.5, m + 0.8, 12.1, 0.1);
      sash(k, m, 10.75, 1.0, 1.1, { frame, z: 0.14 });
      if (k.hi) k.relief(buff, m - 0.95, 11.8, m + 0.95, 12.15, 0.14);
      for (const u of [a + 0.4, b - 0.4]) if (k.mid) k.relief(brickD, u - 0.3, E1 + 0.5, u + 0.3, AT - 0.6, 0.12);
    }
    k.relief(buffD, o0 + 0.1, 10.5, o1 - 0.1, 12.15, 0.1);
    k.relief(buff, o0 + 0.3, 10.7, o1 - 0.3, 11.95, 0.06, 0.1);
    carve(k, 'COLLEGE OF AGRICULTURE', INK, c, 11.32, 8.2, 1.0, 0.2, true);

    for (let i = 0; i < 3; i++) {
      const u = o0 + bay * (i + 0.5), w = i === 1 ? 1.9 : 2.0;
      k.at(0, 0, -D, 0, () => {
        const top = i === 1 ? 6.4 : 3.9;
        if (i === 1) {
          k.relief(buffD, u - 0.95, FL, u + 0.95, 4.0, 0.08);
          if (k.mid) {
            k.relief(buff, u - 0.7, FL + 0.9, u + 0.7, 3.7, 0.06, 0.08);
            k.relief(buff, u - 1.05, FL, u + 1.05, FL + 0.8, 0.3); k.relief(buff, u - 1.05, 3.8, u + 1.05, 4.1, 0.25);
          }
          k.relief(buff, u - 1.3, 4.1, u + 1.3, top, 0.12);
          sash(k, u, 4.4, 2.0, 1.8, { frame, cols: 2, rows: 1, z: 0.16, lit: 0.6 });
        } else {
          leaves(k, u, FL, 1.8, top - FL, frame);
          if (k.mid) for (const q of [-1, 1]) k.relief(buff, u + q * 1.2, FL, u + q * 0.9, top, 0.15);
          k.relief(buff, u - 1.3, top, u + 1.3, top + 0.45, 0.3);
          k.relief(buff, u - 1.25, 4.9, u + 1.25, 6.4, 0.12);
          sash(k, u, 5.1, w, 1.15, { frame, cols: 2, rows: 1, z: 0.16, lit: 0.6 });
        }
        k.relief(buff, u - 1.4, 6.4, u + 1.4, 6.9, 0.3);
        pediment(k, buff, u - 1.5, u + 1.5, 6.9, 0.7, 0, 0.35);
      });
    }
    for (const u of [o0 + bay, o0 + 2 * bay]) {
      k.cbox(step, u, FL, -0.7, 1.15, 0.9, 1.15);
      ionic(k, buff, u, FL + 0.9, -0.7, 0.42, E0 - 0.25 - FL - 0.9);
      k.solid(u - 0.5, FL, -1.2, u + 0.5, E0, -0.2);
      if (k.mid) k.box(buff, u - 0.3, E0 - 0.3, -D, u + 0.3, E0, 0, 't');
    }
    const end = flight(k, step, c, o1 - o0, FL, Math.min(g, FL - 0.3), 0.3);
    for (const u of [o0 - 0.6, o1]) { k.box(step, u, -3, 0, u + 0.6, BASE - 0.3, end - 0.4, 'bn'); k.solid(u, -3, 0, u + 0.6, BASE - 0.3, end - 0.4); }
    if (k.hi) for (const u of [o0 + bay, o0 + 2 * bay]) k.rail(M.iron, [u, FL, 0.3], [u, Math.min(g, FL - 0.3), end], 0.95);
    k.light([c, 6.5, -1.5], 0xffc98a, 1.2, 14);
  });
  const P = rect(54.85, 25.6, 62, 41.4);
  k.band(buff, P, E0 - 0.25, E0 + 0.2, 0.22);
  k.band(buff, P, 8.45, 9.4, 0.2);
  k.band(buff, P, 9.4, 10.0, 0.6);
  if (k.hi) k.on(e, () => { for (let u = 0.15; u < e.len - 0.1; u += 0.3) k.box(buffD, u - 0.07, 9.22, 0.2, u + 0.07, 9.4, 0.36, 'nt'); });
  if (k.mid) k.band(buff, P, AT - 0.6, AT - 0.4, 0.2);
  k.band(buff, P, AT - 0.4, AT + 0.1, 0.5);
  const Q = rect(55.1, 25.85, 61.8, 41.15);
  k.prism(brick, Q, AT, TOP, deck);
  if (k.mid) k.band(buff, Q, TOP - 0.2, TOP + 0.05, 0.12);
  k.on(e, () => { for (const u of [3.5, e.len - 3.5]) if (k.mid) oval(k, buff, u, 14.05, 0.45, 0.42, -0.25, 0.1); });
}

const WEAVE = 9.7;
const row = (e: Edge, n: number, count = 3, m = 1.2): [number, number][] => span(m, e.len - m, n).map((u) => [u, count]);

function wing(k: Kit, e: Edge, groups: [number, number][], low = true) {
  doors(k, e);
  k.on(e, () => {
    const L = e.len;
    if (low) k.relief(stone, 0, -3, L, 1.1, 0.08);
    for (const [c, n] of groups) {
      if (low && e.clear(c, n * 1.7, 1.4)) group(k, c, n, 1.7, 2.3, { key: true });
      group(k, c, n, 6.0, 2.0, { sill: false });
    }
    if (k.hi) for (let i = 0; i + 1 < groups.length; i++) oval(k, buff, (groups[i][0] + groups[i + 1][0]) / 2, 7.0, 0.35, 0.35, 0, 0.08);
    if (k.mid) { if (low) k.relief(buff, 0, 4.9, L, 5.12, 0.1); k.relief(buff, 0, 5.82, L, 6.0, 0.14); }
    k.relief(buff, 0, 8.6, L, 9.4, 0.1);
  });
}

function low(k: Kit, e: Edge, top: number, draw: (u: number) => void, n: number, w: number) {
  doors(k, e);
  k.on(e, () => {
    k.relief(stone, 0, -3, e.len, 0.8, 0.05);
    for (const u of span(0.4, e.len - 0.4, n)) if (e.clear(u, w, 1.2)) draw(u);
    k.relief(buff, 0, top - 0.4, e.len, top + 0.05, 0.15);
  });
}

function chimney(k: Kit, x: number, z: number, y0: number, y1: number) {
  k.cbox(brick, x, y0, z, 1.3, y1 - y0, 1.0);
  if (k.mid) k.cbox(buffD, x, y1, z, 1.55, 0.25, 1.25, '');
}

export default {
  key: 'davenport_hall', name: 'Davenport Hall', ids: ['osm:way/137490808'], match: /(?!)/,
  ref: [54.8, -27.4, 115.5, 90.7], height: 13, view: [-1, 0], ownCollision: true,
  doors: [{ at: [54.9, 33.6], main: true }],
  build(k, s) {
    claim(s, 54.9, 33.5); claim(s, 54.7, -3.2, 2); claim(s, 54.7, 69, 2);
    const core: P2[] = [[58.1, -4.2], [75.7, -4.2], [75.7, 25.6], [87, 25.6], [87, 41.4], [75.7, 41.4], [75.7, 70], [58.1, 70]];
    k.prism(brick, core, -3, EAVE, null); k.solidPrism(core, -3, EAVE);
    for (const [a, b] of [[-4.2, 9.4], [57, 70]]) { k.box(brick, 55.2, -3, a, 58.1, EAVE, b, 'bte'); k.solid(55.2, -3, a, 58.1, EAVE, b); }
    k.solid(54.85, E0, 25.6, 58.1, 14.9, 41.4);
    loggia(k, s);

    const pavilions = s.adopt([wall(55.2, -4.2, 55.2, 9.4), wall(55.2, 57, 55.2, 70)], 1.5);
    for (const e of pavilions) {
      const c = e.len / 2;
      main(k, e, [[c - 2.9, 3], [c + 2.9, 3]]);
      k.on(e, () => { for (const u of [0.55, e.len - 0.55]) { pilaster(k, u, BASE, E0, 0.9); pilaster(k, u, E1, C0, 0.9); } });
    }
    const ranges = s.adopt([wall(58.1, 9.4, 58.1, 25.6), wall(58.1, 41.4, 58.1, 57)], 1.5);
    const FRIEZE = ['INDUSTRIAL EDUCATION PREPARES THE WAY FOR A MILLENNIUM OF LABOR', 'THE WEALTH OF ILLINOIS IS IN HER SOIL AND HER STRENGTH LIES IN ITS INTELLIGENT DEVELOPMENT'];
    ranges.forEach((e, i) => {
      const c = e.len / 2;
      main(k, e, [[c - 3.95, 4], [c + 3.95, 4]]);
      k.on(e, () => {
        carve(k, FRIEZE[i], INK, c, 8.8, 14, 0.85, 0.14);
        if (k.mid) { oval(k, buff, c, 7.2, 0.42, 0.65, 0, 0.14); oval(k, buffD, c, 7.2, 0.24, 0.4, 0.16); }
        if (k.hi) for (const u of [0.35, e.len - 0.35]) oval(k, buff, u, 8.8, 0.25, 0.25, 0.1, 0.08);
      });
    });
    for (const e of [wall(58.1, 25.6, 54.85, 25.6), wall(55.2, 9.4, 58.1, 9.4), wall(58.1, 57, 55.2, 57), wall(54.85, 41.4, 58.1, 41.4)]) k.on(e, () => {
      k.relief(stone, 0, -3, e.len, BASE, 0.08);
      sash(k, e.len / 2, R3 + 0.6, 0.9, 1.2, { frame });
    });
    for (const e of s.adopt([wall(75.7, -4.2, 55.2, -4.2), wall(55.2, 70, 75.7, 70)], 1.5)) main(k, e, row(e, 3));
    for (const e of s.adopt([wall(75.7, 25.6, 75.7, -4.2), wall(75.7, 70, 75.7, 41.4)], 1.5)) {
      doors(k, e);
      k.on(e, () => {
        k.relief(stone, 0, -3, e.len, BASE, 0.08);
        for (const u of span(1, e.len - 1, 4)) {
          const z = e.at(u)[1];
          if ((z < 6.5 || z > 59) && e.clear(u, 4.6, 1.4)) group(k, u, 3, R1, H12);
          group(k, u, 3, R2, H12); group(k, u, 3, R3, H3);
        }
      });
    }
    for (const [e, n] of [[wall(87, 25.6, 75.7, 25.6), 1], [wall(75.7, 41.4, 87, 41.4), 1], [wall(87, 41.4, 87, 25.6), 2]] as const)
      k.on(e, () => { for (const [u] of row(e, n)) { group(k, u, 3, R2, H12); group(k, u, 3, R3, H3); } });
    entablature(k);
    k.hip(slate, 58.1, -4.2, 75.7, 70, EAVE, 3.0, 0.5, 7);
    k.hip(slate, 55.2, -4.2, 75.7, 9.4, EAVE + 0.02, 3.05, 0.52, 7.2);
    k.hip(slate, 55.2, 57, 75.7, 70, EAVE + 0.02, 3.05, 0.52, 7);
    k.hip(slate, 56, 25.6, 87, 41.4, EAVE + 0.02, 4.1, 0.52);

    const wings: [number[], [number, number, number, number]][] = [[[87.4, -27.3, 102.7, 13.5], [2, 4, -2, 5]], [[101.8, 15.1, 115.45, 50.9], [0, 5, 2, -5]], [[87.9, 55.5, 102.5, 90.7], [0, 5, 2, 4]]];
    for (const [[x0, z0, x1, z1], n] of wings) {
      const r = rect(x0, z0, x1, z1), S = sides(x0, z0, x1, z1);
      k.prism(brick, r, -3, WEAVE, null); k.solidPrism(r, -3, WEAVE);
      if (z0 < 0) S.E = wall(x1, 6.2, x1, z0);
      s.adopt(S, 1.5);
      (['N', 'E', 'S', 'W'] as const).forEach((side, i) => {
        const e = S[side], c = n[i];
        if (c) wing(k, e, row(e, Math.abs(c), 3), c > 0);
        else doors(k, e);
      });
      if (z0 === 15.1) k.on(S.N, () => k.relief(buff, 0, 8.6, S.N.len, 9.4, 0.1));
      k.band(buff, r, WEAVE - 0.35, WEAVE, 0.45);
      k.hip(slate, x0, z0, x1, z1, WEAVE, 3.4, 0.45);
    }

    const infill = rect(75.7, 8.9, 101.8, 56.6);
    k.prism(brick, infill, -3, 4.7, deck); k.solidPrism(rect(75.7, 8.9, 102.4, 56.6), -3, 4.7);
    k.prism(brick, rect(93, 46.5, 102.4, 56), -3, 8.8, deck);
    k.prism(brick, rect(102.7, 6.2, 111, 15.1), -3, 4.6, deck); k.solid(102.7, -3, 6.2, 111, 4.6, 15.1);
    for (const e of s.adopt([wall(87.4, 8.9, 75.7, 8.9), wall(75.7, 56.6, 87.9, 56.6)], 2)) low(k, e, 4.7, (u) => group(k, u, 2, 1.4, 2.3), 2, 3);
    for (const e of s.adopt([wall(111, 6.2, 102.7, 6.2), wall(111, 15.1, 111, 6.2)], 2)) low(k, e, 4.6, (u) => sash(k, u, 1.1, 2.0, 2.4, { frame, cols: 3, rows: 3, lit: 0.5 }), 3, 2);
    k.hvac(96, 4.7, 20, 4, 3); k.hvac(95, 4.7, 40, 3, 3); k.hvac(97, 8.8, 51, 2.5, 2);

    chimney(k, 67, 7, 15, 17.8); chimney(k, 67, 58, 15, 17.8);
    chimney(k, 108.6, 30.5, 12, 15.0); chimney(k, 95, -22, 10.8, 14.2);
    if (k.mid) for (let i = 0; i < 6; i++) k.cyl(M.steel, 94, 12, -6 + i * 1.6, 0.28, 4, 8);
  },
} satisfies Model;
