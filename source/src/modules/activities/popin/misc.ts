
import { dissolveIn, dissolveLater } from '../../characters/popin/misc.ts';
import type { Stage } from '../packs/encounters/stage.ts';

export function dissolveStage(st: Pick<Stage, 'ctx' | 'people'>) {
  for (const p of st.people) {
    if (p.ch) { if (!p.hidden) dissolveIn(st.ctx, p.ch); }
    else if (p.actor) dissolveLater(st.ctx, p.actor.ped);
  }
}
