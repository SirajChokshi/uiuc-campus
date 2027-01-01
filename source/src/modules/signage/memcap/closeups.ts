
import { memcap, type Budget, type Bytes } from '../../../core/memcap/index.ts';
import { chained } from './measure.ts';

export const EMPTY = 10;

interface Inside {
  sheet?: { room: { w: number; h: number; cells: unknown[] } };
  live: Set<unknown>;
  queue: unknown[];
  job?: unknown;
  reset(): void;
}

export class CloseUps {
  readonly stats = { dropped: 0 };
  private N: Inside;
  private now: () => number;
  private since = -1;
  private sum: Bytes = { cpu: 0, gpu: 0 };

  constructor(near: object, now: () => number = () => performance.now() / 1000) { this.N = near as Inside; this.now = now; }

  join(budget: Budget = memcap) {
    return budget.hold({ name: 'signage.closeups', tiers: ['spare'], held: () => this.held(), evict: (t, _want, pool) => (t === 'spare' && pool === 'gpu' ? this.evict() : 0) });
  }

  private bytes() { const r = this.N.sheet?.room; return r ? chained(r.w, r.h) : 0; }

  private empty() {
    const N = this.N, e = !!N.sheet && !N.live.size && !N.job && !N.sheet.room.cells.length;
    if (!e) this.since = -1; else if (this.since < 0) this.since = this.now();
    return e;
  }

  held(): Bytes { this.empty(); this.sum.gpu = this.bytes(); return this.sum; }

  spare() { return this.empty() && this.now() - this.since >= EMPTY ? this.bytes() : 0; }

  evict() {
    const n = this.spare();
    if (!n) return 0;
    this.N.reset();
    this.since = -1; this.stats.dropped++;
    return n;
  }
}
