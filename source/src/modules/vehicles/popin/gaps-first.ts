import type { AssetEntry } from '../../../core/assets.ts';
import { DECODE_FIRST, prioritizeDecodes, withDecodePriority } from '../../../core/slim/decodes.ts';
import type { Model } from '../model.ts';

const AHEAD = DECODE_FIRST + 1;
export const AGAIN = 60;

type Stream = NonNullable<Model['stream']>;
type Choice = { model?: Model } | null | undefined;

export interface Lane { loaded: ReadonlyMap<string, Model>; entries: ReadonlyMap<string, AssetEntry>; budget: number; fetch(m: Model, done: () => void): void }

export class OwnFirst {
  private riding: () => Choice;
  private flight: Stream | null = null;
  private done: (() => void)[] = [];
  private hurried = new WeakMap<Stream, number>();

  constructor(riding: () => Choice) { this.riding = riding; }

  admit(now: number, lane: Lane) {
    if (this.flight && this.flight.state !== 'loading') this.end();
    const m = this.riding()?.model, st = m?.stream;
    if (!m || !st || st.state === 'ready' || st.state === 'failed' || this.flight === st || lane.loaded.get(m.key) !== m) return;
    if (st.state === 'idle') {
      const since = now - (this.hurried.get(st) ?? -Infinity);
      if (this.flight || st.mb > lane.budget || (since >= 0 && since < AGAIN)) return;
    }
    this.end();
    this.flight = st;
    for (const l of new Set([0, ...(lane.entries.get(m.key)?.lods ?? []).map((q) => q.level)])) this.done.push(prioritizeDecodes(m.key, l, AHEAD));
    if (st.state !== 'idle') return;
    this.hurried.set(st, now);
    st.seen = now; st.need = -1;
    withDecodePriority(AHEAD, () => lane.fetch(m, () => { if (this.flight === st) this.end(); }));
  }

  private end() {
    for (const f of this.done) f();
    this.done = []; this.flight = null;
  }
}
