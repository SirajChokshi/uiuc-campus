export const MUTE = 0.5;
export const MOST = 4;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number) => { const t = clamp01((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const GREEN = { red: [-0.05, 0.15], blue: [0.1, 0.35] } as const;

export function greenOf(r: number, g: number, b: number) {
  const k = 1 / Math.max(g, 0.01);
  return smooth(GREEN.red[0], GREEN.red[1], (g - r) * k) * smooth(GREEN.blue[0], GREEN.blue[1], (g - b) * k);
}

export const muteAt = (night: number) => MUTE * smooth(0.3, 1, night);

export function muteGain(r: number, g: number, b: number, mute: number): [number, number, number] {
  const y = 0.2126 * r + 0.7152 * g + 0.0722 * b, k = mute * greenOf(r, g, b);
  const f = (c: number) => Math.min(MOST, (c + (y - c) * k) / Math.max(c, 1e-3));
  return [f(r), f(g), f(b)];
}
