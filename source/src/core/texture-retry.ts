import { watchdog } from './awake-timer.ts';
import { flow } from './stall.ts';

export const PATIENCE = { first: 3000, most: 120000, stall: 60000, wait: 20000 };

export const retryDelay = (n: number) => Math.min(PATIENCE.most, PATIENCE.first * 2 ** Math.min(n, 16));

export const after = (ms: number, f: () => void) => watchdog(ms, f);

export class Stalled extends Error { constructor(what: string) { super(`${what} stopped answering`); this.name = 'TimeoutError'; } }

export class Watch {
  private moved = 0;

  guard<T>(p: Promise<T>, what: string, ms = PATIENCE.stall, late?: (v: T) => void): Promise<T> {
    return new Promise<T>((ok, no) => {
      const step = Math.min(ms, 1000);
      let over = false, stop = () => {}, seen = this.moved, flowed = flow(), idle = 0, all = 0;
      const check = () => {
        all += step;
        idle = seen === this.moved && (flowed === flow() || all >= ms * 3) ? idle + step : 0;
        seen = this.moved; flowed = flow();
        if (idle < ms) { stop = after(step, check); return; }
        over = true;
        no(new Stalled(what));
      };
      stop = after(step, check);
      p.then((v) => {
        this.moved++;
        if (over) { late?.(v); return; }
        stop(); ok(v);
      }, (e) => { if (!over) { stop(); no(e); } });
    });
  }
}

export function keepTrying<T>(load: () => Promise<T | null | undefined>, got: (v: T) => void, alive: () => boolean = () => true, watch = new Watch()) {
  const next = (n: number) => after(retryDelay(n), () => {
    if (!alive()) return;
    watch.guard(Promise.resolve().then(load), 'texture').then((v) => {
      if (!alive()) return;
      if (v === null || v === undefined) next(n + 1); else got(v);
    }, () => { if (alive()) next(n + 1); });
  });
  next(0);
}

export function persist(load: () => Promise<void>, warn: (err: unknown) => void): Promise<void> {
  return load().catch((err) => { warn(err); keepTrying(() => load().then(() => true), () => {}); });
}
