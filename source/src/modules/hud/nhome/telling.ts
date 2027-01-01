
interface Busy { police?: { level?: number }; activities?: { objective?: unknown } }

export const tooBusy = (S: Busy) => (S.police?.level ?? 0) > 0 || !!S.activities?.objective;

const PAUSE = 12;

export class Telling<D> {
  private d?: D;
  private until = 0;
  private now = 0;
  private match: (d: D, who: string, s: string) => boolean;
  constructor(match: (d: D, who: string, s: string) => boolean) { this.match = match; }
  tick(dt: number) { this.now += dt; }
  begin(d: D) { this.d = d; this.until = this.now + PAUSE; }
  covers(who: string, s: string) {
    if (!this.d || this.now > this.until || !this.match(this.d, who, s)) return false;
    this.until = this.now + PAUSE;
    return true;
  }
}
