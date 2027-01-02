
import { holdEncounters } from '../../free-roam/arrival-encounters.ts';
import { guardEncounters } from '../../peaceful-encounters/guard.ts';
import { encounterAllowed } from '../../peaceful-encounters/rules.ts';
import { Encounters, KINDS } from './index.ts';

export type Outcome = 'won' | 'lost' | 'ignored' | 'unseen';

export const PACING = {
  first: [35, 50], afterWin: [80, 130], afterLoss: [110, 150], afterIgnore: [110, 150],
  backoff: 60, maxWait: 300,
  firstTravel: 30, travel: 120,
  retry: 6,
  memory: 3,
} as const;

export class Pacer {
  wait: number;
  travelled = 0;
  need: number = PACING.firstTravel;
  ignored = 0;
  recent: string[] = [];
  private rng: () => number;

  constructor(rng: () => number) { this.rng = rng; this.wait = this.span(PACING.first); guardEncounters(Encounters.prototype, KINDS); holdEncounters(Encounters.prototype); }

  private span([a, b]: readonly [number, number]) { return a + (b - a) * this.rng(); }

  tick(dt: number, moved: number) {
    this.wait -= dt;
    if (moved < 40) this.travelled += moved;
    return this.wait <= 0 && this.travelled >= this.need;
  }

  miss() { this.wait = PACING.retry; }

  breathe(s = 30) { this.wait = Math.max(this.wait, s); }

  done(id: string, outcome: Outcome) {
    if (outcome === 'unseen') { this.wait = 20; return; }
    this.recent = [id, ...this.recent.filter((r) => r !== id)].slice(0, PACING.memory);
    this.travelled = 0;
    this.need = PACING.travel;
    switch (outcome) {
      case 'won': this.ignored = 0; this.wait = this.span(PACING.afterWin); break;
      case 'lost': this.ignored = 0; this.wait = this.span(PACING.afterLoss); break;
      case 'ignored': this.wait = Math.min(PACING.maxWait, this.span(PACING.afterIgnore) + PACING.backoff * this.ignored++); break;
      default: { const never: never = outcome; void never; }
    }
  }

  order(cands: { id: string; weight: number; played?: number }[]) {
    const key = cands.filter((c) => c.weight > 0 && encounterAllowed(c.id)).map((c) => {
      const seen = this.recent.indexOf(c.id);
      const w = c.weight / (1 + 0.35 * Math.min(4, c.played ?? 0));
      return { id: c.id, k: Math.pow(this.rng(), 1 / w) - (seen < 0 ? 0 : PACING.memory - seen) };
    });
    return key.sort((a, b) => b.k - a.k).map((c) => c.id);
  }
}
