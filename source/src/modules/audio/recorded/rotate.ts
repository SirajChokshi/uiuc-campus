import type { Rng } from '../dsp.ts';
import type { Clip, Register } from '../mixer.ts';

export class Rotation {
  private heard = new WeakMap<AudioBuffer, number>();
  private clock = 0;

  next(list: Clip[], rng: Rng, voice?: Register): Clip {
    const fit = voice ? list.filter((c) => c.voice === voice) : list;
    const pool = fit.length ? fit : list;
    let take = pool[0];
    if (pool.length > 1) {
      const at = (c: Clip) => this.heard.get(c.buffer) ?? 0;
      const rested = pool.filter((c) => !at(c));
      const from = rested.length ? rested : [...pool].sort((a, b) => at(a) - at(b)).slice(0, Math.max(1, Math.floor(pool.length * 0.4)));
      take = from[Math.floor(rng() * from.length)];
    }
    this.heard.set(take.buffer, ++this.clock);
    return take;
  }
}
