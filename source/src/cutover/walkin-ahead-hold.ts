
import type { Approach } from '../core/hillclimb/walkin-ahead-host.ts';

export const TAKE = { s: 3, m: 10 }, TAKE_SHORT = { s: 1, m: 5 };
export const FIRST = { s: 6, m: 26 };
export const GRACE = 3;
export const TURNED = 1, LEFT = 3;
const KEEP = 4;

export type Want = 'none' | 'room' | 'targets';

export class Policy {
  want: Want = 'none';
  hurry = false;
  cold = false;
  private idle = 0;
  private grace = TURNED;
  private was: Approach['at'] = 'away';

  step(a: Approach, short: boolean, dt: number): Want {
    if (this.was === 'inside' && a.at !== 'inside') this.grace = LEFT;
    this.was = a.at;
    this.hurry = a.at === 'wait' || a.at === 'open' || (a.at === 'come' && a.due < 1.5 && !a.still);
    if (a.at === 'inside') this.cold = false;
    const early = this.cold && !short, T = short ? TAKE_SHORT : early ? FIRST : TAKE;
    switch (a.at) {
      case 'inside':
        this.idle = 0;
        return (this.want = this.want === 'none' ? 'none' : 'targets');
      case 'open': case 'wait':
        this.idle = 0; this.grace = TURNED;
        return (this.want = 'targets');
      case 'come':
        this.idle = 0; this.grace = TURNED;
        if (this.want === 'targets' || a.due < T.s || a.far < T.m) return (this.want = 'targets');
        return (this.want = 'room');
      case 'maybe':
        if (early && (a.due < T.s || a.far < T.m)) { this.idle = 0; this.grace = TURNED; return (this.want = 'targets'); }
        if (this.want === 'targets' && (short || (this.idle += dt) > this.grace)) this.want = 'room';
        if (this.want !== 'targets') { this.idle = 0; this.want = 'room'; }
        return this.want;
      case 'away': {
        if (this.want === 'none') return 'none';
        this.idle += dt;
        if (short || this.idle > (this.want === 'targets' ? this.grace : KEEP)) { this.want = 'none'; this.grace = TURNED; }
        return this.want;
      }
      default: { const never: never = a.at; return never; }
    }
  }

  clear() { this.want = 'none'; this.hurry = false; this.idle = 0; this.grace = TURNED; this.was = 'away'; }
}
