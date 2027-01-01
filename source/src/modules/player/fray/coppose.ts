import type { Layer } from '../brawl/layers.ts';
import { bearPose, caughtPose } from '../entry-struggle/bearing.ts';
import { bearingOf, caughtOf } from '../entry-struggle/control.ts';

export const copPose: Layer = (r, f) => {
  const b = bearingOf(f.who);
  if (b) { bearPose(r, f, b); return; }
  const c = caughtOf(f.who);
  if (c) caughtPose(r, c);
};
