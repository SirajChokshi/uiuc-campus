

export const clamp = (x: number, a: number, b: number) => (x > a ? (x < b ? x : b) : a);
const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a), 0, 1);
const smooth = (a: number, b: number, x: number) => { const t = ramp(a, b, x); return t * t * (3 - 2 * t); };

export const FROM = 6.5, FULL = 27;
export const MOST = 4;
export const SAME = 1.2;
export const LIGHTEST = 400;
export const LIGHTER = 0.7;

export const DEPTH = { least: 0.11, one: 0.2, most: 0.23 } as const;
export const BENDY_END = { least: 0.13, one: 0.26, most: 0.29 } as const;
export const BENDY_SIDE = { least: 0.26, one: 0.4, most: 0.44 } as const;
type Scale = { readonly least: number; readonly one: number; readonly most: number };

export function hardness(speed: number, mass = 1500) {
  const s = speed * clamp(Math.sqrt(mass / 1500), 0.85, 1.15);
  return s >= FROM ? ramp(FROM, FULL, s) : -1;
}

export const square = (into: number, slide: number) => smooth(0.2, 0.55, Math.max(0, into) / Math.max(1e-6, Math.hypot(into, slide)));

export const depthFor = (k: number) => DEPTH.least + (DEPTH.one - DEPTH.least) * clamp(k, 0, 1);
export const hardnessOf = (a: number) => ramp(DEPTH.least, DEPTH.one, a);

export function again(was: number, add: number) {
  const S = DEPTH;
  if (was >= S.most) return was;
  return Math.min(S.most, Math.max(was, add) + (S.most - S.one) * 0.5 * ramp(S.least * 0.8, S.one, Math.min(was, add)));
}

export function bendyDepth(a: number, end: boolean) {
  const S: Scale = end ? BENDY_END : BENDY_SIDE;
  if (a < DEPTH.least) return (a / DEPTH.least) * S.least;
  if (a <= DEPTH.one) return S.least + (S.one - S.least) * hardnessOf(a);
  return S.one + (S.most - S.one) * ramp(DEPTH.one, DEPTH.most, a);
}

export function scuffFor(a: number) {
  const k = (a - DEPTH.least) / (DEPTH.one - DEPTH.least);
  return a < DEPTH.least ? (a / DEPTH.least) * 0.22 : 0.22 + 0.14 * Math.min(k, 1.35);
}

export const spreadFor = (spread: number) => clamp(spread * 0.7, 0.42, 0.7);

export const sameSpot = (apart: number, spread: number) => Math.abs(apart) < Math.max(1.1, spread * 1.6);

export function covers(off: number, half: number, spread: number) {
  return 1 - smooth(spread * 0.75, spread + half + 0.3, Math.abs(off));
}

export const LAMP = { cracks: 0.2, fails: 0.4, dead: 0.7 } as const;
export const BENDY_LAMP = { cracks: 0.2, fails: 0.5, dead: 0.5 } as const;

export function lampFor(k: number, cover: number, L: { cracks: number; fails: number; dead: number } = LAMP) {
  if (cover <= 0.05) return 0;
  const crack = L.cracks + 0.06 + (L.fails - L.cracks - 0.1) * ramp(0, 0.5, k);
  if (cover >= 0.7) {
    if (k >= 0.65) return L.dead + 0.08;
    return k >= 0.4 && L.fails < L.dead ? L.fails + 0.05 + (L.dead - L.fails - 0.1) * ramp(0.4, 0.65, k) : crack;
  }
  return cover >= 0.3 && k >= 0.15 ? Math.min(crack, L.cracks + 0.04 + 0.1 * k) : 0;
}

export const LAMP_MOST = 0.85;
export function lampAgain(was: number, add: number, L: { cracks: number; fails: number; dead: number } = LAMP) {
  if (add <= 0 || was >= LAMP_MOST) return was;
  const more = was >= L.cracks ? Math.max(was, add) + 0.5 * Math.min(was, add) : Math.max(was, add);
  return Math.min(LAMP_MOST, more);
}

export const ENGINE = 0.4;
