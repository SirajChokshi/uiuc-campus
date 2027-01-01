
export const LEASH = 110;

export function holdForCargo(lead: number, gap: number, boxes: readonly { s: number; end: string; grace: number }[]) {
  if (gap < 90) return false;
  return boxes.some((b) => !b.end && !b.grace && lead - b.s > LEASH);
}
