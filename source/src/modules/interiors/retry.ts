
import { awakeSeconds, watchdog } from '../../core/awake-timer.ts';

export const WAITS = [4, 10, 30, 60, 120];
export const STALL = 30;
export const clock = { now: awakeSeconds };
export const waitAfter = (fails: number) => WAITS[Math.min(Math.max(fails, 1), WAITS.length) - 1];

export class Backoff {
  fails = 0;
  private at = 0;
  private since = 0;
  fail() { this.fails++; this.since = clock.now(); this.at = this.since + waitAfter(this.fails); return waitAfter(this.fails); }
  get due() { return this.fails > 0 && clock.now() >= this.at; }
  get age() { return clock.now() - this.since; }
  clear() { this.fails = 0; }
}

export const later = (s: number, f: () => void) => watchdog(s * 1000, f);

export function lane(job: Promise<unknown>, free: () => void) {
  let held = true;
  const done = () => { if (held) { held = false; stop(); free(); } };
  const stop = later(STALL, done);
  void job.then(done, done);
}
