
import { DECK, REACH } from './deal.ts';

export const RUN = 0.5, CLUSTER = 0.4;
export const RUN_LEN = 0.35, CLUSTER_W = 1.1, CLUSTER_H = 0.24;
export const FADE = { from: 0.9, to: 1.8, gone: 5 } as const;

const MIX: [number, number, number, number][] = [
  [0.0, 0.76, 0.68, 0.66],
  [0.12, 0.82, 0.74, 0.72],
  [0.16, 1.0, 0.84, 0.77],
  [0.4, 1.03, 0.9, 0.84],
  [0.46, 1.0, 1.0, 1.0],
  [0.62, 1.03, 1.04, 1.05],
  [0.68, 1.1, 1.18, 1.25],
  [1.0, 1.16, 1.28, 1.38],
];

const zAt = (i: number) => ((i + 0.5) / DECK) * 2 * REACH - REACH;
const card = (z: number) => Math.max(0, Math.min(DECK - 1, Math.floor(((z + REACH) / (2 * REACH)) * DECK)));
export const OWN = Math.sqrt(1 - RUN * RUN - CLUSTER * CLUSTER);

function colourAt(q: number) {
  let i = 1;
  while (i < MIX.length - 1 && MIX[i][0] < q) i++;
  const a = MIX[i - 1], b = MIX[i], t = (q - a[0]) / (b[0] - a[0]);
  return [1, 2, 3].map((c) => a[c] + (b[c] - a[c]) * t);
}

export function mottledDeck(): number[] {
  const rest = Math.sqrt(1 - CLUSTER * CLUSTER), zs = Array.from({ length: DECK }, (_, i) => zAt(i));
  const own = zs.map((z) => Math.exp((-z * z) / 2)), tot = own.reduce((a, b) => a + b, 0), field = own.map((w) => w / tot);
  const hist = new Float64Array(DECK);
  for (let b = 0; b < DECK; b++) if (field[b]) zs.forEach((e, j) => { hist[card(CLUSTER * zs[b] + rest * e)] += (field[b] * own[j]) / tot; });
  const all = hist.reduce((a, b) => a + b, 0);
  let acc = 0;
  const cards = Array.from(hist, (h) => { const q = (acc + h / 2) / all; acc += h; return colourAt(q); });
  for (let c = 0; c < 3; c++) { const m = cards.reduce((a, k, i) => a + k[c] * hist[i], 0) / all; for (const k of cards) k[c] /= m; }
  const means = zs.map((g) => {
    const s = [0, 0, 0];
    zs.forEach((e, j) => { const k = cards[card(CLUSTER * g + rest * e)]; for (let c = 0; c < 3; c++) s[c] += (k[c] * own[j]) / tot; });
    return s;
  });
  return [...cards, ...means].flatMap((k) => [1, k[0] - 1, k[1] - 1, k[2] - 1]);
}

const hash = (x: number, y: number, s: number) => {
  let h = Math.imul(x + 0x9e3779b9, 0x85ebca6b) ^ Math.imul(y + 0x7f4a7c15, 0xc2b2ae35) ^ Math.imul(s + 0x165667b1, 0x27d4eb2f);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 4294967296;
};
const draw = (x: number, y: number, s: number) => (hash(x, y, s) + hash(x, y, s + 1) + hash(x, y, s + 2) - 1.5) * 2;

export function mottledAt(deck: number[], x: number, y: number, course: number) {
  const row = Math.floor(y / course);
  const band = Math.floor(y / CLUSTER_H + hash(Math.floor(x / 0.4), 1, 11) * 0.5);
  const cell = Math.floor(x / CLUSTER_W + hash(band, 2, 12) + hash(row, 3, 13) * 0.3);
  const run = Math.floor(x / ((1 + hash(row, 4, 10)) * RUN_LEN) + hash(row, 0, 10));
  const i = card(CLUSTER * draw(cell, band, 20) + RUN * draw(run, row, 30) + OWN * draw(Math.floor(x * 100), row, 40)) * 4;
  return [deck[i + 1] + 1, deck[i + 2] + 1, deck[i + 3] + 1];
}
