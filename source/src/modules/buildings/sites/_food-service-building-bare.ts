import { at } from '../mesh.ts';
import type { Door, Model } from '../model.ts';
import { claim } from '../realism/mf-craft-entry2-hook.ts';

export function bareEntry(m: Model, o: Door) {
  if (o.cols) { m.columns = m.columns?.filter((k) => k !== o.cols); o.cols = undefined; }
  if (o.kind !== 'store') o.kind = 'flush';
  o.shade = undefined; o.hood = undefined; o.ramp = false; o.fit = undefined; o.depth = 0; o.span = o.w;
  claim(o, { draw() {}, lamp: at(o.wall.e, o.s, o.ground + o.rise + o.h + 0.3, 1.2) });
}
