import type { Ctx } from '../../../core/types.ts';
import { skyHeld } from '../../activities/nstory/sky.ts';
import { skyHolders } from '../peaceful-screen/sky.ts';

export function skyNote(S: Ctx['services']) {
  const why = skyHeld(skyHolders(S));
  return why && `Can’t change the time or weather now. ${why}.`;
}

export const guarded = (S: Ctx['services'], adjust: (d: number) => void, tell: (note: string) => void) => (d: number) => {
  const note = skyNote(S);
  tell(note);
  if (!note) adjust(d);
};
