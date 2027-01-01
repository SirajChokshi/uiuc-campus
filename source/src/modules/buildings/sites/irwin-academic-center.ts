
import type { Site as UnloadSite } from './_api.ts';
import { SURF, edgeAB, shade, type Edge, type MeshBuf, type P3, type Surf, type XZ } from './_api.ts';
import * as P from '../realism/mf-parts.ts';
import * as R from '../realism/mf-craft-rails.ts';
import type { DoorOpts } from '../realism/mf-craft-doors.ts';
import { FIN } from '../realism/roofwork-kit.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import { piercedArcade, surround, type Arch } from './_irwin-academic-center-arch.ts';
import { lengthOf, patina, resample, skin } from './_irwin-academic-center-sign.ts';
import { entry, fit, guard, stair, yard } from './_irwin-academic-center-parts.ts';
import {
  CONCRETE, Canopy, LAMP, arcade, barge, bow, built, chimney, dim, girt, lift, noLamp, paint, pierced,
  railBlock, roof, shed, slab, strip, wbox, type Build, type Pen, type Side,
} from './_irwin-academic-center-kit.ts';
import {
  GLOW, blind, bracketLamp, french, hole, holeOn, ink, letters, mould, pendant, soldiers, stations, sweepPlan, win,
  type Brush, type Win,
} from './_irwin-academic-center-craft.ts';

const W0 = -517.2, W1 = -510, T0 = -500, E0 = -496.8, E1 = -490.2;
const WZ0 = 181, WZ1 = 204.6, EZ0 = 180.8, EZ1 = 205.6, CZ = 181.4, MZ = 197.5, LZ0 = 200.6, LZ1 = 202.6, AZ = 203.2, TZ = 203.4;
const TERRACE = 189.0;
const EAVE = 7.4, PEAK = 12.6, CORE = 10.6, TOP = 9.9, CEIL = 4.5, TOWER = 11.6, FL = 0.85;

const STUCCO = paint(0xd6cfba, SURF.stucco);
const GREY = paint(0x8a8a80);
const LIME = paint(0xe2dccb, SURF.dressed);
const CREAM = paint(0xe0dbcc);
const WHITE = paint(0xf0eee6);
const RAIL = paint(0xa3a39b, SURF.metal);
const CANOPY = paint(0x2c2e34, SURF.metal);
const MOULD = paint(0xc4b8a0, SURF.dressed);
const GUTTER = paint(0x8c8a80, SURF.metal);
const BRASS = paint(0xb08d4a, SURF.metal);

const FRENCH: DoorOpts = { kind: 'french', color: CREAM, frame: CREAM, leaves: 2, lights: [2, 6], stile: 0.075, bottom: 0.2, frameW: 0.05, handle: 'lever', metal: BRASS };

function casements(n: number, w: number, h: number, more: Win = {}): Win {
  const across = Math.max(2, Math.round((w / n - 0.1) / 0.3)), up = Math.max(2, Math.round((h - 0.1) / 0.3));
  return { kind: 'casement', lights: n, grid: [across, up], frame: WHITE, frameW: 0.05, mullion: 0.08, muntin: 0.02, depth: 0.09, sill: 'stone', trim: LIME, glass: 0x3a4a58, lit: 0.8, ...more };
}

function make(B: Build) {
  const iw = B.idx(0), ie = B.idx(1), ic = B.idx(2), il = B.idx(3), iu = B.idx(4), it = B.idx(5);
  const st = B.m.detail![iw].style, brick = st.wall, shingle = st.roof;
  const lo = [1.75, 3.3], hi = [5.0, 6.5];
  const heads = new Map<Side, number[][]>();
  const put = (F: Side, c: number, w: number, y0: number, y1: number, n = Math.max(1, Math.round(w / 0.85)), more: Win = {}) => {
    win(B, F, c, w, y0, y1, casements(n, w, y1 - y0, more));
    const l = heads.get(F) ?? [];
    heads.set(F, l); l.push([c - w / 2, c + w / 2, y1]);
  };
  const doors = (F: Side, c: number, w = 1.6, h = 2.3) => {
    french(B, F, c, w, FL, FL + h, brick, CREAM, 3);
    const l = heads.get(F) ?? [];
    heads.set(F, l); l.push([c - w / 2, c + w / 2, FL + h]);
  };
  const timbered: Win = { depth: 0.08, reveal: CREAM, sill: false, trim: CREAM, frameW: 0.07, mullion: 0.12, grid: [2, 4] };

  const wm = (W0 + W1) / 2, em = (E0 + E1) / 2;
  const wp: XZ[] = [[W0, EAVE], [wm, PEAK], [W1, EAVE]], ep: XZ[] = [[E0, EAVE], [em, PEAK], [E1, EAVE]];
  const wH = roof(B, iw, 0, wp, { edge: GREY, over: [0.3, 0], ends: [0.25, 0.75], th: 0.3, gutter: GUTTER });
  const eH = roof(B, ie, 0, ep, { edge: GREY, over: [0, 0.3], ends: [0.25, 0.3], th: 0.2, gutter: GUTTER });
  for (const i of [ic, it]) B.m.detail![i].style.deck = paint(0x5c5e62, SURF.membrane);
  innerEave(B, iw, W1, 1, WZ1 + 0.75, wH, 0.3);
  innerEave(B, ie, E0, -1, EZ1 + 0.3, eH, 0.2);

  const WS = B.side(0, 'S');
  put(WS, wm, 3.6, lo[0], lo[1], 4);
  const J = B.face('S', WZ1 + 0.2, W0, W1), ja = W0 + 0.3, jc = W1 - 0.3, jh = 4.3;
  const jtop = (x: number) => wH(x) - 0.25;
  const pitch = 0.95, tw = 0.1, rowsG = [[4, 5.1, 6.8, 5], [2, 8.4, 9.75, 4]];
  const open: number[][] = [];
  for (const [n, a, z, up] of rowsG) for (let j = 0; j < n; j++) {
    const c = wm + (j - (n - 1) / 2) * pitch, hw = pitch / 2 - tw;
    open.push([c - hw, c + hw, a, z]);
    holeOn(B, iw, J, c, hw * 2, a, z, casements(1, hw * 2, z - a, { ...timbered, grid: [2, up], depth: 0.1 }));
  }
  const reach = (h: number) => ((PEAK - 0.3 - h) / (PEAK - EAVE)) * (wm - W0);
  B.add(iw, (p) => {
    const b = p.b.paint(STUCCO);
    pierced(b, J, ja, jc, jh, jtop, [wm], p.near ? open : []);
    for (const [x, s] of [[ja, -1], [jc, 1]]) b.faceTo([J.p(x, jh, -0.2), J.p(x, jh, 0), J.p(x, jtop(x), 0), J.p(x, jtop(x), -0.2)], s, 0, 0);
    if (p.lod > 1) return;
    b.paint(GREY);
    J.box(b, ja - 0.05, jc + 0.05, jh - 0.15, jh + 0.15, -0.2, 0.1);
    if (p.near) {
      J.box(b.paint(dim(GREY, 0.9)), ja - 0.07, jc + 0.07, jh - 0.19, jh - 0.13, -0.2, 0.13);
      b.paint(GREY);
      for (let x = ja + 0.4; x < jc; x += 1.15) { J.box(b, x - 0.09, x + 0.09, jh - 0.32, jh - 0.19, -0.2, 0.05); J.box(b, x - 0.07, x + 0.07, jh - 0.44, jh - 0.32, -0.2, -0.06); }
    }
    const post = (u: number, h0: number, h1 = 99) => { const x = wm + u * pitch; strip(p, J, x - tw, x + tw, h0, Math.min(h1, jtop(x + Math.sign(u) * tw) + 0.05), 0.05); };
    for (const u of [-2, -1, 0, 1, 2]) post(u, jh + 0.15, Math.abs(u) === 2 ? 8.2 : 99);
    for (const [h, w] of [[4.98, 0.24], [6.92, 0.24]]) girt(p, J, wm - 2 * pitch, wm + 2 * pitch, h, [], w, 0.07);
    girt(p, J, wm - reach(8.3), wm + reach(8.3), 8.24, [], 0.32, 0.08);
    girt(p, J, wm - reach(9.9), wm + reach(9.9), 9.87, [], 0.24, 0.07);
    if (p.near) {
      b.paint(CREAM);
      for (const [n, a] of rowsG) strip(p, J, wm - (n / 2) * pitch + 0.05, wm + (n / 2) * pitch - 0.05, a - 0.07, a + 0.01, 0.11);
      b.paint(GREY);
    }
    for (const s of [-1, 1]) {
      bow(p, J, wm + s * 2.05, jh + 0.1, wm + s * 2.95, jtop(wm + s * 2.95) - 0.1, s * 0.2, 0.24, 0.04);
      bow(p, J, wm + s * 0.12, 10.0, wm + s * 0.9, jtop(wm + s * 0.9) - 0.05, s * 0.14, 0.2, 0.04);
    }
    const K = B.face('S', WZ1 + 0.75, W0, W1);
    K.box(b, wm - 0.1, wm + 0.1, PEAK - 1.6, PEAK - 0.2, -0.15, 0.02);
    if (p.near) {
      barge(p, J, [[ja, jtop(ja)], [wm, jtop(wm)], [jc, jtop(jc)]], 0.2, 0.06);
      b.paint(dim(GREY, 0.88));
      barge(p, K, [[W0 - 0.3, wH(W0 - 0.3) - 0.22], [wm, PEAK - 0.22], [W1 + 0.3, wH(W1 + 0.3) - 0.22]], 0.06, 0.04);
    }
  }, 2);

  const WW = B.side(0, 'W');
  for (let j = 0; j < 6; j++) put(WW, 183.7 + j * 3.8, 1.8, hi[0], hi[1], 2, { grid: [2, 5], blinds: 0.3 });
  for (const z of [194.6, 202.4]) doors(WW, z);
  put(WW, 187.5, 1.8, lo[0], lo[1], 2, { grid: [2, 5] });
  for (const z of [193.2, 197.0, 200.8]) dormer(B, iw, 'W', W0 + 0.9, z, wH, shingle);
  terrace(B, iw);

  const WN = B.side(0, 'N'), EN = B.side(1, 'N');
  const side = (F: Side, c: number, w: number, y0: number, y1: number, n = 1) => win(B, F, c, w, y0, y1, casements(n, w, y1 - y0, { grid: [2, y1 - y0 > 1.4 ? 5 : 4], lit: 0.45, mullion: 0.07, depth: 0.07 }));
  for (const c of [wm - 2.2, wm + 2.2]) for (const [a, z] of [lo, hi]) side(WN, c, 0.8, a, z);
  side(WN, wm - 0.9, 0.7, 8.2, 9.4);
  side(EN, em + 1.6, 1.7, lo[0], lo[1], 2); side(EN, em - 1.5, 2.4, lo[0], lo[1], 3);
  side(EN, em + 1.6, 1.7, hi[0], hi[1], 2); side(EN, em - 1.8, 0.8, hi[0], hi[1]);
  side(EN, em, 1.4, 8.3, 9.5, 2);

  for (const [part, dir] of [[0, 'E'], [1, 'W']] as const) {
    const F = B.side(part, dir), [a, c] = F.span(F.t0, CZ), free = F.w.runs.find((r) => !r.own);
    if (free) F.w.runs = F.w.runs.flatMap((r) => {
      const u = Math.max(a, r.s0), v = Math.min(c, r.s1);
      if (!r.own || v - u < 0.01) return [r];
      return [{ ...r, s1: u }, { ...free, s0: u, s1: v, g0: r.g0, g1: r.g0 }, { ...r, s0: v }].filter((q) => q.s1 - q.s0 > 0.01);
    });
  }

  const CN = B.side(2, 'N');
  for (let j = 0; j < 4; j++) side(CN, E0 - 1.6 - j * 2.6, 1.7, hi[0] + 0.4, hi[1] + 0.4, 2);
  for (let j = 0; j < 3; j++) side(CN, E0 - 1.6 - j * 2.6, 1.7, lo[0] + 0.3, lo[1] + 0.3, 2);
  const RC = new Canopy(B, ic), RZ = CZ + 1.9, RH = CORE + 1.1;
  RC.face([W1, CORE, CZ - 0.25], [E0, CORE, CZ - 0.25], [E0 - 1.6, RH, RZ], [W1 + 1.6, RH, RZ]);
  RC.face([W1, CORE, CZ - 0.25], [W1 + 1.6, RH, RZ], [W1 + 1.6, CORE, RZ]);
  RC.face([E0, CORE, CZ - 0.25], [E0 - 1.6, RH, RZ], [E0 - 1.6, CORE, RZ]);
  RC.deck(W1, CZ, E0, MZ, CORE);
  RC.eave([W1, CORE, CZ - 0.25], [E0, CORE, CZ - 0.25], [0, 0, 0.25], GREY, 0.22);
  B.add(ic, (p) => {
    const b = p.b;
    b.paint(paint(0x6a6a68, SURF.metal)).faceTo([[W1 + 1.6, B.base + CORE, RZ], [E0 - 1.6, B.base + CORE, RZ], [E0 - 1.6, B.base + RH, RZ], [W1 + 1.6, B.base + RH, RZ]], 0, 0, 1);
    if (p.lod > 1) return;
    if (p.near) { b.paint(paint(0x4a4c50, SURF.membrane)); for (let z = 187; z < 197; z += 3.2) wbox(b, B.base, W1 + 0.2, E0 - 0.2, CORE, CORE + 0.02, z, z + 0.12); }
  }, 2);
  blind(B, CN, E0 - 1.6 - 7.8, 1.7, lo[0] + 0.3, lo[1] + 0.3, brick);
  blind(B, CN, E0 - 1.6 - 10.4, 0.9, lo[0] + 0.3, lo[1] + 0.3, brick);
  blind(B, CN, E0 - 1.6 - 10.4, 0.9, hi[0] + 0.4, hi[1] + 0.4, brick);
  B.kit((k, w) => {
    for (const x of [-506.5, -503.5]) P.condenser(k, x, 184.6, { y: CORE, width: 1.1, h: 0.9 });
    P.rooftopUnit(k, -505.6, 190.5, { y: CORE, width: 1.8, depth: 1.2, h: 1.0 });
    P.roofVent(k, -502, 193.5, { y: CORE });
    const n = w(CN);
    if (n) P.meter(n, CN.s(-507.5), 1.2, { kind: 'electric', count: 3, ground: B.gAt(CN, -507.5) });
  });

  loggia(B, il, iu, brick, shingle, timbered, doors);

  const TS = B.side(5, 'S'), TW = B.side(5, 'W');
  put(TS, -498.4, 1.5, 4.6, 6.3, 2);
  put(TS, -498.4, 0.8, 8.4, 9.9, 1);
  put(TW, 201.6, 0.8, 5.4, 6.8, 1);
  B.add(it, (p) => {
    if (p.lod < 2) wbox(p.b.paint(brick), B.base, E0 - 0.1, E0 + 0.1, -1, EAVE, TZ - 0.1, TZ - 0.008, 3);
    parapet(p.b, B.base, T0, E0, MZ, TZ, TOWER, brick);
    if (p.near) { p.b.paint(MOULD); strip(p, TS, T0, E0, 7.6, 7.8, 0.08); strip(p, TW, LZ1, TZ, 7.6, 7.8, 0.06); }
    stack(p.b, B.base, p.lod, T0 + 0.4, 199.6, brick, false);
    stack(p.b, B.base, p.lod, E0 - 0.9, 199.2, brick, true);
  }, 2);
  B.add(iw, (p) => chimney(p, W1 - 0.7, 189.5, 1.8, 1.0, 8, 14.4, brick, LIME, 3), 2);

  const ES = B.side(1, 'S'), EE = B.side(1, 'E');
  put(ES, em, 1.6, 8.05, 8.95, 2, { grid: [3, 3] });
  B.add(ie, (p) => { p.b.paint(MOULD); strip(p, ES, E0, E1, 6.9, 7.05, 0.05); });
  bay(B, ie, em, brick);
  put(EE, 200.4, 0.9, 5.3, 6.6, 1);
  put(EE, 201.6, 0.8, 2.4, 3.6, 1);
  for (let j = 0; j < 3; j++) side(EE, 184 + j * 4.2, 1.6, hi[0], hi[1], 2);
  for (let j = 0; j < 2; j++) side(EE, 184 + j * 4.2, 1.6, lo[0], lo[1], 2);
  for (const z of [189.5, 193.5, 197.5, 201.5]) dormer(B, ie, 'E', E1 - 0.9, z, eH, shingle);
  for (const z of [192.4, 195.4]) blind(B, EE, z, 1.3, lo[0], lo[1], brick);
  for (const z of [196.5, 203.4]) blind(B, EE, z, 1.3, hi[0], hi[1], brick);
  fit(B, WW, (w) => { for (const z of [WZ0 + 0.2, WZ1 - 0.2]) P.downspout(w, WW.s(z), { y0: B.gAt(WW, z), y1: wH(W0 - 0.3) - 0.1, out: 0.36, surf: GUTTER }); });
  fit(B, EE, (w) => { for (const z of [EZ0 + 0.2, EZ1 - 0.2]) P.downspout(w, EE.s(z), { y0: B.gAt(EE, z), y1: eH(E1 + 0.3) - 0.1, out: 0.36, surf: GUTTER }); });
  for (const [F, a, c] of [[WS, W0, W1], [ES, E0, E1]] as [Side, number, number][]) {
    ink(B, F.i, F.e, (g) => { const [s0, s1] = F.span(a, c); soldiers(g, brick, s0, s1, 0.5, 0.2, 0.02); }, 0);
  }

  for (const d0 of B.doors()) {
    noLamp(B, d0);
    const west = d0.i === iw, D = west || d0.o.main ? lift(B, d0, B.base + FL) : d0, F = D.f, hw = D.o.w / 2;
    if (west || d0.o.main) B.terraceAt(D);
    if (d0.o.main) {
      const rise = 0.7, oak = paint(0x6a4a32);
      const r = entry(B, D, {
        kind: 'glazed', reveal: LIME, frame: paint(0x4e3626), leaf: oak, rise, pointed: true, depth: 0.4, sill: LIME, steps: true, metal: BRASS,
        more: { layout: [{ h: 0.5, glass: [3, 4] }, { h: 0.18, cols: 2 }, { h: 0.32, cols: 2 }], handle: 'grip', kick: true, closer: true, stile: 0.13 },
      });
      ink(B, it, F.e, (g) => {
        surround(g, LIME, { s0: r.s0, s1: r.s1, y0: FL, spring: r.spring, rise, w: 0.18, bond: 0.09, th: 0.4, sunk: false });
        bracketLamp(g, F.s(D.c - hw - 0.58), FL + 2.1);
      });
      const lamp = D.c - hw - 0.58;
      B.add(it, (p) => Lights.wash(Lights.frame(p.k, F.e, B.base), F.s(lamp), FL + 2.1, 0.45, { intensity: 1.2, range: 2.6, back: 1 }), 0);
      B.light(it, F, lamp, FL + 2.0, 0.8, { intensity: 0.6, range: 5 });
      letters(B, it, F, '402', D.c + hw + 0.62, FL + 1.85, { face: 'serif', h: 0.14, color: 0x3a332c, on: brick });
      const g0 = B.gAt(F, D.c, 2.4);
      stair(B, it, F, D.c, 2.4, FL, g0, 1.3, CONCRETE, { fill: 'picket', ends: ['join', 'curl'], gap: 0.16 });
      fit(B, F, (w) => P.intercom(w, F.s(D.c + hw + 0.62), FL + 1.35, { buttons: 2 }));
    } else {
      entry(B, D, west ? { kind: 'french', reveal: brick, frame: CREAM, leaf: CREAM, depth: 0.22, steps: true, more: FRENCH } : { kind: 'steel', reveal: brick, depth: 0.25, more: { kick: true, closer: true, lights: [1, 1] } });
      if (west) heads.get(WW)!.push([D.c - hw, D.c + hw, D.head]);
      if (west && D.c < TERRACE) stair(B, iw, B.face('W', W0, D.c - 1.1, D.c + 1.1), D.c, 2.2, FL, B.gAt(F, D.c, 3.2), 1.1, CONCRETE, { surf: RAIL, fill: 'picket', ends: ['down', 'down'] });
      if (!west) fit(B, F, (w) => P.lantern(w, F.s(D.c + hw + 0.5), D.floor + 2.0));
    }
  }
  for (const [F, l] of heads) ink(B, F.i, F.e, (g) => { for (const [a, c, y] of l) { const [s0, s1] = F.span(a, c); soldiers(g, brick, s0 - 0.04, s1 + 0.04, y); } }, 0);
  monument(B, it);
}

function innerEave(B: Build, i: number, x: number, s: number, z1: number, H: (x: number) => number, th: number) {
  const R = B.m.detail![i].roof, Y = B.base, z0 = s > 0 ? LZ1 : TZ, xo = x + s * 0.3, h0 = Y + H(x), h1 = Y + H(xo);
  R.faces.push([[x, h0, z0], [xo, h1, z0], [xo, h1, z1], [x, h0, z1]]);
  B.add(i, (p) => {
    const b = p.b.paint(GREY);
    b.faceTo([[xo, h1, z0], [xo, h1, z1], [xo, h1 - th, z1], [xo, h1 - th, z0]], s, 0, 0);
    b.faceTo([[x, h0, z1], [xo, h1, z1], [xo, h1 - th, z1], [x, h0 - th, z1]], 0, 0, 1);
    if (p.near) b.faceTo([[x, h0 - th, z0], [xo, h1 - th, z0], [xo, h1 - th, z1], [x, h0 - th, z1]], 0, -1, 0);
  });
}

function parapet(b: MeshBuf, Y: number, x0: number, x1: number, z0: number, z1: number, h: number, brick: Surf) {
  const ring = (o: number, t: number, a: number, c: number) => {
    wbox(b, Y, x0 - o, x1 + o, a, c, z0 - o, z0 + t, 1); wbox(b, Y, x0 - o, x1 + o, a, c, z1 - t, z1 + o, 1);
    wbox(b, Y, x0 - o, x0 + t, a, c, z0 + t, z1 - t, 1); wbox(b, Y, x1 - t, x1 + o, a, c, z0 + t, z1 - t, 1);
  };
  b.paint(brick); ring(0.02, 0.3, h - 0.05, h + 0.4);
  b.paint(LIME); ring(0.07, 0.34, h + 0.4, h + 0.52);
}

function stack(b: MeshBuf, Y: number, lod: number, x: number, z: number, brick: Surf, big: boolean) {
  const w = big ? 1.5 : 0.9, top = big ? 15.2 : 14.4;
  b.paint(brick).box(x, Y + TOWER - 0.5, z, w, top - TOWER + 0.5, w);
  if (lod > 1) return;
  if (big) {
    for (let j = 0; j < (lod ? 1 : 4); j++) b.box(x, Y + top + j * 0.16, z, w + 0.12 + j * 0.12, lod ? 0.64 : 0.16, w + 0.12 + j * 0.12, 1, 0, 0);
    if (!lod) {
      for (const [i, j] of [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 1], [0, -1], [1, 0], [-1, 0]]) b.box(x + i * w / 2, Y + TOWER + 1.2, z + j * w / 2, 0.28, top - TOWER - 1.2, 0.28, 0.707, 0.707);
      b.box(x, Y + TOWER + 1.05, z, w + 0.3, 0.18, w + 0.3, 1, 0, 0);
    }
    b.paint(LIME).box(x, Y + top + 0.64, z, w + 0.56, 0.14, w + 0.56, 1, 0, 0);
  } else {
    b.paint(LIME).box(x, Y + top, z, w + 0.2, 0.15, w + 0.2, 1, 0, 0);
    b.paint(paint(0xb8a888, SURF.terracotta)).cyl(x, Y + top + 0.15, z, 0.3, 0.24, 1.3, lod ? 6 : 10);
    if (!lod) { b.cyl(x, Y + top + 1.3, z, 0.3, 0.32, 0.18, 10); b.cyl(x, Y + top + 0.15, z, 0.36, 0.34, 0.15, 10); }
  }
}

function dormer(B: Build, i: number, dir: 'E' | 'W', x: number, z: number, H: (x: number) => number, shingle: Surf) {
  const s = dir === 'W' ? 1 : -1, w = 0.52, foot = H(x) - 0.2, h = foot + 1.8, back = x + s * 1.4, hb = H(back), Y = B.base;
  const F = B.face(dir, x, z - w, z + w), trim = paint(0xc9c3b6), o = [z - 0.38, z + 0.38, foot + 0.34, h - 0.24];
  B.add(i, (p) => {
    const b = p.b.paint(trim);
    pierced(b, F, z - w, z + w, foot, () => h, [], p.near ? [o] : []);
    b.paint(shingle);
    for (const k of [-1, 1]) b.faceTo([[x, Y + foot, z + k * w], [back, Y + hb - 0.1, z + k * w], [back, Y + h, z + k * w], [x, Y + h, z + k * w]], 0, 0, k);
    const a = x - s * 0.12, r = x + s * 0.5, c = x + s * 1.9, e = Y + h, t = e + 0.45, q = w + 0.12;
    b.paint(shingle, FIN.slope);
    b.faceTo([[a, e, z - q], [a, e, z + q], [r, t, z]], -s, 1, 0);
    for (const k of [-1, 1]) b.faceTo([[a, e, z + k * q], [c, e, z + k * q], [c, t, z], [r, t, z]], 0, 1, k);
    if (p.lod > 1) return;
    b.paint(trim);
    if (!p.near) { F.quad(b, z - q, z + q, h - 0.12, h, 0.13); return; }
    F.box(b, z - q, z + q, h - 0.13, h + 0.01, 0, 0.13);
    for (const k of [-1, 1]) {
      const z0 = z + k * (q - 0.04), z1 = z + k * (q + 0.01);
      wbox(b, Y, Math.min(a, back), Math.max(a, back), h - 0.13, h + 0.01, Math.min(z0, z1), Math.max(z0, z1), 0);
      const c0 = z + k * (w - 0.02), c1 = z + k * (w + 0.02);
      wbox(b, Y, Math.min(x, x + s * 0.1), Math.max(x, x + s * 0.1), foot + 0.1, h - 0.13, Math.min(c0, c1), Math.max(c0, c1), 3);
    }
  }, 2);
  holeOn(B, i, F, z, 0.76, o[2], o[3], casements(1, 0.76, o[3] - o[2], { grid: [2, 3], depth: 0.05, reveal: WHITE, casing: 0.06, sill: 'slim', trim: WHITE }));
}

function terrace(B: Build, i: number) {
  const x0 = -520.8, za = TERRACE, zb = 203.6, Y = B.base, top = FL + 2.75;
  const brick = B.m.detail![i].style.wall, mid = (x0 + W0) / 2;
  B.both(i, brick, (b) => wbox(b, Y, x0, W0, FL - 2, FL - 0.12, za, zb, 3));
  B.both(i, CONCRETE, (b) => wbox(b, Y, x0 - 0.04, W0, FL - 0.12, FL - 0.01, za - 0.04, zb + 0.04, 0));
  const F = B.face('S', zb, x0, W0);
  const g0 = B.g(mid, zb + 1.8);
  stair(B, i, F, mid, 2, FL, g0, 0.32, CONCRETE, { surf: RAIL, fill: 'picket', ends: ['join', 'down'] });
  const runs: P3[][] = [[[W0, FL, za + 0.1], [x0 + 0.1, FL, za + 0.1], [x0 + 0.1, FL, zb - 0.1], [mid - 1, FL, zb - 0.1]], [[mid + 1, FL, zb - 0.1], [W0, FL, zb - 0.1]]];
  const posts = [za + 0.2, 192.6, 196.2, 199.8, zb - 0.2], lamps = [190.8, 194.4, 198.0, 201.6];
  B.block(i, (b) => { for (const r of runs) railBlock(b, Y, r); });
  for (const r of runs) guard(B, r, { h: 1.0, surf: RAIL, pitch: 3, gap: 0.16 }, i);
  yard(B, i, (h) => {
    R.diningSet(h, [mid - 0.7, FL, 192.6], { seat: 'bistro', table: 'bistro', chairs: 2, angle: 1.57 });
    R.diningSet(h, [mid - 0.7, FL, 196.8], { seat: 'bistro', table: 'bistro', chairs: 2, angle: 1.2 });
    R.seat(h, [W0 - 0.4, FL, 196.8], { kind: 'slat', width: 1.3, face: [-1, 0] });
  }, true, undefined, 0);
  const soffit = paint(0x9c9a92), W = B.face('W', W0, za, zb);
  B.add(i, (p) => {
    const b = p.b;
    wbox(b.paint(CANOPY), Y, x0 - 0.2, W0, top, top + 0.5, za - 0.2, zb + 0.2, 1);
    wbox(b.paint(soffit), Y, x0 - 0.2, W0, top - 0.01, top, za - 0.2, zb + 0.2, 2);
    if (p.near) {
      b.paint(paint(0x45484f, SURF.metal));
      const O = B.face('W', x0 - 0.2, za, zb);
      for (let z = za + 1.0; z < zb; z += 1.2) O.quad(b, z - 0.015, z + 0.015, top, top + 0.5, 0.01);
      wbox(b, Y, x0 - 0.23, W0, top + 0.48, top + 0.54, za - 0.23, zb + 0.23, 0);
      b.paint(dim(soffit, 0.82));
      for (let x = x0 + 0.1; x < W0 - 0.1; x += 0.4) b.faceTo([[x, Y + top - 0.02, za], [x + 0.05, Y + top - 0.02, za], [x + 0.05, Y + top - 0.02, zb], [x, Y + top - 0.02, zb]], 0, -1, 0);
      b.paint(paint(0x55585e, SURF.metal));
      for (const z of posts) wbox(b, Y, x0 + 0.1, W0, top - 0.16, top - 0.01, z - 0.06, z + 0.06, 2);
      wbox(b, Y, x0 + 0.14, x0 + 0.28, top - 0.2, top - 0.01, za, zb, 2);
      b.paint(dim(CONCRETE, 0.75));
      for (let z = za + 2.4; z < zb - 1; z += 2.4) b.faceTo([[x0, Y + FL - 0.004, z], [W0, Y + FL - 0.004, z], [W0, Y + FL - 0.004, z + 0.02], [x0, Y + FL - 0.004, z + 0.02]], 0, 1, 0);
    }
    b.paint(paint(0x8d9296, SURF.metal));
    for (const z of p.lod > 1 ? [posts[0], posts[2], posts[4]] : posts) b.cyl(x0 + 0.21, Y + FL, z, 0.05, 0.05, top - FL, p.near ? 8 : 4, false);
  }, 2);
  ink(B, i, W.e, (g) => {
    for (const z of lamps) {
      const s = W.s(z);
      g.use(paint(0x3a3c40, SURF.metal)).lathe(s, 1.8, [[0, top - 0.07], [0.17, top - 0.07], [0.17, top - 0.01]], 12);
      g.use(LAMP).lathe(s, 1.8, [[0, top - 0.1], [0.13, top - 0.075]], 12);
    }
  }, 0);
  B.add(i, (p) => { for (const z of lamps) Lights.downlight(p.k, W.p(z, top - 0.15, 1.8), { intensity: 1.4, range: 5, spread: 65 }); }, 0);
}

function loggia(B: Build, il: number, iu: number, brick: Surf, shingle: Surf, timbered: Win, doors: (F: Side, c: number, w?: number, h?: number) => void) {
  const Y = B.base, F = B.face('S', AZ, W1, T0), th = 0.45, n = 4, pitch = (T0 - W1) / n, w = 1.7, spring = FL + 1.4, rise = 0.98, sill = FL + 0.04;
  const cs = Array.from({ length: n }, (_, j) => W1 + pitch * (j + 0.5));
  const back = B.side(3, 'S'), up = B.side(4, 'S'), head = CEIL + 0.2;
  up.style((st) => { st.wall = STUCCO; });
  const prof: XZ[] = [[MZ, CORE + 0.2], [LZ0, TOP + 0.45], [LZ1, TOP]];
  roof(B, il, 1, prof.slice(0, 2), { edge: GREY, skip: ['S'] });
  roof(B, iu, 1, prof.slice(1), { edge: GREY, over: [0, 0.5], th: 0.25, gutter: GUTTER, skip: ['N'], gable: STUCCO });

  B.both(il, brick, (b) => wbox(b, Y, W1, T0, FL - 2, FL - 0.04, LZ0, AZ));
  B.add(il, (p) => wbox(p.b.paint(CONCRETE), Y, W1, T0, FL - 0.04, FL, LZ0, AZ - th, 0));
  B.block(il, (b) => { F.box(b, W1, T0, FL, head, -th, 0, 1); });
  for (const c of cs) doors(back, c, 1.5, 2.3);
  const tight = cs.map((c): XZ => [c - w / 2, c + w / 2]);
  const arches = cs.map((c): Arch => ({ s0: F.s(c - w / 2), s1: F.s(c + w / 2), y0: sill - 0.08, spring, rise, w: 0.22, bond: 0.1, th, sunk: true }));
  B.add(il, (p) => {
    const b = p.b.paint(brick);
    if (p.near) piercedArcade(b, F, W1, T0, FL - 0.04, head, arches, -th, 0, p.close);
    else arcade(b, F, W1, T0, FL - 0.04, head, tight, spring, rise, -th, 0, p.lod > 1 ? 4 : 6, true);
    wbox(b.paint(dim(STUCCO, 0.85)), Y, W1, T0, CEIL - 0.06, CEIL, LZ0, AZ - th, 2);
    if (p.near) { b.paint(dim(GREY, 0.8)); for (let j = 1; j < n; j++) { const x = W1 + pitch * j; wbox(b, Y, x - 0.1, x + 0.1, CEIL - 0.26, CEIL - 0.06, LZ0, AZ - th, 2); } }
    shed(p, 1, W1, T0, [[LZ1, CEIL + 0.8], [AZ + 0.2, CEIL + 0.3]], 0.12, shingle, GREY);
    if (p.near) wbox(b.paint(GUTTER), Y, W1, T0, CEIL + 0.16, CEIL + 0.28, AZ + 0.2, AZ + 0.32, 0);
    if (p.lod < 2) wbox(b.paint(brick), Y, W1, T0, CEIL + 0.1, CEIL + 0.2, LZ1, AZ - th, 0);
  }, 2);
  ink(B, il, F.e, (g) => {
    cs.forEach((c, j) => {
      const A = arches[j];
      surround(g, LIME, A);
      g.use(LIME, 0.98);
      if (g.hi) g.cheek([[-th - 0.01, sill - 0.1], [0.04, sill - 0.1], [0.04, sill - 0.04], [-0.2, sill + 0.01], [-th - 0.01, sill + 0.01]], A.s0 - 0.15, A.s1 + 0.15, 1, true);
      else g.front(A.s0, A.s1, sill - 0.07, sill, 0.03);
      pendant(g, F.s(c), CEIL - 0.06, -1.0, CEIL - 0.06 - (spring + 0.3));
    });
    soldiers(g, brick, 0, T0 - W1, 0.5, 0.2, 0.02);
  });
  for (const c of cs) guard(B, [[c - w / 2 + 0.02, sill, AZ - 0.22], [c + w / 2 - 0.02, sill, AZ - 0.22]], { h: 0.9, surf: RAIL, pitch: 3, gap: 0.17, ends: 'butt', foot: 0.05 }, il);
  B.add(il, (p) => {
    const f = Lights.frame(p.k, back.e, B.base);
    for (const c of cs) Lights.wash(f, back.s(c), spring + 0.1, 0.9, { intensity: 3.2, range: 2.1, back: 0.6 });
  }, 0);

  const bayW = 1.0, rows = [[5.65, 6.95], [8.35, 9.6]], tw = 0.09;
  const ucs = [W1 + 2, W1 + 5, W1 + 8];
  for (const c of ucs) for (const [a, z] of rows) win(B, up, c, 2 * bayW - 2 * tw, a, z, casements(2, 2 * bayW - 2 * tw, z - a, timbered));
  B.add(iu, (p) => {
    p.b.paint(GREY);
    for (let j = 0; j <= 10; j++) {
      const x = Math.min(T0 - tw, Math.max(W1 + tw, W1 + j * bayW)), mid = j === 2 || j === 5 || j === 8;
      if (mid) { if (p.near) strip(p, up, x - tw, x + tw, 7.1, 8.2, 0.05); continue; }
      strip(p, up, x - tw, x + tw, CEIL + 0.7, TOP, 0.05);
    }
    girt(p, up, W1, T0, 5.53, [], 0.24, 0.07);
    if (p.near) { p.b.paint(CREAM); for (const c of ucs) for (const [a] of rows) strip(p, up, c - bayW + 0.05, c + bayW - 0.05, a - 0.06, a + 0.01, 0.1); p.b.paint(GREY); }
    girt(p, up, W1, T0, 7.06, [], 0.22, 0.07);
    girt(p, up, W1, T0, 8.2, [], 0.3, 0.08);
    girt(p, up, W1, T0, 9.72, [], 0.24, 0.07);
  });
}

function bay(B: Build, i: number, c: number, brick: Surf) {
  const hw = 2.4, out = 1.3, top = 7.3, Y = B.base;
  const plan = (o: number): XZ[] => [[c - hw - o, EZ1], [c - hw + 0.9 - o * 0.5, EZ1 + out + o], [c + hw - 0.9 + o * 0.5, EZ1 + out + o], [c + hw + o, EZ1]];
  const ring = (q: XZ[], h: number) => q.map(([x, z]): P3 => [x, Y + h, z]);
  const sides = (b: MeshBuf, A: P3[], C: P3[]) => {
    for (let j = 0; j < 3; j++) b.faceTo([A[j], A[j + 1], C[j + 1], C[j]], -(A[j + 1][2] - A[j][2]), 0, A[j + 1][0] - A[j][0]);
  };
  const body = (b: MeshBuf) => sides(b, ring(plan(0), -1), ring(plan(0), top));
  const band = (p: Pen, o: number, h0: number, h1: number) => {
    const b = p.b, lo = ring(plan(o), h0), hi = ring(plan(o), h1);
    sides(b, lo, hi);
    if (p.near) { b.faceTo(hi, 0, 1, 0); b.faceTo(lo, 0, -1, 0); }
  };
  B.block(i, body);
  const F = B.face('S', EZ1 + out, c - 1.5, c + 1.5), q = plan(0), rows = [[1.75, 3.3], [5.0, 6.5]];
  const flanks = [edgeAB(q[0], q[1]), edgeAB(q[2], q[3])];
  for (const [a, z] of rows) {
    holeOn(B, i, F, c, 2.2, a, z, casements(3, 2.2, z - a, { reveal: brick, grid: [2, 5] }));
    for (const e of flanks) hole(B, i, e, { s0: e.len / 2 - 0.36, s1: e.len / 2 + 0.36, y0: a, y1: z }, casements(1, 0.72, z - a, { reveal: brick }));
  }
  for (const e of [F.e, ...flanks]) ink(B, i, e, (g) => { const hw2 = e === F.e ? 1.14 : 0.4; for (const [, z] of rows) soldiers(g, brick, e.len / 2 - hw2, e.len / 2 + hw2, z); }, 0);
  B.add(i, (p) => {
    p.b.paint(brick);
    pierced(p.b, F, c - 1.5, c + 1.5, -1, () => top, [], p.near ? rows.map(([a, z]) => [c - 1.1, c + 1.1, a, z]) : []);
    for (const e of flanks) flank(p.b, Y, e, top, p.near ? rows : []);
    slab(p, ring(plan(0.12), top + 0.12), 0.3, paint(0x5a5a58, SURF.membrane), MOULD);
    if (p.lod > 1) return;
    p.b.paint(MOULD); band(p, 0.07, 4.1, 4.3);
    if (p.near) { band(p, 0.06, top - 0.32, top - 0.18); p.b.paint(paint(0x7c7e80, SURF.metal)); band(p, 0.15, top + 0.08, top + 0.2); }
  }, 2);
}

function flank(b: MeshBuf, Y: number, e: Edge, top: number, rows: number[][]) {
  const a = e.len / 2 - 0.36, c = e.len / 2 + 0.36, put = (s0: number, s1: number, h0: number, h1: number) => b.wall(e, s0, s1, Y + h0, Y + h1, s0, Y + h0, 0);
  put(0, a, -1, top); put(c, e.len, -1, top);
  let h = -1;
  for (const [u, v] of rows) { put(a, c, h, u); h = v; }
  put(a, c, h, top);
}

function monument(B: Build, i: number) {
  const x0 = -507.6, x1 = -502.2, z = 220.2, g = -0.25, Y = B.base, F = B.face('S', z, x0, x1), top = g + 1.35, th = 0.4;
  const stone = paint(0xf2eee4, SURF.dressed), cap = dim(stone, 0.97);
  const arc = (cx: number, cz: number, r: number, a0: number, a1: number, n: number): XZ[] => Array.from({ length: n + 1 }, (_, j) => { const t = a0 + ((a1 - a0) * j) / n; return [cx + Math.cos(t) * r, cz + Math.sin(t) * r]; });
  const left = arc(x0, z - 1.0, 1.0, Math.PI * 0.85, Math.PI / 2, 5), right = arc(x1, z - 2.2, 2.2, Math.PI / 2, Math.PI * 0.2, 10);
  const path: XZ[] = [...left, ...right];
  const rear = 217.6, soil = top + 0.08;
  const inner: XZ[] = [...arc(x0, z - 1.0, 1.0 - th, Math.PI * 0.85, Math.PI / 2, 5), ...arc(x1, z - 2.2, 2.2 - th, Math.PI / 2, Math.PI * 0.2, 10)];
  const L = path[0], E = path[path.length - 1];
  const bed: XZ[] = [...inner, [E[0] - th, rear], [L[0] + th, rear]];
  const foot = g - 0.8;
  const P0 = x0 + 0.5, P1 = x0 + 4.6, Q0 = g + 0.18, Q1 = g + 0.92, rec = 0.05;
  B.block(i, (b) => { wbox(b, Y, L[0], E[0], foot, top, rear, z); });
  B.add(i, (p) => {
    const b = p.b, fine = p.near, Lf = p.lod ? [left[0], left[3], left[5]] : left, Rf = p.lod ? [right[0], right[3], right[7], right[10]] : right;
    const step = p.close ? 0.07 : 0.12, rise = p.close ? 0.09 : 0.14;
    const run: XZ[] = fine ? [...resample(left, step * 1.5), ...stations(x0, x1, step, [P0, P1]).slice(1).map((x): XZ => [x, z]), ...resample(right, step * 1.3).slice(1)] : [...Lf, [P0, z], [P1, z], ...Rf];
    const hs = fine ? [foot, ...stations(g - 0.1, top, rise, [Q0, Q1])] : [foot, Q0, Q1, top];
    const len = lengthOf(run), u0 = lengthOf(left), age = patina(stone.c, len, top - g, 3), calm = patina(stone.c, len, top - g, 3, 0.35, 0.7);
    const flat = shade(stone.c, 0.85);
    skin(b, Y, run, hs, stone, fine ? (u, h) => age(u, h - g) : () => flat, (x, zz, h) => zz > z - 0.001 && x > P0 && x < P1 && h > Q0 && h < Q1);
    const panel: XZ[] = (fine ? stations(P0, P1, step * 1.4) : [P0, P1]).map((x) => [x, z - rec]);
    skin(b, Y, panel, fine ? stations(Q0, Q1, rise) : [Q0, Q1], stone, fine ? (u, h) => calm(u0 + P0 - x0 + u, h - g) : () => flat);
    sweepPlan(b, Y, [...Lf, ...Rf], fine ? [[0, top - 0.02], [0.06, top + 0.03], [0.08, top + 0.09], [0.03, top + 0.15], [-th - 0.03, top + 0.15], [-th - 0.03, soil - 0.1]] : [[0.06, top - 0.02], [0.06, top + 0.15], [-th, top + 0.15]], cap);
    const back: XZ[][] = [[E, [E[0], rear - th]], [[E[0], rear - th], [L[0], rear - th]], [[L[0], rear - th], L]];
    for (const s of back) { sweepPlan(b, Y, s, [[0, foot], [0, top]], dim(stone, 0.95)); sweepPlan(b, Y, s, [[0, top], [0, top + 0.15], [-th, top + 0.15], [-th, soil - 0.1]], cap); }
    b.paint(paint(0x4a3a2c)).faceTo((fine ? bed : [bed[0], bed[5], bed[6], E, bed[17], bed[18]]).map(([x, zz]): P3 => [x, Y + soil - 0.02, zz]), 0, 1, 0);
  }, 2);
  ink(B, i, F.e, (q: Brush) => {
    const a = F.s(P0), c = F.s(P1);
    q.use(stone, 0.96);
    mould(q, [[a, Q0], [a, Q1], [c, Q1], [c, Q0]], q.hi ? [[-0.05, -rec], [-0.05, -rec + 0.01], [-0.035, -rec + 0.015], [-0.025, -0.015], [-0.005, 0], [0.01, 0.003], [0.02, 0]] : [[0, -rec], [0, 0.002]], true, 1, false);
    for (const x of [x0 + 1.4, x0 + 3.7]) {
      const y = B.gAt(F, x, 0.4);
      q.use(paint(0x2a2c2e, SURF.metal)).lathe(F.s(x), 0.4, [[0.09, y - 0.15], [0.09, y + 0.025], [0, y + 0.025]], 10);
      q.use(GLOW).lathe(F.s(x), 0.4, [[0.065, y + 0.03], [0, y + 0.03]], 10);
    }
  });
  letters(B, i, F, 'IRWIN ACADEMIC SERVICES', (P0 + P1) / 2, (Q0 + Q1) / 2 - 0.06, { face: 'light', h: 0.22, w: 3.5, track: 0.1, stretch: 0.85, color: 0x6a6966, depth: 0.015, gap: 0.012, o: -rec, on: stone, keep: 0.1 });
  B.add(i, (p) => {
    const f = Lights.frame(p.k, F.e, B.base);
    for (const x of [x0 + 1.4, x0 + 3.7]) Lights.wash(f, F.s(x), B.gAt(F, x, 0.4) - 0.55, 0.3, { shape: 'up', intensity: 1.1, range: 3.2, spread: 100 });
  }, 0);
}

const unloadMade = () => (built('osm:way/229692444', 6, make)) as Partial<UnloadSite>;
export default { id: 'osm:way/229692444',
  style: (...a: Parameters<NonNullable<UnloadSite['style']>>) => unloadMade().style!(...a),
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a), noPosters: true };
