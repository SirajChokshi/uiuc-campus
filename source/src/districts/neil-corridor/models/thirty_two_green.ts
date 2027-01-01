import type { XZ } from '../../../core/data.ts';
import { Edge, mat, sides, tint, type Kit, type Mat } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bays, glassDoor, lite, membrane, pane, steelDoor } from './_util.ts';

const brick = mat('brick', 0x9a4e34);
const cream = mat('plain', 0xd8cfbd, { r: 0.8 });
const dark = mat('plain', 0x33363a, { r: 0.6, m: 0.2 });
const frame = mat('plain', 0x25282c, { r: 0.45, m: 0.3 });
const upper = mat('plain', 0x6d6a68, { r: 0.7 });
const gray = mat('plain', 0x55575b, { r: 0.7 });
const sillM = mat('plain', 0xcfc6b4);
const glass = mat('glass', 0x46566a, { m: 0.4, r: 0.15 });
const roof = membrane(0xb8b8b6);
const GF = 4.2, FH = 3.2, TOP = GF + 3 * FH, CAP = TOP + 3, INSET = 0.8;
const TW = 6.5, TD = 10.5, PROW = 3.4;

type Run = ['brick' | 'cream' | 'balc', number, number];

function railing(k: Kit, a: number, b: number, y: number) {
  if (k.hi) { k.relief(frame, a, y + 1, b, y + 1.07, 0.2); for (let x = a + 0.25; x < b; x += 0.5) k.panel(frame, x, y, x + 0.04, y + 1, 0.18); }
  else k.panel(frame, a, y + 0.9, b, y + 1.1, 0.12);
}

function elevation(k: Kit, e: Edge, runs: Run[], ground: (i: number) => Mat, entry?: 'south' | 'east') {
  const sc = e.len / runs.reduce((a, r) => a + r[1], 0);
  const top = new Edge(e.at(0, -INSET), e.at(e.len, -INSET));
  let u = 0;
  for (const [i, [t, len, n]] of runs.entries()) {
    const a = u, b = (u += len * sc), us = bays(a, b, n), bw = (b - a) / n, w = Math.min(t === 'brick' ? 2 : 2.6, bw - 1.1);
    const gm = ground(i), door = entry && t === 'balc' ? (a + b) / 2 : undefined;
    k.on(e, () => {
      k.panel(sillM, a, -2, b, 0.6, 0.03);
      k.relief(gm, a, 0.6, b, GF, 0.02);
      k.relief(sillM, a, GF - 0.12, b, GF + 0.05, 0.12);
      if (door === undefined) for (const c of us) lite(k, pane(k, glass, 0.8), frame, c, 0.7, Math.min(3, bw - 0.9), 2.6, 2, 1, 0.07);
      else if (entry === 'south') {
        k.relief(cream, a + 0.2, -1, b - 0.2, GF + 1, 0.25);
        glassDoor(k, door, 0, 2.4, 2.7, frame, glass, 0.27);
        for (const d of [-2.1, 2.1]) lite(k, pane(k, glass, 0.9), frame, door + d, 0.2, 1.5, 2.5, 1, 1, 0.27);
        k.box(dark, a + 0.4, 3, 0.25, b - 0.4, 3.2, 1.6, 'n');
        k.light([door, 2.8, 2]);
      } else {
        k.panel(mat('plain', 0x1d1f22), door - 0.8, -1, door + 0.8, GF, 0.05);
        k.panel(tint(gray, 0.6), door - 0.6, 0, door + 0.6, 2.3, 0.07);
        for (const d of [-1, 1]) lite(k, pane(k, glass, 0.6), frame, door + d * (bw / 2 + 0.8), 0.7, bw - 1.6, 2.4, 2, 1, 0.07);
      }
      if (k.lo) {
        k.panel(t === 'brick' ? brick : cream, a, GF, b, TOP, 0.08);
        for (let f = 0; f < 3; f++) k.panel({ ...glass, glow: 0.5 }, a + 0.5, GF + f * FH + 0.7, b - 0.5, GF + f * FH + 2.6, 0.14);
        return;
      }
      if (t === 'brick') k.relief(brick, a, GF, b, TOP + 0.2, 0.03);
      for (const c of us) {
        if (t === 'brick') k.panel(dark, c - w / 2 - 0.05, GF, c + w / 2 + 0.05, TOP, 0.05);
        for (let f = 0; f < 3; f++) {
          const y = GF + f * FH;
          if (t === 'balc') {
            const l = c - bw / 2 + 0.3, r = c + bw / 2 - 0.3;
            k.panel(tint(cream, 0.55), l, y + 0.1, r, y + FH - 0.35, 0.05);
            k.panel(pane(k, glass, 0.6), l + 0.5, y + 0.15, r - 0.7, y + 2.4, 0.07);
            railing(k, l, r, y + 0.15);
          } else lite(k, pane(k, glass, 0.55), frame, c, y + 0.6, w, t === 'brick' ? 2.3 : 2.1, 2, 2, 0.06);
        }
      }
      if (t === 'balc') {
        for (let f = 0; f <= 3; f++) k.relief(cream, a, GF + f * FH - 0.3, b, GF + f * FH + 0.12, 0.15);
        for (let j = 0; j <= n; j++) k.relief(cream, a + j * bw - 0.3, GF, a + j * bw + 0.3, TOP, 0.16);
      }
    });
    k.on(top, () => {
      for (const c of us) {
        if (t !== 'balc') { lite(k, pane(k, glass, 0.5), frame, c, TOP + 0.3, Math.min(w, 2.2), 2.2, 2, 2); continue; }
        const l = c - bw / 2 + 0.4, r = c + bw / 2 - 0.4;
        k.panel(tint(upper, 0.5), l, TOP, r, CAP - 0.3, 0.03);
        k.panel(pane(k, glass, 0.5), l + 0.5, TOP + 0.1, r - 0.7, TOP + 2.3, 0.05);
        if (k.mid) k.rail(frame, [l - 0.4, TOP, INSET - 0.1], [r + 0.4, TOP, INSET - 0.1]);
      }
    });
  }
  pergola(k, e);
}

function pergola(k: Kit, e: Edge) {
  k.on(e, () => {
    k.box(dark, 0, CAP, -1.4, e.len, CAP + 0.3, 1.3, 'n', roof);
    if (k.hi) for (let u = 0.4; u < e.len; u += 1.2) k.box(dark, u - 0.06, CAP - 0.25, -1, u + 0.06, CAP, 1.3, 'nt');
  });
}

function tower(k: Kit, cx: number, cz: number, s: 1 | -1) {
  const TH = CAP + 1.2, EH = 3.6;
  const X = (d: number) => cx - s * d, Z = (d: number) => cz - d;
  const box = (m: Mat, ax: number, bx: number, az: number, bz: number, y0: number, y1: number, skip = 'b', top?: Mat) => k.box(m, X(ax), y0, Z(az), X(bx), y1, Z(bz), skip, top);
  const faces = (ax: number, bx: number, az: number, bz: number) => {
    const F = sides(Math.min(X(ax), X(bx)), Z(bz), Math.max(X(ax), X(bx)), Z(az));
    return { S: F.S, L: s > 0 ? F.E : F.W, uS: (d: number) => (s > 0 ? bx - d : d - ax), uL: (d: number) => (s > 0 ? d - az : bz - d) };
  };

  box(brick, 2.6, TW, 0.6, TD, -3, TH - 0.6, 'b', roof);
  box(brick, -0.25, 2.6, 4.2, TD, -3, TH - 0.6, 'b', roof);
  box(brick, 2.6, TW, -0.1, 0.6, -3, TH - 0.6, 'b', roof);
  box(dark, -0.28, 2.63, 4.17, TD + 0.03, TH - 0.9, TH - 0.55, '');
  box(dark, 2.6, TW + 0.03, -0.13, 0.6, TH - 0.9, TH - 0.55, '');
  box(sillM, -0.28, 2.6, 4.17, TD, -3, 0.6, 'bt');
  box(sillM, 2.57, TW, -0.13, 0.6, -3, 0.6, 'bt');

  box(dark, -0.05, PROW, -0.05, PROW, -3, TH);
  box(dark, PROW - 0.1, PROW + 0.3, -0.2, 0.7, EH, TH - 0.7, 'b');
  box(brick, 0.05, 2.7, PROW - 0.1, 4.3, -3, TH - 0.95, 'bt');
  box(dark, -1.2, 5.6, -1.2, 5.6, TH, TH + 0.45, '', roof);
  box(dark, -0.02, PROW + 0.3, -0.02, 5, TH - 1, TH, 'bt');
  box(dark, -1, PROW + 0.2, -1, PROW + 0.2, EH - 0.2, EH + 0.05, '');
  k.light([X(-1), 3.2, Z(-1)]);

  const P = faces(-0.05, PROW, -0.05, PROW);
  for (const e of [P.S, P.L]) k.on(e, () => {
    for (let f = 0; f < 4; f++) lite(k, pane(k, glass, 0.7), frame, e.len / 2, GF + f * FH + 0.6, 2.4, 2.1, 2, 3, 0.04);
    glassDoor(k, e.len / 2, 0, 2, 2.7, frame, glass, 0.05);
  });

  const inner = faces(2.6, TW, -0.1, 0.6), pier = faces(-0.25, 2.6, 4.2, TD);
  k.on(inner.S, () => {
    k.relief(sillM, 0, GF - 0.12, inner.S.len, GF + 0.05, 0.06);
    lite(k, pane(k, glass, 0.8), frame, inner.uS(4.7), 0.7, 2.9, 2.7, 3, 1, 0.04);
  });
  k.on(pier.L, () => {
    const u = pier.uL(TD - 1.6);
    k.panel(dark, u - 1, -1, u + 1, TH - 2.2, 0.05);
    lite(k, pane(k, glass, 0.7), frame, u, 0.7, 1.8, 2.7, 2, 2, 0.07);
    for (let f = 0; f < 4; f++) lite(k, pane(k, glass, 0.6), frame, u, GF + f * FH + 0.5, 1.8, 2.2, 2, 3, 0.07);
    lite(k, pane(k, glass, 0.7), frame, pier.uL(6.1), 0.7, 2.6, 2.7, 2, 1, 0.04);
    k.relief(sillM, 0, GF - 0.12, pier.L.len, GF + 0.05, 0.06);
  });
  if (s < 0 || !k.hi) return;
  k.on(inner.S, () => {
    const u = inner.uS(TW - 0.7);
    k.box(frame, u - 0.6, 5.4, 0.15, u + 0.6, 11.4, 0.5, '');
    k.box(mat('plain', 0x8cc63f, { glow: 1 }), u - 0.63, 5.4, 0.15, u - 0.38, 11.4, 0.53, '');
    k.sign({ text: '32', fg: 0xffffff, bg: 0x25282c, font: 'bold', glow: 1 }, u + 0.1, 10.6, 0.95, 1, 0.54);
    ['G', 'R', 'E', 'E', 'N'].forEach((ch, i) => k.sign({ text: ch, fg: 0xffffff, bg: 0x25282c, font: 'bold', glow: 1 }, u + 0.1, 9.5 - i * 0.88, 0.86, 0.86, 0.54));
  });
}

export default {
  key: 'neil_thirty_two_green', name: '32 E Green', ids: ['osm:way/886105660'], match: /(?!)/,
  ref: [-1184.8, -355, -1127.4, -310.6], height: CAP, ownCollision: true, ownDoors: true, view: [0.7, 0.7],
  doors: [{ at: [-1156, -311], main: true }],
  build(k, s) {
    if (!s.surveyed) { s.shell(k, cream, CAP, roof); k.solidPrism(s.poly, -3, CAP); return; }
    const x0 = -1184.4, x1 = -1127.6, z0 = -354.9, z1 = -311.1, wl = -1163.4, el = -1150.6, cy = -329.6;
    const plan = (o: number): XZ[] => [[x0 + o, z1 - o], [x1 - o, z1 - o], [x1 - o, z0], [el, z0], [el, cy], [wl, cy], [wl, z0], [x0 + o, z0]];
    k.prism(cream, plan(0), -3, TOP, tint(cream, 0.9));
    k.solidPrism(plan(0), -3, CAP);
    k.prism(upper, plan(INSET), TOP, CAP, roof);

    const E = sides(x0, z0, x1, z1);
    const south = E.S.sub(TW, E.S.len - TW), east = E.E.sub(TD, E.E.len), west = E.W.sub(0, E.W.len - TD);
    elevation(k, south, [['brick', 7, 2], ['cream', 11.2, 3], ['balc', 7.4, 2], ['cream', 11.2, 3], ['brick', 7, 2]], () => brick, 'south');
    elevation(k, east, [['cream', 11.5, 3], ['balc', 7.6, 2], ['cream', 14.2, 4]], (i) => (i < 2 ? brick : gray), 'east');
    elevation(k, west, [['cream', 33.3, 9]], () => brick);
    for (const e of [sides(x0, z0, wl, cy).N, sides(el, z0, x1, cy).N, sides(x0, z0, wl, cy).E, sides(el, z0, x1, cy).W, sides(wl, cy, el, z1).N]) {
      k.wall(brick, e, -3, GF, 0.02);
      k.wall(upper, e, TOP, CAP, 0.02);
      const o = { bay: 3.4, w: 2.1, h: 2, trim: null, frame, glass, lit: 0.5, cols: 2, rows: 2 };
      k.facade(e, 0, CAP, { ...o, floors: [0.6, GF, GF + FH, GF + 2 * FH, TOP, CAP] });
    }
    tower(k, x1, z1, 1);
    tower(k, x0, z1, -1);
    for (const d of s.doors) if (d.main) d.done = true; else steelDoor(k, d, dark, frame);
  },
} satisfies Model;
