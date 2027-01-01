
import { site as unloadSite, type KitSite as UnloadSite } from '../realism/mf-site-kit.ts';
import { outside, union } from '../carve.ts';
import * as K from '../realism/mf-parts.ts';
import { hash, type Brush, type P2 } from '../realism/mf-parts-core.ts';
import { railOn } from '../realism/mf-parts-rail.ts';
import { SURF, TRIM, type Door, type P3, type Surf, type XZ } from './_api.ts';
import { built, dim, dome, doorColors, flight, flightSolid, paint, type Pen, type Plan, type Side } from './_police-training-institute-kit.ts';

const EAVE = 10.6, FH = 3.2, BELT = 4.05, PARA = 0.55;
const UP = 5.0, UW = 1.15, UH = 1.75, LOW = 1.3, LH = 2.3;
const FRAME = 0x4a3e36;
const STONE = paint(0xe2d8c2, SURF.dressed), TILE = paint(0xa8604a, SURF.tile), RIDGE = paint(0x8e5440, SURF.terracotta), MULL = paint(FRAME, SURF.metal), SILLC = paint(0x9a8c78, SURF.dressed);
const WOOD = paint(0x5a4636), COPPER = paint(0x7fa894, SURF.copper), BRONZE = paint(0x5c4a44, SURF.metal), CAPG = paint(0xa8b0a4, SURF.metal);
const CONC = paint(0xa9a59b, SURF.concrete), IRON = paint(0x26272a, SURF.metal), ALU = paint(0xc4c6c8, SURF.metal), LEAD = paint(0x4a4c50, SURF.metal);
const LAMP = paint(0xffd29a, SURF.lamp), PLINTH = paint(0x8a5a48, SURF.brick), CHROME = paint(0xa8acae, SURF.metal);

function upper(F: Plan, S: Side, c: number, w = UW, r0 = 0, r1 = 2, o = {}) {
  return F.stack(S, c, w, UH, UP + r0 * FH, r1 - r0, FH, { cols: w > 0.8 ? 2 : 1, ...o });
}
function lower(F: Plan, S: Side, c: number, w = UW) {
  return F.stack(S, c, w, UH + 0.1, LOW + 0.2, 1, 2.6, { cols: w > 0.8 ? 2 : 1 });
}

function group(F: Plan, S: Side, c: number, w: number, n: number) {
  const g = F.stack(S, c, w, LH, LOW, 1, 2.7, { cols: n, rows: 1, trimBits: 0, recess: 0.18, frameW: 0.07 });
  const a = c - w / 2, b = c + w / 2, top = LOW + LH;
  S.draws.push((P) => {
    if (P.lod > 1) return;
    const z = P.seat(g), mid = LOW + LH * 0.55, f = z + 0.09;
    P.use(MULL);
    for (let i = 1; i < n; i++) { const x = a + (i * w) / n; P.box(x - 0.05, x + 0.05, LOW, top, z, f, 'btu'); }
    P.box(a, b, mid - 0.05, mid + 0.05, z, f - 0.015, 'blr');
    P.use(SILLC).box(a - 0.05, b + 0.05, LOW - 0.1, LOW, z, 0.05);
  });
}

function tudor(a: number, b: number, y: number, rise: number, n = 6): P2[] {
  const hw = (b - a) / 2, c = a + hw, out: P2[] = [];
  for (let i = 0; i <= n; i++) { const u = i / n; out.push([c - hw * (1 - u), y + rise * Math.pow(Math.sin((u * Math.PI) / 2), 0.55) * (0.75 + 0.25 * u)]); }
  for (let i = n - 1; i >= 0; i--) out.push([2 * c - out[i][0], out[i][1]]);
  return out;
}

function ornate(F: Plan, S: Side, c: number) {
  const w = 1.15, a = c - w / 2, b = c + w / 2, top = UP + UH;
  upper(F, S, c, w, 0, 1, { trimBits: TRIM.transom });
  S.draws.push((P) => {
    if (P.lod > 1) return;
    const t = 0.17, H = top + 0.3;
    P.use(STONE);
    P.box(a - t, a, UP, H, 0, 0.07, 'bu'); P.box(b, b + t, UP, H, 0, 0.07, 'bu'); P.box(a, b, top, H, 0, 0.07, 'blr');
    P.use(SILLC).box(a - t - 0.03, b + t + 0.03, UP - 0.08, UP, 0, 0.1);
    if (P.lod) return;
    const G = P.brush(STONE, 1.06);
    for (const x of [a - t / 2, b + t / 2]) {
      G.use(STONE, 1.06).cyl(x, 0.08, UP + 0.3, top - 0.05, 0.055, 10, 0.05, false);
      G.use(STONE, 0.62).block(x - t / 2 - 0.01, x + t / 2 + 0.01, UP + 0.12, UP + 0.28, 0, 0.15, 0.01);
      G.use(STONE, 0.95).block(x - t / 2, x + t / 2, UP, UP + 0.12, 0, 0.13, 0.01);
      G.block(x - t / 2 - 0.01, x + t / 2 + 0.01, top - 0.08, top + 0.04, 0, 0.15, 0.01);
      G.use(STONE, 0.7).disc(x, top + 0.17, 0.07, 0.1, 0.07, 10);
      G.use(STONE, 1.05).disc(x, top + 0.17, 0.1, 0.115, 0.035, 8);
    }
    G.use(STONE, 1.05).frameOn(tudor(a - 0.02, b + 0.02, top + 0.02, 0.13), [[0, 0.07], [0.02, 0.12], [0.06, 0.12], [0.08, 0.07]]);
    G.use(STONE, 0.72).run2(a - t - 0.03, b + t + 0.03, [[0, H - 0.04], [0.12, H - 0.01], [0.12, H + 0.04], [0, H + 0.06]]);
  });
}

function courses(F: Plan, S: Side, gaps: [number, number][] = [], low: [number, number][] = []) {
  const belt = outside(0, S.L, union(gaps)), foot = outside(0, S.L, union(low));
  S.draws.push((P) => {
    if (P.lod > 1) return;
    for (const [a, b] of belt) {
      const A = a < 0.01 ? -0.05 : a, B = b > S.L - 0.01 ? S.L + 0.05 : b;
      P.use(dim(F.brick, 0.92)).box(A, B, BELT, BELT + 0.14, 0, 0.04);
      if (P.lod === 0) P.use(dim(F.brick, 0.97)).box(A, B, BELT + 0.14, BELT + 0.32, 0, 0.015, 'bu');
    }
    for (const [a, b] of foot) P.use(PLINTH, 0, true).box(a < 0.01 ? -0.03 : a, b > S.L - 0.01 ? S.L + 0.03 : b, -1.2, 0.35, 0, 0.03, 'bu');
  });
}

function parapet(F: Plan, S: Side, a = 0, b = S.L) {
  S.draws.push((P) => {
    P.use(F.brick).box(a, b, EAVE, EAVE + PARA, -0.3, 0, 'tu');
    P.use(CAPG).box(a - 0.03, b + 0.03, EAVE + PARA, EAVE + PARA + 0.08, -0.34, 0.04, '');
  });
}

function skirt(F: Plan, S: Side, a: number, b: number, depth = 2.4, rise = 1.0, hip = 0) {
  const over = 0.45, k = rise / depth, lip = EAVE - over * k, top = EAVE + rise, A = a + hip, B = b - hip;
  S.draws.push((P) => {
    P.roof(TILE, [[a, lip, over], [b, lip, over], [B, top, -depth], [A, top, -depth]]);
    P.use(dim(F.brick, 0.85)).face([[A, EAVE, -depth], [B, EAVE, -depth], [B, top, -depth], [A, top, -depth]], [0, 0, -1]);
    for (const [x, X, d] of [[a, A, -1], [b, B, 1]]) {
      if (hip) {
        P.roof(TILE, [[x, lip, over], [x, lip, -depth], [X, top, -depth]]);
        P.use(dim(F.brick, 0.85)).face([[x, lip, -depth], [X, EAVE, -depth], [X, top, -depth]], [0, 0, -1]);
        if (P.lod < 2) P.use(WOOD).face([[x, lip - 0.14, over], [x, lip, over], [x, lip, -depth], [x, lip - 0.14, -depth]], [d, 0, 0]);
      } else {
        P.use(F.brick).face([[x, EAVE, 0], [x, EAVE, -depth], [x, top, -depth]], [d, 0, 0]);
        if (P.lod < 2) P.use(WOOD).face([[x, lip - 0.14, over], [x, lip, over], [x, EAVE, 0], [x, EAVE - 0.14, 0]], [d, 0, 0]);
      }
    }
    P.use(WOOD).front(a, b, lip - 0.14, lip, over);
    P.face([[a, lip - 0.14, over], [b, lip - 0.14, over], [b, EAVE - 0.14, 0], [a, EAVE - 0.14, 0]], [0, -1, 0]);
    if (P.lod > 1) return;
    P.use(RIDGE).box(A, B, top - 0.06, top + 0.08, -depth - 0.1, -depth + 0.12, 'u');
    if (P.lod > 0) return;
    P.use(BRONZE).box(a, b, lip - 0.16, lip - 0.03, over, over + 0.12, 'b');
    const G = P.brush(RIDGE);
    if (hip) { G.tube([[a, lip + 0.03, over], [A, top + 0.03, -depth]], 0.08, 6, false); G.tube([[b, lip + 0.03, over], [B, top + 0.03, -depth]], 0.08, 6, false); }
    G.use(WOOD, 0.85);
    for (let x = a + 0.3; x < b - 0.2; x += 0.6) G.bar([x, EAVE - 0.2, 0], [x, lip - 0.19, over - 0.03], 0.08, 0.12);
    if (P.close) {
      for (let x = a + 0.15, i = 0; x < b - 0.1; x += 0.28, i++) {
        const u = hip ? Math.min(1, Math.min(x - a, b - x) / hip) : 1;
        G.use(RIDGE, 1.05 + 0.2 * hash(i, a));
        G.bar([x, lip + 0.02, over], [x, lip + (top - lip) * u + 0.02, over - (depth + over) * u], 0.08, 0.05);
      }
    }
  });
}

function gable(F: Plan, S: Side, c: number, hw: number, rise: number, depth: number, o = 0.12, vent = true) {
  const k = rise / hw, apex = EAVE + rise, t = 0.3;
  S.draws.push((P) => {
    P.use(F.brick).slab([[c - hw, EAVE], [c + hw, EAVE], [c, apex]], o - t, o, true);
    for (const d of [-1, 1]) {
      const x = c + d * hw, r = apex - 0.2;
      P.roof(TILE, [[c, r, o - t], [x, EAVE, o - t], [x, EAVE, -depth], [c, r, -depth]]);
      P.use(RIDGE).slab([[c, apex - 0.06], [x + d * 0.06, EAVE - 0.06 - 0.06 * k], [x + d * 0.06, EAVE + 0.05 - 0.06 * k], [c, apex + 0.05]], o - t - 0.03, o + 0.05, true);
      if (P.lod < 2) P.box(Math.min(x - d * 0.2, x + d * 0.08), Math.max(x - d * 0.2, x + d * 0.08), EAVE - 0.1, EAVE + 0.18, o - t - 0.03, o + 0.06, '');
    }
    P.use(dim(F.brick, 0.85)).face([[c - hw, EAVE, -depth], [c + hw, EAVE, -depth], [c, apex - 0.2, -depth]], [0, 0, -1]);
    if (P.lod > 1) return;
    P.use(RIDGE).box(c - 0.1, c + 0.1, apex - 0.26, apex - 0.12, -depth, o - t, 'u');
    P.box(c - 0.09, c + 0.09, apex - 0.05, apex + 0.28, o - 0.24, o - 0.06, 'u');
    if (vent) {
      const y = EAVE + rise * 0.22;
      P.use(paint(0x2a2624)).front(c - 0.13, c + 0.13, y, y + 0.55, o + 0.01);
      if (P.lod === 0) {
        P.use(SILLC).box(c - 0.17, c + 0.17, y - 0.07, y, o, o + 0.05);
        if (P.close) { P.use(MULL); for (let i = 1; i < 6; i++) P.box(c - 0.13, c + 0.13, y + i * 0.09, y + i * 0.09 + 0.025, o, o + 0.025, 'blr'); }
      }
    }
  });
}

function gableBay(F: Plan, S: Side, c: number, hw: number, o: number) {
  const y0 = UP + FH - 0.6, a = c - hw, b = c + hw;
  F.proud(S, a, b, y0, EAVE, o, c, 1.35, UH, UP + FH, { cols: 2 });
  S.draws.push((P) => {
    if (P.lod > 1) return;
    P.use(dim(F.brick, 0.95)).box(a + 0.02, b - 0.02, y0 - 0.1, y0, 0, o * 0.66, 'bt');
    P.box(a + 0.05, b - 0.05, y0 - 0.2, y0 - 0.1, 0, o * 0.33, 'bt');
    if (P.lod) return;
    P.use(dim(F.brick, 0.92)).box(a - 0.02, b + 0.02, y0 + 0.22, y0 + 0.3, 0, o + 0.03);
    for (let i = 0; i <= 6; i++) { const x = a + 0.15 + ((b - a - 0.3) * i) / 6; P.use(dim(F.brick, 0.9)).box(x - 0.1, x + 0.1, y0 - 0.3, y0 - 0.1, 0, o * 0.5, 'bt'); }
  });
}

function downspout(F: Plan, S: Side, s: number, foot?: number) {
  const g = foot ?? F.ground(S, s), top = EAVE - 0.35;
  S.draws.push((P) => {
    if (P.lod > 1) return;
    const mid = Math.max(g, 4.2);
    P.use(COPPER).box(s - 0.05, s + 0.05, mid, top - 0.4, 0.05, 0.15, 'btu');
    P.use(BRONZE).box(s - 0.05, s + 0.05, g - 0.1, mid, 0.05, 0.15, 'btu');
    if (P.lod) return;
    const G = P.brush(COPPER);
    G.block(s - 0.14, s + 0.14, top - 0.45, top - 0.15, 0, 0.25, 0.01);
    G.bar([s, top - 0.2, 0.15], [s, top + 0.05, 0.5], 0.09);
    G.use(IRON);
    for (let y = g + 1.5; y < top - 1; y += 2.4) G.block(s - 0.065, s + 0.065, y, y + 0.04, 0, 0.165, 0);
  });
}

function carving(G: Brush, x: number, y: number, o: number, d: number) {
  const petals = G.close ? 8 : 5;
  const leafOf = (u: number, v: number, t: number, l: number, k: number) => {
    const cs = Math.cos(t) * d, sn = Math.sin(t), w = l * 0.3;
    const at = (r: number, q: number): P2 => [x + d * u + cs * r - sn * q, y + v + sn * r + cs * q];
    G.use(STONE, k).slab([at(0, 0), at(l * 0.45, -w), at(l, 0), at(l * 0.45, w)], o, o + 0.028);
  };
  G.use(STONE, 0.9).disc(x, y, o, o + 0.012, 0.12, 12);
  for (let i = 0; i < petals; i++) leafOf(0, 0, (i / petals) * 6.2832, 0.12, 1.02 + 0.06 * (i % 2));
  G.use(STONE, 1.08).disc(x, y, o + 0.025, o + 0.045, 0.035, 8);
  if (!G.close) return;
  const vine = (pts: P2[]) => G.use(STONE, 0.98).tube(pts.map(([u, v]): P3 => [x + d * u, y + v, o + 0.01]), 0.014, 5, false);
  const curl = (u: number, v: number, r: number, t0: number, s: number): P2[] => {
    const out: P2[] = [];
    for (let i = 0; i <= 9; i++) { const t = t0 + s * i * 0.65, q = r * (1 - i / 13); out.push([u + Math.cos(t) * q, v + Math.sin(t) * q]); }
    return out;
  };
  vine([[-0.1, 0.04], ...curl(-0.22, 0.09, 0.06, 0, 1)]);
  vine([[0.1, 0.05], ...curl(0.22, 0.1, 0.06, 3.14, -1)]);
  vine([[0.08, -0.08], ...curl(0.22, -0.13, 0.065, 2.6, -1)]);
  vine([[0.24, -0.2], ...curl(0.25, -0.32, 0.045, 1.57, 1)]);
  const sprays: [number, number, number][] = [[-0.12, 0.1, 2.2], [-0.3, 0.12, 2.6], [-0.15, -0.02, 3.6], [0.12, 0.13, 1.2], [0.27, 0.02, -0.3], [0.12, -0.1, -1.9], [0.29, -0.22, -1.2], [0.2, -0.24, -2.4], [0.0, 0.12, 1.57]];
  sprays.forEach(([u, v, t], i) => leafOf(u, v, t, 0.07, 0.97 + 0.08 * (i % 2)));
}

function portal(F: Plan, S: Side, o: Door) {
  const c = o.s, g = o.ground - F.Y, fl = g + o.rise;
  F.terrace(o);
  const colors = doorColors(o);
  const hw = o.w / 2, jamb = 0.42, D = 0.5, spring = fl + o.h - 0.15, crown = spring + 0.38, head = crown + 0.5;
  const L0 = c - 1.2, L1 = c + 1.3, land = 2.3, T = 0.32, wrap = 2;
  let foot = F.ground(S, c, land + 1.8);
  const n = Math.max(2, Math.round((fl - foot) / 0.16));
  foot = F.ground(S, c, land + n * T);
  const rEnd = 16.5, rW = 1.7, rFoot = F.ground(S, rEnd, rW / 2) + 0.02;
  const rampY = (s: number) => fl + ((rFoot - fl) * (s - L1)) / (rEnd - L1);
  S.solids.push((P) => {
    P.box(L0, L1, g - 0.6, fl, 0, land, 'b');
    flightSolid(P, L0, L1, land, fl, foot, n, T);
    P.face([[L1, fl, 0], [rEnd, rFoot, 0], [rEnd, rFoot, rW], [L1, fl, rW]], [0, 1, 0]);
    P.sheet([[L1, g - 0.6, rW], [rEnd, g - 0.6, rW], [rEnd, rFoot + 1, rW], [L1, fl + 1, rW]], [0, 0, 1]);
    const r = (fl - foot) / n, W = wrap * T, wEnd = land + wrap * T;
    P.face([[L0, fl, 0], [L0, fl, land], [L0 - W, fl - wrap * r, wEnd], [L0 - W, fl - wrap * r, 0]], [0, 1, 0]);
    P.face([[L0 - W, fl - wrap * r, wEnd], [L0, fl - wrap * r, wEnd], [L0, fl, land]], [0, 1, 0]);
    P.sheet([[L0 - W, g - 0.5, 0], [L0 - W, g - 0.5, wEnd], [L0 - W, fl - wrap * r, wEnd], [L0 - W, fl - wrap * r, 0]], [-1, 0, 0]);
    P.sheet([[L0 - W, g - 0.5, wEnd], [L0, g - 0.5, wEnd], [L0, fl - wrap * r, wEnd], [L0 - W, fl - wrap * r, wEnd]], [0, 0, 1]);
    P.box(c - hw - jamb, c - hw, fl, head, 0, D, ''); P.box(c + hw, c + hw + jamb, fl, head, 0, D, '');
  });
  S.parts.push((w) => K.intercom(w, c - hw - jamb - 0.3, fl + 1.3, { buttons: 2, over: true }));
  S.draws.push((P) => {
    const z = P.stripDoor(c, o.w, fl, o.h, colors);
    P.use(CONC).box(L0, L1, g - 0.8, fl + 0.005, 0, land, 'bu');
    flight(P, L0, L1, land, fl, foot, n, T, CONC);
    for (let i = 1; i <= wrap; i++) {
      const y = fl - (i * (fl - foot)) / n, x = L0 - i * T, e = land + i * T;
      P.use(dim(CONC, 0.93)).box(x, L0, g - 0.8, y - 0.035, 0, e, 'burt');
      P.use(dim(CONC, 1.05)).box(x - 0.02, L0, y - 0.04, y - 0.002, 0, e + 0.02, 'br');
    }
    P.use(CONC).face([[L1, fl, 0], [rEnd, rFoot, 0], [rEnd, rFoot, rW], [L1, fl, rW]], [0, 1, 0]);
    P.use(dim(CONC, 0.88)).face([[L1, g - 0.8, rW], [rEnd, g - 0.8, rW], [rEnd, rFoot + 0.1, rW], [L1, fl + 0.1, rW]]);
    if (P.lod < 2) {
      P.use(CONC).face([[L1, fl + 0.1, rW - 0.1], [rEnd, rFoot + 0.1, rW - 0.1], [rEnd, rFoot + 0.1, rW], [L1, fl + 0.1, rW]], [0, 1, 0]);
      P.face([[L1, fl, rW - 0.1], [rEnd, rFoot, rW - 0.1], [rEnd, rFoot + 0.1, rW - 0.1], [L1, fl + 0.1, rW - 0.1]], [0, 0, -1]);
    }
    const a = c - hw, b = c + hw, A = a - jamb, B = b + jamb;
    P.use(STONE);
    P.box(A, a, fl, head, 0, D, 'btu'); P.box(b, B, fl, head, 0, D, 'btu');
    const arch = tudor(a, b, spring, crown - spring, P.lod ? 2 : 6);
    for (let i = 0; i + 1 < arch.length; i++) {
      const [x0, y0] = arch[i], [x1, y1] = arch[i + 1];
      P.face([[x0, y0, D], [x1, y1, D], [x1, head, D], [x0, head, D]]);
      P.face([[x0, y0, 0], [x1, y1, 0], [x1, y1, D], [x0, y0, D]], [0, -1, 0]);
    }
    P.use(LEAD).face([[A - 0.05, head + 0.3, 0], [B + 0.05, head + 0.3, 0], [B + 0.05, head, D + 0.06], [A - 0.05, head, D + 0.06]], [0, 1, 0.5]);
    for (const [x, d] of [[A - 0.05, -1], [B + 0.05, 1]]) P.face([[x, head, 0], [x, head, D + 0.06], [x, head + 0.3, 0]], [d, 0, 0]);
    P.use(STONE).flat(A - 0.05, B + 0.05, head, 0, D + 0.06, -1);
    P.use(paint(0x3a3a3a, SURF.metal)).front(a, b, fl, crown, z);
    if (P.lod > 1) return;
    P.light(c, crown - 0.4, 0.9, 1.1, 7);
    P.pane(c - 0.15, c + 0.15, fl + 1.25, fl + 1.95, z + 0.01, 0x2e2c2a, 0.8);
    const G = P.brush(IRON);
    const end = land + (n - 1) * T - 0.1, low = foot + (fl - foot) / n;
    for (const x of [L0 + 0.1, L1 - 0.08]) railOn(G, [[x, fl, x < c ? land - 0.5 : rW + 0.1], [x, fl, land], [x, low, end]], { kind: 'pipe', h: 0.92, surf: IRON, pitch: 1.5 }, IRON);
    railOn(G, [[L1, fl + 0.1, rW - 0.05], [rEnd - 0.2, rampY(rEnd - 0.2) + 0.1, rW - 0.05]], { kind: 'pipe', h: 0.9, surf: IRON, pitch: 2.2 }, IRON);
    P.use(paint(0xe4e2dc)).box(A - 0.62, A - 0.14, fl + 1.65, fl + 2.05, 0, 0.025);
    P.text('NOTICE', A - 0.38, fl + 1.85, 0.025, 0.44, 0.36, 0x1e2a44, 0xe4e2dc, { lines: ['POLICE TRAINING', 'INSTITUTE', 'Visitors check in', 'at this entrance'] });
    if (P.lod) return;
    P.use(dim(CONC, 0.6));
    for (let x = L1 + 2.4; x < rEnd - 1; x += 2.4) P.front(x - 0.008, x + 0.008, g - 0.3, rampY(x) + 0.1, rW + 0.004);
    P.use(dim(CONC, 0.98)).face([[L1, fl - 0.02, rW + 0.02], [rEnd, rFoot - 0.02, rW + 0.02], [rEnd, rFoot + 0.1, rW + 0.02], [L1, fl + 0.1, rW + 0.02]]);
    P.use(CONC).face([[L1, fl + 0.1, rW], [rEnd, rFoot + 0.1, rW], [rEnd, rFoot + 0.1, rW + 0.02], [L1, fl + 0.1, rW + 0.02]], [0, 1, 0]);
    G.use(STONE, 0.95).frameOn([[a, fl], ...arch, [b, fl]], [[-0.001, D - 0.15], [0.02, D - 0.08], [0.06, D - 0.06], [0.08, D + 0.03], [0.14, D + 0.03], [0.17, D]]);
    G.use(STONE, 1.04).wrap(A, B, D, [[0, head - 0.12], [0.05, head - 0.08], [0.06, head]]);
    G.use(STONE, 0.9).frameOn([[A + 0.1, fl + 0.3], [A + 0.1, head - 0.16], [B - 0.1, head - 0.16], [B - 0.1, fl + 0.3]], [[0, D], [0.02, D + 0.04], [0.06, D + 0.04], [0.08, D]]);
    for (const x of [A, b]) G.use(STONE, 0.9).block(x - 0.02, x + jamb + 0.02, fl, fl + 0.3, 0, D + 0.03, 0.01);
    G.use(STONE, 1.05).slab([[c - 0.1, crown + 0.31], [c + 0.1, crown + 0.31], [c + 0.085, crown + 0.2], [c, crown + 0.14], [c - 0.085, crown + 0.2]], D, D + 0.045);
    for (const d of [-1, 1]) carving(G, c + d * 0.55, crown + 0.13, D, d);
    G.use(LEAD, 1.2);
    for (let x = A + 0.2; x < B; x += 0.4) G.bar([x, head + 0.31, 0.02], [x, head + 0.01, D + 0.06], 0.025);
    G.use(paint(0x55565a, SURF.metal)).frameOn([[c - 0.15, fl + 1.25], [c - 0.15, fl + 1.95], [c + 0.15, fl + 1.95], [c + 0.15, fl + 1.25]], [[0, z + 0.01], [0, z + 0.03], [0.04, z + 0.03], [0.04, z]], true);
    G.use(CHROME).block(a + 0.1, b - 0.1, fl + 0.98, fl + 1.04, z, z + 0.07, 0.005);
    G.block(a + 0.05, b - 0.05, fl + 0.03, fl + 0.28, z, z + 0.01, 0);
    dome(G, c, 0.25, crown - 0.02, 0.1, IRON, LAMP);
  });
}

function flagpole(F: Plan, S: Side, s: number, o: number) {
  const g = F.ground(S, s, o), H = 12.5;
  S.solids.push((P) => P.box(s - 0.1, s + 0.1, g - 0.3, g + 3, o - 0.1, o + 0.1, ''));
  S.draws.push((P) => {
    const [x, y, z] = P.p(s, g, o);
    P.b.paint(ALU).cyl(x, y - 0.3, z, 0.09, 0.045, H + 0.3, P.lod ? 4 : 10);
    if (P.lod > 1) return;
    P.b.paint(CONC).cyl(x, y - 0.3, z, 0.3, 0.28, 0.42, 10);
    P.b.paint(paint(0xc8a040, SURF.metal)).cyl(x, y + H, z, 0.08, 0.08, 0.14, 8);
    const fw = 2.3, fh = 1.3, top = g + H - 0.2, N = P.lod ? 2 : P.close ? 14 : 8;
    const at = (u: number, v: number): P3 => {
      const fold = Math.sin(u * 11 + v * 1.5);
      return [s + 0.06 + u * fw * (0.7 + 0.12 * (1 - v)) + 0.05 * fold * u, top - v * fh * (1 - 0.15 * u) - Math.pow(u, 1.4) * 0.9, o + (0.04 + 0.16 * u) * fold];
    };
    const patch = (u0: number, u1: number, v0: number, v1: number, f: Surf, lift = 0) => {
      P.use(f);
      for (let i = 0; i < N; i++) {
        const p = Math.max(u0, i / N), q = Math.min(u1, (i + 1) / N);
        if (q - p <= 1e-3) continue;
        const Q = [at(p, v0), at(q, v0), at(q, v1), at(p, v1)];
        if (!lift) { P.sheet(Q, [0, 0, 1]); continue; }
        for (const d of [-1, 1]) P.face(Q.map(([x, y, z]): P3 => [x, y, z + d * lift]), [0, 0, d]);
      }
    };
    const red = paint(0xa82a36), white = paint(0xe6e4de), blue = paint(0x2c3462);
    patch(0, 0.4, 0, 7 / 13, blue);
    if (P.lod) { patch(0.4, 1, 0, 7 / 13, red); patch(0, 1, 7 / 13, 1, paint(0xc89090)); return; }
    for (let i = 0; i < 13; i++) patch(i < 7 ? 0.4 : 0, 1, i / 13, (i + 1) / 13, i % 2 ? white : red);
    if (P.close) for (let r = 0; r < 5; r++) for (let i = 0; i < 6; i++) { const u = 0.035 + i * 0.064, v = 0.05 + r * 0.1; patch(u - 0.009, u + 0.009, v - 0.016, v + 0.016, white, 0.012); }
    const G = P.brush(paint(0xd8d4c8));
    G.bar([s + 0.1, g + 1.5, o], [s + 0.06, top, o], 0.012);
    G.use(ALU).block(s + 0.07, s + 0.12, g + 1.35, g + 1.6, o - 0.015, o + 0.015, 0);
  });
}

function campusSign(F: Plan, S: Side, s: number, o: number) {
  const g = F.ground(S, s, o), W = 0.85, y0 = g + 0.6, y1 = y0 + 1.35;
  const Q0: XZ = [s, o - 1], Q1: XZ = [s, o + 1];
  S.solids.push((P) => P.box(s - 0.06, s + 0.06, g - 0.3, y1, o - W, o + W, ''));
  S.draws.push((P) => {
    if (P.lod > 1) return;
    const body = paint(0x2c2826), frame = paint(0x34302e, SURF.metal), blue = 0x24409a, band = y1 - 0.36;
    for (const Q of [P.turn(Q0, Q1), P.turn(Q1, Q0)]) {
      const c = 1, a = c - W + 0.05, b = c + W - 0.05;
      Q.use(body).box(c - W, c + W, y0, y1, 0, 0.02, 'b');
      if (Q.e.nx * P.e.tx + Q.e.nz * P.e.tz < 0) for (const d of [-1, 1]) Q.use(frame).box(c + d * W - 0.05, c + d * W + 0.05, g - 0.4, y1 + 0.02, -0.06, 0.06, 'u');
      Q.use(frame);
      for (const [y, h] of [[y0, 0.07], [band - 0.05, 0.05], [y1 - 0.07, 0.09]]) Q.box(a, b, y, y + h, 0, 0.055, 'blr');
      Q.use(paint(blue)).front(a, b, band, y1 - 0.07, 0.03);
      Q.text('UNIVERSITY OF ILLINOIS', c, (band + y1 - 0.07) / 2, 0.03, 1.12, 0.17, 0xffffff, blue, { serif: true, bare: true });
      for (const d of [-1, 1]) {
        const x = c + d * 0.67, m = (band + y1 - 0.07) / 2;
        Q.use(paint(0xe84a27)).front(x - 0.075, x + 0.075, m - 0.1, m + 0.1, 0.036);
        Q.use(paint(0xf4f4f4));
        Q.front(x - 0.018, x + 0.018, m - 0.075, m + 0.075, 0.042);
        Q.front(x - 0.042, x + 0.042, m + 0.055, m + 0.075, 0.043); Q.front(x - 0.042, x + 0.042, m - 0.075, m - 0.055, 0.043);
      }
      Q.text('POLICE TRAINING', c, y0 + 0.6, 0.02, 1.2, 0.4, 0xf0f0f0, body.c, { serif: true, bare: true, lines: ['POLICE TRAINING', 'INSTITUTE'] });
      Q.text('1004 S. Fourth Street', c, y0 + 0.2, 0.02, 0.7, 0.09, 0xf0f0f0, body.c, { bare: true });
    }
  });
}

function rearDoor(F: Plan, S: Side, o: Door) {
  const c = o.s, fl = o.ground + o.rise - F.Y;
  S.parts.push((w) => {
    K.canopy(w, c - 1.4, c + 1.4, fl + o.h + 0.35, { kind: 'metal', depth: 1.2, surf: BRONZE, rods: true, lights: true, over: true });
    K.intercom(w, c + o.w / 2 + 0.45, fl + 1.3, { buttons: 2, over: true });
  });
  S.draws.push((P) => { if (P.lod < 2) P.light(c, fl + o.h, 1.0, 1.1, 7); });
}

function lay(F: Plan) {
  F.look = { frame: FRAME, trim: SILLC.c, cut: 1, recess: 0.16, frameW: 0.06, cols: 2, rows: 1, trimBits: TRIM.sill | TRIM.transom };
  const W = F.side(0, -1, 0), S = F.side(0, 0, 1), E = F.side(0, 1, 0);
  const N1 = F.side(0, 0, -1, [-509, 109.3]), N2 = F.side(0, 0, -1, [-499.7, 112.1]), N3 = F.side(0, 0, -1, [-488, 114.2]);
  const E1 = F.side(0, 1, 0, [-501.6, 110.7]), E2 = F.side(0, 1, 0, [-497.8, 113]);
  const door = F.m.doors?.find((o) => o.main && o.wall === W.w), rear = F.m.doors?.find((o) => !o.main && o.wall === E.w);
  const c = door?.s ?? 2;

  const g1 = 5.9, g2 = 18.1, hw = 1.9, out = 0.18;
  ornate(F, W, c); upper(F, W, c, UW, 1, 2);
  upper(F, W, g1, 1.3, 0, 1); group(F, W, g1, 2.1, 3);
  for (const x of [10.0, 14.0]) { upper(F, W, x); group(F, W, x, 2.7, 4); }
  upper(F, W, g2, 1.3, 0, 1); group(F, W, g2, 2.7, 4);
  if (door) portal(F, W, door);
  courses(F, W);
  parapet(F, W, 0, g1 - hw);
  skirt(F, W, g1 + hw, g2 - hw, 2.6, 1.15, 1.6);
  gable(F, W, g1, hw, 1.5, 3.4, out); gable(F, W, g2, hw, 1.5, 4.2, out);
  gableBay(F, W, g1, hw, out); gableBay(F, W, g2, hw, out);
  downspout(F, W, g1 + hw + 0.2, 0.3); downspout(F, W, g2 - hw - 0.2, -0.2);
  flagpole(F, W, 4.9, 3.4);
  campusSign(F, W, 6.0, 5.8);

  const n = (x: number) => F.s(N1, x);
  upper(F, N1, n(-513.8));
  upper(F, N1, n(-508.2)); group(F, N1, n(-508.2), 2.0, 3);
  [-506.0, -504.4, -502.8].forEach((x, i) => {
    const slit = { cols: 1, trimBits: TRIM.sill };
    F.stack(N1, n(x), 0.6, 1.2, UP - 0.3 + i * 0.45, 1, 1.5, slit);
    F.stack(N1, n(x), 0.6, 1.1, LOW + 0.2 + i * 0.5, 1, 1.4, slit);
  });
  parapet(F, N1, n(-509.8), N1.L); skirt(F, N1, 0, n(-509.8), 2.2, 0.9);
  courses(F, N1);
  downspout(F, N1, n(-509.5)); downspout(F, N1, 0.4);

  for (const Q of [E1, E2]) { parapet(F, Q); courses(F, Q); }
  upper(F, N2, N2.L / 2); lower(F, N2, N2.L / 2); parapet(F, N2); courses(F, N2);
  for (let i = 0; i < 5; i++) { const x = 2 + i * 4; upper(F, N3, x); lower(F, N3, x); }
  parapet(F, N3); courses(F, N3);
  N3.parts.push((w) => { K.sconce(w, 8, 3.6, { kind: 'box', size: 1.3 }); K.meter(w, 16, 1.5, { kind: 'gas', ground: F.ground(N3, 16) }); });

  const rc = rear?.s ?? 6.7;
  for (const x of [2.6, rc, 11.6]) { upper(F, E, x); if (x !== rc) lower(F, E, x); }
  if (rear) rearDoor(F, E, rear);
  parapet(F, E); courses(F, E, [], [[rc - 1.1, rc + 1.1]]);

  const sEnd = 28;
  for (let i = 0; i < 9; i++) { const x = 2.4 + i * 4.2; upper(F, S, x); lower(F, S, x); }
  skirt(F, S, 0, sEnd, 2.4, 1.0); parapet(F, S, sEnd, S.L); courses(F, S);
  gable(F, S, 25.5, 1.6, 1.4, 3.0, 0.1, false);
  downspout(F, S, 8.7); downspout(F, S, 21.3);

  for (const [x, z, kind] of [[-506, 116.5, 'mushroom'], [-503, 117.5, 'stack'], [-502.2, 118.2, 'stack'], [-504, 118.6, 'stack'], [-497, 119, 'mushroom']] as const) F.parts.push((k) => K.roofVent(k, x, z, { kind, y: EAVE }));
  F.parts.push((k) => { K.condenser(k, -502.5, 120, { y: EAVE }); K.condenser(k, -501.2, 120, { y: EAVE }); });
  S.draws.push((P) => {
    if (P.lod > 0) return;
    const G = P.brush(ALU), x = 15, o = -9.5;
    G.use(IRON).bar([x, EAVE, o], [x, EAVE + 1.2, o], 0.08);
    G.use(paint(0x9a9c9e)).disc(x, EAVE + 1.4, o, o + 0.08, 0.55, 14);
    G.disc(x, EAVE + 1.4, o - 0.1, o, 0.3, 10);
    G.use(IRON).bar([x, EAVE + 0.95, o + 0.08], [x, EAVE + 1.35, o + 0.6], 0.03);
  });
}

const unloadMade = () => (built('osm:way/275865025', (m) => m.masses.length === 1, lay)) as Partial<UnloadSite>;
export default unloadSite({
  id: 'osm:way/275865025',
  arrange: (...a: Parameters<NonNullable<UnloadSite['arrange']>>) => unloadMade().arrange!(...a),
  draw: (...a: Parameters<NonNullable<UnloadSite['draw']>>) => unloadMade().draw!(...a),
  collide: (...a: Parameters<NonNullable<UnloadSite['collide']>>) => unloadMade().collide!(...a),
  build: (...a: Parameters<NonNullable<UnloadSite['build']>>) => unloadMade().build!(...a),
});
