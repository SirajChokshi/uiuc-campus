import type { DoorSide } from '../api.ts';
import { layoutFor } from '../dooranim/layout.ts';
import type { Car } from '../vehicle.ts';

export type Hinged = Readonly<Record<DoorSide, boolean>>;

const [NONE, LEFT, RIGHT, BOTH]: readonly Hinged[] = [[false, false], [true, false], [false, true], [true, true]].map(([left, right]) => Object.freeze({ left, right }));

export function hingesOf(v: Car): Hinged {
  if (v.spec.two) return NONE;
  const L = layoutFor(v.model, v.kind);
  if (L.bus) return NONE;
  let left = false, right = false;
  for (const d of L.doors) if (!d.row) { if (d.side < 0) left = true; else right = true; }
  return left ? (right ? BOTH : LEFT) : right ? RIGHT : NONE;
}
