
export type Strain = 'memory' | 'fps';

export const YIELD = {
  slowMs: 1000 / 30 * 1.04,
  slowFor: 3,
  calm: 15, mostCalm: 240, soon: 60,
  stream: [1.0, 0.95], heap: [0.85, 0.78],
  grace: 6,
  settle: 3, mostBusy: 30,
} as const;

export interface Fill { stream: number; heap: number }

export class Governor {
  why: Strain | null = null;
  forced: boolean | null = null;
  ms = 0;
  private sum = 0; private n = 0; private crawl = 0; private top = 0;
  private slow = 0; private quiet = 0; private wait: number = YIELD.calm; private since = Infinity;
  private rest: number = YIELD.grace; private busyFor = 0; private excused = false;

  get open() { return this.forced ?? this.why === null; }

  pause(secs: number = YIELD.grace) { this.rest = Math.max(this.rest, secs); this.slow = 0; }

  frame(ms: number, fill: () => Fill, busy = false): boolean {
    if (!(ms > 0)) return false;
    const dt = Math.min(ms, 1000) / 1000;
    if (busy && (this.busyFor += dt) < YIELD.mostBusy) this.rest = Math.max(this.rest, YIELD.settle);
    if (this.rest > 0) { this.excused = true; this.rest -= dt; }
    else if (!busy) this.busyFor = 0;
    if (ms > 5000) return false;
    if (ms > 250) { if (++this.crawl < 3) return false; ms = Math.min(ms, 1000); } else this.crawl = 0;
    this.sum += ms; this.n++; this.top = Math.max(this.top, ms);
    if (this.sum < 1000) return false;
    const secs = this.sum / 1000, excused = this.excused;
    this.ms = this.n >= 15 ? (this.sum - this.top) / (this.n - 1) : this.sum / this.n;
    this.sum = this.n = this.top = 0; this.excused = false;
    return this.judge(this.ms, secs, fill(), excused);
  }

  private judge(ms: number, secs: number, f: Fill, excused: boolean) {
    const was = this.open, late = ms > YIELD.slowMs;
    if (!excused) this.slow = late ? this.slow + secs : Math.max(0, this.slow - secs);
    if (this.why === null) {
      this.since += secs;
      const why: Strain | null = f.stream > YIELD.stream[0] || f.heap > YIELD.heap[0] ? 'memory' : this.slow >= YIELD.slowFor ? 'fps' : null;
      if (why) {
        this.wait = this.since < YIELD.soon ? Math.min(YIELD.mostCalm, this.wait * 2) : YIELD.calm;
        this.why = why; this.quiet = 0;
      }
    } else if (!excused || f.stream >= YIELD.stream[1] || f.heap >= YIELD.heap[1]) {
      const calm = !late && f.stream < YIELD.stream[1] && f.heap < YIELD.heap[1];
      this.quiet = calm ? this.quiet + secs : 0;
      if (this.quiet >= this.wait) { this.why = null; this.since = this.slow = 0; }
    }
    return was !== this.open;
  }
}
