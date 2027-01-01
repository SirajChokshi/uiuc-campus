

export interface Glow { back: [number, number, number, number]; gain: number }

export interface Sign { x: number; y: number; w: number; h: number;   cut: boolean; glows: Glow[] }

export const DRAWN = 90;
export const SUMS = 8;

export const LIN = Float64Array.from({ length: 256 }, (_, i) => { const c = i / 255; return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4; });
const STEPS = 16384;
const ENC = Float32Array.from({ length: STEPS + 1 }, (_, i) => { const v = i / STEPS; return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055); });
const shown = (v: number) => ENC[(v >= 1 ? STEPS : v * STEPS + 0.5) | 0];

export function glowOf(back: ArrayLike<number>, glow: ArrayLike<number>, at = 0): Glow | null {
  const g = Math.max(glow[at], glow[at + 1]);
  if (!(g > 0)) return null;
  const even = back[at + 3] > 1.001;
  return { back: even ? [0, 0, 0, 2] : [back[at], back[at + 1], back[at + 2], back[at + 3]], gain: Math.max(1, g) };
}

export function addGlow(list: Glow[], g: Glow | null) {
  if (!g) return;
  const same = list.filter((o) => o.back.every((v, i) => v === g.back[i]));
  if (!same.length && g.back[3] <= 1.001) list.push({ back: g.back, gain: 1 });
  if (g.gain <= 1) return;
  const strong = same.find((o) => o.gain > 1);
  if (strong) strong.gain = Math.max(strong.gain, g.gain); else list.push(g);
}

export function glower({ back: [br, bg, bb, share], gain }: Glow) {
  const span = 0.03 + (Math.max(br, bg, bb) + Math.min(br, bg, bb)) * 0.12, lo = span * 0.4, width = span * 1.5 + 0.04 - lo, even = share > 1.001;
  return (r: number, g: number, b: number, out: Float64Array | Float32Array, o = 0) => {
    const R = LIN[r], G = LIN[g], B = LIN[b];
    let k = gain;
    if (!even) {
      const x = R - br, y = G - bg, z = B - bb;
      let s = (Math.sqrt(x * x + y * y + z * z) - lo) / width;
      s = s < 0 ? 0 : s > 1 ? 1 : s;
      k *= share + (1 - share) * s * s * (3 - 2 * s);
    }
    out[o] = shown(R * k); out[o + 1] = shown(G * k); out[o + 2] = shown(B * k);
  };
}

export function fidelityOf(sums: ArrayLike<number>, texels: number, at = 0) {
  const n = sums[at + 7];
  let mse = sums[at + 3] / Math.max(1, texels);
  for (let c = 0; c < 7; c++) if (c !== 3 && n > 0) mse = Math.max(mse, sums[at + c] / n);
  return mse > 0 ? 10 * Math.log10(65025 / mse) : 99;
}
