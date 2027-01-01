import type { Rng } from '../dsp.ts';
import type { Clip, Register } from '../mixer.ts';
import { entryRegister, fitting, takeRegister } from '../voice/register.ts';

export class Rotation {
  private heard = new WeakMap<AudioBuffer, number>();
  private clock = 0;

  static register(t: Parameters<typeof takeRegister>[0], e?: Parameters<typeof entryRegister>[0]): Register | undefined {
    return takeRegister(t) ?? (e && entryRegister(e));
  }

  next(list: Clip[], rng: Rng, voice?: Register): Clip | null {
    const pool = voice ? fitting(list, voice) : list;
    if (!pool.length) return null;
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
