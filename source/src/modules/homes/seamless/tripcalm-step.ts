

export const LEAD_S = 3;
export const KEEP_S = 5;
export const KEEP_M = 60;
const LEAVING = 0.5;
const SLACK = 10;

interface Level { max: number; obj?: unknown; load?: unknown }

export class StepDown {
  private since = -Infinity;
  private waiting = -1;

  ahead(shown: number, levels: readonly Level[], d: number, away: number) {
    const k = shown + 1;
    if (shown < 0 || k >= levels.length - 1 || levels[k].obj !== undefined || away < LEAVING) return -1;
    return d + away * LEAD_S >= levels[shown].max + SLACK ? k : -1;
  }

  pick(want: number, shown: number, levels: readonly Level[], d: number, now: number) {
    if (shown < 0 || want <= shown || want >= levels.length - 1 || levels[want].obj !== undefined || d > levels[shown].max + SLACK + KEEP_M) {
      this.waiting = -1;
      return want;
    }
    if (this.waiting !== want) { this.waiting = want; this.since = now; }
    return now - this.since < KEEP_S ? shown : want;
  }
}
