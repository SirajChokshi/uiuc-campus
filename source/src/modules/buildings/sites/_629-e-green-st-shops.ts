
import type { SiteKit } from '../realism/mf-site-kit.ts';
import { Face, NO, hash } from '../realism/brickwork-kit.ts';
import { SURF, edgeAB, type Surf } from './_api.ts';

const paint = (c: number, s: number = SURF.plain): Surf => ({ s, c });
const STONE = paint(0xbcb29c), DARK = paint(0x1e1e20);
const GLASS = 0.27, PIER = 0.45, BAND = 0.49;

function pen(k: SiteKit, x: number, z: number, width: number, floor: number) {
  const F = new Face(k.raw.m, edgeAB([x, z], [x - width, z + width * 0.0051]));
  F.lite = !(k.lod === 0 && k.fine);
  const Y = (v: number) => floor + v;
  return {
    F, Y,
    flat: (c: Surf, a: number, b: number, lo: number, hi: number, o: number, k0 = 1, k1 = k0) => F.paint(c).front(a, b, Y(lo), Y(hi), o, k0, k1),
    box: (c: Surf, a: number, b: number, lo: number, hi: number, o0: number, o1: number, skip = 0) => F.paint(c).block(a, b, Y(lo), Y(hi), o1, 0, skip, o0),
  };
}

export function shops(k: SiteKit, brick: Surf) {
  if (k.lod > 1 || k.raw.col) return;
  k.standIn('shawarma-joint', () => board(k));
  k.standIn('teamoji', () => stairDoor(k, brick));
}

function board(k: SiteKit) {
  const W = 6.311, H = 4.97, HEAD = 3.76;
  const { F, flat, box } = pen(k, -176.168, -301.065, W, 0.31);
  const o = BAND + 0.006, foot = HEAD + 0.04, rows = 8, h = (H - foot) / rows;
  const WOODS = [0x7a5c45, 0x8a6a50, 0x6c503c, 0x82644c, 0x735640, 0x8f725a];
  flat(paint(0x33261d), 0, W, foot, H, o - 0.003);
  for (let i = 0; i < rows; i++) {
    const lo = foot + i * h + 0.008, hi = foot + (i + 1) * h - 0.008;
    const cuts = F.lite ? [0, W] : [0, 0.9 + 1.6 * hash(i, 1), 3.4 + 1.8 * hash(i, 2), W];
    for (let j = 0; j + 1 < cuts.length; j++) {
      F.du = hash(i, j, 3) * 7; F.dv = hash(i, j, 4) * 7;
      flat(paint(WOODS[Math.floor(hash(i, j, 5) * WOODS.length)], SURF.wood), cuts[j] + (j ? 0.006 : 0), cuts[j + 1], lo, hi, o, 0.9, 1.05);
    }
  }
  F.du = F.dv = 0;
  const c = W / 2, mid = HEAD + 0.25;
  flat(paint(0xe6e3dc), c - 2.35, c + 2.35, mid - 0.17, mid + 0.17, o + 0.004);
  box(STONE, 0, W, HEAD - 0.16, foot, GLASS, BAND + 0.03);
}

function stairDoor(k: SiteKit, brick: Surf) {
  const W = 6.321, HEAD = 3.786, END = W + 0.2;
  const { F, flat, box } = pen(k, -182.479, -301.033, W, 0.284);
  const a = 4.95, b = 6.12, face = PIER + 0.09, back = PIER + 0.01;

  box(DARK, a - 0.1, a, -0.3, HEAD, GLASS, face, NO.bottom | NO.top);
  box(brick, b, END, -0.3, HEAD, 0, face, NO.bottom | NO.top);
  box(brick, W - 0.05, END, HEAD, 4.99, 0, PIER, NO.left | NO.bottom);

  const split = 2.75, leaf = 2.15, l0 = 5.1, l1 = 6.02;
  box(paint(0xd2a06c), a, b, split, HEAD, back, face - 0.03, NO.left | NO.right | NO.top);
  flat(paint(0xb89c70), a, b, -0.3, split, back, 1, 0.75);
  flat(paint(0x1a1716), l0 - 0.05, l1 + 0.05, 0, leaf + 0.05, back + 0.005);
  flat(paint(0x2c2725), l0, l1, 0.1, leaf, back + 0.01);
  flat(paint(0x6f6a62), l0, l1, 0, 0.1, back + 0.01);
  if (!F.lite) box(paint(0xc4c7ca, SURF.metal), l0 + 0.06, l0 + 0.2, 1.0, 1.03, back + 0.01, back + 0.06);
}
