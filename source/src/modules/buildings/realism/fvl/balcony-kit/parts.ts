
export interface Make {
  pitch: number; bar: number;
  corner: number; mid: number;
  span: number;
  rail: number; railH: number;
  sub: number;
  painted: boolean;
}

export const SHADE = 8;

export const TOP = 1.04, FOOT = 0.07, FOOT_H = 0.08, SUB_H = 0.06;

export const MAKES: readonly Make[] = [
  { pitch: 0.125, bar: 0.038, corner: 0.055, mid: 0.042, span: 1.6, rail: 0.05, railH: 0.085, sub: 0, painted: false },
  { pitch: 0.12, bar: 0.036, corner: 0.05, mid: 0.04, span: 1.6, rail: 0.05, railH: 0.07, sub: 0.78, painted: false },
  { pitch: 0.14, bar: 0.05, corner: 0.065, mid: 0.055, span: 1.8, rail: 0.07, railH: 0.06, sub: 0.88, painted: true },
];

export const infill = (k: Make): [number, number] => [FOOT + FOOT_H, k.sub || TOP - k.railH];

const lum = (c: number) => (0.3 * ((c >> 16) & 255) + 0.59 * ((c >> 8) & 255) + 0.11 * (c & 255)) / 255;

export function makeFor(c: number, arch: string, seed: number): number {
  const old = arch === 'house' || arch === 'georgian' || arch === 'classical' || arch === 'gothic';
  if (lum(c) > 0.72 && (old || arch === 'apartment')) return 2;
  if (old) return 0;
  if (arch === 'tower' || arch === 'modern') return seed % 3 === 0 ? 0 : 1;
  return seed % 3 === 0 ? 1 : 0;
}

export function coverage(x: number, f: number, duty: number) {
  const area = (t: number) => Math.floor(t) * duty + Math.min(t - Math.floor(t), duty);
  return (area(x + f / 2) - area(x - f / 2)) / f;
}
