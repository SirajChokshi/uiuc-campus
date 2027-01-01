export const LEAD = 0.1;

interface Begun { struck: boolean; t: number; impact: number; counter: boolean; m: { heavy?: boolean } }

export class Lead<A extends Begun> {
  private act: A | null = null;
  private at = -9;
  private counter = 0;

  began(act: A, now: number, counter: number) { this.act = act; this.at = now; this.counter = counter; }

  joins(act: object, now: number): boolean {
    const a = this.act;
    return !!a && a === act && !a.struck && !a.m.heavy && a.t < a.impact && now - this.at < LEAD;
  }

  undo(now: number): number {
    const left = this.act?.counter ? Math.max(0, this.counter - (now - this.at)) : 0;
    this.act = null; this.at = -9;
    return left;
  }
}
