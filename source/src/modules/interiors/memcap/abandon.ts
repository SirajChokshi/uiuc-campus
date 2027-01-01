import { Pace, type Steps } from '../hero-pace.ts';

export class Abandonable extends Pace {
  private ctl = new AbortController();
  get signal() { return this.ctl.signal; }
  get dropped() { return this.ctl.signal.aborted; }

  drop() {
    if (this.dropped) return;
    this.ctl.abort(new Error('preload abandoned'));
    this.hurry();
  }
  check() { this.ctl.signal.throwIfAborted(); }

  override run<T>(steps: Steps<T>): Promise<T> {
    if (this.dropped) return Promise.reject(this.ctl.signal.reason);
    return super.run(this.guarded(steps));
  }
  private *guarded<T>(steps: Steps<T>): Steps<T> {
    for (;;) {
      this.check();
      const s = steps.next();
      if (s.done) return s.value;
      yield;
    }
  }
}

export const still = (pace: Pace | undefined) => { if (pace instanceof Abandonable) pace.check(); };
export const signalOf = (pace: Pace | undefined) => (pace instanceof Abandonable ? pace.signal : undefined);
