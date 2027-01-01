import { M, mat, rect, type Kit, type P2, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model } from '../../../modules/landmarks/site.ts';
import { carve, claim, flight, ionic, leaves, oval, pediment, sash, span, transomWin, wall } from './_common.ts';

const brick = mat('brick', 0x8a5042), brickD = mat('brick', 0x76443a);
const lime = mat('plain', 0xd6cdbb), limeD = mat('plain', 0xb3aa98), stone = mat('stone', 0xc9c0ae), step = mat('plain', 0xb8b1a3);
const white = mat('concrete', 0xc8c9ca), frame = M.frame, dark = mat('plain', 0x2c2b29, { r: 0.5, m: 0.3 });
const bronze = mat('plain', 0x4f3d33, { r: 0.5, m: 0.3 }), navy = mat('plain', 0x2a3650, { r: 0.5 });
const INK = 0x857c6c;

const ZC = 198.25, HW = 9.5, X0 = 76.5, X1 = 124, XF = 126.15, XW = 74.55, ZN = 178.75, ZS = 217.85;
const P = 1.9, A0 = 11.5, A1 = 13.95, E1 = 16.75, RIDGE = 19.3;
const ATTIC = 'THERE IS IN SOULS A SYMPATHY WITH SOUNDS\nAND AS THE MIND IS PITCH’D THE EAR IS PLEAS’D\nWITH MELTING AIRS OR MARTIAL BRISK OR GRAVE\nSOME CHORD IN UNISON WITH WHAT WE HEAR\nIS TOUCHED WITHIN US AND THE HEART REPLIES';
const RING: P2[] = [[X0, ZN], [X1, ZN], [X1, ZC - HW], [XF, ZC - HW], [XF, ZC + HW], [X1, ZC + HW], [X1, ZS], [X0, ZS], [X0, 212], [XW, 212], [XW, 184.5], [X0, 184.5]];

function wreath(k: Kit, u: number, y: number, r: number, z: number) {
  if (k.lo) return;
  oval(k, limeD, u, y, r, r * 1.1, z, 0.08);
  if (k.hi) oval(k, lime, u, y, r * 0.62, r * 0.7, z + 0.08, 0.05);
}
function scroll(k: Kit, u: number, y: number, z: number) {
  if (!k.hi) return;
  for (const s of [-1, 1]) { oval(k, limeD, u + s * 0.42, y, 0.42, 0.3, z, 0.06); oval(k, lime, u + s * 0.46, y, 0.2, 0.14, z + 0.06, 0.04); }
}
function dentils(k: Kit, a: number, b: number, y: number, z: number) {
  if (k.hi) for (const u of span(a, b, Math.round((b - a) / 0.4))) k.box(limeD, u - 0.09, y - 0.2, z, u + 0.09, y, z + 0.14, 'nt');
}
function entab(k: Kit, a: number, b: number, solid = true) {
  if (solid) k.panel(lime, a, A0 + 0.7, b, A1 - 0.75, 0.15);
  else k.panel(brickD, a, A0 + 0.7, b, A1 - 0.75, 0.13);
  dentils(k, a, b, A1 - 0.7, 0.2);
}
function podium(k: Kit, a: number, b: number, wins: number[] = []) {
  k.relief(stone, a, -3, b, P - 0.3, 0.12);
  if (k.mid) k.relief(lime, a, P - 0.3, b, P, 0.24);
  if (k.hi) for (const u of wins) sash(k, u, 0.55, 1.1, 0.95, { z: 0.16, cols: 2, rows: 1, lit: 0.15 });
}
function pil(k: Kit, u: number, w = 0.9) {
  if (k.mid) k.relief(brick, u - w / 2, P, u + w / 2, A0, 0.22);
}
function bayWin(k: Kit, u: number, y: number, w: number, h: number, key: boolean) {
  transomWin(k, u, y, w, h, { cols: w > 1.9 ? 3 : 2, frame });
  if (k.lo) return;
  k.relief(lime, u - w / 2 - 0.15, y - 0.22, u + w / 2 + 0.15, y, 0.18);
  if (!key) k.relief(lime, u - w / 2 - 0.2, y + h, u + w / 2 + 0.2, A0, 0.14);
  else if (k.hi) k.extrude(lime, [[u - 0.17, y + h], [u + 0.17, y + h], [u + 0.25, y + h + 0.62], [u - 0.25, y + h + 0.62]], 0, 0.14);
}
function bays(k: Kit, a: number, b: number, n: number) {
  const us = span(a, b, n), p = (b - a) / n;
  podium(k, 0, b + a, us);
  entab(k, 0, b + a, false);
  for (const u of us) { bayWin(k, u, 2.8, 2.2, 3.1, true); bayWin(k, u, 7.6, 2.2, 3.2, false); }
  for (let i = 0; i <= n; i++) { pil(k, a + i * p); if (k.mid && i % 2) oval(k, lime, a + i * p, A0 + 1.2, 0.36, 0.36, 0.13, 0.08); }
}
function surround(k: Kit, u: number, y: number, w: number, h: number) {
  leaves(k, u, y, w, h, dark);
  if (k.mid) { k.relief(lime, u - w / 2 - 0.4, y, u - w / 2, y + h, 0.15); k.relief(lime, u + w / 2, y, u + w / 2 + 0.4, y + h, 0.15); }
  k.relief(lime, u - w / 2 - 0.55, y + h, u + w / 2 + 0.55, y + h + 0.6, 0.3);
}
function block(k: Kit, a: number, b: number, d: number) {
  k.box(brick, a, -3, -d, b, A0, 0, 'bnt');
  k.solid(a, -3, -d, b, A1, 0);
}

function front(k: Kit, g: number) {
  const L = HW * 2, c = HW, o = 2.3, D = 2.8, FL = 1.6, sp = 3.78;
  k.face(XF, ZC, 1, 0, () => k.at(-c, 0, 0, 0, () => {
    block(k, 0, o, D); block(k, L - o, L, D);
    podium(k, 0, o); podium(k, L - o, L);
    k.box(step, o, -3, -D, L - o, FL, 0.01, 'bn'); k.solid(o, -3, -D, L - o, FL, 0);
    k.quad(limeD, [o, A0, -D], [L - o, A0, -D], [L - o, A0, 0], [o, A0, 0]);
    for (let i = 0; i < 4; i++) {
      const u = c + (i - 1.5) * sp;
      ionic(k, lime, u, FL, -0.75, 0.59, A0 - FL);
      k.solid(u - 0.6, FL, -1.35, u + 0.6, A0, -0.15);
    }
    k.at(0, 0, -D, 0, () => {
      for (let i = -1; i <= 1; i++) {
        const u = c + i * sp;
        surround(k, u, FL, 1.8, 3.45);
        sash(k, u, 7.6, 2.5, 2.85, { frame: dark, cols: 3, rows: 4, lit: 0.5 });
        if (k.mid) k.relief(lime, u - 1.4, 7.4, u + 1.4, 7.6, 0.18);
      }
    });
    entab(k, 0, L);
    carve(k, 'SMITH MEMORIAL HALL', INK, c, A0 + 1.2, 10, 0.85, 0.19, true);
    for (const u of [c - 5.67, c + 5.67]) wreath(k, u, A0 + 1.2, 0.36, 0.15);
    for (const u of [c - 8, c + 8]) scroll(k, u, A0 + 1.2, 0.15);
    k.box(lime, 0.3, A1 - 0.3, -4.8, L - 0.3, E1 - 0.55, -0.15, 'bnt');
    if (k.mid) k.relief(limeD, 3.4, A1 + 0.2, L - 3.4, E1 - 0.75, 0.02, -0.15);
    if (k.mid) k.relief(lime, 3.5, A1 + 0.3, L - 3.5, E1 - 0.85, 0.03, -0.13);
    carve(k, ATTIC, INK, c, (A1 + E1 - 0.55) / 2, 11, 1.65, -0.06);
    for (const u of [1.9, L - 1.9]) wreath(k, u, (A1 + E1 - 0.55) / 2, 0.55, -0.15);
    dentils(k, 0.4, L - 0.4, E1 - 0.55, -0.15);
    pediment(k, limeD, 0.4, L - 0.4, E1, RIDGE - E1 - 0.2, -2.5, -0.3);
    for (const s of [-1, 1]) {
      k.beam(lime, [c + s * (c + 0.1), E1 - 0.05, -0.4], [c, RIDGE, -0.4], 0.9, 0.5);
      k.cbox(lime, c + s * (c - 1.6), E1 + 0.3, -0.6, 1.3, 0.75, 0.6);
    }
    k.cbox(lime, c, RIDGE - 0.2, -0.6, 1.8, 0.6, 0.6);
    wreath(k, c, E1 + 1.0, 0.75, -0.3);
    const end = flight(k, step, c, L - 2 * o, FL, Math.min(g, FL - 0.5), 0.6);
    for (const [a, b] of [[0, o], [L - o, L]]) { k.box(step, a, -3, 0, b, P, end - 0.3, 'bn'); k.solid(a, -3, 0, b, P, end - 0.3); }
    if (k.hi) for (const u of [c - sp / 2, c + sp / 2]) k.rail(M.iron, [u, FL, 0.4], [u, Math.min(g, FL - 0.5), end], 0.95);
    k.light([c, 7, -1.6], 0xffc98a, 1.2, 14);
  }));
}

function wingEnd(k: Kit, z0: number, z1: number, name: string | null, out: number) {
  const e = wall(X1, z1, X1, z0), c = e.len / 2;
  k.on(e, () => {
    podium(k, 0, e.len); entab(k, 0, e.len);
    k.relief(limeD, c - 2.1, 8.0, c + 2.1, 10.8, 0.1);
    if (k.mid) {
      k.relief(lime, c - 1.8, 8.3, c + 1.8, 10.5, 0.05, 0.1);
      k.relief(lime, c - 2.2, 7.0, c + 2.2, 7.3, 0.12);
      for (const u of [0.9, e.len - 0.9]) { pil(k, u, 1.5); k.relief(lime, u - 0.4, 7.0, u + 0.4, 7.35, 0.28); }
    }
    for (const d of [-2.4, 2.8, 4.1]) wreath(k, c + out * d, A0 + 1.2, 0.36, 0.15);
    if (name) carve(k, name, INK, c + out * 0.2, A0 + 1.2, 3.8, 0.8, 0.19);
  });
}

const XP = 113.4, PD = 2.4;
function sidePavilion(k: Kit, z: number, nz: number, name: string, g: number) {
  const L = X1 - XP, c = L / 2, o = 2.1, FL = 1.4;
  k.face((XP + X1) / 2, z, 0, nz, () => k.at(-c, 0, 0, 0, () => {
    block(k, 0, o, PD); block(k, L - o, L, PD);
    podium(k, 0, o); podium(k, L - o, L); entab(k, 0, L);
    k.box(step, o, -3, -PD, L - o, FL, 0.01, 'bn'); k.solid(o, -3, -PD, L - o, FL, 0);
    k.quad(limeD, [o, A0, -PD], [L - o, A0, -PD], [L - o, A0, 0], [o, A0, 0]);
    for (const u of [o + 0.7, L - o - 0.7]) { ionic(k, lime, u, FL, -0.75, 0.55, A0 - FL); k.solid(u - 0.55, FL, -1.3, u + 0.55, A0, -0.2); }
    k.at(0, 0, -PD, 0, () => {
      k.panel(bronze, c - 1.9, FL, c + 1.9, A0 - 0.5, 0.03);
      sash(k, c, 5.6, 3.2, 2.9, { frame: bronze, cols: 6, rows: 6, z: 0.07, lit: 0.6 });
      sash(k, c, 9.5, 3.2, 1.3, { frame: bronze, cols: 6, rows: 2, z: 0.07, lit: 0.6 });
      if (k.hi) { k.relief(bronze, c - 2, 8.5, c + 2, 9.5, 0.12); for (const d of [-0.6, 0.6]) oval(k, mat('plain', 0x6d5648), c + d, 9, 0.4, 0.33, 0.13); }
      leaves(k, c, FL, 1.8, 3.0, navy, 0.05);
      k.relief(bronze, c - 1.3, FL + 3.0, c + 1.3, FL + 3.35, 0.3);
      pediment(k, bronze, c - 1.45, c + 1.45, FL + 3.35, 0.75, 0, 0.35);
      k.relief(lime, o, A0 - 0.5, L - o, A0, 0.2);
    });
    carve(k, name, INK, c, A0 + 1.2, 3.4, 0.85, 0.19);
    for (const u of [c - 2.4, c + 2.4]) wreath(k, u, A0 + 1.2, 0.36, 0.15);
    for (const u of [1.1, L - 1.1]) scroll(k, u, A0 + 1.2, 0.15);
    k.box(lime, 0.9, A1, -PD, L - 0.9, A1 + 0.7, -0.2, 'b', white);
    k.box(lime, c - 3, A1 + 0.7, -1.2, c + 3, A1 + 1.1, -0.2, 'b');
    if (k.mid) { k.relief(lime, c - 0.9, A1, c + 0.9, A1 + 1.45, 0.15, -0.2); wreath(k, c, A1 + 0.75, 0.42, -0.05); }
    const end = flight(k, step, c, 4.4, FL, Math.min(g, FL - 0.4), 0.5);
    for (const s of [-1, 1]) {
      const u = c + s * 2.7;
      k.box(step, u - 0.5, -3, 0, u + 0.5, P, end - 0.2, 'bn'); k.solid(u - 0.5, -3, 0, u + 0.5, P, end - 0.2);
      if (k.mid) { k.cyl(M.iron, u, P, end - 0.9, 0.08, 2.0, 6); k.ball(M.lamp, u, P + 2.2, end - 0.9, 0.25, 0.3, 0.25, 8); }
    }
    k.light([c, 5, 0.5]);
  }));
}

function rear(k: Kit, gN: number, gS: number) {
  const e = wall(XW, 184.5, XW, 212), dN = 187.1 - 184.5, dS = 209.5 - 184.5, c = ZC - 184.5;
  k.on(e, () => {
    podium(k, 0, e.len); entab(k, 0, e.len, false);
    for (const i of [-1, 0, 1]) {
      const u = c + i * 4.6;
      bayWin(k, u, 7.6, 2.7, 3.2, false);
      if (!i) { if (k.hi) k.relief(lime, u - 0.22, 6.1, u + 0.22, 6.7, 0.14); continue; }
      bayWin(k, u, 3.6, 2.3, 2.5, true); pil(k, c + i * 8.1, 2.6);
      if (k.mid) for (const d of [2.3, 8.1]) oval(k, lime, c + i * d, A0 + 1.2, 0.36, 0.36, 0.13, 0.08);
    }
    for (const [u, g] of [[dN, gN], [dS, gS]]) {
      k.at(0, 0, 0.14, 0, () => surround(k, u, 1.5, 1.5, 3.0)); bayWin(k, u, 7.6, 1.8, 3.2, false);
      flight(k, step, u, 2.2, 1.5, Math.min(g, 1.0), 0.8);
    }
  });
  for (const s of [wall(X0, ZN, X0, 184.5), wall(X0, 212, X0, ZS)]) k.on(s, () => {
    podium(k, 0, s.len); entab(k, 0, s.len, false);
    bayWin(k, s.len / 2, 2.8, 2.0, 3.1, true); bayWin(k, s.len / 2, 7.6, 2.0, 3.2, false);
  });
  for (const s of [wall(X0, 184.5, XW, 184.5), wall(XW, 212, X0, 212)]) k.on(s, () => { podium(k, 0, s.len); entab(k, 0, s.len, false); });
  const r = rect(59.4, 188.4, XW, 207.2);
  k.prism(brick, r, -3, 3.3, mat('concrete', 0x6a6562)); k.solidPrism(r, -3, 3.3);
  k.band(stone, r, -3, 1.3, 0.06);
  if (k.mid) k.band(stone, r, 3.15, 3.4, 0.08);
  k.box(mat('metal', 0x5e4c44), 69, 3.3, ZC - 3, XW - 0.5, 5.3, ZC + 3);
  if (k.hi) k.face(69, ZC, -1, 0, () => sash(k, 0, 4.0, 2.6, 0.9, { cols: 3, rows: 1, lit: 0.2 }));
}

function mass(k: Kit, x0: number, z0: number, x1: number, z1: number) {
  k.box(brick, x0, -3, z0, x1, A0, z1, 'bt'); k.solid(x0, -3, z0, x1, A1, z1);
}

export default {
  key: 'smith_memorial_hall', name: 'Smith Memorial Hall', ids: ['osm:way/137490801'], match: /(?!)/,
  ref: [59.3, 178.6, 126.2, 218], height: 14, view: [1, 0], ownCollision: true,
  doors: [{ at: [126.2, 198.3], main: true }],
  build(k, s) {
    for (const [x, z] of [[126.2, 198.3], [118.8, 178.6], [118.7, 217.9], [74.6, 187.4], [74.6, 209.5]]) claim(s, x, z, 5);
    mass(k, X0, ZC - HW, XF - 2.8, ZC + HW);
    mass(k, XW, 184.5, X0, 212);
    mass(k, X0, ZN, XP, ZC - HW); mass(k, XP, ZN + PD, X1, ZC - HW);
    mass(k, X0, ZC + HW, XP, ZS); mass(k, XP, ZC + HW, X1, ZS - PD);
    k.prism(lime, RING, A0, A1 - 0.5, null);
    k.cap(white, RING, A1 - 0.3);
    k.band(lime, RING, A0 + 0.2, A0 + 0.7, 0.2);
    k.band(lime, RING, A0 + 0.7, A1 - 0.75, 0.1);
    k.band(lime, RING, A1 - 0.75, A1 - 0.4, 0.4);
    k.band(lime, RING, A1 - 0.4, A1, 0.65);

    front(k, s.ground(XF + 4, ZC));
    wingEnd(k, ZC + HW, ZS, 'PALESTRINA', -1); wingEnd(k, ZN, ZC - HW, null, 1);
    for (const e of [wall(XF, ZC - HW, X1, ZC - HW), wall(X1, ZC + HW, XF, ZC + HW)]) k.on(e, () => { podium(k, 0, e.len); entab(k, 0, e.len); });
    sidePavilion(k, ZN, -1, 'BACH', s.ground(118.7, ZN - 4));
    sidePavilion(k, ZS, 1, 'HAYDN', s.ground(118.7, ZS + 4));
    for (const e of [wall(XP, ZN, X0, ZN), wall(X0, ZS, XP, ZS)]) k.on(e, () => bays(k, 0.6, e.len - 0.6, 8));
    rear(k, s.ground(XW - 3, 187), s.ground(XW - 3, 210));

    const hx0 = X0 + 0.6, hx1 = XF - 4.8, hz0 = ZC - HW + 0.3, hz1 = ZC + HW - 0.3;
    k.box(brick, hx0, A1 - 0.3, hz0, hx1, E1 - 0.55, hz1, 'bet');
    k.box(lime, hx1, E1 - 0.6, hz0 - 0.45, XF + 0.3, E1 - 0.02, hz1 + 0.45);
    k.solid(hx0, A1, hz0, XF, E1, hz1); k.solid(X1, A0, hz0, XF, A1, hz1);
    const hr = rect(hx0, hz0, XF - 0.15, hz1);
    k.band(lime, hr, E1 - 0.6, E1, 0.5); k.cap(lime, [[hx0 - 0.5, hz0 - 0.5], [XF + 0.35, hz0 - 0.5], [XF + 0.35, hz1 + 0.5], [hx0 - 0.5, hz1 + 0.5]], E1 - 0.55, true);
    k.on(wall(hx0, hz0, hx0, hz1), () => {
      for (const i of [-1, 0, 1]) sash(k, HW - 0.3 + i * 4.5, A1 + 0.35, 3.0, 1.7, { cols: 4, rows: 2 });
      for (const i of [-0.5, 0.5]) if (k.mid) oval(k, lime, HW - 0.3 + i * 4.5, A1 + 1.2, 0.5, 0.5, 0, 0.1);
    });
    const r0: V3 = [hx0 + 6.5, RIDGE - 0.15, ZC], r1: V3 = [XF - 1.5, RIDGE - 0.15, ZC], xa = hx0 - 0.5, xb = XF - 0.8;
    k.polyTo(white, [[xa, E1, hz1 + 0.5], [xb, E1, hz1 + 0.5], r1, r0], [0, 1, 0]);
    k.polyTo(white, [[xa, E1, hz0 - 0.5], [xb, E1, hz0 - 0.5], r1, r0], [0, 1, 0]);
    k.polyTo(white, [[xa, E1, hz0 - 0.5], [xa, E1, hz1 + 0.5], r0], [0, 1, 0]);
    for (const [za, zb, out] of [[hz0, ZN, -1], [hz1, ZS, 1]]) {
      const zm = za + out * 4, y = 15.7, a: V3 = [X0 + 6, y, zm], b: V3 = [X1 - 6, y, zm];
      k.polyTo(white, [[X0, A1 - 0.1, zb], [X1, A1 - 0.1, zb], b, a], [0, 1, 0]);
      k.polyTo(white, [[X0 + 6, y, za], [X1 - 6, y, za], b, a], [0, 1, 0]);
      k.polyTo(white, [[X0, A1 - 0.1, za], [X0, A1 - 0.1, zb], a, [X0 + 6, y, za]], [0, 1, 0]);
      k.polyTo(white, [[X1, A1 - 0.1, za], [X1, A1 - 0.1, zb], b, [X1 - 6, y, za]], [0, 1, 0]);
    }
  },
} satisfies Model;
