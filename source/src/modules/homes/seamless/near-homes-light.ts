
import { awakeTimeout } from '../../../core/awake.ts';
import { nextTask } from '../../../core/seamless/homedoor-settle.ts';

export const LIGHT_START = 1000;

const up = new WeakSet<Worker>();

export function upLight(w: Worker) {
  if (typeof w.addEventListener === 'function') w.addEventListener('message', () => { up.add(w); });
  else up.add(w);
  return w;
}

export function watchLight(w: Worker, late: () => void) {
  if (up.has(w)) return () => {};
  return awakeTimeout(() => { if (!up.has(w)) late(); }, LIGHT_START);
}

export const LIGHT_TURN = 6;
export const pageLightStats = { runs: 0, ms: 0, longest: 0 };

const nextFrame = () => new Promise<void>((ok) => {
  const t = setTimeout(ok, 30);
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => { clearTimeout(t); void nextTask().then(ok); });
});

export async function lightOnPage<T>(steps: Generator<void, T>) {
  pageLightStats.runs++;
  for (;;) {
    const t0 = performance.now();
    let s = steps.next();
    while (!s.done && performance.now() - t0 < LIGHT_TURN) s = steps.next();
    const ms = performance.now() - t0;
    pageLightStats.ms += ms;
    pageLightStats.longest = Math.max(pageLightStats.longest, ms);
    if (s.done) return s.value;
    await nextFrame();
  }
}
