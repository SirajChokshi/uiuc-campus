import { allows } from '../../../core/peaceful.ts';
import { Grunts } from '../action/fights.ts';
import type { Part, Stage } from '../action/stage.ts';
import { busTheftSounds } from './bustheft.ts';
import { forcingSounds } from './forcing.ts';

export function theftSounds(s: Stage): Part {
  if (!allows('theft')) return {};
  const grunts = new Grunts(s.m, s.ctx.assets), parts = [forcingSounds(s, grunts), busTheftSounds(s, grunts)];
  return {
    request: (def, o) => parts.some((p) => p.request?.(def, o)),
    update: (dt) => { for (const p of parts) p.update?.(dt); },
  };
}
