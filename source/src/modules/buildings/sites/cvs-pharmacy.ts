
import { craftDoor } from '../realism/mf-craft-doors.ts';
import * as Garage from '../realism/mf-craft-garage.ts';
import * as Lights from '../realism/mf-craft-lights2.ts';
import * as Signs from '../realism/mf-craft-signs.ts';
import { hasModelledFront } from '../realism/mf-standin.ts';
import { condenser, flue, hatch, mushroom, pipeRun, rtu, rtuFar, stackVent } from '../realism/roofwork-gear.ts';
import { Frame, tube } from '../realism/roofwork-kit.ts';
import { SURF, cloneStyle, type MassSite, type Model, type P3, type Site, type Surf } from './_api.ts';
import { ALU, BRONZE, CONC, GALV, IRON, LEN, Pen, UX, UZ, dim, drift, east, north, paint, south, west, xz, type Q, type Wall } from './_cvs-pharmacy-kit.ts';

const SOF = 3.3, TOP = 7.8, DECK = 5.9, BAND = 6.4, D1 = 3.2, D2 = 3.0;
const A0 = 8.8, A1 = 24.8, MID = 16.8, B1 = 40.5, C0 = 55, C1 = 70;
const WALKS: [number, number, number][] = [[0, A0, D1], [A1, B1, D1], [C1, LEN, D2]];
const R0 = TOP + 0.2, R1 = TOP + 0.5, ARCH = 6.6, RISE = 1.15, PROUD = 0.12, SKIN = 0.006;
const RUNS: [number, number, number, number][] = [
  [0, MID - ARCH, R1, PROUD], [MID - ARCH, MID + ARCH, R1, 0], [MID + ARCH, 30.4, R1, PROUD], [30.4, 62.8, R0, 0],
  [62.8, 68, R1, PROUD], [68, 79.6, R1 + 0.25, PROUD * 2], [79.6, LEN, R1, PROUD],
];
const GROOVES = [5.5, 7.25];
const COPING = paint(0xc9c3b8), CEIL = paint(0xb3a898), POST = paint(0x8a7a6a);
const FILM = 0xa9c6d2, KICK = paint(0xa8433a), LEAF = paint(0x8b7d6e), RED = 0xc8102e;
const UP = 0.19;
const POSTS = [0.5, 4.6, 30.0, 35.2];
const PIERS = [77.2, LEN - 0.5];
const BOLLARDS = [10.4, 12.6, 14.8, 18.8, 21.0, 23.2];
const V0 = 28.6, V1 = 38.6, OUT = 5.2, UNDER = 3.6, LID = 5.9;

function groove(w: Wall, tan: Surf, a: number, b: number, y: number, o: number) {
  if (b - a < 0.1) return;
  w.face(dim(tan, 0.7), a, b, y, y + 0.1, o + 0.012);
  if (w.near) w.face(dim(tan, 1.06), a, b, y - 0.035, y, o + 0.012);
}
function joint(w: Wall, tan: Surf, s: number, lo: number, hi: number, o: number) {
  const h = w.near ? 0.03 : 0.06;
  w.face(dim(tan, w.near ? 0.8 : 0.82), s - h, s + h, lo, hi, o + (w.near ? 0.015 : 0.03));
}
function rain(x: number, d: number, seed: number) {
  const wet = Math.max(0, drift(x / 1.3, seed) * 0.65 + drift(x / 0.45, seed + 11) * 0.35 - 0.42) / 0.58;
  const reach = 1.2 + 1.8 * drift(x / 2.1, seed + 5);
  return 0.035 * Math.max(0, 1 - d / 0.8) + 0.1 * wet * Math.max(0, 1 - d / reach) + 0.018 * drift(x / 3.7, seed + 21);
}
function eifs(w: Wall, tan: Surf, a: number, b: number, lo: number, hi: number, o: number, seed = 0) {
  if (!w.near || hi - lo < 2 || b - a < 1.5) { w.face(tan, a, b, lo, hi, o); return; }
  const n = Math.max(2, Math.round((b - a) / (w.close ? 0.4 : 0.9))), xs = Array.from({ length: n + 1 }, (_, i) => a + ((b - a) * i) / n);
  const ds = [0, 0.6, 1.4, 2.4, 3.2].filter((d) => hi - d > lo + 0.3), ys = [lo, ...ds.reverse().map((d) => hi - d)];
  w.sheet(tan, xs, ys, o, (x, y) => 1 - rain(x, hi - y, seed * 37 + 1));
}
function coping(w: Wall, a: number, b: number, top: number, o: number, back: number, lip = 0.07) {
  const f = o + lip, lo = top - 0.1, hi = top + 0.06;
  w.face(COPING, a, b, lo, hi, f);
  w.slab(COPING, a, b, hi, back, f);
  w.quad(COPING, [[a, lo, back], [b, lo, back], [b, hi, back], [a, hi, back]], [0, 0, -1]);
  w.cheek(COPING, a, lo, hi, back, f, -1); w.cheek(COPING, b, lo, hi, back, f, 1);
  if (w.pen.lod < 2) w.quad(dim(COPING, 0.8), [[a, lo, f], [b, lo, f], [b, lo - lip * 1.6, o - 0.01], [a, lo - lip * 1.6, o - 0.01]], [0, -1, 1]);
}
function parapet(w: Wall, tan: Surf, a: number, b: number, top: number, o: number, ea = 0, eb = 0) {
  const back = -0.3;
  eifs(w, tan, a, b, SOF, top, o || SKIN);
  if (o) { w.cheek(tan, a, SOF, top, 0, o, -1); w.cheek(tan, b, SOF, top, 0, o, 1); w.slab(tan, a, b, SOF, 0, o, -1); }
  w.quad(dim(tan, 0.9), [[a, DECK, back], [b, DECK, back], [b, top, back], [a, top, back]], [0, 0, -1]);
  w.cheek(tan, a, DECK, top, back, o, -1); w.cheek(tan, b, DECK, top, back, o, 1);
  coping(w, a - ea, b + eb, top, o, back - 0.04);
}

function arch(w: Wall, tan: Surf) {
  const n = w.pen.lod === 0 ? 28 : w.pen.lod === 1 ? 12 : 6, R = (ARCH * ARCH + RISE * RISE) / (2 * RISE), cy = R1 + RISE - R;
  const y = (s: number, r = R) => cy + Math.sqrt(r * r - (s - MID) ** 2);
  const back = -0.3;
  if (w.near) {
    const xs = Array.from({ length: n + 1 }, (_, i) => MID - ARCH + (2 * ARCH * i) / n);
    w.sheet(tan, xs, [SOF, R1 - 2.2, R1 - 1.0, R1 - 0.2, R1], SKIN, (x, h) => 1 - rain(x, y(x) - h, 9), (x) => y(x));
  }
  for (let i = 0; i < n; i++) {
    const a = MID - ARCH + (2 * ARCH * i) / n, b = MID - ARCH + (2 * ARCH * (i + 1)) / n;
    if (!w.near) w.rise(tan, a, b, SOF, y(a), y(b), SKIN);
    w.quad(dim(tan, 0.9), [[a, DECK, back], [b, DECK, back], [b, y(b), back], [a, y(a), back]], [0, 0, -1]);
    const lo = R - 0.1, hi = R + 0.06, f = 0.07, k = back - 0.04;
    w.quad(COPING, [[a, y(a, lo), f], [b, y(b, lo), f], [b, y(b, hi), f], [a, y(a, hi), f]], [0, 0, 1]);
    w.quad(COPING, [[a, y(a, hi), f], [b, y(b, hi), f], [b, y(b, hi), k], [a, y(a, hi), k]], [((a + b) / 2 - MID) / R, 1, 0]);
    if (w.pen.lod < 2) w.quad(dim(COPING, 0.8), [[a, y(a, lo), f], [b, y(b, lo), f], [b, y(b, lo - 0.11), 0], [a, y(a, lo - 0.11), 0]], [0, -1, 1]);
    if (w.near) w.quad(COPING, [[a, y(a, lo), k], [b, y(b, lo), k], [b, y(b, hi), k], [a, y(a, hi), k]], [0, 0, -1]);
  }
}

function front(p: Pen, tan: Surf) {
  const w = p.on(north(0, LEN, 0));
  RUNS.forEach(([a, b, top, o], i) => {
    const A = i === 0 ? -PROUD : a, B = i === RUNS.length - 1 ? LEN + PROUD : b;
    if (o) {
      parapet(w, tan, A, B, top, o, 0.05, 0.05);
    } else if (i !== 1) parapet(w, tan, a, b, top, 0);
  });
  arch(w, tan);
  const E = p.on(east(0, 0, BAND)), W = p.on(west(LEN, 0, BAND));
  parapet(E, tan, 0, BAND, R1, PROUD, 0.05, 0);
  parapet(W, tan, 0, BAND, R1, PROUD, 0, 0.05);
  if (p.lod > 1) return;
  for (const y of GROOVES) {
    groove(w, tan, -PROUD - 0.012, MID - ARCH - 0.8, y, PROUD);
    groove(w, tan, MID + ARCH + 0.8, 30.4, y, PROUD);
    groove(w, tan, 62.8, 66.8, y, PROUD);
    groove(w, tan, 80.6, LEN + PROUD + 0.012, y, PROUD);
    groove(W, tan, -PROUD - 0.012, 1.6, y, PROUD); groove(W, tan, BAND - 1.6, BAND, y, PROUD);
    groove(E, tan, BAND - 0.9, BAND + PROUD + 0.012, y, PROUD);
  }
  for (const s of [35.8, 41.2, 46.6, 52, 57.4]) joint(w, tan, s, SOF, R0 - 0.2, SKIN);
  joint(w, tan, 73.8, SOF, R1 + 0.05, PROUD * 2);
  joint(w, tan, 4.6, SOF, R1 - 0.2, PROUD);
}

function poster(w: Wall, s: number, y: number, W: number, H: number, o: number, kind: number) {
  const a = s - W / 2, b = s + W / 2, lo = y - H / 2, hi = y + H / 2;
  if (!w.near) {
    w.face(paint(kind ? 0xeeeeea : RED), a, b, lo, hi, o);
    w.face(paint(kind ? RED : 0xeeeeea), a + W * 0.15, b - W * 0.15, y - H * 0.1, y + H * 0.1, o + 0.02);
    return;
  }
  const P: [string, string, string][] = [['SAVE', '40%', 'Flu shots here'], ['2 for', '$5', 'This week only'], ['BUY 1', 'GET 1', '50% off']];
  const [h, t, f] = P[kind % 3], flip = kind % 2 === 1;
  Signs.board(w.signs, t, s, y, W, H, {
    bg: flip ? 0xf4f3ef : RED, fg: flip ? RED : 0xffffff, face: 'bold', depth: 0.004, o, over: true, pad: 0.08,
    head: { text: h, bg: flip ? RED : 0xf4f3ef, fg: flip ? 0xffffff : RED, h: 0.24 },
    foot: { text: w.close ? f : undefined, bg: flip ? RED : 0xf4f3ef, fg: flip ? 0xffffff : RED, h: 0.16 },
  });
}

function entrance(p: Pen, tan: Surf, brick: Surf) {
  const w = p.on(north(0, LEN, 0)), lo = 2.63, hi = 3.88, o = 0.56, a = A0 - 0.02, b = A1 + 0.02, top = 5.15;
  const n = p.near ? 8 : 2, rows: Q[] = [];
  for (let i = n; i >= 0; i--) { const t = i / n; rows.push([hi + (top - hi) * t, SKIN + (o - SKIN) * (1 - t * t * (3 - 2 * t))]); }
  rows.push([lo, o]);
  w.skin(tan, [a, b], rows);
  w.slab(dim(tan, 0.9), a, b, lo, 0, o, -1);
  for (const [s, d] of [[a, -1], [b, 1]]) {
    for (let i = 0; i < n; i++) w.quad(tan, [[s, rows[i + 1][0], 0], [s, rows[i + 1][0], rows[i + 1][1]], [s, rows[i][0], rows[i][1]], [s, rows[i][0], 0]], [d, 0, 0]);
    w.cheek(tan, s, lo, hi, 0, o, d);
  }
  for (const [c, d] of [[a, A0 + 0.62], [A1 - 0.62, b]]) {
    const g = w.g((c + d) / 2);
    w.blk(brick, c, d, g - 0.5, lo, o - 0.04, true);
    w.quad(brick, [[c, g - 0.5, 0], [d, g - 0.5, 0], [d, lo, 0], [c, lo, 0]], [0, 0, -1]);
  }
  if (p.lod > 1) return;
  const F = 0.375, foot = -0.2, rail = 0.85, bay = 1.625;
  const bar = (s0: number, s1: number, y0: number, y1: number) => (p.close ? w.blk(ALU, s0, s1, y0, y1, F, true, 0.27) : w.face(ALU, s0, s1, y0, y1, F));
  for (const s0 of [A0 + 0.55, MID + 0.95]) {
    const s1 = s0 + 4 * bay;
    w.blk(ALU, s0, s1, -0.6, foot + 0.14, 0.4, true, 0.27); bar(s0, s1, lo - 0.1, lo); bar(s0, s1, rail, rail + 0.055);
    for (let i = 0; i <= 4; i++) { const x = s0 + i * bay; bar(x - 0.04, x + 0.04, foot, lo); }
  }
  bar(MID - 0.95, MID + 0.95, 2.02, 2.1); bar(MID - 0.95, MID + 0.95, lo - 0.1, lo);
  const r = MID + 0.95 + bay / 2;
  poster(w, r + 2 * bay, 1.85, 1.25, 1.15, 0.285, 0);
  poster(w, r + 3 * bay, 1.85, 1.25, 1.15, 0.285, 1);
  poster(w, A0 + 0.55 + bay * 0.5, 1.85, 1.25, 1.15, 0.285, 2);
}

function lift(u: number, v: number) {
  const along = Math.min(1, Math.max(0, Math.min(u - A0, A1 - u) / 1.5));
  const out = Math.min(1, Math.max(0, (-v - 0.5) / 1.2));
  return UP - along * (1 - out) * 0.15;
}
function sidewalk(p: Pen, solid = false) {
  const A = -0.8, B = LEN + 0.8, v0 = -2.0, fall = solid ? 0.3 : 0.03;
  const H = (u: number, v: number, k = lift(u, v)) => p.p(u, p.g(u, v) + k, v);
  const cuts = [A, 0, A0, A0 + 1.5, A1 - 1.5, A1, B1, C1, LEN, B];
  const rows = [-1.7, -0.5, 0.3];
  const joint = dim(CONC, 0.78), edge = dim(CONC, 0.86);
  for (let c = 0; c + 1 < cuts.length; c++) {
    const a = cuts[c], b = cuts[c + 1], walk = WALKS.find(([x]) => x === a), d = walk ? walk[2] : c === 0 ? D1 : b === B ? D2 : 0.3;
    const dip = a >= A0 && b <= A1;
    const V = [...(dip ? [v0, ...rows] : [v0, 0.3]), ...(d > 0.3 ? [d] : [])];
    const n = Math.max(1, Math.round((b - a) / (solid ? 6 : p.close ? 1.8 : p.near ? 3 : 8)));
    for (let i = 0; i < n; i++) {
      const u0 = a + ((b - a) * i) / n, u1 = a + ((b - a) * (i + 1)) / n;
      const seam = p.close && !solid ? 0.02 : 0;
      const tone = seam ? dim(CONC, 0.97 + 0.05 * (((c * 7 + i * 13) % 5) / 4)) : CONC;
      for (let j = 0; j + 1 < V.length; j++) {
        const q0 = V[j], q1 = V[j + 1];
        p.m.paint(tone).faceTo([H(u0 + seam, q0), H(u1, q0), H(u1, q1), H(u0 + seam, q1)], 0, 1, 0);
        if (seam) p.m.paint(joint).faceTo([H(u0, q0), H(u0 + seam, q0), H(u0 + seam, q1), H(u0, q1)], 0, 1, 0);
      }
      p.m.paint(edge).faceTo([H(u0, v0), H(u1, v0), H(u1, v0 - fall, -0.08), H(u0, v0 - fall, -0.08)], -UZ, solid ? 1 : 0, UX);
    }
  }
  p.m.paint(edge);
  const up = solid ? 1 : 0;
  for (const [u, d, s] of [[A, D1, -1], [B, D2, 1]]) {
    const inner = s < 0 ? 0 : LEN;
    p.m.faceTo([H(u, v0), H(u, d), H(u + s * fall, d, -0.08), H(u + s * fall, v0, -0.08)], UX * s, up, UZ * s);
    p.m.faceTo([H(u, v0), H(u + s * fall, v0, -0.08), H(u, v0 - fall, -0.08)], UX * s - UZ, up, UZ * s + UX);
    p.m.faceTo([H(u, d), H(inner, d), H(inner, d + fall, -0.08), H(u, d + fall, -0.08)], UZ, up, -UX);
    p.m.faceTo([H(u, d), H(u + s * fall, d, -0.08), H(u, d + fall, -0.08)], UX * s + UZ, up, UZ * s - UX);
  }
}

function soffitLight(p: Pen, u: number, v: number, y: number, c: number) {
  if (p.near) p.box(IRON, u - 0.22, v - 0.22, u + 0.22, v + 0.22, y - 0.04, y, 2);
  const r = 0.17, q = y - 0.045;
  Lights.allDay(p.m, c, 0.75).faceTo([p.p(u - r, q, v - r), p.p(u + r, q, v - r), p.p(u + r, q, v + r), p.p(u - r, q, v + r)], 0, -1, 0);
  Lights.downlight(p.k, p.p(u, y - 0.1, v), { color: c, intensity: 2.2, range: 7.5, spread: 120 });
}

function walks(p: Pen, brick: Surf) {
  for (const u of POSTS) {
    const g = p.g(u, 0.3) + UP;
    p.cyl(POST, u, 0.3, g - 0.5, SOF + 0.02, 0.11, 12);
    if (p.near) { p.cyl(dim(POST, 0.8), u, 0.3, g - 0.1, g + 0.18, 0.15, 12); p.cyl(dim(POST, 0.8), u, 0.3, SOF - 0.32, SOF - 0.18, 0.15, 12); }
  }
  for (const u of PIERS) {
    const g = p.g(u, 0.5), h = u > 80 ? 0.25 : 0.45;
    p.box(brick, u - h, 0.5 - h, u + h, 0.5 + h, g - 0.4, SOF + 0.02, 3);
    if (p.near) p.box(CONC, u - h - 0.03, 0.47 - h, u + h + 0.03, 0.53 + h, g - 0.4, g + UP + 0.2, 1);
  }
  if (p.lod > 1) return;
  sidewalk(p);
  for (const [a, b, d] of WALKS) {
    const C = 0.2, i0 = a === 0 ? C : 0, i1 = b === LEN ? LEN - C : b;
    p.lid(CEIL, i0, C, i1, d, SOF - C, -1);
    const lip = dim(CEIL, 0.95);
    p.on(north(a, b, 0)).chamfer(lip, 0, b - a, SOF, 0, C, a === 0 ? 1 : 0, b === LEN ? 1 : 0);
    if (a === 0) p.on(east(0, 0, d)).chamfer(lip, 0, d, SOF, 0, C, 0, 1);
    if (b === LEN) p.on(west(LEN, 0, d)).chamfer(lip, 0, d, SOF, 0, C, 1, 0);
    const w = p.on(north(a, b, d));
    w.grad(brick, 0, b - a, -1.2, SOF, 0.015, 0.95, 0.85);
    if (a > 0) p.on(west(a, 0, d)).grad(brick, 0, d, -1.2, SOF, 0.015, 0.95, 0.85);
    if (b < LEN) p.on(east(b, 0, d)).grad(brick, 0, d, -1.2, SOF, 0.015, 0.95, 0.85);
    const n = Math.round((b - a) / 4.4);
    for (let i = 0; i < n; i++) soffitLight(p, a + ((b - a) * (i + 0.5)) / n, 1.6, SOF - C, 0xffe2b8);
  }
}

function mesh(w: Wall, f: Surf, a: number, b: number, lo: number, hi: number, o: number) {
  const gap = w.close ? 0.075 : 0.15, t = w.close ? 0.005 : 0.008;
  const nx = Math.round((b - a) / gap), ny = Math.round((hi - lo) / gap);
  for (let i = 1; i < nx; i++) { const x = a + ((b - a) * i) / nx; w.face(f, x - t, x + t, lo, hi, o); }
  for (let j = 1; j < ny; j++) { const y = lo + ((hi - lo) * j) / ny; w.face(f, a, b, y - t, y + t, o + 0.004); }
}

function vending(p: Pen, u: number) {
  const g = p.g(u, 2.8) + UP, W = 1.6, v0 = 2.4, v1 = 3.12, H = 1.45;
  const white = paint(0xe8e8e4), blue = paint(0x24509a), tank = paint(0xdcdcd6);
  const f = p.on(north(u, u + W, v0));
  p.box(white, u, v0, u + W, v1, g + H, g + H + 0.42, 0);
  f.face(blue, 0.03, W - 0.03, g + H + 0.03, g + H + 0.39, 0.008);
  Signs.lettering(f.signs, 'PROPANE', W / 2, g + H + 0.21, { face: 'bold', h: 0.22, w: W - 0.16, style: 'flat', color: 0xffffff, o: 0.008, keep: 0.15 });
  p.box(white, u, v0, u + W, v1, g - 0.1, g + 0.1);
  if (!p.near) { p.box(paint(0xa9aaa6), u + 0.05, v0 + 0.05, u + W - 0.05, v1, g + 0.1, g + H, 3); }
  else {
    for (const x of [u, u + W - 0.05]) for (const v of [v0, v1 - 0.05]) p.box(white, x, v, x + 0.05, v + 0.05, g + 0.1, g + H, 3);
    p.box(white, u, v0, u + W, v1, g + 0.74, g + 0.78, 0);
    p.on(north(u, u + W, v1)).face(paint(0x8d8f8c), 0, W, g + 0.1, g + H, 0);
    for (const y of [0.1, 0.78]) for (let i = 0; i < 3; i++) {
      const t = u + 0.3 + i * 0.5, v = 2.72, Y = g + y;
      if (p.close) {
        p.turn(tank, t, v, Y, [[0.11, 0], [0.11, 0.05], [0.15, 0.1], [0.155, 0.14], [0.155, 0.36], [0.13, 0.42], [0.07, 0.46], [0, 0.47]], 12);
        p.cyl(GALV, t, v, Y + 0.45, Y + 0.55, 0.075, 8);
        p.cyl(blue, t, v, Y + 0.2, Y + 0.3, 0.158, 12);
      } else {
        p.cyl(tank, t, v, Y, Y + 0.4, 0.15, 8);
        p.cyl(tank, t, v, Y + 0.4, Y + 0.47, 0.15, 8, 0.06);
      }
    }
    mesh(f, white, 0.05, W - 0.05, g + 0.1, g + H, 0);
    for (const side of [p.on(east(u, v0, v1)), p.on(west(u + W, v0, v1))]) mesh(side, white, 0.05, v1 - v0 - 0.05, g + 0.1, g + H, 0);
    f.blk(white, W / 2 - 0.025, W / 2 + 0.025, g + 0.1, g + H, 0.02, true, -0.02);
    f.blk(IRON, W / 2 - 0.05, W / 2 + 0.05, g + 0.95, g + 1.05, 0.05, false, 0.02);
    if (p.close) Signs.board(f.signs, 'NO SMOKING', 0.42, g + 1.2, 0.42, 0.16, { bg: 0xf4f3ef, fg: RED, face: 'bold', o: 0.012, depth: 0.004 });
  }
  const i0 = u + 2.0, I = 2.0, d0 = 2.3, ice = paint(0x1d5fae), pale = paint(0x8fc3e8), body = paint(0xeeeeec);
  p.box(body, i0, d0, i0 + I, v1, g - 0.1, g + 1.95);
  const q = p.on(north(i0, i0 + I, d0));
  q.face(ice, 0, I, g + 1.38, g + 1.95, 0.008);
  q.face(ice, 0, I, g + 0.05, g + 0.3, 0.008);
  Signs.lettering(q.signs, 'ICE', I / 2, g + 1.665, { face: 'bold', h: 0.4, style: 'flat', color: 0xffffff, o: 0.008, keep: 0.2, track: 0.12 });
  if (!p.near) return;
  p.box(dim(body, 0.9), i0 - 0.02, d0 - 0.03, i0 + I + 0.02, v1, g + 1.95, g + 2.0, 0);
  for (const side of [p.on(east(i0, d0, v1)), p.on(west(i0 + I, d0, v1))]) {
    side.face(ice, 0, v1 - d0, g + 1.38, g + 1.95, 0.008); side.face(ice, 0, v1 - d0, g + 0.05, g + 0.3, 0.008);
    side.quad(pale, [[0.1, g + 0.5, 0.008], [0.7, g + 0.5, 0.008], [0.45, g + 1.1, 0.008]], [0, 0, 1]);
  }
  q.face(IRON, 0.06, I - 0.06, g + 0.36, g + 1.32, 0.006);
  for (const k of [0, 1]) {
    const x = 0.09 + k * 0.925, hx = k ? x + 0.08 : x + 0.815;
    q.blk(body, x, x + 0.895, g + 0.39, g + 1.29, 0.03, true);
    q.quad(pale, [[x + 0.15, g + 0.55, 0.036], [x + 0.62, g + 0.55, 0.036], [x + 0.4, g + 1.05, 0.036]], [0, 0, 1]);
    q.quad(ice, [[x + 0.38, g + 0.55, 0.04], [x + 0.75, g + 0.55, 0.04], [x + 0.58, g + 0.88, 0.04]], [0, 0, 1]);
    q.box(GALV, hx - 0.015, hx + 0.015, g + 0.7, g + 1.0, 0.03, 0.08);
    if (p.close) for (const y of [0.5, 1.1]) { const e = k ? x + 0.87 : x - 0.01; q.blk(GALV, e, e + 0.035, g + y, g + y + 0.1, 0.045); }
  }
  if (p.close) Signs.lettering(q.signs, 'PACKAGED ICE', I / 2, g + 0.175, { face: 'bold', h: 0.1, style: 'flat', color: 0xffffff, o: 0.008 });
}

function underCover(p: Pen) {
  const head = SOF - 0.45;
  const e = p.on(north(0, A0, D1)), ge = e.g(5) + UP;
  e.glazing(3.4, 7.8, ge + 0.5, head, 4, ALU, 0.55);
  const m = p.on(north(A1, B1, D1)), gm = m.g(8) + UP;
  m.glazing(1.3, 6.7, gm + 0.5, head, 4, ALU, 0.5);
  m.door(13.6, m.g(13.6) + UP, LEAF);
  const s1 = p.on(east(A0, 0, D1)), s2 = p.on(west(A1, 0, D1));
  s1.glazing(0.6, 2.6, s1.g(1.6) + UP + 0.5, head, 2, ALU);
  s2.glazing(0.6, 2.6, s2.g(1.6) + UP + 0.5, head, 2, ALU);
  vending(p, A1 + 8.2);
  const bu = A1 + 0.65, bg = p.g(bu, 2.6) + UP, body = paint(0x5a4a3e);
  p.cyl(body, bu, 2.6, bg - 0.05, bg + 0.85, 0.3, 14);
  if (p.close) for (let i = 0; i < 14; i++) {
    const t = (i / 14) * Math.PI * 2, [x, z] = xz(bu + 0.3 * Math.cos(t), 2.6 + 0.3 * Math.sin(t));
    p.m.paint(dim(body, 0.75)).box(x, p.Y + bg + 0.08, z, 0.03, 0.7, 0.03, UX, UZ, 3);
  }
  p.cyl(IRON, bu, 2.6, bg + 0.85, bg + 0.92, 0.32, 14);
  p.cyl(IRON, bu, 2.6, bg + 0.92, bg + 1.08, 0.32, 14, 0.14);
  p.cyl(paint(0x111111), bu, 2.6, bg + 1.08, bg + 1.085, 0.11, 10);
  for (let i = 0; i < 3; i++) {
    const bu2 = 0.9 + i * 0.8, y = p.g(bu2, 2.2) + UP - 0.05;
    const path: P3[] = [p.p(bu2, y, 1.8), p.p(bu2, y + 0.75, 1.8), p.p(bu2, y + 0.85, 1.9), p.p(bu2, y + 0.85, 2.4), p.p(bu2, y + 0.75, 2.5), p.p(bu2, y, 2.5)];
    p.m.paint(GALV); tube(p.m, path, 0.028, 6);
  }
}

function lower(p: Pen, brick: Surf) {
  const w = p.on(north(0, LEN, 0)), D = 0.22;
  const skin = (a: number, b: number, lo = -1.2, hi = SOF) => w.blk(brick, a, b, lo, hi, D, true);
  const ds = 47.5, dg = w.g(ds) + UP;
  skin(B1, ds - 0.54); skin(ds + 0.54, C0 + 0.5); skin(ds - 0.54, ds + 0.54, dg + 2.21); skin(C1 - 0.6, C1);
  w.door(ds, dg, LEAF, 0.96, 0.06);
  if (p.lod < 2) w.off(D).pack(ds, dg + 2.4);
  const n = 3, bay = (C1 - 0.6 - (C0 + 0.5) + 0.5) / n;
  for (let i = 0; i < n; i++) {
    const a = C0 + 0.5 + i * bay, b = a + bay - 0.5, g = w.g((a + b) / 2) + UP, lo = g + 0.45, hi = SOF - 0.15;
    if (i < n - 1) skin(b, b + 0.5);
    skin(a, b, hi);
    const film = (x0: number, x1: number, k: number) => {
      w.filmed(x0, x1, lo, hi, k, ALU, FILM, D, 0.16, 'open');
      if (p.near) w.coat(0xb04a40, x0, x1, g - 0.1, lo, 0.09); else w.face(KICK, x0, x1, -1.2, lo, 0.08);
      if (p.lod > 1) return;
      const s = (x1 - x0) / k;
      w.blk(ALU, x0, x1, lo - 0.05, lo, 0.13, false, 0.08);
      w.blk(ALU, x0, x1, g - 0.1, g + 0.07, 0.13, false, 0.08);
      for (let j = 0; j <= k; j++) {
        const x = Math.min(x1 - 0.03, Math.max(x0 + 0.03, x0 + j * s));
        w.blk(ALU, x - 0.03, x + 0.03, g, lo, 0.13, false, 0.08);
       
      }
    };
    if (i !== 1) { film(a, b, 3); continue; }
    const c = (a + b) / 2, hw = 0.56;
    film(a, c - hw, 1); film(c + hw, b, 1);
    const fit = craftDoor(p.k, { e: w.e, s0: c - hw, s1: c + hw, y0: g, y1: hi }, {
      kind: 'storefront', color: ALU, inside: true, leaves: 1, handle: 'pull', latch: 'right', transom: hi - g - 2.05 - 0.13, o: 0.04, depth: 0.1, keep: true,
    });
    if (fit && p.near && p.k.fine) w.sheen(FILM, c - hw, c + hw, g, hi, fit.glass + 0.006, 7);
    if (p.near) Signs.board(w.signs, [{ text: 'FOR LEASE', face: 'bold' }, { text: '12,163 sq ft retail', face: 'sans', size: 0.55, gap: 0.3 }], (a + c - hw) / 2, lo + 1.2, 1.3, 0.8, { bg: 0xf3f2ee, fg: 0x012169, head: { bg: 0x012169, h: 0.12 }, foot: { text: '107 W Green St', bg: 0x012169, h: 0.2 }, o: 0.075 });
  }
  const ends: [Wall, number][] = [[p.on(east(0, D1, BAND)), BAND - D1], [p.on(west(LEN, D2, BAND)), BAND - D2]];
  for (const [q, l] of ends) {
    q.face(brick, 0, l, -1.2, SOF, 0.015);
    q.quad(COPING, [[0, SOF, PROUD], [l, SOF, PROUD], [l, SOF - 0.12, 0.015], [0, SOF - 0.12, 0.015]], [0, -1, 1]);
  }
  p.on(south(LEN - 1.7, LEN, BAND)).face(brick, 0, 1.7, -1.2, SOF, 0.015);
  bollards(p);
}
function bollards(p: Pen) {
  const h = Garage.frame(p.k, north(0, LEN, 0));
  for (const u of BOLLARDS) Garage.bollard(h, u, { kind: 'pipe', surf: paint(0xe0b21c), r: 0.075, out: 1.5, y: p.g(u, -1.5) + lift(u, -1.5), band: false, h: 0.95 });
}

function driveThrough(p: Pen, tan: Surf, brick: Surf, w: Wall, s: (v: number) => number) {
  const a = -OUT, b = 0.05, C = 0.2;
  p.box(tan, a, V0, b, V1, UNDER, LID, 3);
  p.lid(paint(0x4a4b4e, SURF.membrane), a, V0, b, V1, LID);
  p.lid(CEIL, a + C, V0 + C, b, V1 - C, UNDER - C, -1);
  const sides: [Wall, number][] = [[p.on(east(a, V0, V1)), V1 - V0], [p.on(north(a, b, V0)), OUT], [p.on(south(a, b, V1)), OUT]];
  const lip = dim(CEIL, 0.95);
  sides[0][0].chamfer(lip, 0, V1 - V0, UNDER, 0, C, 1, 1);
  sides[1][0].chamfer(lip, 0, b - a, UNDER, 0, C, 1, 0);
  sides[2][0].chamfer(lip, 0, b - a, UNDER, 0, C, 0, 1);
  for (const [q, l] of sides) coping(q, -0.07, l + 0.07, LID + 0.06, 0, -0.25);
  for (const v of [V0 + 0.5, V1 - 0.5]) {
    const u = a + 0.5, g = p.g(u, v);
    p.box(brick, u - 0.35, v - 0.35, u + 0.35, v + 0.35, g - 0.4, UNDER + 0.02, 3);
    if (p.near) p.box(CONC, u - 0.38, v - 0.38, u + 0.38, v + 0.38, g - 0.4, g + 0.45, 1);
  }
  if (p.lod > 1) return;
  for (const [q, l] of sides) {
    groove(q, tan, 0, l, 4.15, 0); groove(q, tan, 0, l, 5.45, 0);
    if (!p.near && l < 6) { q.face(paint(RED), 0.6, l - 0.6, 4.7, 5.0, 0.02); continue; }
    Signs.lettering(q.signs, 'Drive-Thru Pharmacy', l / 2, 4.86, { face: 'bold', h: 0.4, w: l - 1.4, style: p.near ? 'channel' : 'flat', depth: 0.07, color: RED, side: 0x7a0c18, lit: true, on: tan, keep: 0.4 });
  }
  const gm = p.g(a + 0.5, (V0 + V1) / 2);
  p.box(CONC, a + 0.1, V0 - 0.6, a + 0.9, V1 + 0.6, gm - 0.6, gm + 0.15);

  const c = s((V0 + V1) / 2), g = w.g(c), D = 0.16, lo = g + 1.2, hi = g + 2.55;
  w.blk(brick, c - 1.7, c - 1.1, g - 0.5, UNDER, D, true); w.blk(brick, c + 1.1, c + 1.7, g - 0.5, UNDER, D, true);
  w.blk(brick, c - 1.1, c + 1.1, g - 0.5, lo, D, true); w.blk(brick, c - 1.1, c + 1.1, hi, UNDER, D, true);
  w.glazing(c - 1.1, c + 1.1, lo, hi, 2, ALU, 0, D, 0.14, 'open');
  const f = w.off(D);
  f.blk(ALU, c - 0.4, c + 0.4, g + 0.8, g + 1.12, 0.3, true);
  for (const v of [V0 + 2.5, V1 - 2.5]) soffitLight(p, -2.3, v, UNDER - C, 0xe6eeff);
  if (!p.near) return;
  f.blk(ALU, c - 0.3, c + 0.3, g + 0.84, g + 1.08, 0.42, false, 0.3);
  f.box(IRON, c - 0.15, c + 0.15, g + 1.0, g + 1.03, 0.42, 0.46);
  f.blk(IRON, c + 1.25, c + 1.5, g + 1.3, g + 1.7, 0.08);
  f.face(GALV, c + 1.3, c + 1.45, g + 1.45, g + 1.62, 0.085);
  const posts = Garage.frame(p.k, east(a + 0.5, V0 - 1, V1 + 1));
  for (const x of [0.7, V1 - V0 + 1.3]) Garage.bollard(posts, x, { y: gm + 0.15, band: false, h: 0.95 });
  const bar = Garage.frame(p.k, south(a + 0.9, -0.1, V1 - 0.7)), gb = p.g(-2.2, V1);
  Garage.clearanceBar(bar, 0.1, 4.1, { y: gb, clear: 3.05, from: UNDER - C, text: 'CLEARANCE 10 FT' });
}

const REAR: [number, Garage.ServiceKind, string][] = [[14, 'steel', ''], [30, 'pair', 'DELIVERIES'], [59.5, 'louvre', ''], [70, 'pair', 'EMPLOYEES']];
const DOCK = 48, BINS = 43.2, BIN_D = 1.5;
const recesses = new WeakMap<Model, Garage.Recess[]>();
const GEAR = paint(0x9a9e9c), YEL = paint(0xd9a91c);

function bins(S: Wall, brick: Surf) {
  Garage.enclosure(S.yard, BINS, { width: 4.4, depth: BIN_D, h: 1.9, surf: brick, gate: 'slats', gateSurf: paint(0x5a4a3e, SURF.metal) });
  for (const s of [BINS - 2.5, BINS + 2.5]) Garage.bollard(S.yard, s, { out: BIN_D - 0.1, band: false });
}

function service(S: Wall, x: number) {
  const g = S.g(x), p = S.pen;
  S.blk(CONC, x - 2.6, x + 3.4, g - 0.4, g + 0.12, 0.9, true);
  S.blk(GEAR, x - 2.4, x - 0.2, g + 0.12, g + 2.3, 0.6, true);
  S.blk(dim(GEAR, 0.9), x - 2.45, x - 0.15, g + 2.3, g + 2.38, 0.66);
  S.blk(GEAR, x + 0.1, x + 2.0, g + 1.0, g + 1.9, 0.22, true, 0.05);
  S.blk(GEAR, x + 2.3, x + 3.1, g + 0.9, g + 2.1, 0.28, true);
  for (const s of [x - 1.8, x - 1.5, x - 1.2]) S.blk(GALV, s - 0.05, s + 0.05, g - 0.2, g + 0.2, 0.4, false, 0.3);
  for (const s of [x + 0.6, x + 1.5, x + 2.7]) S.blk(GALV, s - 0.04, s + 0.04, g + 1.9, DECK + 0.3, 0.12, false, 0.04);
  if (!p.near) return;
  for (let i = 0; i < 3; i++) {
    const a = x - 2.35 + i * 0.72;
    S.blk(dim(GEAR, 1.06), a, a + 0.66, g + 0.25, g + 2.2, 0.62, false, 0.6);
    S.blk(IRON, a + 0.55, a + 0.58, g + 1.1, g + 1.3, 0.66, false, 0.62);
    S.face(paint(0x55585a, SURF.louver), a + 0.12, a + 0.5, g + 0.4, g + 0.7, 0.626);
    S.face(YEL, a + 0.2, a + 0.42, g + 1.6, g + 1.75, 0.626);
  }
  S.blk(GEAR, x - 0.2, x + 0.1, g + 1.5, g + 1.75, 0.2); S.blk(GEAR, x + 2.0, x + 2.3, g + 1.5, g + 1.7, 0.18);
  S.blk(dim(GEAR, 0.85), x + 0.1, x + 2.0, g + 1.95, g + 2.2, 0.2, true);
  for (let i = 0; i < 4; i++) {
    const s = x + 0.35 + i * 0.47;
    S.boss(paint(0x6f7375), s, g + 1.5, [[0.14, 0.22], [0.14, 0.26], [0, 0.26]]);
    S.boss(paint(0xc8ccca), s, g + 1.5, [[0.1, 0.26], [0.1, 0.36], [0.07, 0.39], [0, 0.39]]);
    S.blk(GALV, s - 0.025, s + 0.025, g + 0.1, g + 1.0, 0.14, false, 0.09);
  }
  S.blk(paint(RED), x + 3.1, x + 3.14, g + 1.5, g + 1.8, 0.2, false, 0.12);
  S.face(IRON, x + 2.4, x + 3.0, g + 1.0, g + 1.02, 0.285);
  if (p.close) for (const y of [g + 3, g + 4.5]) for (const s of [x + 0.6, x + 1.5, x + 2.7]) S.blk(IRON, s - 0.08, s + 0.08, y, y + 0.04, 0.13);
}

function gas(S: Wall, s: number) {
  const g = S.g(s), pipe = paint(0xb09a48), body = paint(0x777c80);
  S.blk(pipe, s - 0.04, s + 0.04, g + 1.1, DECK + 0.38, 0.12, true, 0.04);
  S.blk(body, s - 0.25, s + 0.25, g + 0.55, g + 1.1, 0.4, true, 0.1);
  if (!S.near) return;
  S.blk(pipe, s - 0.04, s + 0.04, g - 0.2, g + 0.55, 0.28, false, 0.2);
  S.blk(pipe, s - 0.9, s, g + 1.3, g + 1.37, 0.12, false, 0.05);
  S.boss(body, s - 0.9, g + 1.33, [[0.16, 0.05], [0.16, 0.14], [0.06, 0.22], [0, 0.24]]);
  S.face(paint(0xdddddd), s - 0.12, s + 0.12, g + 0.85, g + 0.98, 0.406);
  S.blk(paint(RED), s - 0.12, s + 0.12, g + 0.35, g + 0.39, 0.32, false, 0.28);
}

const BED_V = 19.3, BED_L = 3.3, BED_O = 4.7;
function bed(E: Wall) {
  const p = E.pen, c = E.e.len - (BED_V - BAND), n = p.near ? 32 : 10, g = E.g(c, 2), K = 0.18, T = g + 0.18;
  const at = (i: number, inset: number, y: number): P3 => {
    const t = (Math.PI * i) / n;
    return [c - (BED_L - inset) * Math.cos(t), y, -0.1 + (BED_O + 0.1 - inset) * Math.sin(t)];
  };
  const rim = (inset: number) => Array.from({ length: n + 1 }, (_, i): [number, number, number, number] => {
    const t = (Math.PI * i) / n, [s, , o] = at(i, inset, 0), ds = -Math.cos(t) / BED_L, dO = Math.sin(t) / BED_O, l = Math.hypot(ds, dO);
    return [s, o, ds / l, dO / l];
  });
  E.ribbon(dim(CONC, 0.92), rim(0), g - 0.3, T);
  if (p.near) E.ribbon(dim(CONC, 0.8), rim(K), T - 0.06, T, -1);
  const soil = paint(0x4a3a2c, SURF.gravel);
  for (let i = 0; i < n; i++) {
    E.quad(CONC, [at(i, 0, T), at(i + 1, 0, T), at(i + 1, K, T), at(i, K, T)], [0, 1, 0]);
    E.quad(soil, [[c, T - 0.05, -0.1], at(i, K, T - 0.05), at(i + 1, K, T - 0.05)], [0, 1, 0]);
  }
}

function body(p: Pen, tan: Surf, brick: Surf) {
  const walls = p.k.detail.walls;
  const find = (nx: number, nz: number) => walls.find((w) => w.e.nx * nx + w.e.nz * nz > 0.9)!.e;
  const eE = find(1, 0), eS = find(0, 1), eW = find(-1, 0);
  const E = p.on(eE), S = p.on(eS), W = p.on(eW);
  const sv = (v: number) => eE.len - (v - BAND);
  driveThrough(p, tan, brick, E, sv);
  const cuts = recesses.get(p.k.model) ?? [], host = Garage.frame(p.k, eS);
  cuts.forEach((r, i) => {
    if (i < REAR.length) {
      const [s, kind, text] = REAR[i];
      Garage.serviceDoor(host, r, { kind, surf: LEAF, frame: BRONZE, reader: i === 0 || i === 3, canopy: i % 2 ? 0.9 : false, text: text || undefined });
      S.wash(s, r.y + 2.5, 0.4, { range: 4.5, intensity: 1.2 });
    } else {
      Garage.garageDoor(host, r, { kind: 'rollup', surf: paint(0xb8b4aa), frame: BRONZE, lamp: true, bollards: true, apron: 1.2 });
      S.wash(r.s, r.y + 3.6, 0.4, { range: 6, intensity: 1.4 });
    }
  });
  if (p.lod > 1) return;
  eifs(E, tan, 0, eE.len, -1.0, DECK + 0.3, SKIN, 3);
  for (const v of [12, 17.5, 23]) joint(E, tan, sv(v), -0.5, DECK + 0.3, SKIN);
  for (const v of [11, 24]) E.off(SKIN).pack(sv(v), 4.6);
  bed(E);
  W.pack(5, 4.8); W.pack(24, 4.8);
  W.blk(paint(0xd8d8d4), 15.6, 16.5, 2.6, 3.3, 0.03);
  W.spout(eW.len - 2, DECK + 0.1);
  const L = eS.len;
  for (const s of [1.2, 39.5, L - 0.8]) S.spout(s, DECK + 0.1);
  service(S, L - 5.6);
  bins(S, brick);
  gas(S, 37.6);
  const gd = S.g(DOCK);
  S.blk(BRONZE, DOCK - 2.1, DOCK + 2.1, gd + 3.95, gd + 4.1, 1.1, true);
  if (!p.near) return;
  for (const s of [DOCK - 1.9, DOCK + 1.9]) S.beam(BRONZE, [s, gd + 4.1, 1.0], [s, gd + 5.0, 0], 0.03);
  for (const s of [DOCK - 1.75, DOCK + 1.75]) S.blk(IRON, s - 0.12, s + 0.12, gd + 0.9, gd + 1.5, 0.14, true);
  S.blk(paint(RED), DOCK + 2.4, DOCK + 2.7, gd + 2.6, gd + 2.9, 0.12, true);
  const gf = S.g(64);
  S.blk(paint(0xa8231c), 63.9, 64.1, gf - 0.2, gf + 0.8, 0.3, true, 0.1);
  S.blk(paint(0xa8231c), 63.75, 64.25, gf + 0.8, gf + 1.0, 0.32, true);
  for (const s of [63.85, 64.15]) S.boss(paint(0xb08d4a, SURF.metal), s, gf + 0.9, [[0.07, 0.32], [0.07, 0.45], [0, 0.45]], 8);
  S.boss(paint(0xa8231c), 64, gf + 3.2, [[0.16, 0], [0.15, 0.06], [0.08, 0.11], [0, 0.12]]);
  const gt = S.g(20);
  S.blk(paint(0xb8b2a2), 19.6, 20.4, gt + 1.0, gt + 2.0, 0.25, true);
  S.blk(GALV, 19.97, 20.03, gt - 0.2, gt + 1.0, 0.1, false, 0.04);
  S.blk(GALV, 20.4, 29, gt + 2.9, gt + 2.95, 0.08, false, 0.03);
  S.blk(GALV, 20.37, 20.42, gt + 2.0, gt + 2.95, 0.08, false, 0.03);
  for (const [s, y, w, h] of [[8, 4.2, 1.2, 0.8], [24, 4.4, 0.9, 0.7], [66.5, 4.2, 1.2, 0.8]]) S.vent(s, y, w, h);
  for (const [s, y] of [[18, 4.6], [34, 4.6], [56.8, 4.4]]) S.outlet(s, y, 0.6);
  W.vent(28, 4.2, 0.9, 0.7);
  const l = 54;
  for (const s of [l - 0.25, l + 0.25]) { S.box(GALV, s - 0.025, s + 0.025, 2.6, DECK + 1.6, 0.18, 0.23); S.box(GALV, s - 0.025, s + 0.025, DECK + 1.55, DECK + 1.6, -0.5, 0.23); }
  for (let y = 2.7; y < DECK + 0.7; y += p.close ? 0.3 : 0.6) S.box(GALV, l - 0.25, l + 0.25, y, y + 0.03, 0.19, 0.22);
  for (const y of [3, 5.5]) for (const s of [l - 0.25, l + 0.25]) S.box(GALV, s - 0.02, s + 0.02, y, y + 0.04, 0, 0.2);
  S.blk(dim(GALV, 0.8), l - 0.28, l + 0.28, 2.6, 3.8, 0.27, true, 0.24);
}

const RUST = 0x7a6658, PALE = 0xb9bdbb;
const UNITS: [number, number, number, number, number, number, number][] = [
  [74.3, 10, 4.0, 2.1, 1.6, 0, RUST], [74.3, 31, 4.0, 2.1, 1.6, 0, RUST], [59.6, 10, 4.0, 2.1, 1.6, 0, RUST], [59.6, 31, 4.0, 2.1, 1.6, 0, RUST],
  [43.2, 18.5, 3.6, 2.4, 1.6, 0, PALE], [43.2, 23.5, 3.6, 2.4, 1.6, 0, PALE], [12.8, 13.5, 3.2, 2.0, 1.8, 1, PALE], [13, 33.5, 3.0, 1.8, 1.5, 1, PALE],
];
function roof(p: Pen) {
  const [x, z] = xz(0, 0), deck = p.k.detail.style.deck, f = new Frame(p.m, x, p.Y + DECK, z, -UX, -UZ);
  f.lite = !p.close;
  UNITS.forEach(([u, v, l, d, h, t, c], i) => {
    const q = f.at(-u, 0, v, t), seed = 0.11 + i * 0.1;
    if (p.near && p.k.fine) rtu(q, l, h, d, deck, 0, seed, c); else rtuFar(q, l, h, d, seed, c, p.lod > 1 ? 0.6 : 0);
  });
  if (!p.near) return;
  for (const v of [20.5, 24.5, 28, 33]) condenser(f.at(-48.6, 0, v, 1), 1.2, v / 40);
  flue(f.at(-64, 0, 22.5), 1.8, 0.25);
  mushroom(f.at(-10, 0, 16.5), 0.45); mushroom(f.at(-26, 0, 36), 0.4);
  hatch(f.at(-27, 0, 38), deck);
  for (const [u, v] of [[20, 20], [33, 12], [36, 30], [66, 16], [70, 24], [22, 28]] as Q[]) stackVent(f.at(-u, 0, v), 0.5);
  pipeRun(f, [[-44.9, 39], [-46.3, 39], [-46.3, 13], [-59.6, 13], [-59.6, 11.2]], 0xa89448, 0.04, 0.2, false);
}

export default {
  id: 'osm:way/218666794',
  style(st, { model }) {
    st.feat = new Set([...st.feat, 'no_clutter']); st.cornice = 0;
    if (st.wall.s === SURF.stucco) st.wall = { c: st.wall.c, s: SURF.plain };
    for (const q of model.masses) if (q.part === 1) q.y1 = model.base + DECK;
  },
  noPosters: true,
  arrange(city, model, reg) {
    const main = model.detail?.[model.masses.findIndex((q) => q.part === 0)];
    for (const w of main?.walls ?? []) for (const r of w.runs) if (r.own) r.hide = Math.max(r.hide, model.base + TOP);
    const rear = main?.walls.find((w) => w.e.nz > 0.9);
    if (rear) {
      const made = [...REAR.map(([s, kind]) => Garage.recess(city, model, { wall: rear, s }, { width: kind === 'pair' ? 1.8 : 0.95, h: 2.15, depth: 0.14 })),
        Garage.recess(city, model, { wall: rear, s: DOCK }, { width: 3, h: 3.2, depth: 0.2 })];
      if (made.every((r) => r)) recesses.set(model, made as Garage.Recess[]);
    }
    const d = model.detail?.[model.masses.findIndex((q) => q.part === 1)];
    if (!d) return;
    const own = cloneStyle(d.style);
    reg(d, own);
    for (const w of d.walls) if (w.style === d.style) w.style = own;
    d.style = { ...d.style, cornice: 0.001 };
    reg(d, d.style);
  },
  draw(k: MassSite) {
    const D = k.model.detail!, M = k.model.masses;
    const brick = D[M.findIndex((q) => q.part === 0)].style.wall, tan = D[M.findIndex((q) => q.part === 1)].style.wall;
    const p = new Pen(k);
    if (k.mass.part === 0) { body(p, tan, brick); roof(p); return; }
    front(p, tan);
    if (!hasModelledFront('cvs-pharmacy')) entrance(p, tan, brick);
    walks(p, brick);
    lower(p, brick);
    if (k.lod > 1) return;
    underCover(p);
    k.castLight(p.p((C1 + LEN) / 2, 2.2, 1.2), { color: 0xffe2b8, intensity: 1.2, range: 10 });
    k.castLight(p.p(-2.3, UNDER - 0.8, (V0 + V1) / 2), { color: 0xe6eeff, intensity: 2, range: 10 });
  },
  collide(k: MassSite) {
    const p = new Pen(k), c = (u0: number, v0: number, u1: number, v1: number, h = SOF) => { const g = p.g((u0 + u1) / 2, (v0 + v1) / 2); p.box(CONC, u0, v0, u1, v1, g - 0.5, h > 3 ? h : g + h, 3); };
    if (k.mass.part === 0) {
      for (const v of [V0 + 0.5, V1 - 0.5]) c(-OUT + 0.15, v - 0.35, -OUT + 0.85, v + 0.35, UNDER);
      const rear = k.detail.walls.find((w) => w.e.nz > 0.9);
      if (rear) {
        const S = p.on(rear.e), x = rear.e.len - 5.6, g = S.g(x);
        bins(S, CONC);
        for (const s of [DOCK - 1.8, DOCK + 1.8]) Garage.bollard(S.yard, s, { out: 0.35 });
        S.box(CONC, x - 2.4, x - 0.2, g - 0.5, g + 2.3, 0, 0.6);
      }
      return;
    }
    for (const u of POSTS) c(u - 0.12, 0.18, u + 0.12, 0.42);
    for (const u of PIERS) { const h = u > 80 ? 0.25 : 0.45; c(u - h, 0.5 - h, u + h, 0.5 + h); }
    sidewalk(p, true);
    bollards(p);
    c(A1 + 8.2, 2.3, A1 + 12.2, 3.2, 2.1);
    c(A1 + 0.35, 2.3, A1 + 0.95, 2.9, 1.25);
    c(B1, -0.22, C1, 0);
  },
} satisfies Site;
