
import { awakeTimeout } from './awake.ts';

export interface Answer<T> { done?: T; err?: string }

export const canGoAway = () => typeof Worker !== 'undefined';

export function away<J, T>(spawn: () => Worker, job: J, what: string, patience: number, move: Transferable[] = []): Promise<T | null> {
  if (!canGoAway()) return Promise.resolve(null);
  return new Promise((ok) => {
    let w: Worker | undefined, timer: (() => void) | undefined, over = false;
    const end = (d: T | null, err?: unknown) => {
      if (over) return;
      over = true; timer?.(); w?.terminate();
      if (err) console.warn(what, err);
      ok(d);
    };
    try {
      w = spawn();
      w.onmessage = (e: MessageEvent<Answer<T>>) => end(e.data.done ?? null, e.data.err);
      w.onerror = (e) => { e.preventDefault(); end(null, e.message || 'failed'); };
      w.onmessageerror = () => end(null, 'unreadable');
      timer = awakeTimeout(() => end(null, 'timed out'), patience);
      w.postMessage(job, move);
    } catch (err) { end(null, err); }
  });
}

export function serve<J, T>(work: (job: J) => T | Promise<T>, move: (done: T) => Transferable[] = () => []) {
  const ctx = self as unknown as Worker;
  ctx.onmessage = async ({ data }: MessageEvent<J>) => {
    try { const done = await work(data); ctx.postMessage({ done } satisfies Answer<T>, move(done)); } catch (err) { ctx.postMessage({ err: String(err) } satisfies Answer<T>); }
  };
}
