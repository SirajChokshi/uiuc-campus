import type { JudgeCue } from '../cabby-core/parts.ts';

interface Rule {   every: number;   most: number;   keep: number;   gap?: number }

const RULES: Record<JudgeCue, Rule> = {
  ouch: { every: 8, most: 4, keep: 2.5, gap: 2.5 },
  stunt: { every: 10, most: 4, keep: 4, gap: 3 },
  slow: { every: 14, most: 3, keep: 3 },
  late: { every: 22, most: 2, keep: 6 },
  idle: { every: 25, most: 2, keep: 3 },
  lost: { every: 25, most: 2, keep: 4 },
  horn: { every: 20, most: 2, keep: 4, gap: 3 },
  near: { every: Infinity, most: 1, keep: 6, gap: 2.5 },
  favor: { every: Infinity, most: 1, keep: 20 },
  chat: { every: 7, most: 4, keep: 8 },
};
const ORDER: readonly JudgeCue[] = ['ouch', 'near', 'favor', 'stunt', 'lost', 'horn', 'idle', 'slow', 'late', 'chat'];
export const GAP = 5, URGENT_GAP = 2.5;

export class Cues {
  private now = 0;
  private last = -Infinity;
  private at = new Map<JudgeCue, number>();
  private count = new Map<JudgeCue, number>();
  private waiting = new Map<JudgeCue, number>();

  hush(secs: number) { this.last = Math.max(this.last, this.now - GAP + secs); }
  pass(dt: number) { this.now += dt; }
  get quiet() { return this.now - this.last; }
  said(c: JudgeCue) { return this.count.get(c) ?? 0; }
  pending(c: JudgeCue) { return this.waiting.has(c); }

  ask(c: JudgeCue) {
    const r = RULES[c];
    if (this.said(c) >= r.most || this.now - (this.at.get(c) ?? -Infinity) < r.every) return false;
    this.waiting.set(c, this.now + r.keep);
    return true;
  }
  drop(c: JudgeCue) { this.waiting.delete(c); }

  next(): JudgeCue | null {
    if (!this.waiting.size) return null;
    for (const c of ORDER) {
      const until = this.waiting.get(c);
      if (until === undefined) continue;
      if (until < this.now) { this.waiting.delete(c); continue; }
      if (this.quiet < (RULES[c].gap ?? GAP)) continue;
      this.waiting.delete(c);
      this.last = this.now;
      this.at.set(c, this.now);
      this.count.set(c, this.said(c) + 1);
      return c;
    }
    return null;
  }
}
