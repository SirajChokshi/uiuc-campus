import { allows } from '../peaceful.ts';
import type { Ctx } from '../types.ts';
import { calms, clearLive } from './index.ts';
import type {} from '../../modules/player/api.ts';
import type {} from '../../modules/police/api.ts';

const calmers = new Set<(ctx: Ctx) => void>();
export function calmOnResume(f: (ctx: Ctx) => void) { calmers.add(f); return () => { calmers.delete(f); }; }

export function calmResume(ctx: Ctx) {
  if (!calms()) return;
  const s = ctx.state, { player, police } = ctx.services ?? {};
  if (s) clearLive(s);
  try {
    if (!allows('police') && police && (police.level > 0 || police.searching || (police.arrest ?? 0) > 0)) police.clear();
    if (!allows('harm') && s) {
      if (s.health < 100) { if (player?.heal && !player.dead) player.heal(100); else if (!player?.dead) s.health = 100; }
      if (s.health < 100 && !player?.dead) s.health = 100;
      s.stamina = 100;
    }
  } catch (e) { console.warn('[resume]', e); }
  for (const f of calmers) try { f(ctx); } catch (e) { console.warn('[resume]', e); }
}
