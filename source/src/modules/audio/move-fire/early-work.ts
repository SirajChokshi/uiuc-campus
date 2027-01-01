import type { Ctx } from '../../../core/types.ts';
import { SOUNDS, type SoundDef } from '../library.ts';
import type { Mixer } from '../mixer.ts';
import { Zones } from '../space/zones.ts';
import { Places } from '../surroundings.ts';
import { holdMap } from './early-maps.ts';

export const OPENING = ['unpause', 'pause', 'body_rustle', 'stride_push', 'stride_soft', 'stride_loose', 'stride_cloth', 'stride_rattle', 'scuff_hard', 'scuff_soft', 'scuff_loose', 'touchdown_hard', 'touchdown_soft'];

export const STEP = 50;

export function whileWaiting(steps: (() => void)[], waiting: () => boolean) {
  const next = () => setTimeout(() => {
    if (!waiting()) return;
    try { steps.shift()?.(); } catch (e) { console.warn('[audio]', e); }
    if (steps.length) next();
  }, STEP);
  if (steps.length) next();
}

export function prepareEarly(ctx: Pick<Ctx, 'data' | 'geo' | 'services'>, m: Pick<Mixer, 'space' | 'prewarm'>, waiting: () => boolean) {
  m.prewarm(OPENING.map((n) => SOUNDS.get(n)).filter((d): d is SoundDef => !!d));
  const { data, geo } = ctx, p = ctx.services?.player?.position;
  whileWaiting([
    () => m.space.hasten(waiting),
    () => { const z = holdMap(Zones, data, geo); if (p) z.at(p.x, p.z, ctx.services.env?.time); },
    () => { const l = holdMap(Places, data, geo); if (p) l.at(p.x, p.z); },
  ], waiting);
}
