import type { Sim } from '../sim.ts';

const SLICE = 8, GAP = 4;
const IDLE = 16;
const SETTLE = 6, MOST = 100, LONGEST = 20000;

export function fillWhileWaiting(sim: Sim, waiting: () => boolean, step: () => boolean, shown: () => boolean) {
  let timer: ReturnType<typeof setTimeout> | undefined, left = SETTLE, owed = MOST;
  const until = performance.now() + LONGEST;
  const stop = () => { clearTimeout(timer); timer = undefined; left = 0; };
  const next = () => {
    timer = setTimeout(run, shown() ? IDLE : GAP);
    (timer as { unref?(): void }).unref?.();
  };
  const run = () => {
    if (!waiting() || performance.now() > until) { stop(); return; }
    try {
      sim.fillOn(SLICE);
      const drawn = step();
      if (!sim.populating && (drawn || --owed <= 0)) left--;
    } catch (err) { console.warn('pedestrians: filling ahead', err); stop(); return; }
    if (left > 0) next();
  };
  next();
  return stop;
}
