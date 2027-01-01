import { drawRest } from './wide-rest-draw.ts';
import { odd } from './wide-rest-odd.ts';
import { stand } from './wide-rest-stands.ts';
import type { Lane } from './wide.ts';

export const lane: Lane = {
  mend: (f, r, laid) => (r.kind === 'stands' ? stand(f, r, laid) : odd(f, r, laid)),
  after: { draw: (_f, stage) => drawRest(stage) },
};
