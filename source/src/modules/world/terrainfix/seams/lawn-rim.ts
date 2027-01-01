

export const RIM = { at: 0.62, gain: 6, sway: 0.07, grain: 0.03, soft: 0.45 };

export function rimCover(field: number, a: number, b: number) {
  return Math.min(1, Math.max(0, (RIM.at - field + RIM.sway * (a - 0.5) + RIM.grain * (b - 0.5)) * RIM.gain + 0.5));
}
