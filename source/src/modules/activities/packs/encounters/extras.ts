import type { XZ } from '../../../../core/data.ts';
import type { Ctx } from '../../../../core/types.ts';
import type { ScoreMood } from '../../../audio/api.ts';
import type { Anim, Appearance } from '../../../characters/api.ts';
import { lookOf } from './common.ts';
import { actorOf, roleOn } from '../../play-story/people.ts';
import type { Actor, ActorOptions } from '../../../pedestrians/api.ts';
import type { Session } from '../../packs.ts';
import { calmPose } from '../../peaceful-people/rules.ts';

export function walker(ctx: Ctx, at: XZ, yaw: number, opts: ActorOptions): Actor | null {
  const was: Appearance = opts.appearance ?? { seed: Math.round(at[0] * 31 + at[1] * 17), outfit: 'student', gender: opts.gender, role: opts.role };
  const role = roleOn(was, opts.role), a = lookOf(opts.name ?? '', role === was.role ? was : { ...was, role });
  try { return ctx.services.pedestrians?.spawnActor?.(at, yaw, { indoor: false, invulnerable: true, greet: false, crime: false, ...opts, ...actorOf(a, opts.role) }) ?? null; }
  catch (e) { console.warn('[encounters] actor', e); return null; }
}
const STAND_IN: Partial<Record<Anim, Anim | null>> = {
  handoff: null, receive: null, pick_up: null, high_five: null, shrug: null, point: null, nod: null, stumble: null, cheer_pump: 'cheer', cheer_jump: 'cheer', dance: 'cheer', startle: null, flinch: null, apologize: null, shake_head: null, check_watch: null, angry: 'idle', look_around: 'idle', gasp: 'idle',
  laugh: 'cheer', clap: 'cheer', catch_breath: 'idle', stretch: 'idle', hands_on_hips: 'idle', phone_call: 'phone', look_up: 'idle',
};
export function anim(ctx: Ctx, a: Anim): Anim | null {
  a = calmPose(a);
  if (!(a in STAND_IN) || ctx.services.characters?.clipInfo?.(a)) return a;
  return STAND_IN[a] ?? null;
}

interface Performer { perform?(anim: Anim, seconds?: number, opts?: { face?: number }): Promise<boolean> }
export function perform(ctx: Ctx, a: Anim, seconds: number, face?: number, whole = false) {
  const known = anim(ctx, a), P: typeof ctx.services.player & Performer = ctx.services.player;
  if (!known || P.mode !== 'foot') return;
  if (whole && P.perform) P.perform(known, seconds, { face }).catch(() => {});
  else if (known !== 'pick_up') P.character?.oneShot?.(known, { seconds, upper: true });
}

export function tension(s: Session, v: number, mood: ScoreMood) {
  const a = s.ctx.services.audio;
  if (!a?.setIntensity) return;
  a.setIntensity(v, mood);
  s.cleanup(() => a.setIntensity?.(null));
}
