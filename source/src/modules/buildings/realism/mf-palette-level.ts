

export const levelled = { s: -1 };

export function levelledSlice(table: ArrayLike<number>): { slice: number; k: number } | undefined {
  const i = levelled.s * 4;
  if (i < 0 || i + 3 >= table.length || !(table[i + 1] > 0)) return undefined;
  return { slice: Math.round(table[i + 2]), k: table[i + 1] };
}

export const LAP_COURSES = 16, LAP_COURSE = 0.1143, LAP_TILE = LAP_COURSES * LAP_COURSE;

export const LAP = {
  line: 0.11, lineDepth: 0.3,
  soft: 0.22, softDepth: 0.12,
  fall: 0.08,
  occl: 0.2,
  lean: 0.11,
  rough: 0.8,
  vary: 0.04,
  fadeFrom: 0.35, fadeTo: 0.65,
  carry: 0.9, carryFrom: 0.08, carryTo: 0.25,
} as const;

export const LAP_LOSS = LAP.line * LAP.lineDepth + LAP.soft * LAP.softDepth + 0.5 * LAP.fall;

export function pulses(x: number, d: number, f: number) {
  const sum = (t: number) => Math.floor(t) * d + Math.min(t - Math.floor(t), d);
  return (sum(x + f / 2) - sum(x - f / 2)) / f;
}
function ramp(x: number, f: number) {
  const sum = (t: number) => { const r = t - Math.floor(t); return Math.floor(t) * 0.5 + r * (1 - r / 2); };
  return (sum(x + f / 2) - sum(x - f / 2)) / f;
}

export function lapTone(below: number, f: number) {
  const w = Math.min(1, Math.max(0.04, f * 1.2)), t = Math.min(1, Math.max(0, (f - LAP.fadeFrom) / (LAP.fadeTo - LAP.fadeFrom))), c = Math.min(1, Math.max(0, (f - LAP.carryFrom) / (LAP.carryTo - LAP.carryFrom)));
  const hold = (1 - t * t * (3 - 2 * t)) * (1 + LAP.carry * c * c * (3 - 2 * c));
  const loss = pulses(below, LAP.line, w) * LAP.lineDepth + pulses(below, LAP.soft, Math.max(w, 0.12)) * LAP.softDepth + ramp(below, w) * LAP.fall;
  return (1 - LAP_LOSS - (loss - LAP_LOSS) * hold) / (1 - LAP_LOSS);
}
