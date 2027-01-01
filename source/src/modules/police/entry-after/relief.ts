
const CAP = 0.4;
export const AGAIN = 30;
const BRINK = 0.9;
const KEPT = 8;
const CLOSE = 0.6;

export class Relief {
  private at = -Infinity;
  private lent = 0;

  open(arrest: number, need: number, now: number) {
    this.lent = 0;
    if (arrest <= CAP) return { arrest, taken: 0 };
    if (now - this.at >= AGAIN) {
      this.at = now; this.lent = arrest - CAP;
      return { arrest: CAP, taken: 0 };
    }
    return { arrest: Math.min(arrest, BRINK), taken: arrest >= CLOSE ? need - 1 : 0 };
  }

  earn() { this.lent = 0; }

  repay(arrest: number, now: number) {
    const back = this.lent && now - this.at < KEPT ? Math.max(arrest, Math.min(BRINK, arrest + this.lent)) : arrest;
    this.lent = 0;
    return back;
  }

  drop() { this.lent = 0; }
}
