
import { awakeNow, awakeTimeout } from '../../../core/awake.ts';

export const PATIENCE = {
  worker: 20000,
  shared: 30000,
  rest: 10000, most: 300000,
  strikes: 3,
};

let endless = false;
export function waitForever(on: boolean) { endless = on; }

export class Health {
  private fails = 0;
  private rests = 0;
  private until = 0;
  private worked = false;
  heard = -Infinity;
  lost = 0;

  get down() { return this.until > 0 && awakeNow() < this.until; }
  get never() { return !this.worked && this.down; }

  good() { this.heard = awakeNow(); this.worked = true; this.fails = this.rests = 0; this.until = 0; }

  bad() {
    this.lost++;
    if (this.down) return;
    if (++this.fails < PATIENCE.strikes && this.worked) return;
    this.fails = 0;
    this.until = awakeNow() + Math.min(PATIENCE.most, PATIENCE.rest * 2 ** this.rests++);
  }
}

export class Fuse {
  private stop: (() => void) | undefined;
  private readonly ms: number;
  private readonly late: () => void;
  constructor(ms: number, late: () => void) { this.ms = ms; this.late = late; }
  arm() { if (!endless) this.stop ??= awakeTimeout(() => { this.stop = undefined; this.late(); }, this.ms); }
  off() { this.stop?.(); this.stop = undefined; }
}

function limit<T>(made: Promise<T | null>, ms: number, left: () => number, gone: () => void, late: (v: T) => void): Promise<T | null> {
  if (endless) return made;
  return new Promise((resolve) => {
    let over = false, stop: () => void;
    const check = () => {
      const more = left();
      if (more > 0) { stop = awakeTimeout(check, more); return; }
      over = true; gone(); resolve(null);
    };
    stop = awakeTimeout(check, ms);
    const end = (v: T | null) => {
      if (over) { if (v) late(v); return; }
      over = true; stop(); resolve(v);
    };
    made.then(end, () => end(null));
  });
}

export const bounded = <T>(made: Promise<T | null>, health: Health, gone: () => void, late: (v: T) => void) =>
  limit(made, PATIENCE.shared, () => health.heard + PATIENCE.shared - awakeNow(), gone, late);

export const within = <T>(p: Promise<T>, ms: number, late: (v: T) => void) => limit<T>(p, ms, () => 0, () => {}, late);

export function unlink<E>(list: E[] | undefined, e: E) {
  const i = list ? list.indexOf(e) : -1;
  if (i >= 0) list!.splice(i, 1);
}
