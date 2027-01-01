
import { isBrick, shade, SURF as S, type MeshBuf, type Surf } from '../../../mesh.ts';
import type { Door, Model } from '../../../model.ts';
import type { Edge } from '../../../poly.ts';
import { ALL, B, inset, L, Pen, R, T, type Sec } from '../../facades-mesh.ts';
import { trueJamb } from '../true-doors/draw.ts';
import { dresses, isNear, mannerOf, roomOf, trimFor, type Manner, type Room } from './room.ts';

export { bareStoop, drawTrueDoor, ownLamps } from '../true-doors/draw.ts';
export { endAround } from '../true-doors/around.ts';

export type Pane = (s0: number, s1: number, y0: number, y1: number, o: number, frame: number, cols: number) => void;

const P = new Pen();
const G = 0.1, CONCRETE: Surf = { c: 0xa8a49b, s: S.concrete }, STONE: Surf = { c: 0xb3ab9c, s: S.dressed };
const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const dim = (f: Surf, k: number): Surf => ({ c: shade(f.c, k), s: f.s });
let fine = true;
const blk = (s0: number, s1: number, y0: number, y1: number, o0: number, o1: number, sides = ALL) => P.block(s0, s1, y0, y1, o0, o1, fine ? 0.015 : 0, 1, sides, 0.65);

interface E { o: Door; R: Room; how: Manner; v: number; a: number; b: number; y: number; top: number; side: number; up: number; trim: Surf; frame: Surf; pane: Pane; deep: number; grand: boolean }
interface Out { half: number; d: number }

function sweep(path: Sec[], sec: Sec[]) {
  const lines = sec.map(([t]) => (t ? inset(path, -t, false) : path));
  for (let i = 0; i < sec.length - 1; i++) {
    const o0 = sec[i][1], o1 = sec[i + 1][1];
    P.loop(lines[i], o0, lines[i + 1], o1, false, o0 < 0.02 ? 0.4 : 0.9, o1 < 0.02 ? 0.55 : 1, false, true);
  }
}

function cornice(s0: number, s1: number, y: number, d: number, h: number, k: number) {
  P.run(s0 - k * 0.5, s1 + k * 0.5, fine ? [[0, y], [d + k * 0.3, y], [d + k * 0.5, y + h * 0.3], [d + k, y + h * 0.4], [d + k, y + h * 0.85], [0, y + h]] : [[0, y], [d + k, y + h * 0.3], [d + k, y + h], [0, y + h]]);
}

function curve(c: number, r: number, sp: number, rise: number, pointed = false, n = 6): Sec[] {
  const half: Sec[] = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    let x: number, h: number;
    if (pointed && rise > r) { const R0 = (r * r + rise * rise) / (2 * r), A = Math.acos((R0 - r) / R0) * t; x = r - R0 + R0 * Math.cos(A); h = R0 * Math.sin(A); }
    else { const R0 = (r * r + rise * rise) / (2 * rise), A = Math.asin(Math.min(1, r / R0)) * (1 - t); x = R0 * Math.sin(A); h = rise - R0 + R0 * Math.cos(A); }
    half.push([c + (i === n ? 0 : x), sp + h]);
  }
  return [...half, ...half.slice(0, n).reverse().map(([x, h]): Sec => [2 * c - x, h])];
}

function bar([x0, y0]: Sec, [x1, y1]: Sec, w: number, o: number) {
  const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = (-(y1 - y0) / l) * (w / 2), ny = ((x1 - x0) / l) * (w / 2);
  P.quad([x0 - nx, y0 - ny, o, x1 - nx, y1 - ny, o, x1 + nx, y1 + ny, o, x0 + nx, y0 + ny, o], 0, 0, 1);
}

function light(E: E, s0: number, s1: number, y0: number, y1: number, cols: number, rows = 1) {
  E.pane(s0, s1, y0, y1, G, E.frame.c, cols);
  P.paint(E.frame).frame(s0, s1, y0, y1, 0.07, G + 0.06, G, 1, ALL, 0.07, fine);
  for (let i = 1; i < cols; i++) P.post(s0 + ((s1 - s0) * i) / cols, 0.06, y0 + 0.07, y1 - 0.07, G + 0.04, G, 1, !fine);
  for (let i = 1; i < rows; i++) P.rail(y0 + ((y1 - y0) * i) / rows, 0.05, s0 + 0.07, s1 - 0.07, G + 0.035, G, 1, !fine);
}

function sidelights(E: E, w: number, knee: number, rows: number) {
  for (const [s0, s1] of [[E.a - w, E.a], [E.b, E.b + w]]) {
    P.paint(E.frame);
    blk(s0, s1, E.y, E.y + knee, 0, G + 0.05, T);
    if (fine && knee > 0.4) P.front(s0 + 0.09, s1 - 0.09, E.y + 0.14, E.y + knee - 0.1, G + 0.055, 0.7, 0.5);
    light(E, s0, s1, E.y + knee, E.top, 1, rows);
  }
}

const sideFor = (E: E, w: number, most: number) => (E.grand && !E.deep && E.o.rise < 0.5 && !E.o.ramp && E.o.w <= 2.4 && E.side - w >= 0.4 ? Math.min(most, E.side - w) : 0);

function pediment(c: number, hw: number, y: number, h: number, d: number, seg: boolean, f: Surf) {
  const t = Math.min(0.16, h * 0.3), C: Sec[] = seg ? curve(c, hw, y, h, false, fine ? 6 : 3) : [[c + hw, y], [c, y + h], [c - hw, y]];
  P.paint(dim(f, 0.88)).poly(inset(C, t, false), d - 0.1, 0.7);
  P.paint(f);
  sweep(C, [[-t, d - 0.1], [-t, d + 0.06], [0, d + 0.06], [0, 0]]);
}

function fanlight(E: E, rise: number, w: number, d: number, pointed: boolean) {
  const { a, b, top } = E, c = E.o.s, r = E.o.w / 2, C = curve(c, r, top, rise, pointed, fine ? 7 : 4);
  E.pane(a, b, top, top + rise, G, E.frame.c, 1);
  P.paint(E.frame);
  P.rail(top + 0.05, 0.1, a, b, G + 0.07, G);
  sweep(C, [[-0.08, G], [-0.08, G + 0.05], [0, G + 0.05]]);
  const n = fine ? 6 : 4;
  for (let i = 1; i < n; i++) {
    const p = C[Math.round((i / n) * (C.length - 1))];
    bar(pointed ? [p[0], top + 0.08] : [c + (p[0] - c) * 0.3, top + 0.08 + (p[1] - top) * 0.3], p, 0.05, G + 0.04);
  }
  const back = d - 0.08;
  P.paint(E.trim);
  for (let i = 0; i < C.length - 1; i++) P.quad([C[i + 1][0], C[i + 1][1], back, C[i][0], C[i][1], back, C[i][0], top + rise, back, C[i + 1][0], top + rise, back], 0, 0, 1, 0.9);
  sweep(C, [[0, 0], [0, d], [Math.min(w, 0.16), d], [Math.min(w, 0.16), back]]);
}

function classic(E: E): Out {
  const { o, a, b, y, top, side, trim } = E, c = o.s, home = E.how === 'home';
  const w = Math.min(side, home ? 0.24 : E.grand ? 0.42 : 0.3), d = E.deep || (home ? 0.24 : E.grand ? 0.42 : 0.32);
  const sl = home ? 0 : sideFor(E, w + 0.08, 0.45);
  if (sl) sidelights(E, sl, 0.6, fine ? 3 : 1);
  const A = a - sl, Z = b + sl, hw = o.w / 2 + sl + w;
  let up = Math.min(E.up, E.R.up(hw + 0.1)), head = top;
  const face = d + 0.06;
  P.paint(trim);
  if (E.grand && !home && !sl && E.v % 3 === 0 && o.w <= 2.2 && up >= o.w / 2 + 0.5) {
    fanlight(E, o.w / 2, w, d, false);
    head = top + o.w / 2; up -= o.w / 2;
  } else if (E.grand && !home && up >= 1.05 && o.h <= 2.6) {
    light(E, A, Z, top, top + 0.45, Math.max(3, Math.round((Z - A) / 0.45)));
    head = top + 0.45; up -= 0.45;
  }
  P.paint(trim);
  const cap = Math.min(0.2, w * 0.7);
  for (const [s0, s1] of [[A - w, A], [Z, Z + w]]) {
    blk(s0, s1, y, head - cap, 0, d, L | R);
    blk(s0 - (s0 < A ? 0.03 : 0), s1 + (s1 > Z ? 0.03 : 0), y - 0.1, y + 0.4, 0, d + 0.05, L | R | T);
    if (fine && w > 0.22) P.front(s0 + w * 0.25, s1 - w * 0.25, y + 0.6, head - cap - 0.18, d + 0.005, 0.8, 0.6);
    P.run(s0 - (s0 < A ? 0.04 : 0), s1 + (s1 > Z ? 0.04 : 0), [[0, head - cap], [d + 0.02, head - cap], [face, head - cap * 0.4], [face, head], [0, head]]);
  }
  const co = clamp(up * 0.4, 0.1, 0.2), fr = Math.max(E.R.swallow - (head - top) - co, clamp(up * 0.45, 0.14, home ? 0.24 : 0.34));
  blk(c - hw, c + hw, head, head + fr, 0, face, L | R | B);
  if (fine && fr > 0.24) P.front(c - hw + w + 0.1, c + hw - w - 0.1, head + 0.08, head + fr - 0.08, face + 0.005, 0.8, 0.6);
  cornice(c - hw, c + hw, head + fr, face, co, E.grand ? 0.18 : 0.12);
  const crown = head + fr + co;
  const rise = Math.min(top + Math.min(E.up, E.R.up(hw + 0.1)) - crown - 0.03, hw * 0.42);
  if (E.grand && rise >= 0.35 && head - top < 0.5) pediment(c, hw + 0.06, crown, rise, face + 0.08, !home && E.v % 2 === 1, trim);
  return { half: hw + 0.05, d: face };
}

function gothic(E: E): Out {
  const { o, a, b, y, top, side, trim } = E, c = o.s;
  const w = Math.min(side - 0.08, E.grand ? 0.45 : 0.32), d = E.deep || 0.42;
  const up = Math.min(E.up, E.R.up(o.w / 2 + w + 0.1));
  const want = o.w * (E.v % 2 ? 0.65 : 0.4), rise = E.grand && o.w <= 2.6 ? Math.min(want, up - w - 0.25) : 0;
  const sec: Sec[] = [[0, 0], [0, d * 0.4], [w * 0.35, d * 0.7], [w * 0.5, d * 0.7], [w * 0.75, d], [w, d], [w, 0]];
  let lid: number;
  P.paint(trim);
  if (rise >= o.w * 0.3 && rise + 0.32 <= up) {
    fanlight(E, rise, w, d, rise > o.w / 2);
    for (const [s0, s1] of [[a - w, a], [b, b + w]]) blk(s0, s1, y, top + rise, 0, d - 0.08, L | R);
    sweep([[b, y], [b, top]], sec); sweep([[a, top], [a, y]], sec);
    lid = top + rise + 0.12;
    blk(a - w, b + w, top + rise, lid, 0, d, L | R);
  } else {
    const k = Math.max(E.R.swallow - 0.1, Math.min(w, Math.max(0.15, up - 0.2)));
    sweep([[b, y], [b, top], [a, top], [a, y]], k < w ? sec.map(([t, z]): Sec => [(t * k) / w, z]) : sec);
    lid = top + k;
  }
  const hw = o.w / 2 + w;
  P.run(c - hw - 0.08, c + hw + 0.08, [[0, lid], [d + 0.1, lid], [d + 0.1, lid + 0.08], [d - 0.04, lid + 0.18], [0, lid + 0.2]]);
  for (const k of [-1, 1]) { const x = c + k * (hw + 0.02); blk(x - 0.06, x + 0.06, lid - 0.45, lid, 0, d + 0.1, L | R | B); }
  return { half: hw + 0.08, d };
}

function portal(E: E): Out {
  const { o, a, b, y, top, side, trim } = E, c = o.s, modern = E.how === 'modern';
  const w = Math.min(side, E.grand ? (modern ? 0.34 : 0.42) : 0.28);
  const d = E.deep || (E.grand ? (modern ? 0.8 : 0.6) : 0.42);
  const sl = o.leaf === 'glass' || o.leaf === 'glazed_wood' ? sideFor(E, w, modern ? 0.75 : 0.55) : 0;
  if (sl) sidelights(E, sl, modern ? 0.12 : 0.3, 1);
  const A = a - sl, Z = b + sl, hw = o.w / 2 + sl + w;
  const up = Math.min(E.up, E.R.up(hw + 0.1));
  const tr = up >= 0.85 && o.leaf !== 'wood' ? Math.min(0.6, up - 0.4) : 0, head = top + tr;
  if (tr) light(E, A, Z, top, head, Math.max(1, Math.round((Z - A) / 1.1)));
  const h = Math.max(E.R.swallow - tr, clamp(up - tr, 0.16, E.grand ? 0.42 : 0.3));
  const brick = !modern && isBrick(E.R.wall.s) && E.v % 2 === 0 && w >= 0.3;
  P.paint(brick ? E.R.wall : trim);
  for (const [s0, s1] of [[A - w, A], [Z, Z + w]]) blk(s0, s1, y, head, 0, d, L | R);
  const lined = modern && trim.s === S.metal;
  if (lined) {
    P.paint(0x9a6b45, S.wood);
    for (const [x, k] of [[A + 0.006, 1], [Z - 0.006, -1]]) P.quad([x, y, G, x, head, G, x, head, d - 0.03, x, y, d - 0.03], k, 0, 0, 0.7, 1);
  }
  P.paint(trim);
  const over = brick ? 0.05 : 0;
  const sail = E.grand && E.R.clear > 4 && !o.ramp && h >= 0.22 && (modern || E.v % 3 !== 2) ? Math.max(d, 1.4) : d + over;
  if (sail > d + 0.1) {
    const t = Math.min(h, 0.2), x = Math.min(0.25, Math.max(0, side - sl - w));
    if (h - t > 0.04) blk(A - w - over, Z + w + over, head, head + h - t, 0, d + over, L | R | B);
    const y0 = head + h - t;
    blk(A - w - x, Z + w + x, y0, head + h, 0, sail, L | R | B | T);
    if (lined) P.paint(0x9a6b45, S.wood).quad([A - w - x + 0.06, y0 - 0.006, d, Z + w + x - 0.06, y0 - 0.006, d, Z + w + x - 0.06, y0 - 0.006, sail - 0.06, A - w - x + 0.06, y0 - 0.006, sail - 0.06], 0, -1, 0, 0.8);
  } else blk(A - w - over, Z + w + over, head, head + h, 0, d + over, L | R | B | T);
  P.paint(0xffc98a, S.lamp).quad([c - 0.25, head - 0.012, d * 0.35, c + 0.25, head - 0.012, d * 0.35, c + 0.25, head - 0.012, d * 0.65, c - 0.25, head - 0.012, d * 0.65], 0, -1, 0);
  return { half: hw + over, d };
}

export function dressSurround(m: MeshBuf, M: Model, o: Door, e: Edge, pane: Pane): number | undefined {
  const told = trueJamb(M, o);
  if (told !== null) return told;
  if (!dresses(m, M, e) || o.w > 4 || o.h > 3.4 || o.h < 1.8 || o.leaf === 'metal') return undefined;
  const st = o.wall.style, how = mannerOf(M, st);
  if (o.kind === 'stoop' && (st.arch === 'house' || st.arch === 'shed' || st.arch === 'apartment' || st.arch === 'dorm')) return undefined;
  if (how === 'home' && !o.main) return undefined;
  const Rm = roomOf(m, M, o, e, o.main ? 1.3 : 0.5);
  const least = how === 'gothic' ? 0.26 : 0.16;
  if (!Rm || Rm.side < least) return undefined;
  const y = o.ground + o.rise, top = y + o.h, trim = trimFor(st, Rm.wall, how), old = how === 'classic' || how === 'gothic' || how === 'home';
  let up = Rm.up(o.w / 2 + Math.min(Rm.side, 0.4));
  if (!o.main) up = Math.min(up, 0.9);
  const board = Rm.board;
  if (board) up = Math.min(up, board.y0 - top - 0.15);
  if (up < (o.kind === 'recess' ? 0.3 : how === 'gothic' ? 0.36 : 0.26) || up < Rm.swallow) return undefined;
  fine = isNear(m);
  const frame: Surf = o.leaf === 'glass' || !old ? { c: o.leaf === 'glass' ? o.color : 0x34373a, s: S.metal } : { c: o.color, s: S.plain };
  const E: E = { o, R: Rm, how, v: M.seed % 12, a: o.s - o.w / 2, b: o.s + o.w / 2, y, top, side: Rm.side, up, trim, frame, pane, deep: o.kind === 'recess' ? o.depth : 0, grand: o.main };
  P.on(m, e);
  const out = how === 'gothic' ? gothic(E) : old ? classic(E) : portal(E);
  const had = o.rise < 0.08 ? 0.3 : o.kind === 'recess' ? (st.arch === 'house' ? 0.2 : 0.35) : 0.4;
  if (out.half > o.w / 2 + had - 0.02) {
    P.paint(how === 'classic' || how === 'gothic' ? STONE : CONCRETE);
    const x = out.half + 0.08;
    blk(o.s - x, o.s + x, o.ground - 1.2, y - 0.005, 0, Math.max(out.d + 0.1, 0.5), L | R | T);
  }
  const s = o.s + out.half + 0.3, ly = y + 1.8;
  return old && Rm.free({ s0: s - 0.15, s1: s + 0.15, y0: ly - 0.1, y1: ly + 0.5 }) ? s : -1;
}
