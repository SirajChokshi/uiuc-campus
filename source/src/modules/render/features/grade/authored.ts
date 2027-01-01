import type { Place } from '../herolight/place.ts';

export const previewCurve = (x: number) => {
  const v = x / 0.6;
  return Math.min(1, Math.max(0, (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.4329510) + 0.238081)));
};
export const previewLevel = (y: number) => {
  let a = -14, b = 6;
  for (let i = 0; i < 40; i++) { const m = (a + b) / 2; if (previewCurve(2 ** m) < y) a = m; else b = m; }
  return (a + b) / 2;
};

export const PREVIEW_EV = Math.log2(0.18) - previewLevel(0.18);

export const AUTHORED = {
  mid: -2.5,
  free: { adapt: 0.1, far: 0.25, range: 0.5 },
  reach: 2,
  contrast: 1.45,
};

export function meterPlace(p: Pick<Place, 'scale' | 'bias' | 'adapt' | 'sky' | 'daylight'>) {
  const A = AUTHORED, k = p.adapt;
  const how = k === null ? A.free : { adapt: k, far: k, range: Math.max(A.free.range, A.reach * k) };
  const lost = Math.log2(1 - p.sky * (1 - Math.min(1, Math.max(0, p.daylight))));
  return { ...how, prior: A.mid + p.bias + lost + Math.log2(p.scale), base: PREVIEW_EV - Math.log2(p.scale) };
}
