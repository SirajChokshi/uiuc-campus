
import { drawShut, placeDoors } from './doors-draw.ts';
import { fitFronts } from './doors-front.ts';
import { hangDoors } from './doors-leaves.ts';
import { tidyDoors } from './doors-plan.ts';
import type { Pass } from './pass.ts';

export const pass: Pass = {
  plan(_s, plan) { tidyDoors(plan); },
  choose(f) { hangDoors(f.plan, f.stairs); placeDoors(f.plan, f.use, f.b); fitFronts(f); },
  draw(_f, stage) { drawShut(stage); },
};
