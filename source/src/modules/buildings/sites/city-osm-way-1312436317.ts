import { SURF, at, edgeAB, pt2, shade, type Edge, type MassSite, type P3, type Site, type Surf } from './_api.ts';
import * as Kit from './_city-0-kit.ts';

const O: [number, number] = [593.5, -1241.6], T: [number, number] = [0, -1];
const WALK = 8.84, SEEN: boolean = false;
const TRIM: Surf = { s: SURF.plain, c: 0xe3dccb };
const SOFFIT: Surf = { s: SURF.plain, c: shade(0xe3dccb, 0.95) };
const GROOVE: Surf = { s: SURF.plain, c: shade(0xe3dccb, 0.82) };
const DECK: Surf = { s: SURF.concrete, c: 0xb8b3aa };
const PAVING: Surf = { s: SURF.concrete, c: 0xb3aea5 };
const JOINT: Surf = { s: SURF.concrete, c: 0x8d8982 };
const VENT: Surf = { s: SURF.louver, c: 0xcfc8b8 };
const CAP: Surf = { s: SURF.concrete, c: 0xc9c3b8 };
const BOARDS: Surf = { s: SURF.plain, c: 0x8f877c };
const MULCH: Surf = { s: SURF.gravel, c: 0x5a4636 };
const IRON: Surf = { s: SURF.metal, c: 0x2c2d2f };
const WICKER: Surf = { s: SURF.plain, c: 0xa8835a };
const CUSHION: Surf = { s: SURF.plain, c: 0xd9d2c3 };
const UNIT: Surf = { s: SURF.plain, c: 0xa3a5a2 };
const GRILLE: Surf = { s: SURF.louver, c: 0x8a8c8a };
const STACK: Surf = { s: SURF.plain, c: 0x2e2c2a };

const C = 6, P = 2.3, D = 11.6, WD = 12.6, E = 11.6;
const H1 = 6.2, H2 = 9.2, FLOOR = 3.07, SP = 3.7, WING_DOOR = 7.4;
const IN = SP / 2, OUT = SP * 1.5, PIER = 0.23;

interface Ctx { k: MassSite; e: Edge; y: number; lod: number; solid: boolean; wall: Surf; roof: Surf; brick: Surf }
type L3 = [number, number, number];

const pt = (c: Ctx, u: number, y: number, v: number): P3 => at(c.e, u, c.y + y, v);
function box(c: Ctx, s: Surf, u0: number, u1: number, y0: number, y1: number, v0: number, v1: number, open = 0) {
  c.k.m.paint(s).ebox(c.e, Math.min(u0, u1), Math.max(u0, u1), c.y + y0, c.y + y1, Math.min(v0, v1), Math.max(v0, v1), open);
}
const post4 = (c: Ctx, s: Surf, u: number, v: number, r: number, y0: number, y1: number, open = 3) => box(c, s, u - r, u + r, y0, y1, v - r, v + r, open);
function face(c: Ctx, s: Surf, p: L3[], du: number, dy: number, dv: number) {
  const e = c.e;
  c.k.m.paint(s).faceTo(p.map(([u, y, v]) => pt(c, u, y, v)), e.tx * du + e.nx * dv, dy, e.tz * du + e.nz * dv);
}
const front = (c: Ctx, s: Surf, u0: number, u1: number, y0: number, y1: number, v: number) =>
  face(c, s, [[u0, y0, v], [u1, y0, v], [u1, y1, v], [u0, y1, v]], 0, 0, 1);
const level = (c: Ctx, s: Surf, u0: number, u1: number, v0: number, v1: number, y: number, up = 1) =>
  face(c, s, [[u0, y, v1], [u1, y, v1], [u1, y, v0], [u0, y, v0]], 0, up, 0);
const side = (c: Ctx, s: Surf, u: number, v0: number, v1: number, y0: number, y1: number, d: number) =>
  face(c, s, [[u, y0, v0], [u, y0, v1], [u, y1, v1], [u, y1, v0]], d, 0, 0);
const beam = (c: Ctx, s: Surf, a: L3, b: L3, w: number) => c.k.m.paint(s).beam(pt(c, ...a), pt(c, ...b), w);
const ground = (c: Ctx, u: number, v: number) => c.k.groundY(...pt2(c.e, u, v)) - c.y;
const near = (c: Ctx) => !c.solid && c.lod === 0;
const close = (c: Ctx) => near(c) && c.k.close;

function deckTop(c: Ctx, u: number) {
  const d = c.k.model.doors?.find((q) => {
    const [x, z] = pt2(q.wall.e, q.s), [ox, oz] = pt2(c.e, u, -P);
    return Math.hypot(x - ox, z - oz) < 1.5;
  });
  const y = d ? d.ground + d.rise - c.y - 0.01 : 0.15;
  return Math.max(0.1, Math.min(0.6, y));
}
function deck(c: Ctx, u0: number, u1: number, v0: number, v1: number, top: number, door: number, hw: number) {
  if (c.lod === 2) { level(c, DECK, u0, u1, v0, v1, top); return; }
  const foot = Math.min(ground(c, u0, v1), ground(c, u1, v1), 0) - 0.6;
  if (c.solid || c.lod) box(c, DECK, u0, u1, foot, top, v0, v1, 1);
  else {
    box(c, c.brick, u0 + 0.02, u1 - 0.02, foot, top - 0.1, v0, v1 - 0.02, 3);
    box(c, DECK, u0, u1, top - 0.1, top, v0, v1, 1);
  }
  const g = ground(c, door, v1 + 0.3);
  if (top - g > 0.24) box(c, DECK, door - hw, door + hw, foot, (top + g) / 2 + 0.04, v1, v1 + 0.34, 1);
}

function rail(c: Ctx, u0: number, v0: number, u1: number, v1: number, y: number) {
  if (c.lod === 2 || c.solid) return;
  const along = Math.abs(u1 - u0) > Math.abs(v1 - v0), L = Math.hypot(u1 - u0, v1 - v0);
  const bar = (a: number, b: number, y0: number, y1: number, w: number, open: number) => {
    const A = a / L, B = b / L, ua = u0 + (u1 - u0) * A, ub = u0 + (u1 - u0) * B, va = v0 + (v1 - v0) * A, vb = v0 + (v1 - v0) * B;
    if (along) box(c, TRIM, ua, ub, y0, y1, va - w, va + w, open);
    else box(c, TRIM, ua - w, ua + w, y0, y1, va, vb, open);
  };
  bar(0, L, y + 0.97, y + 1.03, 0.07, c.lod ? 3 : 0);
  if (c.lod === 0) {
    bar(0, L, y + 0.89, y + 0.97, 0.035, 2);
    bar(0, L, y + 0.1, y + 0.18, 0.035, 1);
    if (L > 3) bar(L / 2 - 0.06, L / 2 + 0.06, y, y + 1.08, 0.06, 1);
  }
  const n = Math.max(2, Math.round(L / (c.lod ? 0.8 : 0.17)));
  for (let i = 1; i < n; i++) {
    const a = (L * i) / n;
    if (along && close(c)) { bar(a - 0.022, a + 0.022, y + 0.18, y + 0.89, 0.022, 3); continue; }
    const t = a / L, u = u0 + (u1 - u0) * t, v = v0 + (v1 - v0) * t, w = c.lod ? 0.07 : 0.028, du = along ? w : 0, dv = along ? 0 : w;
    const q: L3[] = [[u - du, y + 0.12, v - dv], [u + du, y + 0.12, v + dv], [u + du, y + 0.97, v + dv], [u - du, y + 0.97, v - dv]];
    face(c, TRIM, q, along ? 0 : 1, 0, along ? 1 : 0);
    if (!c.lod) face(c, TRIM, q, along ? 0 : -1, 0, along ? -1 : 0);
  }
}

function rake(c: Ctx, u0: number, y0: number, u1: number, y1: number, v: number, w = 0.22, back = 0.4) {
  if (c.lod === 2) return;
  face(c, TRIM, [[u0, y0 - w, v], [u1, y1 - w, v], [u1, y1 + 0.02, v], [u0, y0 + 0.02, v]], 0, 0, 1);
  if (c.lod === 0) {
    face(c, SOFFIT, [[u0, y0 - w, v], [u1, y1 - w, v], [u1, y1 - w, v - back], [u0, y0 - w, v - back]], 0, -1, 0);
    face(c, TRIM, [[u0, y0 + 0.02, v], [u1, y1 + 0.02, v], [u1, y1 + 0.02, v - 0.08], [u0, y0 + 0.02, v - 0.08]], 0, 1, 0);
  }
}

function vent(c: Ctx, u: number, y: number, v: number, w: number, h: number) {
  if (c.lod === 2) return;
  if (c.lod === 0) {
    c.k.m.paint(TRIM).relief(c.e, u - w / 2 - 0.11, u + w / 2 + 0.11, c.y + y - 0.11, c.y + y + h + 0.11, v + 0.05);
    c.k.m.relief(c.e, u - w / 2 - 0.15, u + w / 2 + 0.15, c.y + y + h + 0.11, c.y + y + h + 0.17, v + 0.09);
  } else front(c, TRIM, u - w / 2 - 0.1, u + w / 2 + 0.1, y - 0.1, y + h + 0.1, v + 0.04);
  front(c, VENT, u - w / 2, u + w / 2, y, y + h, v + 0.07);
}

function gable(c: Ctx, u: number, hw: number, v: number, back: number, y: number, rise: number, clip: number, run: number, skirt = 0) {
  const ov = 0.3, slope = rise / hw, hc = rise * clip, wc = hw * (1 - clip), inset = (rise - hc) / 0.9, vf = v + 0.28;
  if (c.lod === 2) {
    face(c, c.wall, [[u - hw, y - skirt, v], [u + hw, y - skirt, v], [u, y + rise, v]], 0, 0, 1);
    for (const s of [-1, 1]) face(c, c.roof, [[u + s * (hw + ov), y - ov * slope, vf], [u, y + rise, vf], [u, y + rise, back], [u + s * (hw + ov), y - ov * slope, back]], s, 1, 0);
    return;
  }
  face(c, c.wall, [[u - hw, y - skirt, v], [u + hw, y - skirt, v], [u + hw, y, v], [u + wc, y + hc, v], [u - wc, y + hc, v], [u - hw, y, v]], 0, 0, 1);
  for (const s of [-1, 1]) {
    const ue = u + s * (hw + ov), ye = y - ov * slope;
    face(c, c.roof, [[ue, ye, vf], [u + s * wc, y + hc, vf], [u + s * wc, y + hc, back], [ue, ye, back]], s, 1, 0);
    face(c, c.roof, [[u + s * wc, y + hc, vf], [u, y + rise, vf - inset], [u, y + rise, back], [u + s * wc, y + hc, back]], s, 1, 0);
    if (c.solid) continue;
    face(c, SOFFIT, [[ue, ye - 0.16, vf], [u + s * hw, y - 0.16, vf], [u + s * hw, y - 0.16, v - run], [ue, ye - 0.16, v - run]], 0, -1, 0);
    side(c, TRIM, ue, v - run, vf, ye - 0.16, ye, s);
    rake(c, ue, ye, u + s * wc, y + hc, vf, 0.22, 0.3);
  }
  face(c, c.roof, [[u - wc, y + hc, vf], [u + wc, y + hc, vf], [u, y + rise, vf - inset]], 0, 1, 1);
  if (!c.solid) rake(c, u - wc, y + hc, u + wc, y + hc, vf, 0.16, 0.3);
}

function truss(c: Ctx, hw: number, v: number, y: number, rise: number, clip: number) {
  if (c.solid || c.lod === 2) return;
  const slope = rise / hw, top = y + rise * clip, tie = y + rise * 0.66, half = (y + rise - tie) / slope;
  const board = (u0: number, u1: number, y0: number, y1: number, d = 0.08) => {
    if (c.lod) front(c, TRIM, u0, u1, y0, y1, v + 0.04);
    else c.k.m.paint(TRIM).relief(c.e, u0, u1, c.y + y0, c.y + y1, v + d);
  };
  board(-half, half, tie, tie + 0.18, 0.11);
  board(-0.08, 0.08, tie + 0.18, top);
  for (const s of [-1, 1]) {
    const u = s * half * 0.55, roofY = y + rise - Math.abs(u) * slope - 0.08 * slope;
    board(u - 0.07, u + 0.07, tie - 0.45, roofY);
  }
}

function shed(c: Ctx, a: number, b: number, v0: number, v1: number, y: number, rise: number, ends: [boolean, boolean] = [true, true]) {
  face(c, c.roof, [[a, y, v1], [b, y, v1], [b, y + rise, v0], [a, y + rise, v0]], 0, 1, 1);
  if (c.solid) return;
  const t = 0.16;
  front(c, TRIM, a, b, y - t, y, v1);
  if (c.lod === 2) return;
  level(c, SOFFIT, a, b, v0, v1, y - t, -1);
  for (const [u, s, on] of [[a, -1, ends[0]], [b, 1, ends[1]]] as [number, number, boolean][]) {
    if (!on) continue;
    side(c, TRIM, u, v0, v1, y - t, y, s);
    face(c, c.wall, [[u - s * 0.02, y, v1], [u - s * 0.02, y, v0], [u - s * 0.02, y + rise, v0]], s, 0, 0);
    if (c.lod === 0) face(c, TRIM, [[u, y - 0.04, v1], [u, y + rise - 0.04, v0], [u, y + rise + 0.1, v0], [u, y + 0.1, v1]], s, 0, 0);
  }
}

function beads(c: Ctx, a: number, b: number, v0: number, v1: number, y: number) {
  if (!close(c)) return;
  for (let u = a + 0.4; u < b - 0.1; u += 0.4) level(c, GROOVE, u, u + 0.025, v0, v1, y, -1);
}

function taper(c: Ctx, s: Surf, u: number, v: number, r0: number, r1: number, y0: number, y1: number) {
  const q = (i: number, j: number, top: boolean): L3 => (top ? [u + i * r1, y1, v + j * r1] : [u + i * r0, y0, v + j * r0]);
  for (const [i, j, k, l] of [[-1, 1, 1, 1], [1, 1, 1, -1], [1, -1, -1, -1], [-1, -1, -1, 1]]) {
    face(c, s, [q(i, j, false), q(k, l, false), q(k, l, true), q(i, j, true)], (i + k) / 2, 0, (j + l) / 2);
  }
}

function post(c: Ctx, u: number, v: number, y0: number, y1: number) {
  if (c.lod === 2) { front(c, TRIM, u - 0.14, u + 0.14, y0, y1, v); return; }
  const base = y0 + 0.85;
  post4(c, c.brick, u, v, 0.22, y0, base, c.lod ? 1 : 3);
  if (!near(c)) { post4(c, TRIM, u, v, 0.12, base, y1); return; }
  post4(c, CAP, u, v, 0.26, base, base + 0.08, 0);
  post4(c, TRIM, u, v, 0.16, base + 0.08, base + 0.24, 1);
  taper(c, TRIM, u, v, 0.14, 0.1, base + 0.24, y1 - 0.12);
  post4(c, TRIM, u, v, 0.13, y1 - 0.12, y1, 2);
}

function wingPorch(c: Ctx, s: number) {
  const u0 = Math.min(s * C, s * E), u1 = Math.max(s * C, s * E), v0 = -P, v1 = -0.1, top = deckTop(c, s * WING_DOOR), y = 3.05, rise = 0.7;
  const vp = v1 - 0.3, ceil = y - 0.16, under = ceil - 0.22, outer = s * (E - 0.3), inner = s * (WING_DOOR + 0.95), gd = s * WING_DOOR;
  deck(c, u0, u1, v0, v1, top, gd, 0.7);
  const other = deckTop(c, 0);
  if (c.lod < 2 && Math.abs(other - top) > 0.03) box(c, DECK, s * (C - 0.03), s * (C + 0.03), Math.min(other, top) - 0.3, (other + top) / 2, v0, v1, 1);
  const a = s < 0 ? u0 - 0.2 : u0 - 0.22, b = s > 0 ? u1 + 0.2 : u1 + 0.22;
  shed(c, a, b, v0, v1 + 0.25, y, rise, [s < 0, s > 0]);
  beads(c, u0, u1, v0, vp - 0.1, ceil - 0.01);
  post(c, outer, vp, top, under);
  post(c, inner, vp, top, under);
  post(c, s * (WING_DOOR - 0.95), vp, top, under);
  if (c.solid || c.lod === 2) return;
  box(c, TRIM, s * (C - 0.2), outer + s * 0.1, under, ceil, vp - 0.1, vp + 0.1, 2);
  box(c, TRIM, outer - 0.1, outer + 0.1, under, ceil, v0, vp - 0.1, 2);
  const hw = 1.0, gy = y + 0.02, gr = 0.62, gv = v1 + 0.27;
  face(c, c.wall, [[gd - hw, gy, gv], [gd + hw, gy, gv], [gd, gy + gr, gv]], 0, 0, 1);
  front(c, TRIM, gd - hw, gd + hw, ceil, gy + 0.04, gv + 0.02);
  for (const q of [-1, 1]) {
    const ue = gd + q * (hw + 0.15), ye = gy - 0.09;
    face(c, c.roof, [[ue, ye, gv + 0.18], [gd, gy + gr + 0.03, gv + 0.18], [gd, gy + gr + 0.03, v0 + 0.1], [ue, ye, v0 + 0.1]], q, 1, 0);
    rake(c, ue, ye, gd, gy + gr + 0.03, gv + 0.18, 0.16, 0.2);
  }
}

function chair(c: Ctx, u: number, v: number, y: number) {
  for (const i of [-1, 1]) for (const j of [-1, 1]) post4(c, IRON, u + i * 0.24, v + j * 0.22, 0.02, y, y + 0.38);
  box(c, WICKER, u - 0.3, u + 0.3, y + 0.36, y + 0.46, v - 0.28, v + 0.28);
  box(c, CUSHION, u - 0.25, u + 0.25, y + 0.46, y + 0.53, v - 0.22, v + 0.25, 1);
  box(c, WICKER, u - 0.3, u + 0.3, y + 0.46, y + 0.92, v - 0.3, v - 0.23, 1);
  for (const i of [-1, 1]) box(c, WICKER, u + i * 0.27, u + i * 0.32, y + 0.46, y + 0.68, v - 0.23, v + 0.22, 1);
}

function entryRoof(c: Ctx, v0: number) {
  const hw = IN - PIER, v1 = -0.2, y = 2.95, rise = 1.05, t = 0.14;
  face(c, c.roof, [[-hw, y, v1], [hw, y, v1], [hw, y + rise, v0], [-hw, y + rise, v0]], 0, 1, 1);
  front(c, TRIM, -hw, hw, y - t, y, v1);
  if (c.lod === 2) return;
  face(c, SOFFIT, [[-hw, y - t, v1], [hw, y - t, v1], [hw, y + rise - t, v0], [-hw, y + rise - t, v0]], 0, -1, -1);
  for (const s of [-1, 1]) {
    face(c, TRIM, [[s * hw, y - t, v1], [s * hw, y + rise - t, v0], [s * hw, y + rise, v0], [s * hw, y, v1]], s, 0, 0);
    if (c.lod) continue;
    const u = s * (hw - 0.12), at1 = v0 + 1.0, hi = y + rise * (1 - 1.0 / (v1 - v0)) - t;
    box(c, TRIM, u - 0.06, u + 0.06, 2.45, hi, v0, v0 + 0.12, 3);
    box(c, TRIM, u - 0.06, u + 0.06, hi - 0.12, hi, v0, at1, 2);
    beam(c, TRIM, [u, 2.55, v0 + 0.08], [u, hi - 0.08, at1 - 0.15], 0.1);
  }
  if (c.lod === 0) box(c, TRIM, -hw, hw, y - t - 0.16, y - t + 0.06, v1 - 0.3, v1 - 0.12, 2);
}

function highPorch(c: Ctx) {
  const v0 = -P, hw = C - 0.05, y = H1 - 0.1, top = deckTop(c, 0), vp = -0.32, rise = 3.9, clip = 0.9, bm = y - 0.28;
  deck(c, -C, C, v0, 0, top, 0, 1.0);
  gable(c, 0, hw, 0, v0 - 3.2, y, rise, clip, 2.4);
  truss(c, hw, 0, y, rise, clip);
  if (!c.solid) {
    if (c.lod === 2) front(c, TRIM, -hw, hw, bm, y, 0.03);
    else {
      level(c, SOFFIT, -hw, hw, v0, 0, bm, -1);
      beads(c, -hw, hw, v0, -0.45, bm - 0.01);
      box(c, TRIM, -hw - 0.02, hw + 0.02, bm, y, -0.45, 0.03, 2);
      if (c.lod === 0) box(c, TRIM, -hw - 0.05, hw + 0.05, y - 0.07, y, -0.1, 0.07, 2);
      for (const s of [-1, 1]) box(c, TRIM, s * (hw - 0.45), s * (hw + 0.02), bm, y, v0, -0.45, 2);
    }
    entryRoof(c, v0);
  }
  for (const i of [-1.5, -0.5, 0.5, 1.5]) {
    const u = i * SP;
    if (c.lod === 2) {
      front(c, c.brick, u - PIER, u + PIER, top, FLOOR - 0.25, vp + PIER);
      front(c, TRIM, u - 0.11, u + 0.11, FLOOR, bm, vp + 0.1);
      continue;
    }
    post4(c, c.brick, u, vp, PIER, top, FLOOR - 0.25);
    if (c.solid) continue;
    post4(c, TRIM, u, vp, 0.11, FLOOR, bm);
    if (c.lod === 0) {
      post4(c, TRIM, u, vp, 0.14, FLOOR, FLOOR + 0.2, 1);
      post4(c, TRIM, u, vp, 0.14, bm - 0.14, bm, 2);
    }
  }
  for (const s of [-1, 1]) {
    const a = Math.min(s * (IN - PIER), s * (OUT + PIER)), b = Math.max(s * (IN - PIER), s * (OUT + PIER));
    if (c.lod === 2) { front(c, TRIM, a, b, FLOOR - 0.28, FLOOR, -0.07); continue; }
    box(c, TRIM, a, b, FLOOR - 0.28, FLOOR, v0, -0.07);
    if (near(c)) {
      level(c, BOARDS, a + 0.08, b - 0.08, v0, -0.15, FLOOR + 0.01);
      box(c, TRIM, a - 0.03, b + 0.03, FLOOR - 0.08, FLOOR, -0.12, -0.04);
      if (close(c)) {
        for (let u = a + 0.5; u < b - 0.3; u += 0.6) box(c, SOFFIT, u - 0.04, u + 0.04, FLOOR - 0.4, FLOOR - 0.28, v0, -0.5, 2);
        chair(c, s * (SP + 0.1), -1.35, FLOOR);
        chair(c, s * (SP + 1.25), -1.35, FLOOR);
        const [x, z] = pt2(c.e, s * (SP + 0.68), -1.2);
        c.k.m.paint(IRON).cyl(x, c.y + FLOOR, z, 0.03, 0.03, 0.5, 5, false);
        c.k.m.paint(CUSHION).cyl(x, c.y + FLOOR + 0.5, z, 0.24, 0.24, 0.03, 10);
      }
    }
    rail(c, s * IN, vp, s * OUT, vp, FLOOR);
    rail(c, s * IN, v0, s * IN, vp, FLOOR);
    rail(c, s * OUT, v0, s * OUT, vp, FLOOR);
  }
}

function turn(c: Ctx, u: number, v: number, du: number, dv: number): Ctx {
  const o = pt2(c.e, u, v), nx = c.e.tx * du + c.e.nx * dv, nz = c.e.tz * du + c.e.nz * dv;
  return { ...c, e: edgeAB(o, [o[0] + nz, o[1] - nx]) };
}
function band(c: Ctx, u0: number, u1: number, y: number) {
  if (c.lod) front(c, TRIM, u0, u1, y, y + 0.22, 0.04);
  else c.k.m.paint(TRIM).relief(c.e, u0, u1, c.y + y, c.y + y + 0.22, 0.05);
}
function corner(c: Ctx, u: number, s: number, y0: number, y1: number) {
  if (c.lod) return;
  const a = u - s * 0.16, b = u + s * 0.04;
  c.k.m.paint(TRIM).relief(c.e, Math.min(a, b), Math.max(a, b), c.y + y0, c.y + y1, 0.04);
}
function dress(c: Ctx, u: number, v: number, du: number, dv: number, L: number, ys: number[], y0: number, y1: number, ends: [boolean, boolean], gableVent?: number) {
  if (c.solid || c.lod === 2) return;
  const f = turn(c, u, v, du, dv), h = L / 2;
  for (const y of ys) band(f, -h - 0.03, h + 0.03, y);
  if (ends[0]) corner(f, -h, -1, y0, y1);
  if (ends[1]) corner(f, h, 1, y0, y1);
  if (gableVent) vent(f, 0, y1 + 0.3, 0, 0.6, gableVent);
}

function wainscot(c: Ctx, u0: number, u1: number) {
  if (c.solid || c.lod === 2) return;
  const a = Math.min(u0, u1), b = Math.max(u0, u1), y = 0.94;
  if (c.lod) { front(c, c.brick, a, b, 0, y, -P + 0.05); return; }
  box(c, c.brick, a, b, 0, y - 0.07, -P, -P + 0.06, 3);
  box(c, CAP, a, b, y - 0.07, y, -P, -P + 0.1);
}

function pave(c: Ctx, s: Surf, u0: number, u1: number, v0: number, v1: number, lift: number) {
  const n = c.lod ? 1 : Math.max(1, Math.ceil((v1 - v0) / 1.6)), rows: [number, number][] = [];
  const end = v1 - 0.4;
  for (let i = 0; i <= n; i++) rows.push([v0 + ((end - v0) * i) / n, lift]);
  rows.push([v1 + 0.1, 0.03]);
  const Y = (u: number, r: [number, number]) => ground(c, u, r[0]) + r[1];
  for (let i = 0; i + 1 < rows.length; i++) {
    const A = rows[i], B = rows[i + 1], a0 = Y(u0, A), a1 = Y(u1, A), b0 = Y(u0, B), b1 = Y(u1, B);
    face(c, s, [[u0, a0, A[0]], [u1, a1, A[0]], [u1, b1, B[0]], [u0, b0, B[0]]], 0, 1, 0);
    if (c.lod) continue;
    face(c, s, [[u0, a0 - 0.3, A[0]], [u0, b0 - 0.3, B[0]], [u0, b0, B[0]], [u0, a0, A[0]]], -1, 0, 0);
    face(c, s, [[u1, a1 - 0.3, A[0]], [u1, b1 - 0.3, B[0]], [u1, b1, B[0]], [u1, a1, A[0]]], 1, 0, 0);
    if (i > 0 && close(c)) {
      const j: [number, number] = [A[0] + 0.03, lift];
      face(c, JOINT, [[u0, a0 + 0.006, A[0]], [u1, a1 + 0.006, A[0]], [u1, Y(u1, j) + 0.006, j[0]], [u0, Y(u0, j) + 0.006, j[0]]], 0, 1, 0);
    }
  }
}

const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

function lobe(c: Ctx, cx: number, cy: number, cz: number, r: number, h: number, col: number, seed: number, n: number) {
  const m = c.k.m.paint({ s: SURF.foliage, c: col }), first = m.nv, R = [[0.55, -0.8], [1, -0.1], [0.75, 0.6], [0, 1]];
  for (let i = 0; i < R.length; i++) for (let j = 0; j <= n; j++) {
    const q = j % n, a = (-q / n) * Math.PI * 2 + seed, x = Math.cos(a), z = Math.sin(a), [f, t] = R[i];
    const w = 0.88 + 0.24 * rnd(seed * 31 + i * 7 + q), ny = t + 0.35, l = Math.hypot(f, ny);
    m.v(cx + x * r * f * w, cy + h * t * (0.9 + 0.2 * rnd(seed + q + i * 3)), cz + z * r * f * w, (x * f) / l, ny / l, (z * f) / l, (j / n) * 6.28 * r, h * t);
  }
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) { const p = first + i * (n + 1) + j; m.q(p, p + 1, p + n + 2, p + n + 1); }
}

function shrub(c: Ctx, u: number, v: number, r: number, seed: number) {
  const [cx, cz] = pt2(c.e, u, v), g = c.k.groundY(cx, cz), col = [0x3e5a28, 0x4a6630, 0x55702f][Math.floor(rnd(seed) * 3)];
  if (c.lod) { lobe(c, cx, g + r * 0.55, cz, r, r * 0.75, col, seed, 5); return; }
  lobe(c, cx, g + r * 0.62, cz, r * 0.92, r * 0.85, col, seed, 7);
  for (let i = 0; i < 6; i++) {
    const a = i * 1.047 + seed, d = r * (0.5 + 0.12 * rnd(seed + i * 4)), s = r * (0.4 + 0.14 * rnd(seed + i));
    lobe(c, cx + Math.cos(a) * d, g + s * 0.8 + r * 0.45 * rnd(i + seed * 2), cz + Math.sin(a) * d, s, s * 0.95, shade(col, 0.88 + 0.24 * rnd(seed + i * 9)), seed + i * 1.7, 6);
  }
}

function spire(c: Ctx, u: number, v: number, seed: number) {
  const [cx, cz] = pt2(c.e, u, v), g = c.k.groundY(cx, cz), m = c.k.m.paint({ s: SURF.foliage, c: 0x3a5226 }), first = m.nv;
  const n = c.lod ? 5 : 9, R = c.lod ? [[0.2, 0], [0.36, 0.35], [0.26, 1.0], [0, 1.65]] : [[0.16, 0], [0.33, 0.15], [0.37, 0.4], [0.34, 0.7], [0.28, 1.0], [0.2, 1.28], [0.11, 1.5], [0, 1.68]];
  for (let i = 0; i < R.length; i++) for (let j = 0; j <= n; j++) {
    const q = j % n, a = (-q / n) * Math.PI * 2 + seed + (i % 2) * 0.2, x = Math.cos(a), z = Math.sin(a), [r, y] = R[i];
    const w = c.lod ? 1 : 0.88 + 0.22 * rnd(seed * 13 + i * 11 + q);
    m.v(cx + x * r * w, g + y * 0.9, cz + z * r * w, x * 0.95, 0.3, z * 0.95, (j / n) * 2.2, y);
  }
  for (let i = 0; i + 1 < R.length; i++) for (let j = 0; j < n; j++) { const p = first + i * (n + 1) + j; m.q(p, p + 1, p + n + 2, p + n + 1); }
}

function bed(c: Ctx, u0: number, u1: number, deep: number, round0: boolean, round1: boolean, v0 = -0.15) {
  const n = c.lod ? 2 : Math.max(3, Math.ceil((u1 - u0) / 0.9));
  const edge = (i: number) => {
    const u = u0 + ((u1 - u0) * i) / n, cut = (d: number) => (d < 1 ? 0.7 * (1 - Math.sqrt(1 - (1 - d) ** 2)) : 0);
    return deep - (round0 ? cut(u - u0) : 0) - (round1 ? cut(u1 - u) : 0) + 0.08 * Math.sin(u * 1.3);
  };
  const Y = (u: number, v: number, h = 0.06): L3 => [u, ground(c, u, v) + h, v];
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n, va = edge(i), vb = edge(i + 1);
    face(c, MULCH, [Y(a, v0), Y(b, v0), Y(b, vb), Y(a, va)], 0, 1, 0);
    if (!c.lod) face(c, MULCH, [Y(a, va), Y(b, vb), Y(b, vb + 0.12, -0.06), Y(a, va + 0.12, -0.06)], 0, 1, 1);
  }
}

function yard(c: Ctx) {
  if (c.solid || c.lod === 2) return;
  pave(c, PAVING, -0.95, 0.95, -0.05, WALK, 0.08);
  for (const s of [-1, 1]) {
    const d = s * WING_DOOR, span = (a: number, b: number): [number, number] => [Math.min(s * a, s * b), Math.max(s * a, s * b)];
    if (SEEN) {
      pave(c, PAVING, d - 0.65, d + 0.65, -0.15, WALK, 0.08);
      bed(c, ...span(0.95, WING_DOOR - 0.65), 1.5, false, false);
      bed(c, ...span(WING_DOOR + 0.65, E + 0.4), 1.5, s < 0, s > 0);
      spire(c, s * 1.55, 0.75, s * 7);
      [3.0, 4.2, 5.5, 9.1, 10.4].forEach((u, i) => shrub(c, s * u, 0.72 + (i % 2) * 0.12, 0.42 + (i % 2) * 0.06, i * 3.1 + s * 11));
    } else {
      apron(c, ...span(0.95, WING_DOOR + 0.65));
      bed(c, ...span(0.95, 5.6), 2.7, s < 0, s > 0, 1.25);
      bed(c, ...span(WING_DOOR + 0.65, E + 0.4), 1.6, s < 0, s > 0);
      spire(c, s * 1.55, 1.95, s * 7);
      [2.9, 4.3].forEach((u, i) => shrub(c, s * u, 2.0, 0.42, i * 3.1 + s * 11));
      [9.1, 10.4].forEach((u, i) => shrub(c, s * u, 0.75, 0.45, i * 5.3 + s * 13));
    }
  }
}
function apron(c: Ctx, u0: number, u1: number) {
  const n = c.lod ? 1 : 4, v1 = 1.3;
  const Y = (u: number, v: number, h = 0.08): L3 => [u, ground(c, u, v) + h, v];
  for (let i = 0; i < n; i++) {
    const a = u0 + ((u1 - u0) * i) / n, b = u0 + ((u1 - u0) * (i + 1)) / n;
    face(c, PAVING, [Y(a, -0.15), Y(b, -0.15), Y(b, v1), Y(a, v1)], 0, 1, 0);
    if (!c.lod) face(c, PAVING, [Y(a, v1, -0.25), Y(b, v1, -0.25), Y(b, v1), Y(a, v1)], 0, 0, 1);
  }
  const u = Math.abs(u0) > Math.abs(u1) ? u0 : u1;
  if (!c.lod) face(c, PAVING, [Y(u, -0.15, -0.25), Y(u, v1, -0.25), Y(u, v1), Y(u, -0.15)], Math.sign(u), 0, 0);
}

function roofVents(c: Ctx, part: number, us: number[], v: number) {
  if (!near(c)) return;
  const i = c.k.model.masses.findIndex((q) => q.part === part), R = c.k.model.detail?.[i]?.roof;
  if (!R) return;
  for (const u of us) for (const o of [-0.22, 0.22]) {
    const y = R.heightAt(...pt2(c.e, u + o, v)) - c.y;
    box(c, STACK, u + o - 0.1, u + o + 0.1, y - 0.1, y + 0.1, v - 0.1, v + 0.1, 1);
  }
}

function utilities(c: Ctx, s: number, vs: number[], v: number) {
  if (c.lod === 2) return;
  for (const v of vs) {
    const u = s * (E + 0.75), g = ground(c, u, v);
    if (c.solid) { post4(c, UNIT, u, v, 0.4, g - 0.2, g + 0.85, 1); continue; }
    post4(c, GRILLE, u, v, 0.38, g, g + 0.82);
    post4(c, UNIT, u, v, 0.4, g + 0.82, g + 0.88, 0);
    if (c.lod) continue;
    post4(c, DECK, u, v, 0.48, g - 0.3, g + 0.06, 1);
    box(c, IRON, u - 0.25, u + 0.25, g + 0.88, g + 0.9, v - 0.25, v + 0.25, 1);
  }
  if (c.solid) return;
  const g = ground(c, s * (E + 0.2), v);
  box(c, UNIT, s * E, s * (E + 0.16), g + 0.95, g + 1.75, v - 0.45, v + 0.45);
  if (c.lod) return;
  for (const o of [-0.22, 0.22]) {
    box(c, CAP, s * (E + 0.16), s * (E + 0.28), g + 1.22, g + 1.46, v + o - 0.11, v + o + 0.11);
    box(c, UNIT, s * (E + 0.02), s * (E + 0.1), g - 0.2, g + 0.95, v + o - 0.04, v + o + 0.04, 3);
  }
}

function trimWindows(k: MassSite) {
  if (k.lod > 0) return;
  const e = edgeAB(O, [O[0] + T[0], O[1] + T[1]]);
  for (const d of k.doors) Kit.entrance(k, d, { kind: 'casing', head: 'plain', width: 0.14, color: TRIM });
  const facing = (w: { e: Edge }) => w.e.nx * e.nx + w.e.nz * e.nz;
  const walls = k.detail.walls.filter((w) => facing(w) > -0.5);
  for (const w of Kit.windows(k, walls)) {
    const tall = w.height > 2;
    Kit.surround(k, w, {
      color: TRIM, casing: { width: 0.13, d: 0.06, closed: tall },
      head: { kind: 'cap', h: 0.15, d: 0.08, ext: 0.02 },
      sill: tall ? false : { kind: 'wood', h: 0.08, d: 0.1, ext: 0.03 },
    });
  }
}

function build(k: MassSite, solid: boolean) {
  if (!solid) trimWindows(k);
  if (k.mass.part !== 0) return;
  const st = k.detail.style;
  const e = edgeAB(O, [O[0] + T[0], O[1] + T[1]]);
  const c: Ctx = { k, e, y: k.model.base, lod: solid ? 1 : k.lod, solid, wall: st.wall, roof: st.roof, brick: { s: SURF.brick, c: 0xa89a8a } };
  const lo = 0.5, mid = FLOOR - 0.1, vb = -P - D, vm = -P - D / 2;
  highPorch(c);
  wainscot(c, -0.2, 0.2);
  dress(c, 0, -P, 0, 1, 2 * C, [H2 - 0.24], H1, H2, [true, true]);
  dress(c, 0, vb, 0, -1, 2 * C, [mid, 2 * FLOOR - 0.1, H2 - 0.24], lo, H2, [false, false]);
  roofVents(c, 0, [-3.6, 3.6], vm + 1.6);
  for (const s of [-1, 1]) {
    const m = s * (C + E) / 2, wb = -P - WD, wm = (-P + wb) / 2;
    wingPorch(c, s);
    wainscot(c, s * 1.42, s * (WING_DOOR - 0.62));
    wainscot(c, s * (WING_DOOR + 0.62), s * E);
    gable(c, m, 2.0, -P + 0.4, -P - 4.6, H1, 1.5, 0.8, 0.45, 0.05);
    if (!solid && c.lod < 2) {
      box(c, TRIM, m - 2.0, m + 2.0, H1 - 0.22, H1 - 0.04, -P, -P + 0.43, 2);
    }
    dress(c, s * C, vm, s, 0, D, [H2 - 0.24], H1, H2, [true, true]);
    dress(c, m, -P, 0, 1, E - C, [], lo, H1, [s < 0, s > 0]);
    dress(c, m, wb, 0, -1, E - C, [mid, H1 - 0.24], lo, H1, [s > 0, s < 0]);
    dress(c, s * E, wm, s, 0, WD, [mid, H1 - 0.24], lo, H1, [true, true], 1.0);
    roofVents(c, s < 0 ? 1 : 2, [m], wm + 1.4);
  }
  if (SEEN) utilities(c, 1, [-6.0, -7.3, -10.4], -8.9);
  else utilities(c, -1, [-7.0, -8.3], -9.7);
  yard(c);
}

export default {
  id: 'osm:way/1312436317',
  keepCorrections: true,
  arrange(city, model, reg) { Kit.prepare(city, model, reg, { doors: 'none', noSteps: (d) => d.kind === 'flush' }); },
  draw: (k) => build(k, false),
  collide: (k) => build(k, true),
} satisfies Site;
