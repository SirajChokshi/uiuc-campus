import { missionAllowed } from '../peaceful-missions/index.ts';
import type { Step } from '../plan.ts';
import type { Session } from '../packs.ts';
import { may, spares } from './rules.ts';

const CALLED_OFF = 'The bout was called off';

export const mayScuffle = () => may('scuffle');
export const maySpar = () => may('spar') && missionAllowed('sparring-club');
export const mayCatch = () => may('rider-catch') && missionAllowed('encounters-bike');

export function calmScuffle(step: Step, settle: (s: Session) => void) {
  const sc = step.script;
  if (!sc) return;
  const { enter, tick, draw } = sc;
  let done = false;
  sc.enter = (s) => { done = false; if (!spares('scuffle')) enter?.(s); };
  sc.tick = (s, dt) => {
    if (mayScuffle()) return tick?.(s, dt);
    if (!done) { done = true; step.progress = ''; settle(s); }
    return true;
  };
  sc.draw = (s, fx) => { if (mayScuffle()) draw?.(s, fx); };
}

export function calmBout(steps: Step[]) {
  for (const step of steps) {
    const sc = step.script;
    if (!sc) continue;
    const { enter, tick } = sc;
    let off = false;
    sc.enter = (s) => { off = false; if (maySpar()) enter?.(s); };
    sc.tick = (s, dt) => {
      if (maySpar()) return tick?.(s, dt);
      if (!off) { off = true; spares('spar'); s.fail(CALLED_OFF); }
      return false;
    };
  }
}

export const calledOff = (s: Session) => { s.fail(CALLED_OFF); return () => false; };
