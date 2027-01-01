
import type { Face } from '../realism/brickwork-kit.ts';
import { carries } from '../realism/mf-palette.ts';
import type { Surf } from './_api.ts';

const TILE = 1.6256, LONG = TILE / 8, TALL = TILE / 24;
const BED = 0.012;
const CLEAR = 0.012;
const BROAD = 0.88;
const FLAT = -1;

export const laid = (id: string, brick: Surf) => carries(id, brick.s);

export const gridOf = (foot: number) => Math.ceil(foot / TILE) * TILE - foot;

function onEnd(n: number, seed: number) {
  const u0 = (seed % 8 + 0.5) * LONG + CLEAR, u1 = (seed % 8 + 1) * LONG - CLEAR, v0 = ((seed * 37) % 480) * TALL;
  return (t: number, q: number): [number, number] => [u0 + (u1 - u0) * q, v0 + t * n * TALL];
}

const mortar = (t: number, q: number): [number, number] => [t, 5 * TALL + (q - 0.5) * 0.004];

export function run(F: Face, len: number, wide: number, o: number, seed: number, at: (t: number, q: number) => [number, number], segs = 1, from = 0, to = 1) {
  const uv = onEnd(Math.max(1, Math.round((len * BROAD) / TALL)), seed), e = BED / wide, was = F.m.style;
  F.m.style = FLAT;
  const band = (q0: number, q1: number, map: (t: number, q: number) => [number, number]) => {
    const first = F.m.nv;
    for (let i = 0; i <= segs; i++) {
      const t = from + ((to - from) * i) / segs;
      for (const k of [0, 1]) { const [s, y] = at(t, k ? q1 : q0); F.v(s, y, o, 0, 0, 1, 1, ...map(t, k)); }
      if (i) { const v = first + 2 * i; F.m.q(v - 2, v, v + 1, v - 1); }
    }
  };
  const bed = (t: number, q: number) => mortar(t * len, q);
  band(0, e, bed); band(e, 1 - e, uv); band(1 - e, 1, bed);
  F.m.style = was;
}

export const course = (F: Face, a: number, b: number, lo: number, hi: number, o: number, from = a, to = b) =>
  run(F, b - a, hi - lo, o, Math.round(lo * 10 + a), (t, q) => [a + (b - a) * t, lo + (hi - lo) * q], 1, (from - a) / (b - a), (to - a) / (b - a));

export function single(F: Face, i0: number, s0: number, s1: number, y0: number, y1: number, seed: number) {
  const { e, m } = F, f = m.f, row = 2 * (seed % 12) + 24;
  for (let i = i0; i < m.nv; i++) {
    const q = i * 10, s = (f[q] - e.a[0]) * e.tx + (f[q + 2] - e.a[1]) * e.tz;
    f[q + 6] = (3 + 0.12 + 0.76 * ((f[q + 1] - y0) / (y1 - y0))) * LONG;
    f[q + 7] = (row + 0.25 + 0.5 * ((s - s0) / (s1 - s0))) * TALL;
    f[q + 9] = FLAT;
  }
}
