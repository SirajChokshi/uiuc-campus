import type { Layer } from '../brawl/layers.ts';
import { ease } from '../entry-recoil/body.ts';
import { follow } from '../entry-recoil/heft.ts';
import { drawnOf } from '../entry-recoil/takes.ts';

export const weightPose: Layer = (r, f) => {
  const d = drawnOf(f.move);
  if (d?.hit) follow(r, f, d.hit, f.t + (d.early ?? 0) * (1 - ease(0, d.hit.D, f.t)));
};
