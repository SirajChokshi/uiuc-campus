import type { Vehicle } from '../../vehicles/api.ts';
import { damageReport } from '../../vehicles/wreck/api.ts';
import type { PaintMarks } from '../../vehicles/wreck/paint/marks.ts';
import type { Wreck } from '../../vehicles/wreck/state.ts';

export const PLAIN = 0.15;

export function scraped(v: Vehicle): boolean {
  const marks = (damageReport(v) as Wreck | null)?.own?.paint as PaintMarks | undefined;
  if (!marks?.rubs || marks.immune) return false;
  for (const r of marks.rubs) if (r && r.strength >= PLAIN) return true;
  return false;
}
