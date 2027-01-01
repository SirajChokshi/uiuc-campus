import { T, max, smoothstep, type N } from '../tsl.ts';

export const MIST_PEAK = 1.6;
export const MIST_FROM = -2, MIST_FULL = 18;
const BACK = 8;
const SIDE = [0.15, 1], TOP = [0, 0.4];
const LIFT = 0.5;
const SOFT = 3000;

const ramp = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

export function mistBeamAt(along: number, side: number, rise: number, reach: number) {
  const d2 = along * along + side * side + rise * rise;
  if (along <= MIST_FROM || d2 >= reach * reach) return 0;
  const k = Math.max(along, 0) + BACK, w = 1 - d2 / (reach * reach);
  return (MIST_PEAK * ramp(MIST_FROM, MIST_FULL, along) * (1 - ramp(SIDE[0], SIDE[1], Math.abs(side) / k)) * (1 - ramp(TOP[0], TOP[1], (rise - LIFT) / k)) * w * w * SOFT) / (d2 + SOFT);
}

export function mistBeam(along: N, rise: N, d2: N, reach: number): N {
  const k = max(along, 0).add(BACK).toVar();
  const side = T.sqrt(max(d2.sub(along.mul(along)).sub(rise.mul(rise)), 0));
  const w = d2.div(reach * reach).oneMinus().toVar();
  return smoothstep(MIST_FROM, MIST_FULL, along)
    .mul(smoothstep(SIDE[0], SIDE[1], side.div(k)).oneMinus())
    .mul(smoothstep(TOP[0], TOP[1], rise.sub(LIFT).div(k)).oneMinus())
    .mul(w).mul(w).mul(MIST_PEAK * SOFT).div(d2.add(SOFT));
}
