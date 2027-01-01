import type { XZ } from '../../../core/data.ts';

export type CaseyState = 'unmet' | 'hello' | 'together' | 'racing' | 'regroup' | 'door' | 'ride' | 'left' | 'sentOff' | 'gone';
export type Waiting = 'unmet' | 'left' | 'sentOff';

const NEXT: Record<CaseyState, readonly CaseyState[]> = {
  unmet: ['hello', 'gone'],
  hello: ['unmet', 'together', 'left', 'sentOff', 'gone'],
  together: ['racing', 'door', 'ride', 'left', 'sentOff', 'gone'],
  racing: ['together', 'regroup', 'left', 'sentOff', 'gone'],
  regroup: ['together', 'left', 'sentOff', 'gone'],
  door: ['together', 'left', 'sentOff', 'gone'],
  ride: ['together', 'left', 'sentOff', 'gone'],
  left: ['hello', 'together', 'sentOff', 'gone'],
  sentOff: ['hello', 'together', 'gone'],
  gone: [],
};

export const introduces = (who: string, line: string) => who === 'Casey' && /\bI’m Casey\b/.test(line) && /\borientation leader\b/.test(line);

export class CaseyMachine {
  private s: CaseyState = 'unmet';
  private met = false;
  private spot: XZ;
  private after: 'together' | 'sentOff' = 'together';
  private from: Waiting = 'unmet';
  known = false;

  constructor(post: XZ) { this.spot = [post[0], post[1]]; }

  get state() { return this.s; }
  get introduced() { return this.met; }
  get at(): XZ { return this.spot; }
  get canFollow() { return this.met && (this.s === 'together' || this.s === 'regroup'); }
  get with() {
    switch (this.s) {
      case 'together': case 'racing': case 'regroup': case 'ride': return this.met;
      case 'unmet': case 'hello': case 'door': case 'left': case 'sentOff': case 'gone': return false;
      default: { const never: never = this.s; return never; }
    }
  }
  get waiting(): Waiting | null {
    switch (this.s) {
      case 'unmet': case 'left': case 'sentOff': return this.s;
      case 'hello': return this.from;
      case 'together': case 'racing': case 'regroup': case 'door': case 'ride': case 'gone': return null;
      default: { const never: never = this.s; return never; }
    }
  }

  restore(state: Waiting, at: XZ, known: boolean) {
    if (this.s !== 'unmet' || this.met) return;
    this.s = state; this.spot = [at[0], at[1]]; this.known = known;
  }

  private go(to: CaseyState) {
    if (!NEXT[this.s].includes(to)) return false;
    switch (to) {
      case 'together': case 'racing': case 'regroup': case 'door': case 'ride': if (!this.met) return false; break;
      case 'unmet': case 'hello': case 'left': case 'sentOff': case 'gone': break;
      default: { const never: never = to; return never; }
    }
    this.s = to;
    return true;
  }

  hello(join = true) {
    if (this.met || this.s === 'hello') return false;
    const from = this.waiting;
    if (!from || !this.go('hello')) return false;
    this.from = from;
    this.after = join ? 'together' : 'sentOff';
    return true;
  }
  heard(who: string, line: string) {
    if (this.s !== 'hello' || !introduces(who, line)) return false;
    this.met = this.known = true;
    return true;
  }
  get joins() { return this.s === 'hello' && this.after === 'together'; }
  endHello() {
    if (this.s !== 'hello') return false;
    if (!this.met) { this.s = this.from; return false; }
    return this.go(this.after);
  }

  join() { return this.go('together'); }
  race() { return this.go('racing'); }
  regroup() { return this.go('regroup'); }
  wait(to: 'left' | 'sentOff' | 'door' | 'ride', at: XZ) {
    if (!this.go(to)) return false;
    this.spot = [at[0], at[1]];
    return true;
  }
  move(at: XZ) { this.spot = [at[0], at[1]]; }
  end() { this.go('gone'); }
}
