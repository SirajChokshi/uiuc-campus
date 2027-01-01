import { covered } from '../../../core/warmup.ts';
import { Exeunt } from '../nplay/exeunt.ts';
import type { Rng } from '../packs/encounters/layout.ts';
import type { Stage } from '../packs/encounters/stage.ts';

export function bowOut(st: Stage, rng: Rng, stays = false): Exeunt | null {
  const { ctx } = st, S = ctx.services;
  if (st.world && !st.gone) {
    try { const out = new Exeunt(st, rng, 0, stays); return st.people.length || st.cars.length ? out : null; } catch (e) { console.warn('[encounters]', e); return null; }
  }
  if (st.gone || ctx.state.health <= 0 || S.player.dead || st.host.indoors || covered() || !ctx.camera?.isPerspectiveCamera) return null;
  try {
    const out = new Exeunt(st, rng, 0, stays);
    return st.people.length || st.cars.length ? out : null;
  } catch (e) { console.warn('[encounters]', e); return null; }
}
