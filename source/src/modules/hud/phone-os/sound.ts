import { VOLUME, cueOf, soundOf } from '../../audio/phone-sound/cues.ts';
import type { App } from '../app.ts';

export function playCue(app: App, name: string) {
  const A = app.ctx.services.audio;
  if (!A) return;
  try {
    const cue = cueOf(name);
    if (cue) A.play(soundOf(cue), { volume: VOLUME });
    else A.play(name, { volume: 0.5 });
  } catch {   }
}
