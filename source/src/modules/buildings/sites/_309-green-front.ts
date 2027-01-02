import { SURF, shade } from './_api.ts';
import * as craft from '../realism/mf-craft-rails.ts';
import { S, dim, PRECAST, DARK, LAMP, HEAD, FOOT, ALL, POST, Pen } from './_309-green-kit.ts';

const VINYL = S(0xd6d9da);
const CLOTH = S(0x8f9294), HEM = S(0x5c6064);

export function downlight(P: Pen, s: number, h: number, o: number) {
  P.disc(LAMP, s, h - 0.02, o, 0.11, P.close ? 10 : 6, -1);
}

export function roller(P: Pen, a: number, b: number, top: number, drop: number, o: number) {
  const lo = top - drop;
  P.grad(CLOTH, a + 0.06, b - 0.06, lo, top, o + 0.008, shade(CLOTH.c, 0.9), shade(CLOTH.c, 0.72));
  if (P.close) P.q(HEM, a + 0.06, b - 0.06, lo - 0.025, lo + 0.01, o + 0.012);
}

export function bikeDecal(P: Pen, s: number, h: number, o: number) {
  const z = o + 0.01, w = 0.028, r = 0.17, n = P.close ? 12 : 8;
  const A: [number, number] = [s - 0.27, h], E: [number, number] = [s + 0.27, h], B: [number, number] = [s - 0.03, h - 0.01], C: [number, number] = [s - 0.11, h + 0.26], D: [number, number] = [s + 0.18, h + 0.25];
  P.ring(VINYL, A[0], A[1], r, w, z, n); P.ring(VINYL, E[0], E[1], r, w, z, n);
  const l = (p: [number, number], q: [number, number]) => P.stroke(VINYL, p[0], p[1], q[0], q[1], w, z + 0.002);
  l(A, B); l(A, C); l(B, C); l(C, D); l(B, D); l(D, E);
  l(C, [s - 0.13, h + 0.33]); l([s - 0.2, h + 0.34], [s - 0.06, h + 0.34]);
  l(D, [s + 0.16, h + 0.34]); l([s + 0.16, h + 0.34], [s + 0.26, h + 0.35]);
}

export function frontPier(P: Pen, a: number, b: number, y: number, o0: number, o1: number) {
  if (!P.near) { P.box(PRECAST, a, b, FOOT, HEAD, o0, o1, POST); return; }
  const clean = PRECAST.c, dirty = 0xc9c6bf;
  P.q(S(dirty, PRECAST.s), a, b, FOOT, y, o1);
  P.grad(PRECAST, a, b, y, y + 0.6, o1, dirty, clean);
  P.grad(PRECAST, a, b, y + 0.6, HEAD, o1, clean, shade(clean, 0.93));
  P.side(PRECAST, a, FOOT, HEAD, o0, o1, -1, 0.8); P.side(PRECAST, b, FOOT, HEAD, o0, o1, 1, 0.8);
}

export function entryPanel(P: Pen, s: number, y: number, o: number) {
  P.q(DARK, s - 0.04, s + 0.04, y + 1.1, y + 1.26, o + 0.08);
}

const CURB = 3.9, RAIL0 = 1.6, RAIL1 = 30.8;
const WALK = 1.0, RACK0 = 12.6, RACK1 = 16.4;
const POTS = [31.8, 33.3];
const POT_H = 0.62, TREE = 36.2;

export function curb(P: Pen, door: number) {
  if (P.far) return;
  const H = craft.frame(P.k, P.e);
  const runs: [number, number][] = [[RAIL0, door - WALK], [door + WALK, RACK0], [RACK1, RAIL1]];
  for (const [a, b] of runs) craft.guard(H, [[a, P.ground(a, CURB) - 0.03, CURB], [b, P.ground(b, CURB) - 0.03, CURB]], { kind: 'picket', h: 1.0, pitch: 2.6, gap: 0.13, surf: craft.FINISH.iron });
  const tub = S(0x4a4d52, SURF.concrete);
  for (const s of POTS) {
    const g = P.ground(s, CURB);
    if (P.k.col) { P.box(tub, s - 0.4, s + 0.4, g - 0.2, g + POT_H, CURB - 0.4, CURB + 0.4, ALL); continue; }
    P.post(tub, s, g - 0.15, CURB, 0.34, 0.46, POT_H + 0.15, P.close ? 12 : 8, false);
    if (P.close) P.post(dim(tub, 1.15), s, g + POT_H - 0.06, CURB, 0.475, 0.475, 0.07, 12, false);
    P.disc(S(0x3b2f26), s, g + POT_H, CURB, 0.47, P.close ? 12 : 8);
  }
  const tg = P.ground(TREE, CURB);
  if (!P.k.col) { P.flat(DARK, TREE - 0.6, TREE + 0.6, tg + 0.04, CURB - 0.6, CURB + 0.6); }
}
