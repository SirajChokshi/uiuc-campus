import { M, edgesOf, mat, rect, type Edge, type Kit, type Mat, type V3 } from '../../../modules/landmarks/kit.ts';
import type { Model, Site } from '../../../modules/landmarks/site.ts';
import { carve, claim, farRow, flight, groundOn, leaves, sash, span, wall } from './_common.ts';

const brick = mat('brick', 0x96503c), brickD = mat('brick', 0x7a4033), brickL = mat('brick', 0xa15c48);
const lime = mat('plain', 0xd8cdb8), limeD = mat('plain', 0xb8ad98), rough = mat('rough', 0xbcae98), buff = mat('plain', 0xcdbf9f);
const eave = mat('plain', 0x2f3d36, { r: 0.6 }), slate = mat('slate', 0x5c5f63), deck = mat('concrete', 0xcfd0cc), step = mat('plain', 0xa9a7a2);
const oak = mat('wood', 0x5e2a1c), INK = 0x4e463a;

const W = 63.1, E = 125.7, N = -139.2, S = -68.6, WI = 82.5, EI = 103, NI = -124, SI = -83.8;
const C0 = -114.5, C1 = -92.7, CZ = -103.6, WX = 63.8, D0 = -115.8, D1 = -94.8;
const R1 = 2.9, BELT = 6.1, R2 = 7.6, R3 = 12.0, H = 2.25, EAVE = 15.7, TOP = 20, RUN = 8;
const ROWS = [R1, R2, R3];

function range(k: Kit, s: Site, e: Edge, n: number, o: { pair?: boolean; stacks?: number; rust?: boolean; margin?: number } = {}) {
  s.adopt([e], 2);
  const m = o.margin ?? 1.6, us = span(m, e.len - m, n), p = (e.len - 2 * m) / n, w = o.pair ? 2.3 : 1.25;
  const doorUs = e.doors.map((d) => d.u);
  for (const d of e.doors) {
    d.done = true;
    const g = groundOn(s, e, d.u, 3), y = Math.max(g, 0) + 0.8, u = d.u;
    k.on(e, () => {
      k.relief(lime, u - 1.6, -3, u + 1.6, R1 + H + 0.6, 0.2);
      leaves(k, u, y, 1.8, 3.0, M.darkFrame, 0.2);
      if (k.mid) k.relief(limeD, u - 1.75, R1 + H + 0.5, u + 1.75, R1 + H + 0.8, 0.32);
      if (k.hi) k.relief(limeD, u - 0.9, y + 3.3, u + 0.9, R1 + H + 0.2, 0.05, 0.2);
      flight(k, step, u, 2.6, y, g, 0.9);
    });
  }
  k.on(e, () => {
    k.relief(limeD, 0, -3, e.len, 0.5, 0.06);
    k.relief(lime, 0, R1 - 0.22, e.len, R1, 0.14);
    k.relief(lime, 0, R2 - 0.22, e.len, R2, 0.14);
    if (k.mid) k.relief(brickD, 0, BELT, e.len, BELT + 0.35, 0.2);
    if (k.lo) { for (const y of ROWS) farRow(k, m + 0.5, e.len - m - 0.5, y, y + H, brick.c); }
    else us.forEach((u, i) => {
      const free = doorUs.every((d) => Math.abs(d - u) > w / 2 + 1.7);
      for (const y of ROWS) {
        if (y === R1 && !free) continue;
        sash(k, u, y, w, y === R3 ? 2.05 : H, { cols: o.pair ? 2 : 1, mid: false });
        if (k.hi && (i * 7 + Math.round(y)) % 5 === 0) k.relief(M.steel, u - 0.33, y, u + 0.33, y + 0.38, 0.35);
      }
      if (k.hi) {
        k.panel(brickL, u - 0.55, R3 - 1.3, u + 0.55, R3 - 0.3, 0.03);
        k.panel(brickD, u - 0.65, R3 - 0.15, u + 0.65, R3, 0.04);
        if (free && i % 2) sash(k, u, 1.0, 1.1, 0.8, { rows: 1, lit: 0.1 });
        k.panel(brickD, u - p / 2 + 0.3, EAVE - 1.1, u + p / 2 - 0.3, EAVE - 0.75, 0.05);
      }
      if (k.mid && i > 0 && p > 2.4) k.relief(brick, u - p / 2 - 0.22, R2, u - p / 2 + 0.22, EAVE - 0.6, 0.14);
    });
    if (o.rust && k.mid) for (const [a, b] of [[0, Math.min(m - 0.1, 1.8) + 0.4], [e.len - Math.min(m - 0.1, 1.8) - 0.4, e.len]]) {
      k.relief(brick, a, R2, b, EAVE, 0.12);
      if (k.hi) for (let y = R2 + 0.4; y < EAVE - 0.5; y += 0.6) k.panel(brickD, a, y, b, y + 0.08, 0.14);
    }
    const st = o.stacks ?? 0;
    for (let i = 0; i < st; i++) {
      const u = st === 1 ? e.len / 2 : 3 + ((e.len - 6) * i) / (st - 1);
      if (k.lo && i % 2) continue;
      k.cbox(brick, u, EAVE, -1.6, 0.9, 4.0, 1.1, k.mid ? 'bt' : 'b');
      if (k.mid) k.cbox(limeD, u, EAVE + 4.0, -1.6, 1.08, 0.22, 1.28, '');
    }
  });
}

function tail(k: Kit, x0: number, x1: number, z0: number, z1: number, y: number, h: number) {
  const zm = (z0 + z1) / 2, a: V3 = [x0 + (z1 - z0) * 0.45, y + h, zm], b: V3 = [x1, y + h, zm];
  k.polyTo(slate, [[x0, y, z0], [x1, y, z0], b, a], [0, 1, 0]);
  k.polyTo(slate, [[x0, y, z1], [x1, y, z1], b, a], [0, 1, 0]);
  k.polyTo(slate, [[x0, y, z0], [x0, y, z1], a], [0, 1, 0]);
  k.polyTo(brickD, [[x1, y, z0], [x1, y, z1], b], [1, 0, 0]);
}

function archWin(k: Kit, u: number, y: number, w: number, h: number, ring: Mat, t: number) {
  const sp = y + h - w / 2;
  if (k.hi) k.archRing(ring, u, sp, w / 2, Math.min(t, 0.22), 0.14);
  else if (k.mid) k.archPanel(ring, u, sp, w + 0.44, w / 2 + 0.22, 0.03);
  if (k.lo) return k.panel(M.glass, u - w / 2, y, u + w / 2, y + h - w / 6);
  k.archPanel(M.frame, u, y, w, h, 0.05);
  k.archPanel(k.glassFor({ lit: 0.35 }), u, y + 0.09, w - 0.18, h - 0.18, 0.08);
  if (k.hi) k.panel(M.frame, u - w / 2, sp - 0.25, u + w / 2, sp - 0.15, 0.11);
}

function westFront(k: Kit, g: number) {
  const half = (C1 - C0) / 2, AH = 2.6, TOPW = 17.3, D = 3.8, FL = 2.0, SPR = 3.0;
  k.box(brick, WX, -3, C0, WI, TOPW, CZ - AH, 'bt'); k.box(brick, WX, -3, CZ + AH, WI, TOPW, C1, 'bt');
  k.box(brick, WX + D, -3, CZ - AH, WI, TOPW, CZ + AH, 'btns');
  k.box(brick, WX, 8, CZ - AH, WX + D, TOPW, CZ + AH, 'ns');
  k.solid(WX, -3, C0, WI, TOPW, CZ - AH); k.solid(WX, -3, CZ + AH, WI, TOPW, C1); k.solid(WX + D, -3, CZ - AH, WI, TOPW, CZ + AH);
  k.face(WX, CZ, -1, 0, () => {
    const out = 0.45;
    for (const s of [-1, 1]) {
      const [a, b] = s < 0 ? [-3.9, -AH] : [AH, 3.9];
      k.box(rough, a, -3, 0, b, SPR, out + 0.3, 'bn'); k.solid(a, -3, 0, b, SPR, out + 0.3);
      k.box(lime, a - 0.1, SPR - 0.25, 0, b + 0.1, SPR, out + 0.4, 'n');
    }
    k.arcade(rough, -3.6, 3.6, SPR, 6.9, [[0, 2 * AH, AH]], out);
    k.at(0, 0, out, 0, () => {
      k.archRing(lime, 0, SPR, AH, 0.55, 0.25);
      if (k.mid) k.archRing(limeD, 0, SPR, AH + 0.55, 0.4, 0.12);
    });
    k.relief(lime, -3.5, 6.9, 3.5, 8.35, 0.55);
    k.relief(lime, -3.5, 8.35, 3.5, 8.7, 0.72);
    if (k.hi) k.relief(limeD, -3.5, 6.8, 3.5, 6.95, 0.62);
    carve(k, 'WILLIAM · ALBERT · NOYES\nLABORATORY · OF · CHEMISTRY', INK, 0, 7.65, 6.1, 1.3, 0.6, true);
    for (const s of [-1, 1]) {
      const u = s * 3.75;
      k.lathe(lime, u, 5.2, 0.5, [[0, 0], [0.3, 0.15], [0.42, 0.5], [0.42, 4.0], [0.3, 4.3], [0, 4.42]], 12);
      if (k.hi) for (const y of [6.0, 6.9, 7.8, 9.0]) k.cyl(limeD, u, y, 0.5, 0.46, 0.1, 12);
      const c = s * 6.4;
      k.relief(rough, s < 0 ? -9.3 : 3.9, -3, s < 0 ? -3.9 : 9.3, 3.1, 0.2);
      if (k.hi) for (let y = 3.3; y < 5.4; y += 0.5) k.relief(lime, s < 0 ? -10.6 : 8.8, y, s < 0 ? -8.8 : 10.6, y + 0.28, 0.1);
      for (const i of [-1, 0, 1]) archWin(k, c + i * 1.55, 3.1, 1.1, 2.7, rough, 0.32);
      if (k.mid) for (const i of [-0.5, 0.5]) k.cyl(lime, c + i * 1.55, 3.1, 0.18, 0.14, 2.15, 8);
      k.relief(brick, s < 0 ? -half : half - 0.8, 5.8, s < 0 ? -half + 0.8 : half, TOPW, 0.12);
    }
    for (const [y0, y1] of [[8.5, 8.75], [12.5, 12.75]]) k.relief(lime, -half, y0, half, y1, 0.16);
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) { archWin(k, s * 7.0 + (i - 1) * 1.6, 8.75, 1.25, 3.1, brickD, 0.2); archWin(k, s * 7.0 + (i - 1) * 1.6, 12.75, 1.2, 2.8, brickD, 0.3); }
    for (const i of [-1, 0, 1]) { archWin(k, i * 1.85, 8.85, 1.45, 3.1, brickD, 0.2); archWin(k, i * 1.85, 12.9, 1.4, 2.9, brickD, 0.3); }
    if (k.hi) for (const u of span(-half + 0.8, half - 0.8, 30)) k.relief(brickD, u - 0.15, TOPW - 1.0, u + 0.15, TOPW - 0.45, 0.18);
    k.at(0, 0, -D, 0, () => {
      const glass = { ...M.glass, glow: 0.9 };
      k.archPanel(oak, 0, 0, 2 * AH, SPR + AH, 0.04);
      k.face(-AH, D / 2, 1, 0, () => k.panel(rough, -D / 2, -1, D / 2, SPR, 0.03));
      k.face(AH, D / 2, -1, 0, () => k.panel(rough, -D / 2, -1, D / 2, SPR, 0.03));
      k.arcade(rough, -AH - 0.05, AH + 0.05, SPR, 7.9, [[0, 2 * AH, AH]], D - 0.05);
      leaves(k, 0, FL, 2.0, 2.3, oak, 0.05);
      k.archPanel(glass, 0, FL + 2.45, 2.0, 0.85, 0.1, 0.6);
      for (const s of [-1, 1]) {
        k.panel(glass, s * 1.75 - 0.45, FL + 0.8, s * 1.75 + 0.45, FL + 2.2, 0.1);
        if (k.mid) k.panel(oak, s * 1.75 - 0.05, FL + 0.8, s * 1.75 + 0.05, FL + 2.2, 0.14);
      }
      const end = flight(k, step, 0, 2 * AH, FL, g, 0.8);
      if (k.hi) for (const s of [-1.5, 1.5]) k.rail(M.iron, [s, FL, 0.8], [s, g, end], 0.95);
      if (k.mid) k.ball(M.lamp, 0, SPR + 1.5, 1.6, 0.22, 0.28, 0.22, 8);
      k.light([0, SPR + 1.3, 2.4], 0xffc98a, 1.3, 15);
    });
  });
  const r = rect(WX, C0, WI, C1);
  k.band(eave, r, TOPW - 0.4, TOPW + 0.1, 1.0);
  tail(k, WX - 1, WI, C0 - 1, C1 + 1, TOPW + 0.1, 5.6);
}

function eastFront(k: Kit, g: number) {
  const half = (D1 - D0) / 2, cz = (D0 + D1) / 2, ATT = 16.4, TE = 19.6, y = Math.min(g, -0.3) + 0.32;
  k.box(brick, EI, -3, D0, E, TE, D1, 'bt'); k.solid(EI, -3, D0, E, TE, D1);
  k.band(brickD, rect(112, D0, E, D1), BELT, BELT + 0.4, 0.22);
  k.band(lime, rect(112, D0, E, D1), R1 - 0.25, R1, 0.15);
  k.face(E, cz, 1, 0, () => {
    k.relief(buff, -half, ATT, half, TE, 0.12);
    k.relief(lime, -half, ATT - 0.2, half, ATT + 0.2, 0.3);
    for (const c of [-6.2, 0, 6.2]) {
      [R1, R2, R3].forEach((yy, f) => {
        sash(k, c, f === 0 ? 3.4 : f === 2 ? 12.4 : yy, 4.2, f === 0 ? 2.0 : 2.4, { cols: 3, rows: 2 });
        if (f && k.mid) k.relief(lime, c - 2.2, yy + (f === 2 ? 0.2 : -0.2), c + 2.2, yy + (f === 2 ? 0.4 : 0), 0.15);
      });
      if (k.hi) k.relief(brickL, c - 2, 10.7, c + 2, 11.6, 0.06);
    }
    for (const u of [-9.5, -3.1, 3.1, 9.5]) if (k.mid) k.relief(brick, u - 0.75, R2 - 0.4, u + 0.75, ATT - 0.2, 0.18);
    for (const u of span(-7, 7, 4)) sash(k, u, ATT + 0.6, 1.9, 1.6, { cols: 2, z: 0.16 });
    for (const s of [-1, 1]) if (k.mid) k.panel(brick, s * 8.8 - 0.9, ATT + 0.7, s * 8.8 + 0.9, ATT + 2.1, 0.16);
    for (const u of [-7.5, -5.3, 5.3, 7.5]) if (k.mid) sash(k, u, 0.2, 1.1, 1.2, { rows: 1 });
    k.box(lime, -3.4, -3, 0, 3.4, 3.4, 0.6, 'bn');
    leaves(k, 0, y, 2.0, Math.min(2.4, 2.45 - y), M.frame, 0.6);
    for (const s of [-1, 1]) { sash(k, s * 1.4, y + 0.8, 0.5, 1.3, { z: 0.65, rows: 1, lit: 0.8 }); if (k.mid) k.lantern(s * 2.5, y + 1.9, 0.85); }
    carve(k, 'CHEMISTRY', INK, 0, 2.85, 3.4, 0.65, 0.65);
    k.relief(limeD, -3.6, 3.2, 3.6, 3.45, 0.8);
    if (k.mid) k.balustrade(lime, -3.4, 3.4, 3.45, 0.55, 0.6);
    flight(k, step, 0, 3.2, y, g, 1.3);
    k.light([0, 3, 2.5]);
  });
  const r = rect(EI, D0, E, D1);
  k.band(eave, r, TE - 0.4, TE + 0.1, 1.0);
  k.hip(slate, EI, D0, E, D1, TE + 0.1, 5.2, 1.0, 10);
}

function roof(k: Kit) {
  const o = 0.95, y = EAVE + 0.1, lo = TOP - 3;
  const out: V3[] = [[W - o, y, N - o], [E + o, y, N - o], [E + o, y, S + o], [W - o, y, S + o]];
  const a0 = W + RUN, a1 = E - RUN, b0 = N + RUN, b1 = S - RUN;
  const ridge: V3[] = [[a0, TOP, b0], [a1, TOP, b0], [a1, TOP, b1], [a0, TOP, b1]];
  const court: V3[] = [[WI, lo, NI], [EI, lo, NI], [EI, lo, SI], [WI, lo, SI]];
  k.prism(eave, [rect(W - o, N - o, E + o, S + o), rect(W + 5, N + 5, E - 5, S - 5)], EAVE - 0.45, y, null, true);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    k.polyTo(slate, [out[i], out[j], ridge[j], ridge[i]], [0, 1, 0]);
    k.polyTo(i < 2 ? deck : slate, [ridge[i], ridge[j], court[j], court[i]], [0, 1, 0]);
  }
}

function court(k: Kit) {
  for (const e of edgesOf([rect(60, -140, 130, -60), rect(WI, NI, EI, SI)]).slice(4)) {
    k.wall(brickD, e, -3, TOP - 3);
    k.facade(e, 4, TOP - 3.5, { storey: 4.4, bay: 4, w: 1.3, h: 2.2, cols: 1, trim: null });
  }
  k.cap(M.concrete, rect(WI, NI, EI, SI), 3.6);
  k.solid(WI, -3, NI, EI, 3.6, SI);
  const cx = 91.5, cz = -104.5;
  k.cyl(brick, cx, 3.6, cz, 8.6, 7.9, 8, 8.6, true);
  k.lathe(slate, cx, 11.5, cz, [[9.2, 0], [2, 3.8]], 8, { flat: true });
  k.lathe(M.steel, cx, 15.3, cz, [[2, 0], [2, 0.8], [0, 1.4]], 8, { flat: true });
  if (k.mid) {
    for (const [x, z] of [[112, -94], [108, -117], [116, -88]]) k.cyl(M.steel, x, 18, z, 0.45, 8.3, 8);
    k.hvac(96, 19.4, -128, 5, 3); k.hvac(88, 19.4, -128.5, 4, 3); k.hvac(110, 19.2, -120, 4, 3);
  }
}

export default {
  key: 'noyes_lab', name: 'Noyes Laboratory', ids: ['osm:way/137490830'], match: /(?!)/,
  ref: [63, -139.3, 126.1, -68.4], height: 16, view: [-1, 0], ownCollision: true,
  doors: [{ at: [63.7, -103.6], main: true }],
  build(k, s) {
    claim(s, WX, CZ, 6); claim(s, E, (D0 + D1) / 2, 6);
    const WL = 65.4, EL = 121.2;
    const masses: [number, number, number, number][] = [[W, N, E, NI], [W, SI, E, S], [WL, NI, WI, C0], [WL, C1, WI, SI], [EI, NI, EL, SI]];
    for (const [a, b, c, d] of masses) { k.box(brick, a, -3, b, c, EAVE, d, 'bt'); k.solid(a, -3, b, c, EAVE, d); }

    westFront(k, Math.min(s.ground(WX - 3, CZ), 1.2));
    eastFront(k, Math.min(s.ground(E + 3, -105), 0.5));
    range(k, s, wall(E, N, W, N), 20, { stacks: 16, rust: true });
    range(k, s, wall(W, S, E, S), 20, { stacks: 18, rust: true });
    range(k, s, wall(W, N, W, NI), 4, { stacks: 3, rust: true });
    range(k, s, wall(W, SI, W, S), 4, { stacks: 3, rust: true });
    range(k, s, wall(E, NI, E, N), 3, { pair: true, stacks: 3, rust: true });
    range(k, s, wall(E, S, E, SI), 3, { pair: true, stacks: 3, rust: true });
    for (const [a, b] of [[NI, C0], [C1, SI]]) range(k, s, wall(WL, a, WL, b), 4, { margin: 0.3 });
    for (const [a, b] of [[NI, D0], [D1, SI]]) range(k, s, wall(EL, b, EL, a), 4, { margin: 0.3 });
    roof(k);
    court(k);
    k.solid(W, EAVE, N, E, TOP, NI); k.solid(W, EAVE, SI, E, TOP, S);
  },
} satisfies Model;
