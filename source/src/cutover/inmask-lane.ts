import { cut, type Any, type Lane } from './api.ts';
import { configure, inmask } from './inmask.ts';
import { attach, type Beside } from './inmask-cover.ts';


let joined = false, beside: Beside | null = null;

function join() {
  const I: Any = (globalThis as Any).__inlight;
  if (joined || !I) return;
  joined = true;
  beside = attach(I);
  if (beside) { cut.notes.inmask = inmask.stats; (inmask as Any).cover = beside; }
}

export const lane: Lane = {
  open(ctx) { configure(ctx.config.params.get('inmask')); },
  start() { join(); },
  lateUpdate() { if (!joined) join(); beside?.work(); },
};
