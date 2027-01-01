

export const DECK = 64, REACH = 3;
export const NOISE = { r: 0.4975, rsd: 0.137, g: 0.5237, gsd: 0.1384, mix: 0.5, norm: 1 / 1.07 };
export const SWING = [0.8, -0.15, -0.87] as const;

export interface Blend {
    spread: number;
    dark: number; depth: number;
    gather: number;
}

const zAt = (i: number) => ((i + 0.5) / DECK) * 2 * REACH - REACH;
const card = (z: number) => Math.max(0, Math.min(DECK - 1, Math.floor(((z + REACH) / (2 * REACH)) * DECK)));

export function fieldOf(noise?: ArrayLike<number>) {
  const bins = new Float64Array(DECK);
  let k = 0;
  if (noise) for (let i = 0; i + 3 < noise.length; i += 4 * 7, k++) bins[card(((noise[i + 1] / 255 - NOISE.g) / NOISE.gsd + ((noise[i] / 255 - NOISE.r) / NOISE.rsd) * NOISE.mix) * NOISE.norm)]++;
  if (!k) for (let i = 0; i < DECK; i++) { const w = Math.exp(-(zAt(i) ** 2) / 2); bins[i] = w; k += w; }
  return bins.map((b) => b / k);
}

const own = (e: number) => { const x = e * 0.5 + 1.5; return x <= 0 || x >= 3 ? 0 : 0.5 * (x < 1 ? (x * x) / 2 : x < 2 ? (-2 * x * x + 6 * x - 3) / 2 : (3 - x) ** 2 / 2); };
const OWN = Array.from({ length: 60 }, (_, i) => { const e = -2.95 + i * 0.1; return [e, own(e) * 0.1] as const; });

export function deal(B: Blend, field: Float64Array) {
  const c = B.gather, s = Math.sqrt(1 - c * c), hist = new Float64Array(DECK);
  for (let b = 0; b < DECK; b++) if (field[b]) for (const [e, p] of OWN) hist[card(c * zAt(b) + s * e)] += field[b] * p;
  let acc = 0;
  const tot = hist.reduce((a, b) => a + b, 0);
  const cards = Array.from({ length: DECK }, (_, i) => {
    const u = (acc + hist[i] / 2) / tot;
    acc += hist[i];
    const t = B.dark > 0 ? Math.max(0, Math.min(1, (B.dark * 1.25 - u) / (B.dark * 0.5))) : 0;
    const z = Math.max(-2.2, Math.min(2.2, zAt(i)));
    return 1 + z * B.spread - t * B.depth;
  });
  const mean = cards.reduce((a, x, i) => a + x * hist[i], 0) / tot;
  for (let i = 0; i < DECK; i++) cards[i] /= mean;
  let xy = 0, xx = 0;
  for (let b = 0; b < DECK; b++) if (field[b]) {
    let f = 0, w = 0;
    for (const [e, p] of OWN) { f += cards[card(c * zAt(b) + s * e)] * p; w += p; }
    xy += field[b] * zAt(b) * (f / w - 1); xx += field[b] * zAt(b) ** 2;
  }
  return { cards: cards.flatMap((t) => [t, 0, 0, 0]), slope: xx > 0 ? xy / xx : 0 };
}
