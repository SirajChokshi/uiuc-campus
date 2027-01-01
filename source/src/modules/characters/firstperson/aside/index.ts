import type { Ctx } from '../../../../core/types.ts';
import type { MeleeService, PlayerService } from '../../../player/api.ts';
import type { Animator } from '../../motion.ts';
import type { Layer } from '../types.ts';

interface Fight extends MeleeService { act?: { k: string }; eyesFight?: { live?: boolean } }
interface Services { benches?: { seated?: boolean }; portals?: { active?: boolean }; skate?: { riding?: boolean } }

const AFOOT = /^(idle|walk|run|sprint|jump|fall|leap_|land|stumble|look_around|catch_breath|hands_on_hips|stretch|check_watch|nod|shake_head|look_up|shiver)/;
const OVER = /^(vault|mantle)/, SEATED = /^sit(?!_ground|_floor)/;
const FIGHT = /^(guard|punch|hit|dodge|block|stagger|flinch|shove)/;
const HANDS = /^(phone|film|drink|interact|reach|handoff|receive|catch|pick_up|give|take|high_five|throw|point|wave|home_eat|home_drink)/;
const LINGER = 0.4;
let until = -1;

export function busy(ctx: Ctx, P: PlayerService, A: Animator | undefined, seat = false): boolean {
  if (P.vehicle || P.boarding || P.sliding) return true;
  const sits = !!A && (A.crossing >= 0 ? A.cur?.clip.name === 'sit_down' || A.cur?.clip.name === 'stand_up' : SEATED.test(A.shown));
  const held = !!P.performing && (SEATED.test(P.performing) || (P.performing === 'idle' && !!(ctx.services as unknown as Services).benches?.seated));
  if (seat && (!P.performing || held)) { if (!A || (P.mode !== 'foot' && P.mode !== 'locked') || !(sits || AFOOT.test(A.shown) || HANDS.test(A.shown))) return true; }
  else if (P.performing ? !HANDS.test(P.performing) : P.mode !== 'foot') return true;
  const M = P.melee as Fight | undefined;
  const S = ctx.services as unknown as Services;
  if (S.portals?.active || S.skate?.riding) return true;
  if (!A) return false;
  if (A.crossing >= 0 && !sits) return true;
  if (sits || AFOOT.test(A.shown) || HANDS.test(A.shown) || OVER.test(A.shown) || P.traversing || A.cur?.clip.held) return false;
  const fighting = !!M && (!!M.target || (!!M.action && M.action !== 'none') || (!!M.act && M.act.k !== 'idle') || !!M.eyesFight?.live);
  return !(fighting && FIGHT.test(A.shown));
}

const layer: Layer = {
  sense(ctx, view) {
    if (!view) return;
    if (view === 'drive' || view === 'ride') return;
    if (view !== 'foot' && view !== 'seat') return 'none';
    const P = ctx.services.player;
    if (busy(ctx, P, (P.character as { member?: { anim: Animator } }).member?.anim, view === 'seat')) { until = ctx.time + LINGER; return 'none'; }
    if (ctx.time < until && until - ctx.time <= LINGER) return 'none';
  },
  pose() {},
};
export default layer;
