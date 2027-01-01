import type { Character } from '../../../../../characters/api.ts';
import type { Shift } from '../../../../packs/jobs/shift.ts';
import { Patience, Voice, ramp, type Mood } from '../../../../play-patience/patience.ts';
import type { Offence } from '../../../../play-real/api.ts';
import { UNIT } from '../lines.ts';

type Blow = Pick<Offence, 'cause' | 'byPlayer'> & Partial<Pick<Offence, 'speed' | 'force' | 'down'>>;
interface Real { find?(who: Character): { opts?: { judge?: (o: Blow) => boolean | void } } | null }

const LINES: Record<Exclude<Mood, 'done'>, readonly string[]> = {
  easy: ['Whoa! Give me a little room there.', 'Close one. Keep after them!'],
  sore: ['Hey! Same team! I’m walking that off.', 'Oof! Chase them, not me!'],
  cross: ['Dispatch, our driver keeps clipping us!', 'Watch the road! I’m running out of shins!'],
};

const crews = new WeakMap<object, { temper: Patience; voice: Voice }>();

export const clip = (o: Blow) => (o.down === false ? 15 : ramp(Math.abs(o.speed ?? (o.force ?? 0.5) * 20), 4, 25, 30, 70));

export function spareClips(sh: Shift<unknown>, ch: Character) {
  const ctx = sh.s.ctx, p = (ctx.services as { real?: Real }).real?.find?.(ch);
  if (!p?.opts) return;
  p.opts.judge = (o) => {
    if (o.cause !== 'vehicle' || !o.byPlayer) return false;
    let c = crews.get(sh);
    if (!c) crews.set(sh, (c = { temper: new Patience({ settle: 8, recover: 0.8 }), voice: new Voice(ctx.rng?.('backup-clips') ?? Math.random) }));
    const f = c.temper.note(clip(o), ctx.time ?? 0);
    if (f.mood === 'done') return false;
    sh.say(UNIT, c.voice.say(LINES[f.mood]));
    return true;
  };
}
