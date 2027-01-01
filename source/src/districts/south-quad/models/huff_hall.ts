import { Edge, M, mat, rect, sides, tint, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { bars, bays, campusSign, disc, glassDoor, glazing, lite, pane, ring } from './_util.ts';

const brick = mat('brick', 0x7a4638);
const stone = mat('plain', 0xd5cbb5);
const white = mat('plain', 0xecebe4, { r: 0.5 });
const grey = mat('plain', 0xc9ccc9, { r: 0.45 });
const glass = mat('glass', 0x3d4850);
const slate = mat('slate', 0x7c8782);
const slate2 = mat('slate', 0x6a6e72);
const deck = mat('concrete', 0x3b3b40);
const dark = mat('plain', 0x3a312a);
const down = mat('plain', 0x4a4d4c, { r: 0.5, m: 0.3 });

const XW = -503.1, XE = -445, XC = -474, EV = 12.6, HI = 15.8, DECK = 18.1;
const ZN = 391.1, ZN1 = 407.5, ZS0 = 463.8, ZS1 = 480.3, ZS = 482;

function cornice(k: Kit, L: number, y: number, m: Mat = stone) {
  k.panel(m, 0, y - 1.0, L, y - 0.4, 0.03);
  k.relief(m, -0.1, y - 0.4, L + 0.1, y, 0.5);
  if (k.hi) k.relief(tint(m, 0.95), 0, y - 0.55, L, y - 0.4, 0.25);
}

function tablet(k: Kit, u: number, y: number, w = 1.7) { if (k.mid) k.panel(stone, u - w / 2, y, u + w / 2, y + 0.6, 0.04); }

function archWin(k: Kit, u: number, y = 3, w = 2.7, h = 5.6) {
  const r = w / 2, ys = y + h - r;
  if (k.mid) k.archPanel(white, u, y - 0.12, w + 0.3, h + 0.27, 0.03);
  k.archPanel(pane(k, glass, 0.55), u, y, w - 0.06, h - 0.05, 0.06);
  if (k.lo) return;
  k.panel(white, u - 0.09, y, u + 0.09, ys, 0.09);
  k.panel(white, u - r, ys - 0.08, u + r, ys + 0.08, 0.09);
  k.relief(stone, u - r - 0.25, y - 0.28, u + r + 0.25, y - 0.08, 0.16);
  k.relief(stone, u - 0.2, y + h - 0.1, u + 0.2, y + h + 0.5, 0.12);
  if (!k.hi) return;
  for (const s of [-0.5, 0.5]) k.panel(white, u + s * r - 0.03, y, u + s * r + 0.03, ys, 0.09);
  for (let i = 1; i < 6; i++) { const yy = y + ((ys - y) * i) / 6, t = i === 3 ? 0.07 : 0.03; k.panel(white, u - r, yy - t, u + r, yy + t, 0.095); }
  for (const a of [0.2, 0.4, 0.6, 0.8]) k.at(u, ys, 0, 0, () => k.rotZ((a - 0.5) * Math.PI, () => k.panel(white, -0.03, 0.3, 0.03, r, 0.09)));
  for (const s of [-1, 1]) k.panel(stone, u + s * (r + 0.2) - 0.18, ys - 0.15, u + s * (r + 0.2) + 0.18, ys + 0.15, 0.08);
}

function sash(k: Kit, u: number, y: number, w = 1.7, h = 2.5, hood = false) {
  lite(k, pane(k, glass, 0.4), white, u, y, w, h, 3, 5);
  if (k.lo) return;
  k.relief(stone, u - w / 2 - 0.1, y - 0.15, u + w / 2 + 0.1, y, 0.14);
  if (hood && k.hi) {
    k.archRing(tint(brick, 0.75), u, y + h, w / 2, 0.3, 0.1, 0.28);
    k.relief(stone, u - 0.14, y + h + 0.2, u + 0.14, y + h + 0.65, 0.13);
  }
}

function quoins(k: Kit, L: number, top: number) {
  if (k.lo) return;
  if (!k.hi) { k.panel(stone, 0, 0.6, 0.45, top, 0.03); k.panel(stone, L - 0.45, 0.6, L, top, 0.03); return; }
  let i = 0;
  for (let y = 0.7; y < top - 0.4; y += 0.6, i++) {
    const w = i % 2 ? 0.4 : 0.7;
    k.relief(stone, -0.03, y, w, y + 0.52, 0.04); k.relief(stone, L - w, y, L + 0.03, y + 0.52, 0.04);
  }
}

function dormer(k: Kit, u: number, y: number, z: number, m: Mat) {
  if (k.lo) return;
  k.at(u, y, z, 0, () => {
    k.box(tint(m, 0.9), -1.05, -1, -3.2, 1.05, 1.8, 0, 'bn');
    k.archPanel(white, 0, -0.2, 1.9, 2.3, 0.02, 0.4);
    k.archPanel(pane(k, glass, 0.3), 0, 0.05, 1.5, 1.85, 0.05, 0.25);
    k.extrude(tint(m, 0.8), [[-1.15, 1.75], [1.15, 1.75], [1.15, 1.9], [0.5, 2.2], [-0.5, 2.2], [-1.15, 1.9]], -3.2, 0.12);
    if (k.hi) { k.panel(white, -0.06, 0, 0.06, 1.85, 0.08); for (const yy of [0.6, 1.2]) k.panel(white, -0.75, yy, 0.75, yy + 0.06, 0.08); }
  });
}

function blocks(k: Kit, x: number, dir: number, y0: number, y1: number) {
  if (!k.hi) { k.panel(stone, Math.min(x, x + dir * 0.6), y0, Math.max(x, x + dir * 0.6), y1, 0.05); return; }
  let i = 0;
  for (let y = y0; y < y1; y += 0.45, i++) k.relief(stone, x, y, x + dir * (i % 2 ? 0.5 : 0.85), y + 0.42, 0.12);
}

function stepsIn(k: Kit, u: number, w: number) {
  if (!k.mid) return;
  for (let i = 0; i < 6; i++) k.panel(tint(stone, i % 2 ? 0.62 : 0.78), u - w / 2, i * 0.22, u + w / 2, i * 0.22 + 0.22, 0.08);
}

function portal(k: Kit, c: number, off: number) {
  k.archPanel(dark, c, 0, 3.2, 5.2, 0.06, 1.4);
  if (k.mid) { k.archRing(stone, c, 3.8, 1.6, 0.75, 0.14, 1.4); k.archPanel(tint(stone, 0.8), c, 3.8, 3.2, 1.4, 0.08, 1.4); }
  blocks(k, c - 1.6, -1, 0, 3.8); blocks(k, c + 1.6, 1, 0, 3.8);
  glassDoor(k, c, 1.3, 2.6, 2.5, tint(white, 0.8), glass, 0.08); stepsIn(k, c, 3.2);
  if (k.mid) {
    k.relief(stone, c - 0.25, 5.1, c + 0.25, 6.1, 0.2);
    k.relief(stone, c - 1.2, 6.6, c + 1.2, 8.7, 0.1);
    k.relief(tint(stone, 0.95), c - 1.3, 8.7, c + 1.3, 9.0, 0.2);
    if (k.hi) { k.relief(stone, c - 1.0, 6.0, c + 1.0, 6.5, 0.08); k.ball(tint(stone, 0.92), c, 6.3, 0.12, 0.6, 0.35, 0.12, 8); }
    k.relief(slate, c - 1.0, 9.0, c + 1.0, 9.5, 0.12);
  }
  for (const s of [-1, 1]) {
    const u = c + s * off;
    k.panel(dark, u - 1.2, 0, u + 1.2, 3.8, 0.06);
    glassDoor(k, u, 1.3, 1.9, 2.3, tint(white, 0.8), glass, 0.08); stepsIn(k, u, 2.4);
    blocks(k, u - 1.2, -1, 0, 3.8); blocks(k, u + 1.2, 1, 0, 3.8);
    k.relief(stone, u - 1.9, 3.8, u + 1.9, 4.5, 0.12);
    const a = c + s * 1.7, b = u - s * 1.2;
    if (k.mid) { k.panel(stone, Math.min(a, b), 6.5, Math.max(a, b), 6.75, 0.04); k.panel(stone, a - 0.12, 6.5, a + 0.12, 7.2, 0.045); }
    disc(k, pane(k, glass, 0.5), u, 6.6, 0.9, 0.06);
    ring(k, white, u, 6.6, 0.9, 0.12, 0.1); ring(k, stone, u, 6.6, 1.02, 0.35, 0.14);
    if (k.hi) { k.panel(white, u - 0.04, 5.7, u + 0.04, 7.5, 0.1); k.panel(white, u - 0.9, 6.56, u + 0.9, 6.64, 0.1); }
    tablet(k, u, 9.6);
    k.lantern(c + s * 2.8, 3.6);
  }
  k.light([c, 4, 2], 0xffc98a, 1.2, 16);
}

function range(k: Kit, e: Edge) {
  const L = e.len, c = L / 2, off = 5.6;
  k.on(e, () => {
    k.panel(tint(stone, 0.9), 0, -0.5, L, 0.6, 0.03);
    cornice(k, L, EV);
    portal(k, c, off);
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) {
      const u = c + s * (10.4 + i * 5.1);
      archWin(k, u, 2.8, 2.6, 5.3);
      tablet(k, u, 9.6);
      if (k.hi) {
        if (i % 2 === 0) lite(k, glass, white, u, 0.15, 1.8, 0.8, 4, 2);
        if (i === 0 || i === 2) { const d = u - s * 2.55; k.box(down, d - 0.08, 0.3, 0.05, d + 0.08, EV - 1, 0.2, 'ntb'); k.box(down, d - 0.25, EV - 1.4, 0, d + 0.25, EV - 0.9, 0.35, 'n'); }
      }
    }
    for (let i = 0; i < 10; i++) dormer(k, c + (i - 4.5) * 5.3, EV + 1.3, -1.7, slate);
  });
}

function pavilion(k: Kit, e: Edge, rise: number, modern: boolean, door: 'flush' | 'stair' | 'none') {
  const L = e.len, c = L / 2, us = [c - 5, c, c + 5];
  k.on(e, () => {
    k.panel(tint(stone, 0.9), 0, -0.5, L, 0.6, 0.03);
    cornice(k, L, EV);
    if (!modern) quoins(k, L, EV - 1);
    if (k.mid) { k.beam(stone, [-0.4, EV - 0.2, 0.35], [c, EV + rise, 0.35], 0.5, 0.45); k.beam(stone, [L + 0.4, EV - 0.2, 0.35], [c, EV + rise, 0.35], 0.5, 0.45); }
    if (modern) {
      k.archPanel(white, c, EV + 0.3, 4.4, 2.3, 0.03, 2.2);
      k.archPanel({ ...glass, glow: 0.7 }, c, EV + 0.45, 4, 2, 0.06, 2);
      if (k.mid) for (const s of [-0.7, 0.7]) k.panel(white, c + s - 0.06, EV + 0.45, c + s + 0.06, EV + 2.25, 0.09);
    } else {
      k.archPanel(white, c, EV + 1.2, 2.1, 3.1, 0.03);
      k.archPanel(pane(k, glass, 0.5), c, EV + 1.35, 1.8, 2.8, 0.06);
      bars(k, white, c - 0.9, EV + 1.35, c + 0.9, EV + 3.25, 3, 4);
      if (k.hi) { k.panel(dark, c - 0.35, EV + 5.4, c + 0.35, EV + 6.2, 0.04); for (const s of [-2, 2]) k.panel(stone, c + s - 0.3, EV + 1.8, c + s + 0.3, EV + 2.8, 0.04); }
    }
    us.forEach((u, i) => {
      if (door === 'stair' && i === 1) return sash(k, u, 7.4, 1.8, 2.7, true);
      sash(k, u, modern ? 7.2 : 7.4, 1.8, 2.7, !modern);
      if (!(door !== 'none' && i === 1)) sash(k, u, modern ? 2.2 : 2.4, 1.8, 2.4, !modern);
    });
    if (door === 'flush') {
      k.relief(stone, c - 2, 0, c + 2, 4.6, 0.05);
      k.archPanel(tint(stone, 0.7), c, 0, 2.6, 4, 0.08);
      glassDoor(k, c, 0.1, 2, 2.6, white, glass, 0.1);
    } else if (door === 'stair') {
      const y = 1.5;
      k.archPanel(dark, c, y, 2.6, 3.8, 0.07);
      glassDoor(k, c, y, 2, 2.4, white, glass, 0.1);
      if (k.mid) k.archRing(stone, c, y + 2.5, 1.3, 0.6, 0.15);
      blocks(k, c - 1.3, -1, y, y + 2.5); blocks(k, c + 1.3, 1, y, y + 2.5);
      tablet(k, c, y + 4.8, 1.4);
      k.steps(M.concrete, c, 3.2, y, 1.8);
      if (k.mid) for (const s of [-1, 1]) {
        const x = c + s * 1.7;
        k.box(brick, x - 0.25, -1, 0, x + 0.25, y + 0.9, 2.2, 'bn'); k.box(stone, x - 0.3, y + 0.9, 0, x + 0.3, y + 1.02, 2.25, 'bn');
        k.solid(x - 0.25, -1, 0, x + 0.25, y + 1, 2.2);
        k.rail(M.iron, [c + s * 1.4, y, 2], [c + s * 1.4, 0.2, 4.8], 0.9);
      }
      k.lantern(c + 2.4, 4); k.light([c, 4.5, 2]);
    } else if (k.hi) lite(k, glass, white, c, 0.2, 1.6, 0.7, 4, 2);
  });
}

function pavilionSide(k: Kit, e: Edge, modern: boolean, dorm: boolean) {
  k.on(e, () => {
    k.panel(tint(stone, 0.9), 0, -0.5, e.len, 0.6, 0.03);
    cornice(k, e.len, EV);
    if (!modern) quoins(k, e.len, EV - 1);
    for (const u of bays(1.5, e.len - 1.5, 2)) { sash(k, u, 2.4, 1.7, 2.4, !modern); sash(k, u, 7.3, 1.7, 2.7, !modern); }
    if (dorm) dormer(k, e.len / 2, EV + 1.3, -1.6, slate);
  });
}

function chimney(k: Kit, x: number, z: number) {
  k.cbox(brick, x, 12, z, 2.6, 15, 5.2);
  k.cbox(stone, x, 27, z, 2.9, 0.6, 5.5, k.mid ? '' : 'b');
  if (k.mid) k.cbox(stone, x, 21.6, z, 2.75, 0.35, 5.35, 'bt');
  if (k.hi) for (const s of [-1, 1]) k.face(x + s * 1.3, z, s, 0, () => k.archPanel(tint(brick, 0.75), 0, 22.8, 2.2, 3.4, 0.02));
}

function crossRoof(k: Kit, m: Mat, x0: number, x1: number, z0: number, z1: number, y: number, h: number, inset: number) {
  const zm = (z0 + z1) / 2, o = 0.5, a = x0 - o, b = x1 + o, n = z0 - o, s = z1 + o;
  const R0: V3 = [x0 + inset, y + h, zm], R1: V3 = [x1 - inset, y + h, zm];
  k.quad(m, [a, y, s], [b, y, s], R1, R0); k.quad(m, [b, y, n], [a, y, n], R0, R1);
  k.poly(m, [[a, y, n], [a, y, s], R0]); k.poly(m, [[b, y, s], [b, y, n], R1]);
  if (k.mid) { k.quad(tint(stone, 0.75), [a, y, n], [b, y, n], [b, y, s], [a, y, s]); for (const [p, q] of [[[a, y, s], R0], [[b, y, s], R1], [[a, y, n], R0], [[b, y, n], R1]] as V3[][]) k.beam(tint(m, 0.85), p, q, 0.25, 0.12); }
}

export default {
  key: 'south_quad_huff_hall',
  name: 'Huff Hall',
  ids: ['osm:way/137367434'],
  match: /(?!)/,
  ref: [-505.1, 390.9, -443.3, 482.3],
  height: 12.6,
  view: [-1, -0.3],
  doorStyle: { trim: stone, leaf: white },
  build(k, s) {
    const W0 = -505, E1 = -443.3, MX0 = -493.8, MX1 = -454.5;
    const core = sides(XW, ZN1, XE, ZS0);
    k.wall(brick, core.W, -3, EV); k.wall(brick, core.E, -3, EV);
    range(k, core.W); range(k, core.E);
    const rz0 = ZN1 - 6, rz1 = ZS0 + 6, d0 = XW + 7.2, d1 = XE - 7.2;
    k.quad(slate, [XW - 0.5, EV, rz0], [XW - 0.5, EV, rz1], [d0, DECK, rz1], [d0, DECK, rz0]);
    k.quad(slate, [XE + 0.5, EV, rz1], [XE + 0.5, EV, rz0], [d1, DECK, rz0], [d1, DECK, rz1]);
    k.quad(deck, [d0, DECK, rz1], [XC, 19.8, rz1], [XC, 19.8, rz0], [d0, DECK, rz0]);
    k.quad(deck, [d1, DECK, rz0], [XC, 19.8, rz0], [XC, 19.8, rz1], [d1, DECK, rz1]);
    if (k.mid) {
      for (let i = -1; i <= 1; i++) { const z = 435.6 + i * 17; k.cyl(grey, XC, 19.5, z, 1.1, 1.1, 10); k.cone(grey, XC, 20.6, z, 1.4, 0.7, 10); }
      for (let i = 0; i < 5; i++) k.hvac(XC - 9 + i * 4.5, 18.8, 405.5, 3.4, 3, 2.8);
      if (k.hi) for (const z of [427, 444]) for (const x of [d0, d1]) k.beam(tint(deck, 1.15), [x, DECK + 0.03, z], [XC, 19.83, z], 0.5, 0.05);
    }
    k.solid(d0, 0, ZN1, d1, DECK, ZS0);

    const RISE = 7.8;
    for (const north of [true, false]) {
      const z0 = north ? ZN : ZS0, z1 = north ? ZN1 : ZS1, rm = north ? slate2 : slate;
      for (const west of [true, false]) {
        const p = west ? sides(W0, z0, MX0, z1) : sides(MX1, z0, E1, z1);
        for (const e of Object.values(p)) k.wall(brick, e, -3, EV);
        pavilion(k, west ? p.W : p.E, RISE, north, north ? (west ? 'flush' : 'none') : 'stair');
        pavilionSide(k, north ? p.N : p.S, north, !north);
        if (north && !west) k.door({ edge: p.E, u: p.E.u(E1, 403.3), main: false, done: false, at: p.E.at(1), home: p.E }, { trim: stone, leaf: grey, w: 1.8, h: 2.4 });
      }
      k.gable(rm, W0, z0, E1, z1, EV, RISE, 'x', brick, 0.35);

      const m0 = z0 - (north ? 0.1 : 0), m1 = north ? z1 : ZS;
      const mid = sides(MX0, m0, MX1, m1);
      k.prism(brick, rect(MX0, m0, MX1, m1), -3, HI, null);
      crossRoof(k, rm, MX0, MX1, m0, m1, HI, north ? 8.2 : 8, north ? 8.5 : 9);
      k.solid(MX0 + 4, 0, z0 + 2, MX1 - 4, HI + 3, z1 - 2);
      if (north) {
        const e = mid.N, L = e.len, span0 = 2.4, us = bays(span0, L - span0, 7), bw = (L - 2 * span0) / 7;
        glazing(k, e, EV + 0.3, HI - 0.3, { glass, frame: grey, bay: 1.2, row: 1.45, u0: span0, u1: L - span0, lit: 0.8 });
        k.on(e, () => {
          k.relief(stone, 0, HI - 0.35, L, HI, 0.45);
          k.relief(stone, span0, EV - 0.1, L - span0, EV + 0.35, 0.12);
          for (const u of [span0 - 0.7, L - span0 + 0.7]) k.relief(stone, u - 0.7, EV - 0.2, u + 0.7, HI - 0.3, 0.3);
          for (const u of us) {
            const entry = Math.abs(u - e.u(-455.9, ZN)) < bw / 2;
            lite(k, pane(k, glass, 0.8), grey, u, entry ? 0.1 : 1.6, 3.1, entry ? 9.9 : 8.4, 3, 7);
            k.relief(stone, u - 1.65, entry ? -0.2 : 1.35, u + 1.65, entry ? 0.1 : 1.6, 0.18);
            if (entry) { glassDoor(k, u, 0.1, 2.6, 2.5, grey, glass, 0.12); k.light([u, 3, 1.5]); }
            if (k.mid) k.relief(stone, u - bw / 2 - 0.2, EV + 0.3, u - bw / 2 + 0.2, HI - 0.3, 0.2);
          }
        });
      } else {
        const e = mid.S;
        k.on(e, () => {
          k.panel(tint(stone, 0.9), 0, -0.5, e.len, 0.6, 0.03);
          cornice(k, e.len, HI);
          quoins(k, e.len, HI - 1);
          for (const u of bays(1.6, e.len - 1.6, 6)) { archWin(k, u, 2.7, 2.8, 5.8); tablet(k, u, 9.6); sash(k, u, 11.2, 2, 2.6); }
          for (let i = -1; i <= 1; i++) dormer(k, e.len / 2 + i * 6.5, HI + 1.6, -1.8, slate);
        });
      }
      chimney(k, -492, (z0 + z1) / 2); chimney(k, -456, (z0 + z1) / 2);
    }

    if (k.mid) k.on(new Edge([E1 + 0.1, ZS1], [E1 + 0.1, ZS0]), () => {
      const a = 8 + 1.8, b = 29;
      for (const [z0, ya, yb] of [[0.4, 1.5, 0.75], [2.4, 0, 0.75]]) {
        k.polyTo(M.concrete, [[a, ya, z0], [b, yb, z0], [b, yb, z0 + 1.7], [a, ya, z0 + 1.7]], [0, 1, 0]);
        const zz = z0 + 1.85;
        k.extrude(brick, [[a, -1], [b, -1], [b, yb + 0.9], [a, ya + 0.9]], zz - 0.15, zz + 0.15, [], true);
        if (k.hi) k.beam(stone, [a, ya + 0.95, zz], [b, yb + 0.95, zz], 0.4, 0.1);
      }
      k.box(M.concrete, b, -1, 0.4, b + 2, 0.75, 4.1, 'b'); k.box(brick, b, -1, 4.1, b + 2.3, 1.65, 4.4, 'b'); k.box(brick, b + 2, -1, 0.4, b + 2.3, 1.65, 4.1, 'b');
    });
    if (k.lo) k.solid(E1, -1, ZS1 - 31.3, E1 + 4.5, 1.2, ZS1 - 9.8);

    for (const d of s.doors) d.done = true;
    campusSign(k, -515, 429, -0.9, 0.4, 'George Huff Hall');
  },
} satisfies Model;
